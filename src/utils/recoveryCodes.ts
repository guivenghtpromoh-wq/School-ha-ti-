import crypto from 'crypto';

export interface GeneratedRecoveryCodes {
  codes: string[];
  hashes: string[];
  hashesJson: string;
}

/**
 * Generates cryptographically secure, independent MFA recovery codes.
 * - Entirely independent of TOTP mfaSecret (cannot be reconstructed or derived).
 * - Formatted into human-readable groups: XXXX-XXXX-XXXX.
 * - Stored exclusively as SHA-256 hashes.
 */
export function generateRecoveryCodes(count = 8): GeneratedRecoveryCodes {
  const codes: string[] = [];
  const hashes: string[] = [];

  for (let i = 0; i < count; i++) {
    // 6 bytes = 12 hex chars
    const raw = crypto.randomBytes(6).toString('hex').toUpperCase();
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
    const normalized = raw;
    const hash = crypto.createHash('sha256').update(normalized).digest('hex');

    codes.push(formatted);
    hashes.push(hash);
  }

  return {
    codes,
    hashes,
    hashesJson: JSON.stringify(hashes),
  };
}

/**
 * Normalizes user-entered recovery code: removes whitespace and dashes, converts to uppercase.
 */
export function normalizeRecoveryCode(input: string): string {
  return input.trim().toUpperCase().replace(/[\s-]/g, '');
}

/**
 * Computes SHA-256 hash of a normalized recovery code.
 */
export function hashRecoveryCode(normalizedCode: string): string {
  return crypto.createHash('sha256').update(normalizedCode).digest('hex');
}

/**
 * Verifies and atomically consumes a single-use recovery code.
 * - Each recovery code can only be used once.
 * - Upon successful match, the used hash is deleted from the stored set.
 * - Uses timing-safe comparisons to prevent timing side-channel attacks.
 */
export function verifyAndConsumeRecoveryCode(
  inputCode: string,
  storedHashesJson: string
): { valid: boolean; remainingHashesJson: string } {
  if (!inputCode || !storedHashesJson) {
    return { valid: false, remainingHashesJson: storedHashesJson || '[]' };
  }

  const normalized = normalizeRecoveryCode(inputCode);
  if (normalized.length < 8) {
    return { valid: false, remainingHashesJson: storedHashesJson };
  }

  let hashes: string[] = [];
  try {
    const parsed = JSON.parse(storedHashesJson);
    if (Array.isArray(parsed)) {
      hashes = parsed.filter((h) => typeof h === 'string');
    }
  } catch {
    return { valid: false, remainingHashesJson: storedHashesJson };
  }

  if (hashes.length === 0) {
    return { valid: false, remainingHashesJson: '[]' };
  }

  const candidateHash = hashRecoveryCode(normalized);
  const candidateBuf = Buffer.from(candidateHash, 'hex');

  let matchedIndex = -1;
  for (let i = 0; i < hashes.length; i++) {
    try {
      const storedBuf = Buffer.from(hashes[i], 'hex');
      if (storedBuf.length === candidateBuf.length && crypto.timingSafeEqual(storedBuf, candidateBuf)) {
        matchedIndex = i;
        break;
      }
    } catch {
      // ignore malformed buffer
    }
  }

  if (matchedIndex === -1) {
    return { valid: false, remainingHashesJson: storedHashesJson };
  }

  // Atomically invalidate the used code
  const remaining = [...hashes.slice(0, matchedIndex), ...hashes.slice(matchedIndex + 1)];

  return {
    valid: true,
    remainingHashesJson: JSON.stringify(remaining),
  };
}
