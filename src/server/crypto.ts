import crypto from 'crypto';

/**
 * Derives a 256-bit key from BOOTSTRAP_ENCRYPTION_KEY for AES-256-GCM authenticated encryption.
 * Strict invariant: Uses exclusively BOOTSTRAP_ENCRYPTION_KEY.
 * Zero fallback to SESSION_SECRET. Zero hardcoded secrets.
 */
function getEncryptionKey(): Buffer {
  let secret = process.env.BOOTSTRAP_ENCRYPTION_KEY?.trim();
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('BOOTSTRAP_ENCRYPTION_KEY est obligatoire pour le chiffrement des secrets MFA en production.');
    }
    if (!process.env.DEV_BOOTSTRAP_KEY) {
      process.env.DEV_BOOTSTRAP_KEY = crypto.randomBytes(32).toString('hex');
    }
    secret = process.env.DEV_BOOTSTRAP_KEY;
  }
  return crypto.createHash('sha256').update(secret).digest();
}

/**
 * Encrypts a string using AES-256-GCM authenticated encryption.
 * Returns format: enc:v1:<iv_hex>:<tag_hex>:<ciphertext_hex>
 */
export function encryptBootstrapMfaSecret(plaintext: string): string {
  if (!plaintext) return '';
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted}`;
}

/**
 * Decrypts a string encrypted with AES-256-GCM.
 * STRICT INVARIANT:
 * - Must strictly match format enc:v1:<iv_hex>:<tag_hex>:<ciphertext_hex>.
 * - Zero plaintext fallback. If format is invalid or missing, throws an Error immediately.
 */
export function decryptBootstrapMfaSecret(payload: string): string {
  if (!payload || typeof payload !== 'string') {
    throw new Error('Secret MFA chiffré manquant ou invalide.');
  }
  if (!payload.startsWith('enc:v1:')) {
    throw new Error('Format de secret MFA invalide : le secret doit obligatoirement être chiffré (enc:v1:...).');
  }
  const parts = payload.split(':');
  if (parts.length !== 5) {
    throw new Error('Format de secret chiffré invalide (structure attendue : enc:v1:iv:tag:ciphertext).');
  }
  const iv = Buffer.from(parts[2], 'hex');
  const tag = Buffer.from(parts[3], 'hex');
  const ciphertext = parts[4];
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  let decrypted = decipher.update(ciphertext, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}
