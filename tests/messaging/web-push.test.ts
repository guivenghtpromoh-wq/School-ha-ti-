import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { encryptWebPush } from '../../src/server/messaging-push.ts';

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
