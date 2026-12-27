import { z } from 'zod';

export const loginSchema = z.object({
  schoolCode: z.string().optional(),
  identifier: z.string().min(1, 'Identifiant (email ou matricule) requis.'),
  password: z.string().min(1, 'Mot de passe requis.'),
  role: z.enum(['DIRECTION', 'ADMINISTRATION', 'COMPTABILITE', 'RH', 'SERVICES_SCOLAIRES', 'PROFESSEUR', 'ELEVE', 'PARENT']).optional(),
  category: z.enum(['PERSONNEL', 'STUDENT_GUARDIAN']).optional(),
});

export const activateSchema = z.object({
  code: z.string().min(4, 'Code d’activation requis.'),
  identifier: z.string().trim().min(1, 'Identifiant ou adresse e-mail requis.'),
  password: z.string().min(8, 'Le mot de passe doit comporter au moins 8 caractères.'),
  email: z.string().email().optional().or(z.literal('')),
  phone: z.string().optional().or(z.literal('')),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Mot de passe actuel requis.'),
  newPassword: z.string().min(8, 'Le nouveau mot de passe doit comporter au moins 8 caractères.'),
});

export const publicKeySchema = z.object({
  publicKeyE2ee: z.string().refine((val) => {
    try {
      const parsed = JSON.parse(val);
      return (
        parsed.kty === 'EC' &&
        parsed.crv === 'P-256' &&
        typeof parsed.x === 'string' &&
        typeof parsed.y === 'string'
      );
    } catch {
      return false;
    }
  }, 'Clé publique invalide. Un JWK EC P-256 valide est requis.'),
});

export const classCreateSchema = z.object({
  name: z.string().min(1, 'Le nom de la classe est requis.'),
  level: z.string().min(1, 'Le niveau scolaire est requis.'),
  section: z.string().default('A'),
  room: z.string().optional().default(''),
  capacity: z.coerce.number().int().min(1).max(200).default(40),
});

export const subjectCreateSchema = z.object({
  name: z.string().min(1, 'Le nom de la matière est requis.'),
  code: z.string().min(1).max(10),
  coefficient: z.coerce.number().int().min(1).default(1),
  color: z.string().default('#0B3D2E'),
});

export const teacherCreateSchema = z.object({
  fullName: z.string().min(2, 'Nom complet requis.'),
  email: z.string().email('Email invalide.'),
  phone: z.string().optional(),
  matricule: z.string().optional(),
  specialty: z.string().optional(),
  hireDate: z.string().optional(),
});

export const studentCreateSchema = z.object({
  firstName: z.string().min(1, 'Prénom requis.'),
  lastName: z.string().min(1, 'Nom requis.'),
  gender: z.enum(['M', 'F']).default('M'),
  birthDate: z.string().optional(),
  dateOfBirth: z.string().optional(),
  matricule: z.string().optional(),
  classId: z.string().optional(),
  parentEmail: z.string().email().optional().or(z.literal('')),
});

export const guardianCreateSchema = z.object({
  fullName: z.string().min(2, 'Nom du parent ou tuteur requis.'),
  email: z.string().email('Email du parent requis.'),
  phone: z.string().optional(),
  relationship: z.string().default('Parent'),
  studentIds: z.array(z.string()).min(1, 'Au moins un élève doit être lié à ce parent.'),
  isPrimary: z.boolean().default(false),
  isFinancial: z.boolean().default(true),
  emergencyContact: z.boolean().default(false),
});

export const attendanceSessionSchema = z.object({
  classId: z.string().min(1, 'Classe requise.'),
  teacherId: z.string().optional(),
  subjectId: z.string().optional().nullable(),
  timetableId: z.string().optional().nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date requise au format AAAA-MM-JJ.').refine((value) => { const parsed = new Date(value + 'T00:00:00.000Z'); return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value; }, 'Date de calendrier invalide.'),
  records: z.array(
    z.object({
      studentId: z.string().min(1),
      status: z.enum(['PRESENT', 'ABSENT', 'RETARD', 'EXCUSE']),
      note: z.string().max(500).optional(),
    })
  ).min(1, 'Au moins un élève requis dans l’appel.').superRefine((items, context) => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      if (seen.has(item.studentId)) {
        context.addIssue({ code: 'custom', path: [index, 'studentId'], message: 'Un élève ne peut apparaître qu’une seule fois dans une feuille de présence.' });
      }
      seen.add(item.studentId);
    });
  }),
});

export const timetableCreateSchema = z.object({
  classId: z.string().min(1, 'Classe requise.'),
  subjectId: z.string().min(1, 'Matière requise.'),
  teacherId: z.string().min(1, 'Enseignant requis.').optional(),
  dayOfWeek: z.union([z.number().int().min(1).max(7), z.string()]),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Format heure de début: HH:mm'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Format heure de fin: HH:mm'),
  room: z.string().optional().default(''),
});

export const assessmentCreateSchema = z.object({
  classId: z.string().min(1, 'Classe requise.'),
  subjectId: z.string().min(1, 'Matière requise.'),
  teacherId: z.string().optional(),
  termId: z.string().optional(),
  title: z.string().min(1, 'Titre de l’évaluation requis.'),
  maxScore: z.coerce.number().finite().positive('La note maximale doit être positive.').optional(),
  weight: z.coerce.number().finite().positive('Le coefficient doit être positif.').default(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date requise au format AAAA-MM-JJ.').refine((value) => { const parsed = new Date(value + 'T00:00:00.000Z'); return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value; }, 'Date de calendrier invalide.'),
});

export const assessmentStatusSchema = z.object({
  status: z.enum(['DRAFT', 'SUBMITTED', 'APPROVED', 'PUBLISHED', 'LOCKED']),
});

export const gradesSubmitSchema = z.object({
  gradesList: z.array(
    z.object({
      studentId: z.string().min(1),
      score: z.coerce.number().refine((val) => Number.isFinite(val) && val >= 0, 'La note doit être un nombre fini supérieur ou égal à zéro.'),
      comment: z.string().max(500).optional(),
      reason: z.string().max(500).optional(),
    })
  ).min(1, 'Au moins une note requise.').superRefine((items, context) => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      if (seen.has(item.studentId)) {
        context.addIssue({ code: 'custom', path: [index, 'studentId'], message: 'Un élève ne peut apparaître qu’une seule fois dans une soumission de notes.' });
      }
      seen.add(item.studentId);
    });
  }),
});

export const courseCreateSchema = z.object({
  classId: z.string().min(1, 'Classe requise.'),
  subjectId: z.string().min(1, 'Matière requise.'),
  teacherId: z.string().optional(),
  title: z.string().min(1, 'Titre du cours requis.'),
  description: z.string().optional().default(''),
  coverUrl: z.string().optional().default(''),
});

export const lessonCreateSchema = z.object({
  title: z.string().min(1, 'Titre de la leçon requis.'),
  content: z.string().optional().default(''),
  videoUrl: z.string().optional().default(''),
  orderIndex: z.coerce.number().int().default(1),
});

export const assignmentCreateSchema = z.object({
  classId: z.string().min(1, 'Classe requise.'),
  subjectId: z.string().min(1, 'Matière requise.'),
  teacherId: z.string().optional(),
  title: z.string().min(1, 'Titre du devoir requis.'),
  description: z.string().min(1, 'Description requise.'),
  dueDate: z.string().min(1, 'Date d’échéance requise.'),
});

export const invoiceCreateSchema = z.object({
  studentId: z.string().min(1, 'Élève requis.'),
  title: z.string().min(1, 'Libellé de la facture requis.'),
  amount: z.coerce.number().positive('Le montant doit être un nombre positif supérieur à zéro.'),
  dueDate: z.string().min(1, 'Date d’échéance requise.'),
  currency: z.string().default('HTG'),
});

export const paymentCreateSchema = z.object({
  invoiceId: z.string().min(1, 'Facture requise.'),
  payerName: z.string().trim().min(2, 'Le nom du payeur est requis.').max(160, 'Le nom du payeur est trop long.'),
  amountReceived: z.coerce.number().positive('Le montant reçu doit être supérieur à zéro.'),
  cashSessionId: z.string().optional().nullable(),
  idempotencyKey: z.string().optional(),
});

export const postCreateSchema = z.object({
  content: z.string().min(1, 'Le texte de la publication est requis.'),
  mediaUrl: z.string().optional().default(''),
  mediaType: z.enum(['TEXT', 'PHOTO', 'VIDEO']).default('TEXT'),
});

export const commentCreateSchema = z.object({
  content: z.string().min(1, 'Commentaire requis.'),
});
