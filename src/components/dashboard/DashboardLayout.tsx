import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { apiFetch } from '../../api/client';
import RoleOverview from './RoleOverview';
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  Layers,
  Calendar,
  UserCheck,
  Award,
  FileText,
  BookOpen,
  Banknote,
  MessageSquare,
  Bell,
  Globe,
  ShieldAlert,
  LogOut,
  Building2,
  Menu,
  X,
  Search,
  UserRound,
  LockKeyhole,
} from 'lucide-react';

const PersonnelManager = React.lazy(() => import('../direction/PersonnelManager'));
const ClassesAndSubjects = React.lazy(() => import('../direction/ClassesAndSubjects'));
const GuardiansList = React.lazy(() => import('../direction/GuardiansList'));
const StudentsManager = React.lazy(() => import('../direction/StudentsManager'));
const DocumentsManager = React.lazy(() => import('../direction/DocumentsManager'));
const AuditLogsView = React.lazy(() => import('../direction/AuditLogsView'));
const AttendanceManager = React.lazy(() => import('../academic/AttendanceManager'));
const GradesManager = React.lazy(() => import('../academic/GradesManager'));
const CompetencyFrameworkManager = React.lazy(() => import('../academic/CompetencyFrameworkManager'));
const TimetableManager = React.lazy(() => import('../academic/TimetableManager'));
const ReportCardsManager = React.lazy(() => import('../academic/ReportCardsManager'));
const StudentAcademicRecords = React.lazy(() => import('../academic/StudentAcademicRecords'));
const CoursesManager = React.lazy(() => import('../academic/CoursesManager'));
const AssignmentsManager = React.lazy(() => import('../academic/AssignmentsManager'));
const CashFinance = React.lazy(() => import('../finance/CashFinance'));
const SchoolOperations = React.lazy(() => import('../direction/SchoolOperations'));
const NotificationCenter = React.lazy(() => import('./NotificationCenter'));
const EarlyWarningManager = React.lazy(() => import('../direction/EarlyWarningManager'));
const DirectionPermissionRequests = React.lazy(() => import('../direction/DirectionPermissionRequests'));
const SchoolFeaturesHub = React.lazy(() => import('../direction/SchoolFeaturesHub'));
const SupportCenter = React.lazy(() => import('../direction/SupportCenter'));
const ProfileSettings = React.lazy(() => import('./ProfileSettings'));
const AccountSecuritySettings = React.lazy(() => import('./AccountSecuritySettings'));

export const DashboardLayout: React.FC = () => {
  const { user, organization, logout } = useAuth();
  const { language, setLanguage, t } = useLanguage();

  const role = user?.role || 'ELEVE';
  const [stats, setStats] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<string>('OVERVIEW');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [menuSearch, setMenuSearch] = useState('');
  const [directionPermissions, setDirectionPermissions] = useState<string[]>([]);

  useEffect(() => {
    if (role !== 'DIRECTION') {
      setDirectionPermissions([]);
      return;
    }
    let cancelled = false;
    apiFetch<{ permissions: string[] }>('/direction/permissions')
      .then((result) => {
        if (!cancelled) setDirectionPermissions(Array.isArray(result.permissions) ? result.permissions : []);
      })
      .catch((error) => {
        if (!cancelled) {
          setDirectionPermissions([]);
          console.warn('Failed to load Director permissions:', error);
        }
      });
    return () => { cancelled = true; };
  }, [role, activeTab]);

  useEffect(() => {
    let cancelled = false;
    setStats(null);
    apiFetch('/dashboard/stats')
      .then((data) => {
        if (!cancelled) setStats(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setStats(null);
          console.warn('Failed to load dashboard stats:', err);
        }
      });
    return () => { cancelled = true; };
  }, [role, activeTab]);

  const getMenuItems = () => {
    switch (role) {
      case 'DIRECTION': {
        const defaultReadPermissions = new Set([
          'academic.courses.read',
          'academic.assignments.read',
          'academic.assessments.read',
          'academic.grades.read',
          'academic.report_cards.read',
        ]);
        const has = (...permissions: string[]) => permissions.some((permission) =>
          directionPermissions.includes(permission) || defaultReadPermissions.has(permission)
        );
        const items: { id: string; label: string; icon: any }[] = [
          { id: 'OVERVIEW', label: t('dashboard'), icon: LayoutDashboard },
          { id: 'PROFILE', label: 'Mon profil', icon: UserRound },
          { id: 'SECURITY', label: language === 'ht' ? 'Sekirite kont lan' : 'Sécurité du compte', icon: LockKeyhole },
          { id: 'PERMISSIONS', label: language === 'ht' ? 'Lòt otorizasyon' : 'Habilitations supplémentaires', icon: ShieldAlert },
          { id: 'PERSONNEL', label: language === 'ht' ? 'Pèsonèl' : 'Personnel', icon: Users },
          { id: 'STUDENTS', label: language === 'ht' ? 'Dosye elèv yo' : 'Dossiers des élèves', icon: GraduationCap },
          { id: 'GUARDIANS', label: language === 'ht' ? 'Paran & Titè' : 'Parents & Tuteurs', icon: Users },
          { id: 'DOCUMENTS', label: language === 'ht' ? 'Dokiman lekòl' : 'Documents scolaires', icon: FileText },
          { id: 'EARLY_WARNING', label: language === 'ht' ? 'Siyal avètisman bonè' : 'Alerte précoce', icon: ShieldAlert },
          { id: 'SUPPORT', label: language === 'ht' ? 'Sipò teknik' : 'Assistance', icon: MessageSquare },
          { id: 'AUDIT', label: t('audit_log'), icon: ShieldAlert },
        ];

        if (has('academic.structure.manage')) items.push({ id: 'CLASSES_SUBJECTS', label: language === 'ht' ? 'Klas ak matyè' : 'Classes et matières', icon: Layers });
        if (role === 'DIRECTION' || has('academic.timetables.manage')) items.push({ id: 'TIMETABLE', label: t('timetable'), icon: Calendar });
        if (has('academic.attendance.read', 'academic.attendance.take')) items.push({ id: 'ATTENDANCE', label: t('attendance'), icon: UserCheck });
        if (has('academic.grades.read', 'academic.grades.manage', 'academic.assessments.read', 'academic.assessments.manage')) items.push({ id: 'GRADES', label: t('grades_exams'), icon: Award });
        if (has('academic.competencies.read', 'academic.competencies.manage', 'academic.competencies.evaluate')) items.push({ id: 'COMPETENCIES', label: language === 'ht' ? 'Konpetans' : 'Compétences', icon: Award });
        if (has('academic.report_cards.read', 'academic.report_cards.manage')) items.push({ id: 'BULLETINS', label: t('report_cards'), icon: FileText });
        if (has('academic.courses.read', 'academic.courses.manage')) items.push({ id: 'COURSES', label: t('courses_homework'), icon: BookOpen });
        if (has('academic.assignments.read', 'academic.assignments.manage')) items.push({ id: 'ASSIGNMENTS', label: language === 'ht' ? 'Devwa' : 'Devoirs et travaux', icon: FileText });
        if (has('finance.cash.read', 'finance.invoices.read')) {
          items.push({ id: 'FINANCE', label: language === 'ht' ? 'Finans' : 'Finances', icon: Banknote });
        }
        if (has('hr.records.read')) {
          items.push({ id: 'OPERATIONS', label: language === 'ht' ? 'Jesyon RH' : 'Gestion RH', icon: Building2 });
        }
        if (has('admissions.read')) items.push({ id: 'OPERATION_admissions', label: language === 'ht' ? 'Admisyon' : 'Admissions', icon: Layers });
        if (has('library.read')) items.push({ id: 'OPERATION_library', label: language === 'ht' ? 'Bibliyotèk' : 'Bibliothèque', icon: BookOpen });
        if (has('transport.read')) items.push({ id: 'OPERATION_transport', label: language === 'ht' ? 'Transpò' : 'Transport scolaire', icon: Building2 });
        if (has('canteen.read')) items.push({ id: 'OPERATION_canteen', label: language === 'ht' ? 'Kantin' : 'Restauration scolaire', icon: Building2 });
        if (has('inventory.read')) items.push({ id: 'OPERATION_inventory', label: language === 'ht' ? 'Envantè' : 'Stocks et fournitures', icon: Layers });
        if (has('maintenance.read')) items.push({ id: 'OPERATION_maintenance', label: language === 'ht' ? 'Antretyen' : 'Maintenance', icon: Building2 });
        if (has('boarding.read')) {
          items.push({ id: 'OPERATION_boardingRooms', label: language === 'ht' ? 'Chanm entènat' : 'Internat — chambres', icon: Building2 });
          items.push({ id: 'OPERATION_boardingAssignments', label: language === 'ht' ? 'Akomodasyon' : 'Internat — affectations', icon: Users });
        }
        if (has('notifications.manage')) items.push({ id: 'OPERATION_notifications', label: language === 'ht' ? 'Anons' : 'Annonces scolaires', icon: Bell });
        return items;
      }
      case 'ADMINISTRATION':
        return [
          { id: 'OVERVIEW', label: language === 'ht' ? 'Espas Administrasyon' : 'Espace Administration', icon: LayoutDashboard },
          { id: 'PROFILE', label: 'Mon profil', icon: UserRound },
          { id: 'SECURITY', label: language === 'ht' ? 'Sekirite kont lan' : 'Sécurité du compte', icon: LockKeyhole },
          { id: 'DIRECTION_PERMISSIONS', label: language === 'ht' ? 'Otorizasyon Direksyon' : 'Habilitations Direction', icon: ShieldAlert },
          { id: 'STUDENTS', label: language === 'ht' ? 'Dosye elèv yo' : 'Dossiers des élèves', icon: GraduationCap },
          { id: 'DOCUMENTS', label: language === 'ht' ? 'Dokiman lekòl' : 'Documents scolaires', icon: FileText },
          { id: 'GUARDIANS', label: language === 'ht' ? 'Paran & Titè' : 'Parents & Tuteurs', icon: Users },
          { id: 'OPERATIONS', label: language === 'ht' ? 'Admisyon ak operasyon' : 'Admissions et opérations', icon: Building2 },
          { id: 'MESSAGES', label: t('e2ee_messages'), icon: MessageSquare },
        ];
      case 'COMPTABILITE':
        return [
          { id: 'OVERVIEW', label: language === 'ht' ? 'Espas Finans' : 'Espace Finances', icon: LayoutDashboard },
          { id: 'PROFILE', label: 'Mon profil', icon: UserRound },
          { id: 'SECURITY', label: language === 'ht' ? 'Sekirite kont lan' : 'Sécurité du compte', icon: LockKeyhole },
          { id: 'FINANCE', label: language === 'ht' ? 'Kontablite ak kès' : 'Comptabilité et caisse', icon: Banknote },
          { id: 'MESSAGES', label: t('e2ee_messages'), icon: MessageSquare },
        ];
      case 'RH':
        return [
          { id: 'OVERVIEW', label: language === 'ht' ? 'Espas Resous Imèn' : 'Espace RH', icon: LayoutDashboard },
          { id: 'PROFILE', label: 'Mon profil', icon: UserRound },
          { id: 'SECURITY', label: language === 'ht' ? 'Sekirite kont lan' : 'Sécurité du compte', icon: LockKeyhole },
          { id: 'OPERATIONS', label: language === 'ht' ? 'Jesyon RH' : 'Gestion RH', icon: Users },
          { id: 'MESSAGES', label: t('e2ee_messages'), icon: MessageSquare },
        ];
      case 'SERVICES_SCOLAIRES':
        return [
          { id: 'OVERVIEW', label: language === 'ht' ? 'Sèvis lekòl' : 'Services scolaires', icon: LayoutDashboard },
          { id: 'PROFILE', label: 'Mon profil', icon: UserRound },
          { id: 'SECURITY', label: language === 'ht' ? 'Sekirite kont lan' : 'Sécurité du compte', icon: LockKeyhole },
          { id: 'OPERATIONS', label: language === 'ht' ? 'Jesyon sèvis yo' : 'Gestion des services', icon: Building2 },
          { id: 'MESSAGES', label: t('e2ee_messages'), icon: MessageSquare },
        ];
      case 'PROFESSEUR':
        return [
          { id: 'OVERVIEW', label: t('my_space'), icon: LayoutDashboard },
          { id: 'PROFILE', label: 'Mon profil', icon: UserRound },
          { id: 'SECURITY', label: language === 'ht' ? 'Sekirite kont lan' : 'Sécurité du compte', icon: LockKeyhole },
          { id: 'ATTENDANCE', label: t('take_attendance'), icon: UserCheck },
          { id: 'GRADES', label: t('grades_entry'), icon: Award },
          { id: 'COMPETENCIES', label: language === 'ht' ? 'Konpetans' : 'Compétences', icon: Award },
          { id: 'COURSES', label: t('courses_homework'), icon: BookOpen },
          { id: 'ASSIGNMENTS', label: 'Devoirs & travaux', icon: FileText },
          { id: 'TIMETABLE', label: t('timetable'), icon: Calendar },
          { id: 'BULLETINS', label: t('report_cards'), icon: FileText },
          { id: 'MESSAGES', label: t('e2ee_messages'), icon: MessageSquare },
        ];
      case 'ELEVE':
        return [
          { id: 'OVERVIEW', label: t('my_space'), icon: LayoutDashboard },
          { id: 'PROFILE', label: 'Mon profil', icon: UserRound },
          { id: 'SECURITY', label: language === 'ht' ? 'Sekirite kont lan' : 'Sécurité du compte', icon: LockKeyhole },
          { id: 'COURSES', label: t('courses_homework'), icon: BookOpen },
          { id: 'ASSIGNMENTS', label: 'Devoirs', icon: FileText },
          { id: 'GRADES', label: t('grades_exams'), icon: Award },
          { id: 'ATTENDANCE', label: t('attendance'), icon: UserCheck },
          { id: 'BULLETINS', label: t('report_cards'), icon: FileText },
          { id: 'TIMETABLE', label: t('timetable'), icon: Calendar },
          { id: 'MESSAGES', label: t('e2ee_messages'), icon: MessageSquare },
        ];
      case 'PARENT':
        return [
          { id: 'OVERVIEW', label: language === 'ht' ? 'Espas Paran yo' : 'Espace Parents', icon: LayoutDashboard },
          { id: 'PROFILE', label: 'Mon profil', icon: UserRound },
          { id: 'SECURITY', label: language === 'ht' ? 'Sekirite kont lan' : 'Sécurité du compte', icon: LockKeyhole },
          { id: 'ASSIGNMENTS', label: 'Devoirs', icon: FileText },
          { id: 'GRADES', label: t('grades_exams'), icon: Award },
          { id: 'ATTENDANCE', label: t('attendance'), icon: UserCheck },
          { id: 'BULLETINS', label: t('report_cards'), icon: FileText },
          { id: 'TIMETABLE', label: t('timetable'), icon: Calendar },
          { id: 'FINANCE', label: language === 'ht' ? 'Peman & Fakti' : 'Frais de Scolarité', icon: Banknote },
          { id: 'MESSAGES', label: t('e2ee_messages'), icon: MessageSquare },
        ];
      default:
        return [
          { id: 'OVERVIEW', label: t('my_space'), icon: LayoutDashboard },
          { id: 'PROFILE', label: 'Mon profil', icon: UserRound },
          { id: 'SECURITY', label: language === 'ht' ? 'Sekirite kont lan' : 'Sécurité du compte', icon: LockKeyhole },
          { id: 'COURSES', label: t('courses_homework'), icon: BookOpen },
          { id: 'ASSIGNMENTS', label: 'Devoirs', icon: FileText },
          { id: 'BULLETINS', label: t('report_cards'), icon: FileText },
          { id: 'TIMETABLE', label: t('timetable'), icon: Calendar },
          { id: 'MESSAGES', label: t('e2ee_messages'), icon: MessageSquare },
        ];
    }
  };

  // CampusLink est un espace intégré, accessible sous son propre nom.
  const menuItems = [...getMenuItems(), { id: 'NOTIFICATIONS', label: language === 'ht' ? 'Notifikasyon' : 'Notifications', icon: Bell }, { id: 'CAMPUSLINK', label: 'CampusLink', icon: Globe }];

  const mobilePrimaryIds: Record<string, string[]> = {
    DIRECTION: ['OVERVIEW', 'PERMISSIONS', 'CAMPUSLINK'],
    ADMINISTRATION: ['OVERVIEW', 'STUDENTS', 'MESSAGES', 'CAMPUSLINK'],
    COMPTABILITE: ['OVERVIEW', 'FINANCE', 'MESSAGES', 'CAMPUSLINK'],
    RH: ['OVERVIEW', 'OPERATIONS', 'MESSAGES', 'CAMPUSLINK'],
    SERVICES_SCOLAIRES: ['OVERVIEW', 'OPERATIONS', 'MESSAGES', 'CAMPUSLINK'],
    PROFESSEUR: ['OVERVIEW', 'ATTENDANCE', 'MESSAGES', 'CAMPUSLINK'],
    ELEVE: ['OVERVIEW', 'COURSES', 'MESSAGES', 'CAMPUSLINK'],
    PARENT: ['OVERVIEW', 'GRADES', 'MESSAGES', 'CAMPUSLINK'],
  };
  const mobileNavItems = (mobilePrimaryIds[role] || ['OVERVIEW']).map((id) => menuItems.find((item) => item.id === id)).filter(Boolean);

  const groupDefinitions: Record<string, { title: string; ids: string[] }[]> = {
    DIRECTION: [
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY', 'PERMISSIONS'] },
      { title: 'PILOTAGE', ids: ['OVERVIEW', 'AUDIT', 'EARLY_WARNING', 'COMPETENCIES'] },
      { title: 'COMMUNAUTÉ SCOLAIRE', ids: ['STUDENTS', 'GUARDIANS', 'PERSONNEL'] },
      { title: 'ORGANISATION', ids: ['CLASSES_SUBJECTS', 'TIMETABLE', 'ATTENDANCE', 'DOCUMENTS'] },
      { title: 'MODULES INDÉPENDANTS', ids: ['OPERATIONS', "FEATURE_lesson-planning","FEATURE_digital-lab","FEATURE_competitions","FEATURE_student-portfolio","FEATURE_school-events","FEATURE_visitor-register","FEATURE_student-clubs","FEATURE_career-guidance","FEATURE_scholarships","FEATURE_staff-development","OPERATION_maintenance","OPERATION_inventory","OPERATION_transport","OPERATION_canteen","OPERATION_admissions","OPERATION_library","OPERATION_boardingRooms","OPERATION_boardingAssignments","OPERATION_notifications"] },
      { title: 'PÉDAGOGIE', ids: ['GRADES', 'BULLETINS', 'COURSES', 'ASSIGNMENTS'] },
      { title: 'FINANCES ET COMMUNICATION', ids: ['FINANCE', 'MESSAGES', 'SUPPORT'] },
    ],
    PROFESSEUR: [
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY'] },
      { title: 'ESPACE PERSONNEL', ids: ['OVERVIEW', 'TIMETABLE'] },
      { title: 'SUIVI PÉDAGOGIQUE', ids: ['ATTENDANCE', 'GRADES', 'COURSES', 'ASSIGNMENTS', 'BULLETINS'] },
      { title: 'COMMUNICATION', ids: ['MESSAGES'] },
    ],
    ELEVE: [
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY'] },
      { title: 'MON ESPACE', ids: ['OVERVIEW', 'TIMETABLE'] },
      { title: 'APPRENTISSAGE', ids: ['COURSES', 'ASSIGNMENTS', 'GRADES', 'BULLETINS'] },
      { title: 'VIE SCOLAIRE', ids: ['ATTENDANCE', 'MESSAGES'] },
    ],
    PARENT: [
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY'] },
      { title: 'SUIVI DE MON ENFANT', ids: ['OVERVIEW', 'ATTENDANCE', 'TIMETABLE'] },
      { title: 'SCOLARITÉ', ids: ['GRADES', 'ASSIGNMENTS', 'BULLETINS', 'FINANCE'] },
      { title: 'COMMUNICATION', ids: ['MESSAGES'] },
    ],
    ADMINISTRATION: [
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY'] },
      { title: 'ACCUEIL', ids: ['OVERVIEW'] },
      { title: 'DOSSIERS SCOLAIRES', ids: ['STUDENTS', 'GUARDIANS', 'DOCUMENTS'] },
      { title: 'GESTION ADMINISTRATIVE', ids: ['OPERATIONS', 'DIRECTION_PERMISSIONS', 'MESSAGES'] },
    ],
    COMPTABILITE: [
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY'] },
      { title: 'ESPACE FINANCIER', ids: ['OVERVIEW', 'FINANCE'] },
      { title: 'RELATIONS INTERNES', ids: ['MESSAGES'] },
    ],
    RH: [
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY'] },
      { title: 'RESSOURCES HUMAINES', ids: ['OVERVIEW', 'OPERATIONS'] },
      { title: 'COMMUNICATION', ids: ['MESSAGES'] },
    ],
    SERVICES_SCOLAIRES: [
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY'] },
      { title: 'SERVICES', ids: ['OVERVIEW', 'OPERATIONS'] },
      { title: 'COMMUNICATION', ids: ['MESSAGES'] },
    ],
  };
  const usedMenuIds = new Set((groupDefinitions[role] || []).flatMap((group) => group.ids));
  const navigationGroups = (groupDefinitions[role] || [{ title: 'MENU', ids: menuItems.map((item) => item.id) }])
    .map((group) => ({ title: group.title, items: menuItems.filter((item) => group.ids.includes(item.id)) }))
    .filter((group) => group.items.length > 0);
  const ungroupedItems = menuItems.filter((item) => !usedMenuIds.has(item.id));
  if (ungroupedItems.length) navigationGroups.push({ title: 'AUTRES RUBRIQUES', items: ungroupedItems });
  const normalizedMenuSearch = menuSearch.trim().toLocaleLowerCase('fr');

  return (
    <div className="min-h-screen bg-[#F4F7F4] flex text-[#17211C]">
      {mobileMenuOpen && <button aria-label="Fermer le menu" onClick={() => setMobileMenuOpen(false)} className="fixed inset-0 z-30 bg-black/40 md:hidden" />}
      <aside className={'fixed inset-y-0 left-0 z-40 flex w-[280px] max-w-[86vw] flex-col bg-[#071C15] text-white transition-transform duration-200 md:sticky md:top-0 md:h-screen md:w-[280px] md:max-w-none md:translate-x-0 ' + (mobileMenuOpen ? 'translate-x-0' : '-translate-x-full')}>
        <div className="flex min-h-[82px] items-center gap-3 border-b border-white/10 px-5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-white p-1"><img src="/school-haiti.svg" alt="School Haïti" className="h-full w-full object-contain" /></div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-bold tracking-wide">{organization?.name || 'SCHOOL HAÏT'}</p>
            <p className="mt-0.5 text-xs text-white/60">{organization?.code || 'Établissement scolaire'}</p>
          </div>
          <button onClick={() => setMobileMenuOpen(false)} className="rounded-md p-2 text-white/70 hover:bg-white/10 md:hidden" aria-label="Fermer"><X className="h-5 w-5" /></button>
        </div>
        <div className="border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-sm font-semibold">{(user?.name || user?.email || 'SH').slice(0, 2).toUpperCase()}</div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{user?.name || user?.email || 'Utilisateur'}</p>
              <p className="mt-0.5 text-xs text-white/60">{role}</p>
            </div>
          </div>
        </div>
        <div className="px-4 pt-4">
          <label className="flex h-11 items-center gap-2 rounded-md border border-white/15 bg-white/10 px-3 text-white/70 focus-within:border-white/40">
            <Search className="h-4 w-4 shrink-0" />
            <input value={menuSearch} onChange={(e) => setMenuSearch(e.target.value)} placeholder="Rechercher dans le menu..." className="w-full min-w-0 bg-transparent text-sm text-white placeholder:text-white/55 outline-none" />
          </label>
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
          {navigationGroups.map((group) => {
            const visibleItems = group.items.filter((item) => !normalizedMenuSearch || item.label.toLocaleLowerCase('fr').includes(normalizedMenuSearch));
            if (!visibleItems.length) return null;
            return (
              <div key={group.title} className="mb-5">
                <p className="px-3 pb-2 text-[10px] font-bold tracking-[0.13em] text-white/45">{group.title}</p>
                <div className="space-y-1">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const selected = activeTab === item.id;
                    return (
                      <button key={item.id} onClick={() => { setMobileMenuOpen(false); if (item.id === 'CAMPUSLINK') { window.location.assign('/campuslink'); return; } if (item.id === 'MESSAGES') { window.location.assign('/messagerie'); return; } setActiveTab(item.id); }} className={'flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm transition-colors ' + (selected ? 'bg-[#F2C94C] text-[#10251B] font-semibold shadow-sm' : 'text-white/75 hover:bg-white/10 hover:text-white')}>
                        <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {normalizedMenuSearch && navigationGroups.every((group) => group.items.every((item) => !item.label.toLocaleLowerCase('fr').includes(normalizedMenuSearch))) && <p className="px-3 py-4 text-sm text-white/55">Aucune rubrique trouvée.</p>}
        </nav>
        <div className="border-t border-white/10 p-3">
          <button onClick={async () => { await logout(); }} className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm text-white/75 transition-colors hover:bg-white/10 hover:text-white">
            <LogOut className="h-[18px] w-[18px]" strokeWidth={1.8} /><span>{t('logout') || 'Déconnexion'}</span>
          </button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex min-h-[66px] items-center justify-between border-b border-[#E3EAE5] bg-[#FCFDFC]/95 px-3 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button onClick={() => setMobileMenuOpen(true)} className="rounded-xl border border-[#E3EAE5] p-2 text-[#31564A] hover:bg-[#F1F6F2] md:hidden" aria-label="Ouvrir le menu"><Menu className="h-5 w-5" /></button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#183B30]">{organization?.name || 'SCHOOL HAÏT'} <span className="font-normal text-[#78857E]">/ {role}</span></p>
              <p className="hidden text-xs text-[#87928C] sm:block">Espace de travail sécurisé</p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-[#E3EAE5] bg-[#F1F6F2] p-1 text-xs font-semibold">
            <button onClick={() => setLanguage('fr')} className={'rounded px-2.5 py-1.5 ' + (language === 'fr' ? 'bg-white text-[#087C4B] shadow-sm' : 'text-[#69736D]')}>FR</button>
            <button onClick={() => setLanguage('ht')} className={'rounded px-2.5 py-1.5 ' + (language === 'ht' ? 'bg-white text-[#075448] shadow-sm' : 'text-[#69736D]')}>HT</button>
          </div>
        </header>
        <main className="min-w-0 flex-1 px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-5 sm:px-6 sm:py-7 sm:pb-10 lg:px-9 lg:py-8">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              className="min-h-full"
              initial={{ opacity: 0, y: 14, filter: 'blur(3px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -8, filter: 'blur(2px)' }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
            >
          {activeTab === 'OVERVIEW' && (
            <RoleOverview
              role={role as 'DIRECTION' | 'ADMINISTRATION' | 'COMPTABILITE' | 'RH' | 'SERVICES_SCOLAIRES' | 'PROFESSEUR' | 'ELEVE' | 'PARENT'}
              name={user?.name || ''}
              organizationName={organization?.name}
              stats={stats}
              language={language}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          <React.Suspense fallback={<div className="p-6 text-xs text-[#69736D]">Chargement du module...</div>}>
            {activeTab === 'NOTIFICATIONS' && <NotificationCenter />}
            {activeTab === 'PROFILE' && <ProfileSettings />}
            {activeTab === 'SECURITY' && <AccountSecuritySettings />}
            {activeTab === 'PERSONNEL' && <PersonnelManager />}
            {activeTab === 'STUDENTS' && <StudentsManager />}
            {activeTab === 'EARLY_WARNING' && role === 'DIRECTION' && <EarlyWarningManager />}
            {activeTab === 'COMPETENCIES' && (role === 'DIRECTION' || role === 'PROFESSEUR') && <CompetencyFrameworkManager />}
            {activeTab === 'DOCUMENTS' && <DocumentsManager />}
            {activeTab === 'OPERATIONS' && <SchoolOperations />}
            {activeTab.startsWith('OPERATION_') && <SchoolOperations initialModuleId={activeTab.replace('OPERATION_', '')} />}
            {activeTab.startsWith('FEATURE_') && <SchoolFeaturesHub featureKey={activeTab.replace('FEATURE_', '')} />}
            {activeTab === 'SUPPORT' && <SupportCenter />}
            {activeTab === 'PERMISSIONS' && role === 'DIRECTION' && <DirectionPermissionRequests mode="request" />}
            {activeTab === 'DIRECTION_PERMISSIONS' && role === 'ADMINISTRATION' && <DirectionPermissionRequests mode="review" />}
            {activeTab === 'CLASSES_SUBJECTS' && <ClassesAndSubjects />}
            {activeTab === 'GUARDIANS' && <GuardiansList />}
            {activeTab === 'TIMETABLE' && <TimetableManager />}
            {(role === 'DIRECTION' || role === 'PROFESSEUR') && activeTab === 'ATTENDANCE' && <AttendanceManager />}
            {(role === 'DIRECTION' || role === 'PROFESSEUR') && activeTab === 'GRADES' && <GradesManager />}
            {(role === 'ELEVE' || role === 'PARENT') && activeTab === 'ATTENDANCE' && <StudentAcademicRecords initialView="attendance" />}
            {(role === 'ELEVE' || role === 'PARENT') && activeTab === 'GRADES' && <StudentAcademicRecords initialView="grades" />}
            {activeTab === 'BULLETINS' && <ReportCardsManager />}
            {activeTab === 'COURSES' && <CoursesManager />}
            {activeTab === 'ASSIGNMENTS' && <AssignmentsManager />}
            {activeTab === 'FINANCE' && <CashFinance />}
            
            {activeTab === 'AUDIT' && <AuditLogsView />}
          </React.Suspense>

            </motion.div>
          </AnimatePresence>
                </main>
      </div>
      <nav aria-label="Navigation principale mobile" className="fixed inset-x-0 bottom-0 z-30 border-t border-[#DDE7E0] bg-[#FCFDFC]/[0.98] px-3 pt-2 shadow-[0_-5px_20px_rgba(20,45,30,0.06)] backdrop-blur-lg md:hidden" style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}>
        <div className="mx-auto grid w-full max-w-3xl gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(1, mobileNavItems.length)}, minmax(0, 1fr))` }}>
          {mobileNavItems.map((item) => {
            if (!item) return null;
            const Icon = item.icon;
            const selected = activeTab === item.id;
            const shortLabel = item.id === 'OVERVIEW' ? (language === 'ht' ? 'Akèy' : 'Tableau de bord')
              : item.id === 'COMPETENCIES' ? (language === 'ht' ? 'Referans' : 'Référentiel')
              : item.label;
            return (
              <button key={item.id} type="button" onClick={() => { setMobileMenuOpen(false); if (item.id === 'CAMPUSLINK') { window.location.assign('/campuslink'); return; } if (item.id === 'MESSAGES') { window.location.assign('/messagerie'); return; } setActiveTab(item.id); }}
                aria-current={selected ? 'page' : undefined}
                className={'flex min-w-0 min-h-[64px] w-full flex-col items-center justify-center gap-1.5 rounded-lg px-1.5 py-2 text-center text-[11px] leading-tight font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087C4B] ' + (selected ? 'bg-[#EAF7EF] text-[#087C4B]' : 'text-[#718078] active:bg-[#F1F5F2]')}>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center"><Icon className="h-[21px] w-[21px]" strokeWidth={selected ? 2.2 : 1.8} /></span>
                <span className="block w-full truncate">{shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

export default DashboardLayout;
