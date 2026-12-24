import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Plus, Layers, BookOpen, GraduationCap, RefreshCw, Pencil, X } from 'lucide-react';

type ClassSubject = {
  id: string;
  classId: string;
  subjectId: string;
  name: string;
  code: string;
  maxScore: number;
  coefficient: number;
  teacherId: string | null;
  teacherName: string | null;
};

type TeacherOption = { id: string; fullName: string; matricule: string; specialty?: string };

export const ClassesAndSubjects: React.FC = () => {
  const { showToast } = useToast();
  const [classes, setClasses] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [classSubjects, setClassSubjects] = useState<ClassSubject[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingClassSubjects, setLoadingClassSubjects] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<'CLASSES' | 'SUBJECTS'>('CLASSES');

  const [newClassModal, setNewClassModal] = useState(false);
  const [className, setClassName] = useState('');
  const [classLevel, setClassLevel] = useState('Secondaire');
  const [newSubjectModal, setNewSubjectModal] = useState(false);
  const [subjectName, setSubjectName] = useState('');
  const [subjectCode, setSubjectCode] = useState('');
  const [coefficient, setCoefficient] = useState(1);

  const [classSubjectId, setClassSubjectId] = useState('');
  const [classSubjectMaxScore, setClassSubjectMaxScore] = useState(100);
  const [classSubjectCoefficient, setClassSubjectCoefficient] = useState(1);
  const [classSubjectTeacherId, setClassSubjectTeacherId] = useState('');

  const selectedClass = classes.find((item) => item.id === selectedClassId);

  const loadData = async () => {
    setLoading(true);
    try {
      const [classRows, subjectRows, teacherRows] = await Promise.all([
        apiFetch<any[]>('/classes'),
        apiFetch<any[]>('/subjects'),
        apiFetch<any[]>('/teachers?limit=100'),
      ]);
      setClasses(classRows || []);
      setSubjects(subjectRows || []);
      setTeachers(teacherRows || []);
      if (!selectedClassId && classRows?.length) setSelectedClassId(classRows[0].id);
    } catch (err: any) {
      showToast(err.message || 'Erreur de chargement.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadClassSubjects = async (classId: string) => {
    if (!classId) {
      setClassSubjects([]);
      return;
    }
    setLoadingClassSubjects(true);
    try {
      const rows = await apiFetch<ClassSubject[]>(`/classes/${encodeURIComponent(classId)}/subjects`);
      setClassSubjects(rows || []);
    } catch (err: any) {
      setClassSubjects([]);
      showToast(err.message || 'Impossible de charger les matières de cette classe.', 'error');
    } finally {
      setLoadingClassSubjects(false);
    }
  };

  useEffect(() => { loadData(); }, []);
  useEffect(() => { loadClassSubjects(selectedClassId); }, [selectedClassId]);

  const handleCreateClass = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !className.trim()) return;
    setSaving(true);
    try {
      const created = await apiFetch<any>('/classes', {
        method: 'POST',
        body: JSON.stringify({ name: className.trim(), level: classLevel }),
      });
      showToast('Classe ajoutée.', 'success');
      setNewClassModal(false);
      setClassName('');
      await loadData();
      if (created?.id) setSelectedClassId(created.id);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la création de la classe.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSubject = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !subjectName.trim() || !subjectCode.trim()) return;
    setSaving(true);
    try {
      await apiFetch('/subjects', {
        method: 'POST',
        body: JSON.stringify({ name: subjectName.trim(), code: subjectCode.trim().toUpperCase(), coefficient }),
      });
      showToast('Matière ajoutée au catalogue.', 'success');
      setNewSubjectModal(false);
      setSubjectName('');
      setSubjectCode('');
      await loadData();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la création de la matière.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveClassSubject = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !selectedClassId || !classSubjectId || !classSubjectTeacherId) return;
    if (!Number.isFinite(classSubjectMaxScore) || classSubjectMaxScore <= 0 || !Number.isInteger(classSubjectCoefficient) || classSubjectCoefficient < 1) {
      showToast('Sélectionnez un professeur et vérifiez le barème et le coefficient.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch(`/classes/${encodeURIComponent(selectedClassId)}/subjects`, {
        method: 'POST',
        body: JSON.stringify({
          subjectId: classSubjectId,
          maxScore: classSubjectMaxScore,
          coefficient: classSubjectCoefficient,
          teacherId: classSubjectTeacherId,
        }),
      });
      showToast('Configuration de la matière enregistrée.', 'success');
      setClassSubjectId('');
      setClassSubjectMaxScore(100);
      setClassSubjectCoefficient(1);
      setClassSubjectTeacherId('');
      await loadClassSubjects(selectedClassId);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la configuration de la matière.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const editClassSubject = (item: ClassSubject) => {
    setClassSubjectId(item.subjectId);
    setClassSubjectMaxScore(Number(item.maxScore));
    setClassSubjectCoefficient(Number(item.coefficient));
    setClassSubjectTeacherId(item.teacherId || '');
  };

  const availableSubjects = subjects.filter((subject) =>
    !classSubjects.some((assigned) => assigned.subjectId === subject.id && assigned.subjectId !== classSubjectId)
  );

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-[#DDE7E0] bg-gradient-to-br from-[#0B3D2E] to-[#145A43] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">Organisation pédagogique</p>
          <h2 className="mt-1 text-xl font-bold sm:text-2xl">Classes et matières</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-white/75">Organisez les classes, puis définissez pour chacune ses matières, ses barèmes et ses coefficients.</p>
        </div>
        <button type="button" onClick={() => { loadData(); if (selectedClassId) loadClassSubjects(selectedClassId); }} disabled={loading || loadingClassSubjects} className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-lg border border-white/30 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading || loadingClassSubjects ? 'animate-spin' : ''}`} />Actualiser
        </button>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69736D]">Classes</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{classes.length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69736D]">Matières au catalogue</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{subjects.length}</p></div>
        <div className="col-span-2 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:col-span-1"><p className="text-xs font-semibold text-[#69736D]">Matières configurées</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{classSubjects.length}</p></div>
      </div>

      <div className="flex flex-col gap-3 border-b border-[#E3EAE5] pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-lg border border-[#E3EAE5] bg-[#F4F7F4] p-1">
          <button onClick={() => setActiveTab('CLASSES')} className={`min-h-10 rounded-md px-4 text-xs font-bold transition ${activeTab === 'CLASSES' ? 'bg-white text-[#0B3D2E] shadow-sm' : 'text-[#69736D] hover:text-[#14251C]'}`}><span className="inline-flex items-center gap-2"><Layers className="h-4 w-4" />Classes</span></button>
          <button onClick={() => setActiveTab('SUBJECTS')} className={`min-h-10 rounded-md px-4 text-xs font-bold transition ${activeTab === 'SUBJECTS' ? 'bg-white text-[#0B3D2E] shadow-sm' : 'text-[#69736D] hover:text-[#14251C]'}`}><span className="inline-flex items-center gap-2"><BookOpen className="h-4 w-4" />Catalogue des matières</span></button>
        </div>
        <button onClick={() => activeTab === 'CLASSES' ? setNewClassModal(true) : setNewSubjectModal(true)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#0B3D2E] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#145A43]">
          <Plus className="h-4 w-4" />{activeTab === 'CLASSES' ? 'Ajouter une classe' : 'Ajouter une matière'}
        </button>
      </div>

      {loading ? <div className="rounded-xl border border-[#E3EAE5] bg-white p-10 text-center text-sm text-[#69736D]">Chargement de la structure…</div> : activeTab === 'CLASSES' ? (
        <>
          {classes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#C9D6CD] bg-white px-5 py-12 text-center">
              <GraduationCap className="mx-auto h-9 w-9 text-[#9BAAA0]" />
              <h3 className="mt-3 text-sm font-bold text-[#14251C]">Aucune classe enregistrée</h3>
              <p className="mt-1 text-xs text-[#69736D]">Créez une classe pour commencer sa configuration pédagogique.</p>
              <button onClick={() => setNewClassModal(true)} className="mt-4 rounded-lg bg-[#0B3D2E] px-4 py-2.5 text-xs font-bold text-white">Créer la première classe</button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {classes.map((item) => (
                  <button key={item.id} type="button" onClick={() => setSelectedClassId(item.id)} className={`rounded-xl border p-4 text-left transition ${selectedClassId === item.id ? 'border-[#0B3D2E] bg-[#F1F6F2] ring-1 ring-[#0B3D2E]' : 'border-[#E3EAE5] bg-white hover:border-[#B7C9BB]'}`}>
                    <div className="flex items-start justify-between gap-3"><span className="rounded-md bg-[#EAF3EC] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#17633D]">{item.level || 'Général'}</span><Layers className="h-5 w-5 text-[#8A9A8F]" /></div>
                    <h3 className="mt-4 text-lg font-bold text-[#14251C]">{item.name}</h3>
                    <p className="mt-1 text-xs text-[#69736D]">{selectedClassId === item.id ? 'Classe sélectionnée' : 'Configurer les matières de cette classe'}</p>
                  </button>
                ))}
              </div>

              {selectedClass && (
                <section className="space-y-4 rounded-2xl border border-[#DDE7E0] bg-white p-4 sm:p-5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div><p className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#17633D]">Programme de la classe</p><h3 className="mt-1 text-lg font-bold text-[#14251C]">{selectedClass.name}</h3><p className="mt-1 text-xs text-[#69736D]">Chaque matière possède son propre barème maximal et son coefficient pour cette classe.</p></div>
                    <span className="rounded-lg bg-[#EEF4F0] px-3 py-2 text-xs font-bold text-[#17633D]">{classSubjects.length} matière(s)</span>
                  </div>

                  <form onSubmit={handleSaveClassSubject} className="grid grid-cols-1 gap-3 rounded-xl border border-[#E3EAE5] bg-[#F8FAF8] p-3 sm:grid-cols-2 lg:grid-cols-5">
                    <label className="text-xs font-semibold text-[#46534B] sm:col-span-2 lg:col-span-2">Matière
                      <select required value={classSubjectId} onChange={(event) => setClassSubjectId(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm">
                        <option value="">Sélectionner une matière</option>
                        {availableSubjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name} ({subject.code})</option>)}
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-[#46534B] sm:col-span-2 lg:col-span-2">Professeur responsable
                      <select required value={classSubjectTeacherId} onChange={(event) => setClassSubjectTeacherId(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm">
                        <option value="">Sélectionner le professeur</option>
                        {teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.fullName || teacher.matricule}{teacher.specialty ? ` · ${teacher.specialty}` : ''}</option>)}
                      </select>
                      {teachers.length === 0 && <span className="mt-1 block text-[11px] font-normal text-[#A15C19]">Aucun professeur enregistré dans cet établissement.</span>}
                    </label>
                    <label className="text-xs font-semibold text-[#46534B]">Barème maximal
                      <input type="number" required min="0.01" step="0.01" value={classSubjectMaxScore} onChange={(event) => setClassSubjectMaxScore(Number(event.target.value))} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm" />
                    </label>
                    <label className="text-xs font-semibold text-[#46534B]">Coefficient
                      <input type="number" required min="1" max="1000" step="1" value={classSubjectCoefficient} onChange={(event) => setClassSubjectCoefficient(Number(event.target.value))} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm" />
                    </label>
                    <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-5">
                      <button type="submit" disabled={saving || !classSubjectId || !classSubjectTeacherId} className="min-h-10 rounded-lg bg-[#0B3D2E] px-4 text-xs font-bold text-white disabled:opacity-50">{saving ? 'Enregistrement…' : classSubjects.some((item) => item.subjectId === classSubjectId) ? 'Mettre à jour la matière' : 'Ajouter à cette classe'}</button>
                      {classSubjectId && <button type="button" onClick={() => { setClassSubjectId(''); setClassSubjectMaxScore(100); setClassSubjectCoefficient(1); setClassSubjectTeacherId(''); }} className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-[#D8E1DA] px-3 text-xs font-semibold text-[#46534B]"><X className="h-3.5 w-3.5" />Réinitialiser</button>}
                    </div>
                  </form>

                  {loadingClassSubjects ? <p className="py-5 text-center text-xs text-[#69736D]">Chargement des matières…</p> : classSubjects.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#C9D6CD] px-4 py-8 text-center"><BookOpen className="mx-auto h-7 w-7 text-[#9BAAA0]" /><p className="mt-2 text-sm font-semibold text-[#46534B]">Aucune matière affectée à cette classe</p><p className="mt-1 text-xs text-[#69736D]">Sélectionnez une matière du catalogue et définissez son barème.</p></div>
                  ) : (
                    <div className="overflow-hidden rounded-xl border border-[#E3EAE5]">
                      <div className="hidden overflow-x-auto sm:block"><table className="w-full text-left text-sm"><thead className="bg-[#F4F7F4] text-[10px] uppercase tracking-wide text-[#69736D]"><tr><th className="px-4 py-3">Matière</th><th className="px-4 py-3">Code</th><th className="px-4 py-3">Barème</th><th className="px-4 py-3">Coefficient</th><th className="px-4 py-3">Professeur responsable</th><th className="px-4 py-3 text-right">Action</th></tr></thead><tbody className="divide-y divide-[#EDF1ED]">{classSubjects.map((item) => <tr key={item.id}><td className="px-4 py-3 font-semibold text-[#14251C]">{item.name}</td><td className="px-4 py-3 font-mono text-xs text-[#69736D]">{item.code}</td><td className="px-4 py-3 font-semibold text-[#14251C]">/{item.maxScore}</td><td className="px-4 py-3">{item.coefficient}</td><td className="px-4 py-3">{item.teacherName || 'Non affecté'}</td><td className="px-4 py-3 text-right"><button type="button" onClick={() => editClassSubject(item)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[#D8E1DA] px-3 text-xs font-semibold text-[#17633D]"><Pencil className="h-3.5 w-3.5" />Modifier</button></td></tr>)}</tbody></table></div>
                      <div className="space-y-2 p-3 sm:hidden">{classSubjects.map((item) => <article key={item.id} className="flex items-center justify-between gap-3 rounded-lg border border-[#E3EAE5] p-3"><div className="min-w-0"><h4 className="truncate text-sm font-bold text-[#14251C]">{item.name}</h4><p className="mt-1 text-[11px] text-[#69736D]">{item.code} · Barème /{item.maxScore} · Coef. {item.coefficient}</p><p className="mt-1 text-[11px] font-medium text-[#17633D]">Professeur : {item.teacherName || 'Non affecté'}</p></div><button type="button" onClick={() => editClassSubject(item)} aria-label={`Modifier ${item.name}`} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-[#D8E1DA] px-2.5 text-xs font-semibold text-[#17633D]"><Pencil className="h-3.5 w-3.5" />Modifier</button></article>)}</div>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </>
      ) : (
        subjects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#C9D6CD] bg-white px-5 py-12 text-center"><BookOpen className="mx-auto h-9 w-9 text-[#9BAAA0]" /><h3 className="mt-3 text-sm font-bold text-[#14251C]">Catalogue vide</h3><p className="mt-1 text-xs text-[#69736D]">Créez les matières réutilisables dans les différentes classes.</p><button onClick={() => setNewSubjectModal(true)} className="mt-4 rounded-lg bg-[#0B3D2E] px-4 py-2.5 text-xs font-bold text-white">Ajouter la première matière</button></div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-[#E3EAE5] bg-white"><div className="hidden overflow-x-auto sm:block"><table className="w-full text-left text-sm"><thead className="bg-[#F4F7F4] text-[11px] uppercase tracking-wide text-[#69736D]"><tr><th className="px-4 py-3">Matière</th><th className="px-4 py-3">Code</th><th className="px-4 py-3">Coefficient par défaut</th></tr></thead><tbody className="divide-y divide-[#EDF1ED]">{subjects.map((item) => <tr key={item.id}><td className="px-4 py-3 font-semibold text-[#14251C]">{item.name}</td><td className="px-4 py-3 font-mono text-xs text-[#0B3D2E]">{item.code}</td><td className="px-4 py-3">{item.coefficient || 1}</td></tr>)}</tbody></table></div><div className="space-y-2 p-3 sm:hidden">{subjects.map((item) => <article key={item.id} className="flex items-center justify-between gap-3 rounded-lg border border-[#E3EAE5] p-3"><div className="min-w-0"><h3 className="truncate text-sm font-bold text-[#14251C]">{item.name}</h3><p className="mt-1 font-mono text-[11px] text-[#69736D]">{item.code}</p></div><span className="text-xs font-semibold text-[#69736D]">Coef. {item.coefficient || 1}</span></article>)}</div></div>
        )
      )}

      {newClassModal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-labelledby="create-class-title"><div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6"><div className="mb-5"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#0B3D2E]">Structure pédagogique</p><h3 id="create-class-title" className="mt-1 text-lg font-bold text-[#14251C]">Créer une classe</h3></div><form onSubmit={handleCreateClass} className="space-y-4"><label className="block text-xs font-semibold text-[#46534B]">Nom de la classe *<input type="text" required maxLength={80} placeholder="Ex. : NS4, 9e AF…" value={className} onChange={(event) => setClassName(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm" /></label><label className="block text-xs font-semibold text-[#46534B]">Niveau *<select value={classLevel} onChange={(event) => setClassLevel(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm"><option value="Fondamentale">Fondamentale</option><option value="Secondaire">Secondaire</option><option value="Professionnel">Professionnel</option></select></label><div className="flex flex-col-reverse gap-2 border-t border-[#EDF1ED] pt-4 sm:flex-row sm:justify-end"><button type="button" onClick={() => setNewClassModal(false)} className="min-h-11 rounded-lg border border-[#D8E1DA] px-4 text-sm font-semibold text-[#46534B]">Annuler</button><button type="submit" disabled={saving || !className.trim()} className="min-h-11 rounded-lg bg-[#0B3D2E] px-4 text-sm font-bold text-white disabled:opacity-50">{saving ? 'Création…' : 'Créer la classe'}</button></div></form></div></div>}

      {newSubjectModal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-labelledby="create-subject-title"><div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6"><div className="mb-5"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#0B3D2E]">Catalogue pédagogique</p><h3 id="create-subject-title" className="mt-1 text-lg font-bold text-[#14251C]">Créer une matière</h3><p className="mt-1 text-xs text-[#69736D]">La matière pourra ensuite être ajoutée aux classes avec un barème propre à chacune.</p></div><form onSubmit={handleCreateSubject} className="space-y-4"><label className="block text-xs font-semibold text-[#46534B]">Nom de la matière *<input type="text" required maxLength={100} placeholder="Ex. : Mathématiques" value={subjectName} onChange={(event) => setSubjectName(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm" /></label><label className="block text-xs font-semibold text-[#46534B]">Code / sigle *<input type="text" required maxLength={10} placeholder="Ex. : MATH" value={subjectCode} onChange={(event) => setSubjectCode(event.target.value.toUpperCase())} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 font-mono text-sm uppercase" /></label><label className="block text-xs font-semibold text-[#46534B]">Coefficient par défaut<input type="number" min={1} max={1000} step={1} required value={coefficient} onChange={(event) => setCoefficient(Number(event.target.value) || 1)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm" /></label><div className="flex flex-col-reverse gap-2 border-t border-[#EDF1ED] pt-4 sm:flex-row sm:justify-end"><button type="button" onClick={() => setNewSubjectModal(false)} className="min-h-11 rounded-lg border border-[#D8E1DA] px-4 text-sm font-semibold text-[#46534B]">Annuler</button><button type="submit" disabled={saving || !subjectName.trim() || !subjectCode.trim()} className="min-h-11 rounded-lg bg-[#0B3D2E] px-4 text-sm font-bold text-white disabled:opacity-50">{saving ? 'Création…' : 'Créer la matière'}</button></div></form></div></div>}
    </section>
  );
};

export default ClassesAndSubjects;
