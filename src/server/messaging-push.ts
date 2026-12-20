import { createCipheriv, createECDH, createPrivateKey, createPublicKey, hkdfSync, randomBytes, sign, timingSafeEqual } from 'node:crypto';

type PushSubscriptionRecord = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

type PushResult = 'sent' | 'expired' | 'disabled' | 'failed';

const b64url = (value: Buffer | Uint8Array | string) =>
  Buffer.from(value).toString('base64url');

function decodeBase64Url(value: string): Buffer {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid base64url value');
  return Buffer.from(value, 'base64url');
}

export function isAllowedPushEndpoint(raw: string): URL | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    const allowed = host === 'fcm.googleapis.com' ||
      host === 'updates.push.services.mozilla.com' ||
      host.endsWith('.push.services.mozilla.com') ||
      host === 'web.push.apple.com' ||
      host.endsWith('.push.apple.com') ||
      host.endsWith('.notify.windows.com');
    return allowed ? url : null;
  } catch {
    return null;
  }
}

function vapidAuthorization(audience: string): string {
  const privatePem = process.env.WEB_PUSH_VAPID_PRIVATE_KEY?.replace(/\\n/g, '\n');
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY?.trim();
  const subject = process.env.WEB_PUSH_VAPID_SUBJECT?.trim();
  if (!privatePem || !publicKey || !subject) throw new Error('Web Push VAPID is not configured');
  const header = b64url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const payload = b64url(JSON.stringify({
    aud: audience,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    sub: subject,
  }));
  const unsigned = header + '.' + payload;
  const signature = sign('sha256', Buffer.from(unsigned), {
    key: privatePem,
    dsaEncoding: 'ieee-p1363',
  });
  return 'vapid t=' + unsigned + '.' + b64url(signature) + ', k=' + publicKey;
}

export function encryptWebPush(payload: Buffer, userPublicKey: Buffer, authSecret: Buffer): Buffer {
  if (userPublicKey.length !== 65 || authSecret.length < 16 || authSecret.length > 32) {
    throw new Error('Invalid Web Push subscription key material');
  }
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const serverPublicKey = ecdh.getPublicKey(undefined, 'uncompressed');
  const sharedSecret = ecdh.computeSecret(userPublicKey);
  const authInfo = Buffer.concat([
    Buffer.from('WebPush: info\0', 'utf8'),
    userPublicKey,
    serverPublicKey,
  ]);
  const ikm = Buffer.from(hkdfSync('sha256', sharedSecret, authSecret, authInfo, 32));
  const salt = randomBytes(16);
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12));
  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([
    cipher.update(Buffer.concat([payload, Buffer.from([2])])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header[20] = serverPublicKey.length;
  return Buffer.concat([header, serverPublicKey, ciphertext]);
}

export function isWebPushConfigured(): boolean {
  const publicKey = getWebPushPublicKey();
  const privatePem = process.env.WEB_PUSH_VAPID_PRIVATE_KEY?.replace(/\\n/g, '\n');
  const subject = process.env.WEB_PUSH_VAPID_SUBJECT?.trim();
  if (!publicKey || !privatePem || !subject) return false;
  if (!subject.startsWith('mailto:') && !subject.startsWith('https://')) return false;
  try {
    const publicDer = createPublicKey(createPrivateKey(privatePem)).export({ type: 'spki', format: 'der' });
    const privateDerivedPoint = Buffer.from(publicDer).subarray(-65);
    const configuredPoint = decodeBase64Url(publicKey);
    return privateDerivedPoint.length === 65 && configuredPoint.length === 65 &&
      timingSafeEqual(privateDerivedPoint, configuredPoint);
  } catch {
    return false;
  }
}

export function getWebPushPublicKey(): string | null {
  const key = process.env.WEB_PUSH_VAPID_PUBLIC_KEY?.trim();
  return key && /^[A-Za-z0-9_-]{80,100}$/.test(key) ? key : null;
}

export async function sendWebPush(
  subscription: PushSubscriptionRecord,
  notification: { id: string; title: string; body: string; link: string },
): Promise<PushResult> {
  const endpoint = isAllowedPushEndpoint(subscription.endpoint);
  const publicKey = getWebPushPublicKey();
  const privateKey = process.env.WEB_PUSH_VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.WEB_PUSH_VAPID_SUBJECT?.trim();
  if (!endpoint || !publicKey || !privateKey || !subject || !isWebPushConfigured()) return 'disabled';

  try {
    const payload = Buffer.from(JSON.stringify({
      id: notification.id,
      title: notification.title.slice(0, 100),
      body: notification.body.slice(0, 180),
      link: notification.link.startsWith('/') ? notification.link : '/messagerie',
    }));
    const body = encryptWebPush(
      payload,
      decodeBase64Url(subscription.p256dh),
      decodeBase64Url(subscription.auth),
    );
    const requestBody = new Uint8Array(body.byteLength);
    requestBody.set(body);
    const response = await fetch(endpoint, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        Authorization: vapidAuthorization(endpoint.origin),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '60',
        Urgency: 'normal',
      },
      body: requestBody,
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 404 || response.status === 410) return 'expired';
    return response.ok ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}
