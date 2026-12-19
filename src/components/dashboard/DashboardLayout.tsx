import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useSchoolTheme } from '../../context/ThemeContext';
import { AnimatePresence } from 'motion/react';
import AnimatedPage from '../../animations/components/AnimatedPage';
import LoadingSkeleton from '../../animations/components/LoadingSkeleton';
import { apiFetch } from '../../api/client';
import RoleOverview from './RoleOverview';
import {
  LayoutDashboard, Users, GraduationCap, Layers, Calendar, UserCheck, Award, FileText, Activity,
  BookOpen, Banknote, MessageSquare, Bell, Globe, ShieldAlert, LogOut, Building2, Menu, X,
  Search, UserRound, LockKeyhole, Sun, Moon,
} from '../icons/SchoolIcons';

const PersonnelManager = React.lazy(() => import('../direction/PersonnelManager'));
const ClassesAndSubjects = React.lazy(() => import('../direction/ClassesAndSubjects'));
const GuardiansList = React.lazy(() => import('../direction/GuardiansList'));
const StudentsManager = React.lazy(() => import('../direction/StudentsManager'));
const DocumentsManager = React.lazy(() => import('../direction/DocumentsManager'));
const AuditLogsView = React.lazy(() => import('../direction/AuditLogsView'));
const AttendanceManager = React.lazy(() => import('../academic/AttendanceManager'));
const GradesManager = React.lazy(() => import('../academic/GradesManager'));
const AcademicAnalyticsManager = React.lazy(() => import('../academic/AcademicAnalyticsManager'));
const CompetencyFrameworkManager = React.lazy(() => import('../academic/CompetencyFrameworkManager'));
const TimetableManager = React.lazy(() => import('../academic/TimetableManager'));
const ReportCardsManager = React.lazy(() => import('../academic/ReportCardsManager'));
const StudentAcademicRecords = React.lazy(() => import('../academic/StudentAcademicRecords'));
const CoursesManager = React.lazy(() => import('../academic/CoursesManager'));
const AssignmentsManager = React.lazy(() => import('../academic/AssignmentsManager'));
const CashFinance = React.lazy(() => import('../finance/CashFinance'));
const MessagingCenter = React.lazy(() => import('../messaging/MessagingCenter'));
const SchoolOperations = React.lazy(() => import('../direction/SchoolOperations'));
const NotificationCenter = React.lazy(() => import('./NotificationCenter'));
const EarlyWarningManager = React.lazy(() => import('../direction/EarlyWarningManager'));
const AppointmentManager = React.lazy(() => import('../appointments/AppointmentManager'));
const CertificateManager = React.lazy(() => import('../direction/CertificateManager'));
const PurchaseManager = React.lazy(() => import('../direction/PurchaseManager'));
const SchoolFeaturesHub = React.lazy(() => import('../direction/SchoolFeaturesHub'));
const SupportCenter = React.lazy(() => import('../direction/SupportCenter'));
const ProfileSettings = React.lazy(() => import('./ProfileSettings'));
const AccountSecuritySettings = React.lazy(() => import('./AccountSecuritySettings'));

export const DashboardLayout: React.FC = () => {
  const { user, organization, logout } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const { theme, toggleTheme } = useSchoolTheme();

  const role = user?.role || 'ELEVE';
  const [stats, setStats] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<string>('OVERVIEW');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [menuSearch, setMenuSearch] = useState('');

  useEffect(() => {
    if (['DIRECTION', 'ADMINISTRATION', 'COMPTABILITE', 'RH', 'SERVICES_SCOLAIRES'].includes(role)) {
      setStats(null);
      apiFetch('/dashboard/stats')
        .then((data) => setStats(data))
        .catch((err) => console.warn('Failed to load dashboard stats:', err));
    } else {
      setStats(null);
    }
  }, [role, activeTab]);

  const getMenuItems = () => {
    switch (role) {
      case 'DIRECTION':
        return [
          { id: 'OVERVIEW', label: t('dashboard'), icon: LayoutDashboard },
          { id: 'PROFILE', label: 'Mon profil', icon: UserRound },
          { id: 'SECURITY', label: language === 'ht' ? 'Sekirite kont lan' : 'Sécurité du compte', icon: LockKeyhole },
          { id: 'PERSONNEL', label: language === 'ht' ? 'Pèsonèl & Pwofesè' : 'Personnel & Enseignants', icon: Users },
          { id: 'STUDENTS', label: language === 'ht' ? 'Elèv yo' : 'Élèves', icon: GraduationCap },
          { id: 'EARLY_WARNING', label: language === 'ht' ? 'Siyal avètisman bonè' : 'Alerte précoce', icon: ShieldAlert },
          { id: 'ANALYTICS', label: language === 'ht' ? 'Analiz akademik' : 'Analytique scolaire', icon: Activity },
          { id: 'DOCUMENTS', label: language === 'ht' ? 'Dokiman lekòl' : 'Documents scolaires', icon: FileText },
          { id: 'CERTIFICATES', label: language === 'ht' ? 'Sètifika ofisyèl' : 'Certificats officiels', icon: Award },
          { id: 'CERTIFICATES', label: language === 'ht' ? 'Sètifika ofisyèl' : 'Certificats officiels', icon: Award },
                    { id: 'FEATURE_lesson-planning', label: 'Planification pédagogique', icon: Layers },
          { id: 'FEATURE_digital-lab', label: 'Laboratoire numérique', icon: Layers },
          { id: 'FEATURE_competitions', label: 'Concours et olympiades', icon: Layers },
          { id: 'FEATURE_student-portfolio', label: 'Portfolio académique', icon: Layers },
          { id: 'FEATURE_school-events', label: 'Événements scolaires', icon: Layers },
          { id: 'FEATURE_visitor-register', label: 'Registre des visiteurs', icon: Layers },
          { id: 'FEATURE_student-clubs', label: 'Clubs et activités', icon: Layers },
          { id: 'FEATURE_career-guidance', label: 'Orientation professionnelle', icon: Layers },
          { id: 'FEATURE_scholarships', label: 'Bourses scolaires', icon: Layers },
          { id: 'FEATURE_staff-development', label: 'Formation du personnel', icon: Layers },
          { id: 'OPERATION_maintenance', label: 'Maintenance', icon: Layers },
          { id: 'OPERATION_inventory', label: 'Stocks et fournitures', icon: Layers },
          { id: 'OPERATION_transport', label: 'Transport scolaire', icon: Layers },
          { id: 'OPERATION_canteen', label: 'Cantine scolaire', icon: Layers },
          { id: 'OPERATION_admissions', label: 'Admissions', icon: Layers },
          { id: 'OPERATION_library', label: 'Bibliothèque', icon: Layers },
          { id: 'OPERATION_boardingRooms', label: 'Internat — chambres', icon: Layers },
          { id: 'OPERATION_boardingAssignments', label: 'Internat — affectations', icon: Layers },
          { id: 'OPERATION_notifications', label: 'Annonces et notifications', icon: Layers },
          { id: 'SUPPORT', label: language === 'ht' ? 'Sipò teknik' : 'Assistance', icon: MessageSquare },
          { id: 'GUARDIANS', label: language === 'ht' ? 'Paran & Titè' : 'Parents & Tuteurs', icon: GraduationCap },
          { id: 'CLASSES_SUBJECTS', label: t('classes_subjects'), icon: Layers },
          { id: 'TIMETABLE', label: t('timetable'), icon: Calendar },
          { id: 'ATTENDANCE', label: t('attendance'), icon: UserCheck },
          { id: 'GRADES', label: t('grades_exams'), icon: Award },
          { id: 'COMPETENCIES', label: language === 'ht' ? 'Konpetans' : 'Référentiel de compétences', icon: Award },
          { id: 'BULLETINS', label: t('report_cards'), icon: FileText },
          { id: 'COURSES', label: t('courses_homework'), icon: BookOpen },
          { id: 'ASSIGNMENTS', label: 'Devoirs & travaux', icon: FileText },
          { id: 'FINANCE', label: t('cash_finance'), icon: Banknote },
          { id: 'MESSAGES', label: t('e2ee_messages'), icon: MessageSquare },
          { id: 'AUDIT', label: t('audit_log'), icon: ShieldAlert },
        ];
      case 'ADMINISTRATION':
        return [
          { id: 'OVERVIEW', label: language === 'ht' ? 'Espas Administrasyon' : 'Espace Administration', icon: LayoutDashboard },
          { id: 'ANALYTICS', label: language === 'ht' ? 'Analiz akademik' : 'Analytique scolaire', icon: Activity },
          { id: 'PROFILE', label: 'Mon profil', icon: UserRound },
          { id: 'SECURITY', label: language === 'ht' ? 'Sekirite kont lan' : 'Sécurité du compte', icon: LockKeyhole },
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
          { id: 'ANALYTICS', label: language === 'ht' ? 'Analiz akademik' : 'Analytique scolaire', icon: Activity },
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
          { id: 'ANALYTICS', label: language === 'ht' ? 'Analiz akademik' : 'Analytique scolaire', icon: Activity },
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
          { id: 'ANALYTICS', label: language === 'ht' ? 'Analiz akademik' : 'Analytique scolaire', icon: Activity },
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
  const menuItems = [...getMenuItems(), ...(['DIRECTION', 'ADMINISTRATION', 'SERVICES_SCOLAIRES', 'COMPTABILITE'].includes(role) ? [{ id: 'PURCHASES', label: language === 'ht' ? 'Acha ak founisè' : 'Achats et fournisseurs', icon: Building2 }] : []), ...(['DIRECTION', 'ADMINISTRATION', 'RH', 'SERVICES_SCOLAIRES', 'PROFESSEUR', 'ELEVE', 'PARENT'].includes(role) ? [{ id: 'APPOINTMENTS', label: language === 'ht' ? 'Randevou' : 'Rendez-vous', icon: Calendar }] : []), { id: 'NOTIFICATIONS', label: language === 'ht' ? 'Notifikasyon' : 'Notifications', icon: Bell }, { id: 'CAMPUSLINK', label: 'CampusLink', icon: Globe }];

  const mobilePrimaryIds: Record<string, string[]> = {
    DIRECTION: ['OVERVIEW', 'STUDENTS', 'CERTIFICATES', 'CAMPUSLINK'],
    ADMINISTRATION: ['OVERVIEW', 'ANALYTICS', 'STUDENTS', 'CERTIFICATES', 'CAMPUSLINK'],
    COMPTABILITE: ['OVERVIEW', 'FINANCE', 'PURCHASES', 'CAMPUSLINK'],
    RH: ['OVERVIEW', 'OPERATIONS', 'APPOINTMENTS', 'CAMPUSLINK'],
    SERVICES_SCOLAIRES: ['OVERVIEW', 'OPERATIONS', 'PURCHASES', 'CAMPUSLINK'],
    PROFESSEUR: ['OVERVIEW', 'ANALYTICS', 'ATTENDANCE', 'APPOINTMENTS', 'GRADES', 'CAMPUSLINK'],
    ELEVE: ['OVERVIEW', 'ANALYTICS', 'COURSES', 'APPOINTMENTS', 'GRADES', 'CAMPUSLINK'],
    PARENT: ['OVERVIEW', 'ANALYTICS', 'GRADES', 'APPOINTMENTS', 'FINANCE', 'CAMPUSLINK'],
  };
  const mobileNavItems = (mobilePrimaryIds[role] || ['OVERVIEW']).map((id) => menuItems.find((item) => item.id === id)).filter(Boolean);

  const groupDefinitions: Record<string, { title: string; ids: string[] }[]> = {
    DIRECTION: [
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY'] },
      { title: 'PILOTAGE', ids: ['OVERVIEW', 'AUDIT', 'EARLY_WARNING', 'COMPETENCIES', 'APPOINTMENTS'] },
      { title: 'COMMUNAUTÉ SCOLAIRE', ids: ['STUDENTS', 'GUARDIANS', 'PERSONNEL'] },
      { title: 'ORGANISATION', ids: ['CLASSES_SUBJECTS', 'TIMETABLE', 'ATTENDANCE', 'DOCUMENTS', 'CERTIFICATES'] },
      { title: 'MODULES INDÉPENDANTS', ids: ["FEATURE_lesson-planning","FEATURE_digital-lab","FEATURE_competitions","FEATURE_student-portfolio","FEATURE_school-events","FEATURE_visitor-register","FEATURE_student-clubs","FEATURE_career-guidance","FEATURE_scholarships","FEATURE_staff-development","OPERATION_maintenance","OPERATION_inventory","OPERATION_transport","OPERATION_canteen","OPERATION_admissions","OPERATION_library","OPERATION_boardingRooms","OPERATION_boardingAssignments","OPERATION_notifications"] },
      { title: 'PÉDAGOGIE', ids: ['GRADES', 'BULLETINS', 'COURSES', 'ASSIGNMENTS'] },
      { title: 'FINANCES ET COMMUNICATION', ids: ['FINANCE', 'PURCHASES', 'MESSAGES', 'SUPPORT'] },
    ],
    PROFESSEUR: [
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY'] },
      { title: 'ESPACE PERSONNEL', ids: ['OVERVIEW', 'ANALYTICS', 'TIMETABLE', 'APPOINTMENTS'] },
      { title: 'SUIVI PÉDAGOGIQUE', ids: ['ATTENDANCE', 'GRADES', 'COURSES', 'ASSIGNMENTS', 'BULLETINS'] },
      { title: 'COMMUNICATION', ids: ['MESSAGES', 'APPOINTMENTS'] },
    ],
    ELEVE: [
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY'] },
      { title: 'MON ESPACE', ids: ['OVERVIEW', 'ANALYTICS', 'TIMETABLE', 'APPOINTMENTS'] },
      { title: 'APPRENTISSAGE', ids: ['COURSES', 'ASSIGNMENTS', 'GRADES', 'BULLETINS'] },
      { title: 'VIE SCOLAIRE', ids: ['ATTENDANCE', 'APPOINTMENTS', 'MESSAGES'] },
    ],
    PARENT: [
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY'] },
      { title: 'SUIVI DE MON ENFANT', ids: ['OVERVIEW', 'ANALYTICS', 'ATTENDANCE', 'TIMETABLE', 'APPOINTMENTS'] },
      { title: 'SCOLARITÉ', ids: ['GRADES', 'ASSIGNMENTS', 'BULLETINS', 'FINANCE'] },
      { title: 'COMMUNICATION', ids: ['MESSAGES'] },
    ],
    ADMINISTRATION: [
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY'] },
      { title: 'ACCUEIL', ids: ['OVERVIEW', 'ANALYTICS', 'APPOINTMENTS'] },
      { title: 'DOSSIERS SCOLAIRES', ids: ['STUDENTS', 'GUARDIANS', 'DOCUMENTS', 'CERTIFICATES'] },
      { title: 'GESTION ADMINISTRATIVE', ids: ['OPERATIONS', 'PURCHASES', 'APPOINTMENTS', 'MESSAGES'] },
    ],
    COMPTABILITE: [
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY'] },
      { title: 'ESPACE FINANCIER', ids: ['OVERVIEW', 'FINANCE', 'PURCHASES'] },
      { title: 'RELATIONS INTERNES', ids: ['MESSAGES'] },
    ],
    RH: [
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY'] },
      { title: 'RESSOURCES HUMAINES', ids: ['OVERVIEW', 'OPERATIONS', 'APPOINTMENTS'] },
      { title: 'COMMUNICATION', ids: ['MESSAGES'] },
    ],
    SERVICES_SCOLAIRES: [
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY'] },
      { title: 'SERVICES', ids: ['OVERVIEW', 'OPERATIONS', 'PURCHASES', 'APPOINTMENTS'] },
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
    <div data-school-shell="dashboard" className="min-h-screen flex bg-[var(--sh-bg)] text-[var(--sh-text)]">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-white focus:px-4 focus:py-3 focus:font-semibold focus:text-[#153D32] focus:shadow-lg">{language === 'ht' ? 'Ale nan kontni prensipal la' : 'Aller au contenu principal'}</a>
      {mobileMenuOpen && <button aria-label="Fermer le menu" onClick={() => setMobileMenuOpen(false)} className="fixed inset-0 z-30 bg-black/40 md:hidden" />}
      <aside className={'n10-dashboard-sidebar fixed inset-y-0 left-0 z-40 flex w-[280px] max-w-[86vw] flex-col bg-[#071C15] text-white transition-transform duration-200 md:sticky md:top-0 md:h-screen md:w-[280px] md:max-w-none md:translate-x-0 ' + (mobileMenuOpen ? 'translate-x-0' : '-translate-x-full')}>
        <div className="n10-dashboard-brand flex min-h-[82px] items-center gap-3 border-b border-white/10 px-5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-white p-1"><img src="/school-haiti.svg" alt="School Haïti" className="h-full w-full object-contain" /></div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-bold tracking-wide">{organization?.name || 'SCHOOL HAÏT'}</p>
            <p className="mt-0.5 text-xs text-white/60">{organization?.code || 'Établissement scolaire'}</p>
          </div>
          <button onClick={() => setMobileMenuOpen(false)} className="rounded-md p-2 text-white/70 hover:bg-white/10 md:hidden" aria-label="Fermer"><X className="h-5 w-5" /></button>
        </div>
        <div className="n10-dashboard-user border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-sm font-semibold">{(user?.name || user?.email || 'SH').slice(0, 2).toUpperCase()}</div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{user?.name || user?.email || 'Utilisateur'}</p>
              <p className="mt-0.5 text-xs text-white/60">{role}</p>
            </div>
          </div>
        </div>
        <div className="n10-dashboard-search px-4 pt-4">
          <label className="flex h-11 items-center gap-2 rounded-md border border-white/15 bg-white/10 px-3 text-white/70 focus-within:border-white/40">
            <Search className="h-4 w-4 shrink-0" />
            <input aria-label={language === 'ht' ? 'Chèche nan meni an' : 'Rechercher dans le menu'} value={menuSearch} onChange={(e) => setMenuSearch(e.target.value)} placeholder={language === 'ht' ? 'Chèche nan meni an...' : 'Rechercher dans le menu...'} className="w-full min-w-0 bg-transparent text-base sm:text-sm text-white placeholder:text-white/55 outline-none" />
          </label>
        </div>
        <nav className="n10-dashboard-navigation min-h-0 flex-1 overflow-y-auto px-3 py-4">
          {navigationGroups.map((group) => {
            const visibleItems = group.items.filter((item) => !normalizedMenuSearch || item.label.toLocaleLowerCase('fr').includes(normalizedMenuSearch));
            if (!visibleItems.length) return null;
            return (
              <div key={group.title} className="n10-dashboard-nav-group mb-5">
                <p className="px-3 pb-2 text-[10px] font-bold tracking-[0.13em] text-white/45">{group.title}</p>
                <div className="space-y-1">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const selected = activeTab === item.id;
                    return (
                      <button key={item.id} onClick={() => { setMobileMenuOpen(false); if (item.id === 'CAMPUSLINK') { window.location.assign('/campuslink'); return; } setActiveTab(item.id); }} className={'n10-dashboard-nav-item flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm transition-colors ' + (selected ? 'bg-[#E5B94F] text-[#202B27] font-semibold shadow-sm' : 'text-white/75 hover:bg-white/10 hover:text-white')}>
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
        <div className="n10-dashboard-logout border-t border-white/10 p-3">
          <button onClick={async () => { await logout(); }} className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm text-white/75 transition-colors hover:bg-white/10 hover:text-white">
            <LogOut className="h-[18px] w-[18px]" strokeWidth={1.8} /><span>{t('logout') || 'Déconnexion'}</span>
          </button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="n10-dashboard-topbar sticky top-0 z-20 flex min-h-[66px] items-center justify-between border-b border-[var(--sh-border)] bg-[var(--sh-surface)]/95 px-3 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button onClick={() => setMobileMenuOpen(true)} className="rounded-xl border border-[#E2E8E3] p-2 text-[#153D32] hover:bg-[#EDF4EF] md:hidden" aria-label="Ouvrir le menu"><Menu className="h-5 w-5" /></button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#153D32]">{organization?.name || 'SCHOOL HAÏT'} <span className="font-normal text-[#65736A]">/ {role}</span></p>
              <p className="hidden text-xs text-[#65736A] sm:block">Espace de travail sécurisé</p>
            </div>
          </div>
          <div className="flex items-center gap-2"><button type="button" onClick={toggleTheme} aria-label={theme === "dark" ? "Activer le thème clair" : "Activer le thème sombre"} title={theme === "dark" ? "Thème clair" : "Thème sombre"} className="flex h-10 w-10 items-center justify-center rounded-md border border-[var(--sh-border)] text-[var(--sh-text)] hover:bg-[var(--sh-surface-raised)]">{theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</button><div className="flex items-center gap-2 rounded-md border border-[var(--sh-border)] bg-[var(--sh-surface-raised)] p-1 text-xs font-semibold">
            <button onClick={() => setLanguage('fr')} className={'rounded px-2.5 py-1.5 ' + (language === 'fr' ? 'bg-white text-[#287A59] shadow-sm' : 'text-[#65736A]')}>FR</button>
            <button onClick={() => setLanguage('ht')} className={'rounded px-2.5 py-1.5 ' + (language === 'ht' ? 'bg-white text-[#075448] shadow-sm' : 'text-[#65736A]')}>HT</button>
            </div>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-5 sm:px-6 sm:py-7 sm:pb-10 lg:px-9 lg:py-8">
          <AnimatePresence mode="wait" initial={false}>
            <AnimatedPage key={activeTab} pageKey={activeTab} className="min-w-0">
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

          <React.Suspense fallback={<div className="max-w-3xl py-5"><LoadingSkeleton lines={5} height={16} gap={14} /></div>}>
            {activeTab === 'NOTIFICATIONS' && <NotificationCenter />}
            {activeTab === 'APPOINTMENTS' && <AppointmentManager />}
            {activeTab === 'PROFILE' && <ProfileSettings />}
            {activeTab === 'SECURITY' && <AccountSecuritySettings />}
            {activeTab === 'PERSONNEL' && <PersonnelManager />}
            {activeTab === 'STUDENTS' && <StudentsManager />}
            {activeTab === 'EARLY_WARNING' && role === 'DIRECTION' && <EarlyWarningManager />}
            {activeTab === 'ANALYTICS' && ['DIRECTION', 'ADMINISTRATION', 'PROFESSEUR', 'ELEVE', 'PARENT'].includes(role) && <AcademicAnalyticsManager />}
            {activeTab === 'COMPETENCIES' && (role === 'DIRECTION' || role === 'PROFESSEUR') && <CompetencyFrameworkManager />}
            {activeTab === 'DOCUMENTS' && <DocumentsManager />}
            {activeTab === 'CERTIFICATES' && (role === 'DIRECTION' || role === 'ADMINISTRATION') && <CertificateManager />}
            {activeTab === 'PURCHASES' && ['DIRECTION', 'ADMINISTRATION', 'SERVICES_SCOLAIRES', 'COMPTABILITE'].includes(role) && <PurchaseManager />}
            {activeTab === 'OPERATIONS' && <SchoolOperations />}
            {activeTab.startsWith('OPERATION_') && <SchoolOperations initialModuleId={activeTab.replace('OPERATION_', '')} />}
            {activeTab.startsWith('FEATURE_') && <SchoolFeaturesHub featureKey={activeTab.replace('FEATURE_', '')} />}
            {activeTab === 'SUPPORT' && <SupportCenter />}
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
            {activeTab === 'MESSAGES' && <MessagingCenter />}
            {activeTab === 'AUDIT' && <AuditLogsView />}
          </React.Suspense>
            </AnimatedPage>
          </AnimatePresence>
        </main>
      </div>
      <nav aria-label="Navigation principale mobile" className="n10-mobile-dock fixed inset-x-0 bottom-0 z-30 border-t border-[#E2E8E3] bg-[#FFFFFF]/95 px-2 pt-2 backdrop-blur-lg md:hidden" style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}>
        <div className="mx-auto grid max-w-xl grid-cols-5 gap-1">
          {mobileNavItems.map((item) => {
            if (!item) return null;
            const Icon = item.icon;
            const selected = activeTab === item.id;
            return (
              <button key={item.id} type="button" onClick={() => { setMobileMenuOpen(false); if (item.id === 'CAMPUSLINK') { window.location.assign('/campuslink'); return; } setActiveTab(item.id); }}
                aria-current={selected ? 'page' : undefined}
                className={'flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-semibold transition-colors ' + (selected ? 'bg-[#EDF4EF] text-[#287A59]' : 'text-[#65736A] active:bg-[#EDF4EF]')}>
                <Icon className="h-[19px] w-[19px]" strokeWidth={selected ? 2.2 : 1.8} />
                <span className="max-w-full truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

export default DashboardLayout;
