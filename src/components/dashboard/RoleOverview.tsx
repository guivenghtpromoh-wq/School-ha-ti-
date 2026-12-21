import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity, Award, BookOpen, Building2, CalendarDays, ClipboardCheck, FileText, GraduationCap, MessageSquare,
  Users, Wallet, Wrench, Package, Bus, Library, HeartPulse, UserPlus, Receipt, Landmark, ShieldCheck,
  Sparkles, RefreshCw, Clock3, CircleDollarSign, Baby, BriefcaseBusiness, ArrowRight,
} from 'lucide-react';
import { apiFetch } from '../../api/client';
import {
  AreaChart, BarList, DonutChart, Gauge, KpiCard, LinkAction, Panel, Pipeline, StackedBar,
  BRAND, BRAND_DEEP, DANGER, GOLD, formatCompact, formatNumber, type KpiTone, type Segment,
} from './charts';

type SchoolRole = 'DIRECTION' | 'ADMINISTRATION' | 'COMPTABILITE' | 'RH' | 'SERVICES_SCOLAIRES' | 'PROFESSEUR' | 'ELEVE' | 'PARENT';
type DashboardStats = Record<string, number | string | boolean | undefined>;
type Series = Array<{ month: string; value: number }>;
type Insights = {
  studentsByGender?: Record<string, number>;
  studentsByStatus?: Record<string, number>;
  classOccupancy?: Array<{ name: string; students: number; capacity: number }>;
  unassignedStudents?: number;
  admissionsByStatus?: Record<string, number>;
  attendanceLast30Days?: Record<string, number>;
  finance?: { invoicesByStatus: Record<string, { count: number; amount: number; balance: number }>; totalBilled: number; totalOutstanding: number; totalCollected: number; collectionsByMonth: Series; currency: string };
  leavesByStatus?: Record<string, number>;
  leavesByType?: Record<string, number>;
  leavesByMonth?: Series;
  employeesCount?: number;
  maintenanceByStatus?: Record<string, number>;
  maintenanceByPriority?: Record<string, number>;
  maintenanceByMonth?: Series;
  sessionsByMonth?: Series;
  gradesBySubject?: Array<{ subject: string; average: number; count: number }>;
  familyBalance?: { outstanding: number; invoicesByStatus: Record<string, number>; currency: string };
};
type Props = {
  role: SchoolRole;
  name: string;
  organizationName?: string;
  stats: DashboardStats | null;
  onNavigate: (tab: string) => void;
  language: 'fr' | 'ht';
  availableTabs?: string[];
};

/* ------------------------------ Label dictionaries ------------------------------ */

const ATTENDANCE: Record<string, { label: string; color: string }> = {
  PRESENT: { label: 'Présents', color: '#18A66A' },
  RETARD: { label: 'Retards', color: '#D9B64B' },
  EXCUSE: { label: 'Excusés', color: '#7CD6A6' },
  ABSENT: { label: 'Absents', color: '#EF4444' },
};
const ADMISSION_STEPS: Array<[string, string, string]> = [
  ['PENDING', 'Reçues', '#9BA59F'], ['UNDER_REVIEW', 'En examen', '#0B3D2E'], ['ACCEPTED', 'Acceptées', '#18A66A'], ['ENROLLED', 'Inscrites', '#087C4B'], ['REJECTED', 'Refusées', '#EF4444'],
];
const INVOICE: Record<string, { label: string; color: string }> = {
  PAID: { label: 'Soldées', color: '#18A66A' }, PARTIAL: { label: 'Partielles', color: '#D9B64B' }, PENDING: { label: 'En attente', color: '#EF4444' },
};
const STUDENT_STATUS: Record<string, string> = { ENROLLED: 'Inscrits', ACTIVE: 'Actifs', SUSPENDED: 'Suspendus', TRANSFERRED: 'Transférés', GRADUATED: 'Diplômés', ARCHIVED: 'Archivés' };
const LEAVE_STATUS: Record<string, { label: string; color: string }> = { PENDING: { label: 'En attente', color: '#D9B64B' }, APPROVED: { label: 'Approuvés', color: '#18A66A' }, REJECTED: { label: 'Refusés', color: '#EF4444' } };
const LEAVE_TYPE: Record<string, string> = { ANNUAL: 'Congé annuel', SICK: 'Maladie', MATERNITY: 'Maternité', SPECIAL: 'Spécial' };
const TICKET_STATUS: Record<string, { label: string; color: string }> = {
  PENDING: { label: 'En attente', color: '#9BA59F' }, IN_PROGRESS: { label: 'En cours', color: '#0B3D2E' }, SUSPENDED: { label: 'Suspendus', color: '#D9B64B' }, COMPLETED: { label: 'Terminés', color: '#18A66A' }, CANCELLED: { label: 'Annulés', color: '#69766F' },
};
const PRIORITY: Record<string, { label: string; color: string }> = { URGENT: { label: 'Urgente', color: '#EF4444' }, HIGH: { label: 'Haute', color: '#D9B64B' }, MEDIUM: { label: 'Moyenne', color: '#0B3D2E' }, LOW: { label: 'Basse', color: '#9BA59F' } };

const toSegments = (record: Record<string, number> | undefined, dict: Record<string, { label: string; color: string } | string>): Segment[] =>
  Object.entries(record || {}).map(([key, value]) => {
    const d = dict[key];
    return { key, value, label: typeof d === 'string' ? d : d?.label || key, color: typeof d === 'string' ? undefined : d?.color };
  }).sort((a, b) => b.value - a.value);

const attendanceRate = (record?: Record<string, number>) => {
  if (!record) return null;
  const total = Object.values(record).reduce((s, v) => s + v, 0);
  if (!total) return null;
  return (((record.PRESENT || 0) + (record.RETARD || 0)) / total) * 100;
};

const num = (stats: DashboardStats | null, key: string) => (stats && typeof stats[key] === 'number' ? (stats[key] as number) : null);
const show = (v: number | null) => (v === null ? '—' : formatNumber(v));
const htg = (v: number) => formatCompact(v) + ' G';

/* ---------------------------------- Role meta ---------------------------------- */

const ROLE_META: Record<SchoolRole, { title: string; subtitle: string; label: string; gradient: string }> = {
  DIRECTION: { label: 'Direction', title: 'Centre de pilotage', subtitle: 'Effectifs, pédagogie, finances et vie scolaire réunis en un seul tableau de bord.', gradient: 'from-[#071C15] via-[#0B3D2E] to-[#087C4B]' },
  ADMINISTRATION: { label: 'Administration', title: 'Espace administratif', subtitle: 'Dossiers élèves, admissions, familles et documents de l’établissement.', gradient: 'from-[#071C15] via-[#0B3D2E] to-[#087C4B]' },
  COMPTABILITE: { label: 'Comptabilité', title: 'Pilotage financier', subtitle: 'Facturation, encaissements, caisses et recouvrement des frais scolaires.', gradient: 'from-[#071C15] via-[#0B3D2E] to-[#087C4B]' },
  RH: { label: 'Ressources humaines', title: 'Pilotage RH', subtitle: 'Dossiers du personnel, contrats, congés et paie.', gradient: 'from-[#071C15] via-[#0B3D2E] to-[#087C4B]' },
  SERVICES_SCOLAIRES: { label: 'Services scolaires', title: 'Opérations & services', subtitle: 'Bibliothèque, transport, maintenance et inventaire de l’établissement.', gradient: 'from-[#071C15] via-[#0B3D2E] to-[#087C4B]' },
  PROFESSEUR: { label: 'Enseignant', title: 'Mon espace pédagogique', subtitle: 'Vos classes, cours, devoirs, présences et évaluations.', gradient: 'from-[#071C15] via-[#0B3D2E] to-[#087C4B]' },
  ELEVE: { label: 'Élève', title: 'Mon parcours scolaire', subtitle: 'Cours, devoirs, résultats et assiduité au même endroit.', gradient: 'from-[#071C15] via-[#0B3D2E] to-[#087C4B]' },
  PARENT: { label: 'Parent', title: 'Suivi de la scolarité', subtitle: 'Résultats, présences et frais de scolarité de vos enfants.', gradient: 'from-[#071C15] via-[#0B3D2E] to-[#087C4B]' },
};

type QuickAction = { tab: string; label: string; icon: React.ElementType };
const QUICK: Record<SchoolRole, QuickAction[]> = {
  DIRECTION: [
    { tab: 'STUDENTS', label: 'Inscrire un élève', icon: UserPlus }, { tab: 'ATTENDANCE', label: 'Présences', icon: ClipboardCheck },
    { tab: 'GRADES', label: 'Notes & examens', icon: Award }, { tab: 'FINANCE', label: 'Caisse', icon: Wallet },
    { tab: 'PERSONNEL', label: 'Personnel', icon: Users }, { tab: 'AUDIT', label: 'Journal d’audit', icon: ShieldCheck },
  ],
  ADMINISTRATION: [
    { tab: 'STUDENTS', label: 'Dossiers élèves', icon: GraduationCap }, { tab: 'GUARDIANS', label: 'Parents & tuteurs', icon: Users },
    { tab: 'DOCUMENTS', label: 'Documents', icon: FileText }, { tab: 'OPERATIONS', label: 'Admissions', icon: ClipboardCheck },
  ],
  COMPTABILITE: [{ tab: 'FINANCE', label: 'Ouvrir la caisse', icon: Wallet }, { tab: 'FINANCE', label: 'Factures', icon: Receipt }, { tab: 'MESSAGES', label: 'Messages', icon: MessageSquare }],
  RH: [{ tab: 'OPERATIONS', label: 'Dossiers RH', icon: BriefcaseBusiness }, { tab: 'OPERATIONS', label: 'Congés', icon: CalendarDays }, { tab: 'MESSAGES', label: 'Messages', icon: MessageSquare }],
  SERVICES_SCOLAIRES: [{ tab: 'OPERATIONS', label: 'Maintenance', icon: Wrench }, { tab: 'OPERATIONS', label: 'Inventaire', icon: Package }, { tab: 'OPERATIONS', label: 'Transport', icon: Bus }, { tab: 'OPERATIONS', label: 'Bibliothèque', icon: Library }],
  PROFESSEUR: [
    { tab: 'ATTENDANCE', label: 'Faire l’appel', icon: ClipboardCheck }, { tab: 'GRADES', label: 'Saisir des notes', icon: Award },
    { tab: 'ASSIGNMENTS', label: 'Créer un devoir', icon: FileText }, { tab: 'TIMETABLE', label: 'Emploi du temps', icon: CalendarDays },
  ],
  ELEVE: [
    { tab: 'COURSES', label: 'Mes cours', icon: BookOpen }, { tab: 'ASSIGNMENTS', label: 'Mes devoirs', icon: FileText },
    { tab: 'GRADES', label: 'Mes notes', icon: Award }, { tab: 'TIMETABLE', label: 'Emploi du temps', icon: CalendarDays },
  ],
  PARENT: [
    { tab: 'GRADES', label: 'Résultats', icon: Award }, { tab: 'ATTENDANCE', label: 'Présences', icon: ClipboardCheck },
    { tab: 'BULLETINS', label: 'Bulletins', icon: FileText }, { tab: 'FINANCE', label: 'Frais scolaires', icon: Wallet },
  ],
};

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
};

/* ------------------------------------ View ------------------------------------ */

export const RoleOverview: React.FC<Props> = ({ role, name, organizationName, stats, onNavigate, availableTabs, language }) => {
  const L = (fr: string, ht: string) => (language === 'ht' ? ht : fr);
  const [insights, setInsights] = useState<Insights | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true); setFailed(false);
    apiFetch<Insights>('/dashboard/insights')
      .then((data) => { if (!cancelled) setInsights(data || {}); })
      .catch(() => { if (!cancelled) { setInsights({}); setFailed(true); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [role, refreshKey]);

  const can = (tab: string) => !availableTabs || availableTabs.includes(tab);
  const go = (tab: string) => () => { if (can(tab)) onNavigate(tab); };
  const goIf = (tab: string) => (can(tab) ? go(tab) : undefined);
  const meta = ROLE_META[role];
  const first = (name || '').trim().split(/\s+/)[0];
  const today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const quick = QUICK[role].filter((q) => can(q.tab));
  const presence = attendanceRate(insights?.attendanceLast30Days);
  const attSegments = toSegments(insights?.attendanceLast30Days, ATTENDANCE);
  const attTotal = attSegments.reduce((s, x) => s + x.value, 0);

  /* ----------------------------- KPI definitions ----------------------------- */
  type K = { label: string; value: React.ReactNode; hint?: string; icon: React.ElementType; tone: KpiTone; tab?: string; badge?: { text: string; tone?: KpiTone }; spark?: number[] };
  const kpis: K[] = useMemo(() => {
    const f = insights?.finance;
    const collectionRate = f && f.totalBilled > 0 ? (f.totalCollected / f.totalBilled) * 100 : null;
    const occupancy = insights?.classOccupancy || [];
    const seats = occupancy.reduce((s, c) => s + c.capacity, 0);
    const seated = occupancy.reduce((s, c) => s + c.students, 0);
    const pendingAdmissions = (insights?.admissionsByStatus?.PENDING || 0) + (insights?.admissionsByStatus?.UNDER_REVIEW || 0);
    const presenceBadge = presence === null ? undefined : { text: `${formatNumber(presence, 1)}% présence`, tone: (presence >= 85 ? 'emerald' : presence >= 65 ? 'amber' : 'rose') as KpiTone };
    switch (role) {
      case 'DIRECTION':
        return [
          { label: 'Élèves inscrits', value: show(num(stats, 'studentsCount')), hint: insights?.unassignedStudents ? `${insights.unassignedStudents} sans classe affectée` : 'Effectif total de l’établissement', icon: GraduationCap, tone: 'emerald', tab: 'STUDENTS', badge: presenceBadge },
          { label: 'Enseignants', value: show(num(stats, 'teachersCount')), hint: 'Équipe pédagogique', icon: Users, tone: 'blue', tab: 'PERSONNEL' },
          { label: 'Classes actives', value: show(num(stats, 'classesCount')), hint: seats ? `Taux de remplissage ${formatNumber((seated / seats) * 100, 0)}%` : 'Groupes scolaires', icon: Building2, tone: 'violet', tab: 'CLASSES_SUBJECTS' },
          { label: 'Encaissé', value: f ? htg(f.totalCollected) : '—', hint: collectionRate === null ? 'Aucune facture émise' : `Recouvrement ${formatNumber(collectionRate, 1)}%`, icon: CircleDollarSign, tone: 'amber', tab: 'FINANCE', spark: f?.collectionsByMonth.map((m) => m.value) },
        ];
      case 'ADMINISTRATION':
        return [
          { label: 'Élèves inscrits', value: show(num(stats, 'studentsCount')), hint: 'Dossiers scolaires', icon: GraduationCap, tone: 'emerald', tab: 'STUDENTS', badge: presenceBadge },
          { label: 'Admissions à traiter', value: formatNumber(pendingAdmissions), hint: `${show(num(stats, 'admissionsCount'))} demandes au total`, icon: ClipboardCheck, tone: 'amber', tab: 'OPERATIONS' },
          { label: 'Classes', value: show(num(stats, 'classesCount')), hint: seats ? `${formatNumber(Math.max(0, seats - seated))} places disponibles` : 'Classes enregistrées', icon: Building2, tone: 'violet' },
          { label: 'Enseignants', value: show(num(stats, 'teachersCount')), hint: 'Personnel enseignant', icon: Users, tone: 'blue' },
        ];
      case 'COMPTABILITE':
        return [
          { label: 'Montant facturé', value: f ? htg(f.totalBilled) : '—', hint: `${show(num(stats, 'invoicesCount'))} factures`, icon: Receipt, tone: 'blue', tab: 'FINANCE' },
          { label: 'Encaissé', value: f ? htg(f.totalCollected) : '—', hint: collectionRate === null ? '—' : `Recouvrement ${formatNumber(collectionRate, 1)}%`, icon: CircleDollarSign, tone: 'emerald', tab: 'FINANCE', spark: f?.collectionsByMonth.map((m) => m.value) },
          { label: 'Reste à recouvrer', value: f ? htg(f.totalOutstanding) : '—', hint: 'Soldes des factures ouvertes', icon: Landmark, tone: 'rose', tab: 'FINANCE' },
          { label: 'Solde des caisses', value: stats?.totalCashBalance ? htg(Number(stats.totalCashBalance)) : '—', hint: `${show(num(stats, 'openRegistersCount'))} caisse(s) ouverte(s)`, icon: Wallet, tone: 'amber', tab: 'FINANCE' },
        ];
      case 'RH':
        return [
          { label: 'Employés', value: show(num(stats, 'hrEmployeesCount')), hint: 'Dossiers du personnel', icon: Users, tone: 'violet', tab: 'OPERATIONS' },
          { label: 'Contrats', value: show(num(stats, 'hrContractsCount')), hint: 'Contrats enregistrés', icon: FileText, tone: 'blue', tab: 'OPERATIONS' },
          { label: 'Congés en attente', value: formatNumber(insights?.leavesByStatus?.PENDING || 0), hint: `${show(num(stats, 'hrLeavesCount'))} demandes au total`, icon: CalendarDays, tone: 'amber', tab: 'OPERATIONS', spark: insights?.leavesByMonth?.map((m) => m.value) },
          { label: 'Fiches de paie', value: show(num(stats, 'hrPayrollCount')), hint: 'Paies enregistrées', icon: Wallet, tone: 'emerald', tab: 'OPERATIONS' },
        ];
      case 'SERVICES_SCOLAIRES': {
        const open = Object.entries(insights?.maintenanceByStatus || {}).filter(([k]) => !['COMPLETED', 'CANCELLED'].includes(k)).reduce((s, [, v]) => s + v, 0);
        return [
          { label: 'Tickets ouverts', value: formatNumber(open), hint: `${show(num(stats, 'maintenanceTicketsCount'))} tickets au total`, icon: Wrench, tone: 'rose', tab: 'OPERATIONS', spark: insights?.maintenanceByMonth?.map((m) => m.value) },
          { label: 'Prêts bibliothèque', value: show(num(stats, 'libraryLoansCount')), hint: 'Opérations de prêt', icon: Library, tone: 'blue', tab: 'OPERATIONS' },
          { label: 'Transport', value: show(num(stats, 'transportAssignmentsCount')), hint: 'Élèves affectés', icon: Bus, tone: 'amber', tab: 'OPERATIONS' },
          { label: 'Articles en stock', value: show(num(stats, 'inventoryItemsCount')), hint: 'Références inventoriées', icon: Package, tone: 'emerald', tab: 'OPERATIONS' },
        ];
      }
      case 'PROFESSEUR':
        return [
          { label: 'Groupes suivis', value: show(num(stats, 'teacherClassesCount')), hint: 'Affectations pédagogiques', icon: GraduationCap, tone: 'emerald', tab: 'TIMETABLE' },
          { label: 'Cours', value: show(num(stats, 'teacherCoursesCount')), hint: 'Cours publiés', icon: BookOpen, tone: 'blue', tab: 'COURSES' },
          { label: 'Devoirs', value: show(num(stats, 'teacherAssignmentsCount')), hint: 'Travaux créés', icon: FileText, tone: 'violet', tab: 'ASSIGNMENTS' },
          { label: 'Appels effectués', value: show(num(stats, 'teacherAttendanceSessionsCount')), hint: 'Séances de présence', icon: ClipboardCheck, tone: 'amber', tab: 'ATTENDANCE', badge: presenceBadge, spark: insights?.sessionsByMonth?.map((m) => m.value) },
        ];
      case 'ELEVE': {
        const g = insights?.gradesBySubject || [];
        const avg = g.length ? g.reduce((s, x) => s + x.average * x.count, 0) / g.reduce((s, x) => s + x.count, 0) : null;
        return [
          { label: 'Moyenne générale', value: avg === null ? '—' : `${formatNumber(avg / 10, 2)}/10`, hint: 'Évaluations publiées', icon: Award, tone: 'emerald', tab: 'GRADES' },
          { label: 'Assiduité (30 j)', value: presence === null ? '—' : `${formatNumber(presence, 1)}%`, hint: `${formatNumber(attTotal)} pointages`, icon: ClipboardCheck, tone: 'blue', tab: 'ATTENDANCE' },
          { label: 'Devoirs remis', value: show(num(stats, 'assignmentSubmissionsCount')), hint: 'Travaux soumis', icon: FileText, tone: 'violet', tab: 'ASSIGNMENTS' },
          { label: 'Bulletins publiés', value: show(num(stats, 'reportCardsCount')), hint: 'Relevés accessibles', icon: BookOpen, tone: 'amber', tab: 'BULLETINS' },
        ];
      }
      case 'PARENT':
        return [
          { label: 'Enfants suivis', value: show(num(stats, 'childrenCount')), hint: 'Élèves liés au compte', icon: Baby, tone: 'rose' },
          { label: 'Assiduité (30 j)', value: presence === null ? '—' : `${formatNumber(presence, 1)}%`, hint: `${formatNumber(attTotal)} pointages`, icon: ClipboardCheck, tone: 'emerald', tab: 'ATTENDANCE' },
          { label: 'Bulletins publiés', value: show(num(stats, 'reportCardsCount')), hint: 'Bulletins accessibles', icon: FileText, tone: 'blue', tab: 'BULLETINS' },
          { label: 'Solde à régler', value: insights?.familyBalance ? htg(insights.familyBalance.outstanding) : '—', hint: 'Frais de scolarité', icon: Wallet, tone: 'amber', tab: 'FINANCE' },
        ];
    }
  }, [role, stats, insights, presence, attTotal]);

  /* ------------------------------- Chart panels ------------------------------ */
  const attendancePanel = (
    <Panel title="Assiduité — 30 derniers jours" subtitle={attTotal ? `${formatNumber(attTotal)} pointages enregistrés` : 'Présences, retards et absences'} action={can('ATTENDANCE') ? <LinkAction onClick={go('ATTENDANCE')}>Détails</LinkAction> : undefined}>
      <DonutChart segments={attSegments} centerLabel="Présence" centerValue={presence === null ? '—' : `${Math.round(presence)}%`} />
    </Panel>
  );

  const financePanel = insights?.finance && (
    <Panel className="lg:col-span-2" title="Encaissements mensuels" subtitle={`6 derniers mois · ${insights.finance.currency}`} action={can('FINANCE') ? <LinkAction onClick={go('FINANCE')}>Ouvrir la caisse</LinkAction> : undefined}>
      <AreaChart data={insights.finance.collectionsByMonth} valueFormatter={(v) => formatCompact(v)} />
    </Panel>
  );

  const invoicesPanel = insights?.finance && (
    <Panel title="État des factures" subtitle="Nombre de factures par statut">
      <DonutChart segments={Object.entries(insights.finance.invoicesByStatus).map(([k, v]) => ({ key: k, label: INVOICE[k]?.label || k, value: v.count, color: INVOICE[k]?.color }))} centerLabel="Factures" />
    </Panel>
  );

  const occupancyPanel = (
    <Panel title="Remplissage des classes" subtitle="Élèves inscrits / capacité" action={can('CLASSES_SUBJECTS') ? <LinkAction onClick={go('CLASSES_SUBJECTS')}>Classes</LinkAction> : undefined}>
      <BarList showCapacity items={(insights?.classOccupancy || []).map((c) => ({ label: c.name, value: c.students, max: c.capacity }))} />
    </Panel>
  );

  const genderPanel = (
    <Panel title="Profil des effectifs" subtitle="Répartition par genre et par statut">
      <StackedBar segments={[
        { key: 'F', label: 'Filles', value: insights?.studentsByGender?.F || 0, color: '#D9B64B' },
        { key: 'M', label: 'Garçons', value: insights?.studentsByGender?.M || 0, color: '#087C4B' },
      ]} />
      {insights?.studentsByStatus && Object.keys(insights.studentsByStatus).length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {Object.entries(insights.studentsByStatus).map(([k, v]) => <span key={k} className="rounded-full border border-[#E3EAE5] bg-white px-2.5 py-1 text-[11px] text-[#34443A]">{STUDENT_STATUS[k] || k} · <strong>{formatNumber(v)}</strong></span>)}
        </div>
      )}
    </Panel>
  );

  const admissionsPanel = (
    <Panel title="Pipeline des admissions" subtitle="Suivi des candidatures" action={can('OPERATIONS') ? <LinkAction onClick={go('OPERATIONS')}>Traiter</LinkAction> : undefined}>
      <Pipeline steps={ADMISSION_STEPS.map(([k, label, color]) => ({ key: k, label, color, value: insights?.admissionsByStatus?.[k] || 0 }))} />
    </Panel>
  );

  const recoveryPanel = insights?.finance && (
    <Panel title="Taux de recouvrement" subtitle="Encaissé / montant facturé">
      <Gauge value={insights.finance.totalBilled > 0 ? (insights.finance.totalCollected / insights.finance.totalBilled) * 100 : null} label="Recouvrement global" caption={`${htg(insights.finance.totalCollected)} encaissés sur ${htg(insights.finance.totalBilled)}`} />
    </Panel>
  );

  const gradesPanel = (
    <Panel className="lg:col-span-2" title="Résultats par matière" subtitle="Moyenne des évaluations publiées (sur 100)" action={can('GRADES') ? <LinkAction onClick={go('GRADES')}>Toutes les notes</LinkAction> : undefined}>
      <BarList items={(insights?.gradesBySubject || []).map((g) => ({ label: g.subject, value: g.average, max: 100, suffix: ' /100', color: g.average >= 70 ? '#18A66A' : g.average >= 50 ? '#D9B64B' : '#EF4444' }))} valueFormatter={(v) => formatNumber(v, 1)} />
    </Panel>
  );

  /* ------------------------------- À traiter ------------------------------- */
  type Todo = { level: 'urgent' | 'warn' | 'info'; text: string; detail?: string; tab?: string; action?: string };
  const todos: Todo[] = [];
  if (insights) {
    const over = (insights.classOccupancy || []).filter((c) => c.capacity > 0 && c.students > c.capacity);
    const is = (...r: string[]) => r.includes(role);
    const pl = (n: number) => (n > 1 ? 's' : '');
    if (is('DIRECTION', 'ADMINISTRATION') && over.length) todos.push({ level: 'urgent', text: over.length === 1 ? L(`${over[0].name} dépasse sa capacité`, `${over[0].name} depase kapasite li`) : L(`${over.length} classes dépassent leur capacité`, `${over.length} klas depase kapasite yo`), detail: over.slice(0, 3).map((c) => `${c.name} : ${c.students}/${c.capacity}`).join(' · '), tab: 'CLASSES_SUBJECTS', action: L('Répartir', 'Repati') });
    if (is('DIRECTION', 'ADMINISTRATION') && insights.unassignedStudents) { const n = insights.unassignedStudents; todos.push({ level: 'warn', text: L(`${formatNumber(n)} élève${pl(n)} sans classe`, `${formatNumber(n)} elèv san klas`), detail: L('Inscrits mais non affectés', 'Enskri men pa afekte'), tab: 'STUDENTS', action: L('Affecter', 'Afekte') }); }
    const pend = (insights.admissionsByStatus?.PENDING || 0) + (insights.admissionsByStatus?.UNDER_REVIEW || 0);
    if (is('DIRECTION', 'ADMINISTRATION') && pend) todos.push({ level: 'info', text: L(`${formatNumber(pend)} demande${pl(pend)} d’admission en attente`, `${formatNumber(pend)} demann admisyon k ap tann`), detail: L(`${formatNumber(insights.admissionsByStatus?.UNDER_REVIEW || 0)} en examen`, `${formatNumber(insights.admissionsByStatus?.UNDER_REVIEW || 0)} an egzamen`), tab: 'OPERATIONS', action: L('Examiner', 'Egzamine') });
    if (presence !== null && presence < 85 && ['DIRECTION', 'ADMINISTRATION', 'PROFESSEUR', 'ELEVE', 'PARENT'].includes(role)) todos.push({ level: presence < 70 ? 'urgent' : 'warn', text: L(`Présence à ${formatNumber(presence, 1)} % sur 30 jours`, `Prezans ${formatNumber(presence, 1)} % sou 30 jou`), detail: L('Objectif : 85 %', 'Objektif : 85 %'), tab: 'ATTENDANCE', action: L('Voir', 'Gade') });
    if (is('DIRECTION', 'COMPTABILITE') && insights.finance && insights.finance.totalOutstanding > 0) { const open = (insights.finance.invoicesByStatus.PENDING?.count || 0) + (insights.finance.invoicesByStatus.PARTIAL?.count || 0); todos.push({ level: 'warn', text: L(`${htg(insights.finance.totalOutstanding)} à recouvrer`, `${htg(insights.finance.totalOutstanding)} pou rekouvre`), detail: L(`${formatNumber(open)} factures ouvertes`, `${formatNumber(open)} fakti ouvè`), tab: 'FINANCE', action: L('Relancer', 'Raple') }); }
    if (is('DIRECTION', 'RH') && insights.leavesByStatus?.PENDING) { const n = insights.leavesByStatus.PENDING; todos.push({ level: 'warn', text: L(`${formatNumber(n)} demande${pl(n)} de congé à valider`, `${formatNumber(n)} demann konje pou valide`), tab: 'OPERATIONS', action: L('Valider', 'Valide') }); }
    const urgentTickets = insights.maintenanceByPriority?.URGENT || 0;
    if (is('DIRECTION', 'SERVICES_SCOLAIRES') && urgentTickets) todos.push({ level: 'urgent', text: L(`${formatNumber(urgentTickets)} ticket${pl(urgentTickets)} de maintenance urgent${pl(urgentTickets)}`, `${formatNumber(urgentTickets)} tikè antretyen ijan`), tab: 'OPERATIONS', action: L('Traiter', 'Trete') });
    const weak = (insights.gradesBySubject || []).filter((g) => g.average < 50);
    if (weak.length && (role === 'ELEVE' || role === 'PARENT')) todos.push({ level: 'warn', text: L(`Moyenne sous 50/100 en ${weak.map((g) => g.subject).slice(0, 2).join(' et ')}`, `Mwayèn anba 50/100 nan ${weak.map((g) => g.subject).slice(0, 2).join(' ak ')}`), tab: 'GRADES', action: L('Voir les notes', 'Gade nòt yo') });
    if ((role === 'PARENT' || role === 'ELEVE') && insights.familyBalance && insights.familyBalance.outstanding > 0) todos.push({ level: 'warn', text: L(`${htg(insights.familyBalance.outstanding)} restent à régler`, `${htg(insights.familyBalance.outstanding)} rete pou peye`), detail: L('Frais de scolarité', 'Frè lekòl'), tab: 'FINANCE', action: L('Voir les factures', 'Gade fakti yo') });
  }
  const LEVEL_COLOR = { urgent: DANGER, warn: GOLD, info: BRAND };
  const todoPanel = (
    <Panel key="todo" flush title={L('À traiter', 'Pou fè')} subtitle={todos.length ? L(`${todos.length} point${todos.length > 1 ? 's' : ''}`, `${todos.length} pwen`) : undefined}>
      {todos.length === 0 ? (
        <p className="px-4 py-5 text-[13px] text-[#5F6B64] sm:px-5">{L('Rien en attente. Tout est à jour.', 'Anyen pa an atant. Tout bagay ajou.')}</p>
      ) : (
        <ul className="sh-todo">
          {todos.map((a) => (
            <li key={a.text}>
              <span className="mark" style={{ background: LEVEL_COLOR[a.level] }} />
              <span className="what">{a.text}{a.detail && <small>{a.detail}</small>}</span>
              {a.tab && can(a.tab) ? <button type="button" onClick={go(a.tab)} className="sh-btn !min-h-8 !px-3 !text-[12.5px]">{a.action || L('Ouvrir', 'Louvri')}</button> : <span />}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );

  /* Mise en page : « À traiter » à gauche du graphique principal, puis le reste par rangées complètes. */
  const span2 = (node: React.ReactNode, key: string) => node ? <div key={key} className="min-w-0 lg:col-span-2 [&>section]:h-full">{node}</div> : null;
  const layout: React.ReactNode[] = (() => {
    switch (role) {
      case 'DIRECTION': return [todoPanel, span2(financePanel || occupancyPanel, 'main'), attendancePanel, financePanel ? occupancyPanel : null, admissionsPanel, genderPanel, invoicesPanel, recoveryPanel];
      case 'ADMINISTRATION': return [todoPanel, span2(occupancyPanel, 'occ'), attendancePanel, admissionsPanel, genderPanel];
      case 'COMPTABILITE': return [todoPanel, span2(financePanel, 'fin'), recoveryPanel, invoicesPanel,
        insights?.finance && <Panel key="out" title="Restant dû par statut" subtitle="en gourdes"><BarList items={Object.entries(insights.finance.invoicesByStatus).filter(([, v]) => v.balance > 0).map(([k, v]) => ({ label: INVOICE[k]?.label || k, value: v.balance, color: INVOICE[k]?.color }))} valueFormatter={htg} /></Panel>];
      case 'RH': return [todoPanel,
        span2(<Panel title="Demandes de congé" subtitle="par mois"><AreaChart bars data={insights?.leavesByMonth || []} valueFormatter={(v) => formatNumber(v)} /></Panel>, 'lm'),
        <Panel key="ls" title="Statut des congés"><DonutChart segments={toSegments(insights?.leavesByStatus, LEAVE_STATUS)} centerLabel="demandes" /></Panel>,
        <Panel key="lt" title="Types de congé"><BarList items={toSegments(insights?.leavesByType, LEAVE_TYPE).map((s) => ({ label: s.label, value: s.value, color: BRAND_DEEP }))} /></Panel>,
        <Panel key="emp" title="Effectif du personnel"><p className="text-[34px] font-semibold leading-none tabular-nums">{formatNumber(insights?.employeesCount || 0)}</p><p className="mt-2 text-[12.5px] text-[#5F6B64]">dossiers employés actifs</p></Panel>];
      case 'SERVICES_SCOLAIRES': return [todoPanel,
        span2(<Panel title="Tickets de maintenance" subtitle="ouverts par mois"><AreaChart bars data={insights?.maintenanceByMonth || []} valueFormatter={(v) => formatNumber(v)} /></Panel>, 'mm'),
        <Panel key="ms" title="Avancement des tickets"><DonutChart segments={toSegments(insights?.maintenanceByStatus, TICKET_STATUS)} centerLabel="tickets" /></Panel>,
        <Panel key="mp" title="Par priorité"><BarList items={toSegments(insights?.maintenanceByPriority, PRIORITY).map((s) => ({ label: s.label, value: s.value, color: s.color }))} /></Panel>];
      case 'PROFESSEUR': return [todoPanel,
        span2(<Panel title="Appels réalisés" subtitle="par mois" action={can('ATTENDANCE') ? <LinkAction onClick={go('ATTENDANCE')}>Faire l’appel</LinkAction> : undefined}><AreaChart bars data={insights?.sessionsByMonth || []} valueFormatter={(v) => formatNumber(v)} /></Panel>, 'sm'),
        span2(gradesPanel, 'gr'), attendancePanel];
      case 'ELEVE': return [todoPanel, span2(gradesPanel, 'gr'), attendancePanel];
      case 'PARENT': return [todoPanel, span2(gradesPanel, 'gr'), attendancePanel,
        insights?.familyBalance && <Panel key="fb" title="Frais de scolarité" action={can('FINANCE') ? <LinkAction onClick={go('FINANCE')}>Voir les factures</LinkAction> : undefined}><DonutChart segments={toSegments(insights.familyBalance.invoicesByStatus, INVOICE)} centerLabel="factures" /></Panel>];
    }
  })().filter(Boolean);

  const updatedAt = useMemo(() => new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), [insights]);
  const [primary, ...secondary] = quick;

  /* ---------------------------------- Rendu ---------------------------------- */
  return (
    <section className="mx-auto w-full max-w-[1320px] space-y-5" aria-labelledby="role-overview-title">
      <header className="sh-page-head">
        <div className="min-w-0">
          <p className="text-[12.5px] text-[#5F6B64]">{meta.label}{organizationName ? ` — ${organizationName}` : ''}</p>
          <h2 id="role-overview-title" className="sh-page-title mt-0.5 first-letter:uppercase">{today}</h2>
          <p className="mt-1 flex items-center gap-2 text-[12px] text-[#8A958F]">
            <span className="inline-block h-1.5 w-1.5" style={{ background: failed ? DANGER : BRAND }} />
            {failed ? L('Analyses indisponibles — chiffres principaux à jour', 'Analiz pa disponib — chif prensipal yo ajou') : loading ? L('Mise à jour…', 'Mizajou…') : L(`Mis à jour à ${updatedAt}`, `Mizajou a ${updatedAt}`)}
            <button type="button" onClick={() => setRefreshKey((k) => k + 1)} className="sh-link ml-1">{L('Actualiser', 'Rafrechi')}</button>
          </p>
        </div>
        {primary && (
          <div className="flex flex-wrap gap-2">
            {secondary.slice(0, 3).map((q) => <button key={q.label} type="button" onClick={go(q.tab)} className="sh-btn">{q.label}</button>)}
            <button type="button" onClick={go(primary.tab)} className="sh-btn sh-btn-primary">{primary.label}</button>
          </div>
        )}
      </header>

      <div className="sh-ledger" aria-label="Indicateurs clés">
        {kpis.map((k) => <KpiCard key={k.label} label={k.label} value={k.value} hint={k.hint} tone={k.tone} badge={k.badge} spark={k.spark} onClick={k.tab ? goIf(k.tab) : undefined} />)}
      </div>

      {loading && !insights ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className={'sh-panel h-[280px] animate-pulse ' + (i === 1 ? 'lg:col-span-2' : '')} />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {layout.map((p, i) => <React.Fragment key={i}>{p}</React.Fragment>)}
        </div>
      )}
    </section>
  );
};

export default RoleOverview;
