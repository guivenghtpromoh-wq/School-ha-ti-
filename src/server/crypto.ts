import crypto from 'crypto';

/**
 * Derives a 256-bit key from environment secret for AES-256-GCM authenticated encryption.
 */
function getEncryptionKey(): Buffer {
  const secret =
    process.env.BOOTSTRAP_ENCRYPTION_KEY?.trim() ||
    process.env.SESSION_SECRET?.trim();
  if (!secret) {
    throw new Error('BOOTSTRAP_ENCRYPTION_KEY ou SESSION_SECRET est obligatoire pour le chiffrement des secrets MFA.');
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
 * Handles encrypted format (enc:v1:...) or legacy raw string for testing compatibility.
 */
export function decryptBootstrapMfaSecret(payload: string): string {
  if (!payload) return '';
  if (!payload.startsWith('enc:v1:')) {
    return payload;
  }
  const parts = payload.split(':');
  if (parts.length !== 5) {
    throw new Error('Format de secret chiffré invalide.');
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
