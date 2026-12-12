import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Printer, Calculator, Users, Trophy, GraduationCap } from 'lucide-react';

export const ReportCardsManager: React.FC = () => {
  const { showToast } = useToast();
  const [classes, setClasses] = useState<any[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [period, setPeriod] = useState('TRIMESTRE_1');
  const [bulletins, setBulletins] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    async function loadClasses() {
      try {
        const data = await apiFetch<any[]>('/classes');
        setClasses(data || []);
        if (data && data.length > 0) setSelectedClassId(data[0].id);
      } catch (err: any) {
        showToast(err.message || 'Erreur lors du chargement des classes.', 'error');
      }
    }
    loadClasses();
  }, []);

  const loadBulletins = async () => {
    if (!selectedClassId) return;
    setLoading(true);
    try {
      const data = await apiFetch<any[]>(`/bulletins?classId=${selectedClassId}&period=${period}`);
      setBulletins(data || []);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du chargement des bulletins.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBulletins();
  }, [selectedClassId, period]);

  const handleGenerateBulletins = async () => {
    setGenerating(true);
    try {
      await apiFetch('/bulletins/calculate', {
        method: 'POST',
        body: JSON.stringify({ classId: selectedClassId, period }),
      });
      showToast('Bulletins calculés et générés avec succès !', 'success');
      loadBulletins();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du calcul des bulletins.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-[#DDE7E0] bg-gradient-to-br from-[#0B3D2E] to-[#145A43] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="max-w-xl">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">Résultats académiques</p>
          <h2 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">Bulletins scolaires</h2>
          <p className="mt-2 text-sm leading-6 text-white/75">Consultez les résultats par classe et par période, calculez les moyennes et préparez les bulletins à imprimer.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={handleGenerateBulletins} disabled={generating || !selectedClassId} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-[#0B3D2E] transition hover:bg-[#F0F5F1] disabled:cursor-not-allowed disabled:opacity-50">
            <Calculator className="h-4 w-4" />{generating ? 'Calcul en cours…' : 'Calculer'}
          </button>
          <button onClick={handlePrint} disabled={bulletins.length === 0} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/30 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10 disabled:opacity-40">
            <Printer className="h-4 w-4" />Imprimer
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-center gap-2 text-xs font-semibold text-[#69736D]"><Users className="h-4 w-4 text-[#0B3D2E]" />Bulletins disponibles</div><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{bulletins.length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-center gap-2 text-xs font-semibold text-[#69736D]"><Trophy className="h-4 w-4 text-[#B8872B]" />Meilleure moyenne</div><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{bulletins.length ? Math.max(...bulletins.map((b) => Number(b.generalAverage || 0))).toFixed(2) : '—'}<span className="ml-1 text-sm font-medium text-[#87918A]">/100</span></p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-center gap-2 text-xs font-semibold text-[#69736D]"><GraduationCap className="h-4 w-4 text-[#0B3D2E]" />Classe sélectionnée</div><p className="mt-2 truncate text-lg font-bold text-[#14251C]">{classes.find((c) => c.id === selectedClassId)?.name || 'Aucune classe'}</p></div>
      </div>

      <div className="rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-5">
        <div className="mb-4"><h3 className="text-sm font-bold text-[#14251C]">Paramètres de consultation</h3><p className="mt-1 text-xs text-[#69736D]">Choisissez une classe et une période scolaire.</p></div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-[#46534B]">Classe
            <select value={selectedClassId} onChange={(e) => setSelectedClassId(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm text-[#14251C] outline-none focus:border-[#0B3D2E] focus:ring-2 focus:ring-[#0B3D2E]/10">
              {classes.length === 0 && <option value="">Aucune classe disponible</option>}
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-[#46534B]">Période
            <select value={period} onChange={(e) => setPeriod(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm text-[#14251C] outline-none focus:border-[#0B3D2E] focus:ring-2 focus:ring-[#0B3D2E]/10">
              <option value="TRIMESTRE_1">1er trimestre</option><option value="TRIMESTRE_2">2e trimestre</option><option value="TRIMESTRE_3">3e trimestre</option><option value="EXAMEN_FINAL">Examen final</option>
            </select>
          </label>
        </div>
      </div>

      <div className="flex items-end justify-between gap-3"><div><h3 className="text-base font-bold text-[#14251C]">Classement des élèves</h3><p className="mt-1 text-xs text-[#69736D]">{bulletins.length} résultat(s) pour la période choisie</p></div><span className="rounded-md bg-[#EEF4F0] px-2.5 py-1 text-[11px] font-semibold text-[#0B3D2E]">{period.replaceAll('_', ' ')}</span></div>
      {loading ? <div className="rounded-xl border border-[#E3EAE5] bg-white p-10 text-center text-sm text-[#69736D]">Chargement des bulletins…</div> : bulletins.length === 0 ? <div className="rounded-xl border border-dashed border-[#C9D6CD] bg-white px-5 py-12 text-center"><GraduationCap className="mx-auto h-9 w-9 text-[#9BAAA0]" /><h4 className="mt-3 text-sm font-bold text-[#14251C]">Aucun bulletin disponible</h4><p className="mx-auto mt-1 max-w-md text-xs leading-5 text-[#69736D]">Aucun résultat n’a été calculé pour cette classe et cette période. Vérifiez les notes, puis lancez le calcul.</p></div> : (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-[#E3EAE5] bg-white md:block">
            <div className="overflow-x-auto"><table className="w-full text-left text-sm">
              <thead className="bg-[#F4F7F4] text-[11px] uppercase tracking-wide text-[#69736D]"><tr><th className="px-4 py-3">Rang</th><th className="px-4 py-3">Élève</th><th className="px-4 py-3">Moyenne / 100</th><th className="px-4 py-3">Moyenne / 20</th><th className="px-4 py-3">Mention</th></tr></thead>
              <tbody className="divide-y divide-[#EDF1ED]">{bulletins.map((b,idx)=>{const avg=Number(b.generalAverage||0);return <tr key={b.id||idx} className="hover:bg-[#F8FAF8]"><td className="px-4 py-3 font-mono font-bold text-[#0B3D2E]">#{b.rank||idx+1}</td><td className="px-4 py-3 font-semibold text-[#14251C]">{b.studentName}</td><td className="px-4 py-3 font-mono font-bold text-[#0B3D2E]">{avg.toFixed(2)}</td><td className="px-4 py-3 font-mono text-[#34423A]">{(avg/5).toFixed(2)} / 20</td><td className="px-4 py-3"><span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${avg>=70?'bg-[#E7F3EA] text-[#17633D]':avg>=50?'bg-[#EEF3FA] text-[#345A86]':'bg-[#FBEDEC] text-[#A33E38]'}`}>{b.mention||(avg>=70?'Bien':avg>=50?'Passable':'Insuffisant')}</span></td></tr>})}</tbody>
            </table></div>
          </div>
          <div className="space-y-3 md:hidden">{bulletins.map((b,idx)=>{const avg=Number(b.generalAverage||0);return <article key={b.id||idx} className="rounded-xl border border-[#E3EAE5] bg-white p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-[11px] font-semibold uppercase tracking-wide text-[#87918A]">Rang #{b.rank||idx+1}</p><h4 className="mt-1 truncate text-sm font-bold text-[#14251C]">{b.studentName}</h4></div><span className="rounded-full bg-[#EEF4F0] px-2.5 py-1 text-[11px] font-bold text-[#0B3D2E]">{b.mention||(avg>=70?'Bien':avg>=50?'Passable':'Insuffisant')}</span></div><div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#EDF1ED] pt-3"><div><p className="text-[10px] uppercase text-[#87918A]">Moyenne / 100</p><p className="mt-1 text-xl font-bold tabular-nums text-[#0B3D2E]">{avg.toFixed(2)}</p></div><div><p className="text-[10px] uppercase text-[#87918A]">Moyenne / 20</p><p className="mt-1 text-xl font-bold tabular-nums text-[#14251C]">{(avg/5).toFixed(2)}</p></div></div></article>})}</div>
        </>
      )}
    </section>
  );
};

export default ReportCardsManager;
