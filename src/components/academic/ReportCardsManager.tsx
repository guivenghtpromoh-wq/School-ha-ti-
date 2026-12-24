import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { Printer, Calculator, Users, Trophy, GraduationCap } from 'lucide-react';

type Term = { id: string; name: string; termNumber: number; academicYearName?: string; isCurrentAcademicYear?: boolean };
type ReportCardDetails = {
  reportCard: { id: string; average: number; annualAverage: number | null; annualTermsCompleted: number; isFinalTerm: boolean; totalAbsences: number; rank: number; classSize: number; mention: string; status: string; generatedAt?: string };
  student: { id: string; firstName: string; lastName: string; matricule: string; birthDate?: string | null; avatarUrl?: string };
  organization: { name: string; address?: string | null; phone?: string | null; email?: string | null };
  className: string;
  termName: string;
  academicYearName?: string;
  evaluations: { id: string; title: string; date: string; maxScore: number; weight: number; score: number | null; comment?: string | null; subjectId: string; subjectName: string; subjectCoefficient: number }[];
};
const formatReportCardDate = (value?: string | null) => {
  if (!value) return '—';
  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('fr-FR');
};

type ReportCard = {
  id: string;
  studentId: string;
  studentFirstName: string;
  studentLastName: string;
  studentMatricule: string;
  className: string;
  termName: string;
  average: number;
  totalAbsences: number;
  rank: number;
  classSize: number;
  mention: string;
  status: string;
};

export const ReportCardsManager: React.FC = () => {
  const { showToast } = useToast();
  const { user } = useAuth();
  const isFamilyView = user?.role === 'ELEVE' || user?.role === 'PARENT';
  const [permissions, setPermissions] = useState<string[]>([]);
  const canGenerate = user?.role === 'DIRECTION' && permissions.includes('academic.report_cards.manage');
  const [classes, setClasses] = useState<any[]>([]);
  const [terms, setTerms] = useState<Term[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedTermId, setSelectedTermId] = useState('');
  const [bulletins, setBulletins] = useState<ReportCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [selectedReportCard, setSelectedReportCard] = useState<ReportCard | null>(null);
  const [reportCardDetails, setReportCardDetails] = useState<ReportCardDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  const openReportCard = async (item: ReportCard) => {
    setSelectedReportCard(item);
    setReportCardDetails(null);
    setDetailsLoading(true);
    try {
      const details = await apiFetch<ReportCardDetails>(`/report-cards/${encodeURIComponent(item.id)}/details`);
      setReportCardDetails(details);
    } catch (error: any) {
      setSelectedReportCard(null);
      showToast(error.message || 'Impossible de charger le bulletin individuel.', 'error');
    } finally {
      setDetailsLoading(false);
    }
  };

  const gradeAppreciation = (score: number, maxScore: number) => {
    if (!Number.isFinite(score) || !Number.isFinite(maxScore) || maxScore <= 0) return 'Non évalué';
    const percent = (score / maxScore) * 100;
    if (percent >= 85) return 'Excellence';
    if (percent >= 75) return 'Très Bien';
    if (percent >= 65) return 'Bien';
    if (percent < 50) return 'Insuffisant';
    return 'Passable';
  };

  useEffect(() => {
    if (user?.role !== 'DIRECTION') return;
    let cancelled = false;
    apiFetch<{ permissions: string[] }>('/auth/permissions')
      .then((data) => { if (!cancelled) setPermissions(Array.isArray(data.permissions) ? data.permissions : []); })
      .catch(() => { if (!cancelled) setPermissions([]); });
    return () => { cancelled = true; };
  }, [user?.role]);

  useEffect(() => {
    if (isFamilyView) return;
    Promise.all([apiFetch<any[]>('/classes'), apiFetch<Term[]>('/terms')])
      .then(([classRows, termRows]) => {
        setClasses(classRows || []);
        setTerms(termRows || []);
        setSelectedClassId(classRows?.[0]?.id || '');
        setSelectedTermId(termRows?.[0]?.id || '');
      })
      .catch((error: any) => showToast(error.message || 'Impossible de charger les classes et les périodes.', 'error'));
  }, [isFamilyView, showToast]);

  const loadBulletins = useCallback(async () => {
    if (!isFamilyView && (!selectedClassId || !selectedTermId)) {
      setBulletins([]);
      return;
    }
    setLoading(true);
    try {
      const query = isFamilyView
        ? ''
        : `?${new URLSearchParams({ classId: selectedClassId, termId: selectedTermId }).toString()}`;
      const data = await apiFetch<ReportCard[]>(`/report-cards${query}`);
      setBulletins(data || []);
    } catch (error: any) {
      setBulletins([]);
      showToast(error.message || 'Erreur lors du chargement des bulletins.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isFamilyView, selectedClassId, selectedTermId, showToast]);

  useEffect(() => { loadBulletins(); }, [loadBulletins]);

  const handleGenerateBulletins = async () => {
    if (isFamilyView || !canGenerate || !selectedClassId || !selectedTermId) {
      showToast('Sélectionnez une classe et une période scolaire.', 'error');
      return;
    }
    setGenerating(true);
    try {
      await apiFetch('/report-cards/generate', {
        method: 'POST',
        body: JSON.stringify({ classId: selectedClassId, termId: selectedTermId }),
      });
      showToast('Bulletins générés.', 'success');
      await loadBulletins();
    } catch (error: any) {
      showToast(error.message || 'Génération des bulletins impossible.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const bestAverage = bulletins.length ? Math.max(...bulletins.map(item => Number(item.average || 0))) : null;
  const selectedClass = classes.find(item => item.id === selectedClassId);
  const selectedTerm = terms.find(item => item.id === selectedTermId);
  const subjectResults = reportCardDetails ? Object.values(reportCardDetails.evaluations.reduce((groups, evaluation) => {
    const key = evaluation.subjectId;
    const group = groups[key] || { subjectName: key, coefficient: Number(evaluation.subjectCoefficient) || 1, evaluations: [] as ReportCardDetails['evaluations'], weightedTotal: 0, totalWeight: 0, hasMissing: false };
    group.evaluations.push(evaluation);
    const score = evaluation.score === null ? null : Number(evaluation.score);
    const max = Number(evaluation.maxScore);
    const weight = Number(evaluation.weight);
    if (score === null || !Number.isFinite(score) || !Number.isFinite(max) || max <= 0 || !Number.isFinite(weight) || weight <= 0) {
      group.hasMissing = true;
    } else {
      group.weightedTotal += (score / max) * 100 * weight;
      group.totalWeight += weight;
    }
    groups[key] = group;
    return groups;
  }, {} as Record<string, { subjectName: string; coefficient: number; evaluations: ReportCardDetails['evaluations']; weightedTotal: number; totalWeight: number; hasMissing: boolean }>)) : [];

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-4 rounded-xl bg-[#0B3D2E] p-5 text-white sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-white/70">Résultats académiques</p>
          <h2 className="mt-1 text-2xl font-bold">Bulletins scolaires</h2>
          <p className="mt-2 text-sm text-white/80">Les bulletins utilisent les périodes scolaires réelles et les résultats calculés par le serveur.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canGenerate && <button type="button" onClick={handleGenerateBulletins} disabled={generating || !selectedClassId || !selectedTermId} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-[#0B3D2E] disabled:opacity-50">
            <Calculator className="h-4 w-4" />{generating ? 'Calcul en cours…' : 'Calculer les bulletins'}
          </button>}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-center gap-2 text-xs font-semibold text-[#69736D]"><Users className="h-4 w-4" />Bulletins disponibles</div><p className="mt-2 text-2xl font-bold tabular-nums">{bulletins.length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-center gap-2 text-xs font-semibold text-[#69736D]"><Trophy className="h-4 w-4" />Meilleure moyenne</div><p className="mt-2 text-2xl font-bold tabular-nums">{bestAverage === null ? '—' : bestAverage.toFixed(2)}<span className="ml-1 text-sm font-medium text-[#87918A]">/100</span></p></div>
        {!isFamilyView && <div className="col-span-2 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:col-span-1"><div className="flex items-center gap-2 text-xs font-semibold text-[#69736D]"><GraduationCap className="h-4 w-4" />Classe</div><p className="mt-2 truncate text-lg font-bold">{selectedClass?.name || 'Aucune classe'}</p></div>}
      </div>

      {!isFamilyView && <div className="grid gap-3 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:grid-cols-2">
        <label className="text-xs font-semibold text-[#46534B]">Classe
          <select value={selectedClassId} onChange={event => setSelectedClassId(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm">
            {classes.map(item => <option key={item.id} value={item.id}>{item.name} · {item.academicYearName || 'Année scolaire'}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-[#46534B]">Période scolaire
          <select value={selectedTermId} onChange={event => setSelectedTermId(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm">
            {terms.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <p className="text-xs text-[#69736D] sm:col-span-2">Période sélectionnée : {selectedTerm?.name || 'Aucune période configurée'}.</p>
      </div>}

      <div className="flex items-end justify-between gap-3"><div><h3 className="text-base font-bold text-[#14251C]">{isFamilyView ? 'Bulletins de votre dossier familial' : 'Résultats de la classe'}</h3><p className="mt-1 text-xs text-[#69736D]">{bulletins.length} bulletin(s) pour la sélection.</p></div></div>
      {loading ? <div className="rounded-xl border border-[#E3EAE5] bg-white p-10 text-center text-sm text-[#69736D]">Chargement des bulletins…</div> :
        bulletins.length === 0 ? <div className="rounded-xl border border-dashed border-[#C9D6CD] bg-white px-5 py-12 text-center"><GraduationCap className="mx-auto h-9 w-9 text-[#9BAAA0]" /><h4 className="mt-3 text-sm font-bold text-[#14251C]">Aucun bulletin disponible</h4><p className="mx-auto mt-1 max-w-md text-xs leading-5 text-[#69736D]">Vérifiez que les évaluations sont finalisées et que les notes ont été enregistrées avant de générer les bulletins.</p></div> :
        <>
          <div className="hidden overflow-hidden rounded-xl border border-[#E3EAE5] bg-white md:block">
            <div className="overflow-x-auto"><table className="w-full text-left text-sm">
              <thead className="bg-[#F4F7F4] text-[11px] uppercase tracking-wide text-[#69736D]"><tr><th className="px-4 py-3">Rang</th><th className="px-4 py-3">Élève</th><th className="px-4 py-3">Classe</th><th className="px-4 py-3">Période</th><th className="px-4 py-3">Moyenne / 100</th><th className="px-4 py-3">Moyenne / 20</th><th className="px-4 py-3">Absences</th><th className="px-4 py-3">Mention</th></tr></thead>
              <tbody className="divide-y divide-[#EDF1ED]">{bulletins.map(item => <tr key={item.id} className="hover:bg-[#F8FAF8]"><td className="px-4 py-3 font-mono font-bold">#{item.rank} / {item.classSize}</td><td className="px-4 py-3 font-semibold"><button type="button" onClick={() => openReportCard(item)} className="text-left hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">{item.studentFirstName} {item.studentLastName}<span className="ml-2 block text-xs font-normal text-[#69736D]">{item.studentMatricule} · Ouvrir le bulletin</span></button></td><td className="px-4 py-3">{item.className}</td><td className="px-4 py-3">{item.termName}</td><td className="px-4 py-3 font-mono font-bold">{Number(item.average).toFixed(2)}</td><td className="px-4 py-3 font-mono">{(Number(item.average) / 5).toFixed(2)}</td><td className="px-4 py-3">{item.totalAbsences}</td><td className="px-4 py-3">{item.mention}</td></tr>)}</tbody>
            </table></div>
          </div>
          <div className="space-y-3 md:hidden">{bulletins.map(item => <article key={item.id} className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-start justify-between gap-3"><button type="button" onClick={() => openReportCard(item)} className="text-left"><p className="text-sm font-bold text-[#14251C]">{item.studentFirstName} {item.studentLastName}</p><p className="text-xs text-[#69736D]">{item.studentMatricule} · {item.className} · {item.termName}</p><span className="mt-1 inline-block text-xs font-semibold text-[#0B3D2E]">Consulter le bulletin individuel</span></button><span className="text-xs font-semibold">#{item.rank}/{item.classSize}</span></div><div className="mt-3 grid grid-cols-3 gap-2 border-t border-[#EDF1ED] pt-3"><div><p className="text-[10px] text-[#87918A]">Moyenne /100</p><p className="font-bold">{Number(item.average).toFixed(2)}</p></div><div><p className="text-[10px] text-[#87918A]">Absences</p><p className="font-bold">{item.totalAbsences}</p></div><div><p className="text-[10px] text-[#87918A]">Mention</p><p className="font-bold">{item.mention}</p></div></div></article>)}</div>
        </>

      }
      {selectedReportCard && (
        <div className="fixed inset-0 z-[100] overflow-y-auto bg-black/70 p-2 sm:p-6" role="dialog" aria-modal="true" aria-label="Bulletin scolaire individuel">
          <div className="mx-auto flex min-h-full max-w-4xl flex-col">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
              <button type="button" onClick={() => { setSelectedReportCard(null); setReportCardDetails(null); }} className="min-h-11 rounded-lg border border-white/40 px-4 text-sm font-semibold text-white">Fermer</button>
              <button type="button" onClick={() => window.print()} disabled={!reportCardDetails || detailsLoading} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-white px-4 text-sm font-bold text-[#0B3D2E] disabled:opacity-50"><Printer className="h-4 w-4" />Imprimer / PDF</button>
            </div>
            {detailsLoading ? <div className="rounded-xl bg-white p-10 text-center text-sm text-[#69736D]">Chargement du bulletin officiel…</div> : reportCardDetails ? (
              <article id="report-card-print" className="mx-auto w-full bg-white p-5 text-[#17231C] shadow-xl sm:p-9">
                <style>{`
                  @page { size: A4; margin: 12mm; }
                  @media print {
                    html, body { background: #fff !important; }
                    body * { visibility: hidden !important; }
                    #report-card-print, #report-card-print * { visibility: visible !important; }
                    #report-card-print { position: absolute !important; inset: 0 auto auto 0 !important; width: 100% !important; max-width: none !important; margin: 0 !important; padding: 0 !important; box-shadow: none !important; }
                    .report-card-no-print { display: none !important; }
                    tr { break-inside: avoid; }
                  }
                `}</style>
                <header className="border-b-2 border-[#0B3D2E] pb-4 text-center">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0B3D2E]">{reportCardDetails.organization.name}</p>
                  {(reportCardDetails.organization.address || reportCardDetails.organization.phone || reportCardDetails.organization.email) && <p className="mt-1 text-[10px] text-[#69736D]">{[reportCardDetails.organization.address, reportCardDetails.organization.phone, reportCardDetails.organization.email].filter(Boolean).join(" · ")}</p>}
                  <h1 className="mt-2 text-2xl font-black tracking-wide">BULLETIN DE NOTES</h1>
                  <p className="mt-1 text-sm font-semibold">{reportCardDetails.academicYearName || 'Année scolaire'} · {reportCardDetails.termName}</p>
                </header>
                <section className="mt-5 flex items-start gap-4">
                  {reportCardDetails.student.avatarUrl ? <img src={reportCardDetails.student.avatarUrl} alt="Photo de l’élève" className="h-24 w-20 rounded-md border border-[#D8E1DA] object-cover" /> : <div className="flex h-24 w-20 items-center justify-center rounded-md border border-dashed border-[#AAB7AE] text-center text-[10px] text-[#69736D]">Photo non renseignée</div>}
                  <div className="min-w-0 flex-1">
                    <h2 className="text-lg font-bold">{reportCardDetails.student.firstName} {reportCardDetails.student.lastName}</h2>
                    <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                      <p><span className="text-[#69736D]">Matricule :</span> <strong>{reportCardDetails.student.matricule || '—'}</strong></p>
                      <p><span className="text-[#69736D]">Classe :</span> <strong>{reportCardDetails.className}</strong></p>
                      <p><span className="text-[#69736D]">Date de naissance :</span> <strong>{formatReportCardDate(reportCardDetails.student.birthDate)}</strong></p>
                      <p><span className="text-[#69736D]">Période :</span> <strong>{reportCardDetails.termName}</strong></p>
                    </div>
                  </div>
                </section>
                <section className="mt-6">
                  <h3 className="mb-2 text-sm font-bold uppercase tracking-wide">Résultats par matière</h3>
                  {subjectResults.length === 0 ? <p className="rounded border border-dashed border-[#CBD5CE] p-4 text-xs text-[#69736D]">Aucune évaluation publiée pour cette période.</p> : (
                    <div className="overflow-hidden border border-[#DCE4DE]">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="bg-[#F0F4F1]"><tr><th className="p-2">Matière</th><th className="p-2 text-right">Moyenne /100</th><th className="p-2 text-right">Coef.</th><th className="p-2">Appréciation</th></tr></thead>
                        <tbody>{subjectResults.map((subject, index) => {
                          const average = !subject.hasMissing && subject.totalWeight > 0 ? subject.weightedTotal / subject.totalWeight : null;
                          return <tr key={subject.evaluations[0]?.subjectId || subject.subjectName} className={index % 2 ? 'bg-[#FAFBFA]' : ''}>
                            <td className="border-t border-[#E5EAE6] p-2"><strong>{subject.subjectName}</strong><div className="mt-1 space-y-1 text-[10px] text-[#69736D]">{subject.evaluations.map(evaluation => <p key={evaluation.id}>{evaluation.title} : <strong>{evaluation.score === null ? '—' : Number(evaluation.score).toFixed(2) + ' / ' + Number(evaluation.maxScore).toFixed(2)}</strong>{evaluation.comment ? ' · ' + evaluation.comment : ''}</p>)}</div></td>
                            <td className="border-t border-[#E5EAE6] p-2 text-right font-semibold">{average === null ? '—' : average.toFixed(2)}</td>
                            <td className="border-t border-[#E5EAE6] p-2 text-right">{subject.coefficient.toFixed(2)}</td>
                            <td className="border-t border-[#E5EAE6] p-2">{average === null ? 'Non évalué' : gradeAppreciation(average, 100)}</td>
                          </tr>;
                        })}</tbody>
                      </table>
                    </div>
                  )}
                </section>
                <section className={`mt-5 grid grid-cols-2 gap-3 ${reportCardDetails.reportCard.isFinalTerm ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
                  {reportCardDetails.reportCard.isFinalTerm && <div className="border border-[#DCE4DE] p-3">
                    <p className="text-[10px] text-[#69736D]">Moyenne générale annuelle</p>
                    {reportCardDetails.reportCard.annualAverage === null
                      ? <><p className="mt-1 text-sm font-bold">En attente</p><p className="text-xs text-[#69736D]">{reportCardDetails.reportCard.annualTermsCompleted}/4 trimestres disponibles</p></>
                      : <><p className="mt-1 text-xl font-black">{reportCardDetails.reportCard.annualAverage.toFixed(2)}<span className="text-xs font-medium"> /100</span></p><p className="text-xs text-[#69736D]">{(reportCardDetails.reportCard.annualAverage / 5).toFixed(2)} /20 · 4 trimestres</p></>}
                  </div>}
                  <div className="border border-[#DCE4DE] p-3"><p className="text-[10px] text-[#69736D]">Rang</p><p className="mt-1 text-xl font-black">#{reportCardDetails.reportCard.rank}</p><p className="text-xs text-[#69736D]">sur {reportCardDetails.reportCard.classSize} élèves</p></div>
                  <div className="border border-[#DCE4DE] p-3"><p className="text-[10px] text-[#69736D]">Absences</p><p className="mt-1 text-xl font-black">{reportCardDetails.reportCard.totalAbsences}</p></div>
                  <div className="border border-[#DCE4DE] p-3"><p className="text-[10px] text-[#69736D]">Mention</p><p className="mt-1 text-base font-bold">{reportCardDetails.reportCard.mention}</p></div>
                </section>
                <section className="mt-5">
                  <h3 className="text-sm font-bold uppercase tracking-wide">Appréciation générale</h3>
                  <div className="mt-2 min-h-16 border border-[#DCE4DE] p-3 text-xs text-[#69736D]">Appréciation du professeur principal non renseignée.</div>
                </section>
                <section className="mt-8 grid grid-cols-2 gap-8 text-center text-xs">
                  <div><p className="font-semibold">Signature du professeur principal</p><div className="mt-12 border-t border-[#87918A] pt-1 text-[#69736D]">Nom et signature</div></div>
                  <div><p className="font-semibold">Signature de la Direction</p><div className="mt-12 border-t border-[#87918A] pt-1 text-[#69736D]">Signature et cachet</div></div>
                </section>
                <footer className="mt-6 border-t border-[#DCE4DE] pt-2 text-center text-[9px] text-[#69736D]">Document officiel généré à partir des résultats publiés de l’établissement.</footer>
              </article>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
};

export default ReportCardsManager;
