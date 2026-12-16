import { describe, expect, it } from 'vitest';
import {
  acceptPeerKeyFingerprint,
  checkPeerKeyFingerprint,
  computeFingerprint,
  generateE2EEKeyPair,
  storePrivateKey,
  getPrivateKey,
  encryptE2EEMessage,
  decryptE2EEMessage,
} from '../../src/api/client.ts';

describe('CampusLink E2EE peer-key trust', () => {
  it('uses a full SHA-256 fingerprint and requires explicit trust on first contact', async () => {
    const peerId = 'campuslink-peer-first-use-test';
    const firstKey = await generateE2EEKeyPair();
    const firstFingerprint = await computeFingerprint(firstKey.publicKeyJwk);
    expect(firstFingerprint.split(':')).toHaveLength(33);

    const firstCheck = await checkPeerKeyFingerprint(peerId, firstKey.publicKeyJwk);
    expect(firstCheck.changed).toBe(true);
    expect(firstCheck.previousFingerprint).toBeUndefined();

    await acceptPeerKeyFingerprint(peerId, firstKey.publicKeyJwk);
    const trustedCheck = await checkPeerKeyFingerprint(peerId, firstKey.publicKeyJwk);
    expect(trustedCheck.changed).toBe(false);

    const rotatedKey = await generateE2EEKeyPair();
    const rotationCheck = await checkPeerKeyFingerprint(peerId, rotatedKey.publicKeyJwk);
    expect(rotationCheck.changed).toBe(true);
    expect(rotationCheck.previousFingerprint).toBe(firstFingerprint);
  });

  it('round-trips the actual CampusLink message cipher and rejects tampering', async () => {
    const alice = await generateE2EEKeyPair();
    const bob = await generateE2EEKeyPair();
    const plaintext = 'Message CampusLink confidentiel.';
    const envelope = await encryptE2EEMessage(plaintext, alice.privateKey, bob.publicKeyJwk);
    expect(envelope.ciphertext).not.toContain(plaintext);
    await expect(decryptE2EEMessage(envelope.ciphertext, envelope.iv, bob.privateKey, alice.publicKeyJwk))
      .resolves.toBe(plaintext);
    const tampered = envelope.ciphertext.slice(0, -4) + 'AAAA';
    await expect(decryptE2EEMessage(tampered, envelope.iv, bob.privateKey, alice.publicKeyJwk))
      .resolves.toBe('[Message chiffré illisible]');
  });

  it('fails closed when the browser cannot persist the private key', async () => {
    const pair = await generateE2EEKeyPair();
    await expect(storePrivateKey('campuslink-no-idb-test', pair.privateKey))
      .rejects.toThrow(/stockage persistant des clés/i);
    await expect(getPrivateKey('campuslink-no-idb-test')).resolves.toBeNull();
  });

  it('rejects malformed or non-P-256 public keys instead of returning a placeholder fingerprint', async () => {
    await expect(computeFingerprint('not-json')).rejects.toThrow(/clé publique/i);
    await expect(computeFingerprint({ kty: 'RSA', n: 'x', e: 'AQAB' })).rejects.toThrow(/ECDH P-256/i);
  });
});
