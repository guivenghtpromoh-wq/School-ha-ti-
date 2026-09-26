import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useLanguage } from '../../context/LanguageContext.tsx';
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  Layers,
  Calendar,
  ClipboardCheck,
  Award,
  BookOpen,
  DollarSign,
  MessageSquare,
  Share2,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  UserCheck,
  Languages,
} from 'lucide-react';

import { SocialFeed } from '../social/SocialFeed.tsx';
import { MessagingCenter } from '../messaging/MessagingCenter.tsx';
import { CashFinance } from '../finance/CashFinance.tsx';
import { AttendanceManager } from '../academic/AttendanceManager.tsx';
import { GradesManager } from '../academic/GradesManager.tsx';
import { ReportCardsManager } from '../academic/ReportCardsManager.tsx';
import { CoursesManager } from '../academic/CoursesManager.tsx';
import { TimetableManager } from '../academic/TimetableManager.tsx';
import { StudentsList } from '../direction/StudentsList.tsx';
import { TeachersList } from '../direction/TeachersList.tsx';
import { PersonnelManager } from '../direction/PersonnelManager.tsx';
import { ClassesAndSubjects } from '../direction/ClassesAndSubjects.tsx';
import { AuditLogsView } from '../direction/AuditLogsView.tsx';
import { GuardiansList } from '../direction/GuardiansList.tsx';
import { apiRequest } from '../../api/client.ts';

interface DashboardStats {
  studentsCount: number;
  teachersCount: number;
  classesCount: number;
  invoicesCount: number;
  paymentsCount: number;
  hasOpenRegister: boolean;
  totalCashBalance: string;
}

export const DashboardLayout: React.FC = () => {
  const { user, organization, logout } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const role = user?.role || 'ELEVE';

  const [stats, setStats] = useState<DashboardStats | null>(null);

  // Navigation tabs depending on role
  const getNavItems = () => {
    switch (role) {
      case 'DIRECTION':
        return [
          { id: 'OVERVIEW', label: t('dashboard'), icon: LayoutDashboard },
          { id: 'STUDENTS', label: t('students'), icon: Users },
          { id: 'GUARDIANS', label: language === 'ht' ? 'Paran & Titè' : 'Parents & Tuteurs', icon: Users },
          { id: 'TEACHERS', label: t('teachers'), icon: GraduationCap },
          { id: 'PERSONNEL', label: language === 'ht' ? 'Pèsonèl' : 'Personnel', icon: Users },
          { id: 'CLASSES_SUBJECTS', label: t('classes_subjects'), icon: Layers },
          { id: 'TIMETABLE', label: t('timetable'), icon: Calendar },
          { id: 'ATTENDANCE', label: t('attendance'), icon: ClipboardCheck },
          { id: 'GRADES', label: t('grades_exams'), icon: Award },
          { id: 'BULLETINS', label: t('report_cards'), icon: Award },
          { id: 'COURSES', label: t('courses_homework'), icon: BookOpen },
          { id: 'FINANCE', label: t('cash_finance'), icon: DollarSign },
          { id: 'MESSAGES', label: t('e2ee_messages'), icon: MessageSquare },
          { id: 'SOCIAL', label: t('social_network'), icon: Share2 },
          { id: 'AUDIT', label: t('audit_log'), icon: ShieldCheck },
        ];
      case 'PROFESSEUR':
        return [
          { id: 'OVERVIEW', label: t('my_space'), icon: LayoutDashboard },
          { id: 'ATTENDANCE', label: t('take_attendance'), icon: ClipboardCheck },
          { id: 'GRADES', label: t('grades_entry'), icon: Award },
          { id: 'COURSES', label: t('courses_homework'), icon: BookOpen },
          { id: 'TIMETABLE', label: t('timetable'), icon: Calendar },
          { id: 'BULLETINS', label: t('report_cards'), icon: Award },
          { id: 'MESSAGES', label: t('e2ee_messages'), icon: MessageSquare },
          { id: 'SOCIAL', label: t('social_network'), icon: Share2 },
        ];
      case 'PARENT':
        return [
          { id: 'OVERVIEW', label: language === 'ht' ? 'Espas Paran yo' : 'Espace Parents', icon: LayoutDashboard },
          { id: 'ATTENDANCE', label: language === 'ht' ? 'Swivi Prezans' : 'Suivi des Présences', icon: ClipboardCheck },
          { id: 'BULLETINS', label: language === 'ht' ? 'Bilten Lekòl' : 'Bulletins Scolaires', icon: Award },
          { id: 'COURSES', label: language === 'ht' ? 'Devwa timoun yo' : 'Devoirs de mes enfants', icon: BookOpen },
          { id: 'TIMETABLE', label: t('timetable'), icon: Calendar },
          { id: 'FINANCE', label: language === 'ht' ? 'Fakti & Resi Lajan Kach' : 'Factures & Reçus Cash', icon: DollarSign },
          { id: 'MESSAGES', label: language === 'ht' ? 'Kontakte lekòl la' : 'Contacter l’école', icon: MessageSquare },
          { id: 'SOCIAL', label: t('social_network'), icon: Share2 },
        ];
      case 'ELEVE':
      default:
        return [
          { id: 'OVERVIEW', label: language === 'ht' ? 'Espas Elèv Mwen' : 'Mon Espace Élève', icon: LayoutDashboard },
          { id: 'COURSES', label: t('courses_homework'), icon: BookOpen },
          { id: 'GRADES', label: t('my_grades'), icon: Award },
          { id: 'BULLETINS', label: language === 'ht' ? 'Bilten Mwen' : 'Mon Bulletin', icon: Award },
          { id: 'TIMETABLE', label: t('timetable'), icon: Calendar },
          { id: 'MESSAGES', label: t('e2ee_messages'), icon: MessageSquare },
          { id: 'SOCIAL', label: t('social_network'), icon: Share2 },
        ];
    }
  };

  const getTabFromPath = (path: string): string => {
    const p = path.toLowerCase();
    if (p.includes('/students') || p.includes('/eleves')) return 'STUDENTS';
    if (p.includes('/guardians') || p.includes('/parents')) return 'GUARDIANS';
    if (p.includes('/teachers') || p.includes('/professeurs')) return 'TEACHERS';
    if (p.includes('/personnel')) return 'PERSONNEL';
    if (p.includes('/classes') || p.includes('/subjects') || p.includes('/matieres')) return 'CLASSES_SUBJECTS';
    if (p.includes('/timetable') || p.includes('/horaires')) return 'TIMETABLE';
    if (p.includes('/attendance') || p.includes('/presence')) return 'ATTENDANCE';
    if (p.includes('/grades') || p.includes('/notes')) return 'GRADES';
    if (p.includes('/bulletins') || p.includes('/report-cards')) return 'BULLETINS';
    if (p.includes('/courses') || p.includes('/cours')) return 'COURSES';
    if (p.includes('/finance') || p.includes('/finances')) return 'FINANCE';
    if (p.includes('/messages')) return 'MESSAGES';
    if (p.includes('/social')) return 'SOCIAL';
    if (p.includes('/audit')) return 'AUDIT';
    return 'OVERVIEW';
  };

  const getPathForTab = (tabId: string): string => {
    const prefix = role === 'DIRECTION' ? '/direction' : '';
    switch (tabId) {
      case 'STUDENTS': return `${prefix}/students`;
      case 'GUARDIANS': return `${prefix}/guardians`;
      case 'TEACHERS': return `${prefix}/teachers`;
      case 'PERSONNEL': return `${prefix}/personnel`;
      case 'CLASSES_SUBJECTS': return `${prefix}/classes`;
      case 'TIMETABLE': return `${prefix}/timetable`;
      case 'ATTENDANCE': return `${prefix}/attendance`;
      case 'GRADES': return `${prefix}/grades`;
      case 'BULLETINS': return `${prefix}/bulletins`;
      case 'COURSES': return `${prefix}/courses`;
      case 'FINANCE': return `${prefix}/finance`;
      case 'MESSAGES': return `/messages`;
      case 'SOCIAL': return `/social`;
      case 'AUDIT': return `${prefix}/audit`;
      default: return `${prefix}/dashboard`;
    }
  };

  const navItems = getNavItems();
  const [activeTab, setActiveTab] = useState<string>(() =>
    typeof window !== 'undefined' ? getTabFromPath(window.location.pathname) : 'OVERVIEW'
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const navigateTab = (tabId: string) => {
    setActiveTab(tabId);
    setMobileMenuOpen(false);
    const newPath = getPathForTab(tabId);
    if (typeof window !== 'undefined' && window.location.pathname !== newPath) {
      window.history.pushState(null, '', newPath);
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      const tab = getTabFromPath(window.location.pathname);
      setActiveTab(tab);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (role === 'DIRECTION') {
      apiRequest<DashboardStats>('/dashboard/stats')
        .then((data) => setStats(data))
        .catch((err) => console.warn('Failed to load dashboard stats:', err));
    }
  }, [role, activeTab]);

  return (
    <div className="min-h-screen bg-[#F7F8F7] flex flex-col">
      {/* Top Header Navigation */}
      <header className="bg-white border-b border-[#E8ECEA] sticky top-0 z-40 px-4 md:px-6 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-1.5 rounded-lg text-[#69736D] hover:text-[#0A0A0A] hover:bg-[#F7F8F7] md:hidden cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="w-9 h-9 rounded-lg bg-[#0B3D2E] text-white flex items-center justify-center font-bold text-sm tracking-wider">
              SH
            </div>
            <div>
              <span className="font-bold text-sm text-[#0A0A0A] leading-tight block">
                {organization?.name || 'Établissement Scolaire'}
              </span>
              <span className="text-[10px] text-[#69736D] tracking-wide block">
                Code : {organization?.code || 'Non renseigné'} · {organization?.address || 'Non renseigné'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 md:gap-4">
            {/* Language toggle: FR / Kreyòl */}
            <div className="flex items-center bg-[#F7F8F7] border border-[#E8ECEA] rounded-lg p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setLanguage('fr')}
                className={`px-2 py-1 rounded font-medium text-[11px] transition cursor-pointer ${
                  language === 'fr'
                    ? 'bg-[#0B3D2E] text-white shadow-xs'
                    : 'text-[#69736D] hover:text-[#0A0A0A]'
                }`}
              >
                FR
              </button>
              <button
                type="button"
                onClick={() => setLanguage('ht')}
                className={`px-2 py-1 rounded font-medium text-[11px] transition cursor-pointer ${
                  language === 'ht'
                    ? 'bg-[#0B3D2E] text-white shadow-xs'
                    : 'text-[#69736D] hover:text-[#0A0A0A]'
                }`}
              >
                Kreyòl
              </button>
            </div>

            <div className="text-right hidden sm:block">
              <span className="text-xs font-semibold text-[#0A0A0A] block">{user?.fullName}</span>
              <span className="text-[10px] text-[#18A66A] font-medium tracking-wide uppercase">
                {user?.role === 'DIRECTION'
                  ? t('role_direction')
                  : user?.role === 'PROFESSEUR'
                  ? t('role_teacher')
                  : user?.role === 'PARENT'
                  ? t('role_parent')
                  : t('role_student')}
              </span>
            </div>

            <button
              onClick={logout}
              className="p-2 rounded-lg text-[#69736D] hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
              title={t('logout')}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main App Layout */}
      <div className="flex-1 flex overflow-hidden">
        {/* Sidebar for Desktop & Mobile drawer */}
        <aside
          className={`fixed inset-y-0 left-0 z-30 w-64 bg-white border-r border-[#E8ECEA] flex flex-col justify-between transition-transform duration-200 ease-in-out md:static md:translate-x-0 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="p-3 space-y-1 overflow-y-auto flex-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => navigateTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    isActive
                      ? 'bg-[#0B3D2E] text-white shadow-xs'
                      : 'text-[#69736D] hover:bg-[#F7F8F7] hover:text-[#0A0A0A]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-4 border-t border-[#E8ECEA] bg-[#F7F8F7]/50">
            <div className="flex items-center gap-2 text-[11px] text-[#69736D]">
              <UserCheck className="w-3.5 h-3.5 text-[#18A66A]" />
              <span className="font-mono">{user?.institutionalId}</span>
            </div>
          </div>
        </aside>

        {/* Dynamic Viewport */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
          {activeTab === 'OVERVIEW' && (
            <div className="space-y-6">
              {/* Role specific Welcome Banner */}
              <div className="bg-[#0B3D2E] text-white rounded-xl p-6 relative overflow-hidden shadow-sm">
                <h1 className="text-xl font-bold mb-1">
                  Bienvenue, {user?.fullName}
                </h1>
                <p className="text-xs text-[#A8B0AC] max-w-xl">
                  {role === 'DIRECTION'
                    ? 'Supervision globale de l’établissement, finances en espèces, gestion académique et conformité réglementaire.'
                    : role === 'PROFESSEUR'
                    ? 'Gestion de vos classes, appels journaliers, supports de cours et saisie des évaluations.'
                    : role === 'PARENT'
                    ? 'Suivi continu de la scolarité de vos enfants, assiduité, bulletins officiels et quittances de paiement.'
                    : 'Consultez vos cours, vos devoirs à rendre, vos notes trimestrielles et votre emploi du temps.'}
                </p>
              </div>

              {/* Direction Statistics Dashboard */}
              {role === 'DIRECTION' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white p-4 rounded-xl border border-[#E8ECEA] shadow-xs">
                    <span className="text-[11px] font-semibold text-[#69736D] block uppercase tracking-wider">
                      Élèves Inscrits
                    </span>
                    <span className="text-2xl font-bold text-[#0A0A0A] mt-1 block">
                      {stats ? stats.studentsCount : '...'}
                    </span>
                    <span className="text-[10px] text-[#18A66A] font-medium mt-1 block">
                      Effectif certifié
                    </span>
                  </div>

                  <div className="bg-white p-4 rounded-xl border border-[#E8ECEA] shadow-xs">
                    <span className="text-[11px] font-semibold text-[#69736D] block uppercase tracking-wider">
                      Corps Enseignant
                    </span>
                    <span className="text-2xl font-bold text-[#0A0A0A] mt-1 block">
                      {stats ? stats.teachersCount : '...'}
                    </span>
                    <span className="text-[10px] text-[#0B3D2E] font-medium mt-1 block">
                      Classes : {stats ? stats.classesCount : 0}
                    </span>
                  </div>

                  <div className="bg-white p-4 rounded-xl border border-[#E8ECEA] shadow-xs">
                    <span className="text-[11px] font-semibold text-[#69736D] block uppercase tracking-wider">
                      Guichet Caisse
                    </span>
                    <span className="text-2xl font-bold text-[#0B3D2E] mt-1 block font-mono">
                      {stats ? `${stats.totalCashBalance} HTG` : '0.00 HTG'}
                    </span>
                    <span className="text-[10px] text-[#69736D] font-medium mt-1 block">
                      {stats?.hasOpenRegister ? 'Guichet Ouvert' : 'Guichet Fermé'}
                    </span>
                  </div>

                  <div className="bg-white p-4 rounded-xl border border-[#E8ECEA] shadow-xs">
                    <span className="text-[11px] font-semibold text-[#69736D] block uppercase tracking-wider">
                      Encaissements Cash
                    </span>
                    <span className="text-2xl font-bold text-[#18A66A] mt-1 block">
                      {stats ? `${stats.paymentsCount}` : '0'} reçus
                    </span>
                    <span className="text-[10px] text-[#69736D] font-medium mt-1 block">
                      Sur {stats ? stats.invoicesCount : 0} factures
                    </span>
                  </div>
                </div>
              )}

              {/* Quick Jump into Feed */}
              <div className="pt-2">
                <h3 className="text-xs font-bold text-[#0A0A0A] uppercase tracking-wider mb-4">
                  Dernières actualités de l’établissement
                </h3>
                <SocialFeed />
              </div>
            </div>
          )}

          {activeTab === 'STUDENTS' && <StudentsList />}
          {activeTab === 'GUARDIANS' && <GuardiansList />}
          {activeTab === 'TEACHERS' && <TeachersList />}
          {activeTab === 'PERSONNEL' && <PersonnelManager />}
          {activeTab === 'CLASSES_SUBJECTS' && <ClassesAndSubjects />}
          {activeTab === 'TIMETABLE' && <TimetableManager />}
          {activeTab === 'ATTENDANCE' && <AttendanceManager />}
          {activeTab === 'GRADES' && <GradesManager />}
          {activeTab === 'BULLETINS' && <ReportCardsManager />}
          {activeTab === 'COURSES' && <CoursesManager />}
          {activeTab === 'FINANCE' && <CashFinance />}
          {activeTab === 'MESSAGES' && <MessagingCenter />}
          {activeTab === 'SOCIAL' && <SocialFeed />}
          {activeTab === 'AUDIT' && <AuditLogsView />}
        </main>
      </div>
    </div>
  );
};
