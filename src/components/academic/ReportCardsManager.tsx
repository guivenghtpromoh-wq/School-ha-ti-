import React, { useState, useEffect } from 'react';
import { SchoolClass, Bulletin, Term } from '../../types/index.ts';
import { apiRequest } from '../../api/client.ts';
import { Award, Printer, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';

export const ReportCardsManager: React.FC = () => {
  const { organization } = useAuth();
  const { showToast } = useToast();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [terms, setTerms] = useState<Term[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedTermId, setSelectedTermId] = useState('');
  const [bulletins, setBulletins] = useState<Bulletin[]>([]);
  const [selectedBulletin, setSelectedBulletin] = useState<Bulletin | null>(null);
  const [generating, setGenerating] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const loadInitial = async () => {
      try {
        const [clsList, trmList] = await Promise.all([
          apiRequest<SchoolClass[]>('/classes'),
          apiRequest<Term[]>('/terms'),
        ]);
        setClasses(clsList);
        setTerms(trmList);
        if (clsList.length > 0) setSelectedClassId(clsList[0].id);
        if (trmList.length > 0) setSelectedTermId(trmList[0].id);
      } catch (err) {
        console.error(err);
      }
    };
    loadInitial();
  }, []);

  const fetchBulletins = async () => {
    if (!selectedClassId || !selectedTermId) return;
    try {
      setLoading(true);
      const data = await apiRequest<Bulletin[]>(
        `/bulletins?classId=${selectedClassId}&termId=${selectedTermId}`
      );
      setBulletins(data);
      if (data.length > 0) {
        setSelectedBulletin(data[0]);
      } else {
        setSelectedBulletin(null);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBulletins();
  }, [selectedClassId, selectedTermId]);

  const handleGenerateBulletins = async () => {
    if (!selectedClassId || !selectedTermId) return;
    setGenerating(true);
    try {
      await apiRequest('/bulletins/generate', {
        method: 'POST',
        body: JSON.stringify({
          classId: selectedClassId,
          termId: selectedTermId,
        }),
      });
      showToast('Calcul des moyennes, rangs et génération des bulletins effectués avec succès.', 'success');
      await fetchBulletins();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la génération.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Selector header */}
      <div className="bg-white rounded-xl border border-[#E8ECEA] p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#69736D] mb-1">Classe</label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="px-3 py-1.5 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#69736D] mb-1">Période / Trimestre</label>
            <select
              value={selectedTermId}
              onChange={(e) => setSelectedTermId(e.target.value)}
              className="px-3 py-1.5 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
            >
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          onClick={handleGenerateBulletins}
          disabled={generating || !selectedClassId || !selectedTermId}
          className="flex items-center gap-2 px-4 py-2 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-semibold rounded-lg transition disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
          {generating ? 'Génération en cours...' : 'Calculer et générer les bulletins'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Bulletins list */}
        <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
          <div className="p-3.5 border-b border-[#E8ECEA] font-bold text-xs text-[#0A0A0A] uppercase tracking-wider">
            Bulletins de la classe ({bulletins.length})
          </div>

          <div className="divide-y divide-[#E8ECEA] max-h-[650px] overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-xs text-[#69736D]">Chargement...</div>
            ) : bulletins.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#69736D]">
                Aucun bulletin généré pour cette classe et cette période. Cliquez sur "Calculer et générer".
              </div>
            ) : (
              bulletins.map((b) => {
                const isSelected = selectedBulletin?.id === b.id;
                return (
                  <button
                    key={b.id}
                    onClick={() => setSelectedBulletin(b)}
                    className={`w-full text-left p-3 transition cursor-pointer ${
                      isSelected ? 'bg-[#F7F8F7] border-l-4 border-[#0B3D2E]' : 'hover:bg-[#F7F8F7]/50'
                    }`}
                  >
                    <div className="flex justify-between items-center mb-1">
                      <span className="font-semibold text-xs text-[#0A0A0A]">{b.studentName}</span>
                      <span className="text-xs font-bold text-[#0B3D2E]">{b.generalAverage.toFixed(2)} / 100</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-[#69736D]">
                      <span>Rang: {b.rank}e</span>
                      <span className="font-medium text-[#18A66A]">{b.mention}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Selected Official Bulletin View */}
        <div className="md:col-span-2 bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm p-6">
          {selectedBulletin ? (
            <div className="space-y-6">
              {/* Institutional Header */}
              <div className="flex items-start justify-between border-b-2 border-[#0B3D2E] pb-4">
                <div>
                  <h1 className="text-base font-bold text-[#0A0A0A] uppercase tracking-wide">
                    {organization?.name || 'ÉTABLISSEMENT SCOLAIRE'}
                  </h1>
                  <p className="text-[11px] text-[#69736D]">
                    {organization?.address || 'Non renseigné'} · Code : {organization?.code || 'Non renseigné'}
                  </p>
                  <p className="text-[11px] font-semibold text-[#0B3D2E] mt-1">BULLETIN DE NOTES OFFICIEL</p>
                </div>
                <button
                  onClick={() => window.print()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E8ECEA] text-xs font-medium hover:bg-[#F7F8F7] cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Imprimer
                </button>
              </div>

              {/* Student identification */}
              <div className="grid grid-cols-2 gap-4 bg-[#F7F8F7] p-3 rounded-lg text-xs">
                <div>
                  <span className="text-[#69736D] block">Nom et prénom de l'élève :</span>
                  <span className="font-bold text-[#0A0A0A] text-sm">{selectedBulletin.studentName}</span>
                </div>
                <div>
                  <span className="text-[#69736D] block">Matricule & Classe :</span>
                  <span className="font-semibold text-[#0A0A0A]">
                    {selectedBulletin.studentMatricule} — {selectedBulletin.className}
                  </span>
                </div>
              </div>

              {/* Subjects breakdown */}
              <table className="w-full text-left text-xs border border-[#E8ECEA]">
                <thead className="bg-[#F7F8F7] text-[#69736D] border-b border-[#E8ECEA]">
                  <tr>
                    <th className="p-2.5 font-semibold">Matière</th>
                    <th className="p-2.5 font-semibold text-center">Coeff</th>
                    <th className="p-2.5 font-semibold text-center">Moyenne (/100)</th>
                    <th className="p-2.5 font-semibold">Appréciation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8ECEA]">
                  {selectedBulletin.details?.subjects?.map((sub: any, idx: number) => (
                    <tr key={idx}>
                      <td className="p-2.5 font-medium text-[#0A0A0A]">{sub.subjectName}</td>
                      <td className="p-2.5 text-center text-[#69736D]">{sub.coefficient}</td>
                      <td className="p-2.5 text-center font-bold text-[#0B3D2E]">
                        {sub.average?.toFixed(1) || '-'}
                      </td>
                      <td className="p-2.5 text-[#69736D]">{sub.comment || 'Travail satisfaisant'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Summary and Signatures */}
              <div className="grid grid-cols-3 gap-4 pt-4 border-t border-[#E8ECEA] text-xs">
                <div className="p-3 bg-[#F7F8F7] rounded-lg">
                  <span className="text-[#69736D] block">Moyenne Générale :</span>
                  <span className="font-bold text-base text-[#0B3D2E]">
                    {selectedBulletin.generalAverage.toFixed(2)} / 100
                  </span>
                </div>
                <div className="p-3 bg-[#F7F8F7] rounded-lg">
                  <span className="text-[#69736D] block">Rang de l'élève :</span>
                  <span className="font-bold text-base text-[#0A0A0A]">{selectedBulletin.rank}e</span>
                </div>
                <div className="p-3 bg-[#F7F8F7] rounded-lg">
                  <span className="text-[#69736D] block">Mention du Conseil :</span>
                  <span className="font-bold text-sm text-[#18A66A]">{selectedBulletin.mention}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-8 pt-8 text-center text-xs text-[#69736D]">
                <div className="border-t border-dashed border-[#E8ECEA] pt-2">
                  <span>Visa du Professeur Principal</span>
                </div>
                <div className="border-t border-dashed border-[#E8ECEA] pt-2">
                  <span>Sceau et Signature de la Direction</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-16 text-center text-xs text-[#69736D]">
              <Award className="w-10 h-10 text-[#A8B0AC] mx-auto mb-2" />
              <p className="font-semibold text-[#0A0A0A]">Visualisation de Bulletin</p>
              <p className="mt-1">Sélectionnez un bulletin dans la liste à gauche pour afficher le document officiel.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
