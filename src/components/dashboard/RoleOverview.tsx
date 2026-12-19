import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import AnalyticsCharts from '../academic/AnalyticsCharts';
import { AnimatedCounter } from '../../animations';
import { AnimatedList } from '../../animations/components/AnimatedList';
import {
  Activity,
  Award,
  BookOpen,
  Building2,
  CalendarDays,
  ClipboardCheck,
  FileText,
  GraduationCap,
  MessageSquare,
  Users,
  Wallet,
} from '../icons/SchoolIcons';

type SchoolRole = 'DIRECTION' | 'ADMINISTRATION' | 'COMPTABILITE' | 'RH' | 'SERVICES_SCOLAIRES' | 'PROFESSEUR' | 'ELEVE' | 'PARENT';

type DashboardStats = {
  studentsCount?: number;
  teachersCount?: number;
  classesCount?: number;
  invoicesCount?: number;
  paymentsCount?: number;
  hasOpenRegister?: boolean;
  totalCashBalance?: string;
  pendingAdmissionsCount?: number;
  documentsCount?: number;
  employeesCount?: number;
  activeEmployeesCount?: number;
  pendingLeavesCount?: number;
  lowStockItemsCount?: number;
  openMaintenanceCount?: number;
  activeTransportAssignmentsCount?: number;
  overdueLibraryLoansCount?: number;
  dashboardCharts?: Array<{ key: string; points: Array<{ label: string; value: number }> }>;
};

type Props = {
  role: SchoolRole;
  name: string;
  organizationName?: string;
  stats: DashboardStats | null;
  onNavigate: (tab: string) => void;
  language: 'fr' | 'ht';
};

type Action = {
  tab: string;
  title: string;
  description: string;
  icon: React.ElementType;
};

const copy = {
  fr: {
    DIRECTION: {
      title: 'Pilotage de l’établissement',
      description: 'Vue générale des activités scolaires et accès aux outils de gestion.',
      actions: [
        { tab: 'PERSONNEL', title: 'Personnel et enseignants', description: 'Dossiers, affectations et suivi de l’équipe.', icon: Users },
        { tab: 'CLASSES_SUBJECTS', title: 'Classes et matières', description: 'Organisation pédagogique de l’établissement.', icon: GraduationCap },
        { tab: 'ATTENDANCE', title: 'Présences', description: 'Consulter et suivre les appels par classe.', icon: ClipboardCheck },
        { tab: 'GRADES', title: 'Notes et examens', description: 'Suivre les évaluations et les résultats.', icon: Award },
        { tab: 'ANALYTICS', title: 'Analytique scolaire', description: 'Analyser les présences et les résultats par période, classe et matière.', icon: Activity },
        { tab: 'FINANCE', title: 'Finances scolaires', description: 'Accéder à la caisse et aux opérations financières.', icon: Wallet },
        { tab: 'AUDIT', title: 'Journal d’audit', description: 'Consulter les opérations enregistrées.', icon: Activity },
      ],
    },
    ADMINISTRATION: {
      title: 'Espace Administration',
      description: 'Gestion des dossiers scolaires, des admissions et des opérations administratives quotidiennes.',
      actions: [
        { tab: 'ANALYTICS', title: 'Indicateurs administratifs et scolaires', description: 'Suivre les admissions, les effectifs et les tendances scolaires autorisées.', icon: Activity },
        { tab: 'STUDENTS', title: 'Dossiers des élèves', description: 'Consulter et traiter les dossiers scolaires autorisés.', icon: GraduationCap },
        { tab: 'GUARDIANS', title: 'Parents et tuteurs', description: 'Gérer les liens entre les familles et les élèves.', icon: Users },
        { tab: 'DOCUMENTS', title: 'Documents scolaires', description: 'Gérer les dossiers, certificats et documents de l’établissement.', icon: FileText },
        { tab: 'OPERATIONS', title: 'Admissions et opérations', description: 'Traiter les admissions et les opérations administratives.', icon: ClipboardCheck },
        { tab: 'MESSAGES', title: 'Communications', description: 'Échanger avec les interlocuteurs autorisés.', icon: MessageSquare },
      ],
    },
    COMPTABILITE: {
      title: 'Espace Comptabilité et Finances',
      description: 'Gestion des factures, des encaissements, des reçus et du suivi comptable.',
      actions: [
        { tab: 'FINANCE', title: 'Gestion financière', description: 'Accéder aux opérations autorisées de caisse et de facturation.', icon: Wallet },
        { tab: 'MESSAGES', title: 'Communications', description: 'Échanger avec la direction et les familles autorisées.', icon: MessageSquare },
      ],
    },
    RH: {
      title: 'Espace Ressources humaines',
      description: 'Suivi des dossiers du personnel, des contrats, des congés et de la paie selon vos autorisations.',
      actions: [
        { tab: 'OPERATIONS', title: 'Gestion RH', description: 'Consulter et traiter les opérations RH autorisées.', icon: Users },
        { tab: 'MESSAGES', title: 'Communications', description: 'Échanger avec les interlocuteurs autorisés.', icon: MessageSquare },
      ],
    },
    SERVICES_SCOLAIRES: {
      title: 'Espace Services scolaires',
      description: 'Coordination des services de l’établissement et suivi des opérations quotidiennes.',
      actions: [
        { tab: 'OPERATIONS', title: 'Services de l’établissement', description: 'Gérer les services autorisés : internat, infirmerie, bibliothèque, transport, cantine, stocks et maintenance.', icon: Building2 },
        { tab: 'MESSAGES', title: 'Communications', description: 'Échanger avec les interlocuteurs autorisés.', icon: MessageSquare },
      ],
    },
    PROFESSEUR: {
      title: 'Espace pédagogique',
      description: 'Vos outils de cours, de suivi des classes et d’évaluation.',
      actions: [
        { tab: 'ANALYTICS', title: 'Mes statistiques pédagogiques', description: 'Suivre les présences et les résultats de mes classes attribuées.', icon: Activity },
        { tab: 'TIMETABLE', title: 'Mon emploi du temps', description: 'Consulter les horaires et les séances prévues.', icon: CalendarDays },
        { tab: 'ATTENDANCE', title: 'Faire l’appel', description: 'Enregistrer les présences des classes autorisées.', icon: ClipboardCheck },
        { tab: 'COURSES', title: 'Cours et devoirs', description: 'Préparer les contenus et suivre les travaux.', icon: BookOpen },
        { tab: 'GRADES', title: 'Saisie des notes', description: 'Saisir et consulter les évaluations autorisées.', icon: Award },
        { tab: 'BULLETINS', title: 'Bulletins', description: 'Consulter les relevés et résultats publiés.', icon: FileText },
        { tab: 'MESSAGES', title: 'Communications', description: 'Échanger avec les membres autorisés.', icon: MessageSquare },
      ],
    },
    ELEVE: {
      title: 'Mon parcours scolaire',
      description: 'Retrouvez les cours, les devoirs, les résultats et les informations de votre scolarité.',
      actions: [
        { tab: 'ANALYTICS', title: 'Mes statistiques scolaires', description: 'Suivre ma présence et mes résultats publiés.', icon: Activity },
        { tab: 'COURSES', title: 'Mes cours et devoirs', description: 'Consulter les ressources et travaux disponibles.', icon: BookOpen },
        { tab: 'TIMETABLE', title: 'Mon emploi du temps', description: 'Voir les cours et les horaires publiés.', icon: CalendarDays },
        { tab: 'GRADES', title: 'Mes résultats', description: 'Consulter les notes rendues accessibles.', icon: Award },
        { tab: 'BULLETINS', title: 'Mes bulletins', description: 'Accéder aux bulletins publiés.', icon: FileText },
        { tab: 'ATTENDANCE', title: 'Mes présences', description: 'Consulter le suivi de présence disponible.', icon: ClipboardCheck },
        { tab: 'MESSAGES', title: 'Mes messages', description: 'Consulter les communications de l’établissement.', icon: MessageSquare },
      ],
    },
    PARENT: {
      title: 'Suivi de la scolarité familiale',
      description: 'Accédez aux informations scolaires des enfants qui vous sont rattachés.',
      actions: [
        { tab: 'ANALYTICS', title: 'Statistiques de mes enfants', description: 'Suivre les présences et les résultats publiés des enfants liés.', icon: Activity },
        { tab: 'ATTENDANCE', title: 'Suivi des présences', description: 'Consulter les absences et présences accessibles.', icon: ClipboardCheck },
        { tab: 'GRADES', title: 'Résultats scolaires', description: 'Suivre les notes publiées des enfants liés.', icon: Award },
        { tab: 'BULLETINS', title: 'Bulletins scolaires', description: 'Consulter les bulletins disponibles.', icon: FileText },
        { tab: 'TIMETABLE', title: 'Emploi du temps', description: 'Voir les horaires communiqués par l’école.', icon: CalendarDays },
        { tab: 'FINANCE', title: 'Frais de scolarité', description: 'Consulter les factures et paiements autorisés.', icon: Wallet },
        { tab: 'MESSAGES', title: 'Contacter l’établissement', description: 'Échanger avec les interlocuteurs autorisés.', icon: MessageSquare },
      ],
    },
  },
  ht: {
    DIRECTION: {
      title: 'Jesyon etablisman an',
      description: 'Apèsi sou aktivite lekòl la ak zouti administrasyon yo.',
      actions: [
        { tab: 'PERSONNEL', title: 'Pèsonèl ak pwofesè', description: 'Dosye, afektasyon ak swivi ekip la.', icon: Users },
        { tab: 'CLASSES_SUBJECTS', title: 'Klas ak matyè', description: 'Òganizasyon pedagojik lekòl la.', icon: GraduationCap },
        { tab: 'ATTENDANCE', title: 'Prezans', description: 'Swiv apèl nan klas yo.', icon: ClipboardCheck },
        { tab: 'GRADES', title: 'Nòt ak egzamen', description: 'Swiv evalyasyon ak rezilta yo.', icon: Award },
        { tab: 'ANALYTICS', title: 'Analiz akademik', description: 'Analize prezans ak rezilta yo selon peryòd, klas ak matyè.', icon: Activity },
        { tab: 'FINANCE', title: 'Finans lekòl la', description: 'Aksede kès ak operasyon finansye yo.', icon: Wallet },
        { tab: 'AUDIT', title: 'Jounal odit', description: 'Konsilte operasyon ki anrejistre yo.', icon: Activity },
      ],
    },
    ADMINISTRATION: {
      title: 'Espas Administrasyon',
      description: 'Jesyon dosye elèv, admisyon ak operasyon administratif chak jou.',
      actions: [
        { tab: 'ANALYTICS', title: 'Endikatè administratif ak lekòl', description: 'Swiv admisyon, kantite elèv ak tandans lekòl ki otorize yo.', icon: Activity },
        { tab: 'STUDENTS', title: 'Dosye elèv yo', description: 'Konsilte epi trete dosye lekòl ki otorize yo.', icon: GraduationCap },
        { tab: 'GUARDIANS', title: 'Paran ak responsab', description: 'Jere lyen ant fanmi yo ak elèv yo.', icon: Users },
        { tab: 'DOCUMENTS', title: 'Dokiman lekòl', description: 'Jere dosye, sètifika ak dokiman lekòl la.', icon: FileText },
        { tab: 'OPERATIONS', title: 'Admisyon ak operasyon', description: 'Trete admisyon ak operasyon administratif yo.', icon: ClipboardCheck },
        { tab: 'MESSAGES', title: 'Kominikasyon', description: 'Kominike ak moun ki otorize yo.', icon: MessageSquare },
      ],
    },
    COMPTABILITE: {
      title: 'Espas Kontablite ak Finans',
      description: 'Jesyon fakti, peman, resi ak swivi kontablite.',
      actions: [
        { tab: 'FINANCE', title: 'Jesyon finansye', description: 'Aksede operasyon kès ak fakti ou gen dwa jere yo.', icon: Wallet },
        { tab: 'MESSAGES', title: 'Kominikasyon', description: 'Kominike ak direksyon ak fanmi ki otorize yo.', icon: MessageSquare },
      ],
    },
    RH: {
      title: 'Espas Resous Imèn',
      description: 'Swivi dosye pèsonèl, kontra, konje ak salè selon otorizasyon ou.',
      actions: [
        { tab: 'OPERATIONS', title: 'Jesyon RH', description: 'Konsilte epi trete operasyon RH ki otorize yo.', icon: Users },
        { tab: 'MESSAGES', title: 'Kominikasyon', description: 'Kominike ak moun ki otorize yo.', icon: MessageSquare },
      ],
    },
    SERVICES_SCOLAIRES: {
      title: 'Espas Sèvis Lekòl',
      description: 'Kowòdone sèvis lekòl la epi suiv operasyon chak jou yo.',
      actions: [
        { tab: 'OPERATIONS', title: 'Sèvis etablisman an', description: 'Jere sèvis ki otorize yo: internat, enfimyè, bibliyotèk, transpò, kantin, stok ak antretyen.', icon: Building2 },
        { tab: 'MESSAGES', title: 'Kominikasyon', description: 'Kominike ak moun ki otorize yo.', icon: MessageSquare },
      ],
    },
    PROFESSEUR: {
      title: 'Espas pedagojik',
      description: 'Zouti pou kou, swivi klas ak evalyasyon ou yo.',
      actions: [
        { tab: 'ANALYTICS', title: 'Estatistik pedagojik mwen', description: 'Swiv prezans ak rezilta klas mwen gen dwa suiv yo.', icon: Activity },
        { tab: 'TIMETABLE', title: 'Orè mwen', description: 'Konsilte orè ak sesyon ki prevwa yo.', icon: CalendarDays },
        { tab: 'ATTENDANCE', title: 'Fè apèl', description: 'Anrejistre prezans nan klas ou gen dwa antre ladan yo.', icon: ClipboardCheck },
        { tab: 'COURSES', title: 'Kou ak devwa', description: 'Prepare kontni epi suiv travay yo.', icon: BookOpen },
        { tab: 'GRADES', title: 'Antre nòt', description: 'Antre epi konsilte evalyasyon ki otorize yo.', icon: Award },
        { tab: 'BULLETINS', title: 'Bilten', description: 'Konsilte rezilta ki pibliye yo.', icon: FileText },
        { tab: 'MESSAGES', title: 'Mesaj', description: 'Kominike ak moun ou gen otorizasyon pale ak yo.', icon: MessageSquare },
      ],
    },
    ELEVE: {
      title: 'Chemen lekòl mwen',
      description: 'Jwenn kou, devwa, rezilta ak enfòmasyon sou etid ou.',
      actions: [
        { tab: 'ANALYTICS', title: 'Estatistik lekòl mwen', description: 'Swiv prezans mwen ak rezilta ki pibliye yo.', icon: Activity },
        { tab: 'COURSES', title: 'Kou ak devwa mwen', description: 'Konsilte resous ak travay ki disponib yo.', icon: BookOpen },
        { tab: 'TIMETABLE', title: 'Orè mwen', description: 'Gade kou ak lè yo pibliye yo.', icon: CalendarDays },
        { tab: 'GRADES', title: 'Rezilta mwen', description: 'Konsilte nòt ki disponib yo.', icon: Award },
        { tab: 'BULLETINS', title: 'Bilten mwen', description: 'Aksede bilten ki pibliye yo.', icon: FileText },
        { tab: 'ATTENDANCE', title: 'Prezans mwen', description: 'Konsilte swivi prezans ki disponib la.', icon: ClipboardCheck },
        { tab: 'MESSAGES', title: 'Mesaj mwen', description: 'Konsilte mesaj lekòl la voye yo.', icon: MessageSquare },
      ],
    },
    PARENT: {
      title: 'Swivi lekòl fanmi an',
      description: 'Aksede enfòmasyon lekòl timoun ki asosye ak kont ou.',
      actions: [
        { tab: 'ANALYTICS', title: 'Estatistik pitit mwen yo', description: 'Swiv prezans ak rezilta ki pibliye pou timoun ki asosye yo.', icon: Activity },
        { tab: 'ATTENDANCE', title: 'Swivi prezans', description: 'Konsilte absans ak prezans ki disponib yo.', icon: ClipboardCheck },
        { tab: 'GRADES', title: 'Rezilta lekòl', description: 'Swiv nòt timoun ki asosye yo.', icon: Award },
        { tab: 'BULLETINS', title: 'Bilten lekòl', description: 'Konsilte bilten ki disponib yo.', icon: FileText },
        { tab: 'TIMETABLE', title: 'Orè lekòl', description: 'Gade orè lekòl la kominike yo.', icon: CalendarDays },
        { tab: 'FINANCE', title: 'Frè lekòl', description: 'Konsilte fakti ak peman ou gen dwa wè yo.', icon: Wallet },
        { tab: 'MESSAGES', title: 'Kontakte lekòl la', description: 'Kominike ak moun ki otorize yo.', icon: MessageSquare },
      ],
    },
  },
} as const;

const labels = {
  fr: {
    students: 'Élèves inscrits', teachers: 'Enseignants', classes: 'Classes actives',
    invoices: 'Factures', payments: 'Paiements', cashBalance: 'Solde des caisses',
    registerOpen: 'Caisse ouverte', registerClosed: 'Aucune caisse ouverte', noData: 'Donnée non disponible',
  },
  ht: {
    students: 'Elèv ki enskri', teachers: 'Pwofesè', classes: 'Klas aktif',
    invoices: 'Fakti', payments: 'Peman', cashBalance: 'Balans kès yo',
    registerOpen: 'Kès ouvè', registerClosed: 'Pa gen kès ki ouvè', noData: 'Done pa disponib',
  },
};

export const RoleOverview: React.FC<Props> = ({ role, name, organizationName, stats, onNavigate, language }) => {
  const content = copy[language][role];
  const words = labels[language];
  const [academicAnalytics, setAcademicAnalytics] = useState<any>(null);
  const [academicAnalyticsLoading, setAcademicAnalyticsLoading] = useState(false);
  const [academicAnalyticsError, setAcademicAnalyticsError] = useState(false);
  const canViewAcademicAnalytics = ['DIRECTION', 'ADMINISTRATION', 'PROFESSEUR', 'ELEVE', 'PARENT'].includes(role);

  useEffect(() => {
    let active = true;
    if (!canViewAcademicAnalytics) {
      setAcademicAnalytics(null);
      setAcademicAnalyticsError(false);
      return () => { active = false; };
    }
    setAcademicAnalyticsLoading(true);
    setAcademicAnalyticsError(false);
    apiFetch<any>('/dashboard/analytics')
      .then((data) => { if (active) setAcademicAnalytics(data); })
      .catch(() => { if (active) setAcademicAnalyticsError(true); })
      .finally(() => { if (active) setAcademicAnalyticsLoading(false); });
    return () => { active = false; };
  }, [role, canViewAcademicAnalytics]);

  return (
    <section className="n10-overview mx-auto w-full max-w-[1440px]" aria-labelledby="role-overview-title">
      <header className="n10-overview-hero">
        <div className="n10-overview-hero-copy">
          <p className="n10-overview-eyebrow"><span className="n10-overview-status" />{organizationName || 'SCHOOL HAÏT'}</p>
          <p className="n10-overview-greeting">{language === 'fr' ? 'Bonjour' : 'Bonjou'}, {name}</p>
          <h2 id="role-overview-title" className="n10-overview-title">{content.title}</h2>
          <p className="n10-overview-description">{content.description}</p>
        </div>
        <div className="n10-overview-hero-aside" aria-hidden="true">
          <span className="n10-overview-aside-label">{language === 'fr' ? 'ESPACE PERSONNEL' : 'ESPAS PÈSONÈL'}</span>
          <span className="n10-overview-aside-mark">SH</span>
          <span className="n10-overview-aside-rule" />
          <span className="n10-overview-aside-caption">{language === 'fr' ? 'Gestion scolaire' : 'Jesyon lekòl'}</span>
        </div>
      </header>

      {stats && (
        <section className="n10-overview-metrics" aria-label={language === 'fr' ? 'Indicateurs de votre espace' : 'Endikatè espas ou'}>
          {[
            ...(role === 'DIRECTION' ? [
              { label: words.students, value: stats?.studentsCount, index: '01' },
              { label: words.teachers, value: stats?.teachersCount, index: '02' },
              { label: words.classes, value: stats?.classesCount, index: '03' },
            ] : []),
            ...(role === 'ADMINISTRATION' ? [
              { label: language === 'fr' ? 'Admissions en attente' : 'Admisyon an atant', value: stats?.pendingAdmissionsCount, index: '04' },
              { label: language === 'fr' ? 'Documents enregistrés' : 'Dokiman anrejistre', value: stats?.documentsCount, index: '05' },
            ] : []),
            ...(role === 'RH' ? [
              { label: language === 'fr' ? 'Personnel enregistré' : 'Pèsonèl anrejistre', value: stats?.employeesCount, index: '04' },
              { label: language === 'fr' ? 'Personnel actif' : 'Pèsonèl aktif', value: stats?.activeEmployeesCount, index: '05' },
              { label: language === 'fr' ? 'Congés en attente' : 'Konje an atant', value: stats?.pendingLeavesCount, index: '06' },
            ] : []),
            ...(role === 'SERVICES_SCOLAIRES' ? [
              { label: language === 'fr' ? 'Stocks sous seuil' : 'Estòk anba limit', value: stats?.lowStockItemsCount, index: '04' },
              { label: language === 'fr' ? 'Maintenances ouvertes' : 'Antretyen ouvè', value: stats?.openMaintenanceCount, index: '05' },
              { label: language === 'fr' ? 'Affectations transport actives' : 'Atribisyon transpò aktif', value: stats?.activeTransportAssignmentsCount, index: '06' },
              { label: language === 'fr' ? 'Prêts bibliothèque en retard' : 'Liv bibliyotèk an reta', value: stats?.overdueLibraryLoansCount, index: '07' },
            ] : []),
            ...(role === 'COMPTABILITE' || role === 'DIRECTION' ? [
              { label: words.invoices, value: stats?.invoicesCount, index: '08' },
              { label: words.payments, value: stats?.paymentsCount, index: '09' },
              { label: words.cashBalance, value: stats?.totalCashBalance, index: '10' },
              { label: language === 'fr' ? 'État de la caisse' : 'Eta kès la', value: stats?.hasOpenRegister === undefined ? undefined : (stats.hasOpenRegister ? words.registerOpen : words.registerClosed), index: '11' },
            ] : []),
          ].map((metric) => (
            <article key={metric.label} className="n10-overview-metric">
              <span className="n10-overview-metric-index">{metric.index}</span>
              <p className="n10-overview-metric-label">{metric.label}</p>
              <p className="n10-overview-metric-value">{typeof metric.value === 'number' ? <AnimatedCounter value={metric.value} /> : (typeof metric.value === 'string' && metric.value.length > 0 ? metric.value : words.noData)}</p>
            </article>
          ))}
        </section>
      )}

      {stats?.dashboardCharts?.length ? (
        <section className="mt-6 space-y-3" aria-labelledby="overview-operational-charts-title">
          <div>
            <p className="n10-overview-section-kicker">{language === 'fr' ? 'INDICATEURS OPÉRATIONNELS' : 'ENDIKATÈ OPERASYONÈL'}</p>
            <h3 id="overview-operational-charts-title" className="text-base font-semibold">{language === 'fr' ? 'Répartition des activités' : 'Reypartisyon aktivite yo'}</h3>
            <p className="text-xs text-[var(--sh-muted)]">{language === 'fr' ? 'Agrégats issus des enregistrements de votre établissement.' : 'Done total yo soti nan anrejistreman etablisman ou.'}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {stats.dashboardCharts.map((chart) => {
              const max = Math.max(1, ...chart.points.map((point) => point.value));
              const total = chart.points.reduce((sum, point) => sum + point.value, 0);
              const title = ({
                invoiceStatus: language === 'fr' ? 'Factures par statut' : 'Fakti selon estati',
                admissionStatus: language === 'fr' ? 'Admissions par statut' : 'Admisyon selon estati',
                payrollStatus: language === 'fr' ? 'Paie par statut' : 'Peman salè selon estati',
                leaveStatus: language === 'fr' ? 'Congés par statut' : 'Konje selon estati',
                maintenanceStatus: language === 'fr' ? 'Maintenance par statut' : 'Antretyen selon estati',
                inventoryStatus: language === 'fr' ? 'État des stocks' : 'Eta estòk yo',
              } as Record<string, string>)[chart.key] || chart.key;
              return <article key={chart.key} className="rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)] p-4">
                <div className="mb-4 flex items-center justify-between gap-2"><h4 className="text-sm font-semibold">{title}</h4><span className="text-xs font-bold tabular-nums text-[var(--sh-muted)]">{total.toLocaleString(language === 'ht' ? 'ht-HT' : 'fr-FR')}</span></div>
                {chart.points.length ? <div className="space-y-3">{chart.points.map((point) => <div key={point.label}>
                  <div className="mb-1 flex justify-between gap-3 text-xs"><span className="break-words text-[var(--sh-muted)]">{point.label}</span><strong className="tabular-nums">{point.value.toLocaleString(language === 'ht' ? 'ht-HT' : 'fr-FR')}</strong></div>
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--sh-border)]"><div className="h-full rounded-full bg-[#27B765] transition-[width] duration-700 ease-out" style={{ width: Math.max(0, Math.min(100, point.value / max * 100)) + '%' }} /></div>
                </div>)}</div> : <p className="py-5 text-center text-xs text-[var(--sh-muted)]">{language === 'fr' ? 'Aucune donnée disponible.' : 'Pa gen done ki disponib.'}</p>}
              </article>;
            })}
          </div>
        </section>
      ) : null}

      {canViewAcademicAnalytics && (
        <section className="mt-6 space-y-3" aria-labelledby="overview-analytics-title">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="n10-overview-section-kicker">{language === 'fr' ? 'DONNÉES SCOLAIRES' : 'DONE LEKÒL'}</p>
              <h3 id="overview-analytics-title" className="text-base font-semibold">{language === 'fr' ? 'Évolution de la scolarité' : 'Evolisyon lekòl la'}</h3>
              <p className="text-xs text-[var(--sh-muted)]">{language === 'fr' ? 'Graphiques calculés à partir des données auxquelles votre compte a accès.' : 'Grafik yo kalkile apati done kont ou gen dwa wè yo.'}</p>
            </div>
            <button type="button" onClick={() => onNavigate('ANALYTICS')} className="min-h-10 rounded-lg border border-[var(--sh-border)] px-3 text-xs font-semibold">
              {language === 'fr' ? 'Voir les analyses' : 'Gade analiz yo'}
            </button>
          </div>
          {academicAnalyticsLoading && <p className="py-5 text-sm text-[var(--sh-muted)]">{language === 'fr' ? 'Chargement des statistiques…' : 'Ap chaje estatistik yo…'}</p>}
          {!academicAnalyticsLoading && academicAnalyticsError && <p role="status" className="rounded-lg border border-[var(--sh-border)] p-4 text-sm text-[var(--sh-muted)]">{language === 'fr' ? 'Les statistiques ne sont pas disponibles pour le moment.' : 'Estatistik yo pa disponib kounye a.'}</p>}
          {!academicAnalyticsLoading && academicAnalytics && (
            <AnalyticsCharts
              attendance={academicAnalytics.trends?.attendance || []}
              grades={academicAnalytics.trends?.grades || []}
              totals={{
                present: academicAnalytics.attendance?.present || 0,
                absent: academicAnalytics.attendance?.absent || 0,
                late: academicAnalytics.attendance?.late || 0,
                excused: academicAnalytics.attendance?.excused || 0,
              }}
              language={language}
            />
          )}
        </section>
      )}

      <section aria-labelledby="overview-actions-title" className="n10-overview-workspace">
        <div className="n10-overview-section-heading">
          <div>
            <p className="n10-overview-section-kicker">{language === 'fr' ? 'VOTRE ENVIRONNEMENT' : 'ANVIWÒNMAN OU'}</p>
            <h3 id="overview-actions-title">{language === 'fr' ? 'Accès rapide aux outils' : 'Aksè rapid ak zouti yo'}</h3>
            <p>{language === 'fr' ? 'Retrouvez les fonctions essentielles de votre espace.' : 'Jwenn fonksyon esansyèl nan espas ou.'}</p>
          </div>
          <div className="n10-overview-count"><strong>{String(content.actions.length).padStart(2, '0')}</strong><span>{language === 'fr' ? 'rubriques' : 'seksyon'}</span></div>
        </div>
        <AnimatedList className="n10-overview-actions">
          {content.actions.map((action: Action, index: number) => {
            const Icon = action.icon;
            return (
              <button key={action.tab} type="button" onClick={() => onNavigate(action.tab)} className="n10-overview-action">
                <span className="n10-overview-action-index">{String(index + 1).padStart(2, '0')}</span>
                <span className="n10-overview-action-icon"><Icon size={21} strokeWidth={1.8} aria-hidden="true" /></span>
                <span className="n10-overview-action-copy"><strong>{action.title}</strong><span>{action.description}</span></span>
                <span className="n10-overview-action-arrow" aria-hidden="true">↗</span>
              </button>
            );
          })}
        </AnimatedList>
      </section>
    </section>
  );
};

export default RoleOverview;
