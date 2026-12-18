import {
  createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign,
} from 'node:crypto';
import { sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';

type PushDevice = { id: string; endpoint: string; p256dh: string; auth_secret: string };

function decodeBase64Url(value: string): Buffer {
  return Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}
function encodeBase64Url(value: Buffer): string {
  return value.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}
function requiredKey(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Configuration push manquante: ${name}`);
  return value;
}
export function validatePushEndpoint(value: string): URL {
  const url = new URL(value);
  const allowedHosts = new Set([
    'fcm.googleapis.com',
    'updates.push.services.mozilla.com',
    'push.services.mozilla.com',
    'web.push.apple.com',
  ]);
  if (url.protocol !== 'https:' || !allowedHosts.has(url.hostname.toLowerCase()) ||
      (url.port !== '' && url.port !== '443') || url.username || url.password || url.hash) {
    throw new Error('Fournisseur push non autorisé.');
  }
  return url;
}

function vapidAuthorization(endpoint: URL): string {
  const publicValue = requiredKey('CAMPUSLINK_VAPID_PUBLIC_KEY');
  const privateValue = decodeBase64Url(requiredKey('CAMPUSLINK_VAPID_PRIVATE_KEY'));
  const publicKey = decodeBase64Url(publicValue);
  if (publicKey.length !== 65 || publicKey[0] !== 4 || privateValue.length !== 32) {
    throw new Error('Les clés VAPID doivent être au format P-256 non compressé.');
  }
  const privateKey = createPrivateKey({
    key: {
      kty: 'EC', crv: 'P-256',
      x: encodeBase64Url(publicKey.subarray(1, 33)),
      y: encodeBase64Url(publicKey.subarray(33, 65)),
      d: encodeBase64Url(privateValue),
    },
    format: 'jwk',
  });
  const header = encodeBase64Url(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payload = encodeBase64Url(Buffer.from(JSON.stringify({
    aud: endpoint.origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    sub: requiredKey('CAMPUSLINK_VAPID_SUBJECT'),
  })));
  const unsigned = `${header}.${payload}`;
  const signature = sign('sha256', Buffer.from(unsigned), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${unsigned}.${encodeBase64Url(signature)}, k=${publicValue}`;
}

/** RFC 8291 aes128gcm payload encryption. The server never receives a device private key. */
function encryptPushPayload(payload: string, p256dhValue: string, authValue: string): Buffer {
  const userPublic = decodeBase64Url(p256dhValue);
  const authSecret = decodeBase64Url(authValue);
  if (userPublic.length !== 65 || userPublic[0] !== 4 || authSecret.length < 16 || authSecret.length > 32) {
    throw new Error('Abonnement push invalide.');
  }
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const serverPublic = ecdh.getPublicKey(undefined, 'uncompressed');
  const sharedSecret = ecdh.computeSecret(userPublic);
  const ikm = Buffer.from(hkdfSync(
    'sha256',
    sharedSecret,
    authSecret,
    Buffer.concat([Buffer.from('WebPush: info\0'), userPublic, serverPublic]),
    32,
  ));
  const salt = randomBytes(16);
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const plaintext = Buffer.concat([Buffer.from(payload, 'utf8'), Buffer.from([2])]);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21 + serverPublic.length);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header[20] = serverPublic.length;
  serverPublic.copy(header, 21);
  return Buffer.concat([header, encrypted]);
}

async function sendToDevice(device: PushDevice, payload: string): Promise<number> {
  const endpoint = validatePushEndpoint(device.endpoint);
  const body = encryptPushPayload(payload, device.p256dh, device.auth_secret);
  const response = await fetch(endpoint, {
    method: 'POST',
    // Push endpoints are user-controlled subscription URLs. Never follow redirects,
    // which could turn an allowlisted provider URL into an SSRF primitive.
    redirect: 'error',
    headers: {
      Authorization: vapidAuthorization(endpoint),
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      TTL: '60',
      Urgency: 'normal',
    },
    body: Buffer.from(body),
    signal: AbortSignal.timeout(8000),
  });
  return response.status;
}

/**
 * Envoie un message générique, sans texte de message, nom d'élève, nom d'école ou contenu privé.
 * Les notifications push sont strictement opt-in et les comptes mineurs reçoivent toujours
 * le même texte neutre, même si l'affichage sur écran verrouillé a été autorisé.
 */
export async function sendCampusLinkPush(userId: string, _type: string): Promise<void> {
  try {
    const result: any = await db.execute(sql`
      SELECT d.id, d.endpoint, d.p256dh, d.auth_secret, p.is_minor,
        COALESCE(s.hide_lockscreen_content, TRUE) AS hide_lockscreen_content
      FROM cl_push_devices d
      LEFT JOIN cl_settings s ON s.user_id = d.user_id
      LEFT JOIN cl_profiles p ON p.user_id = d.user_id
      WHERE d.user_id = ${userId} AND d.revoked_at IS NULL AND COALESCE(s.notif_push, FALSE) = TRUE
    `);
    const rows: PushDevice[] = (result?.rows ?? result ?? []) as PushDevice[];
    if (!rows.length) return;
    const payload = JSON.stringify({
      title: 'CampusLink',
      body: 'Vous avez une nouvelle notification. Ouvrez CampusLink pour la consulter.',
      url: '/campuslink/inbox',
    });
    for (const device of rows) {
      try {
        const status = await sendToDevice(device, payload);
        if (status === 404 || status === 410) {
          await db.execute(sql`DELETE FROM cl_push_devices WHERE id = ${device.id} AND user_id = ${userId}`);
        } else if (status < 200 || status >= 300) {
          console.warn('[CAMPUSLINK_PUSH] provider rejected notification', { status });
        }
      } catch (error: any) {
        console.warn('[CAMPUSLINK_PUSH] delivery failed', { errorName: error?.name || 'UnknownError' });
      }
    }
  } catch (error: any) {
    console.warn('[CAMPUSLINK_PUSH] dispatch unavailable', { errorName: error?.name || 'UnknownError' });
  }
}
