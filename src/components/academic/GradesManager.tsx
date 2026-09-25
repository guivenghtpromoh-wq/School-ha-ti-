import React, { useState, useEffect } from 'react';
import { Assessment, Grade, SchoolClass, Subject, Student } from '../../types/index.ts';
import { apiRequest } from '../../api/client.ts';
import { PlusCircle, CheckCircle, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';

export const GradesManager: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedAssessment, setSelectedAssessment] = useState<Assessment | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [loading, setLoading] = useState(true);

  // New assessment modal
  const [showNewModal, setShowNewModal] = useState(false);
  const [title, setTitle] = useState('');
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [maxScore, setMaxScore] = useState('100');
  const [weight, setWeight] = useState('1');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);

  // Grade edit input
  const [gradeInputs, setGradeInputs] = useState<Record<string, { score: string; comment: string; reason: string }>>({});
  const [savingGrades, setSavingGrades] = useState(false);

  const fetchMeta = async () => {
    try {
      setLoading(true);
      const [asmList, clsList, subList] = await Promise.all([
        apiRequest<Assessment[]>('/assessments'),
        apiRequest<SchoolClass[]>('/classes'),
        apiRequest<Subject[]>('/subjects'),
      ]);
      setAssessments(asmList);
      setClasses(clsList);
      setSubjects(subList);
      if (clsList.length > 0) setClassId(clsList[0].id);
      if (subList.length > 0) setSubjectId(subList[0].id);
      if (asmList.length > 0 && !selectedAssessment) {
        setSelectedAssessment(asmList[0]);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMeta();
  }, []);

  // Load students and grades when selected assessment changes
  useEffect(() => {
    if (!selectedAssessment) return;

    const loadGradesData = async () => {
      try {
        const [allStudents, existingGrades] = await Promise.all([
          apiRequest<Student[]>('/students'),
          apiRequest<Grade[]>(`/assessments/${selectedAssessment.id}/grades`),
        ]);

        const classStudents = allStudents.filter((s) => s.classId === selectedAssessment.classId);
        setStudents(classStudents);
        setGrades(existingGrades);

        const inputs: Record<string, { score: string; comment: string; reason: string }> = {};
        classStudents.forEach((s) => {
          const g = existingGrades.find((item) => item.studentId === s.id);
          inputs[s.id] = {
            score: g ? g.score.toString() : '',
            comment: g?.comment || '',
            reason: '',
          };
        });
        setGradeInputs(inputs);
      } catch (err) {
        console.error(err);
      }
    };

    loadGradesData();
  }, [selectedAssessment]);

  const handleCreateAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !classId || !subjectId) return;

    try {
      const created = await apiRequest<Assessment>('/assessments', {
        method: 'POST',
        body: JSON.stringify({
          title,
          classId,
          subjectId,
          maxScore: parseFloat(maxScore),
          weight: parseFloat(weight),
          date,
        }),
      });
      setShowNewModal(false);
      setTitle('');
      await fetchMeta();
      setSelectedAssessment(created);
      showToast('Évaluation créée avec succès.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la création de l’évaluation.', 'error');
    }
  };

  const handleSaveStudentGrade = async (studentId: string) => {
    if (!selectedAssessment) return;
    const input = gradeInputs[studentId];
    if (!input || input.score === '') return;

    try {
      await apiRequest(`/assessments/${selectedAssessment.id}/grades`, {
        method: 'POST',
        body: JSON.stringify({
          studentId,
          score: parseFloat(input.score),
          comment: input.comment,
          reason: input.reason || 'Saisie / Mise à jour ordinaire',
        }),
      });
      showToast('Note enregistrée avec traçabilité.', 'success');
      // Refresh grades
      const updated = await apiRequest<Grade[]>(`/assessments/${selectedAssessment.id}/grades`);
      setGrades(updated);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de l’enregistrement de la note.', 'error');
    }
  };

  const handleChangeStatus = async (status: string) => {
    if (!selectedAssessment) return;
    try {
      await apiRequest(`/assessments/${selectedAssessment.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setSelectedAssessment({ ...selectedAssessment, status: status as any });
      showToast(`Statut mis à jour: ${status}`, 'success');
      await fetchMeta();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex items-center justify-between border-b border-[#E8ECEA] pb-3">
        <div>
          <h2 className="text-sm font-bold text-[#0A0A0A] uppercase tracking-wider">
            Évaluations & Notes
          </h2>
          <p className="text-xs text-[#69736D]">
            Cycle de vie contrôlé : Brouillon → Soumis → Approuvé → Publié → Verrouillé.
          </p>
        </div>

        <button
          onClick={() => setShowNewModal(true)}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-medium transition cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" /> Nouvelle évaluation
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Left column: Assessments list */}
        <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
          <div className="p-3.5 border-b border-[#E8ECEA] font-bold text-xs text-[#0A0A0A] uppercase tracking-wider">
            Liste des devoirs & examens ({assessments.length})
          </div>

          <div className="divide-y divide-[#E8ECEA] max-h-[600px] overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-xs text-[#69736D]">Chargement...</div>
            ) : assessments.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#69736D]">
                Aucune évaluation créée. Cliquez sur "Nouvelle évaluation".
              </div>
            ) : (
              assessments.map((asm) => {
                const isSelected = selectedAssessment?.id === asm.id;
                return (
                  <button
                    key={asm.id}
                    onClick={() => setSelectedAssessment(asm)}
                    className={`w-full text-left p-3 transition cursor-pointer ${
                      isSelected ? 'bg-[#F7F8F7] border-l-4 border-[#0B3D2E]' : 'hover:bg-[#F7F8F7]/50'
                    }`}
                  >
                    <div className="flex justify-between items-start mb-1">
                      <span className="font-semibold text-xs text-[#0A0A0A] block">{asm.title}</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          asm.status === 'PUBLISHED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : asm.status === 'LOCKED'
                            ? 'bg-gray-100 text-gray-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {asm.status}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#69736D] block">
                      {asm.className} · {asm.subjectName} · Barème : /{asm.maxScore}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right 2 columns: Grades Grid */}
        <div className="md:col-span-2 bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm flex flex-col">
          {selectedAssessment ? (
            <>
              <div className="p-4 border-b border-[#E8ECEA] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-sm text-[#0A0A0A]">{selectedAssessment.title}</h3>
                  <span className="text-xs text-[#69736D]">
                    Classe : {selectedAssessment.className} · Barème : /{selectedAssessment.maxScore} (Coeff {selectedAssessment.weight})
                  </span>
                </div>

                {/* Workflow Buttons */}
                <div className="flex items-center gap-2">
                  {selectedAssessment.status === 'DRAFT' && (
                    <button
                      onClick={() => handleChangeStatus('SUBMITTED')}
                      className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg transition cursor-pointer"
                    >
                      Soumettre
                    </button>
                  )}

                  {user?.role === 'DIRECTION' && selectedAssessment.status === 'SUBMITTED' && (
                    <button
                      onClick={() => handleChangeStatus('APPROVED')}
                      className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition cursor-pointer"
                    >
                      Approuver
                    </button>
                  )}

                  {user?.role === 'DIRECTION' && selectedAssessment.status === 'APPROVED' && (
                    <button
                      onClick={() => handleChangeStatus('PUBLISHED')}
                      className="px-3 py-1 bg-[#18A66A] hover:bg-[#0B3D2E] text-white text-xs font-semibold rounded-lg transition cursor-pointer"
                    >
                      Publier officiellement
                    </button>
                  )}

                  {user?.role === 'DIRECTION' && selectedAssessment.status === 'PUBLISHED' && (
                    <button
                      onClick={() => handleChangeStatus('LOCKED')}
                      className="px-3 py-1 bg-gray-800 text-white text-xs font-semibold rounded-lg hover:bg-black transition cursor-pointer flex items-center gap-1"
                    >
                      <Lock className="w-3.5 h-3.5" /> Verrouiller
                    </button>
                  )}
                </div>
              </div>

              {/* Grades Table */}
              <div className="overflow-x-auto flex-1">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7F8F7] text-[#69736D]">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Matricule</th>
                      <th className="py-2.5 px-4 font-semibold">Élève</th>
                      <th className="py-2.5 px-4 font-semibold">Note /{selectedAssessment.maxScore}</th>
                      <th className="py-2.5 px-4 font-semibold">Appréciation</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8ECEA]">
                    {students.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-xs text-[#69736D]">
                          Aucun élève inscrit dans cette classe.
                        </td>
                      </tr>
                    ) : (
                      students.map((stu) => {
                        const input = gradeInputs[stu.id] || { score: '', comment: '', reason: '' };
                        const isLocked = selectedAssessment.status === 'LOCKED';
                        return (
                          <tr key={stu.id} className="hover:bg-[#F7F8F7]/50">
                            <td className="py-3 px-4 font-mono font-medium text-[#0B3D2E]">{stu.matricule}</td>
                            <td className="py-3 px-4 font-semibold text-[#0A0A0A]">
                              {stu.firstName} {stu.lastName}
                            </td>
                            <td className="py-3 px-4">
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                max={selectedAssessment.maxScore}
                                disabled={isLocked}
                                value={input.score}
                                onChange={(e) =>
                                  setGradeInputs({
                                    ...gradeInputs,
                                    [stu.id]: { ...input, score: e.target.value },
                                  })
                                }
                                placeholder="Note"
                                className="w-20 px-2 py-1 border border-[#E8ECEA] rounded text-xs focus:outline-none focus:border-[#18A66A] font-semibold"
                              />
                            </td>
                            <td className="py-3 px-4">
                              <input
                                type="text"
                                disabled={isLocked}
                                value={input.comment}
                                onChange={(e) =>
                                  setGradeInputs({
                                    ...gradeInputs,
                                    [stu.id]: { ...input, comment: e.target.value },
                                  })
                                }
                                placeholder="Commentaire facultatif"
                                className="w-full px-2 py-1 border border-[#E8ECEA] rounded text-xs focus:outline-none focus:border-[#18A66A]"
                              />
                            </td>
                            <td className="py-3 px-4 text-right">
                              {!isLocked && (
                                <button
                                  type="button"
                                  onClick={() => handleSaveStudentGrade(stu.id)}
                                  className="px-2.5 py-1 bg-[#0B3D2E] hover:bg-[#18A66A] text-white rounded text-[11px] font-medium transition cursor-pointer"
                                >
                                  Enregistrer
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="p-12 text-center text-xs text-[#69736D]">
              Sélectionnez une évaluation pour saisir ou consulter les notes.
            </div>
          )}
        </div>
      </div>

      {/* New Assessment Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-md w-full p-5 shadow-xl">
            <h3 className="text-sm font-bold text-[#0A0A0A] mb-3">Créer une nouvelle évaluation</h3>
            <form onSubmit={handleCreateAssessment} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Titre de l'évaluation</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Devoir de Contrôle N°1"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Classe</label>
                  <select
                    required
                    value={classId}
                    onChange={(e) => setClassId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Matière</label>
                  <select
                    required
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Note Max</label>
                  <input
                    type="number"
                    value={maxScore}
                    onChange={(e) => setMaxScore(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Pondération</label>
                  <input
                    type="number"
                    step="0.5"
                    value={weight}
                    onChange={(e) => setWeight(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Date</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-3 py-1.5 text-xs text-[#69736D] hover:text-[#0A0A0A] cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-medium rounded-lg transition cursor-pointer"
                >
                  Créer l'évaluation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
