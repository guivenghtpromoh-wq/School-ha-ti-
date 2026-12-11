import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { apiFetch } from '../../api/client';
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
  Globe,
  ShieldAlert,
  LogOut,
  Building2,
  Menu,
  X,
} from 'lucide-react';

const PersonnelManager = React.lazy(() => import('../direction/PersonnelManager'));
const ClassesAndSubjects = React.lazy(() => import('../direction/ClassesAndSubjects'));
const GuardiansList = React.lazy(() => import('../direction/GuardiansList'));
const AuditLogsView = React.lazy(() => import('../direction/AuditLogsView'));
const AttendanceManager = React.lazy(() => import('../academic/AttendanceManager'));
const GradesManager = React.lazy(() => import('../academic/GradesManager'));
const TimetableManager = React.lazy(() => import('../academic/TimetableManager'));
const ReportCardsManager = React.lazy(() => import('../academic/ReportCardsManager'));
const CoursesManager = React.lazy(() => import('../academic/CoursesManager'));
const CashFinance = React.lazy(() => import('../finance/CashFinance'));
const MessagingCenter = React.lazy(() => import('../messaging/MessagingCenter'));
const SocialFeed = React.lazy(() => import('../social/SocialFeed'));
const SchoolOperations = React.lazy(() => import('../direction/SchoolOperations'));

export const DashboardLayout: React.FC = () => {
  const { user, organization, logout } = useAuth();
  const { language, setLanguage, t } = useLanguage();

  const role = user?.role || 'ELEVE';
  const [stats, setStats] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<string>('OVERVIEW');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (role === 'DIRECTION') {
      apiFetch('/dashboard/stats')
        .then((data) => setStats(data))
        .catch((err) => console.warn('Failed to load dashboard stats:', err));
    }
  }, [role, activeTab]);

  const getMenuItems = () => {
    switch (role) {
      case 'DIRECTION':
        return [
          { id: 'OVERVIEW', label: t('dashboard'), icon: LayoutDashboard },
          { id: 'PERSONNEL', label: language === 'ht' ? 'Pèsonèl & Pwofesè' : 'Personnel & Enseignants', icon: Users },
          { id: 'OPERATIONS', label: language === 'ht' ? 'Lòt sèvis lekòl' : 'Services scolaires', icon: Building2 },
          { id: 'GUARDIANS', label: language === 'ht' ? 'Paran & Titè' : 'Parents & Tuteurs', icon: GraduationCap },
          { id: 'CLASSES_SUBJECTS', label: t('classes_subjects'), icon: Layers },
          { id: 'TIMETABLE', label: t('timetable'), icon: Calendar },
          { id: 'ATTENDANCE', label: t('attendance'), icon: UserCheck },
          { id: 'GRADES', label: t('grades_exams'), icon: Award },
          { id: 'BULLETINS', label: t('report_cards'), icon: FileText },
          { id: 'COURSES', label: t('courses_homework'), icon: BookOpen },
          { id: 'FINANCE', label: t('cash_finance'), icon: Banknote },
          { id: 'MESSAGES', label: t('e2ee_messages'), icon: MessageSquare },
          { id: 'SOCIAL', label: t('social_network'), icon: Globe },
          { id: 'AUDIT', label: t('audit_log'), icon: ShieldAlert },
        ];
      case 'PROFESSEUR':
        return [
          { id: 'OVERVIEW', label: t('my_space'), icon: LayoutDashboard },
          { id: 'ATTENDANCE', label: t('take_attendance'), icon: UserCheck },
          { id: 'GRADES', label: t('grades_entry'), icon: Award },
          { id: 'COURSES', label: t('courses_homework'), icon: BookOpen },
          { id: 'TIMETABLE', label: t('timetable'), icon: Calendar },
          { id: 'BULLETINS', label: t('report_cards'), icon: FileText },
          { id: 'MESSAGES', label: t('e2ee_messages'), icon: MessageSquare },
          { id: 'SOCIAL', label: t('social_network'), icon: Globe },
        ];
      case 'PARENT':
        return [
          { id: 'OVERVIEW', label: language === 'ht' ? 'Espas Paran yo' : 'Espace Parents', icon: LayoutDashboard },
          { id: 'ATTENDANCE', label: language === 'ht' ? 'Swivi Prezans' : 'Suivi des Présences', icon: UserCheck },
          { id: 'GRADES', label: t('my_grades'), icon: Award },
          { id: 'BULLETINS', label: t('report_cards'), icon: FileText },
          { id: 'TIMETABLE', label: t('timetable'), icon: Calendar },
          { id: 'FINANCE', label: language === 'ht' ? 'Peman & Fakti' : 'Frais de Scolarité', icon: Banknote },
          { id: 'MESSAGES', label: t('e2ee_messages'), icon: MessageSquare },
          { id: 'SOCIAL', label: t('social_network'), icon: Globe },
        ];
      default:
        return [
          { id: 'OVERVIEW', label: t('my_space'), icon: LayoutDashboard },
          { id: 'COURSES', label: t('courses_homework'), icon: BookOpen },
          { id: 'GRADES', label: t('my_grades'), icon: Award },
          { id: 'BULLETINS', label: t('report_cards'), icon: FileText },
          { id: 'TIMETABLE', label: t('timetable'), icon: Calendar },
          { id: 'ATTENDANCE', label: t('attendance'), icon: UserCheck },
          { id: 'MESSAGES', label: t('e2ee_messages'), icon: MessageSquare },
          { id: 'SOCIAL', label: t('social_network'), icon: Globe },
        ];
    }
  };

  const menuItems = getMenuItems();

  return (
    <div className="min-h-screen bg-[#F7F8F7] flex flex-col text-[#0A0A0A]">
      {/* Top navbar */}
      <header className="bg-white border-b border-[#E8ECEA] px-4 md:px-6 py-3 flex items-center justify-between sticky top-0 z-40 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 text-[#69736D] hover:text-[#0A0A0A] rounded-xl cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <div className="w-9 h-9 rounded-xl bg-[#0B3D2E] text-white flex items-center justify-center font-bold text-sm shadow-xs">
            SH
          </div>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-[#0A0A0A]">{organization?.name || 'SCHOOL HAÏT'}</h1>
              {organization?.code && (
                <span className="px-2 py-0.5 rounded-full bg-[#18A66A]/15 text-[#0B3D2E] text-[10px] font-mono font-bold">
                  {organization.code}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#69736D]">Tout l’établissement. Un seul système.</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Language Switcher */}
          <div className="flex items-center bg-[#F7F8F7] rounded-xl border border-[#E8ECEA] p-0.5 text-xs font-semibold">
            <button
              onClick={() => setLanguage('fr')}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                language === 'fr' ? 'bg-white text-[#0B3D2E] shadow-xs' : 'text-[#69736D]'
              }`}
            >
              FR
            </button>
            <button
              onClick={() => setLanguage('ht')}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                language === 'ht' ? 'bg-white text-[#0B3D2E] shadow-xs' : 'text-[#69736D]'
              }`}
            >
              HT
            </button>
          </div>

          {/* User Profile */}
          <div className="hidden sm:block text-right">
            <div className="text-xs font-bold text-[#0A0A0A]">{user?.name}</div>
            <div className="text-[10px] text-[#18A66A] font-semibold">{t(`role_${role.toLowerCase()}`) || role}</div>
          </div>

          <button
            onClick={() => logout()}
            className="p-2 border border-[#E8ECEA] hover:bg-red-50 text-[#69736D] hover:text-red-700 rounded-xl transition cursor-pointer"
            title={t('logout')}
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main app container */}
      <div className="flex-1 flex max-w-7xl w-full mx-auto p-4 md:p-6 gap-6">
        {/* Desktop Sidebar navigation */}
        <aside className="w-64 shrink-0 hidden md:block space-y-1">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  isActive
                    ? 'bg-[#0B3D2E] text-white shadow-xs'
                    : 'text-[#69736D] hover:bg-white hover:text-[#0A0A0A]'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-[#18A66A]' : 'text-[#69736D]'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Mobile menu dropdown */}
        {mobileMenuOpen && (
          <div className="md:hidden fixed inset-x-0 top-[60px] bg-white border-b border-[#E8ECEA] p-4 shadow-xl z-50 space-y-1">
            {menuItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    isActive ? 'bg-[#0B3D2E] text-white' : 'text-[#69736D] hover:bg-[#F7F8F7]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Content Pane */}
        <main className="flex-1 min-w-0">
          {activeTab === 'OVERVIEW' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-[#0A0A0A]">{t('welcome')}, {user?.name}</h2>
                <p className="text-xs text-[#69736D]">
                  {organization?.name} — Système d'information scolaire actif
                </p>
              </div>

              {/* Role-specific workspace overview */}
              {role === 'DIRECTION' && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="bg-white p-4 rounded-2xl border border-[#E8ECEA] shadow-xs space-y-1">
                    <div className="text-[10px] font-bold text-[#69736D] uppercase">Élèves inscrits</div>
                    <div className="text-2xl font-black text-[#0B3D2E]">{stats?.studentsCount ?? '—'}</div>
                  </div>
                  <div className="bg-white p-4 rounded-2xl border border-[#E8ECEA] shadow-xs space-y-1">
                    <div className="text-[10px] font-bold text-[#69736D] uppercase">Enseignants</div>
                    <div className="text-2xl font-black text-[#0B3D2E]">{stats?.teachersCount ?? '—'}</div>
                  </div>
                  <div className="bg-white p-4 rounded-2xl border border-[#E8ECEA] shadow-xs space-y-1">
                    <div className="text-[10px] font-bold text-[#69736D] uppercase">Classes actives</div>
                    <div className="text-2xl font-black text-[#0B3D2E]">{stats?.classesCount ?? '—'}</div>
                  </div>
                  <div className="bg-white p-4 rounded-2xl border border-[#E8ECEA] shadow-xs space-y-1">
                    <div className="text-[10px] font-bold text-[#69736D] uppercase">Taux de présence</div>
                    <div className="text-2xl font-black text-[#18A66A]">{stats?.attendanceRate ?? '—'}</div>
                  </div>
                </div>
              )}

              {role === 'PROFESSEUR' && (
                <section className="bg-white border border-[#E8ECEA] p-5 rounded-2xl space-y-3">
                  <h3 className="text-sm font-bold text-[#0B3D2E]">Espace pédagogique</h3>
                  <p className="text-xs text-[#69736D]">Accédez directement à vos outils d’enseignement. Les classes et données affichées dépendent des affectations enregistrées par l’établissement.</p>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => setActiveTab('TIMETABLE')} className="px-3 py-2 text-xs font-semibold border border-[#E8ECEA] rounded-lg">Mon emploi du temps</button>
                    <button onClick={() => setActiveTab('ATTENDANCE')} className="px-3 py-2 text-xs font-semibold border border-[#E8ECEA] rounded-lg">Faire l’appel</button>
                    <button onClick={() => setActiveTab('GRADES')} className="px-3 py-2 text-xs font-semibold border border-[#E8ECEA] rounded-lg">Saisir les notes</button>
                    <button onClick={() => setActiveTab('COURSES')} className="px-3 py-2 text-xs font-semibold border border-[#E8ECEA] rounded-lg">Cours et devoirs</button>
                  </div>
                </section>
              )}

              {role === 'ELEVE' && (
                <section className="bg-white border border-[#E8ECEA] p-5 rounded-2xl space-y-3">
                  <h3 className="text-sm font-bold text-[#0B3D2E]">Mon parcours scolaire</h3>
                  <p className="text-xs text-[#69736D]">Retrouvez votre travail scolaire, vos résultats et les informations liées à votre classe.</p>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => setActiveTab('COURSES')} className="px-3 py-2 text-xs font-semibold border border-[#E8ECEA] rounded-lg">Mes cours et devoirs</button>
                    <button onClick={() => setActiveTab('GRADES')} className="px-3 py-2 text-xs font-semibold border border-[#E8ECEA] rounded-lg">Mes résultats</button>
                    <button onClick={() => setActiveTab('BULLETINS')} className="px-3 py-2 text-xs font-semibold border border-[#E8ECEA] rounded-lg">Mes bulletins</button>
                    <button onClick={() => setActiveTab('TIMETABLE')} className="px-3 py-2 text-xs font-semibold border border-[#E8ECEA] rounded-lg">Mon emploi du temps</button>
                  </div>
                </section>
              )}

              {role === 'PARENT' && (
                <section className="bg-white border border-[#E8ECEA] p-5 rounded-2xl space-y-3">
                  <h3 className="text-sm font-bold text-[#0B3D2E]">Suivi de la scolarité</h3>
                  <p className="text-xs text-[#69736D]">Consultez les informations scolaires des enfants qui vous sont effectivement associés au sein de l’établissement.</p>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => setActiveTab('ATTENDANCE')} className="px-3 py-2 text-xs font-semibold border border-[#E8ECEA] rounded-lg">Présences et absences</button>
                    <button onClick={() => setActiveTab('GRADES')} className="px-3 py-2 text-xs font-semibold border border-[#E8ECEA] rounded-lg">Résultats scolaires</button>
                    <button onClick={() => setActiveTab('BULLETINS')} className="px-3 py-2 text-xs font-semibold border border-[#E8ECEA] rounded-lg">Bulletins</button>
                    <button onClick={() => setActiveTab('FINANCE')} className="px-3 py-2 text-xs font-semibold border border-[#E8ECEA] rounded-lg">Frais et paiements</button>
                    <button onClick={() => setActiveTab('MESSAGES')} className="px-3 py-2 text-xs font-semibold border border-[#E8ECEA] rounded-lg">Contacter l’établissement</button>
                  </div>
                </section>
              )}

              {/* Quick modules overview */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div
                  onClick={() => setActiveTab('ATTENDANCE')}
                  className="bg-white p-5 rounded-2xl border border-[#E8ECEA] hover:border-[#18A66A] transition cursor-pointer shadow-xs space-y-2"
                >
                  <div className="w-8 h-8 rounded-xl bg-[#0B3D2E] text-white flex items-center justify-center font-bold">
                    <UserCheck className="w-4 h-4 text-[#18A66A]" />
                  </div>
                  <h3 className="text-sm font-bold text-[#0A0A0A]">{t('take_attendance')}</h3>
                  <p className="text-xs text-[#69736D]">Registre journalier d'appel par classe</p>
                </div>

                <div
                  onClick={() => setActiveTab('GRADES')}
                  className="bg-white p-5 rounded-2xl border border-[#E8ECEA] hover:border-[#18A66A] transition cursor-pointer shadow-xs space-y-2"
                >
                  <div className="w-8 h-8 rounded-xl bg-[#18A66A] text-white flex items-center justify-center font-bold">
                    <Award className="w-4 h-4" />
                  </div>
                  <h3 className="text-sm font-bold text-[#0A0A0A]">{t('grades_entry')}</h3>
                  <p className="text-xs text-[#69736D]">Saisie et calcul des relevés périodiques</p>
                </div>

                <div
                  onClick={() => setActiveTab('MESSAGES')}
                  className="bg-white p-5 rounded-2xl border border-[#E8ECEA] hover:border-[#18A66A] transition cursor-pointer shadow-xs space-y-2"
                >
                  <div className="w-8 h-8 rounded-xl bg-[#0B3D2E] text-white flex items-center justify-center font-bold">
                    <MessageSquare className="w-4 h-4 text-[#18A66A]" />
                  </div>
                  <h3 className="text-sm font-bold text-[#0A0A0A]">{t('e2ee_messages')}</h3>
                  <p className="text-xs text-[#69736D]">Communications chiffrées & appels vocaux</p>
                </div>
              </div>
            </div>
          )}

          <React.Suspense fallback={<div className="p-6 text-xs text-[#69736D]">Chargement du module...</div>}>
            {activeTab === 'PERSONNEL' && <PersonnelManager />}
            {activeTab === 'OPERATIONS' && <SchoolOperations />}
            {activeTab === 'CLASSES_SUBJECTS' && <ClassesAndSubjects />}
            {activeTab === 'GUARDIANS' && <GuardiansList />}
            {activeTab === 'TIMETABLE' && <TimetableManager />}
            {activeTab === 'ATTENDANCE' && <AttendanceManager />}
            {activeTab === 'GRADES' && <GradesManager />}
            {activeTab === 'BULLETINS' && <ReportCardsManager />}
            {activeTab === 'COURSES' && <CoursesManager />}
            {activeTab === 'FINANCE' && <CashFinance />}
            {activeTab === 'MESSAGES' && <MessagingCenter />}
            {activeTab === 'SOCIAL' && <SocialFeed />}
            {activeTab === 'AUDIT' && <AuditLogsView />}
          </React.Suspense>
        </main>
      </div>
    </div>
  );
};

export default DashboardLayout;
