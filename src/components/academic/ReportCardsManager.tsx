import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Award, Printer, Calculator, CheckCircle2 } from 'lucide-react';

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
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0A0A0A]">Bulletins Scolaires Officiels</h2>
          <p className="text-xs text-[#69736D]">Calcul automatique des moyennes pondérées et classements</p>
        </div>
        <div className="flex gap-2 self-start">
          <button
            onClick={handleGenerateBulletins}
            disabled={generating || !selectedClassId}
            className="px-4 py-2.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer shadow-xs"
          >
            <Calculator className="w-4 h-4" />
            <span>{generating ? 'Calcul en cours...' : 'Calculer les bulletins'}</span>
          </button>
          <button
            onClick={handlePrint}
            disabled={bulletins.length === 0}
            className="px-4 py-2.5 border border-[#E8ECEA] bg-white hover:bg-[#F7F8F7] text-xs font-semibold text-[#0A0A0A] rounded-xl flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
          >
            <Printer className="w-4 h-4 text-[#0B3D2E]" />
            <span>Imprimer</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 bg-white p-4 rounded-2xl border border-[#E8ECEA] shadow-xs">
        <div>
          <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Classe</label>
          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="px-3 py-2 border border-[#E8ECEA] rounded-xl text-xs font-semibold focus:border-[#18A66A] focus:outline-none"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Période</label>
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="px-3 py-2 border border-[#E8ECEA] rounded-xl text-xs font-semibold focus:border-[#18A66A] focus:outline-none"
          >
            <option value="TRIMESTRE_1">1er Trimestre</option>
            <option value="TRIMESTRE_2">2ème Trimestre</option>
            <option value="TRIMESTRE_3">3ème Trimestre</option>
            <option value="EXAMEN_FINAL">Examen Final</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E8ECEA] overflow-hidden shadow-xs print:border-none print:shadow-none">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] uppercase text-[10px] tracking-wider font-semibold">
              <tr>
                <th className="p-3.5">Rang</th>
                <th className="p-3.5">Élève</th>
                <th className="p-3.5">Moyenne Générale / 100</th>
                <th className="p-3.5">Moyenne sur 20</th>
                <th className="p-3.5">Mention Officielle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECEA]">
              {bulletins.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-[#69736D]">
                    {loading ? 'Chargement...' : 'Aucun bulletin calculé pour cette période.'}
                  </td>
                </tr>
              ) : (
                bulletins.map((b, idx) => {
                  const avg = Number(b.generalAverage || 0);
                  const avg20 = (avg / 5).toFixed(2);
                  return (
                    <tr key={b.id || idx} className="hover:bg-[#F7F8F7]/50">
                      <td className="p-3.5 font-mono font-bold text-[#0B3D2E] text-sm">
                        {b.rank || idx + 1}
                        <span className="text-[10px] text-[#69736D]">
                          {idx === 0 ? 'er' : 'ème'}
                        </span>
                      </td>
                      <td className="p-3.5 font-bold text-[#0A0A0A]">{b.studentName}</td>
                      <td className="p-3.5 font-mono font-black text-sm text-[#0B3D2E]">{avg.toFixed(2)}</td>
                      <td className="p-3.5 font-mono font-bold text-[#0A0A0A]">{avg20} / 20</td>
                      <td className="p-3.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            avg >= 70
                              ? 'bg-[#18A66A]/15 text-[#0B3D2E]'
                              : avg >= 50
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {b.mention || (avg >= 70 ? 'Bien' : avg >= 50 ? 'Passable' : 'Insuffisant')}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default ReportCardsManager;
