import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import AnalyticsCharts from './AnalyticsCharts';

type AnalyticsData = {
  period: { from: string; to: string };
  filters: { classId: string | null; subjectId: string | null };
  attendance: { total: number; present: number; absent: number; late: number; excused: number; attendanceRate: number };
  grades: { assessmentsCount: number; gradedCount: number; averageScore: number; averagePercentage: number };
  trends: {
    attendance: Array<{ period: string; present: number; absent: number; late: number; excused: number }>;
    grades: Array<{ period: string; assessmentsCount: number; gradedCount: number; averagePercentage: number }>;
  };
  options: { classes: Array<{ id: string; name: string }>; subjects: Array<{ id: string; name: string }> };
};

const localDateValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const today = () => localDateValue(new Date());
const daysAgo = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return localDateValue(date);
};

const AcademicAnalyticsManager: React.FC = () => {
  const { language } = useLanguage();
  const { showToast } = useToast();
  const ht = language === 'ht';
  const [from, setFrom] = useState(daysAgo(29));
  const [to, setTo] = useState(today());
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const query = useCallback(() => {
    const params = new URLSearchParams({ from, to });
    if (classId) params.set('classId', classId);
    if (subjectId) params.set('subjectId', subjectId);
    return params.toString();
  }, [from, to, classId, subjectId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<AnalyticsData>('/dashboard/analytics?' + query())
      .then((result) => { if (active) setData(result); })
      .catch((error: any) => { if (active) showToast(error?.message || (ht ? 'Analiz yo pa disponib.' : 'Les analyses sont indisponibles.'), 'error'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query, showToast, ht]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const response = await fetch('/api/dashboard/analytics/export.csv?' + query(), { credentials: 'include' });
      if (!response.ok) {
        let message = ht ? 'Ekspòtasyon an echwe.' : 'L’exportation a échoué.';
        try { const body = await response.json(); message = body.error || message; } catch { /* keep safe message */ }
        throw new Error(message);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `school-haiti-analytics-${from}-${to}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast(ht ? 'Ekspòtasyon an fini.' : 'Export terminé.', 'success');
    } catch (error: any) {
      showToast(error?.message || (ht ? 'Ekspòtasyon an echwe.' : 'Échec de l’exportation.'), 'error');
    } finally { setExporting(false); }
  };

  const metric = (label: string, value: string | number, detail?: string) => (
    <article className="rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)] p-4">
      <p className="text-xs font-medium text-[var(--sh-muted)]">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-[var(--sh-text)] tabular-nums">{value}</p>
      {detail && <p className="mt-1 text-xs text-[var(--sh-muted)]">{detail}</p>}
    </article>
  );

  return (
    <section className="mx-auto w-full max-w-6xl space-y-5 p-3 sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--sh-text)]">{ht ? 'Analiz akademik' : 'Analytique scolaire'}</h2>
          <p className="mt-1 text-sm text-[var(--sh-muted)]">{ht ? 'Endikatè reyèl selon peryòd, klas ak matyè.' : 'Indicateurs réels filtrés par période, classe et matière.'}</p>
        </div>
        <button type="button" onClick={() => void exportCsv()} disabled={loading || exporting || !data} className="min-h-11 rounded-lg border border-[var(--sh-border)] px-4 text-sm font-medium disabled:opacity-50">
          {exporting ? (ht ? 'Ap ekspòte…' : 'Export en cours…') : (ht ? 'Ekspòte CSV' : 'Exporter en CSV')}
        </button>
      </header>

      <div className="grid gap-3 rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)] p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm">{ht ? 'Depi' : 'Du'}
          <input type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3" />
        </label>
        <label className="text-sm">{ht ? 'Jiska' : 'Au'}
          <input type="date" value={to} min={from} max={today()} onChange={(event) => setTo(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3" />
        </label>
        <label className="text-sm">{ht ? 'Klas' : 'Classe'}
          <select value={classId} onChange={(event) => setClassId(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3">
            <option value="">{ht ? 'Tout klas yo' : 'Toutes les classes'}</option>
            {(data?.options.classes || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className="text-sm">{ht ? 'Matyè' : 'Matière'}
          <select value={subjectId} onChange={(event) => setSubjectId(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3">
            <option value="">{ht ? 'Tout matyè yo' : 'Toutes les matières'}</option>
            {(data?.options.subjects || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
      </div>

      {loading && <p className="py-6 text-sm text-[var(--sh-muted)]">{ht ? 'Ap kalkile done yo…' : 'Calcul des données…'}</p>}
      {!loading && data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {metric(ht ? 'To prezans' : 'Taux de présence', data.attendance.attendanceRate.toFixed(1) + '%', `${data.attendance.present} / ${data.attendance.total} ${ht ? 'anrejistreman' : 'enregistrements'}`)}
            {metric(ht ? 'Absans' : 'Absences', data.attendance.absent)}
            {metric(ht ? 'Mwayèn nòt (%)' : 'Moyenne des notes (%)', data.grades.averagePercentage.toFixed(1) + '%', `${data.grades.gradedCount} ${ht ? 'nòt' : 'notes'}`)}
            {metric(ht ? 'Evalyasyon pibliye' : 'Évaluations publiées', data.grades.assessmentsCount)}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <section className="rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)] p-4">
              <h3 className="font-semibold text-[var(--sh-text)]">{ht ? 'Detay prezans' : 'Détail des présences'}</h3>
              <dl className="mt-3 space-y-3 text-sm">
                <div className="flex justify-between"><dt>{ht ? 'Prezans' : 'Présents'}</dt><dd className="font-semibold tabular-nums">{data.attendance.present}</dd></div>
                <div className="flex justify-between"><dt>{ht ? 'Absans' : 'Absents'}</dt><dd className="font-semibold tabular-nums">{data.attendance.absent}</dd></div>
                <div className="flex justify-between"><dt>{ht ? 'Reta' : 'Retards'}</dt><dd className="font-semibold tabular-nums">{data.attendance.late}</dd></div>
                <div className="flex justify-between"><dt>{ht ? 'Eskize' : 'Excusés'}</dt><dd className="font-semibold tabular-nums">{data.attendance.excused}</dd></div>
              </dl>
            </section>
            <section className="rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)] p-4">
              <h3 className="font-semibold text-[var(--sh-text)]">{ht ? 'Rezilta evalyasyon' : 'Résultats des évaluations'}</h3>
              <dl className="mt-3 space-y-3 text-sm">
                <div className="flex justify-between"><dt>{ht ? 'Evalyasyon pibliye' : 'Évaluations publiées'}</dt><dd className="font-semibold tabular-nums">{data.grades.assessmentsCount}</dd></div>
                <div className="flex justify-between"><dt>{ht ? 'Nòt anrejistre' : 'Notes enregistrées'}</dt><dd className="font-semibold tabular-nums">{data.grades.gradedCount}</dd></div>
                <div className="flex justify-between"><dt>{ht ? 'Mwayèn brit' : 'Moyenne brute'}</dt><dd className="font-semibold tabular-nums">{data.grades.averageScore.toFixed(2)}</dd></div>
                <div className="flex justify-between"><dt>{ht ? 'Mwayèn an pousantaj' : 'Moyenne en pourcentage'}</dt><dd className="font-semibold tabular-nums">{data.grades.averagePercentage.toFixed(2)}%</dd></div>
              </dl>
            </section>
          </div>
          <AnalyticsCharts
            attendance={data.trends?.attendance || []}
            grades={data.trends?.grades || []}
            totals={{
              present: data.attendance.present,
              absent: data.attendance.absent,
              late: data.attendance.late,
              excused: data.attendance.excused,
            }}
            language={ht ? 'ht' : 'fr'}
          />
          <p className="text-xs text-[var(--sh-muted)]">{ht ? 'Done yo soti dirèkteman nan baz done lekòl la. Grafik yo ajou selon filtè ou chwazi yo.' : 'Les données proviennent directement de la base scolaire. Les graphiques sont actualisés selon les filtres sélectionnés.'}</p>
        </>
      )}
    </section>
  );
};

export default AcademicAnalyticsManager;
