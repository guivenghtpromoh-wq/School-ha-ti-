import crypto from 'node:crypto';
import { initDatabase, db } from '../src/db/index.ts';
import { hashPassword } from '../src/server/auth.ts';
import {
  organizations, campuses, academicYears, terms, classes, subjects,
  users, teachers, students, guardians, studentGuardians, activationCodes, personnel,
} from '../src/db/schema.ts';

if (process.env.ENABLE_DEMO_SEED !== 'true' || process.env.RAILWAY_ENVIRONMENT_NAME !== 'test') {
  throw new Error('Demo seed refused: it can run only when ENABLE_DEMO_SEED=true in the Railway test environment.');
}

const demoPassword = process.env.DEMO_SEED_PASSWORD;
if (!demoPassword || demoPassword.length < 12) {
  throw new Error('DEMO_SEED_PASSWORD must be set to a password of at least 12 characters.');
}

await initDatabase();

const orgId = 'demo-school-haiti-2026';
const campusId = 'demo-campus-main';
const yearId = 'demo-year-2026-2027';
const termId = 'demo-term-1';
const classId = 'demo-class-9af-a';
const mathId = 'demo-subject-math';
const frenchId = 'demo-subject-french';

await db.insert(organizations).values({
  id: orgId,
  name: 'École Démo Haïti',
  code: 'DEMO2026',
  address: 'Rue de la Démo, Port-au-Prince, Haïti',
  phone: '+509 0000-0000',
  email: 'contact@demo.schoolhait.test',
  currency: 'HTG',
  status: 'ACTIVE',
}).onConflictDoNothing();

await db.insert(campuses).values({
  id: campusId, organizationId: orgId, name: 'Campus principal',
  address: 'Port-au-Prince, Haïti',
}).onConflictDoNothing();

await db.insert(academicYears).values({
  id: yearId, organizationId: orgId, name: '2026-2027',
  startDate: '2026-08-17', endDate: '2027-06-25', isCurrent: true, status: 'ACTIVE',
}).onConflictDoNothing();

await db.insert(terms).values({
  id: termId, academicYearId: yearId, name: '1er Trimestre', termNumber: 1,
  startDate: '2026-08-17', endDate: '2026-11-20',
}).onConflictDoNothing();

await db.insert(classes).values({
  id: classId, organizationId: orgId, name: '9e AF - A',
  level: 'Fondamental', section: 'A', room: 'Salle 01', capacity: 35,
}).onConflictDoNothing();

await db.insert(subjects).values([
  { id: mathId, organizationId: orgId, name: 'Mathématiques', code: 'MATH', coefficient: 2 },
  { id: frenchId, organizationId: orgId, name: 'Français', code: 'FR', coefficient: 2 },
]).onConflictDoNothing();

const passwordHash = await hashPassword(demoPassword);
const demoUsers = [
  { id: 'demo-user-director', organizationId: orgId, institutionalId: 'DIR-DEMO-001', email: 'directeur@demo.schoolhait.test', passwordHash, role: 'DIRECTION', fullName: 'Jean Directeur Démo', phone: '+509 0000-0001', isActive: true },
  { id: 'demo-user-teacher', organizationId: orgId, institutionalId: 'PROF-DEMO-001', email: 'professeur@demo.schoolhait.test', passwordHash, role: 'PROFESSEUR', fullName: 'Marie Professeure Démo', phone: '+509 0000-0002', isActive: true },
  { id: 'demo-user-student', organizationId: orgId, institutionalId: 'ELEVE-DEMO-001', email: 'eleve@demo.schoolhait.test', passwordHash, role: 'ELEVE', fullName: 'David Élève Démo', phone: '', isActive: true },
  { id: 'demo-user-parent', organizationId: orgId, institutionalId: 'PARENT-DEMO-001', email: 'parent@demo.schoolhait.test', passwordHash, role: 'PARENT', fullName: 'Anne Parent Démo', phone: '+509 0000-0003', isActive: true },
];
for (const user of demoUsers) {
  await db.insert(users).values(user).onConflictDoNothing();
}

await db.insert(personnel).values({
  id: 'demo-personnel-teacher', organizationId: orgId, userId: 'demo-user-teacher',
  matricule: 'PROF-DEMO-001', firstName: 'Marie', lastName: 'Professeure Démo',
  gender: 'F', email: 'professeur@demo.schoolhait.test', phone: '+509 0000-0002',
  functionTitle: 'Professeure de mathématiques', departmentName: 'Enseignement',
  contractType: 'CDI', contractStartDate: '2024-09-01', status: 'ACTIVE',
}).onConflictDoNothing();

await db.insert(teachers).values({
  id: 'demo-teacher-001', organizationId: orgId, userId: 'demo-user-teacher',
  personnelId: 'demo-personnel-teacher', matricule: 'PROF-DEMO-001',
  specialty: 'Mathématiques', hireDate: '2024-09-01',
}).onConflictDoNothing();

await db.insert(students).values({
  id: 'demo-student-001', organizationId: orgId, userId: 'demo-user-student',
  matricule: 'ELEVE-DEMO-001', firstName: 'David', lastName: 'Élève Démo',
  gender: 'M', birthDate: '2012-04-12', classId, status: 'ENROLLED',
}).onConflictDoNothing();

await db.insert(guardians).values({
  id: 'demo-guardian-001', organizationId: orgId, userId: 'demo-user-parent',
  relationship: 'Mère',
}).onConflictDoNothing();

await db.insert(studentGuardians).values({
  id: 'demo-student-guardian-001', organizationId: orgId,
  studentId: 'demo-student-001', guardianId: 'demo-guardian-001',
  isPrimary: true, isFinancial: true, emergencyContact: true,
}).onConflictDoNothing();

// One-time, role-specific invitations for this isolated Railway test environment.
// Only hashes are stored; the plaintext demo codes are intentionally test-only.
const demoInvitations = [
  { code: 'DIR-DEMO26', role: 'DIRECTION', targetIdentifier: 'DIR-DEMO-001', targetName: 'Jean Directeur Démo' },
  { code: 'PROF-DEMO26', role: 'PROFESSEUR', targetIdentifier: 'PROF-DEMO-001', targetName: 'Marie Professeure Démo' },
  { code: 'ELEVE-DEMO26', role: 'ELEVE', targetIdentifier: 'ELEVE-DEMO-001', targetName: 'David Élève Démo' },
  { code: 'PARENT-DEMO', role: 'PARENT', targetIdentifier: 'demo-guardian-001', targetName: 'Anne Parent Démo' },
];
const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
for (const invitation of demoInvitations) {
  const normalizedCode = invitation.code.trim().toUpperCase();
  const codeHash = crypto.createHash('sha256').update(normalizedCode).digest('hex');
  await db.insert(activationCodes).values({
    id: `demo-act-${invitation.role.toLowerCase()}`,
    organizationId: orgId,
    codeHash,
    codeMasked: `${normalizedCode.slice(0, 3)}-***`,
    role: invitation.role,
    targetIdentifier: invitation.targetIdentifier,
    targetName: invitation.targetName,
    expiresAt,
    isRevoked: false,
    isUsed: false,
  }).onConflictDoNothing();
}

console.log('Demo school seeded with 4 role-specific activation codes for the isolated Railway test environment.');
