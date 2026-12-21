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
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  LayoutGrid,
  CornerDownLeft,
  ArrowUpRight,
  Wrench,
  Package,
  Bus,
  UtensilsCrossed,
  ClipboardList,
  Library,
  BedDouble,
  BedSingle,
  Megaphone,
  NotebookPen,
  FlaskConical,
  Trophy,
  FolderKanban,
  PartyPopper,
  IdCard,
  Puzzle,
  Compass,
  HandCoins,
  Presentation,
  LifeBuoy,
  ScrollText,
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
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => { try { return localStorage.getItem('sh-sidebar-collapsed') === '1'; } catch { return false; } });
  const [closedGroups, setClosedGroups] = useState<string[]>(['MODULES INDÉPENDANTS']);

  useEffect(() => { try { localStorage.setItem('sh-sidebar-collapsed', collapsed ? '1' : '0'); } catch { /* noop */ } }, [collapsed]);
  useEffect(() => { if (!paletteOpen) { setPaletteQuery(''); setPaletteIndex(0); } }, [paletteOpen]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setPaletteOpen((v) => !v); }
      if (event.key === 'Escape') { setPaletteOpen(false); setUserMenuOpen(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
      case 'DIRECTION':
        return [
          { id: 'OVERVIEW', label: t('dashboard'), icon: LayoutDashboard },
          { id: 'PROFILE', label: 'Mon profil', icon: UserRound },
          { id: 'SECURITY', label: language === 'ht' ? 'Sekirite kont lan' : 'Sécurité du compte', icon: LockKeyhole },
          { id: 'PERSONNEL', label: language === 'ht' ? 'Pèsonèl & Pwofesè' : 'Personnel & Enseignants', icon: Users },
          { id: 'STUDENTS', label: language === 'ht' ? 'Elèv yo' : 'Élèves', icon: GraduationCap },
          { id: 'EARLY_WARNING', label: language === 'ht' ? 'Siyal avètisman bonè' : 'Alerte précoce', icon: ShieldAlert },
          { id: 'DOCUMENTS', label: language === 'ht' ? 'Dokiman lekòl' : 'Documents scolaires', icon: FileText },
                    { id: 'FEATURE_lesson-planning', label: 'Planification pédagogique', icon: NotebookPen },
          { id: 'FEATURE_digital-lab', label: 'Laboratoire numérique', icon: FlaskConical },
          { id: 'FEATURE_competitions', label: 'Concours et olympiades', icon: Trophy },
          { id: 'FEATURE_student-portfolio', label: 'Portfolio académique', icon: FolderKanban },
          { id: 'FEATURE_school-events', label: 'Événements scolaires', icon: PartyPopper },
          { id: 'FEATURE_visitor-register', label: 'Registre des visiteurs', icon: IdCard },
          { id: 'FEATURE_student-clubs', label: 'Clubs et activités', icon: Puzzle },
          { id: 'FEATURE_career-guidance', label: 'Orientation professionnelle', icon: Compass },
          { id: 'FEATURE_scholarships', label: 'Bourses scolaires', icon: HandCoins },
          { id: 'FEATURE_staff-development', label: 'Formation du personnel', icon: Presentation },
          { id: 'OPERATION_maintenance', label: 'Maintenance', icon: Wrench },
          { id: 'OPERATION_inventory', label: 'Stocks et fournitures', icon: Package },
          { id: 'OPERATION_transport', label: 'Transport scolaire', icon: Bus },
          { id: 'OPERATION_canteen', label: 'Cantine scolaire', icon: UtensilsCrossed },
          { id: 'OPERATION_admissions', label: 'Admissions', icon: ClipboardList },
          { id: 'OPERATION_library', label: 'Bibliothèque', icon: Library },
          { id: 'OPERATION_boardingRooms', label: 'Internat — chambres', icon: BedDouble },
          { id: 'OPERATION_boardingAssignments', label: 'Internat — affectations', icon: BedSingle },
          { id: 'OPERATION_notifications', label: 'Annonces et notifications', icon: Megaphone },
          { id: 'SUPPORT', label: language === 'ht' ? 'Sipò teknik' : 'Assistance', icon: LifeBuoy },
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
          { id: 'AUDIT', label: t('audit_log'), icon: ScrollText },
        ];
      case 'ADMINISTRATION':
        return [
          { id: 'OVERVIEW', label: language === 'ht' ? 'Espas Administrasyon' : 'Espace Administration', icon: LayoutDashboard },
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
    DIRECTION: ['OVERVIEW', 'STUDENTS', 'MESSAGES', 'CAMPUSLINK'],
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
      { title: 'MON COMPTE', ids: ['PROFILE', 'SECURITY'] },
      { title: 'PILOTAGE', ids: ['OVERVIEW', 'AUDIT', 'EARLY_WARNING', 'COMPETENCIES'] },
      { title: 'COMMUNAUTÉ SCOLAIRE', ids: ['STUDENTS', 'GUARDIANS', 'PERSONNEL'] },
      { title: 'ORGANISATION', ids: ['CLASSES_SUBJECTS', 'TIMETABLE', 'ATTENDANCE', 'DOCUMENTS'] },
      { title: 'MODULES INDÉPENDANTS', ids: ["FEATURE_lesson-planning","FEATURE_digital-lab","FEATURE_competitions","FEATURE_student-portfolio","FEATURE_school-events","FEATURE_visitor-register","FEATURE_student-clubs","FEATURE_career-guidance","FEATURE_scholarships","FEATURE_staff-development","OPERATION_maintenance","OPERATION_inventory","OPERATION_transport","OPERATION_canteen","OPERATION_admissions","OPERATION_library","OPERATION_boardingRooms","OPERATION_boardingAssignments","OPERATION_notifications"] },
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
      { title: 'GESTION ADMINISTRATIVE', ids: ['OPERATIONS', 'MESSAGES'] },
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

  const ROLE_LABELS: Record<string, string> = {
    DIRECTION: 'Direction', ADMINISTRATION: 'Administration', COMPTABILITE: 'Comptabilité', RH: 'Ressources humaines',
    SERVICES_SCOLAIRES: 'Services scolaires', PROFESSEUR: 'Enseignant', ELEVE: 'Élève', PARENT: 'Parent',
  };
  const roleLabel = ROLE_LABELS[role] || role;
  const initials = (user?.name || user?.email || 'SH').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p: string) => p[0]).join('').toUpperCase();
  const activeItem = menuItems.find((item) => item.id === activeTab);
  const activeGroup = navigationGroups.find((group) => group.items.some((item) => item.id === activeTab));
  const openItem = (id: string) => {
    setMobileMenuOpen(false); setPaletteOpen(false); setUserMenuOpen(false);
    if (id === 'CAMPUSLINK') { window.location.assign('/campuslink'); return; }
    if (id === 'MESSAGES') { window.location.assign('/messagerie'); return; }
    setActiveTab(id);
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { /* noop */ }
  };
  const paletteTerm = paletteQuery.trim().toLocaleLowerCase('fr');
  const paletteItems = menuItems.filter((item) => !paletteTerm || item.label.toLocaleLowerCase('fr').includes(paletteTerm)).slice(0, 12);

  const renderNavButton = (item: typeof menuItems[number], compact: boolean) => {
    const Icon = item.icon;
    const selected = activeTab === item.id;
    return (
      <button key={item.id} type="button" title={compact ? item.label : undefined} onClick={() => openItem(item.id)} aria-current={selected ? 'page' : undefined}
        className={'group relative flex min-h-10 w-full items-center gap-3 rounded-xl text-left text-[13px] transition-colors ' + (compact ? 'justify-center px-0' : 'px-3') + ' ' + (selected ? 'bg-white/[0.08] font-semibold text-white' : 'text-[#94A3B8] hover:bg-white/[0.05] hover:text-white')}>
        {selected && <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-[#10B981]" />}
        <Icon className={'h-[18px] w-[18px] shrink-0 ' + (selected ? 'text-[#34D399]' : '')} strokeWidth={1.8} />
        {!compact && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
        {!compact && (item.id === 'CAMPUSLINK' || item.id === 'MESSAGES') && <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-40" />}
      </button>
    );
  };

  return (
    <div className="sh-ws flex min-h-screen text-[#0F172A]">
      {mobileMenuOpen && <button aria-label="Fermer le menu" onClick={() => setMobileMenuOpen(false)} className="fixed inset-0 z-30 bg-[#0B1220]/60 backdrop-blur-[2px] md:hidden" />}

      {/* Sidebar */}
      <aside className={'sh-nav fixed inset-y-0 left-0 z-40 flex max-w-[86vw] flex-col bg-[#0B1220] text-white transition-[transform,width] duration-200 md:sticky md:top-0 md:h-screen md:max-w-none md:translate-x-0 ' + (collapsed ? 'w-[280px] md:w-[76px] ' : 'w-[280px] ') + (mobileMenuOpen ? 'translate-x-0' : '-translate-x-full')}>
        <div className={'flex h-[68px] items-center gap-3 border-b border-white/[0.06] ' + (collapsed ? 'px-5 md:justify-center md:px-0' : 'px-5')}>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-[0_0_0_4px_rgba(255,255,255,.06)]"><img src="/school-haiti.svg" alt="School Haïti" className="h-full w-full object-contain" /></div>
          <div className={'min-w-0 flex-1 ' + (collapsed ? 'md:hidden' : '')}>
            <p className="sh-display truncate text-[14px] font-bold">{organization?.name || 'School Haïti'}</p>
            <p className="mt-0.5 truncate text-[11px] text-[#64748B]">{organization?.code || 'Établissement scolaire'}</p>
          </div>
          <button onClick={() => setMobileMenuOpen(false)} className="rounded-lg p-2 text-[#94A3B8] hover:bg-white/10 md:hidden" aria-label="Fermer"><X className="h-5 w-5" /></button>
        </div>

        <div className={'px-3 pt-4 ' + (collapsed ? 'md:px-2' : '')}>
          <button type="button" onClick={() => { setPaletteOpen(true); setMobileMenuOpen(false); }}
            className={'flex h-10 w-full items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 text-[13px] text-[#64748B] transition hover:border-white/20 hover:text-[#CBD5E1] ' + (collapsed ? 'md:justify-center md:px-0' : '')}>
            <Search className="h-4 w-4 shrink-0" />
            <span className={'flex-1 text-left ' + (collapsed ? 'md:hidden' : '')}>Rechercher…</span>
            <span className={'rounded-md border border-white/10 px-1.5 py-0.5 text-[10px] font-semibold ' + (collapsed ? 'md:hidden' : '')}>Ctrl K</span>
          </button>
        </div>

        <nav className={'min-h-0 flex-1 overflow-y-auto py-4 ' + (collapsed ? 'px-3 md:px-2' : 'px-3')} aria-label="Navigation principale">
          {navigationGroups.map((group) => {
            const visibleItems = group.items.filter((item) => !normalizedMenuSearch || item.label.toLocaleLowerCase('fr').includes(normalizedMenuSearch));
            if (!visibleItems.length) return null;
            const isClosed = closedGroups.includes(group.title) && !group.items.some((item) => item.id === activeTab);
            return (
              <div key={group.title} className="mb-4">
                <button type="button" onClick={() => setClosedGroups((list) => list.includes(group.title) ? list.filter((t) => t !== group.title) : [...list, group.title])}
                  className={'mb-1 flex w-full items-center justify-between px-3 py-1 text-[10px] font-bold tracking-[0.14em] text-[#475569] hover:text-[#94A3B8] ' + (collapsed ? 'md:hidden' : '')}>
                  <span>{group.title}</span>
                  <ChevronDown className={'h-3.5 w-3.5 transition ' + (isClosed ? '-rotate-90' : '')} />
                </button>
                {collapsed && <div className="mx-auto mb-2 hidden h-px w-6 bg-white/10 md:block" />}
                {(!isClosed || collapsed) && <div className="space-y-0.5">{visibleItems.map((item) => renderNavButton(item, false)).map((node, i) => (
                  <React.Fragment key={visibleItems[i].id}>
                    <div className={collapsed ? 'md:hidden' : ''}>{node}</div>
                    {collapsed && <div className="hidden md:block">{renderNavButton(visibleItems[i], true)}</div>}
                  </React.Fragment>
                ))}</div>}
              </div>
            );
          })}
        </nav>

        <div className="border-t border-white/[0.06] p-3">
          <div className={'flex items-center gap-3 rounded-xl bg-white/[0.04] p-2.5 ' + (collapsed ? 'md:justify-center md:bg-transparent md:p-0' : '')}>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#10B981] to-[#0E7490] text-[12px] font-bold">{initials}</div>
            <div className={'min-w-0 flex-1 ' + (collapsed ? 'md:hidden' : '')}>
              <p className="truncate text-[13px] font-semibold">{user?.name || user?.email || 'Utilisateur'}</p>
              <p className="truncate text-[11px] text-[#64748B]">{roleLabel}</p>
            </div>
            <button onClick={async () => { await logout(); }} title={t('logout') || 'Déconnexion'} aria-label={t('logout') || 'Déconnexion'} className={'rounded-lg p-2 text-[#94A3B8] transition hover:bg-white/10 hover:text-white ' + (collapsed ? 'md:hidden' : '')}>
              <LogOut className="h-4 w-4" strokeWidth={1.8} />
            </button>
          </div>
          <button type="button" onClick={() => setCollapsed((v) => !v)} className="mt-2 hidden w-full items-center justify-center gap-2 rounded-lg py-1.5 text-[11px] font-semibold text-[#475569] hover:bg-white/[0.05] hover:text-[#94A3B8] md:flex">
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4" />Réduire le menu</>}
          </button>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-[68px] items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white/85 px-3 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button onClick={() => setMobileMenuOpen(true)} className="rounded-xl border border-[#E2E8F0] p-2 text-[#334155] hover:bg-[#F1F5F9] md:hidden" aria-label="Ouvrir le menu"><Menu className="h-5 w-5" /></button>
            <div className="min-w-0">
              <nav aria-label="Fil d’Ariane" className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-[#94A3B8]">
                <span className="hidden truncate sm:inline">{roleLabel}</span>
                {activeGroup && <><ChevronRight className="hidden h-3 w-3 shrink-0 sm:block" /><span className="hidden truncate capitalize sm:inline">{activeGroup.title.toLocaleLowerCase('fr')}</span></>}
              </nav>
              <p className="sh-display truncate text-[15px] font-bold text-[#0F172A] sm:text-base">{activeItem?.label || 'Tableau de bord'}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button type="button" onClick={() => setPaletteOpen(true)} className="hidden h-10 w-56 items-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[13px] text-[#94A3B8] transition hover:border-[#CBD5E1] lg:flex">
              <Search className="h-4 w-4" /><span className="flex-1 text-left">Aller à un module…</span><span className="sh-kbd">Ctrl K</span>
            </button>
            <button type="button" onClick={() => setPaletteOpen(true)} className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8F0] text-[#334155] hover:bg-[#F1F5F9] lg:hidden" aria-label="Rechercher"><Search className="h-[18px] w-[18px]" /></button>
            <button type="button" onClick={() => openItem('NOTIFICATIONS')} className={'relative flex h-10 w-10 items-center justify-center rounded-xl border transition ' + (activeTab === 'NOTIFICATIONS' ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]' : 'border-[#E2E8F0] text-[#334155] hover:bg-[#F1F5F9]')} aria-label="Notifications">
              <Bell className="h-[18px] w-[18px]" />
            </button>
            <div className="hidden items-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-1 text-[11px] font-bold sm:flex">
              <button onClick={() => setLanguage('fr')} className={'rounded-lg px-2.5 py-1.5 ' + (language === 'fr' ? 'bg-white text-[#047857] shadow-sm' : 'text-[#64748B]')}>FR</button>
              <button onClick={() => setLanguage('ht')} className={'rounded-lg px-2.5 py-1.5 ' + (language === 'ht' ? 'bg-white text-[#047857] shadow-sm' : 'text-[#64748B]')}>HT</button>
            </div>
            <div className="relative">
              <button type="button" onClick={() => setUserMenuOpen((v) => !v)} aria-haspopup="menu" aria-expanded={userMenuOpen} className="flex h-10 items-center gap-2 rounded-xl border border-[#E2E8F0] pl-1 pr-2 hover:bg-[#F1F5F9]">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#10B981] to-[#0E7490] text-[11px] font-bold text-white">{initials}</span>
                <ChevronDown className="hidden h-3.5 w-3.5 text-[#64748B] sm:block" />
              </button>
              {userMenuOpen && (
                <>
                  <button aria-label="Fermer" className="fixed inset-0 z-40 cursor-default" onClick={() => setUserMenuOpen(false)} />
                  <div role="menu" className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white p-1.5 shadow-[0_20px_50px_-12px_rgba(15,23,42,.25)]">
                    <div className="px-3 py-2.5">
                      <p className="truncate text-sm font-semibold text-[#0F172A]">{user?.name || 'Utilisateur'}</p>
                      <p className="truncate text-xs text-[#64748B]">{user?.email}</p>
                      <span className="mt-2 inline-flex rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[10.5px] font-bold text-[#047857]">{roleLabel}</span>
                    </div>
                    <div className="my-1 h-px bg-[#F1F5F9]" />
                    <button role="menuitem" onClick={() => openItem('PROFILE')} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-[#334155] hover:bg-[#F1F5F9]"><UserRound className="h-4 w-4" />Mon profil</button>
                    <button role="menuitem" onClick={() => openItem('SECURITY')} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-[#334155] hover:bg-[#F1F5F9]"><LockKeyhole className="h-4 w-4" />Sécurité du compte</button>
                    <div className="flex items-center gap-2 px-3 py-2 sm:hidden">
                      <Globe className="h-4 w-4 text-[#64748B]" />
                      <button onClick={() => setLanguage('fr')} className={'rounded-md px-2 py-1 text-xs font-bold ' + (language === 'fr' ? 'bg-[#ECFDF5] text-[#047857]' : 'text-[#64748B]')}>FR</button>
                      <button onClick={() => setLanguage('ht')} className={'rounded-md px-2 py-1 text-xs font-bold ' + (language === 'ht' ? 'bg-[#ECFDF5] text-[#047857]' : 'text-[#64748B]')}>HT</button>
                    </div>
                    <div className="my-1 h-px bg-[#F1F5F9]" />
                    <button role="menuitem" onClick={async () => { setUserMenuOpen(false); await logout(); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-[#B91C1C] hover:bg-[#FEF2F2]"><LogOut className="h-4 w-4" />{t('logout') || 'Déconnexion'}</button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-5 sm:px-6 sm:py-7 sm:pb-10 lg:px-8 lg:py-8">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              className={'min-h-full ' + (activeTab === 'OVERVIEW' ? '' : 'sh-module')}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
            >
          {activeTab === 'OVERVIEW' && (
            <RoleOverview
              role={role as 'DIRECTION' | 'ADMINISTRATION' | 'COMPTABILITE' | 'RH' | 'SERVICES_SCOLAIRES' | 'PROFESSEUR' | 'ELEVE' | 'PARENT'}
              name={user?.name || ''}
              organizationName={organization?.name}
              stats={stats}
              language={language}
              availableTabs={menuItems.map((item) => item.id)}
              onNavigate={(tab) => openItem(tab)}
            />
          )}

          <React.Suspense fallback={<ModuleSkeleton />}>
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

      {/* Command palette */}
      {paletteOpen && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center bg-[#0B1220]/50 p-4 pt-[12vh] backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) setPaletteOpen(false); }} role="dialog" aria-modal="true" aria-label="Recherche rapide">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_30px_80px_-20px_rgba(15,23,42,.45)]">
            <label className="flex items-center gap-3 border-b border-[#F1F5F9] px-4">
              <Search className="h-5 w-5 text-[#94A3B8]" />
              <input autoFocus value={paletteQuery} onChange={(e) => { setPaletteQuery(e.target.value); setPaletteIndex(0); }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') { e.preventDefault(); setPaletteIndex((i) => Math.min(paletteItems.length - 1, i + 1)); }
                  if (e.key === 'ArrowUp') { e.preventDefault(); setPaletteIndex((i) => Math.max(0, i - 1)); }
                  if (e.key === 'Enter' && paletteItems[paletteIndex]) openItem(paletteItems[paletteIndex].id);
                }}
                placeholder="Rechercher un module, une page…" className="h-14 w-full bg-transparent text-[15px] text-[#0F172A] outline-none placeholder:text-[#94A3B8]" />
              <span className="sh-kbd">Échap</span>
            </label>
            <ul className="max-h-[50vh] overflow-y-auto p-2">
              {paletteItems.map((item, i) => {
                const Icon = item.icon;
                return (
                  <li key={item.id}>
                    <button type="button" onMouseEnter={() => setPaletteIndex(i)} onClick={() => openItem(item.id)}
                      className={'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ' + (i === paletteIndex ? 'bg-[#ECFDF5] text-[#047857]' : 'text-[#334155]')}>
                      <span className={'flex h-8 w-8 items-center justify-center rounded-lg ' + (i === paletteIndex ? 'bg-white' : 'bg-[#F1F5F9]')}><Icon className="h-4 w-4" /></span>
                      <span className="flex-1 truncate font-medium">{item.label}</span>
                      {i === paletteIndex && <CornerDownLeft className="h-4 w-4 opacity-60" />}
                    </button>
                  </li>
                );
              })}
              {paletteItems.length === 0 && <li className="px-3 py-8 text-center text-sm text-[#64748B]">Aucun module trouvé.</li>}
            </ul>
          </div>
        </div>
      )}

      {/* Mobile bottom navigation */}
      <nav aria-label="Navigation principale mobile" className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E2E8F0] bg-white/95 px-2 pt-1.5 shadow-[0_-8px_30px_rgba(15,23,42,0.06)] backdrop-blur-xl md:hidden" style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}>
        <div className="mx-auto grid w-full max-w-3xl gap-1" style={{ gridTemplateColumns: `repeat(${Math.max(1, mobileNavItems.length + 1)}, minmax(0, 1fr))` }}>
          {mobileNavItems.map((item) => {
            if (!item) return null;
            const Icon = item.icon;
            const selected = activeTab === item.id;
            const shortLabel = item.id === 'OVERVIEW' ? (language === 'ht' ? 'Akèy' : 'Accueil')
              : item.id === 'MESSAGES' ? 'Messages'
              : item.label;
            return (
              <button key={item.id} type="button" onClick={() => openItem(item.id)} aria-current={selected ? 'page' : undefined}
                className={'flex min-h-[58px] w-full min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-center text-[10.5px] font-semibold leading-tight transition ' + (selected ? 'text-[#047857]' : 'text-[#64748B] active:bg-[#F1F5F9]')}>
                <span className={'flex h-7 w-12 items-center justify-center rounded-full transition ' + (selected ? 'bg-[#ECFDF5]' : '')}><Icon className="h-[20px] w-[20px]" strokeWidth={selected ? 2.2 : 1.8} /></span>
                <span className="block w-full truncate">{shortLabel}</span>
              </button>
            );
          })}
          <button type="button" onClick={() => setMobileMenuOpen(true)} className="flex min-h-[58px] w-full min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10.5px] font-semibold text-[#64748B] active:bg-[#F1F5F9]">
            <span className="flex h-7 w-12 items-center justify-center rounded-full"><LayoutGrid className="h-[20px] w-[20px]" strokeWidth={1.8} /></span>
            <span>Menu</span>
          </button>
        </div>
      </nav>
    </div>
  );
};

const ModuleSkeleton: React.FC = () => (
  <div className="mx-auto max-w-[1440px] space-y-4" aria-busy="true" aria-label="Chargement du module">
    <div className="h-8 w-64 animate-pulse rounded-lg bg-[#E2E8F0]" />
    <div className="h-4 w-96 max-w-full animate-pulse rounded bg-[#E2E8F0]/70" />
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-white" />)}</div>
    <div className="h-72 animate-pulse rounded-2xl bg-white" />
  </div>
);

export default DashboardLayout;
