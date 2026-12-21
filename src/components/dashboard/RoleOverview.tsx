import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Activity, Award, BookOpen, Building2, CalendarDays, ClipboardCheck, FileText, GraduationCap, MessageSquare,
  Users, Wallet, Wrench, Package, Bus, Library, HeartPulse, UserPlus, Receipt, Landmark, ShieldCheck,
  Sparkles, RefreshCw, Clock3, CircleDollarSign, Baby, BriefcaseBusiness, ArrowRight,
} from 'lucide-react';
import { apiFetch } from '../../api/client';
import {
  AreaChart, BarList, DonutChart, Gauge, KpiCard, LinkAction, Panel, Pipeline, StackedBar,
  formatCompact, formatNumber, type KpiTone, type Segment,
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

export const RoleOverview: React.FC<Props> = ({ role, name, organizationName, stats, onNavigate, availableTabs }) => {
  const reduce = useReducedMotion();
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
  const today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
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

  const alerts: Array<{ tone: 'rose' | 'amber' | 'blue'; text: string; tab?: string }> = [];
  if (insights) {
    const over = (insights.classOccupancy || []).filter((c) => c.capacity > 0 && c.students > c.capacity);
    if (over.length) alerts.push({ tone: 'rose', text: `${over.length} classe(s) au-delà de leur capacité (${over.slice(0, 2).map((c) => c.name).join(', ')}${over.length > 2 ? '…' : ''})`, tab: 'CLASSES_SUBJECTS' });
    if (insights.unassignedStudents) alerts.push({ tone: 'amber', text: `${formatNumber(insights.unassignedStudents)} élève(s) sans classe affectée`, tab: 'STUDENTS' });
    const pend = (insights.admissionsByStatus?.PENDING || 0) + (insights.admissionsByStatus?.UNDER_REVIEW || 0);
    if (pend) alerts.push({ tone: 'blue', text: `${formatNumber(pend)} demande(s) d’admission à traiter`, tab: 'OPERATIONS' });
    if (presence !== null && presence < 85) alerts.push({ tone: presence < 70 ? 'rose' : 'amber', text: `Taux de présence de ${formatNumber(presence, 1)}% sur 30 jours`, tab: 'ATTENDANCE' });
    if (insights.finance && insights.finance.totalOutstanding > 0) alerts.push({ tone: 'amber', text: `${htg(insights.finance.totalOutstanding)} restent à recouvrer`, tab: 'FINANCE' });
  }
  const TONE_DOT = { rose: '#EF4444', amber: '#D9B64B', blue: '#0B3D2E' };
  const alertsPanel = (
    <Panel key="alerts" title="Points d’attention" subtitle="Calculés à partir des données actuelles">
      {alerts.length === 0 ? (
        <div className="flex min-h-[160px] flex-col items-center justify-center rounded-xl bg-[#EAF7EF] px-4 text-center"><ShieldCheck className="h-6 w-6 text-[#18A66A]" /><p className="mt-2 text-xs font-semibold text-[#087C4B]">Aucun point d’attention pour le moment.</p></div>
      ) : (
        <ul className="space-y-2">
          {alerts.map((a) => (
            <li key={a.text}>
              <button type="button" disabled={!a.tab || !can(a.tab)} onClick={a.tab ? go(a.tab) : undefined} className="flex w-full items-start gap-3 rounded-xl border border-[#EDF1EE] bg-[#F7F9F7] px-3 py-2.5 text-left text-xs text-[#34443A] transition enabled:hover:border-[#C9D6CD] enabled:hover:bg-white">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: TONE_DOT[a.tone] }} />
                <span className="flex-1 leading-5">{a.text}</span>
                {a.tab && can(a.tab) && <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9BA59F]" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );

  const panels: React.ReactNode[] = (() => {
    switch (role) {
      case 'DIRECTION': return [financePanel || occupancyPanel, attendancePanel, financePanel ? occupancyPanel : null, genderPanel, admissionsPanel, invoicesPanel, recoveryPanel, alertsPanel];
      case 'ADMINISTRATION': return [<div key="o" className="lg:col-span-2 [&>article]:h-full">{occupancyPanel}</div>, attendancePanel, admissionsPanel, genderPanel, alertsPanel];
      case 'COMPTABILITE': return [financePanel, recoveryPanel, invoicesPanel,
        insights?.finance && <Panel key="out" title="Soldes par statut" subtitle="Reste à recouvrer (HTG)"><BarList items={Object.entries(insights.finance.invoicesByStatus).filter(([, v]) => v.balance > 0).map(([k, v]) => ({ label: INVOICE[k]?.label || k, value: v.balance, color: INVOICE[k]?.color }))} valueFormatter={htg} /></Panel>];
      case 'RH': return [
        <Panel key="lm" className="lg:col-span-2" title="Demandes de congé" subtitle="Nouvelles demandes · 6 derniers mois"><AreaChart bars data={insights?.leavesByMonth || []} color="#0B3D2E" valueFormatter={(v) => formatNumber(v)} /></Panel>,
        <Panel key="ls" title="Statut des congés"><DonutChart segments={toSegments(insights?.leavesByStatus, LEAVE_STATUS)} centerLabel="Demandes" /></Panel>,
        <Panel key="lt" title="Types de congé"><BarList items={toSegments(insights?.leavesByType, LEAVE_TYPE).map((s) => ({ label: s.label, value: s.value, color: '#0B3D2E' }))} /></Panel>,
      ];
      case 'SERVICES_SCOLAIRES': return [
        <Panel key="mm" className="lg:col-span-2" title="Tickets de maintenance" subtitle="Nouveaux tickets · 6 derniers mois"><AreaChart bars data={insights?.maintenanceByMonth || []} color="#7CD6A6" valueFormatter={(v) => formatNumber(v)} /></Panel>,
        <Panel key="ms" title="Avancement"><DonutChart segments={toSegments(insights?.maintenanceByStatus, TICKET_STATUS)} centerLabel="Tickets" /></Panel>,
        <Panel key="mp" title="Priorités"><BarList items={toSegments(insights?.maintenanceByPriority, PRIORITY).map((s) => ({ label: s.label, value: s.value, color: s.color }))} /></Panel>,
      ];
      case 'PROFESSEUR': return [
        <Panel key="sm" className="lg:col-span-2" title="Séances d’appel" subtitle="Appels réalisés · 6 derniers mois" action={can('ATTENDANCE') ? <LinkAction onClick={go('ATTENDANCE')}>Faire l’appel</LinkAction> : undefined}><AreaChart bars data={insights?.sessionsByMonth || []} valueFormatter={(v) => formatNumber(v)} /></Panel>,
        attendancePanel,
      ];
      case 'ELEVE': return [gradesPanel, attendancePanel];
      case 'PARENT': return [gradesPanel, attendancePanel,
        insights?.familyBalance && <Panel key="fb" title="Frais de scolarité" subtitle="Factures de la famille" action={can('FINANCE') ? <LinkAction onClick={go('FINANCE')}>Voir</LinkAction> : undefined}><DonutChart segments={toSegments(insights.familyBalance.invoicesByStatus, INVOICE)} centerLabel="Factures" /></Panel>];
    }
  })().filter(Boolean);

  /* ---------------------------------- Render --------------------------------- */
  return (
    <section className="mx-auto w-full max-w-[1440px] space-y-6" aria-labelledby="role-overview-title">
      {/* Hero */}
      <motion.header initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
        className={'relative isolate overflow-hidden rounded-[20px] bg-gradient-to-br px-5 py-6 text-white shadow-[0_20px_50px_-20px_rgba(7,28,21,.55)] sm:px-8 sm:py-8 ' + meta.gradient}>
        <div className="sh-grid-bg pointer-events-none absolute inset-0 opacity-60" />
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/[0.06] blur-2xl" />
        <div className="pointer-events-none absolute -bottom-32 right-24 h-64 w-64 rounded-full bg-[#D9B64B]/10 blur-3xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-white/15"><Sparkles className="h-3.5 w-3.5 text-[#D9B64B]" />{meta.label}</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 capitalize ring-1 ring-white/15"><Clock3 className="h-3.5 w-3.5" />{today}</span>
            </div>
            <h2 id="role-overview-title" className="sh-display mt-4 text-[26px] font-extrabold leading-tight tracking-tight sm:text-[32px]">
              {greeting()}{first ? `, ${first}` : ''}
            </h2>
            <p className="mt-1 text-sm font-semibold text-[#F2C94C]">{meta.title}{organizationName ? ` · ${organizationName}` : ''}</p>
            <p className="mt-2 max-w-2xl text-[13px] leading-6 text-white/65">{meta.subtitle}</p>
          </div>
          {quick.length > 0 && (
            <div className="flex flex-wrap gap-2 lg:max-w-[520px] lg:justify-end">
              {quick.slice(0, 4).map((q, i) => {
                const Icon = q.icon;
                return (
                  <button key={q.label} type="button" onClick={go(q.tab)}
                    className={'inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 text-xs font-bold transition ' + (i === 0 ? 'bg-white text-[#17251D] shadow-sm hover:bg-[#F1F6F2]' : 'bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/15')}>
                    <Icon className="h-4 w-4" />{q.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </motion.header>

      {/* KPIs */}
      <section aria-label="Indicateurs clés">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <p className="sh-eyebrow">Indicateurs clés</p>
          </div>
          <button type="button" onClick={() => setRefreshKey((k) => k + 1)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-[#69766F] hover:bg-white hover:text-[#17251D]">
            <RefreshCw className={'h-3.5 w-3.5 ' + (loading ? 'animate-spin' : '')} /> Actualiser
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4">
          {kpis.map((k, i) => <KpiCard key={k.label} index={i} label={k.label} value={k.value} hint={k.hint} icon={k.icon} tone={k.tone} badge={k.badge} spark={k.spark} onClick={k.tab ? goIf(k.tab) : undefined} />)}
        </div>
        {failed && <p className="mt-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">Les analyses détaillées sont momentanément indisponibles. Les indicateurs principaux restent à jour.</p>}
      </section>

      {/* Analytics */}
      {loading && !insights ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {[0, 1, 2].map((i) => <div key={i} className={'sh-card h-[300px] animate-pulse bg-gradient-to-b from-white to-[#F7F9F7] ' + (i === 0 ? 'lg:col-span-2' : '')} />)}
        </div>
      ) : (
        <section aria-label="Analyses" className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {panels.map((p, i) => <React.Fragment key={i}>{p}</React.Fragment>)}
        </section>
      )}

      {/* Shortcuts */}
      {quick.length > 0 && (
        <section aria-label="Accès rapides" className="sh-card p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-[15px] font-bold text-[#17251D]">Accès rapides</h3>
              <p className="mt-0.5 text-xs text-[#69766F]">Les modules que vous utilisez le plus.</p>
            </div>
            <Activity className="h-4 w-4 text-[#9BA59F]" />
          </div>
          <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-4">
            {[...quick, ...(can('MESSAGES') && !quick.some((q) => q.tab === 'MESSAGES') ? [{ tab: 'MESSAGES', label: 'Messagerie', icon: MessageSquare }] : [])].map((q) => {
              const Icon = q.icon;
              return (
                <button key={q.tab + q.label} type="button" onClick={go(q.tab)} className="group flex min-h-[56px] items-center gap-3 rounded-xl border border-[#E3EAE5] bg-white px-3 text-left text-[13px] font-semibold text-[#34443A] transition hover:border-[#B9DCC7] hover:bg-[#EAF7EF] hover:text-[#087C4B]">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F1F6F2] text-[#46534B] group-hover:bg-white group-hover:text-[#087C4B]"><Icon className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1 truncate">{q.label}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#C9D6CD] transition group-hover:translate-x-0.5 group-hover:text-[#087C4B]" />
                </button>
              );
            })}
          </div>
        </section>
      )}
      <p className="text-center text-[11px] text-[#9BA59F]">Données réelles de votre établissement · aucune valeur estimée ni simulée.</p>
    </section>
  );
};

export default RoleOverview;
