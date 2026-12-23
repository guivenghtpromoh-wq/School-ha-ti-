import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { Printer, Calculator, Users, Trophy, GraduationCap } from 'lucide-react';

type Term = { id: string; name: string; termNumber: number; academicYearName?: string; isCurrentAcademicYear?: boolean };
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
          <button type="button" onClick={() => window.print()} disabled={bulletins.length === 0} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/40 px-4 py-2.5 text-sm font-semibold disabled:opacity-40">
            <Printer className="h-4 w-4" />Imprimer
          </button>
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
              <tbody className="divide-y divide-[#EDF1ED]">{bulletins.map(item => <tr key={item.id} className="hover:bg-[#F8FAF8]"><td className="px-4 py-3 font-mono font-bold">#{item.rank} / {item.classSize}</td><td className="px-4 py-3 font-semibold">{item.studentFirstName} {item.studentLastName}<span className="ml-2 text-xs font-normal text-[#69736D]">{item.studentMatricule}</span></td><td className="px-4 py-3">{item.className}</td><td className="px-4 py-3">{item.termName}</td><td className="px-4 py-3 font-mono font-bold">{Number(item.average).toFixed(2)}</td><td className="px-4 py-3 font-mono">{(Number(item.average) / 5).toFixed(2)}</td><td className="px-4 py-3">{item.totalAbsences}</td><td className="px-4 py-3">{item.mention}</td></tr>)}</tbody>
            </table></div>
          </div>
          <div className="space-y-3 md:hidden">{bulletins.map(item => <article key={item.id} className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-bold text-[#14251C]">{item.studentFirstName} {item.studentLastName}</p><p className="text-xs text-[#69736D]">{item.studentMatricule} · {item.className} · {item.termName}</p></div><span className="text-xs font-semibold">#{item.rank}/{item.classSize}</span></div><div className="mt-3 grid grid-cols-3 gap-2 border-t border-[#EDF1ED] pt-3"><div><p className="text-[10px] text-[#87918A]">Moyenne /100</p><p className="font-bold">{Number(item.average).toFixed(2)}</p></div><div><p className="text-[10px] text-[#87918A]">Absences</p><p className="font-bold">{item.totalAbsences}</p></div><div><p className="text-[10px] text-[#87918A]">Mention</p><p className="font-bold">{item.mention}</p></div></div></article>)}</div>
        </>
      }
    </section>
  );
};

export default ReportCardsManager;
