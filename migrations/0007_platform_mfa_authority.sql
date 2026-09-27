-- Migration 0007: Single Authority Platform MFA
-- Establishes platform_identities as the sole authoritative source for Platform Admin MFA secrets.

ALTER TABLE platform_identities ADD COLUMN IF NOT EXISTS mfa_secret TEXT DEFAULT '';
ALTER TABLE platform_bootstrap_tokens ADD COLUMN IF NOT EXISTS mfa_secret TEXT DEFAULT '';

-- Copy existing mfa_secret from users to platform_identities if present
UPDATE platform_identities
SET mfa_secret = users.mfa_secret
FROM users
WHERE platform_identities.user_id = users.id
  AND (platform_identities.mfa_secret IS NULL OR platform_identities.mfa_secret = '')
  AND users.mfa_secret IS NOT NULL
  AND users.mfa_secret <> '';

-- Eradicate duplicate MFA secret on users for platform accounts
UPDATE users
SET mfa_secret = ''
WHERE id IN (SELECT user_id FROM platform_identities);
