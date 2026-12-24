import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';

type Row = { id: string; firstName: string; lastName: string; matricule?: string; avatarUrl?: string | null; birthDate?: string; className?: string; status?: string };
type Assessment = { id: string; classId: string; subjectId: string; termId: string; title: string; maxScore: number; weight: number; date: string; status: string };
type Term = { id: string; name: string; termNumber: number; academicYearName?: string; isCurrentAcademicYear?: boolean };
type GradeValue = { score: string; comment: string };
const getLocalDateString = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };

export const GradesManager: React.FC = () => {
  const { showToast } = useToast();
  const { user } = useAuth();
  const [permissions, setPermissions] = useState<string[]>([]);
  const canManageAssessments = user?.role === 'PROFESSEUR' || (user?.role === 'DIRECTION' && permissions.includes('academic.assessments.manage'));
  const canManageGrades = user?.role === 'PROFESSEUR' || (user?.role === 'DIRECTION' && permissions.includes('academic.grades.manage'));
  const [classes, setClasses] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [eligibleTeachers, setEligibleTeachers] = useState<any[]>([]);
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [terms, setTerms] = useState<Term[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [students, setStudents] = useState<Row[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [selectedTermId, setSelectedTermId] = useState('');
  const [selectedAssessmentId, setSelectedAssessmentId] = useState('');
  const [gradeValues, setGradeValues] = useState<Record<string, GradeValue>>({});
  const [studentSearch, setStudentSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [creating, setCreating] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newMaxScore, setNewMaxScore] = useState('100');
  const [newWeight, setNewWeight] = useState('1');
  const [newDate, setNewDate] = useState(getLocalDateString());

  useEffect(() => {
    if (user?.role !== 'DIRECTION') return;
    let cancelled = false;
    apiFetch<{ permissions: string[] }>('/auth/permissions')
      .then((data) => { if (!cancelled) setPermissions(Array.isArray(data.permissions) ? data.permissions : []); })
      .catch(() => { if (!cancelled) setPermissions([]); });
    return () => { cancelled = true; };
  }, [user?.role]);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<any[]>('/classes'),
      apiFetch<Term[]>('/terms'),
    ]).then(([classRows, termRows]) => {
      if (!active) return;
      setClasses(classRows || []);
      setTerms(termRows || []);
      setSelectedClassId(classRows?.[0]?.id || '');
      setSelectedSubjectId('');
      setSelectedTermId(termRows?.[0]?.id || '');
    }).catch((error: any) => {
      if (active) showToast(error.message || 'Impossible de charger les données académiques.', 'error');
    });
    return () => { active = false; };
  }, [showToast]);

  useEffect(() => {
    let active = true;
    setSubjects([]);
    setSelectedSubjectId('');
    async function loadClassSubjects() {
      if (!selectedClassId) return;
      try {
        const rows = await apiFetch<any[]>(`/academic/eligible-subjects?classId=${encodeURIComponent(selectedClassId)}`);
        if (!active) return;
        const available = Array.isArray(rows) ? rows : [];
        setSubjects(available);
        setSelectedSubjectId(current => available.some(item => item.id === current) ? current : (available[0]?.id || ''));
      } catch (error: any) {
        if (active) {
          setSubjects([]);
          showToast(error.message || 'Impossible de charger les matières de cette classe.', 'error');
        }
      }
    }
    loadClassSubjects();
    return () => { active = false; };
  }, [selectedClassId, showToast]);

  useEffect(() => {
    let active = true;
    async function loadEligibleTeachers() {
      if (user?.role !== 'DIRECTION' || !canManageAssessments || !selectedClassId || !selectedSubjectId) {
        setEligibleTeachers([]);
        setSelectedTeacherId('');
        return;
      }
      try {
        const query = new URLSearchParams({ classId: selectedClassId, subjectId: selectedSubjectId });
        const rows = await apiFetch<any[]>(`/academic/eligible-teachers?${query.toString()}`);
        if (!active) return;
        setEligibleTeachers(rows || []);
        setSelectedTeacherId(rows?.[0]?.id || '');
      } catch (error: any) {
        if (active) {
          setEligibleTeachers([]);
          setSelectedTeacherId('');
          showToast(error.message || 'Impossible de charger les enseignants affectés.', 'error');
        }
      }
    }
    loadEligibleTeachers();
    return () => { active = false; };
  }, [user?.role, canManageAssessments, selectedClassId, selectedSubjectId, showToast]);

  useEffect(() => {
    let active = true;
    async function loadAssessments() {
      if (!selectedClassId) { setAssessments([]); setSelectedAssessmentId(''); return; }
      try {
        const rows = await apiFetch<Assessment[]>('/assessments');
        if (!active) return;
        const filtered = (rows || []).filter(item =>
          item.classId === selectedClassId &&
          (!selectedSubjectId || item.subjectId === selectedSubjectId) &&
          (!selectedTermId || item.termId === selectedTermId)
        );
        setAssessments(filtered);
        setSelectedAssessmentId(current => filtered.some(item => item.id === current) ? current : (filtered[0]?.id || ''));
      } catch (error: any) {
        if (active) showToast(error.message || 'Impossible de charger les évaluations.', 'error');
      }
    }
    loadAssessments();
    return () => { active = false; };
  }, [selectedClassId, selectedSubjectId, selectedTermId, showToast]);

  useEffect(() => {
    let active = true;
    async function loadStudentsAndGrades() {
      if (!selectedClassId || !selectedAssessmentId) {
        setStudents([]);
        setGradeValues({});
        return;
      }
      setLoading(true);
      try {
        const studentRows: Row[] = [];
        let page = 1;
        let hasMore = true;
        while (hasMore) {
          const response = await apiFetch<any>(`/students?classId=${encodeURIComponent(selectedClassId)}&limit=100&page=${page}&paginated=true`);
          studentRows.push(...(response?.data || []).filter((student: Row) => student.status === 'ENROLLED'));
          hasMore = Boolean(response?.pagination?.hasMore);
          page += 1;
        }
        const gradeRows = await apiFetch<any[]>(`/assessments/${encodeURIComponent(selectedAssessmentId)}/grades`);
        if (!active) return;
        setStudents(studentRows);
        const next: Record<string, GradeValue> = {};
        (gradeRows || []).forEach(grade => {
          next[grade.studentId] = { score: String(grade.score), comment: grade.comment || '' };
        });
        setGradeValues(next);
      } catch (error: any) {
        if (active) {
          setStudents([]);
          setGradeValues({});
          showToast(error.message || 'Impossible de charger les élèves et les notes.', 'error');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadStudentsAndGrades();
    return () => { active = false; };
  }, [selectedClassId, selectedAssessmentId, showToast]);

  const selectedAssessment = assessments.find(item => item.id === selectedAssessmentId);
  const canEditSelectedGrades = Boolean(selectedAssessment && canManageGrades && (
    user?.role === 'PROFESSEUR'
      ? selectedAssessment.status === 'DRAFT'
      : ['DRAFT', 'SUBMITTED'].includes(selectedAssessment.status)
  ));
  const filteredStudents = useMemo(() => {
    const term = studentSearch.trim().toLocaleLowerCase('fr');
    return students.filter(student => !term || [student.firstName, student.lastName, student.matricule]
      .some(value => String(value || '').toLocaleLowerCase('fr').includes(term)));
  }, [students, studentSearch]);

  const gradedValues = students.flatMap(student => {
    const rawScore = gradeValues[student.id]?.score;
    if (typeof rawScore !== 'string' || rawScore.trim() === '') return [];
    const score = Number(rawScore);
    return Number.isFinite(score) && score >= 0 ? [score] : [];
  });
  const missingGradeCount = Math.max(0, students.length - gradedValues.length);
  const average = gradedValues.length ? gradedValues.reduce((sum, value) => sum + value, 0) / gradedValues.length : null;

  const updateGrade = (studentId: string, field: keyof GradeValue, value: string) => {
    setGradeValues(current => ({
      ...current,
      [studentId]: { score: current[studentId]?.score ?? '', comment: current[studentId]?.comment ?? '', [field]: value },
    }));
  };

  const createAssessment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManageAssessments || !selectedClassId || !selectedSubjectId || !selectedTermId || !newTitle.trim() || (user?.role === 'DIRECTION' && !selectedTeacherId)) {
      showToast('Classe, matière, période et titre sont obligatoires.', 'error');
      return;
    }
    const maxScore = Number(newMaxScore);
    const weight = Number(newWeight);
    if (!Number.isFinite(maxScore) || maxScore <= 0 || !Number.isFinite(weight) || weight <= 0) {
      showToast('La note maximale et le coefficient doivent être positifs.', 'error');
      return;
    }
    setCreating(true);
    try {
      const created = await apiFetch<Assessment>('/assessments', {
        method: 'POST',
        body: JSON.stringify({ classId: selectedClassId, subjectId: selectedSubjectId, termId: selectedTermId, teacherId: user?.role === 'DIRECTION' ? selectedTeacherId : undefined, title: newTitle.trim(), maxScore, weight, date: newDate }),
      });
      const rows = await apiFetch<Assessment[]>('/assessments');
      const filtered = (rows || []).filter(item => item.classId === selectedClassId && item.subjectId === selectedSubjectId && item.termId === selectedTermId);
      setAssessments(filtered);
      setSelectedAssessmentId(created.id);
      setNewTitle('');
      setShowCreateForm(false);
      showToast('Évaluation créée.', 'success');
    } catch (error: any) {
      showToast(error.message || 'Création de l’évaluation impossible.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const saveGrades = async () => {
    if (!canEditSelectedGrades || !selectedAssessment || !students.length) return;
    let gradesList: { studentId: string; score: number; comment: string }[];
    try {
      gradesList = students.flatMap(student => {
        const value = gradeValues[student.id];
        if (!value || value.score.trim() === '') return [];
        const score = Number(value.score);
        if (!Number.isFinite(score) || score < 0 || score > Number(selectedAssessment.maxScore)) {
          throw new Error(`La note de ${student.firstName} ${student.lastName} doit être comprise entre 0 et ${selectedAssessment.maxScore}.`);
        }
        return [{ studentId: student.id, score, comment: value.comment.trim() }];
      });
    } catch (error: any) {
      showToast(error.message || 'Une note est invalide.', 'error');
      return;
    }
    if (!gradesList.length) {
      showToast('Saisissez au moins une note avant l’enregistrement.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch(`/assessments/${encodeURIComponent(selectedAssessment.id)}/grades`, {
        method: 'POST',
        body: JSON.stringify({ gradesList }),
      });
      showToast('Notes enregistrées.', 'success');
    } catch (error: any) {
      showToast(error.message || 'Enregistrement des notes impossible.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const transitionAssessment = async () => {
    if (!selectedAssessment || transitioning || saving) return;
    const transitions: Record<string, string> = {
      DRAFT: 'SUBMITTED',
      SUBMITTED: 'APPROVED',
      APPROVED: 'PUBLISHED',
      PUBLISHED: 'LOCKED',
    };
    const targetStatus = transitions[selectedAssessment.status];
    if (!targetStatus || (user?.role === 'DIRECTION' && !canManageAssessments) || (user?.role === 'PROFESSEUR' && selectedAssessment.status !== 'DRAFT')) return;

    setTransitioning(true);
    try {
      const result = await apiFetch<{ success: boolean; status: string }>(`/assessments/${encodeURIComponent(selectedAssessment.id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: targetStatus }),
      });
      if (!result?.success || result.status !== targetStatus) {
        throw new Error('Le serveur n’a pas confirmé le nouveau statut de l’évaluation.');
      }
      // The transition endpoint is authoritative. Avoid a second list request that could
      // fail after the status has already been committed on the server.
      setAssessments(current => current.map(item =>
        item.id === selectedAssessment.id ? { ...item, status: result.status } : item
      ));
      showToast(`Évaluation passée au statut ${result.status}.`, 'success');
    } catch (error: any) {
      showToast(error.message || 'Transition de l’évaluation refusée.', 'error');
    } finally {
      setTransitioning(false);
    }
  };

  return (
    <section className="space-y-5">
      <header className="flex flex-col gap-3 rounded-xl bg-[#0B3D2E] p-5 text-white sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-white/70">Évaluations pédagogiques</p>
          <h2 className="mt-1 text-2xl font-bold">Carnet de notes</h2>
          <p className="mt-1 text-sm text-white/80">Les notes sont rattachées à une évaluation, une classe, une matière et une période scolaire.</p>
        </div>
        {canManageAssessments && <button type="button" onClick={() => setShowCreateForm(value => !value)} className="min-h-11 rounded-lg border border-white/40 px-4 py-2 text-sm font-semibold hover:bg-white/10">
          {showCreateForm ? 'Fermer' : 'Créer une évaluation'}
        </button>}
      </header>

      {showCreateForm && canManageAssessments && (
        <form onSubmit={createAssessment} className="grid gap-3 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:grid-cols-2">
          <label className="text-xs font-semibold text-[#46534B] sm:col-span-2">Titre de l’évaluation
            <input value={newTitle} onChange={event => setNewTitle(event.target.value)} required maxLength={160} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm" />
          </label>
          {user?.role === 'DIRECTION' && <label className="text-xs font-semibold text-[#46534B] sm:col-span-2">Enseignant affecté
            <select value={selectedTeacherId} onChange={event => setSelectedTeacherId(event.target.value)} required disabled={eligibleTeachers.length === 0} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm">
              {eligibleTeachers.length === 0 && <option value="">Aucun enseignant affecté à cette classe et matière</option>}
              {eligibleTeachers.map(teacher => <option key={teacher.id} value={teacher.id}>{teacher.fullName} · {teacher.matricule}</option>)}
            </select>
          </label>}
          <label className="text-xs font-semibold text-[#46534B]">Note maximale
            <input type="number" min="0.01" step="0.01" value={newMaxScore} onChange={event => setNewMaxScore(event.target.value)} required className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm" />
          </label>
          <label className="text-xs font-semibold text-[#46534B]">Coefficient
            <input type="number" min="0.01" step="0.01" value={newWeight} onChange={event => setNewWeight(event.target.value)} required className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm" />
          </label>
          <label className="text-xs font-semibold text-[#46534B]">Date
            <input type="date" value={newDate} onChange={event => setNewDate(event.target.value)} required className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm" />
          </label>
          <div className="flex items-end"><button type="submit" disabled={creating || (user?.role === 'DIRECTION' && eligibleTeachers.length === 0)} className="min-h-11 w-full rounded-lg bg-[#0B3D2E] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{creating ? 'Création…' : 'Créer l’évaluation'}</button></div>
        </form>
      )}

      <div className="grid gap-3 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-semibold text-[#46534B]">Classe
          <select value={selectedClassId} onChange={event => setSelectedClassId(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm">
            {classes.map(item => <option key={item.id} value={item.id}>{item.name} · {item.academicYearName || 'Année scolaire'}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-[#46534B]">Matière
          <select value={selectedSubjectId} onChange={event => setSelectedSubjectId(event.target.value)} disabled={!subjects.length} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm disabled:bg-[#F5F7F5]">
            {!subjects.length && <option value="">Aucune matière affectée à cette classe</option>}
            {subjects.map(item => <option key={item.id} value={item.id}>{item.name} ({item.code})</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-[#46534B]">Période scolaire
          <select value={selectedTermId} onChange={event => setSelectedTermId(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm">
            {terms.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-[#46534B]">Évaluation
          <select value={selectedAssessmentId} onChange={event => setSelectedAssessmentId(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm">
            {assessments.map(item => <option key={item.id} value={item.id}>{item.title} · {item.status}</option>)}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-xs text-[#69736D]">Élèves chargés</p><p className="mt-1 text-2xl font-bold tabular-nums">{students.length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-xs text-[#69736D]">Notes saisies</p><p className="mt-1 text-2xl font-bold tabular-nums">{gradedValues.length}</p><p className="mt-1 text-xs text-[#69736D]">{missingGradeCount} note(s) manquante(s)</p></div>
        <div className="col-span-2 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:col-span-1"><p className="text-xs text-[#69736D]">Moyenne saisie</p><p className="mt-1 text-2xl font-bold tabular-nums">{average === null ? '—' : average.toFixed(2)}</p></div>
      </div>

      <div className="rounded-xl border border-[#E3EAE5] bg-white p-3">
        <label className="block text-xs font-semibold text-[#46534B]">Rechercher un élève
          <input type="search" value={studentSearch} onChange={event => setStudentSearch(event.target.value)} placeholder="Nom ou matricule" className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm" />
        </label>
      </div>

      {!selectedAssessment ? (
        <div className="rounded-xl border border-dashed border-[#C9D6CD] bg-white p-8 text-center text-sm text-[#69736D]">
          {classes.length && subjects.length && terms.length ? 'Aucune évaluation pour cette sélection. Créez une évaluation pour commencer.' : 'Les classes, matières et périodes scolaires doivent être configurées avant la saisie des notes.'}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#E3EAE5] bg-white">
          <div className="flex flex-col gap-2 border-b border-[#E3EAE5] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div><h3 className="font-bold text-[#14251C]">{selectedAssessment.title}</h3><div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#69736D]"><span>Note maximale : {selectedAssessment.maxScore}</span><span>Coefficient : {selectedAssessment.weight}</span><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${selectedAssessment.status === 'SUBMITTED' ? 'bg-amber-100 text-amber-800' : selectedAssessment.status === 'APPROVED' ? 'bg-blue-100 text-blue-800' : selectedAssessment.status === 'PUBLISHED' ? 'bg-emerald-100 text-emerald-800' : selectedAssessment.status === 'LOCKED' ? 'bg-slate-200 text-slate-700' : 'bg-slate-100 text-slate-700'}`}>{({ DRAFT: 'Brouillon', SUBMITTED: 'Soumise', APPROVED: 'Approuvée', PUBLISHED: 'Publiée', LOCKED: 'Verrouillée' } as Record<string, string>)[selectedAssessment.status] || selectedAssessment.status}</span></div></div>
            <div className="flex flex-wrap gap-2">
              {user?.role === 'DIRECTION' && canManageAssessments && selectedAssessment.status !== 'LOCKED' && <button type="button" onClick={transitionAssessment} disabled={transitioning || saving || (selectedAssessment.status === 'DRAFT' && missingGradeCount > 0)} className="min-h-11 rounded-lg border border-[#0B3D2E] px-4 py-2 text-sm font-semibold text-[#0B3D2E] disabled:cursor-not-allowed disabled:opacity-50">{transitioning ? 'Traitement…' : selectedAssessment.status === 'DRAFT' ? 'Soumettre' : selectedAssessment.status === 'SUBMITTED' ? 'Approuver' : selectedAssessment.status === 'APPROVED' ? 'Publier' : 'Verrouiller'}</button>}
              {user?.role === 'PROFESSEUR' && selectedAssessment.status === 'DRAFT' && <button type="button" onClick={transitionAssessment} disabled={transitioning || saving || missingGradeCount > 0} className="min-h-11 rounded-lg border border-[#0B3D2E] px-4 py-2 text-sm font-semibold text-[#0B3D2E] disabled:cursor-not-allowed disabled:opacity-50">{transitioning ? 'Soumission…' : 'Soumettre l’évaluation'}</button>}
              {canManageGrades && <button type="button" onClick={saveGrades} disabled={saving || loading || students.length === 0 || !canEditSelectedGrades} className="min-h-11 rounded-lg bg-[#0B3D2E] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Enregistrement…' : 'Enregistrer les notes'}</button>}
            </div>
          </div>
          {user?.role === 'PROFESSEUR' && selectedAssessment.status !== 'DRAFT' && <p className="mx-4 mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">Notes soumises : elles sont maintenant en lecture seule pendant la vérification par la Direction.</p>}
          {user?.role === 'DIRECTION' && selectedAssessment.status === 'SUBMITTED' && <p className="mx-4 mt-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">Le professeur a soumis les notes. Vérifiez les résultats avant de les approuver et de les publier.</p>}
          {loading ? <p className="p-8 text-center text-sm text-[#69736D]">Chargement…</p> : students.length === 0 ? <p className="p-8 text-center text-sm text-[#69736D]">Aucun élève trouvé pour cette classe.</p> : (
            <div className="divide-y divide-[#E8ECEA]">
              {filteredStudents.map(student => {
                const value = gradeValues[student.id] || { score: '', comment: '' };
                const score = value.score === '' ? null : Number(value.score);
                return <article key={student.id} className="grid gap-3 p-4 md:grid-cols-[minmax(0,1fr)_150px_minmax(180px,1fr)] md:items-center">
                  <div className="flex min-w-0 items-center gap-3">{student.avatarUrl ? <img src={student.avatarUrl} alt="" className="h-11 w-11 shrink-0 rounded-full border border-[#E3EAE5] object-cover" loading="lazy" /> : <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#E3EAE5] bg-[#EAF0EB] text-xs font-bold text-[#315C43]">{student.firstName?.[0]}{student.lastName?.[0]}</span>}<div className="min-w-0"><p className="font-semibold text-[#14251C]">{student.firstName} {student.lastName}</p><p className="text-xs text-[#69736D]">{student.matricule || 'Matricule non renseigné'}{student.birthDate ? ' · ' + String(student.birthDate).slice(0, 10).split('-').reverse().join('/') : ''}</p></div></div>
                  <label className="text-xs font-semibold text-[#46534B]">Note / {selectedAssessment.maxScore}
                    <input type="number" min="0" max={selectedAssessment.maxScore} step="0.01" value={value.score} onChange={event => updateGrade(student.id, 'score', event.target.value)} disabled={!canEditSelectedGrades} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 font-mono text-sm" />
                  </label>
                  <label className="text-xs font-semibold text-[#46534B]">Commentaire pédagogique
                    <input value={value.comment} onChange={event => updateGrade(student.id, 'comment', event.target.value)} maxLength={500} disabled={!canEditSelectedGrades} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm" />
                  </label>
                  <p className="text-xs text-[#69736D] md:col-span-3">{score === null || !Number.isFinite(score) ? 'Aucune note saisie' : `Équivalent : ${((score / Number(selectedAssessment.maxScore)) * 20).toFixed(2)} / 20`}</p>
                </article>;
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default GradesManager;
