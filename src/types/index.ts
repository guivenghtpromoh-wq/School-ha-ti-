export type SchoolRole = 'DIRECTION' | 'PROFESSEUR' | 'ELEVE' | 'PARENT';
export type AuthScope = 'SCHOOL' | 'PLATFORM';

export type PlatformPermission =
  | 'platform.schools.read'
  | 'platform.schools.create'
  | 'platform.schools.update'
  | 'platform.schools.suspend'
  | 'platform.schools.archive'
  | 'platform.requests.read'
  | 'platform.requests.review'
  | 'platform.requests.approve'
  | 'platform.requests.reject'
  | 'platform.users.read'
  | 'platform.personnel.read'
  | 'platform.personnel.manage'
  | 'platform.support.manage'
  | 'platform.reports.read'
  | 'platform.audit.read'
  | 'platform.security.manage';

export type PersonnelPermissionKey =
  | 'personnel.read'
  | 'personnel.create'
  | 'personnel.update'
  | 'personnel.archive'
  | 'personnel.permissions.read'
  | 'personnel.permissions.manage'
  | 'personnel.documents.read'
  | 'personnel.documents.manage'
  | 'personnel.history.read'
  | 'personnel.invitations.manage';

// Role type represents school roles only; Platform Admin is identified strictly by platform_identities
export type Role = SchoolRole;

export interface PlatformIdentity {
  id: string;
  userId: string;
  status: 'ACTIVE' | 'SUSPENDED';
  mfaEnabled: boolean;
  mfaSecret?: string;
  recoveryCodesHash?: string;
  lastMfaCode?: string;
  lastMfaVerifiedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface User {
  id: string;
  organizationId: string | null; // NULL for Platform Admin, required for School users
  institutionalId: string | null; // NULL for Platform Admin; required unique per school for School users
  email: string;
  role: Role | null; // NULL for Platform Admin; SchoolRole for School users
  scope?: AuthScope;
  platformIdentityId?: string | null; // Mandatory for Platform Admin
  fullName: string;
  phone: string;
  avatarUrl: string;
  bio?: string;
  publicKeyE2ee?: string;
  keyVersion?: number;
  keyFingerprint?: string;
  mfaEnabled?: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface SchoolRequest {
  id: string;
  institutionName: string;
  institutionType: string;
  address: string;
  city: string;
  department: string;
  phone: string;
  email: string;
  responsibleName: string;
  responsibleFunction: string;
  estimatedStudentCount: number;
  message?: string;
  optionalDocuments?: string;
  status: 'PENDING' | 'UNDER_REVIEW' | 'CONTACTED' | 'NEEDS_INFORMATION' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  reviewNotes?: string;
  reviewedByUserId?: string;
  reviewedAt?: string;
  approvedOrganizationId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Personnel {
  id: string;
  organizationId: string;
  userId?: string;
  matricule: string;
  firstName: string;
  lastName: string;
  gender: 'M' | 'F';
  email?: string;
  phone?: string;
  nationalId?: string;
  address?: string;
  functionTitle: string;
  departmentName?: string;
  contractType: 'CDI' | 'CDD' | 'TEMPORAIRE' | 'VACATAIRE' | 'STAGIAIRE';
  contractStartDate?: string;
  contractEndDate?: string;
  salary?: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PersonnelFunction {
  id: string;
  organizationId: string;
  name: string;
  description?: string;
  isTeaching: boolean;
  createdAt: string;
}

export interface PersonnelDepartment {
  id: string;
  organizationId: string;
  name: string;
  description?: string;
  createdAt: string;
}

export interface PersonnelPermission {
  id: string;
  organizationId: string;
  personnelId: string;
  permission: string;
  grantedByUserId: string;
  createdAt: string;
}

export interface PersonnelDocument {
  id: string;
  organizationId: string;
  personnelId: string;
  title: string;
  documentType: 'CONTRAT' | 'DIPLOME' | 'IDENTITE' | 'CERTIFICAT' | 'CV' | 'AUTRE';
  fileUrl: string;
  uploadedByUserId: string;
  createdAt: string;
}

export interface PersonnelHistory {
  id: string;
  organizationId: string;
  personnelId: string;
  action: string;
  performedByUserId: string;
  details?: string;
  createdAt: string;
}

export interface Organization {
  id: string;
  name: string;
  code: string;
  address: string;
  phone: string;
  email: string;
  currency: string;
  status: string;
  createdAt: string;
}

export interface AcademicYear {
  id: string;
  organizationId: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  status: string;
}

export interface Term {
  id: string;
  academicYearId: string;
  name: string;
  termNumber: number;
  startDate: string;
  endDate: string;
}

export interface SchoolClass {
  id: string;
  organizationId: string;
  name: string;
  level: string;
  cycle?: string;
  section: string;
  room: string;
  capacity: number;
}

export interface Subject {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  coefficient: number;
  color?: string;
}

export interface Teacher {
  id: string;
  organizationId: string;
  userId: string;
  matricule: string;
  specialty?: string;
  hireDate?: string;
  fullName: string;
  email: string;
  phone?: string;
  isActivated?: boolean;
  activationCode?: string;
}

export interface Student {
  id: string;
  organizationId: string;
  userId?: string;
  matricule: string;
  firstName: string;
  lastName: string;
  gender: 'M' | 'F';
  birthDate?: string;
  classId: string;
  className?: string;
  status?: 'ENROLLED' | 'SUSPENDED' | 'TRANSFERRED';
  isActivated?: boolean;
  activationCode?: string;
}

export interface Guardian {
  id: string;
  organizationId: string;
  userId: string;
  relationship: string;
  fullName?: string;
  phone?: string;
  email?: string;
}

export interface TimetableSlot {
  id: string;
  organizationId: string;
  classId: string;
  subjectId: string;
  teacherId?: string;
  dayOfWeek: string | number;
  startTime: string;
  endTime: string;
  room?: string;
  subjectName?: string;
  className?: string;
  teacherName?: string;
}

export interface AttendanceRecord {
  id: string;
  sessionId?: string;
  studentId: string;
  studentName?: string;
  status: 'PRESENT' | 'ABSENT' | 'RETARD' | 'EXCUSE';
  note?: string;
  recordedAt?: string;
}

export interface Assessment {
  id: string;
  organizationId: string;
  classId: string;
  subjectId: string;
  teacherId: string;
  termId?: string;
  title: string;
  maxScore: number;
  weight: number;
  date: string;
  status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'PUBLISHED' | 'LOCKED';
  className?: string;
  subjectName?: string;
}

export interface Grade {
  id: string;
  assessmentId: string;
  studentId: string;
  score: number;
  comment?: string;
  studentName?: string;
}

export interface ReportCard {
  id: string;
  organizationId: string;
  studentId: string;
  termId: string;
  classId: string;
  average: number;
  totalAbsences: number;
  rank: number;
  classSize: number;
  mention: string;
  status: 'GENERATED' | 'PUBLISHED';
  studentName?: string;
  className?: string;
  termName?: string;
  generatedAt: string;
}

export interface Bulletin {
  id: string;
  studentId: string;
  studentName: string;
  studentMatricule: string;
  classId: string;
  className: string;
  termId: string;
  termName: string;
  generalAverage: number;
  rank: number;
  mention: string;
  details?: any;
  generatedAt: string;
}

export interface Assignment {
  id: string;
  organizationId: string;
  classId: string;
  subjectId: string;
  teacherId: string;
  title: string;
  description: string;
  dueDate: string;
  status: string;
  className?: string;
  subjectName?: string;
  teacherName?: string;
}

export interface Homework {
  id: string;
  classId: string;
  subjectId: string;
  title: string;
  description: string;
  dueDate: string;
  className?: string;
  subjectName?: string;
}

export interface Course {
  id: string;
  organizationId?: string;
  classId: string;
  subjectId: string;
  teacherId?: string;
  title: string;
  description?: string;
  content?: string;
  resourceUrl?: string;
  coverUrl?: string;
  status?: string;
  className?: string;
  subjectName?: string;
  teacherName?: string;
  createdAt?: string;
}

export interface Lesson {
  id: string;
  courseId: string;
  title: string;
  content: string;
  videoUrl: string;
  orderIndex: number;
}

export interface Post {
  id: string;
  organizationId: string;
  authorId: string;
  authorName: string;
  authorRole: Role;
  authorAvatar: string;
  content: string;
  mediaUrl: string;
  mediaType: 'TEXT' | 'PHOTO' | 'VIDEO';
  createdAt: string;
  likesCount: number;
  commentsCount: number;
  hasLiked: boolean;
}

export interface Comment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  content: string;
  createdAt: string;
}

export interface Conversation {
  id: string;
  organizationId: string;
  isGroup: boolean;
  name: string;
  createdAt: string;
  members: Array<{ id: string; fullName: string; role: Role; avatarUrl: string; publicKeyE2ee: string }>;
  lastMessage?: {
    ciphertext: string;
    iv: string;
    senderId: string;
    createdAt: string;
  };
}

export interface E2EEMessage {
  id: string;
  conversationId: string;
  senderId: string;
  ciphertext: string;
  iv: string;
  senderPublicKey: string;
  attachmentUrl?: string;
  isRead?: boolean;
  createdAt: string;
  decryptedText?: string;
}

export interface Invoice {
  id: string;
  organizationId: string;
  studentId: string;
  studentName?: string;
  title: string;
  amount: number;
  balance: number;
  dueDate: string;
  status: 'PENDING' | 'PARTIAL' | 'PAID';
  createdAt: string;
}

export interface Payment {
  id: string;
  organizationId: string;
  invoiceId: string;
  studentId: string;
  cashierId: string;
  amountReceived: number;
  paymentMethod: 'CASH';
  receiptNumber: string;
  createdAt: string;
  studentName?: string;
  invoiceTitle?: string;
  cashierName?: string;
}

export interface Receipt {
  id: string;
  paymentId: string;
  receiptNumber: string;
  studentName: string;
  studentMatricule: string;
  className: string;
  amount: number;
  currency: string;
  cashierName: string;
  invoiceTitle: string;
  balanceRemaining: number;
  createdAt: string;
}

export interface CashRegister {
  id: string;
  organizationId: string;
  name: string;
  currentBalance: number;
  isOpen: boolean;
}

export interface CashSession {
  id: string;
  cashRegisterId: string;
  cashierId: string;
  openingBalance: number;
  theoreticalBalance: number;
  actualBalance?: number;
  variance?: number;
  status: 'OPEN' | 'CLOSED';
  openedAt: string;
  closedAt?: string;
}

export interface Account {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
}

export interface JournalEntry {
  id: string;
  organizationId: string;
  entryNumber: string;
  date: string;
  description: string;
  reference: string;
  createdAt: string;
  lines: Array<{
    accountId: string;
    accountCode: string;
    accountName: string;
    debit: number;
    credit: number;
  }>;
}

export interface DocumentItem {
  id: string;
  organizationId: string;
  title: string;
  category: string;
  fileUrl: string;
  studentId?: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  organizationId: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  link: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  organizationId: string;
  userId: string;
  userName?: string;
  action: string;
  entity: string;
  entityId: string;
  details: string;
  ip: string;
  createdAt: string;
}
