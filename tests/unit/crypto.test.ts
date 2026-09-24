import { describe, it, expect } from 'vitest';
import { generateE2EEKeyPair, encryptMessage, decryptMessage } from '../../src/utils/crypto.ts';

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
