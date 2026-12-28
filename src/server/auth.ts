import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Request, Response, NextFunction } from 'express';
import { db } from '../db/index.ts';
import { users, sessions, platformIdentities, platformPermissions, personnel, personnelPermissions } from '../db/schema.ts';
import { eq, and, isNull, or, gt } from 'drizzle-orm';
import { User, Role, AuthScope, PlatformPermission } from '../types/index.ts';

// Get and enforce session secret (Directive 36)
function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  const INSECURE_DEFAULTS = ['secret', 'development-secret', 'change-me', 'random-secret', 'default-secret'];
  if (secret && INSECURE_DEFAULTS.includes(secret.trim().toLowerCase())) {
    throw new Error('FATAL: SESSION_SECRET ne peut pas être une valeur par défaut non sécurisée (secret, development-secret, change-me, random-secret).');
  }
  if (secret && secret.length >= 32) {
    return secret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('FATAL: SESSION_SECRET est obligatoire en production (minimum 32 caractères). Impossible de démarrer le serveur.');
  }
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) {
    return secret || 'test_session_secret_for_vitest_isolated_runs_32_chars';
  }
  // For development fallback: generate or return key
  return secret || 'ephemeral_dev_secret_school_hait_secure_key_minimum_32_chars_ok';
}

const SESSION_SECRET = getSessionSecret();

export interface AuthenticatedRequest extends Request {
  user?: Omit<User, 'organizationId'> & { organizationId: any };
  tokenHash?: string;
}

export interface SessionTokenData {
  sid?: string;
  id: string;
  scope: AuthScope;
  organizationId: string | null;
  platformIdentityId: string | null;
  role?: Role | null;
  institutionalId?: string | null;
  exp: number;
}

// Generate secure session token and record session with explicit AuthScope (SCHOOL vs PLATFORM)
export async function createSession(
  user: User,
  req?: Request,
  options?: { scope?: AuthScope; platformIdentityId?: string | null }
): Promise<string> {
  const sessionId = 'ses_' + crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

  let isPlatformScope =
    options?.scope === 'PLATFORM' ||
    user.scope === 'PLATFORM' ||
    Boolean(user.platformIdentityId) ||
    user.organizationId === null;

  let platId = isPlatformScope ? (options?.platformIdentityId || user.platformIdentityId || null) : null;
  if (isPlatformScope && !platId) {
    try {
      const plat = await db
        .select()
        .from(platformIdentities)
        .where(and(eq(platformIdentities.userId, user.id), eq(platformIdentities.status, 'ACTIVE')))
        .limit(1);
      if (plat.length > 0) {
        platId = plat[0].id;
      }
    } catch {
      // ignore
    }
  }

  const scope: AuthScope = isPlatformScope ? 'PLATFORM' : 'SCHOOL';
  const orgId = isPlatformScope ? null : user.organizationId;

  if (scope === 'SCHOOL' && !orgId) {
    throw new Error('Une session scolaire requiert impérativement un identifiant d’établissement (organizationId).');
  }

  const payloadData: SessionTokenData = {
    sid: sessionId,
    id: user.id,
    scope,
    organizationId: orgId,
    platformIdentityId: platId,
    role: isPlatformScope ? null : (user.role || null),
    institutionalId: isPlatformScope ? null : (user.institutionalId || null),
    exp: expiresAt.getTime(),
  };

  const payload = JSON.stringify(payloadData);
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  const token = Buffer.from(payload).toString('base64url') + '.' + signature;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  const userAgent = req?.headers['user-agent'] || '';
  const ipAddress = req?.ip || req?.socket.remoteAddress || 'unknown';

  // Rule 3: Session DB obligatoire. Si la création de session DB échoue, ne JAMAIS retourner de token.
  await db.insert(sessions).values({
    id: sessionId,
    organizationId: orgId,
    userId: user.id,
    tokenHash,
    scope,
    platformIdentityId: platId,
    userAgent: typeof userAgent === 'string' ? userAgent.substring(0, 255) : '',
    ipAddress: typeof ipAddress === 'string' ? ipAddress.substring(0, 45) : '',
    expiresAt,
    isRevoked: false,
  });

  return token;
}

// Backwards-compatible synchronous helper
export function createSessionToken(user: User): string {
  const sessionId = 'ses_' + crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const isPlatformScope = user.scope === 'PLATFORM' || user.organizationId === null;
  const scope: AuthScope = isPlatformScope ? 'PLATFORM' : 'SCHOOL';
  const payloadData: SessionTokenData = {
    sid: sessionId,
    id: user.id,
    scope,
    organizationId: isPlatformScope ? null : user.organizationId,
    platformIdentityId: isPlatformScope ? (user.platformIdentityId || null) : null,
    role: user.role,
    institutionalId: user.institutionalId,
    exp: expiresAt.getTime(),
  };
  const payload = JSON.stringify(payloadData);
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return Buffer.from(payload).toString('base64url') + '.' + signature;
}

// Verify session token
export function verifySessionToken(token: string): SessionTokenData | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    const [payloadB64, signature] = parts;
    const payloadStr = Buffer.from(payloadB64, 'base64url').toString('utf8');
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadStr).digest('hex');
    const supplied = Buffer.from(signature, 'hex');
    const expected = Buffer.from(expectedSig, 'hex');
    if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return null;
    const data = JSON.parse(payloadStr);
    if (
      !data || typeof data.id !== 'string' || !data.id ||
      !['SCHOOL', 'PLATFORM'].includes(data.scope) ||
      !Number.isFinite(data.exp) || Date.now() > data.exp
    ) return null;
    return data;
  } catch {
    return null;
  }
}

// Revoke session token
export async function revokeSession(token: string): Promise<boolean> {
  try {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    await db.update(sessions).set({ isRevoked: true }).where(eq(sessions.tokenHash, tokenHash));
    return true;
  } catch {
    return false;
  }
}

// Revoke all sessions for a user (e.g. on password change)
export async function revokeAllUserSessions(userId: string): Promise<boolean> {
  try {
    await db.update(sessions).set({ isRevoked: true }).where(eq(sessions.userId, userId));
    return true;
  } catch {
    return false;
  }
}

// Hash password with bcrypt
export async function hashPassword(password: string): Promise<string> {
  return await bcrypt.hash(password, 12);
}

// Verify password
export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return await bcrypt.compare(password, hash);
}

// CSRF Double Submit Helpers
export function generateCsrfToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function setCsrfCookie(res: Response, token?: string): string {
  const csrfToken = token || generateCsrfToken();
  res.cookie('sh_csrf', csrfToken, {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  return csrfToken;
}

export function isStrictSameOrigin(originOrReferer: string, req: Request): boolean {
  try {
    const parsed = new URL(originOrReferer);
    const hostHeader = (req.headers.host || '').trim();
    if (!hostHeader) return false;

    // hostHeader is "hostname:port" or "hostname"
    const [expectedHost, expectedPortRaw] = hostHeader.split(':');
    const reqIsHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    const defaultHostPort = reqIsHttps ? '443' : '80';
    const expectedPort = expectedPortRaw || defaultHostPort;

    const originPort = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
    const originProtocol = parsed.protocol;

    // 1. Hostname must match strictly
    if (parsed.hostname.toLowerCase() !== expectedHost.toLowerCase()) {
      return false;
    }

    // 2. Port must match strictly
    if (originPort !== expectedPort) {
      return false;
    }

    // 3. Protocol must match strictly
    if (reqIsHttps && originProtocol !== 'https:') {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  // Exempt unauthenticated onboarding / auth entry points
  if (
    req.path.includes('/platform-bootstrap') ||
    req.path.includes('/bootstrap/platform-admin') ||
    req.path.includes('/auth/status') ||
    req.path.includes('/auth/login') ||
    req.path.includes('/auth/mfa-verify') ||
    req.path.includes('/auth/activate') ||
    req.path.includes('/auth/forgot-password') ||
    req.path.includes('/auth/reset-password') ||
    req.path.includes('/auth/verify') ||
    req.path.includes('/school-requests') ||
    req.path.includes('/public/admissions')
  ) {
    return next();
  }

  // If request has Bearer authorization header, CSRF double-submit cookie doesn't apply
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return next();
  }

  const cookieToken = req.cookies?.sh_csrf;
  const headerToken = (req.headers['x-csrf-token'] as string) || (req.headers['x-xsrf-token'] as string);

  // If valid double-submit CSRF token is provided, verify it cryptographically
  if (cookieToken && headerToken) {
    try {
      const cookieBuf = Buffer.from(cookieToken);
      const headerBuf = Buffer.from(headerToken);
      if (cookieBuf.length === headerBuf.length && crypto.timingSafeEqual(cookieBuf, headerBuf)) {
        return next();
      }
      return res.status(403).json({ error: 'Protection CSRF: Jeton CSRF invalide.' });
    } catch {
      return res.status(403).json({ error: 'Protection CSRF: Échec de validation du jeton.' });
    }
  }

  // If no CSRF token provided, enforce strict same-origin verification
  const originHeader = (req.headers.origin as string) || (req.headers.referer as string);
  if (!originHeader) {
    return res.status(403).json({ error: 'Protection CSRF: Jeton CSRF ou en-tête d’origine manquant.' });
  }

  if (!isStrictSameOrigin(originHeader, req)) {
    return res.status(403).json({ error: 'Protection CSRF: Origine de la requête non autorisée.' });
  }

  next();
}

// Middleware: Require Auth & Multi-tenant Check
export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : (req.cookies?.sh_session as string);

  if (!token) {
    return res.status(401).json({ error: 'Non authentifié. Veuillez vous connecter.' });
  }

  const sessionPayload = verifySessionToken(token);
  if (!sessionPayload) {
    return res.status(401).json({ error: 'Session invalide ou expirée.' });
  }

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  req.tokenHash = tokenHash;

  try {
    // Rule 3: Session DB obligatoire
    const dbSessionList = await db.select().from(sessions).where(eq(sessions.tokenHash, tokenHash)).limit(1);
    const dbSession = dbSessionList[0];
    if (!dbSession) {
      return res.status(401).json({ error: 'Session inexistante ou non enregistrée. Reconnexion requise.' });
    }

    // The signed token and server-side session row must describe the same identity and scope.
    if (
      dbSession.userId !== sessionPayload.id ||
      dbSession.scope !== sessionPayload.scope ||
      (dbSession.scope === 'SCHOOL' && dbSession.organizationId !== sessionPayload.organizationId) ||
      (dbSession.scope === 'PLATFORM' && dbSession.platformIdentityId !== sessionPayload.platformIdentityId)
    ) {
      return res.status(401).json({ error: 'Incohérence de session détectée. Reconnexion requise.' });
    }

    if (dbSession.isRevoked) {
      return res.status(401).json({ error: 'Session révoquée. Veuillez vous reconnecter.' });
    }

    if (new Date(dbSession.expiresAt).getTime() < Date.now()) {
      return res.status(401).json({ error: 'Session expirée. Veuillez vous reconnecter.' });
    }

    const userList = await db.select().from(users).where(eq(users.id, sessionPayload.id)).limit(1);
    const user = userList[0];
    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'Utilisateur inactif ou introuvable.' });
    }

    // Strict Scope & Tenant Isolation verification:
    const isPlatform = dbSession.scope === 'PLATFORM';

    if (isPlatform) {
      if (sessionPayload.scope !== 'PLATFORM') {
        return res.status(403).json({ error: 'Incohérence de périmètre d’authentification. Accès refusé.' });
      }

      // Platform identity verification from platform_identities
      const platIdentityList = await db
        .select()
        .from(platformIdentities)
        .where(and(eq(platformIdentities.id, sessionPayload.platformIdentityId!), eq(platformIdentities.userId, user.id), eq(platformIdentities.status, 'ACTIVE')))
        .limit(1);

      if (platIdentityList.length === 0) {
        return res.status(403).json({ error: 'Accès réservé exclusivement à l’administration de la plateforme.' });
      }

      req.user = {
        id: user.id,
        organizationId: null,
        scope: 'PLATFORM',
        platformIdentityId: platIdentityList[0].id,
        institutionalId: null,
        email: user.email,
        role: null, // Platform Admin is an AuthScope, not a School Role
        fullName: user.fullName,
        phone: user.phone || '',
        avatarUrl: user.avatarUrl || '',
        bio: user.bio || '',
        publicKeyE2ee: user.publicKeyE2ee || '',
        keyVersion: user.keyVersion || 1,
        keyFingerprint: user.keyFingerprint || '',
        mfaEnabled: platIdentityList[0].mfaEnabled,
        isActive: user.isActive,
        createdAt: user.createdAt.toISOString(),
      };
    } else {
      // School user verification: MUST have organizationId
      if (!user.organizationId || !sessionPayload.organizationId || !dbSession.organizationId) {
        return res.status(403).json({ error: 'Établissement non valide pour cet utilisateur scolaire.' });
      }

      if (user.organizationId !== sessionPayload.organizationId || dbSession.organizationId !== sessionPayload.organizationId) {
        return res.status(403).json({ error: 'Échec d’isolation multi-tenant. Accès refusé.' });
      }

      req.user = {
        id: user.id,
        organizationId: user.organizationId,
        scope: 'SCHOOL',
        platformIdentityId: null,
        institutionalId: user.institutionalId,
        email: user.email,
        role: user.role as Role,
        fullName: user.fullName,
        phone: user.phone || '',
        avatarUrl: user.avatarUrl || '',
        bio: user.bio || '',
        publicKeyE2ee: user.publicKeyE2ee || '',
        keyVersion: user.keyVersion || 1,
        keyFingerprint: user.keyFingerprint || '',
        mfaEnabled: false,
        isActive: user.isActive,
        createdAt: user.createdAt.toISOString(),
      };
    }

    next();
  } catch (error) {
    console.error('Auth verification error', error);
    return res.status(500).json({ error: 'Erreur interne lors de la vérification de session.' });
  }
}

// Directive 16: Explicit guards
export const requireAuthenticatedUser = requireAuth;

// Middleware: Require School User scope
export function requireSchoolUser(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Non authentifié.' });
  }
  if (req.user.scope !== 'SCHOOL' || !req.user.organizationId) {
    return res.status(403).json({ error: 'Accès réservé aux utilisateurs d’un établissement scolaire.' });
  }
  next();
}

// Middleware: Require Platform Admin scope backed by platform_identities
export async function requirePlatformAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Non authentifié.' });
  }
  if (req.user.scope !== 'PLATFORM' || req.user.organizationId !== null || !req.user.platformIdentityId) {
    return res.status(403).json({ error: 'Accès réservé exclusivement à l’administration globale de la plateforme.' });
  }
  try {
    const platformIdentity = await db
      .select()
      .from(platformIdentities)
      .where(and(eq(platformIdentities.id, req.user.platformIdentityId), eq(platformIdentities.userId, req.user.id), eq(platformIdentities.status, 'ACTIVE')))
      .limit(1);

    if (platformIdentity.length === 0) {
      return res.status(403).json({ error: 'Accès réservé exclusivement à l’administration globale de la plateforme.' });
    }
    next();
  } catch (err) {
    console.error('requirePlatformAdmin error', err);
    return res.status(500).json({ error: 'Erreur lors de la vérification des droits plateforme.' });
  }
}

// Middleware: Require Platform Permission
export function requirePlatformPermission(permission: PlatformPermission | string) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Non authentifié.' });
    }
    if (req.user.scope !== 'PLATFORM' || req.user.organizationId !== null || !req.user.platformIdentityId) {
      return res.status(403).json({ error: 'Accès réservé exclusivement à l’administration globale de la plateforme.' });
    }
    try {
      const platformIdentity = await db
        .select()
        .from(platformIdentities)
        .where(and(eq(platformIdentities.id, req.user.platformIdentityId), eq(platformIdentities.userId, req.user.id), eq(platformIdentities.status, 'ACTIVE')))
        .limit(1);

      if (platformIdentity.length === 0) {
        return res.status(403).json({ error: 'Accès réservé exclusivement à l’administration globale de la plateforme.' });
      }

      const permRecord = await db
        .select()
        .from(platformPermissions)
        .where(
          and(
            eq(platformPermissions.platformIdentityId, platformIdentity[0].id),
            eq(platformPermissions.permission, permission)
          )
        )
        .limit(1);

      if (permRecord.length === 0) {
        return res.status(403).json({
          error: `Permission insuffisante : l’action requiert le privilège '${permission}'.`,
        });
      }
      next();
    } catch (err) {
      console.error('requirePlatformPermission error', err);
      return res.status(500).json({ error: 'Erreur lors de la vérification des permissions plateforme.' });
    }
  };
}

// Middleware: Require School Permission
export function requireSchoolPermission(allowedRoles: Role[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Non authentifié.' });
    }
    if (req.user.scope !== 'SCHOOL' || !req.user.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux utilisateurs scolaires.' });
    }
    if (!req.user.role || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Accès refusé. Droits scolaires insuffisants.' });
    }
    next();
  };
}

// Require an explicitly granted school-personnel capability. A DIRECTION role alone
// never grants access to confidential HR, payroll, health, or safeguarding records.
export function requirePersonnelPermission(permission: string) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Non authentifié.' });
    const staffRoles: Role[] = ['DIRECTION', 'ADMINISTRATION', 'COMPTABILITE', 'RH', 'SERVICES_SCOLAIRES'];
    if (req.user.scope !== 'SCHOOL' || !req.user.organizationId || !req.user.role || !staffRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Accès réservé au personnel scolaire habilité.' });
    }
    try {
      const profiles = await db.select({ id: personnel.id }).from(personnel).where(and(
        eq(personnel.organizationId, req.user.organizationId),
        eq(personnel.userId, req.user.id),
        eq(personnel.status, 'ACTIVE'),
      ));
      // Baseline Direction authority covers ordinary personnel creation only.
      // Sensitive HR fields and all other staff capabilities still require grants.
      if (req.user.role === 'DIRECTION' && permission === 'personnel.create') return next();
      // Ambiguous legacy account-to-profile links must never combine grants
      // or select an arbitrary profile for authorization.
      if (profiles.length !== 1) {
        return res.status(403).json({ error: 'Une fiche de personnel active unique est requise pour cette habilitation.', requiredPermission: permission });
      }
      const grant = await db
        .select({ id: personnelPermissions.id })
        .from(personnelPermissions)
        .where(and(
          eq(personnelPermissions.organizationId, req.user.organizationId),
          eq(personnelPermissions.personnelId, profiles[0].id),
          eq(personnelPermissions.permission, permission),
          isNull(personnelPermissions.revokedAt),
          or(isNull(personnelPermissions.expiresAt), gt(personnelPermissions.expiresAt, new Date())),
        ))
        .limit(1);
      if (grant.length === 0) {
        return res.status(403).json({ error: 'Permission insuffisante pour cette donnée confidentielle.', requiredPermission: permission });
      }
      return next();
    } catch (error) {
      console.error('Personnel permission verification failed:', error);
      return res.status(500).json({ error: 'Impossible de vérifier les autorisations.' });
    }
  };
}

// Operational actions require an explicit, active grant for every staff role,
// including DIRECTION. The role alone is not an operational permission.
const DIRECTION_DEFAULT_OPERATIONAL_PERMISSIONS = new Set([
  // Ordinary school operations retained in the Director's baseline role.
  'students.manage',
  'guardians.manage',
  'academic.structure.manage',
  'academic.timetables.manage',
  // The approved six-module scope includes maintenance oversight.
  'maintenance.read',
  'maintenance.manage',
]);

export function requireOperationalPermission(permission: string) {
  const staffPermission = requirePersonnelPermission(permission);
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Non authentifié.' });
    if (req.user.scope !== 'SCHOOL' || !req.user.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux utilisateurs scolaires.' });
    }
    // Director's baseline includes read-only student/guardian oversight.
    // Mutations and specialized support-plan records still require explicit grants.
    if (req.user.role === 'DIRECTION' && (
      ['students.read', 'guardians.read', 'personnel.read'].includes(permission) ||
      DIRECTION_DEFAULT_OPERATIONAL_PERMISSIONS.has(permission)
    )) {
      return next();
    }
    return staffPermission(req, res, next);
  };
}

// Teachers retain their established academic workflow. Direction must hold
// an explicit permission for the same write action.
export function requireDirectionOrTeacherPermission(permission: string) {
  const directorGrant = requirePersonnelPermission(permission);
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Non authentifié.' });
    if (req.user.scope !== 'SCHOOL' || !req.user.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux utilisateurs scolaires.' });
    }
    if (req.user.role === 'PROFESSEUR') return next();
    if (req.user.role === 'DIRECTION') return directorGrant(req, res, next);
    return res.status(403).json({ error: 'Action pédagogique non autorisée.' });
  };
}

// Directory reads are shared with their established owner roles. Administration
// staff require an explicit tenant-scoped grant before seeing full student records.
export function requireStudentDirectoryPermission(permission: string) {
  const staffPermission = requirePersonnelPermission(permission);
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Non authentifié.' });
    if (req.user.scope !== 'SCHOOL' || !req.user.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux utilisateurs scolaires.' });
    }
    if (req.user.role === 'ADMINISTRATION') return staffPermission(req, res, next);
    if (['DIRECTION', 'PROFESSEUR', 'ELEVE', 'PARENT'].includes(req.user.role || '')) return next();
    return res.status(403).json({ error: 'Accès aux dossiers élèves non autorisé.' });
  };
}

export function requireGuardianDirectoryPermission(permission: string) {
  const staffPermission = requirePersonnelPermission(permission);
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Non authentifié.' });
    if (req.user.scope !== 'SCHOOL' || !req.user.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux utilisateurs scolaires.' });
    }
    if (req.user.role === 'ADMINISTRATION') return staffPermission(req, res, next);
    if (req.user.role === 'DIRECTION' || req.user.role === 'PARENT') return next();
    return res.status(403).json({ error: 'Accès aux dossiers des parents non autorisé.' });
  };
}

export function requireDocumentDirectoryPermission(permission: string) {
  const staffPermission = requirePersonnelPermission(permission);
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Non authentifié.' });
    if (req.user.scope !== 'SCHOOL' || !req.user.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux utilisateurs scolaires.' });
    }
    if (req.user.role === 'DIRECTION') return next();
    if (req.user.role === 'ADMINISTRATION') return staffPermission(req, res, next);
    if (['PROFESSEUR', 'ELEVE', 'PARENT'].includes(req.user.role || '')) return next();
    return res.status(403).json({ error: 'Accès aux documents non autorisé.' });
  };
}

export function requireDocumentUploadPermission(permission: string) {
  const staffPermission = requirePersonnelPermission(permission);
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Non authentifié.' });
    if (req.user.scope !== 'SCHOOL' || !req.user.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux utilisateurs scolaires.' });
    }
    if (req.user.role === 'PROFESSEUR') return next();
    if (req.user.role === 'DIRECTION' || req.user.role === 'ADMINISTRATION') return staffPermission(req, res, next);
    return res.status(403).json({ error: 'Téléversement de documents non autorisé.' });
  };
}

// Finance routes are shared with parents and students. This guard preserves their
// object-scoped access while requiring explicit finance capabilities for accounting staff.
export function requireFinanceStaffPermission(permission: string) {
  const staffPermission = requirePersonnelPermission(permission);
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Non authentifié.' });
    if (req.user.scope !== 'SCHOOL' || !req.user.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux utilisateurs scolaires.' });
    }
    if (req.user.role === 'COMPTABILITE' || req.user.role === 'DIRECTION') return staffPermission(req, res, next);
    if (req.user.role === 'ELEVE' || req.user.role === 'PARENT') return next();
    return res.status(403).json({ error: 'Accès financier non autorisé.' });
  };
}

// Middleware: Require MFA
export function requireMFA(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Non authentifié.' });
  }
  if (!req.user.mfaEnabled) {
    return res.status(403).json({ error: 'Authentification multifacteur (MFA) requise pour cette action.' });
  }
  next();
}

// Middleware: Require Specific Role(s)
export function requireRole(allowedRoles: Role[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Non authentifié.' });
    }
    if (!req.user.role || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Accès refusé. Droits insuffisants pour cette action.' });
    }
    next();
  };
}

export interface GeneratedActivationCode {
  rawCode: string;
  codeHash: string;
  codeMasked: string;
  expiresAt: Date;
}

/**
 * Generate secure single-use activation code with cryptographic hash and masked representation.
 * Raw code is returned strictly once to the authorized initiator, only hash and mask are stored.
 */
export function generateActivationCode(prefix = 'ACT'): GeneratedActivationCode {
  const randomPart = crypto.randomBytes(4).toString('hex').toUpperCase();
  const rawCode = `${prefix}-${randomPart}`;
  const codeHash = crypto.createHash('sha256').update(rawCode).digest('hex');
  const codeMasked = `${prefix}-****-${rawCode.slice(-3)}`;
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days
  return {
    rawCode,
    codeHash,
    codeMasked,
    expiresAt,
  };
}

/**
 * Cryptographic MFA Challenge Token for Platform Admin
 */
export function createMfaChallengeToken(user: User): string {
  const payload = JSON.stringify({
    uid: user.id,
    purpose: 'PLATFORM_MFA',
    exp: Date.now() + 5 * 60 * 1000, // 5 minutes
    salt: crypto.randomBytes(16).toString('hex'),
  });
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return Buffer.from(payload).toString('base64url') + '.' + sig;
}

export function verifyMfaChallengeToken(token: string): { uid: string } | null {
  try {
    const [payloadB64, sig] = token.split('.');
    if (!payloadB64 || !sig) return null;
    const payloadStr = Buffer.from(payloadB64, 'base64url').toString('utf8');
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadStr).digest('hex');
    const sigBuf = Buffer.from(sig);
    const expSigBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expSigBuf.length || !crypto.timingSafeEqual(sigBuf, expSigBuf)) return null;
    const data = JSON.parse(payloadStr);
    if (data.purpose !== 'PLATFORM_MFA') return null;
    if (Date.now() > data.exp) return null;
    return { uid: data.uid };
  } catch {
    return null;
  }
}

/**
 * Cryptographic Reauthentication Token for Sensitive Actions
 */
export function createReauthToken(userId: string): string {
  const payload = JSON.stringify({
    uid: userId,
    purpose: 'CRITICAL_ACTION_REAUTH',
    exp: Date.now() + 5 * 60 * 1000, // 5 minutes
    salt: crypto.randomBytes(16).toString('hex'),
  });
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return Buffer.from(payload).toString('base64url') + '.' + sig;
}

export function verifyReauthToken(token: string, expectedUserId: string): boolean {
  try {
    const [payloadB64, sig] = token.split('.');
    if (!payloadB64 || !sig) return false;
    const payloadStr = Buffer.from(payloadB64, 'base64url').toString('utf8');
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadStr).digest('hex');
    const sigBuf = Buffer.from(sig);
    const expSigBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expSigBuf.length || !crypto.timingSafeEqual(sigBuf, expSigBuf)) return false;
    const data = JSON.parse(payloadStr);
    if (data.purpose !== 'CRITICAL_ACTION_REAUTH') return false;
    if (data.uid !== expectedUserId) return false;
    if (Date.now() > data.exp) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Middleware: Require Reauthentication for Critical / Sensitive Actions
 */
export async function requireReauth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Non authentifié.' });
  }

  // Check 1: X-Reauth-Token header
  const reauthToken = req.headers['x-reauth-token'] as string;
  if (reauthToken && verifyReauthToken(reauthToken, req.user.id)) {
    return next();
  }

  // Check 2: Inline password reauthentication in header or body
  const reauthPassword = (req.headers['x-reauth-password'] as string) || req.body?.reauthPassword;
  if (reauthPassword && typeof reauthPassword === 'string') {
    const userList = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, req.user.id)).limit(1);
    if (userList[0] && (await comparePassword(reauthPassword, userList[0].passwordHash))) {
      return next();
    }
  }

  return res.status(428).json({
    error: 'Cette action sensible requiert une réauthentification par mot de passe.',
    code: 'REAUTH_REQUIRED',
  });
}

export const requireReauthentication = requireReauth;
