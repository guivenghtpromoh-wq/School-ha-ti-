import { createCipheriv, createECDH, hkdfSync, randomBytes, sign } from 'node:crypto';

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

function isAllowedPushEndpoint(raw: string): URL | null {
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

function encryptWebPush(payload: Buffer, userPublicKey: Buffer, authSecret: Buffer): Buffer {
  if (userPublicKey.length !== 65 || authSecret.length < 16 || authSecret.length > 32) {
    throw new Error('Invalid Web Push subscription key material');
  }
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const serverPublicKey = ecdh.getPublicKey(undefined, 'uncompressed');
  const sharedSecret = ecdh.computeSecret(userPublicKey);
  const authInfo = Buffer.concat([
    Buffer.from('WebPush: info\\0', 'utf8'),
    userPublicKey,
    serverPublicKey,
  ]);
  const ikm = Buffer.from(hkdfSync('sha256', sharedSecret, authSecret, authInfo, 32));
  const salt = randomBytes(16);
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\\0', 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\\0', 12));
  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(Buffer.concat([payload, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header[20] = serverPublicKey.length;
  return Buffer.concat([header, serverPublicKey, ciphertext]);
}

