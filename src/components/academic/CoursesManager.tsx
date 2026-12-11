import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { BookOpen, Plus, FileText, ExternalLink, Layers } from 'lucide-react';

type Course = {
  id: string;
  title: string;
  description?: string;
  classId: string;
  className?: string;
  subjectId: string;
  subjectName?: string;
  teacherId: string;
  teacherName?: string;
  status: string;
};
type ClassOption = { id: string; name: string; level?: string };
type SubjectOption = { id: string; name: string; code: string };
type TeacherOption = { id: string; fullName: string };
type Lesson = { id: string; title: string; content?: string; videoUrl?: string; orderIndex: number };

const inputClass = 'mt-1 w-full rounded-lg border border-[#D8DED9] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#0B3D2E] focus:ring-2 focus:ring-[#0B3D2E]/10';

const isPlayableVideo = (value?: string) => {
  if (!value) return false;
  return /^https:\/\/[^\s]+\.(mp4|webm|ogg)(?:[?#][^\s]*)?$/i.test(value) || value.startsWith('/api/documents/');
};

export const CoursesManager: React.FC = () => {
  const { showToast } = useToast();
  const { user } = useAuth();
  const isDirection = user?.role === 'DIRECTION';
  const canManage = user?.role === 'DIRECTION' || user?.role === 'PROFESSEUR';

  const [courses, setCourses] = useState<Course[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [newModal, setNewModal] = useState(false);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [content, setContent] = useState('');
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [resourceUrl, setResourceUrl] = useState('');

  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [lessonsLoading, setLessonsLoading] = useState(false);
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonContent, setLessonContent] = useState('');
  const [lessonUrl, setLessonUrl] = useState('');
  const [lessonSaving, setLessonSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const requests = await Promise.all([
        apiFetch<Course[]>('/courses'),
        canManage ? apiFetch<SubjectOption[]>('/subjects') : Promise.resolve([]),
        canManage ? apiFetch<ClassOption[]>('/classes?limit=100') : Promise.resolve([]),
        isDirection ? apiFetch<TeacherOption[]>('/teachers?limit=100') : Promise.resolve([]),
      ]);
      setCourses(Array.isArray(requests[0]) ? requests[0] : []);
      setSubjects(Array.isArray(requests[1]) ? requests[1] : []);
      setClasses(Array.isArray(requests[2]) ? requests[2] : []);
      setTeachers(Array.isArray(requests[3]) ? requests[3].map((item: any) => ({ id: item.id, fullName: item.fullName || item.name || '' })) : []);
    } catch (err: any) {
      showToast(err.message || 'Impossible de charger les supports pédagogiques.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadData(); }, [user?.role]);

  const resetCourseForm = () => {
    setTitle('');
    setDescription('');
    setContent('');
    setClassId('');
    setSubjectId('');
    setTeacherId('');
    setResourceUrl('');
  };

  const handleCreateCourse = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await apiFetch('/courses', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          content: content.trim(),
          classId,
          subjectId,
          ...(isDirection ? { teacherId } : {}),
          resourceUrl: resourceUrl.trim(),
        }),
      });
      showToast('Support pédagogique publié.', 'success');
      setNewModal(false);
      resetCourseForm();
      await loadData();
    } catch (err: any) {
      showToast(err.message || 'Impossible de publier ce support.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openCourse = async (course: Course) => {
    setSelectedCourse(course);
    setLessons([]);
    setLessonsLoading(true);
    try {
      const data = await apiFetch<Lesson[]>(`/courses/${encodeURIComponent(course.id)}/lessons`);
      setLessons(Array.isArray(data) ? data : []);
    } catch (err: any) {
      showToast(err.message || 'Impossible de charger le contenu de ce cours.', 'error');
    } finally {
      setLessonsLoading(false);
    }
  };

  const handleAddLesson = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedCourse || lessonSaving) return;
    setLessonSaving(true);
    try {
      await apiFetch(`/courses/${encodeURIComponent(selectedCourse.id)}/lessons`, {
        method: 'POST',
        body: JSON.stringify({ title: lessonTitle.trim(), content: lessonContent.trim(), videoUrl: lessonUrl.trim(), orderIndex: lessons.length + 1 }),
      });
      setLessonTitle('');
      setLessonContent('');
      setLessonUrl('');
      const data = await apiFetch<Lesson[]>(`/courses/${encodeURIComponent(selectedCourse.id)}/lessons`);
      setLessons(Array.isArray(data) ? data : []);
      showToast('Leçon ajoutée au cours.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Impossible d’ajouter cette leçon.', 'error');
    } finally {
      setLessonSaving(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-[#0A0A0A]">Supports pédagogiques et leçons</h2>
          <p className="mt-1 text-xs text-[#69736D]">Publiez des contenus réels, associés à une classe, une matière et un enseignant responsable.</p>
        </div>
        {canManage && <button type="button" onClick={() => { resetCourseForm(); setNewModal(true); }} className="flex items-center gap-2 self-start rounded-lg bg-[#0B3D2E] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#092f24]"><Plus className="h-4 w-4" />Publier un support</button>}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {courses.map((course) => (
          <button key={course.id} type="button" onClick={() => void openCourse(course)} className="rounded-xl border border-[#E8ECEA] bg-white p-4 text-left transition hover:border-[#9AA9A0] hover:bg-[#FAFBFA]">
            <div className="flex items-start justify-between gap-3">
              <span className="rounded-md bg-[#EFF5F1] px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-[#0B3D2E]">{course.subjectName || 'Matière'}</span>
              <BookOpen className="h-4 w-4 text-[#69736D]" />
            </div>
            <h3 className="mt-3 text-sm font-bold text-[#0A0A0A]">{course.title}</h3>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#69736D]">{course.description || 'Aucune description.'}</p>
            <div className="mt-3 space-y-1 border-t border-[#E8ECEA] pt-3 text-[11px] text-[#69736D]">
              <p><span className="font-semibold text-[#34423A]">Classe :</span> {course.className || '—'}</p>
              <p><span className="font-semibold text-[#34423A]">Enseignant :</span> {course.teacherName || '—'}</p>
            </div>
            <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B3D2E]">Consulter le contenu <ExternalLink className="h-3 w-3" /></span>
          </button>
        ))}
        {courses.length === 0 && <div className="col-span-full rounded-xl border border-dashed border-[#D8DED9] bg-white p-8 text-center text-xs text-[#69736D]">{loading ? 'Chargement…' : 'Aucun support pédagogique publié pour cet établissement.'}</div>}
      </div>

      {selectedCourse && (
        <div className="rounded-xl border border-[#E8ECEA] bg-white p-4">
          <div className="flex flex-col gap-2 border-b border-[#E8ECEA] pb-3 sm:flex-row sm:items-start sm:justify-between">
            <div><p className="text-[10px] font-bold uppercase tracking-wide text-[#69736D]">Contenu du cours</p><h3 className="mt-1 text-sm font-bold text-[#0A0A0A]">{selectedCourse.title}</h3><p className="mt-1 text-xs text-[#69736D]">{selectedCourse.className} · {selectedCourse.subjectName}</p></div>
            <button type="button" onClick={() => setSelectedCourse(null)} className="self-start rounded-lg border border-[#D8DED9] px-3 py-1.5 text-xs font-semibold">Fermer</button>
          </div>
          <div className="space-y-3 py-3">
            {lessons.map((lesson) => (
              <article key={lesson.id} className="rounded-lg bg-[#F7F8F7] p-3">
                <div className="flex items-center gap-2"><FileText className="h-4 w-4 text-[#0B3D2E]" /><h4 className="text-xs font-bold text-[#0A0A0A]">{lesson.title}</h4></div>
                {lesson.content && <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[#46534B]">{lesson.content}</p>}
                {lesson.videoUrl && (isPlayableVideo(lesson.videoUrl) ? <video controls preload="metadata" playsInline className="mt-3 w-full max-h-[420px] rounded-lg bg-black" src={lesson.videoUrl}>Votre navigateur ne peut pas lire cette vidéo.</video> : <a href={lesson.videoUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#0B3D2E] underline"><ExternalLink className="h-3 w-3" />Ouvrir la ressource</a>)}
              </article>
            ))}
            {lessons.length === 0 && <p className="py-4 text-center text-xs text-[#69736D]">{lessonsLoading ? 'Chargement des leçons…' : 'Aucune leçon détaillée n’a encore été ajoutée.'}</p>}
          </div>
          {canManage && (
            <form onSubmit={handleAddLesson} className="mt-2 space-y-3 border-t border-[#E8ECEA] pt-4">
              <h4 className="text-xs font-bold text-[#0A0A0A]">Ajouter une leçon</h4>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold">Titre de la leçon *
                  <input required maxLength={180} value={lessonTitle} onChange={(event) => setLessonTitle(event.target.value)} className={inputClass} />
                </label>
                <label className="text-xs font-semibold">Lien de ressource HTTPS (facultatif)
                  <input type="url" value={lessonUrl} onChange={(event) => setLessonUrl(event.target.value)} placeholder="https://" className={inputClass} />
                </label>
              </div>
              <label className="block text-xs font-semibold">Contenu de la leçon
                <textarea rows={4} maxLength={30000} value={lessonContent} onChange={(event) => setLessonContent(event.target.value)} className={inputClass} placeholder="Expliquez les notions, étapes et consignes…" />
              </label>
              <div className="flex justify-end"><button type="submit" disabled={lessonSaving || !lessonTitle.trim()} className="rounded-lg bg-[#0B3D2E] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{lessonSaving ? 'Enregistrement…' : 'Ajouter la leçon'}</button></div>
            </form>
          )}
        </div>
      )}

      {newModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="course-modal-title">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#E8ECEA] bg-white p-5">
            <div className="flex items-start justify-between gap-3"><div><h3 id="course-modal-title" className="text-base font-bold text-[#0A0A0A]">Publier un support pédagogique</h3><p className="mt-1 text-xs text-[#69736D]">Associez le support aux données réelles de l’établissement.</p></div><button type="button" onClick={() => setNewModal(false)} aria-label="Fermer" className="px-2 text-lg text-[#69736D]">×</button></div>
            <form onSubmit={handleCreateCourse} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold">Classe *
                  <select required value={classId} onChange={(event) => setClassId(event.target.value)} className={inputClass}><option value="">Choisir une classe</option>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}{item.level ? ` — ${item.level}` : ''}</option>)}</select>
                </label>
                <label className="text-xs font-semibold">Matière *
                  <select required value={subjectId} onChange={(event) => setSubjectId(event.target.value)} className={inputClass}><option value="">Choisir une matière</option>{subjects.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.code})</option>)}</select>
                </label>
                {isDirection && <label className="text-xs font-semibold sm:col-span-2">Enseignant responsable *
                  <select required value={teacherId} onChange={(event) => setTeacherId(event.target.value)} className={inputClass}><option value="">Choisir un enseignant</option>{teachers.map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}</select>
                </label>}
                <label className="text-xs font-semibold sm:col-span-2">Titre du support *
                  <input required maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} className={inputClass} placeholder="Ex. Introduction aux fractions" />
                </label>
                <label className="text-xs font-semibold sm:col-span-2">Description
                  <textarea rows={2} maxLength={3000} value={description} onChange={(event) => setDescription(event.target.value)} className={inputClass} />
                </label>
                <label className="text-xs font-semibold sm:col-span-2">Contenu initial (facultatif)
                  <textarea rows={5} maxLength={30000} value={content} onChange={(event) => setContent(event.target.value)} className={inputClass} placeholder="Ajoutez les explications et le contenu de la leçon…" />
                </label>
                <label className="text-xs font-semibold sm:col-span-2">Lien de ressource HTTPS (facultatif)
                  <input type="url" value={resourceUrl} onChange={(event) => setResourceUrl(event.target.value)} className={inputClass} placeholder="https://" />
                </label>
              </div>
              <div className="flex justify-end gap-2 border-t border-[#E8ECEA] pt-3"><button type="button" onClick={() => setNewModal(false)} className="rounded-lg border border-[#D8DED9] px-4 py-2 text-xs font-semibold">Annuler</button><button type="submit" disabled={saving || !classId || !subjectId || !title.trim() || (isDirection && !teacherId)} className="rounded-lg bg-[#0B3D2E] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{saving ? 'Publication…' : 'Publier le support'}</button></div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};

export default CoursesManager;
