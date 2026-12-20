import { createDecipheriv, createECDH, generateKeyPairSync, hkdfSync, randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { encryptWebPush, isWebPushConfigured, isAllowedPushEndpoint, sendWebPush } from '../../src/server/messaging-push.ts';

describe('Web Push aes128gcm payload encryption', () => {
  it('produces an RFC 8291 aes128gcm record decryptable by the subscriber key', () => {
    const subscriber = createECDH('prime256v1');
    subscriber.generateKeys();
    const subscriberPublicKey = subscriber.getPublicKey(undefined, 'uncompressed');
    const authSecret = randomBytes(16);
    const payload = Buffer.from(JSON.stringify({ title: 'School Haïti', body: 'Nouveau message' }), 'utf8');

    const record = encryptWebPush(payload, subscriberPublicKey, authSecret);
    const salt = record.subarray(0, 16);
    const recordSize = record.readUInt32BE(16);
    const keyLength = record[20];
    const serverPublicKey = record.subarray(21, 21 + keyLength);
    const encrypted = record.subarray(21 + keyLength);
    const sharedSecret = subscriber.computeSecret(serverPublicKey);
    const authInfo = Buffer.concat([
      Buffer.from('WebPush: info\0', 'utf8'),
      subscriberPublicKey,
      serverPublicKey,
    ]);
    const ikm = Buffer.from(hkdfSync('sha256', sharedSecret, authSecret, authInfo, 32));
    const cek = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16));
    const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12));
    const decipher = createDecipheriv('aes-128-gcm', cek, nonce);
    decipher.setAuthTag(encrypted.subarray(-16));
    const plaintext = Buffer.concat([
      decipher.update(encrypted.subarray(0, -16)),
      decipher.final(),
    ]);

    expect(recordSize).toBe(4096);
    expect(keyLength).toBe(65);
    expect(plaintext.subarray(0, -1).equals(payload)).toBe(true);
    expect(plaintext.at(-1)).toBe(2);
  });
});


describe('Web Push VAPID configuration', () => {
  it('only enables delivery when the configured P-256 public and private keys match', () => {
    const previous = {
      publicKey: process.env.WEB_PUSH_VAPID_PUBLIC_KEY,
      privateKey: process.env.WEB_PUSH_VAPID_PRIVATE_KEY,
      subject: process.env.WEB_PUSH_VAPID_SUBJECT,
    };
    const pair = generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    process.env.WEB_PUSH_VAPID_PUBLIC_KEY = pair.publicKey.subarray(-65).toString('base64url');
    process.env.WEB_PUSH_VAPID_PRIVATE_KEY = pair.privateKey.replace(/\n/g, '\\n');
    process.env.WEB_PUSH_VAPID_SUBJECT = 'mailto:push@example.org';

    try {
      expect(isWebPushConfigured()).toBe(true);
      process.env.WEB_PUSH_VAPID_PUBLIC_KEY = randomBytes(65).toString('base64url');
      expect(isWebPushConfigured()).toBe(false);
    } finally {
      if (previous.publicKey === undefined) delete process.env.WEB_PUSH_VAPID_PUBLIC_KEY;
      else process.env.WEB_PUSH_VAPID_PUBLIC_KEY = previous.publicKey;
      if (previous.privateKey === undefined) delete process.env.WEB_PUSH_VAPID_PRIVATE_KEY;
      else process.env.WEB_PUSH_VAPID_PRIVATE_KEY = previous.privateKey;
      if (previous.subject === undefined) delete process.env.WEB_PUSH_VAPID_SUBJECT;
      else process.env.WEB_PUSH_VAPID_SUBJECT = previous.subject;
    }
  });
});


describe('Web Push delivery transport', () => {
  it('sends an encrypted payload with VAPID authorization and removes expired endpoints', async () => {
    const previous = {
      publicKey: process.env.WEB_PUSH_VAPID_PUBLIC_KEY,
      privateKey: process.env.WEB_PUSH_VAPID_PRIVATE_KEY,
      subject: process.env.WEB_PUSH_VAPID_SUBJECT,
    };
    const pair = generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    process.env.WEB_PUSH_VAPID_PUBLIC_KEY = pair.publicKey.subarray(-65).toString('base64url');
    process.env.WEB_PUSH_VAPID_PRIVATE_KEY = pair.privateKey;
    process.env.WEB_PUSH_VAPID_SUBJECT = 'mailto:push@example.org';

    const subscriber = createECDH('prime256v1');
    subscriber.generateKeys();
    const subscription = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/test-subscription',
      p256dh: subscriber.getPublicKey(undefined, 'uncompressed').toString('base64url'),
      auth: randomBytes(16).toString('base64url'),
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockResolvedValueOnce(new Response(null, { status: 410 }));
    vi.stubGlobal('fetch', fetchMock);

    try {
      const notification = { id: 'ntf_test', title: 'Nouveau message', body: 'Message chiffré reçu.', link: '/messagerie' };
      expect(await sendWebPush(subscription, notification)).toBe('sent');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(url.toString()).toBe(subscription.endpoint);
      const headers = new Headers(init.headers);
      expect(headers.get('authorization')).toMatch(/^vapid t=/);
      expect(headers.get('content-encoding')).toBe('aes128gcm');
      expect(headers.get('content-type')).toBe('application/octet-stream');
      expect(init.redirect).toBe('manual');
      expect(init.body).toBeInstanceOf(Uint8Array);
      expect(await sendWebPush(subscription, notification)).toBe('expired');
    } finally {
      vi.unstubAllGlobals();
      if (previous.publicKey === undefined) delete process.env.WEB_PUSH_VAPID_PUBLIC_KEY;
      else process.env.WEB_PUSH_VAPID_PUBLIC_KEY = previous.publicKey;
      if (previous.privateKey === undefined) delete process.env.WEB_PUSH_VAPID_PRIVATE_KEY;
      else process.env.WEB_PUSH_VAPID_PRIVATE_KEY = previous.privateKey;
      if (previous.subject === undefined) delete process.env.WEB_PUSH_VAPID_SUBJECT;
      else process.env.WEB_PUSH_VAPID_SUBJECT = previous.subject;
    }
  });
});

describe('Web Push endpoint validation', () => {
  it('accepts only HTTPS endpoints hosted by supported push providers', () => {
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/example')?.hostname).toBe('fcm.googleapis.com');
    expect(isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/example')?.protocol).toBe('https:');
    expect(isAllowedPushEndpoint('https://web.push.apple.com/example')?.hostname).toBe('web.push.apple.com');
    expect(isAllowedPushEndpoint('https://example.notify.windows.com/example')?.hostname).toBe('example.notify.windows.com');
  });

  it('rejects non-HTTPS, credentials, custom ports and untrusted hosts', () => {
    expect(isAllowedPushEndpoint('http://fcm.googleapis.com/send/example')).toBeNull();
    expect(isAllowedPushEndpoint('https://user:pass@fcm.googleapis.com/send/example')).toBeNull();
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com:8443/send/example')).toBeNull();
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com.attacker.invalid/send/example')).toBeNull();
    expect(isAllowedPushEndpoint('https://127.0.0.1/send/example')).toBeNull();
  });
});
