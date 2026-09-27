import { describe, it, expect, beforeAll } from 'vitest';
import { generateE2EEKeyPair, encryptMessage, decryptMessage } from '../../src/utils/crypto.ts';
import { encryptBootstrapMfaSecret, decryptBootstrapMfaSecret } from '../../src/server/crypto.ts';

describe('E2EE Cryptography Module', () => {
  it('should generate valid ECDH P-256 keypairs', async () => {
    const aliceKeys = await generateE2EEKeyPair();
    expect(aliceKeys.publicKeyJwk).toBeDefined();
    expect(aliceKeys.privateKey).toBeDefined();

    const jwk = JSON.parse(aliceKeys.publicKeyJwk);
    expect(jwk.kty).toBe('EC');
    expect(jwk.crv).toBe('P-256');
  });

  it('should securely encrypt and decrypt messages between two distinct parties', async () => {
    const alice = await generateE2EEKeyPair();
    const bob = await generateE2EEKeyPair();

    const secretText = 'Message confidentiel scolaire: Résultats du conseil de classe.';

    // Alice encrypts for Bob
    const encrypted = await encryptMessage(secretText, alice.privateKey, bob.publicKeyJwk);
    expect(encrypted.ciphertext).toBeDefined();
    expect(encrypted.iv).toBeDefined();
    expect(encrypted.ciphertext).not.toBe(secretText);

    // Bob decrypts with his private key and Alice's public key
    const decrypted = await decryptMessage(encrypted.ciphertext, encrypted.iv, bob.privateKey, alice.publicKeyJwk);
    expect(decrypted).toBe(secretText);
  });

  it('should fail decryption if ciphertext or IV has been tampered with', async () => {
    const alice = await generateE2EEKeyPair();
    const bob = await generateE2EEKeyPair();

    const secretText = 'Données intègres.';
    const encrypted = await encryptMessage(secretText, alice.privateKey, bob.publicKeyJwk);

    // Tamper with ciphertext
    const tampered = encrypted.ciphertext.substring(0, encrypted.ciphertext.length - 4) + 'AAAA';
    const result = await decryptMessage(tampered, encrypted.iv, bob.privateKey, alice.publicKeyJwk);

    expect(result).toBe('[Message chiffré illisible]');
  });
});

describe('MFA AES-256-GCM Cryptography & Zero-Plaintext Invariants (P0)', () => {
  beforeAll(() => {
    process.env.BOOTSTRAP_ENCRYPTION_KEY = 'test_bootstrap_encryption_key_32_chars_long_entropy_here!';
  });

  it('1. should encrypt MFA secret with AES-256-GCM format enc:v1:iv:tag:ciphertext', () => {
    const rawSecret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    const encrypted = encryptBootstrapMfaSecret(rawSecret);

    expect(encrypted).toMatch(/^enc:v1:[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/);
    const decrypted = decryptBootstrapMfaSecret(encrypted);
    expect(decrypted).toBe(rawSecret);
  });

  it('2. should strictly reject unencrypted plaintext secret (Zero plaintext fallback)', () => {
    const rawSecret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    expect(() => decryptBootstrapMfaSecret(rawSecret)).toThrow(/Format de secret MFA invalide/);
  });

  it('3. should reject malformed or tampered encrypted payloads', () => {
    expect(() => decryptBootstrapMfaSecret('')).toThrow(/manquant ou invalide/);
    expect(() => decryptBootstrapMfaSecret('enc:v1:corrupt')).toThrow(/Format de secret chiffré invalide/);

    const valid = encryptBootstrapMfaSecret('JBSWY3DPEHPK3PXP');
    const tampered = valid.slice(0, -4) + 'ffff';
    expect(() => decryptBootstrapMfaSecret(tampered)).toThrow();
  });
});
