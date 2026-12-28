import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { ClipboardList, Plus, CalendarDays } from 'lucide-react';

type Assignment = {
  id: string;
  title: string;
  description?: string;
  classId: string;
  className?: string;
  subjectId: string;
  subjectName?: string;
  teacherName?: string;
  dueDate: string;
  status: string;
};
type ClassOption = { id: string; name: string; level?: string };
type SubjectOption = { id: string; name: string; code: string };
type TeacherOption = { id: string; fullName: string };

const localToday = (() => { const date = new Date(); return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-'); })();
const formatDate = (value: string) => { const [year, month, day] = String(value).slice(0, 10).split('-'); return year && month && day ? `${day}/${month}/${year}` : '—'; };

const inputClass = 'mt-1 min-h-12 w-full rounded-xl border border-[#D8DED9] bg-white px-3 py-3 text-base outline-none focus:border-[#00A85F] focus:ring-2 focus:ring-[#00A85F]/10';

export const AssignmentsManager: React.FC = () => {
  const { showToast } = useToast();
  const { user } = useAuth();
  const isDirection = user?.role === 'DIRECTION';
  const [permissions, setPermissions] = useState<string[]>([]);
  const canCreate = user?.role === 'PROFESSEUR' || (isDirection && permissions.includes('academic.assignments.manage'));

  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [classFilter, setClassFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [assignmentRows, classRows, subjectRows, teacherRows] = await Promise.all([
        apiFetch<Assignment[]>(classFilter ? `/assignments?classId=${encodeURIComponent(classFilter)}` : '/assignments'),
        canCreate ? apiFetch<ClassOption[]>('/classes?limit=100') : Promise.resolve([]),
        canCreate ? apiFetch<SubjectOption[]>('/subjects') : Promise.resolve([]),
        isDirection ? apiFetch<TeacherOption[]>('/teachers?limit=100') : Promise.resolve([]),
      ]);
      setAssignments(Array.isArray(assignmentRows) ? assignmentRows : []);
      setClasses(Array.isArray(classRows) ? classRows : []);
      setSubjects(Array.isArray(subjectRows) ? subjectRows : []);
      setTeachers(Array.isArray(teacherRows) ? teacherRows.map((item: any) => ({ id: item.id, fullName: item.fullName || item.name || '' })) : []);
    } catch (error: any) {
      showToast(error.message || 'Impossible de charger les devoirs.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isDirection) return;
    let cancelled = false;
    apiFetch<{ permissions: string[] }>('/auth/permissions')
      .then((data) => { if (!cancelled) setPermissions(Array.isArray(data.permissions) ? data.permissions : []); })
      .catch(() => { if (!cancelled) setPermissions([]); });
    return () => { cancelled = true; };
  }, [isDirection]);

  useEffect(() => { void loadData(); }, [classFilter, user?.role, canCreate]);

  const filteredAssignments = useMemo(() => {
    const query = searchTerm.trim().toLocaleLowerCase('fr');
    if (!query) return assignments;
    return assignments.filter((item) => [item.title, item.description, item.className, item.subjectName, item.teacherName, item.status].some((value) => String(value || '').toLocaleLowerCase('fr').includes(query)));
  }, [assignments, searchTerm]);

  const resetForm = () => {
    setClassId('');
    setSubjectId('');
    setTeacherId('');
    setTitle('');
    setDescription('');
    setDueDate('');
  };

  const createAssignment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await apiFetch('/assignments', {
        method: 'POST',
        body: JSON.stringify({
          classId, subjectId, title: title.trim(), description: description.trim(), dueDate,
          ...(isDirection ? { teacherId } : {}),
        }),
      });
      showToast('Devoir publié pour la classe sélectionnée.', 'success');
      setModalOpen(false);
      resetForm();
      await loadData();
    } catch (error: any) {
      showToast(error.message || 'Impossible de publier ce devoir.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-[#DDE7E0] bg-gradient-to-br from-[#0B3D2E] to-[#145A43] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">Suivi pédagogique</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">Devoirs et travaux</h2><p className="mt-2 max-w-xl text-sm leading-6 text-white/75">Retrouvez les consignes, les matières, les classes concernées et les échéances de remise.</p></div>
        {canCreate && <button type="button" onClick={() => { resetForm(); setModalOpen(true); }} className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-[#0B3D2E] hover:bg-[#F0F5F1]"><Plus className="h-4 w-4" />Publier un devoir</button>}
      </header>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69736D]">Devoirs chargés</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{assignments.length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69736D]">Résultats affichés</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{filteredAssignments.length}</p></div>
        <div className="col-span-2 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:col-span-1"><p className="text-xs font-semibold text-[#69736D]">Mode d’affichage</p><p className="mt-2 text-sm font-bold text-[#17633D]">Adapté à l’appareil</p></div>
      </div>
      <div className="rounded-xl border border-[#E3EAE5] bg-white p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(220px,0.7fr)_auto] sm:items-end">
          <label className="block text-xs font-semibold text-[#46534B]">Rechercher un devoir
            <input type="search" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Titre, matière, enseignant…" className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm outline-none focus:border-[#0B3D2E] focus:ring-2 focus:ring-[#0B3D2E]/10" />
          </label>
          {canCreate && <label className="block text-xs font-semibold text-[#46534B]">Filtrer par classe
            <select value={classFilter} onChange={(event) => setClassFilter(event.target.value)} className={inputClass}><option value="">Toutes les classes autorisées</option>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}{item.level ? ` — ${item.level}` : ''}</option>)}</select>
          </label>}
          <button type="button" onClick={() => void loadData()} disabled={loading} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#D8DED9] px-4 py-2.5 text-sm font-semibold text-[#46534B] disabled:opacity-50"><CalendarDays className="h-4 w-4" />{loading?'Chargement…':'Actualiser'}</button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-[#E8ECEA] bg-white">
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="border-b border-[#E8ECEA] bg-[#F7F8F7] text-[10px] uppercase tracking-wide text-[#69736D]"><tr><th className="p-3.5">Devoir</th><th className="p-3.5">Classe</th><th className="p-3.5">Matière</th><th className="p-3.5">Enseignant</th><th className="p-3.5">Date limite</th><th className="p-3.5">État</th></tr></thead>
            <tbody className="divide-y divide-[#E8ECEA]">
              {filteredAssignments.map((item) => (
                <tr key={item.id}>
                  <td className="p-3.5"><p className="font-bold text-[#0A0A0A]">{item.title}</p>{item.description && <p className="mt-1 max-w-md whitespace-pre-wrap text-[11px] text-[#69736D]">{item.description}</p>}</td>
                  <td className="p-3.5">{item.className || '—'}</td>
                  <td className="p-3.5">{item.subjectName || '—'}</td>
                  <td className="p-3.5">{item.teacherName || '—'}</td>
                  <td className="p-3.5"><span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3 text-[#69736D]" />{item.dueDate ? formatDate(item.dueDate) : '—'}</span></td>
                  <td className="p-3.5"><span className="rounded-md bg-[#EFF5F1] px-2 py-1 text-[10px] font-semibold text-[#0B3D2E]">{item.status}</span></td>
                </tr>
              ))}
              {filteredAssignments.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-[#69736D]">{loading ? 'Chargement…' : 'Aucun devoir publié dans cet espace.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

        <div className="divide-y divide-[#E8EDE9] md:hidden">
          {filteredAssignments.map((item) => <article key={item.id} className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <h3 className="min-w-0 text-sm font-semibold text-[#17251D]">{item.title}</h3>
              <span className="shrink-0 rounded-full bg-[#EAF7EF] px-2.5 py-1 text-[10px] font-semibold text-[#087C4B]">{item.status}</span>
            </div>
            {item.description && <p className="whitespace-pre-wrap text-xs leading-5 text-[#69766F]">{item.description}</p>}
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
              <div><dt className="text-[#87928C]">Classe</dt><dd className="mt-1 font-medium text-[#26372E]">{item.className || '—'}</dd></div>
              <div><dt className="text-[#87928C]">Matière</dt><dd className="mt-1 font-medium text-[#26372E]">{item.subjectName || '—'}</dd></div>
              <div><dt className="text-[#87928C]">Enseignant</dt><dd className="mt-1 font-medium text-[#26372E]">{item.teacherName || '—'}</dd></div>
              <div><dt className="text-[#87928C]">Date limite</dt><dd className="mt-1 font-medium text-[#26372E]">{item.dueDate ? formatDate(item.dueDate) : '—'}</dd></div>
            </dl>
          </article>)}
          {filteredAssignments.length === 0 && <p className="p-8 text-center text-sm text-[#69766F]">{loading ? 'Chargement…' : 'Aucun devoir publié dans cet espace.'}</p>}
        </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="assignment-modal-title">
          <div className="max-h-[min(92dvh,900px)] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#E8ECEA] bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5">
            <div className="flex items-start justify-between gap-3"><div><h3 id="assignment-modal-title" className="text-base font-bold">Publier un devoir</h3><p className="mt-1 text-xs text-[#69736D]">Le serveur vérifie les relations avec la classe, la matière et l’enseignant.</p></div><button type="button" onClick={() => setModalOpen(false)} aria-label="Fermer" className="px-2 text-lg text-[#69736D]">×</button></div>
            <form onSubmit={createAssignment} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold">Classe *
                  <select required value={classId} onChange={(event) => setClassId(event.target.value)} className={inputClass}><option value="">Choisir une classe</option>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
                </label>
                <label className="text-xs font-semibold">Matière *
                  <select required value={subjectId} onChange={(event) => setSubjectId(event.target.value)} className={inputClass}><option value="">Choisir une matière</option>{subjects.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.code})</option>)}</select>
                </label>
                {isDirection && <label className="text-xs font-semibold sm:col-span-2">Enseignant responsable *
                  <select required value={teacherId} onChange={(event) => setTeacherId(event.target.value)} className={inputClass}><option value="">Choisir un enseignant</option>{teachers.map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}</select>
                </label>}
                <label className="text-xs font-semibold sm:col-span-2">Titre du devoir *
                  <input required maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} className={inputClass} />
                </label>
                <label className="text-xs font-semibold sm:col-span-2">Consignes
                  <textarea rows={4} maxLength={3000} value={description} onChange={(event) => setDescription(event.target.value)} className={inputClass} />
                </label>
                <label className="text-xs font-semibold sm:col-span-2">Date limite de remise *
                  <input required type="date" min={localToday} value={dueDate} onChange={(event) => setDueDate(event.target.value)} className={inputClass} />
                </label>
              </div>
              <div className="flex justify-end gap-2 border-t border-[#E8ECEA] pt-3"><button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-[#D8DED9] px-4 py-2 text-xs font-semibold">Annuler</button><button type="submit" disabled={saving || !classId || !subjectId || !title.trim() || !dueDate || (isDirection && !teacherId)} className="rounded-lg bg-[#0B3D2E] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{saving ? 'Publication…' : 'Publier le devoir'}</button></div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};

export default AssignmentsManager;
