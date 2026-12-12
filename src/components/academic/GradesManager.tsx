import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Award, Plus, Check } from 'lucide-react';

export const GradesManager: React.FC = () => {
  const { showToast } = useToast();
  const [classes, setClasses] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [period, setPeriod] = useState('TRIMESTRE_1');
  const [students, setStudents] = useState<any[]>([]);
  const [grades, setGrades] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function init() {
      try {
        const [cData, sData] = await Promise.all([
          apiFetch<any[]>('/classes').catch(() => []),
          apiFetch<any[]>('/subjects').catch(() => []),
        ]);
        setClasses(cData || []);
        setSubjects(sData || []);
        if (cData && cData.length > 0) setSelectedClassId(cData[0].id);
        if (sData && sData.length > 0) setSelectedSubjectId(sData[0].id);
      } catch (err: any) {
        showToast(err.message || 'Erreur d’initialisation.', 'error');
      }
    }
    init();
  }, []);

  useEffect(() => {
    if (!selectedClassId) return;
    async function loadStudentsAndGrades() {
      setLoading(true);
      try {
        const [stRes, grRes] = await Promise.all([
          apiFetch<any[]>(`/classes/${selectedClassId}/students`).catch(() => []),
          selectedSubjectId
            ? apiFetch<any[]>(
                `/grades?classId=${selectedClassId}&subjectId=${selectedSubjectId}&period=${period}`
              ).catch(() => [])
            : [],
        ]);
        setStudents(stRes || []);
        const gMap: Record<string, number> = {};
        (grRes || []).forEach((g) => {
          gMap[g.studentId] = Number(g.score);
        });
        setGrades(gMap);
      } catch (err: any) {
        showToast(err.message || 'Erreur lors du chargement des notes.', 'error');
      } finally {
        setLoading(false);
      }
    }
    loadStudentsAndGrades();
  }, [selectedClassId, selectedSubjectId, period]);

  const handleGradeChange = (studentId: string, val: string) => {
    const num = parseFloat(val);
    setGrades((prev) => ({
      ...prev,
      [studentId]: isNaN(num) ? 0 : num,
    }));
  };

  const handleSaveGrades = async () => {
    if (!selectedClassId || !selectedSubjectId) {
      showToast('Veuillez sélectionner une classe et une matière.', 'error');
      return;
    }
    setSaving(true);
    try {
      const records = Object.entries(grades).map(([studentId, score]) => ({
        studentId,
        subjectId: selectedSubjectId,
        period,
        score,
        maxScore: 100,
      }));
      await apiFetch('/grades/bulk', {
        method: 'POST',
        body: JSON.stringify({ records }),
      });
      showToast('Notes enregistrées avec succès !', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de l’enregistrement des notes.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0A0A0A]">Carnet de Notes & Évaluations</h2>
          <p className="text-xs text-[#69736D]">Saisie des notes périodiques par matière</p>
        </div>
        <button
          onClick={handleSaveGrades}
          disabled={saving || students.length === 0}
          className="px-4 py-2.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer shadow-xs self-start"
        >
          <Check className="w-4 h-4" />
          <span>{saving ? 'Enregistrement...' : 'Enregistrer les notes'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-4 rounded-2xl border border-[#E8ECEA] shadow-xs">
        <div>
          <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Classe</label>
          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="w-full px-3 py-2 border border-[#E8ECEA] rounded-xl text-xs font-semibold focus:border-[#18A66A] focus:outline-none"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Matière</label>
          <select
            value={selectedSubjectId}
            onChange={(e) => setSelectedSubjectId(e.target.value)}
            className="w-full px-3 py-2 border border-[#E8ECEA] rounded-xl text-xs font-semibold focus:border-[#18A66A] focus:outline-none"
          >
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code}) - Coeff {s.coefficient || 1}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Période d'évaluation</label>
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="w-full px-3 py-2 border border-[#E8ECEA] rounded-xl text-xs font-semibold focus:border-[#18A66A] focus:outline-none"
          >
            <option value="TRIMESTRE_1">1er Trimestre (Novembre - Décembre)</option>
            <option value="TRIMESTRE_2">2ème Trimestre (Janvier - Mars)</option>
            <option value="TRIMESTRE_3">3ème Trimestre (Avril - Juin)</option>
            <option value="EXAMEN_FINAL">Examen Général de Fin d'Année</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E8ECEA] overflow-hidden shadow-xs">
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] uppercase text-[10px] tracking-wider font-semibold">
              <tr>
                <th className="p-3.5">Élève</th>
                <th className="p-3.5">Note sur 100</th>
                <th className="p-3.5">Note ramenée sur 20</th>
                <th className="p-3.5">Mention indicative</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECEA]">
              {students.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-[#69736D]">
                    {loading ? 'Chargement...' : 'Aucun élève dans cette classe.'}
                  </td>
                </tr>
              ) : (
                students.map((st) => {
                  const score = grades[st.id] ?? '';
                  const score20 = typeof score === 'number' ? (score / 5).toFixed(1) : '—';
                  const mention =
                    typeof score === 'number'
                      ? score >= 80
                        ? 'Très Bien'
                        : score >= 70
                        ? 'Bien'
                        : score >= 60
                        ? 'Assez Bien'
                        : score >= 50
                        ? 'Passable'
                        : 'Insuffisant'
                      : '—';

                  return (
                    <tr key={st.id} className="hover:bg-[#F7F8F7]/50">
                      <td className="p-3.5 font-bold text-[#0A0A0A]">{st.name}</td>
                      <td className="p-3.5">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={score}
                          placeholder="0 - 100"
                          onChange={(e) => handleGradeChange(st.id, e.target.value)}
                          className="w-24 px-3 py-1.5 border border-[#E8ECEA] rounded-lg text-xs font-mono font-bold text-[#0B3D2E] focus:border-[#18A66A] focus:outline-none"
                        />
                      </td>
                      <td className="p-3.5 font-mono font-semibold text-[#0A0A0A]">{score20} / 20</td>
                      <td className="p-3.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            typeof score === 'number' && score >= 50
                              ? 'bg-[#18A66A]/15 text-[#0B3D2E]'
                              : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {mention}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="divide-y divide-[#E8EDE9] md:hidden">
          {students.length === 0 ? <p className="px-4 py-10 text-center text-sm text-[#69736D]">{loading ? 'Chargement...' : 'Aucun élève dans cette classe.'}</p> : students.map((st) => {
            const score = grades[st.id] ?? '';
            const score20 = typeof score === 'number' ? (score / 5).toFixed(1) : '—';
            const mention = typeof score === 'number' ? score >= 80 ? 'Très Bien' : score >= 70 ? 'Bien' : score >= 60 ? 'Assez Bien' : score >= 50 ? 'Passable' : 'Insuffisant' : '—';
            return <article key={st.id} className="space-y-3 border-b border-[#E8EDE9] p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 truncate text-sm font-semibold text-[#17251D]">{st.name}</p>
                <span className="shrink-0 rounded-full bg-[#EAF7EF] px-2.5 py-1 text-[11px] font-semibold text-[#087C4B]">{mention}</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-[11px] font-semibold text-[#69766F]">Note sur 100
                  <input type="number" min={0} max={100} value={score} placeholder="0 – 100" onChange={(e) => handleGradeChange(st.id, e.target.value)} className="mobile-field mt-1 font-mono text-base font-bold text-[#087C4B]" />
                </label>
                <div className="flex flex-col justify-end rounded-xl bg-[#F4F7F4] p-3"><span className="text-[11px] text-[#69766F]">Équivalent sur 20</span><strong className="mt-1 text-lg tabular-nums text-[#17251D]">{score20} / 20</strong></div>
              </div>
            </article>;
          })}
        </div>
      </div>
    </div>
  );
};

export default GradesManager;
