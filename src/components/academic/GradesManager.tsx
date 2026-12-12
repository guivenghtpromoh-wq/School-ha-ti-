import React, { useState, useEffect, useMemo } from 'react';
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
  const [studentSearch, setStudentSearch] = useState('');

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

  const filteredStudents = useMemo(() => { const term=studentSearch.trim().toLocaleLowerCase('fr'); return students.filter((student) => !term || [student.name, student.firstName, student.lastName, student.matricule].some((value) => String(value || '').toLocaleLowerCase('fr').includes(term))); }, [students, studentSearch]);
  const gradeStats = useMemo(() => { const values=students.map(student=>grades[student.id]).filter((value): value is number=>typeof value==='number'&&Number.isFinite(value)); return {graded:values.length,average:values.length?values.reduce((sum,value)=>sum+value,0)/values.length:0}; }, [students, grades]);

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
      <header className="flex flex-col gap-4 rounded-2xl border border-[#DDE7E0] bg-gradient-to-br from-[#0B3D2E] to-[#145A43] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">Évaluations pédagogiques</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">Carnet de notes</h2><p className="mt-2 text-sm leading-6 text-white/75">Saisissez et contrôlez les résultats selon la classe, la matière et la période sélectionnées.</p></div>
        <button
          onClick={handleSaveGrades}
          disabled={saving || students.length === 0}
          className="min-h-11 self-start rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-[#0B3D2E] transition hover:bg-[#F0F5F1] disabled:opacity-50"
        >
          <Check className="w-4 h-4" />
          <span>{saving ? 'Enregistrement...' : 'Enregistrer les notes'}</span>
        </button>
      </header>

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
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-[11px] font-semibold text-[#69736D]">Élèves de la classe</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{students.length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-[11px] font-semibold text-[#69736D]">Notes saisies</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{gradeStats.graded}</p></div>
        <div className="col-span-2 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:col-span-1"><p className="text-[11px] font-semibold text-[#69736D]">Moyenne actuelle /100</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#0B3D2E]">{gradeStats.graded?gradeStats.average.toFixed(1):'—'}</p></div>
      </div>
      <div className="rounded-xl border border-[#E3EAE5] bg-white p-3"><label className="block text-xs font-semibold text-[#46534B]">Rechercher un élève<input type="search" value={studentSearch} onChange={event=>setStudentSearch(event.target.value)} placeholder="Nom ou matricule…" className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm outline-none focus:border-[#0B3D2E]" /></label><p className="mt-2 text-[11px] text-[#69736D]">{filteredStudents.length} élève(s) affiché(s) sur {students.length}.</p></div>

      <div className="overflow-hidden rounded-xl border border-[#E3EAE5] bg-white">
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
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-[#69736D]">
                    {loading ? 'Chargement...' : 'Aucun élève ne correspond à la recherche.'}
                  </td>
                </tr>
              ) : (
                filteredStudents.map((st) => {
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
          {filteredStudents.length === 0 ? <p className="px-4 py-10 text-center text-sm text-[#69736D]">{loading ? 'Chargement...' : 'Aucun élève dans cette classe.'}</p> : filteredStudents.map((st) => {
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
