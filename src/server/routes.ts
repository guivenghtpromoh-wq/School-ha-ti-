import { Router, Response } from 'express';
import crypto from 'crypto';
import { db } from '../db/index.ts';
import {
  organizations,
  academicYears,
  terms,
  users,
  sessions,
  activationCodes,
  classes,
  subjects,
  teachers,
  teacherAssignments,
  students,
  guardians,
  studentGuardians,
  timetables,
  attendanceSessions,
  attendanceRecords,
  assessments,
  grades,
  gradeHistory,
  reportCards,
  admissions,
  assignments,
  assignmentSubmissions,
  courses,
  lessons,
  quizzes,
  quizQuestions,
  quizAttempts,
  posts,
  comments,
  reactions,
  follows,
  socialReports,
  groups,
  groupMembers,
  conversations,
  conversationMembers,
  messages,
  calls,
  callParticipants,
  invoices,
  cashRegisters,
  cashSessions,
  payments,
  receipts,
  accounts,
  journalEntries,
  journalLines,
  hrEmployees,
  hrContracts,
  hrLeaves,
  hrPayroll,
  libraryBooks,
  libraryLoans,
  transportVehicles,
  transportRoutes,
  transportAssignments,
  canteenMenus,
  canteenSubscriptions,
  inventoryItems,
  inventoryTransactions,
  maintenanceTickets,
  healthRecords,
  disciplineIncidents,
  documents,
  notifications,
  auditLogs,
  documentSequences,
} from '../db/schema.ts';
import { eq, and, desc, sql, count, inArray } from 'drizzle-orm';
import {
  AuthenticatedRequest,
  requireAuth,
  requireRole,
  hashPassword,
  comparePassword,
  createSession,
  revokeSession,
  revokeAllUserSessions,
  setCsrfCookie,
} from './auth.ts';
import { logAudit } from './audit.ts';
import { uploadFile, getLocalFilePath } from './storage.ts';
import {
  loginSchema,
  activateSchema,
  changePasswordSchema,
  publicKeySchema,
  classCreateSchema,
  subjectCreateSchema,
  teacherCreateSchema,
  studentCreateSchema,
  guardianCreateSchema,
  attendanceSessionSchema,
  timetableCreateSchema,
  assessmentCreateSchema,
  assessmentStatusSchema,
  gradesSubmitSchema,
  courseCreateSchema,
  lessonCreateSchema,
  assignmentCreateSchema,
  invoiceCreateSchema,
  paymentCreateSchema,
  postCreateSchema,
  commentCreateSchema,
} from './validation.ts';
import {
  requireStudentAccess,
  requireParentChildAccess,
  requireTeacherClassAccess,
  requireTeacherSubjectAccess,
  requireAssessmentAccess,
  requireFinanceAccess,
  requireConversationMembership,
  getTeacherForUser,
  getGuardianForUser,
  getStudentForUser,
} from './authorization.ts';
import { computeKeyFingerprint } from '../utils/crypto.ts';

// Central error handler without internal leak
export function sendError(res: Response, err: any, req?: AuthenticatedRequest, context?: string) {
  const requestId = crypto.randomUUID();
  console.error(`[API_ERROR] [${requestId}] [${context || 'REQUEST'}] User:${req?.user?.id || 'anon'} Org:${req?.user?.organizationId || 'none'}`, err);
  if (err?.name === 'ZodError') {
    return res.status(400).json({ error: err.issues?.[0]?.message || 'Données invalides.' });
  }
  if (err?.status && typeof err.status === 'number') {
    return res.status(err.status).json({ error: err.message });
  }
  return res.status(500).json({ error: 'Une erreur interne est survenue. Veuillez réessayer.' });
}

// Atomic transactional sequence increment helper (strictly prevents race conditions under concurrency)
async function getNextSequenceNumber(txOrDb: any, orgId: string, sequenceType: 'RECEIPT' | 'JOURNAL' | 'INVOICE'): Promise<number> {
  const result = await txOrDb.execute(
    sql`SELECT id, current_value FROM document_sequences WHERE organization_id = ${orgId} AND sequence_type = ${sequenceType} FOR UPDATE`
  );

  const rows = result.rows || result;
  if (!rows || rows.length === 0) {
    const seqId = 'seq_' + crypto.randomUUID();
    await txOrDb.execute(
      sql`INSERT INTO document_sequences (id, organization_id, sequence_type, current_value) VALUES (${seqId}, ${orgId}, ${sequenceType}, 1)`
    );
    return 1;
  } else {
    const currentVal = Number(rows[0].current_value || 0);
    const nextVal = currentVal + 1;
    await txOrDb.execute(
      sql`UPDATE document_sequences SET current_value = ${nextVal} WHERE id = ${rows[0].id}`
    );
    return nextVal;
  }
}

export const apiRouter = Router();

// ============================================================
// 1. AUTHENTICATION & INSTITUTIONAL AUTHORIZATION
// ============================================================

// Check system status (whether any establishment exists)
apiRouter.get('/auth/status', async (_req, res: Response) => {
  try {
    const orgs = await db.select().from(organizations).limit(1);
    res.json({ hasOrganization: orgs.length > 0 });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Secure Institutional Initialization (Restricted to Authorized Admin Key)
// Replaces public /register-organization. Strictly forbidden to create school from public form.
apiRouter.post('/admin/institutional-init', async (req, res: Response) => {
  try {
    const authHeader = req.headers['x-institutional-key'] as string;
    const expectedKey = process.env.INSTITUTIONAL_SECRET || process.env.INSTITUTIONAL_SETUP_KEY || (process.env.NODE_ENV !== 'production' ? 'SCHOOL_HAIT_INSTITUTIONAL_INIT_KEY_2026' : null);

    if (!expectedKey || authHeader !== expectedKey) {
      return res.status(403).json({ error: 'Accès refusé. Clé d’autorisation institutionnelle invalide ou non configurée.' });
    }

    const { schoolName, schoolCode, address, phone, email, adminFullName, adminEmail, adminPassword } = req.body;
    if (!schoolName || !schoolCode || !adminEmail || !adminPassword || !adminFullName) {
      return res.status(400).json({ error: 'Tous les champs institutionnels obligatoires doivent être renseignés.' });
    }

    const existingOrg = await db.select().from(organizations).where(eq(organizations.code, schoolCode.toUpperCase())).limit(1);
    if (existingOrg.length > 0) {
      return res.status(400).json({ error: 'Un établissement avec ce code institutionnel existe déjà.' });
    }

    const orgId = 'org_' + crypto.randomUUID();
    const adminUserId = 'usr_' + crypto.randomUUID();

    // 1. Create Organization
    await db.insert(organizations).values({
      id: orgId,
      name: schoolName,
      code: schoolCode.toUpperCase(),
      address: address || '',
      phone: phone || '',
      email: email || '',
      currency: 'HTG',
      status: 'ACTIVE',
    });

    // 2. Create Academic Year & 3 Terms
    const currentYear = new Date().getFullYear();
    const academicYearId = 'ay_' + crypto.randomUUID();
    await db.insert(academicYears).values({
      id: academicYearId,
      organizationId: orgId,
      name: `${currentYear}-${currentYear + 1}`,
      startDate: `${currentYear}-09-01`,
      endDate: `${currentYear + 1}-06-30`,
      isCurrent: true,
      status: 'ACTIVE',
    });

    await db.insert(terms).values([
      { id: 'trm_' + crypto.randomUUID(), academicYearId, name: '1er Trimestre', termNumber: 1, startDate: `${currentYear}-09-01`, endDate: `${currentYear}-12-15` },
      { id: 'trm_' + crypto.randomUUID(), academicYearId, name: '2ème Trimestre', termNumber: 2, startDate: `${currentYear + 1}-01-05`, endDate: `${currentYear + 1}-03-31` },
      { id: 'trm_' + crypto.randomUUID(), academicYearId, name: '3ème Trimestre', termNumber: 3, startDate: `${currentYear + 1}-04-01`, endDate: `${currentYear + 1}-06-30` },
    ]);

    // 3. Create Direction Account
    const pwdHash = await hashPassword(adminPassword);
    await db.insert(users).values({
      id: adminUserId,
      organizationId: orgId,
      institutionalId: 'DIR-001',
      email: adminEmail.toLowerCase().trim(),
      passwordHash: pwdHash,
      role: 'DIRECTION',
      fullName: adminFullName,
      phone: phone || '',
      isActive: true,
    });

    // 4. Create Standard Cash Register & Chart of Accounts
    const cashRegisterId = 'cr_' + crypto.randomUUID();
    await db.insert(cashRegisters).values({
      id: cashRegisterId,
      organizationId: orgId,
      name: 'Caisse Principale',
      currentBalance: '0.00',
      isOpen: false,
    });

    await db.insert(accounts).values([
      { id: 'acc_caisse_' + crypto.randomUUID(), organizationId: orgId, code: '531', name: 'Caisse Principale (Espèces)', type: 'ASSET' },
      { id: 'acc_scolarite_' + crypto.randomUUID(), organizationId: orgId, code: '706', name: 'Produits de scolarité', type: 'REVENUE' },
      { id: 'acc_creance_' + crypto.randomUUID(), organizationId: orgId, code: '411', name: 'Créances élèves & familles', type: 'ASSET' },
      { id: 'acc_fournisseurs_' + crypto.randomUUID(), organizationId: orgId, code: '401', name: 'Fournisseurs', type: 'LIABILITY' },
      { id: 'acc_charges_' + crypto.randomUUID(), organizationId: orgId, code: '601', name: 'Achats et fournitures', type: 'EXPENSE' },
    ]);

    await logAudit({
      organizationId: orgId,
      userId: adminUserId,
      action: 'INSTITUTIONAL_INIT',
      entity: 'ORGANIZATION',
      entityId: orgId,
      details: `Établissement ${schoolName} (${schoolCode}) initialisé avec succès par processus institutionnel sécurisé.`,
    });

    res.status(201).json({
      success: true,
      message: 'Établissement initialisé avec succès.',
      organizationId: orgId,
      schoolCode: schoolCode.toUpperCase(),
      adminEmail: adminEmail.toLowerCase().trim(),
    });
  } catch (err: any) {
    console.error('Institutional init error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Login endpoint with credentials verification and cookie session
apiRouter.post('/auth/login', async (req, res: Response) => {
  try {
    const { schoolCode, identifier, password, role } = loginSchema.parse(req.body);
    const cleanId = identifier.trim().toLowerCase();

    // Multi-tenant organization resolution
    let targetOrgId: string | null = null;
    let targetOrg: any = null;

    if (schoolCode && schoolCode.trim()) {
      const orgList = await db
        .select()
        .from(organizations)
        .where(eq(organizations.code, schoolCode.trim().toUpperCase()))
        .limit(1);
      if (orgList.length === 0) {
        return res.status(401).json({ error: 'Établissement introuvable avec ce code institutionnel.' });
      }
      targetOrg = orgList[0];
      targetOrgId = targetOrg.id;
    } else {
      // If no schoolCode provided, check if only 1 active school exists in system
      const allOrgs = await db.select().from(organizations).where(eq(organizations.status, 'ACTIVE')).limit(2);
      if (allOrgs.length === 1) {
        targetOrg = allOrgs[0];
        targetOrgId = targetOrg.id;
      } else if (allOrgs.length > 1) {
        return res.status(400).json({ error: 'Veuillez renseigner le code de votre établissement.' });
      } else {
        return res.status(401).json({ error: 'Identifiants invalides.' });
      }
    }

    if (targetOrg.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Établissement inactif ou suspendu.' });
    }

    // Strictly scoped query by organizationId (prevents global cross-tenant leakage)
    const userList = await db
      .select()
      .from(users)
      .where(and(
        eq(users.organizationId, targetOrgId!),
        sql`(lower(${users.email}) = ${cleanId} OR lower(${users.institutionalId}) = ${cleanId})`
      ))
      .limit(1);

    const user = userList[0];
    if (!user) {
      return res.status(401).json({ error: 'Identifiants invalides.' });
    }

    if (!user.isActive) {
      return res.status(403).json({ error: 'Ce compte est inactif ou a été suspendu par la Direction.' });
    }

    if (role && user.role !== role) {
      return res.status(403).json({ error: `Ce compte n'est pas autorisé pour l'espace ${role}.` });
    }

    const match = await comparePassword(password, user.passwordHash);
    if (!match) {
      return res.status(401).json({ error: 'Identifiants invalides.' });
    }

    const userPayload = {
      id: user.id,
      organizationId: user.organizationId,
      institutionalId: user.institutionalId,
      email: user.email,
      role: user.role as any,
      fullName: user.fullName,
      phone: user.phone || '',
      avatarUrl: user.avatarUrl || '',
      bio: user.bio || '',
      publicKeyE2ee: user.publicKeyE2ee || '',
      keyVersion: user.keyVersion || 1,
      keyFingerprint: user.keyFingerprint || '',
      isActive: user.isActive,
      createdAt: user.createdAt.toISOString(),
    };

    const token = await createSession(userPayload, req);

    // Set secure HttpOnly cookie
    res.cookie('sh_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    setCsrfCookie(res);

    await logAudit({
      organizationId: user.organizationId,
      userId: user.id,
      action: 'LOGIN',
      entity: 'USER',
      entityId: user.id,
      details: `Connexion réussie (${user.role})`,
      ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress,
    });

    // Rule 4: Do not return token in JSON response
    res.json({
      user: userPayload,
      organization: targetOrg,
    });
  } catch (err: any) {
    return sendError(res, err, undefined, 'LOGIN');
  }
});

// Logout endpoint with session revocation
apiRouter.post('/auth/logout', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : (req.cookies?.sh_session as string);
    if (token) {
      await revokeSession(token);
    }
    res.clearCookie('sh_session');

    if (req.user) {
      await logAudit({
        organizationId: req.user.organizationId,
        userId: req.user.id,
        action: 'LOGOUT',
        entity: 'USER',
        entityId: req.user.id,
        details: 'Déconnexion session',
      });
    }

    res.json({ success: true, message: 'Déconnexion réussie.' });
  } catch (err: any) {
    return sendError(res, err, req, 'LOGOUT');
  }
});

// Activate account with institutional single-use code (Strict transaction & lock, hash-only)
apiRouter.post('/auth/activate', async (req, res: Response) => {
  try {
    const { code, password, email, phone } = activateSchema.parse(req.body);
    const cleanCode = code.trim().toUpperCase();
    const enteredHash = crypto.createHash('sha256').update(cleanCode).digest('hex');

    let createdUser: any = null;
    let targetOrg: any = null;

    // Strict transactional workflow with row lock to guarantee concurrency safety
    await db.transaction(async (tx: any) => {
      const actRows = await tx.execute(
        sql`SELECT id, organization_id, role, target_identifier, target_name, expires_at, is_revoked, is_used FROM activation_codes WHERE code_hash = ${enteredHash} FOR UPDATE`
      );

      const rows = actRows.rows || actRows;
      if (!rows || rows.length === 0) {
        throw { status: 400, message: 'Code d’activation invalide ou introuvable.' };
      }

      const actCode = rows[0];
      if (actCode.is_used) {
        throw { status: 400, message: 'Ce code d’activation a déjà été utilisé.' };
      }
      if (actCode.is_revoked) {
        throw { status: 400, message: 'Ce code d’activation a été révoqué par la Direction.' };
      }
      if (actCode.expires_at && new Date(actCode.expires_at).getTime() < Date.now()) {
        throw { status: 400, message: 'Ce code d’activation a expiré.' };
      }

      const userId = 'usr_' + crypto.randomUUID();
      const pwdHash = await hashPassword(password);
      const userEmail = email && email.trim() ? email.toLowerCase().trim() : `${actCode.target_identifier.toLowerCase()}@activation.schoolhait.local`;

      await tx.insert(users).values({
        id: userId,
        organizationId: actCode.organization_id,
        institutionalId: actCode.target_identifier,
        email: userEmail,
        passwordHash: pwdHash,
        role: actCode.role,
        fullName: actCode.target_name,
        phone: phone || '',
        isActive: true,
      });

      // Mark code consumed
      await tx
        .update(activationCodes)
        .set({ isUsed: true, usedByUserId: userId })
        .where(eq(activationCodes.id, actCode.id));

      // Link to role entity
      if (actCode.role === 'ELEVE') {
        await tx.update(students).set({ userId }).where(and(eq(students.organizationId, actCode.organization_id), eq(students.matricule, actCode.target_identifier)));
      } else if (actCode.role === 'PROFESSEUR') {
        await tx.update(teachers).set({ userId }).where(and(eq(teachers.organizationId, actCode.organization_id), eq(teachers.matricule, actCode.target_identifier)));
      } else if (actCode.role === 'PARENT') {
        await tx.update(guardians).set({ userId }).where(and(eq(guardians.organizationId, actCode.organization_id), eq(guardians.id, actCode.target_identifier)));
      }

      createdUser = {
        id: userId,
        organizationId: actCode.organization_id,
        institutionalId: actCode.target_identifier,
        email: userEmail,
        role: actCode.role,
        fullName: actCode.target_name,
        phone: phone || '',
        avatarUrl: '',
        bio: '',
        publicKeyE2ee: '',
        keyVersion: 1,
        keyFingerprint: '',
        isActive: true,
        createdAt: new Date().toISOString(),
      };
    });

    const orgList = await db.select().from(organizations).where(eq(organizations.id, createdUser.organizationId)).limit(1);
    targetOrg = orgList[0];

    const token = await createSession(createdUser, req);

    res.cookie('sh_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    setCsrfCookie(res);

    await logAudit({
      organizationId: createdUser.organizationId,
      userId: createdUser.id,
      action: 'ACCOUNT_ACTIVATED',
      entity: 'USER',
      entityId: createdUser.id,
      details: `Activation du compte pour ${createdUser.fullName} (${createdUser.role}) via code sécurisé.`,
    });

    // Rule 4: Do not return token in JSON response
    res.status(201).json({
      user: createdUser,
      organization: targetOrg,
    });
  } catch (err: any) {
    return sendError(res, err, undefined, 'ACTIVATE');
  }
});

// Me endpoint
apiRouter.get('/auth/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgList = await db.select().from(organizations).where(eq(organizations.id, req.user!.organizationId)).limit(1);
    res.json({
      user: req.user,
      organization: orgList[0],
    });
  } catch (err: any) {
    return sendError(res, err, req, 'ME');
  }
});

// Update E2EE Public Key
apiRouter.post('/auth/update-public-key', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { publicKeyE2ee } = publicKeySchema.parse(req.body);
    const fingerprint = await computeKeyFingerprint(publicKeyE2ee);

    const currentUserList = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
    const currentVer = currentUserList[0]?.keyVersion || 1;
    const newVer = currentVer + 1;

    await db
      .update(users)
      .set({
        publicKeyE2ee,
        keyVersion: newVer,
        keyFingerprint: fingerprint,
        keyUpdatedAt: new Date(),
      })
      .where(eq(users.id, req.user!.id));

    await logAudit({
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      action: 'KEY_ROTATED',
      entity: 'KEY',
      entityId: req.user!.id,
      details: `Clé publique E2EE mise à jour (Version ${newVer}, Empreinte: ${fingerprint})`,
    });

    res.json({ success: true, keyVersion: newVer, keyFingerprint: fingerprint });
  } catch (err: any) {
    return sendError(res, err, req, 'UPDATE_PUBLIC_KEY');
  }
});

// Change Password
apiRouter.post('/auth/change-password', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);

    const userList = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
    const user = userList[0];
    if (!user) return res.status(404).json({ error: 'Utilisateur introuvable.' });

    const match = await comparePassword(currentPassword, user.passwordHash);
    if (!match) {
      return res.status(401).json({ error: 'Le mot de passe actuel est incorrect.' });
    }

    const newHash = await hashPassword(newPassword);
    await db.update(users).set({ passwordHash: newHash }).where(eq(users.id, req.user!.id));

    // Revoke all existing sessions and create fresh session
    await revokeAllUserSessions(req.user!.id);
    const newToken = await createSession(req.user!, req);

    res.cookie('sh_session', newToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    setCsrfCookie(res);

    await logAudit({
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      action: 'PASSWORD_CHANGE',
      entity: 'USER',
      entityId: req.user!.id,
      details: 'Modification du mot de passe et révocation de toutes les sessions actives.',
    });

    // Rule 4: Do not return token in JSON
    res.json({ success: true, message: 'Mot de passe modifié avec succès.' });
  } catch (err: any) {
    return sendError(res, err, req, 'CHANGE_PASSWORD');
  }
});

// ============================================================
// 2. DIRECTION: CLASSES, SUBJECTS & ENROLLMENTS
// ============================================================

// Get Classes
apiRouter.get('/classes', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const classList = await db
      .select()
      .from(classes)
      .where(eq(classes.organizationId, req.user!.organizationId))
      .orderBy(classes.level, classes.name);
    res.json(classList);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create Class
apiRouter.post('/classes', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, level, section, room, capacity } = req.body;
    if (!name || !level) {
      return res.status(400).json({ error: 'Le nom et le niveau de la classe sont requis.' });
    }

    const id = 'cls_' + crypto.randomUUID();
    await db.insert(classes).values({
      id,
      organizationId: req.user!.organizationId,
      name,
      level,
      section: section || 'A',
      room: room || '',
      capacity: capacity ? parseInt(capacity) : 40,
    });

    await logAudit({
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      action: 'CREATE_CLASS',
      entity: 'CLASS',
      entityId: id,
      details: `Création de la classe ${name} (${level})`,
    });

    res.status(201).json({ id, name, level, section: section || 'A', room: room || '', capacity: capacity || 40 });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Subjects
apiRouter.get('/subjects', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const subjectList = await db
      .select()
      .from(subjects)
      .where(eq(subjects.organizationId, req.user!.organizationId))
      .orderBy(subjects.name);
    res.json(subjectList);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create Subject
apiRouter.post('/subjects', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, code, coefficient, color } = req.body;
    if (!name || !code) {
      return res.status(400).json({ error: 'Nom et code de la matière requis.' });
    }

    const id = 'sbj_' + crypto.randomUUID();
    await db.insert(subjects).values({
      id,
      organizationId: req.user!.organizationId,
      name,
      code: code.toUpperCase(),
      coefficient: coefficient ? parseInt(coefficient) : 1,
      color: color || '#0B3D2E',
    });

    res.status(201).json({ id, name, code: code.toUpperCase(), coefficient: coefficient || 1, color: color || '#0B3D2E' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Teachers
apiRouter.get('/teachers', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const teacherList = await db
      .select({
        id: teachers.id,
        organizationId: teachers.organizationId,
        userId: teachers.userId,
        matricule: teachers.matricule,
        specialty: teachers.specialty,
        hireDate: teachers.hireDate,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        isActive: users.isActive,
        activationCode: activationCodes.codeMasked,
      })
      .from(teachers)
      .innerJoin(users, eq(users.id, teachers.userId))
      .leftJoin(
        activationCodes,
        and(
          eq(activationCodes.organizationId, teachers.organizationId),
          eq(activationCodes.targetIdentifier, teachers.matricule),
          eq(activationCodes.isUsed, false)
        )
      )
      .where(eq(teachers.organizationId, req.user!.organizationId))
      .orderBy(users.fullName);

    res.json(teacherList);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create Teacher (Direction only)
apiRouter.post('/teachers', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { fullName, email, phone, specialty, hireDate } = req.body;
    let { matricule } = req.body;
    if (!fullName || !email) {
      return res.status(400).json({ error: 'Nom complet et email requis pour créer un enseignant.' });
    }

    const orgId = req.user!.organizationId;
    if (!matricule || !matricule.trim()) {
      matricule = 'TCH-' + new Date().getFullYear() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    }
    const cleanMatricule = matricule.trim().toUpperCase();

    // Check duplicate matricule
    const existing = await db
      .select()
      .from(teachers)
      .where(and(eq(teachers.organizationId, orgId), eq(teachers.matricule, cleanMatricule)))
      .limit(1);

    if (existing.length > 0) {
      return res.status(400).json({ error: 'Un enseignant avec ce matricule existe déjà.' });
    }

    const userId = 'usr_' + crypto.randomUUID();
    const teacherId = 'tch_' + crypto.randomUUID();
    const actCode = 'ACT-TCH-' + crypto.randomBytes(3).toString('hex').toUpperCase();

    // Generate random initial password hash
    const initialPwd = crypto.randomBytes(8).toString('hex');
    const pwdHash = await hashPassword(initialPwd);

    await db.insert(users).values({
      id: userId,
      organizationId: orgId,
      institutionalId: cleanMatricule,
      email: email.toLowerCase().trim(),
      passwordHash: pwdHash,
      role: 'PROFESSEUR',
      fullName,
      phone: phone || '',
      isActive: true,
    });

    await db.insert(teachers).values({
      id: teacherId,
      organizationId: orgId,
      userId,
      matricule: cleanMatricule,
      specialty: specialty || '',
      hireDate: hireDate || new Date().toISOString().split('T')[0],
    });

    await db.insert(activationCodes).values({
      id: 'act_' + crypto.randomUUID(),
      organizationId: orgId,
      code: actCode,
      role: 'PROFESSEUR',
      targetIdentifier: cleanMatricule,
      targetName: fullName,
      isUsed: false,
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'CREATE_TEACHER',
      entity: 'TEACHER',
      entityId: teacherId,
      details: `Enregistrement du professeur ${fullName} (${cleanMatricule})`,
    });

    res.status(201).json({
      id: teacherId,
      userId,
      fullName,
      email,
      matricule: cleanMatricule,
      activationCode: actCode,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Students
apiRouter.get('/students', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentList = await db
      .select({
        id: students.id,
        organizationId: students.organizationId,
        userId: students.userId,
        matricule: students.matricule,
        firstName: students.firstName,
        lastName: students.lastName,
        gender: students.gender,
        birthDate: students.birthDate,
        classId: students.classId,
        className: classes.name,
        status: students.status,
        activationCode: activationCodes.codeMasked,
      })
      .from(students)
      .leftJoin(classes, eq(classes.id, students.classId))
      .leftJoin(
        activationCodes,
        and(
          eq(activationCodes.organizationId, students.organizationId),
          eq(activationCodes.targetIdentifier, students.matricule),
          eq(activationCodes.isUsed, false)
        )
      )
      .where(eq(students.organizationId, req.user!.organizationId))
      .orderBy(students.lastName, students.firstName);

    res.json(studentList);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create Student (Direction only)
apiRouter.post('/students', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { firstName, lastName, gender, classId } = req.body;
    let { matricule, birthDate, dateOfBirth } = req.body;
    const finalBirthDate = birthDate || dateOfBirth || '2010-01-01';

    if (!firstName || !lastName) {
      return res.status(400).json({ error: 'Prénom et nom requis pour inscrire un élève.' });
    }

    const orgId = req.user!.organizationId;
    if (!matricule || !matricule.trim()) {
      matricule = 'ELV-' + new Date().getFullYear() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    }
    const cleanMatricule = matricule.trim().toUpperCase();

    const existing = await db
      .select()
      .from(students)
      .where(and(eq(students.organizationId, orgId), eq(students.matricule, cleanMatricule)))
      .limit(1);

    if (existing.length > 0) {
      return res.status(400).json({ error: 'Un élève avec ce matricule existe déjà.' });
    }

    const studentId = 'std_' + crypto.randomUUID();
    const actCode = 'ACT-ELV-' + crypto.randomBytes(3).toString('hex').toUpperCase();

    await db.insert(students).values({
      id: studentId,
      organizationId: orgId,
      matricule: cleanMatricule,
      firstName,
      lastName,
      gender: gender || 'M',
      birthDate: finalBirthDate,
      classId: classId || null,
      status: 'ENROLLED',
    });

    await db.insert(activationCodes).values({
      id: 'act_' + crypto.randomUUID(),
      organizationId: orgId,
      code: actCode,
      role: 'ELEVE',
      targetIdentifier: cleanMatricule,
      targetName: `${firstName} ${lastName}`,
      isUsed: false,
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'CREATE_STUDENT',
      entity: 'STUDENT',
      entityId: studentId,
      details: `Inscription élève ${firstName} ${lastName} (${cleanMatricule})`,
    });

    res.status(201).json({
      id: studentId,
      firstName,
      lastName,
      matricule: cleanMatricule,
      activationCode: actCode,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// 3. ACADEMIC: ATTENDANCE, ASSESSMENTS, GRADES, TIMETABLE & REPORT CARDS
// ============================================================

// Get Attendance Sessions
apiRouter.get('/attendance', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const classId = typeof req.query.classId === 'string' && req.query.classId.trim() ? req.query.classId.trim() : null;
    const list = await db
      .select({
        id: attendanceSessions.id,
        organizationId: attendanceSessions.organizationId,
        classId: attendanceSessions.classId,
        subjectId: attendanceSessions.subjectId,
        teacherId: attendanceSessions.teacherId,
        date: attendanceSessions.date,
        status: attendanceSessions.status,
        className: classes.name,
        subjectName: subjects.name,
      })
      .from(attendanceSessions)
      .innerJoin(classes, eq(classes.id, attendanceSessions.classId))
      .leftJoin(subjects, eq(subjects.id, attendanceSessions.subjectId))
      .where(and(
        eq(attendanceSessions.organizationId, req.user!.organizationId),
        classId ? eq(attendanceSessions.classId, classId) : sql`1=1`
      ))
      .orderBy(desc(attendanceSessions.date));

    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Record Attendance Session
apiRouter.post('/attendance', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { classId, subjectId, date, records } = req.body;
    if (!classId || !date || !records || !Array.isArray(records)) {
      return res.status(400).json({ error: 'Classe, date et liste d’appel requis.' });
    }

    const orgId = req.user!.organizationId;

    // Verify class belongs to tenant
    const classCheck = await db.select().from(classes).where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
    if (classCheck.length === 0) {
      return res.status(403).json({ error: 'Classe non autorisée ou introuvable.' });
    }

    // Resolve teacher ID
    let teacherId: string | null = null;
    if (req.user!.role === 'PROFESSEUR') {
      const t = await db.select().from(teachers).where(eq(teachers.userId, req.user!.id)).limit(1);
      if (t[0]) teacherId = t[0].id;
    } else {
      const t = await db.select().from(teachers).where(eq(teachers.organizationId, orgId)).limit(1);
      if (t[0]) teacherId = t[0].id;
    }

    if (!teacherId) {
      return res.status(400).json({ error: 'Un enseignant enregistré est requis pour valider une séance d’appel.' });
    }

    const sessionId = 'att_' + crypto.randomUUID();
    await db.insert(attendanceSessions).values({
      id: sessionId,
      organizationId: orgId,
      classId,
      subjectId: subjectId || null,
      teacherId,
      date,
      status: 'COMPLETED',
    });

    // Insert records
    for (const rec of records) {
      if (rec.studentId && rec.status) {
        await db.insert(attendanceRecords).values({
          id: 'rec_' + crypto.randomUUID(),
          sessionId,
          studentId: rec.studentId,
          status: rec.status, // 'PRESENT' | 'ABSENT' | 'RETARD' | 'EXCUSE'
          note: rec.note || '',
        });
      }
    }

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'RECORD_ATTENDANCE',
      entity: 'ATTENDANCE_SESSION',
      entityId: sessionId,
      details: `Appel effectué pour la classe ID ${classId} le ${date} (${records.length} élèves)`,
    });

    res.status(201).json({ success: true, sessionId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Timetable Slots
apiRouter.get('/timetable', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const classId = typeof req.query.classId === 'string' && req.query.classId.trim() ? req.query.classId.trim() : null;
    const list = await db
      .select({
        id: timetables.id,
        classId: timetables.classId,
        subjectId: timetables.subjectId,
        teacherId: timetables.teacherId,
        dayOfWeek: timetables.dayOfWeek,
        startTime: timetables.startTime,
        endTime: timetables.endTime,
        room: timetables.room,
        className: classes.name,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        subjectColor: subjects.color,
        teacherName: users.fullName,
      })
      .from(timetables)
      .innerJoin(classes, eq(classes.id, timetables.classId))
      .innerJoin(subjects, eq(subjects.id, timetables.subjectId))
      .leftJoin(teachers, eq(teachers.id, timetables.teacherId))
      .leftJoin(users, eq(users.id, teachers.userId))
      .where(and(
        eq(classes.organizationId, req.user!.organizationId),
        classId ? eq(timetables.classId, classId) : sql`1=1`
      ))
      .orderBy(timetables.dayOfWeek, timetables.startTime);

    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create Timetable Slot
apiRouter.post('/timetable', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { classId, subjectId, teacherId, dayOfWeek, startTime, endTime, room } = req.body;
    if (!classId || !subjectId || !startTime || !endTime) {
      return res.status(400).json({ error: 'Classe, matière, heure de début et heure de fin requises.' });
    }

    // Verify class belongs to tenant
    const classCheck = await db.select().from(classes).where(and(eq(classes.id, classId), eq(classes.organizationId, req.user!.organizationId))).limit(1);
    if (classCheck.length === 0) {
      return res.status(403).json({ error: 'Classe non autorisée ou introuvable.' });
    }

    let dayNum = 1;
    if (typeof dayOfWeek === 'number') {
      dayNum = dayOfWeek;
    } else if (typeof dayOfWeek === 'string') {
      const days = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
      const idx = days.indexOf(dayOfWeek.toLowerCase().trim());
      dayNum = idx >= 0 ? idx + 1 : 1;
    }

    const id = 'tt_' + crypto.randomUUID();
    await db.insert(timetables).values({
      id,
      organizationId: req.user!.organizationId,
      classId,
      subjectId,
      teacherId: teacherId || null,
      dayOfWeek: dayNum,
      startTime,
      endTime,
      room: room || '',
    });

    res.status(201).json({ id, classId, subjectId, dayOfWeek: dayNum, startTime, endTime, room });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Academic Terms
apiRouter.get('/terms', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const termList = await db
      .select({
        id: terms.id,
        academicYearId: terms.academicYearId,
        name: terms.name,
        termNumber: terms.termNumber,
        startDate: terms.startDate,
        endDate: terms.endDate,
      })
      .from(terms)
      .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
      .where(eq(academicYears.organizationId, req.user!.organizationId))
      .orderBy(terms.termNumber);

    res.json(termList);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Assessments
apiRouter.get('/assessments', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const list = await db
      .select({
        id: assessments.id,
        organizationId: assessments.organizationId,
        classId: assessments.classId,
        subjectId: assessments.subjectId,
        teacherId: assessments.teacherId,
        termId: assessments.termId,
        title: assessments.title,
        maxScore: assessments.maxScore,
        weight: assessments.weight,
        date: assessments.date,
        status: assessments.status,
        className: classes.name,
        subjectName: subjects.name,
      })
      .from(assessments)
      .innerJoin(classes, eq(classes.id, assessments.classId))
      .innerJoin(subjects, eq(subjects.id, assessments.subjectId))
      .where(eq(assessments.organizationId, req.user!.organizationId))
      .orderBy(desc(assessments.date));

    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create Assessment (Evaluation)
apiRouter.post('/assessments', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { classId, subjectId, title, maxScore, weight, date, termId } = req.body;
    if (!classId || !subjectId || !title || !date) {
      return res.status(400).json({ error: 'Titre, classe, matière et date requis.' });
    }

    const orgId = req.user!.organizationId;

    // Resolve active term
    let selectedTermId = termId;
    if (!selectedTermId) {
      const activeYear = await db
        .select()
        .from(academicYears)
        .where(and(eq(academicYears.organizationId, orgId), eq(academicYears.isCurrent, true)))
        .limit(1);

      if (activeYear.length > 0) {
        const termList = await db.select().from(terms).where(eq(terms.academicYearId, activeYear[0].id)).limit(1);
        if (termList.length > 0) {
          selectedTermId = termList[0].id;
        }
      }
    }

    if (!selectedTermId) {
      return res.status(400).json({ error: 'Aucune période ou trimestre actif trouvé. Veuillez configurer le trimestre académique.' });
    }

    // Resolve teacher ID
    let teacherId: string | null = null;
    if (req.user!.role === 'PROFESSEUR') {
      const t = await db.select().from(teachers).where(eq(teachers.userId, req.user!.id)).limit(1);
      if (t[0]) teacherId = t[0].id;
    } else {
      const t = await db.select().from(teachers).where(eq(teachers.organizationId, orgId)).limit(1);
      if (t[0]) teacherId = t[0].id;
    }

    if (!teacherId) {
      return res.status(400).json({ error: 'Un enseignant enregistré est requis pour créer une évaluation.' });
    }

    const id = 'asm_' + crypto.randomUUID();
    await db.insert(assessments).values({
      id,
      organizationId: orgId,
      classId,
      subjectId,
      teacherId,
      termId: selectedTermId,
      title,
      maxScore: maxScore ? parseFloat(maxScore) : 100,
      weight: weight ? parseFloat(weight) : 1,
      date,
      status: 'DRAFT',
    });

    res.status(201).json({ id, title, classId, subjectId, maxScore: maxScore || 100 });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Grades for an Assessment
apiRouter.get('/assessments/:id/grades', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const assessmentId = req.params.id;
    // Check assessment tenant isolation
    const asmList = await db
      .select()
      .from(assessments)
      .where(and(eq(assessments.id, assessmentId), eq(assessments.organizationId, req.user!.organizationId)))
      .limit(1);

    if (asmList.length === 0) {
      return res.status(404).json({ error: 'Évaluation introuvable.' });
    }

    const gradeList = await db
      .select({
        id: grades.id,
        assessmentId: grades.assessmentId,
        studentId: grades.studentId,
        score: grades.score,
        comment: grades.comment,
        createdAt: grades.createdAt,
        updatedAt: grades.updatedAt,
      })
      .from(grades)
      .where(eq(grades.assessmentId, assessmentId));

    res.json(gradeList);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Submit Grades for an Assessment
apiRouter.post('/assessments/:id/grades', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const assessmentId = req.params.id;
    const { gradesList } = req.body;
    if (!gradesList || !Array.isArray(gradesList)) {
      return res.status(400).json({ error: 'Liste de notes requise.' });
    }

    // Verify assessment belongs to tenant
    const asmList = await db
      .select()
      .from(assessments)
      .where(and(eq(assessments.id, assessmentId), eq(assessments.organizationId, req.user!.organizationId)))
      .limit(1);

    if (asmList.length === 0) {
      return res.status(404).json({ error: 'Évaluation introuvable.' });
    }

    for (const g of gradesList) {
      if (g.studentId && g.score !== undefined) {
        const score = parseFloat(g.score);
        // Check if grade already exists
        const existing = await db
          .select()
          .from(grades)
          .where(and(eq(grades.assessmentId, assessmentId), eq(grades.studentId, g.studentId)))
          .limit(1);

        if (existing.length > 0) {
          const oldScore = existing[0].score;
          if (oldScore !== score) {
            await db
              .update(grades)
              .set({ score, comment: g.comment || '', updatedAt: new Date() })
              .where(eq(grades.id, existing[0].id));

            await db.insert(gradeHistory).values({
              id: 'gh_' + crypto.randomUUID(),
              gradeId: existing[0].id,
              previousScore: oldScore,
              newScore: score,
              reason: g.reason || 'Mise à jour par l’enseignant',
              changedByUserId: req.user!.id,
            });
          }
        } else {
          await db.insert(grades).values({
            id: 'grd_' + crypto.randomUUID(),
            assessmentId,
            studentId: g.studentId,
            score,
            comment: g.comment || '',
          });
        }
      }
    }

    res.json({ success: true, message: 'Notes enregistrées avec succès.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Compute & Generate Official Report Cards (Bulletins)
const handleReportCardsGeneration = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { classId, termId } = req.body;
    if (!classId || !termId) {
      return res.status(400).json({ error: 'Classe et période requises.' });
    }

    const orgId = req.user!.organizationId;

    // Get all students enrolled in this class
    const enrolledStudents = await db
      .select()
      .from(students)
      .where(and(eq(students.organizationId, orgId), eq(students.classId, classId)));

    if (enrolledStudents.length === 0) {
      return res.status(400).json({ error: 'Aucun élève inscrit dans cette classe.' });
    }

    // Get all assessments in this term & class
    const termAssessments = await db
      .select()
      .from(assessments)
      .where(and(eq(assessments.classId, classId), eq(assessments.termId, termId)));

    // Calculate averages per student
    const studentAverages: { studentId: string; avg: number; totalAbsences: number }[] = [];

    for (const std of enrolledStudents) {
      let totalWeightedScore = 0;
      let totalWeight = 0;

      for (const asm of termAssessments) {
        const studentGrade = await db
          .select()
          .from(grades)
          .where(and(eq(grades.assessmentId, asm.id), eq(grades.studentId, std.id)))
          .limit(1);

        if (studentGrade.length > 0) {
          const scorePercent = (studentGrade[0].score / asm.maxScore) * 100;
          totalWeightedScore += scorePercent * asm.weight;
          totalWeight += asm.weight;
        }
      }

      const avg = totalWeight > 0 ? totalWeightedScore / totalWeight : 0;

      // Count absences
      const absCount = await db
        .select({ count: count() })
        .from(attendanceRecords)
        .where(and(eq(attendanceRecords.studentId, std.id), eq(attendanceRecords.status, 'ABSENT')));

      studentAverages.push({
        studentId: std.id,
        avg: Math.round(avg * 100) / 100,
        totalAbsences: Number(absCount[0]?.count || 0),
      });
    }

    // Sort descending for ranking
    studentAverages.sort((a, b) => b.avg - a.avg);

    // Save report cards with ranking
    const classSize = enrolledStudents.length;
    for (let i = 0; i < studentAverages.length; i++) {
      const item = studentAverages[i];
      const rank = i + 1;
      let mention = 'Passable';
      if (item.avg >= 85) mention = 'Excellence';
      else if (item.avg >= 75) mention = 'Très Bien';
      else if (item.avg >= 65) mention = 'Bien';
      else if (item.avg < 50) mention = 'Insuffisant';

      // Check existing
      const existing = await db
        .select()
        .from(reportCards)
        .where(and(eq(reportCards.studentId, item.studentId), eq(reportCards.termId, termId)))
        .limit(1);

      if (existing.length > 0) {
        await db
          .update(reportCards)
          .set({
            average: item.avg,
            rank,
            classSize,
            totalAbsences: item.totalAbsences,
            mention,
            status: 'PUBLISHED',
          })
          .where(eq(reportCards.id, existing[0].id));
      } else {
        await db.insert(reportCards).values({
          id: 'rpc_' + crypto.randomUUID(),
          organizationId: orgId,
          studentId: item.studentId,
          termId,
          classId,
          average: item.avg,
          totalAbsences: item.totalAbsences,
          rank,
          classSize,
          mention,
          status: 'PUBLISHED',
        });
      }
    }

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'GENERATE_REPORT_CARDS',
      entity: 'REPORT_CARD',
      entityId: classId,
      details: `Bulletins officiels générés pour la classe ID ${classId} (${classSize} élèves calculés).`,
    });

    res.json({ success: true, count: studentAverages.length });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
};

apiRouter.post('/report-cards/generate', requireAuth, requireRole(['DIRECTION']), handleReportCardsGeneration);
apiRouter.post('/bulletins/generate', requireAuth, requireRole(['DIRECTION']), handleReportCardsGeneration);

// Get Student Report Cards (with optional classId and termId filters)
const handleGetReportCards = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const classId = typeof req.query.classId === 'string' && req.query.classId.trim() ? req.query.classId.trim() : null;
    const termId = typeof req.query.termId === 'string' && req.query.termId.trim() ? req.query.termId.trim() : null;

    const list = await db
      .select({
        id: reportCards.id,
        organizationId: reportCards.organizationId,
        studentId: reportCards.studentId,
        termId: reportCards.termId,
        classId: reportCards.classId,
        average: reportCards.average,
        totalAbsences: reportCards.totalAbsences,
        rank: reportCards.rank,
        classSize: reportCards.classSize,
        mention: reportCards.mention,
        status: reportCards.status,
        generatedAt: reportCards.generatedAt,
        studentFirstName: students.firstName,
        studentLastName: students.lastName,
        studentMatricule: students.matricule,
        className: classes.name,
        termName: terms.name,
      })
      .from(reportCards)
      .innerJoin(students, eq(students.id, reportCards.studentId))
      .innerJoin(classes, eq(classes.id, reportCards.classId))
      .innerJoin(terms, eq(terms.id, reportCards.termId))
      .where(and(
        eq(reportCards.organizationId, req.user!.organizationId),
        classId ? eq(reportCards.classId, classId) : sql`1=1`,
        termId ? eq(reportCards.termId, termId) : sql`1=1`
      ))
      .orderBy(desc(reportCards.generatedAt));

    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
};

apiRouter.get('/report-cards', requireAuth, handleGetReportCards);
apiRouter.get('/bulletins', requireAuth, handleGetReportCards);

// ============================================================
// 4. CASH FINANCE: CASH REGISTERS, INVOICES, PAYMENTS & DOUBLE-ENTRY
// ============================================================

// Get Cash Registers
apiRouter.get('/finance/registers', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const registers = await db
      .select()
      .from(cashRegisters)
      .where(eq(cashRegisters.organizationId, req.user!.organizationId));
    res.json(registers);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Open Cash Register Session
apiRouter.post('/finance/registers/open', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { cashRegisterId, openingBalance } = req.body;
    if (!cashRegisterId) return res.status(400).json({ error: 'Caisse requise.' });

    const openAmt = parseFloat(openingBalance || '0');
    if (isNaN(openAmt) || openAmt < 0) {
      return res.status(400).json({ error: 'Montant d’ouverture invalide.' });
    }

    const sessionId = 'cs_' + crypto.randomUUID();
    await db.insert(cashSessions).values({
      id: sessionId,
      cashRegisterId,
      cashierId: req.user!.id,
      openingBalance: openAmt.toFixed(2),
      theoreticalBalance: openAmt.toFixed(2),
      status: 'OPEN',
    });

    await db.update(cashRegisters).set({ isOpen: true, currentBalance: openAmt.toFixed(2) }).where(eq(cashRegisters.id, cashRegisterId));

    await logAudit({
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      action: 'OPEN_CASH_SESSION',
      entity: 'CASH_SESSION',
      entityId: sessionId,
      details: `Ouverture de caisse avec solde initial de ${openAmt.toFixed(2)} HTG`,
    });

    res.status(201).json({ sessionId, openingBalance: openAmt.toFixed(2) });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Close Cash Session & Count Variance
apiRouter.post('/finance/sessions/:id/close', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const sessionId = req.params.id;
    const { actualBalance } = req.body;
    if (actualBalance === undefined) return res.status(400).json({ error: 'Montant physique compté requis.' });

    const actualAmt = parseFloat(actualBalance);
    const sessionList = await db.select().from(cashSessions).where(eq(cashSessions.id, sessionId)).limit(1);
    if (sessionList.length === 0) return res.status(404).json({ error: 'Session de caisse introuvable.' });

    const session = sessionList[0];
    const theoretical = parseFloat(session.theoreticalBalance);
    const variance = actualAmt - theoretical;

    await db
      .update(cashSessions)
      .set({
        actualBalance: actualAmt.toFixed(2),
        variance: variance.toFixed(2),
        status: 'CLOSED',
        closedAt: new Date(),
      })
      .where(eq(cashSessions.id, sessionId));

    await db.update(cashRegisters).set({ isOpen: false }).where(eq(cashRegisters.id, session.cashRegisterId));

    await logAudit({
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      action: 'CLOSE_CASH_SESSION',
      entity: 'CASH_SESSION',
      entityId: sessionId,
      details: `Clôture de caisse. Théorique: ${theoretical.toFixed(2)} HTG, Réel: ${actualAmt.toFixed(2)} HTG, Écart: ${variance.toFixed(2)} HTG`,
    });

    res.json({ success: true, variance: variance.toFixed(2) });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Invoices
apiRouter.get('/finance/invoices', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const list = await db
      .select({
        id: invoices.id,
        organizationId: invoices.organizationId,
        studentId: invoices.studentId,
        title: invoices.title,
        amount: invoices.amount,
        balance: invoices.balance,
        dueDate: invoices.dueDate,
        status: invoices.status,
        createdAt: invoices.createdAt,
        studentFirstName: students.firstName,
        studentLastName: students.lastName,
        studentMatricule: students.matricule,
        className: classes.name,
      })
      .from(invoices)
      .innerJoin(students, eq(students.id, invoices.studentId))
      .leftJoin(classes, eq(classes.id, students.classId))
      .where(eq(invoices.organizationId, req.user!.organizationId))
      .orderBy(desc(invoices.createdAt));

    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create Invoice (Direction only)
apiRouter.post('/finance/invoices', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { studentId, title, amount, dueDate } = req.body;
    if (!studentId || !title || !amount || !dueDate) {
      return res.status(400).json({ error: 'Élève, libellé, montant et date d’échéance requis.' });
    }

    const amt = parseFloat(amount);
    if (isNaN(amt) || amt <= 0) {
      return res.status(400).json({ error: 'Le montant de la facture doit être un nombre positif supérieur à zéro.' });
    }

    const orgId = req.user!.organizationId;
    const invoiceId = 'inv_' + crypto.randomUUID();

    await db.insert(invoices).values({
      id: invoiceId,
      organizationId: orgId,
      studentId,
      title,
      amount: amt.toFixed(2),
      balance: amt.toFixed(2),
      dueDate,
      status: 'PENDING',
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'CREATE_INVOICE',
      entity: 'INVOICE',
      entityId: invoiceId,
      details: `Facture de ${amt.toFixed(2)} HTG émise pour l’élève ID ${studentId} (${title})`,
    });

    res.status(201).json({ id: invoiceId, title, amount: amt.toFixed(2), balance: amt.toFixed(2) });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Process Cash Payment & Generate Strict Official Receipt + Double-Entry Journal
apiRouter.post('/finance/payments', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { invoiceId, amountReceived, cashSessionId } = req.body;
    if (!invoiceId || !amountReceived) {
      return res.status(400).json({ error: 'Facture et montant reçu en espèces requis.' });
    }

    const amt = parseFloat(amountReceived);
    if (isNaN(amt) || amt <= 0) {
      return res.status(400).json({ error: 'Le montant reçu doit être supérieur à zéro.' });
    }

    const orgId = req.user!.organizationId;

    // 1. Fetch Invoice and Student details
    const invList = await db
      .select({
        id: invoices.id,
        balance: invoices.balance,
        title: invoices.title,
        studentId: invoices.studentId,
        firstName: students.firstName,
        lastName: students.lastName,
        matricule: students.matricule,
        className: classes.name,
      })
      .from(invoices)
      .innerJoin(students, eq(students.id, invoices.studentId))
      .leftJoin(classes, eq(classes.id, students.classId))
      .where(and(eq(invoices.id, invoiceId), eq(invoices.organizationId, orgId)))
      .limit(1);

    if (invList.length === 0) {
      return res.status(404).json({ error: 'Facture introuvable.' });
    }

    const invoice = invList[0];
    const currentBalance = parseFloat(invoice.balance);

    if (amt > currentBalance) {
      return res.status(400).json({
        error: `Le montant reçu (${amt.toFixed(2)} HTG) excède le solde restant (${currentBalance.toFixed(2)} HTG).`,
      });
    }

    const newBalance = currentBalance - amt;
    const newStatus = newBalance === 0 ? 'PAID' : 'PARTIAL';
    const currentYear = new Date().getFullYear();

    const paymentId = 'pay_' + crypto.randomUUID();
    const receiptId = 'rcpt_' + crypto.randomUUID();

    // Execute payment, receipt, invoice balance update, cash session balance, and double-entry in an atomic transaction
    let receiptNumber = '';
    await db.transaction(async (tx: any) => {
      // 2. Generate Safe Sequential Receipt Number
      const nextNum = await getNextSequenceNumber(tx, orgId, 'RECEIPT');
      receiptNumber = `REC-${currentYear}-${String(nextNum).padStart(6, '0')}`;

      // 3. Insert Payment (strictly CASH)
      await tx.insert(payments).values({
        id: paymentId,
        organizationId: orgId,
        invoiceId,
        studentId: invoice.studentId,
        cashSessionId: cashSessionId || null,
        cashierId: req.user!.id,
        amountReceived: amt.toFixed(2),
        paymentMethod: 'CASH',
        receiptNumber,
      });

      // 4. Insert Receipt
      await tx.insert(receipts).values({
        id: receiptId,
        paymentId,
        receiptNumber,
        studentName: `${invoice.firstName} ${invoice.lastName}`,
        studentMatricule: invoice.matricule,
        className: invoice.className || 'Non assigné',
        amount: amt.toFixed(2),
        currency: 'HTG',
        cashierName: req.user!.fullName,
        invoiceTitle: invoice.title,
        balanceRemaining: newBalance.toFixed(2),
      });

      // 5. Update Invoice Balance
      await tx
        .update(invoices)
        .set({ balance: newBalance.toFixed(2), status: newStatus })
        .where(eq(invoices.id, invoiceId));

      // 6. Update Cash Register & Session theoretical balance if session provided
      if (cashSessionId) {
        const sess = await tx.select().from(cashSessions).where(and(eq(cashSessions.id, cashSessionId), eq(cashSessions.status, 'OPEN'))).limit(1);
        if (sess.length > 0) {
          const curTheor = parseFloat(sess[0].theoreticalBalance);
          await tx
            .update(cashSessions)
            .set({ theoreticalBalance: (curTheor + amt).toFixed(2) })
            .where(eq(cashSessions.id, cashSessionId));

          const reg = await tx.select().from(cashRegisters).where(eq(cashRegisters.id, sess[0].cashRegisterId)).limit(1);
          if (reg.length > 0) {
            const curRegBal = parseFloat(reg[0].currentBalance);
            await tx
              .update(cashRegisters)
              .set({ currentBalance: (curRegBal + amt).toFixed(2) })
              .where(eq(cashRegisters.id, reg[0].id));
          }
        }
      }

      // 7. Double-Entry Accounting Invariant Enforcement: Total Debit == Total Credit
      const cashAcc = await tx.select().from(accounts).where(and(eq(accounts.organizationId, orgId), eq(accounts.code, '531'))).limit(1);
      const revAcc = await tx.select().from(accounts).where(and(eq(accounts.organizationId, orgId), eq(accounts.code, '706'))).limit(1);

      if (cashAcc.length > 0 && revAcc.length > 0) {
        const entrySeq = await getNextSequenceNumber(tx, orgId, 'JOURNAL');
        const entryNum = `ECR-${currentYear}-${String(entrySeq).padStart(6, '0')}`;
        const entryId = 'je_' + crypto.randomUUID();

        await tx.insert(journalEntries).values({
          id: entryId,
          organizationId: orgId,
          entryNumber: entryNum,
          date: new Date().toISOString().split('T')[0],
          description: `Encaissement espèces scolarité ${invoice.firstName} ${invoice.lastName} (${receiptNumber})`,
          reference: receiptNumber,
        });

        // Debit Caisse 531, Credit Scolarité 706
        await tx.insert(journalLines).values([
          { id: 'jl_' + crypto.randomUUID(), journalEntryId: entryId, accountId: cashAcc[0].id, debit: amt.toFixed(2), credit: '0.00' },
          { id: 'jl_' + crypto.randomUUID(), journalEntryId: entryId, accountId: revAcc[0].id, debit: '0.00', credit: amt.toFixed(2) },
        ]);
      }
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'PROCESS_CASH_PAYMENT',
      entity: 'PAYMENT',
      entityId: paymentId,
      details: `Paiement en espèces enregistré: ${amt.toFixed(2)} HTG (Quittance ${receiptNumber}) pour facture ${invoiceId}`,
    });

    res.status(201).json({
      success: true,
      receiptNumber,
      amountReceived: amt.toFixed(2),
      balanceRemaining: newBalance.toFixed(2),
      status: newStatus,
    });
  } catch (err: any) {
    console.error('Payment error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Get Payments
apiRouter.get('/finance/payments', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const list = await db
      .select({
        id: payments.id,
        organizationId: payments.organizationId,
        invoiceId: payments.invoiceId,
        studentId: payments.studentId,
        cashierId: payments.cashierId,
        amountReceived: payments.amountReceived,
        paymentMethod: payments.paymentMethod,
        receiptNumber: payments.receiptNumber,
        createdAt: payments.createdAt,
        studentFirstName: students.firstName,
        studentLastName: students.lastName,
        studentMatricule: students.matricule,
        className: classes.name,
        invoiceTitle: invoices.title,
        cashierName: users.fullName,
      })
      .from(payments)
      .innerJoin(students, eq(students.id, payments.studentId))
      .leftJoin(classes, eq(classes.id, students.classId))
      .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
      .leftJoin(users, eq(users.id, payments.cashierId))
      .where(eq(payments.organizationId, req.user!.organizationId))
      .orderBy(desc(payments.createdAt));

    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Receipt by Number
apiRouter.get('/finance/receipts/:receiptNumber', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rcptNumber = req.params.receiptNumber.trim().toUpperCase();
    const list = await db
      .select({
        id: receipts.id,
        receiptNumber: receipts.receiptNumber,
        studentName: receipts.studentName,
        studentMatricule: receipts.studentMatricule,
        className: receipts.className,
        amount: receipts.amount,
        currency: receipts.currency,
        cashierName: receipts.cashierName,
        invoiceTitle: receipts.invoiceTitle,
        balanceRemaining: receipts.balanceRemaining,
        createdAt: receipts.createdAt,
      })
      .from(receipts)
      .innerJoin(payments, eq(payments.id, receipts.paymentId))
      .where(and(eq(receipts.receiptNumber, rcptNumber), eq(payments.organizationId, req.user!.organizationId)))
      .limit(1);

    if (list.length === 0) {
      return res.status(404).json({ error: 'Quittance introuvable.' });
    }

    res.json(list[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Accounting Entries (Double-Entry Journal)
apiRouter.get('/finance/accounting', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const entries = await db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.organizationId, req.user!.organizationId))
      .orderBy(desc(journalEntries.createdAt));

    res.json(entries);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Receipts
apiRouter.get('/finance/receipts', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const list = await db
      .select({
        id: receipts.id,
        receiptNumber: receipts.receiptNumber,
        studentName: receipts.studentName,
        studentMatricule: receipts.studentMatricule,
        className: receipts.className,
        amount: receipts.amount,
        currency: receipts.currency,
        cashierName: receipts.cashierName,
        invoiceTitle: receipts.invoiceTitle,
        balanceRemaining: receipts.balanceRemaining,
        createdAt: receipts.createdAt,
      })
      .from(receipts)
      .innerJoin(payments, eq(payments.id, receipts.paymentId))
      .where(eq(payments.organizationId, req.user!.organizationId))
      .orderBy(desc(receipts.createdAt));

    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Journal Entries
apiRouter.get('/finance/journal', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const entries = await db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.organizationId, req.user!.organizationId))
      .orderBy(desc(journalEntries.createdAt));

    res.json(entries);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// 5. SOCIAL NETWORK & E2EE MESSAGING
// ============================================================

// Get Social Posts (with reaction counts and author info)
apiRouter.get('/social/posts', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const postList = await db
      .select({
        id: posts.id,
        organizationId: posts.organizationId,
        authorId: posts.authorId,
        authorName: users.fullName,
        authorRole: users.role,
        authorAvatar: users.avatarUrl,
        content: posts.content,
        mediaUrl: posts.mediaUrl,
        mediaType: posts.mediaType,
        createdAt: posts.createdAt,
      })
      .from(posts)
      .innerJoin(users, eq(users.id, posts.authorId))
      .where(and(eq(posts.organizationId, req.user!.organizationId), eq(posts.status, 'ACTIVE')))
      .orderBy(desc(posts.createdAt));

    // Attach real reaction counts and whether user liked
    const enriched = await Promise.all(
      postList.map(async (p: any) => {
        const reactionsList = await db
          .select({ userId: reactions.userId })
          .from(reactions)
          .where(eq(reactions.postId, p.id));

        return {
          ...p,
          likesCount: reactionsList.length,
          hasLiked: reactionsList.some((r: any) => r.userId === req.user!.id),
        };
      })
    );

    res.json(enriched);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create Social Post
apiRouter.post('/social/posts', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { content, mediaUrl, mediaType } = req.body;
    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Le contenu de la publication est requis.' });
    }

    const id = 'pst_' + crypto.randomUUID();
    await db.insert(posts).values({
      id,
      organizationId: req.user!.organizationId,
      authorId: req.user!.id,
      content: content.trim(),
      mediaUrl: mediaUrl || '',
      mediaType: mediaType || 'TEXT',
      status: 'ACTIVE',
    });

    res.status(201).json({
      id,
      organizationId: req.user!.organizationId,
      authorId: req.user!.id,
      authorName: req.user!.fullName,
      authorRole: req.user!.role,
      authorAvatar: req.user!.avatarUrl || '',
      content: content.trim(),
      mediaUrl: mediaUrl || '',
      mediaType: mediaType || 'TEXT',
      createdAt: new Date().toISOString(),
      likesCount: 0,
      hasLiked: false,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// React to Post
apiRouter.post('/social/posts/:id/react', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const postId = req.params.id;
    const { reactionType } = req.body;

    // Check post belongs to tenant
    const postCheck = await db.select().from(posts).where(and(eq(posts.id, postId), eq(posts.organizationId, req.user!.organizationId))).limit(1);
    if (postCheck.length === 0) {
      return res.status(404).json({ error: 'Publication introuvable.' });
    }

    const existing = await db
      .select()
      .from(reactions)
      .where(and(eq(reactions.postId, postId), eq(reactions.userId, req.user!.id)))
      .limit(1);

    if (existing.length > 0) {
      await db.delete(reactions).where(eq(reactions.id, existing[0].id));
      return res.json({ liked: false });
    } else {
      await db.insert(reactions).values({
        id: 'rct_' + crypto.randomUUID(),
        postId,
        userId: req.user!.id,
        reactionType: reactionType || 'LIKE',
      });
      return res.json({ liked: true });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Comments for Post
apiRouter.get('/social/posts/:id/comments', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const postId = req.params.id;
    const postCheck = await db.select().from(posts).where(and(eq(posts.id, postId), eq(posts.organizationId, req.user!.organizationId))).limit(1);
    if (postCheck.length === 0) {
      return res.status(404).json({ error: 'Publication introuvable.' });
    }

    const commentList = await db
      .select({
        id: comments.id,
        postId: comments.postId,
        authorId: comments.authorId,
        content: comments.content,
        createdAt: comments.createdAt,
        authorName: users.fullName,
        authorRole: users.role,
        authorAvatar: users.avatarUrl,
      })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.authorId))
      .where(eq(comments.postId, postId))
      .orderBy(comments.createdAt);

    res.json(commentList);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Add Comment to Post
apiRouter.post('/social/posts/:id/comments', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const postId = req.params.id;
    const { content } = req.body;
    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Le contenu du commentaire est requis.' });
    }

    const postCheck = await db.select().from(posts).where(and(eq(posts.id, postId), eq(posts.organizationId, req.user!.organizationId))).limit(1);
    if (postCheck.length === 0) {
      return res.status(404).json({ error: 'Publication introuvable.' });
    }

    const commentId = 'cmt_' + crypto.randomUUID();
    await db.insert(comments).values({
      id: commentId,
      postId,
      authorId: req.user!.id,
      content: content.trim(),
    });

    res.status(201).json({
      id: commentId,
      postId,
      authorId: req.user!.id,
      authorName: req.user!.fullName,
      authorRole: req.user!.role,
      authorAvatar: req.user!.avatarUrl || '',
      content: content.trim(),
      createdAt: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// User Search (within organization only - strict tenant isolation)
apiRouter.get('/users/search', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const userList = await db
      .select({
        id: users.id,
        institutionalId: users.institutionalId,
        email: users.email,
        role: users.role,
        fullName: users.fullName,
        phone: users.phone,
        avatarUrl: users.avatarUrl,
        publicKeyE2ee: users.publicKeyE2ee,
      })
      .from(users)
      .where(and(
        eq(users.organizationId, req.user!.organizationId),
        eq(users.isActive, true),
        q ? sql`(lower(${users.fullName}) LIKE ${'%' + q + '%'} OR lower(${users.institutionalId}) LIKE ${'%' + q + '%'} OR lower(${users.email}) LIKE ${'%' + q + '%'})` : sql`1=1`
      ))
      .limit(30);

    // Filter out current user from search
    const filtered = userList.filter((u: any) => u.id !== req.user!.id);
    res.json(filtered);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Conversations (E2EE) - returns conversations with full members array
const handleGetConversations = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const members = await db
      .select({
        conversationId: conversationMembers.conversationId,
      })
      .from(conversationMembers)
      .where(eq(conversationMembers.userId, req.user!.id));

    const convIds = members.map((m: { conversationId: string }) => m.conversationId);
    if (convIds.length === 0) return res.json([]);

    const convList = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.organizationId, req.user!.organizationId), inArray(conversations.id, convIds)))
      .orderBy(desc(conversations.createdAt));

    // Populate members for each conversation
    const result = await Promise.all(
      convList.map(async (conv: any) => {
        const mems = await db
          .select({
            id: users.id,
            fullName: users.fullName,
            role: users.role,
            email: users.email,
            avatarUrl: users.avatarUrl,
            publicKeyE2ee: users.publicKeyE2ee,
          })
          .from(conversationMembers)
          .innerJoin(users, eq(users.id, conversationMembers.userId))
          .where(eq(conversationMembers.conversationId, conv.id));

        return {
          ...conv,
          members: mems,
        };
      })
    );

    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
};

apiRouter.get('/conversations', requireAuth, handleGetConversations);
apiRouter.get('/messaging/conversations', requireAuth, handleGetConversations);

// Create or get 1-on-1 Conversation
apiRouter.post('/conversations', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { recipientId } = req.body;
    if (!recipientId) {
      return res.status(400).json({ error: 'Destinataire requis.' });
    }
    if (recipientId === req.user!.id) {
      return res.status(400).json({ error: 'Impossible d’ouvrir une conversation avec soi-même.' });
    }

    // Verify recipient belongs to the same organization and is active
    const recipientList = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        role: users.role,
        email: users.email,
        avatarUrl: users.avatarUrl,
        publicKeyE2ee: users.publicKeyE2ee,
      })
      .from(users)
      .where(and(
        eq(users.id, recipientId),
        eq(users.organizationId, req.user!.organizationId),
        eq(users.isActive, true)
      ))
      .limit(1);

    if (recipientList.length === 0) {
      return res.status(404).json({ error: 'Destinataire introuvable dans cet établissement.' });
    }

    const recipient = recipientList[0];

    // Check if direct conversation already exists between these 2 users
    const myConvs = await db
      .select({ conversationId: conversationMembers.conversationId })
      .from(conversationMembers)
      .where(eq(conversationMembers.userId, req.user!.id));

    for (const item of myConvs) {
      const otherMem = await db
        .select()
        .from(conversationMembers)
        .where(and(eq(conversationMembers.conversationId, item.conversationId), eq(conversationMembers.userId, recipientId)))
        .limit(1);

      if (otherMem.length > 0) {
        const existingConv = await db.select().from(conversations).where(eq(conversations.id, item.conversationId)).limit(1);
        if (existingConv.length > 0) {
          return res.json({
            ...existingConv[0],
            members: [
              {
                id: req.user!.id,
                fullName: req.user!.fullName,
                role: req.user!.role,
                publicKeyE2ee: req.user!.publicKeyE2ee,
              },
              recipient,
            ],
          });
        }
      }
    }

    // Create new conversation
    const convId = 'cnv_' + crypto.randomUUID();
    await db.insert(conversations).values({
      id: convId,
      organizationId: req.user!.organizationId,
      isGroup: false,
      name: '',
    });

    await db.insert(conversationMembers).values([
      { id: 'cm_' + crypto.randomUUID(), conversationId: convId, userId: req.user!.id },
      { id: 'cm_' + crypto.randomUUID(), conversationId: convId, userId: recipientId },
    ]);

    res.status(201).json({
      id: convId,
      organizationId: req.user!.organizationId,
      isGroup: false,
      name: '',
      members: [
        {
          id: req.user!.id,
          fullName: req.user!.fullName,
          role: req.user!.role,
          publicKeyE2ee: req.user!.publicKeyE2ee,
        },
        recipient,
      ],
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Send Message (Ciphertext payload for E2EE)
const handleSendMessage = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const conversationId = req.params.id || req.body.conversationId;
    const { ciphertext, iv, senderPublicKey, attachmentUrl } = req.body;
    if (!conversationId || !ciphertext || !iv || !senderPublicKey) {
      return res.status(400).json({ error: 'Payload E2EE complet requis (ciphertext, iv, clé publique).' });
    }

    // Verify user is a member of this conversation
    const membership = await db
      .select()
      .from(conversationMembers)
      .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, req.user!.id)))
      .limit(1);

    if (membership.length === 0) {
      return res.status(403).json({ error: 'Accès non autorisé à cette conversation.' });
    }

    const id = 'msg_' + crypto.randomUUID();
    await db.insert(messages).values({
      id,
      conversationId,
      senderId: req.user!.id,
      ciphertext,
      iv,
      senderPublicKey,
      attachmentUrl: attachmentUrl || '',
      isRead: false,
    });

    res.status(201).json({ id, conversationId, senderId: req.user!.id, createdAt: new Date().toISOString() });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
};

apiRouter.post('/messages', requireAuth, handleSendMessage);
apiRouter.post('/messaging/messages', requireAuth, handleSendMessage);
apiRouter.post('/conversations/:id/messages', requireAuth, handleSendMessage);

// Get Messages for Conversation
const handleGetMessages = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const conversationId = req.params.id;

    // Verify membership and organization
    const conv = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.organizationId, req.user!.organizationId)))
      .limit(1);

    if (conv.length === 0) {
      return res.status(404).json({ error: 'Conversation introuvable.' });
    }

    const membership = await db
      .select()
      .from(conversationMembers)
      .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, req.user!.id)))
      .limit(1);

    if (membership.length === 0) {
      return res.status(403).json({ error: 'Accès non autorisé à cette conversation.' });
    }

    const msgList = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(messages.createdAt);

    res.json(msgList);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
};

apiRouter.get('/conversations/:id/messages', requireAuth, handleGetMessages);
apiRouter.get('/messaging/conversations/:id/messages', requireAuth, handleGetMessages);

// ============================================================
// 6. LMS & COURSES
// ============================================================

// Get Courses
apiRouter.get('/courses', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const list = await db
      .select({
        id: courses.id,
        organizationId: courses.organizationId,
        classId: courses.classId,
        subjectId: courses.subjectId,
        teacherId: courses.teacherId,
        title: courses.title,
        description: courses.description,
        coverUrl: courses.coverUrl,
        status: courses.status,
        createdAt: courses.createdAt,
        className: classes.name,
        subjectName: subjects.name,
        teacherName: users.fullName,
      })
      .from(courses)
      .innerJoin(classes, eq(classes.id, courses.classId))
      .innerJoin(subjects, eq(subjects.id, courses.subjectId))
      .innerJoin(teachers, eq(teachers.id, courses.teacherId))
      .innerJoin(users, eq(users.id, teachers.userId))
      .where(eq(courses.organizationId, req.user!.organizationId))
      .orderBy(desc(courses.createdAt));

    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create Course
apiRouter.post('/courses', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { classId, subjectId, title, description, content, resourceUrl, coverUrl } = req.body;
    if (!classId || !subjectId || !title) {
      return res.status(400).json({ error: 'Classe, matière et titre du cours requis.' });
    }

    const orgId = req.user!.organizationId;

    let teacherId: string | null = null;
    if (req.user!.role === 'PROFESSEUR') {
      const t = await db.select().from(teachers).where(eq(teachers.userId, req.user!.id)).limit(1);
      if (t[0]) teacherId = t[0].id;
    } else {
      const t = await db.select().from(teachers).where(eq(teachers.organizationId, orgId)).limit(1);
      if (t[0]) teacherId = t[0].id;
    }

    if (!teacherId) {
      return res.status(400).json({ error: 'Un enseignant enregistré est requis pour publier un cours.' });
    }

    const id = 'crs_' + crypto.randomUUID();
    await db.insert(courses).values({
      id,
      organizationId: orgId,
      classId,
      subjectId,
      teacherId,
      title,
      description: description || (content ? content.slice(0, 100) : ''),
      coverUrl: coverUrl || resourceUrl || '',
      status: 'PUBLISHED',
    });

    if (content) {
      await db.insert(lessons).values({
        id: 'lsn_' + crypto.randomUUID(),
        courseId: id,
        title: 'Support principal',
        content,
        videoUrl: resourceUrl || '',
        orderIndex: 1,
      });
    }

    res.status(201).json({ id, title, description, classId, subjectId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Lessons for Course
apiRouter.get('/courses/:id/lessons', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const courseId = req.params.id;
    const lessonList = await db
      .select()
      .from(lessons)
      .where(eq(lessons.courseId, courseId))
      .orderBy(lessons.orderIndex);

    res.json(lessonList);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create Lesson
apiRouter.post('/courses/:id/lessons', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const courseId = req.params.id;
    const { title, content, videoUrl, orderIndex } = req.body;
    if (!title) return res.status(400).json({ error: 'Titre de la leçon requis.' });

    const id = 'lsn_' + crypto.randomUUID();
    await db.insert(lessons).values({
      id,
      courseId,
      title,
      content: content || '',
      videoUrl: videoUrl || '',
      orderIndex: orderIndex ? parseInt(orderIndex) : 1,
    });

    res.status(201).json({ id, title, content, videoUrl, orderIndex });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Assignments / Homework
const handleGetAssignments = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const classId = typeof req.query.classId === 'string' && req.query.classId.trim() ? req.query.classId.trim() : null;
    const list = await db
      .select({
        id: assignments.id,
        organizationId: assignments.organizationId,
        classId: assignments.classId,
        subjectId: assignments.subjectId,
        title: assignments.title,
        description: assignments.description,
        dueDate: assignments.dueDate,
        status: assignments.status,
        createdAt: assignments.createdAt,
        className: classes.name,
        subjectName: subjects.name,
      })
      .from(assignments)
      .innerJoin(classes, eq(classes.id, assignments.classId))
      .innerJoin(subjects, eq(subjects.id, assignments.subjectId))
      .where(and(
        eq(assignments.organizationId, req.user!.organizationId),
        classId ? eq(assignments.classId, classId) : sql`1=1`
      ))
      .orderBy(desc(assignments.dueDate));

    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
};

apiRouter.get('/assignments', requireAuth, handleGetAssignments);
apiRouter.get('/homework', requireAuth, handleGetAssignments);

// Create Assignment / Homework
const handleCreateAssignment = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { classId, subjectId, title, description, dueDate } = req.body;
    if (!classId || !subjectId || !title || !dueDate) {
      return res.status(400).json({ error: 'Tous les champs du devoir sont requis.' });
    }

    const orgId = req.user!.organizationId;

    let teacherId: string | null = null;
    if (req.user!.role === 'PROFESSEUR') {
      const t = await db.select().from(teachers).where(eq(teachers.userId, req.user!.id)).limit(1);
      if (t[0]) teacherId = t[0].id;
    } else {
      const t = await db.select().from(teachers).where(eq(teachers.organizationId, orgId)).limit(1);
      if (t[0]) teacherId = t[0].id;
    }

    if (!teacherId) {
      return res.status(400).json({ error: 'Un enseignant enregistré est requis pour créer un devoir.' });
    }

    const id = 'asg_' + crypto.randomUUID();
    await db.insert(assignments).values({
      id,
      organizationId: orgId,
      classId,
      subjectId,
      teacherId,
      title,
      description: description || '',
      dueDate,
      status: 'PUBLISHED',
    });

    res.status(201).json({ id, title, dueDate });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
};

apiRouter.post('/assignments', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), handleCreateAssignment);
apiRouter.post('/homework', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), handleCreateAssignment);

// ============================================================
// 7. REAL DASHBOARD STATS (Strictly zero mock data)
// ============================================================

apiRouter.get('/dashboard/stats', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;

    const [studentsResult, teachersResult, classesResult, invoicesResult, paymentsResult, registersResult] = await Promise.all([
      db.select({ count: count() }).from(students).where(eq(students.organizationId, orgId)),
      db.select({ count: count() }).from(teachers).where(eq(teachers.organizationId, orgId)),
      db.select({ count: count() }).from(classes).where(eq(classes.organizationId, orgId)),
      db.select({ count: count() }).from(invoices).where(eq(invoices.organizationId, orgId)),
      db.select({ count: count() }).from(payments).where(eq(payments.organizationId, orgId)),
      db.select().from(cashRegisters).where(eq(cashRegisters.organizationId, orgId)),
    ]);

    const studentsCount = Number(studentsResult[0]?.count || 0);
    const teachersCount = Number(teachersResult[0]?.count || 0);
    const classesCount = Number(classesResult[0]?.count || 0);
    const invoicesCount = Number(invoicesResult[0]?.count || 0);
    const paymentsCount = Number(paymentsResult[0]?.count || 0);

    const hasOpenRegister = registersResult.some((r: any) => r.isOpen);
    const totalCashBalance = registersResult.reduce((sum: number, r: any) => sum + parseFloat(r.currentBalance || '0'), 0);

    res.json({
      studentsCount,
      teachersCount,
      classesCount,
      invoicesCount,
      paymentsCount,
      hasOpenRegister,
      totalCashBalance: totalCashBalance.toFixed(2),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// 8. AUDIT LOGS VIEW (Direction Only)
// ============================================================

apiRouter.get('/audit-logs', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const logs = await db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entity: auditLogs.entity,
        entityId: auditLogs.entityId,
        details: auditLogs.details,
        ip: auditLogs.ip,
        createdAt: auditLogs.createdAt,
        userFullName: users.fullName,
        actorName: users.fullName,
        actorId: users.id,
        userRole: users.role,
      })
      .from(auditLogs)
      .innerJoin(users, eq(users.id, auditLogs.userId))
      .where(eq(auditLogs.organizationId, req.user!.organizationId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(100);

    const formatted = logs.map((l: any) => ({
      ...l,
      changes: l.details,
    }));

    res.json(formatted);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// 8. WEBRTC ICE / TURN SERVERS (Metered.live Integration)
// ============================================================

let cachedIceServers: any[] = [];
let iceServersExpiresAt = 0;

apiRouter.get('/webrtc/ice-servers', requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const now = Date.now();
    if (cachedIceServers.length > 0 && now < iceServersExpiresAt) {
      return res.json({ iceServers: cachedIceServers });
    }

    const turnServerUri = process.env.TURN_SERVER_URI;
    const turnCredential = process.env.TURN_CREDENTIAL || process.env.TURN_USERNAME;

    if (turnServerUri) {
      try {
        const fetchUrl = turnCredential
          ? `${turnServerUri}?apiKey=${encodeURIComponent(turnCredential)}`
          : turnServerUri;
        const response = await fetch(fetchUrl);
        if (response.ok) {
          const servers = await response.json();
          if (Array.isArray(servers) && servers.length > 0) {
            cachedIceServers = servers;
            iceServersExpiresAt = now + 10 * 60 * 1000; // Cache 10 minutes
            return res.json({ iceServers: cachedIceServers });
          }
        }
      } catch (turnErr) {
        console.warn('Failed to fetch dynamic TURN credentials from Metered.live:', turnErr);
      }
    }

    // Static fallback ICE servers with credentials
    const staticIceServers = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun.relay.metered.ca:80' },
      ...(process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL
        ? [
            {
              urls: 'turn:global.relay.metered.ca:80',
              username: process.env.TURN_USERNAME,
              credential: process.env.TURN_CREDENTIAL,
            },
            {
              urls: 'turn:global.relay.metered.ca:443',
              username: process.env.TURN_USERNAME,
              credential: process.env.TURN_CREDENTIAL,
            },
            {
              urls: 'turns:global.relay.metered.ca:443?transport=tcp',
              username: process.env.TURN_USERNAME,
              credential: process.env.TURN_CREDENTIAL,
            },
          ]
        : []),
    ];

    res.json({ iceServers: staticIceServers });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// 9. DOCUMENTS & ATTACHMENTS (S3 / Supabase Storage Integration)
// ============================================================

apiRouter.get('/documents', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const studentId = req.query.studentId as string | undefined;

    let query = db
      .select({
        id: documents.id,
        title: documents.title,
        category: documents.category,
        fileUrl: documents.fileUrl,
        studentId: documents.studentId,
        createdAt: documents.createdAt,
        uploaderName: users.fullName,
        uploaderRole: users.role,
      })
      .from(documents)
      .innerJoin(users, eq(users.id, documents.uploadedByUserId))
      .where(
        studentId
          ? and(eq(documents.organizationId, orgId), eq(documents.studentId, studentId))
          : eq(documents.organizationId, orgId)
      )
      .orderBy(desc(documents.createdAt));

    const docList = await query;
    res.json(docList);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/documents', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { title, category, fileData, fileName, mimeType, studentId } = req.body;
    if (!title || !category || !fileData || !fileName) {
      return res.status(400).json({ error: 'Titre, catégorie, fichier et nom de fichier requis.' });
    }

    const orgId = req.user!.organizationId;
    const fileBuffer = Buffer.from(fileData, 'base64');
    const uploadResult = await uploadFile({
      fileName,
      buffer: fileBuffer,
      contentType: mimeType || 'application/octet-stream',
      organizationId: orgId,
      category,
    });

    const docId = 'doc_' + crypto.randomUUID();
    await db.insert(documents).values({
      id: docId,
      organizationId: orgId,
      title,
      category,
      fileUrl: uploadResult.fileUrl,
      studentId: studentId || null,
      uploadedByUserId: req.user!.id,
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'UPLOAD_DOCUMENT',
      entity: 'DOCUMENT',
      entityId: docId,
      details: `Document ${title} (${category}) téléversé via ${uploadResult.storageType}`,
    });

    res.status(201).json({
      id: docId,
      title,
      category,
      fileUrl: uploadResult.fileUrl,
      storageType: uploadResult.storageType,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// File download / view route for local storage
apiRouter.get('/files/:filename', (req, res) => {
  const filePath = getLocalFilePath(req.params.filename);
  if (!filePath) {
    return res.status(404).json({ error: 'Fichier non trouvé.' });
  }
  res.sendFile(filePath);
});
