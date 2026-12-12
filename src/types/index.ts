/**
 * Shared server-side domain types.
 * Keep the platform identity separate from school roles: platform admins
 * authenticate with PLATFORM scope and never receive a tenant role.
 */

export type Role = 'DIRECTION' | 'PROFESSEUR' | 'ELEVE' | 'PARENT';
export type AuthScope = 'SCHOOL' | 'PLATFORM';
export type PlatformPermission = string;

export interface User {
  id: string;
  organizationId: string | null;
  institutionalId?: string | null;
  email: string;
  passwordHash?: string;
  role: Role | null;
  fullName: string;
  phone?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  address?: string | null;
  publicKeyE2ee?: string | null;
  keyVersion?: number;
  keyFingerprint?: string | null;
  keyUpdatedAt?: Date | string | null;
  isActive: boolean;
  createdAt?: Date | string;
  scope?: AuthScope;
  platformIdentityId?: string | null;
  mfaEnabled?: boolean;
}
