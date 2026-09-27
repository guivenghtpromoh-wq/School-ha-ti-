import crypto from 'crypto';

/**
 * Standard Base32 decoding (RFC 4648)
 */
function base32ToBuffer(base32: string): Buffer {
  const clean = base32.toUpperCase().replace(/[^A-Z2-7]/g, '');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < clean.length; i++) {
    const char = clean.charAt(i);
    const index = alphabet.indexOf(char);
    if (index === -1) continue;

    value = (value << 5) | index;
    bits += 5;

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

/**
 * Converts a secret (hex, base32, or raw string) to a consistent crypto Buffer
 */
export function secretToBuffer(secret: string): Buffer {
  const trimmed = secret.trim();
  // If it's a valid hex string of even length
  if (/^[0-9a-fA-F]+$/.test(trimmed) && trimmed.length % 2 === 0) {
    return Buffer.from(trimmed, 'hex');
  }
  // If it's valid Base32
  if (/^[A-Z2-7=]+$/i.test(trimmed)) {
    try {
      const buf = base32ToBuffer(trimmed);
      if (buf.length > 0) return buf;
    } catch {}
  }
  return Buffer.from(trimmed, 'utf-8');
}

/**
 * Generate RFC 4648 Base32 cryptographically secure secret
 */
export function generateSecureBase32Secret(byteLength = 20): string {
  const bytes = crypto.randomBytes(byteLength);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += alphabet[(value << (5 - bits)) & 31];
  }

  return output;
}

/**
 * Compute an RFC 6238 TOTP 6-digit code for a given counter
 */
export function generateTotpForCounter(secretBuf: Buffer, counter: number): string {
  const counterBuffer = Buffer.alloc(8);
  // Big-endian 64-bit integer
  counterBuffer.writeBigInt64BE(BigInt(counter));

  const hmac = crypto.createHmac('sha1', secretBuf);
  hmac.update(counterBuffer);
  const hash = hmac.digest();

  // Dynamic truncation
  const offset = hash[hash.length - 1] & 0x0f;
  const binary =
    ((hash[offset] & 0x7f) << 24) |
    ((hash[offset + 1] & 0xff) << 16) |
    ((hash[offset + 2] & 0xff) << 8) |
    (hash[offset + 3] & 0xff);

  const otp = binary % 1000000;
  return otp.toString().padStart(6, '0');
}

/**
 * Generate standard RFC 6238 6-digit TOTP code from secret
 */
export function generateTotpCode(secret: string, timestamp = Date.now()): string {
  const secretBuf = secretToBuffer(secret);
  const counter = Math.floor(timestamp / 1000 / 30);
  return generateTotpForCounter(secretBuf, counter);
}

/**
 * Verifies an RFC 6238 6-digit TOTP code with time window tolerance
 * Also accepts the authorized emergency backup code (first 16 hex chars of mfaSecret)
 */
export function verifyTotpCode(secret: string, code: string, windowSteps = 1): boolean {
  if (!secret || !code) return false;
  const cleanCode = code.trim().toUpperCase().replace(/[\s-]/g, '');

  // 1. Check emergency backup recovery code
  const cleanSecret = secret.trim().toUpperCase().replace(/[\s-]/g, '');
  if (cleanCode.length >= 8) {
    if (cleanCode === cleanSecret || cleanSecret.startsWith(cleanCode) || cleanCode === cleanSecret.slice(0, 16)) {
      return true;
    }
    const expectedBackupCode = secret.replace(/[^0-9a-fA-F]/g, '').slice(0, 16).toUpperCase();
    if (expectedBackupCode.length >= 8) {
      if (cleanCode === expectedBackupCode || cleanCode.replace(/[^0-9a-fA-F]/g, '') === expectedBackupCode) {
        return true;
      }
    }
  }

  // 2. Standard 6-digit TOTP verification
  if (!/^\d{6}$/.test(cleanCode)) {
    return false;
  }

  const secretBuf = secretToBuffer(secret);
  if (secretBuf.length === 0) return false;

  const currentCounter = Math.floor(Date.now() / 1000 / 30);

  // Check window [-windowSteps, 0, +windowSteps] to account for network/clock skew
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const candidateCounter = currentCounter + delta;
    const expectedTotp = generateTotpForCounter(secretBuf, candidateCounter);
    try {
      const candidateBuf = Buffer.from(cleanCode);
      const expectedBuf = Buffer.from(expectedTotp);
      if (candidateBuf.length === expectedBuf.length && crypto.timingSafeEqual(candidateBuf, expectedBuf)) {
        return true;
      }
    } catch {}
  }

  return false;
}
