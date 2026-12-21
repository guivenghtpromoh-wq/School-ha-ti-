import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { BookOpen, Plus, FileText, ExternalLink, Layers } from 'lucide-react';
import { VirtualClassroom } from './VirtualClassroom';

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
type VirtualClassSession = { id: string; title: string; description?: string; scheduledAt: string; durationMinutes: number; meetingUrl?: string; status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'; lessonId?: string | null; myAttendance?: string | null };

const inputClass = 'mt-1 min-h-11 w-full rounded-lg border border-[#E3EAE5] bg-white px-3 py-2.5 text-base outline-none focus:border-[#087C4B] focus:ring-2 focus:ring-[#087C4B]/10';

const isPlayableVideo = (value?: string) => {
  if (!value) return false;
  return /^https:\/\/[^\s]+\.(mp4|webm|ogg)(?:[?#][^\s]*)?$/i.test(value) || value.startsWith('/api/documents/');
};

export const CoursesManager: React.FC = () => {
  const { showToast } = useToast();
  const { user } = useAuth();
  const { t } = useLanguage();
  const isDirection = user?.role === 'DIRECTION';
  const canManage = user?.role === 'DIRECTION' || user?.role === 'PROFESSEUR';

  const [courses, setCourses] = useState<Course[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [newModal, setNewModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [courseSearch, setCourseSearch] = useState('');
  const [courseClassFilter, setCourseClassFilter] = useState('ALL');
  const [courseSubjectFilter, setCourseSubjectFilter] = useState('ALL');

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
  const [virtualSessions, setVirtualSessions] = useState<VirtualClassSession[]>([]);
  const [sessionTitle, setSessionTitle] = useState('');
  const [sessionDescription, setSessionDescription] = useState('');
  const [sessionScheduledAt, setSessionScheduledAt] = useState('');
  const [sessionDuration, setSessionDuration] = useState('45');
  const [sessionMeetingUrl, setSessionMeetingUrl] = useState('');
  const [sessionLessonId, setSessionLessonId] = useState('');
  const [sessionSaving, setSessionSaving] = useState(false);
  const [attendanceSessionId, setAttendanceSessionId] = useState('');
  const [sessionAttendance, setSessionAttendance] = useState<any[]>([]);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [activeVirtualSessionId, setActiveVirtualSessionId] = useState('');


  const filteredCourses = useMemo(() => {
    const query = courseSearch.trim().toLocaleLowerCase('fr');
    return courses.filter((course) => (courseClassFilter === 'ALL' || course.classId === courseClassFilter) && (courseSubjectFilter === 'ALL' || course.subjectId === courseSubjectFilter) && (!query || [course.title, course.description, course.className, course.subjectName, course.teacherName].some((value) => String(value || '').toLocaleLowerCase('fr').includes(query))));
  }, [courses, courseSearch, courseClassFilter, courseSubjectFilter]);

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
    setVirtualSessions([]);
    setAttendanceSessionId('');
    setSessionAttendance([]);
    try {
      const [lessonData, sessionData] = await Promise.all([
        apiFetch<Lesson[]>(`/courses/${encodeURIComponent(course.id)}/lessons`),
        apiFetch<VirtualClassSession[]>(`/courses/${encodeURIComponent(course.id)}/virtual-sessions`),
      ]);
      setLessons(Array.isArray(lessonData) ? lessonData : []);
      setVirtualSessions(Array.isArray(sessionData) ? sessionData : []);
    } catch (err: any) {
      showToast(err.message || 'Impossible de charger les leçons et séances de ce cours.', 'error');
    } finally {
      setLessonsLoading(false);
    }
  };

  const handleCreateVirtualSession = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedCourse || sessionSaving) return;
    const scheduledAt = new Date(sessionScheduledAt);
    if (!Number.isFinite(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()) {
      showToast('Choisissez une date future valide pour la séance.', 'error');
      return;
    }
    if (sessionMeetingUrl.trim() && !/^https:\/\//i.test(sessionMeetingUrl.trim())) {
      showToast('Le lien de réunion doit commencer par HTTPS.', 'error');
      return;
    }
    setSessionSaving(true);
    try {
      await apiFetch(`/courses/${encodeURIComponent(selectedCourse.id)}/virtual-sessions`, {
        method: 'POST',
        body: JSON.stringify({
          title: sessionTitle.trim(),
          description: sessionDescription.trim(),
          scheduledAt: scheduledAt.toISOString(),
          durationMinutes: Number(sessionDuration),
          meetingUrl: sessionMeetingUrl.trim(),
          ...(sessionLessonId ? { lessonId: sessionLessonId } : {}),
        }),
      });
      setSessionTitle('');
      setSessionDescription('');
      setSessionScheduledAt('');
      setSessionDuration('45');
      setSessionMeetingUrl('');
      setSessionLessonId('');
      const data = await apiFetch<VirtualClassSession[]>(`/courses/${encodeURIComponent(selectedCourse.id)}/virtual-sessions`);
      setVirtualSessions(Array.isArray(data) ? data : []);
      showToast('Séance planifiée.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Impossible de planifier la séance.', 'error');
    } finally { setSessionSaving(false); }
  };

  const updateVirtualSessionStatus = async (sessionId: string, status: 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED') => {
    if (!selectedCourse) return;
    try {
      if (status !== 'IN_PROGRESS' && activeVirtualSessionId === sessionId) {
        setActiveVirtualSessionId('');
        await apiFetch(`/courses/${encodeURIComponent(selectedCourse.id)}/virtual-sessions/${encodeURIComponent(sessionId)}/leave`, { method: 'POST' }).catch(() => undefined);
      }
      await apiFetch(`/courses/${encodeURIComponent(selectedCourse.id)}/virtual-sessions/${encodeURIComponent(sessionId)}/status`, {
        method: 'PATCH', body: JSON.stringify({ status }),
      });
      const data = await apiFetch<VirtualClassSession[]>(`/courses/${encodeURIComponent(selectedCourse.id)}/virtual-sessions`);
      setVirtualSessions(Array.isArray(data) ? data : []);
      showToast('Statut de la séance mis à jour.', 'success');
    } catch (err: any) { showToast(err.message || 'Impossible de modifier la séance.', 'error'); }
  };

  const joinVirtualSession = async (sessionId: string) => {
    if (!selectedCourse) return;
    setActiveVirtualSessionId(sessionId);
    showToast('Connexion à la classe virtuelle…', 'success');
  };

  const leaveVirtualSession = async (sessionId: string) => {
    if (!selectedCourse) return;
    setActiveVirtualSessionId('');
    try {
      await apiFetch(`/courses/${encodeURIComponent(selectedCourse.id)}/virtual-sessions/${encodeURIComponent(sessionId)}/leave`, { method: 'POST' });
      const data = await apiFetch<VirtualClassSession[]>(`/courses/${encodeURIComponent(selectedCourse.id)}/virtual-sessions`);
      setVirtualSessions(Array.isArray(data) ? data : []);
      showToast('Fin de participation enregistrée.', 'success');
    } catch (err: any) { showToast(err.message || 'Impossible de quitter cette séance.', 'error'); }
  };

  const updateSessionAttendance = async (sessionId: string, targetUserId: string, status: 'PRESENT' | 'ABSENT') => {
    if (!selectedCourse) return;
    try {
      await apiFetch(`/courses/${encodeURIComponent(selectedCourse.id)}/virtual-sessions/${encodeURIComponent(sessionId)}/attendance/${encodeURIComponent(targetUserId)}`, {
        method: 'PATCH', body: JSON.stringify({ status }),
      });
      await loadSessionAttendance(sessionId);
      showToast(status === 'PRESENT' ? 'Présence confirmée.' : 'Absence enregistrée.', 'success');
    } catch (err: any) { showToast(err.message || 'Impossible de mettre à jour la présence.', 'error'); }
  };

  const loadSessionAttendance = async (sessionId: string) => {
    if (!selectedCourse) return;
    setAttendanceLoading(true);
    setAttendanceSessionId(sessionId);
    try {
      const data = await apiFetch<any[]>(`/courses/${encodeURIComponent(selectedCourse.id)}/virtual-sessions/${encodeURIComponent(sessionId)}/attendance`);
      setSessionAttendance(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setSessionAttendance([]);
      showToast(err.message || 'Impossible de charger le registre de présence.', 'error');
    } finally { setAttendanceLoading(false); }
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
    <section className="space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-[#E3EAE5] bg-gradient-to-br from-[#087C4B] to-[#0B3D2E] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">Espace pédagogique</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">Cours et ressources</h2><p className="mt-2 max-w-xl text-sm leading-6 text-white/75">Organisez les supports, les leçons et les séances virtuelles par classe et par matière.</p></div>
        {canManage && <button type="button" onClick={() => { resetCourseForm(); setNewModal(true); }} className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-[#087C4B] hover:bg-[#F1F6F2]"><Plus className="h-4 w-4" />Publier un support</button>}
      </header>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69766F]">Supports publiés</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#17251D]">{courses.length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69766F]">Leçons consultées</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#17251D]">{lessons.length}</p></div>
        <div className="col-span-2 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:col-span-1"><p className="text-xs font-semibold text-[#69766F]">Classes concernées</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#17251D]">{new Set(courses.map(course=>course.classId)).size}</p></div>
      </div>
      <div className="rounded-xl border border-[#E3EAE5] bg-white p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_200px_200px]">
          <label className="block text-xs font-semibold text-[#34443A]">Rechercher un support
            <input type="search" value={courseSearch} onChange={event=>setCourseSearch(event.target.value)} placeholder="Titre, enseignant, matière…" className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E3EAE5] px-3 text-sm outline-none focus:border-[#087C4B]" />
          </label>
          <label className="block text-xs font-semibold text-[#34443A]">Classe
            <select value={courseClassFilter} onChange={event=>setCourseClassFilter(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E3EAE5] bg-white px-3 text-sm"><option value="ALL">Toutes les classes</option>{Array.from(new Map(courses.map(course=>[course.classId,course.className||course.classId])).entries()).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
          </label>
          <label className="block text-xs font-semibold text-[#34443A]">Matière
            <select value={courseSubjectFilter} onChange={event=>setCourseSubjectFilter(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E3EAE5] bg-white px-3 text-sm"><option value="ALL">Toutes les matières</option>{Array.from(new Map(courses.map(course=>[course.subjectId,course.subjectName||course.subjectId])).entries()).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
          </label>
        </div>
        <p className="mt-3 text-[11px] text-[#69766F]">{filteredCourses.length} support(s) affiché(s) sur {courses.length}.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filteredCourses.map((course) => (
          <button key={course.id} type="button" onClick={() => void openCourse(course)} className="group flex min-h-[230px] flex-col rounded-xl border border-[#E3EAE5] bg-white p-4 text-left transition hover:-translate-y-0.5 hover:border-[#AFC1B4] hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-[#087C4B]/20">
            <div className="flex items-start justify-between gap-3">
              <span className="rounded-md bg-[#F1F6F2] px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-[#087C4B]">{course.subjectName || 'Matière'}</span>
              <BookOpen className="h-4 w-4 text-[#69766F]" />
            </div>
            <h3 className="mt-3 text-sm font-bold text-[#17251D]">{course.title}</h3>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#69766F]">{course.description || 'Aucune description.'}</p>
            <div className="mt-3 space-y-1 border-t border-[#E3EAE5] pt-3 text-[11px] text-[#69766F]">
              <p><span className="font-semibold text-[#34443A]">Classe :</span> {course.className || '—'}</p>
              <p><span className="font-semibold text-[#34443A]">Enseignant :</span> {course.teacherName || '—'}</p>
            </div>
            <span className="mt-auto inline-flex items-center gap-1 border-t border-[#F1F6F2] pt-3 text-[11px] font-semibold text-[#087C4B]">Consulter le contenu <ExternalLink className="h-3 w-3" /></span>
          </button>
        ))}
        {filteredCourses.length === 0 && <div className="col-span-full rounded-xl border border-dashed border-[#C9D6CD] bg-white px-5 py-12 text-center"><BookOpen className="mx-auto h-9 w-9 text-[#9BA59F]" /><h3 className="mt-3 text-sm font-bold text-[#17251D]">{loading?'Chargement des supports…':courses.length?'Aucun résultat':'Aucun support pédagogique'}</h3><p className="mt-1 text-xs text-[#69766F]">{courses.length?'Modifiez les filtres pour afficher d’autres ressources.':'Les supports publiés par les enseignants apparaîtront ici.'}</p></div>}
      </div>

      {selectedCourse && (
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4">
          <div className="flex flex-col gap-2 border-b border-[#E3EAE5] pb-3 sm:flex-row sm:items-start sm:justify-between">
            <div><p className="text-[10px] font-bold uppercase tracking-wide text-[#69766F]">Contenu du cours</p><h3 className="mt-1 text-sm font-bold text-[#17251D]">{selectedCourse.title}</h3><p className="mt-1 text-xs text-[#69766F]">{selectedCourse.className} · {selectedCourse.subjectName}</p></div>
            <button type="button" onClick={() => setSelectedCourse(null)} className="self-start rounded-lg border border-[#E3EAE5] px-3 py-1.5 text-xs font-semibold">Fermer</button>
          </div>
          <div className="space-y-3 py-3">
            {lessons.map((lesson) => (
              <article key={lesson.id} className="rounded-lg bg-[#F7F9F7] p-3">
                <div className="flex items-center gap-2"><FileText className="h-4 w-4 text-[#087C4B]" /><h4 className="text-xs font-bold text-[#17251D]">{lesson.title}</h4></div>
                {lesson.content && <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[#34443A]">{lesson.content}</p>}
                {lesson.videoUrl && (isPlayableVideo(lesson.videoUrl) ? <video controls preload="metadata" playsInline className="mt-3 w-full max-h-[420px] rounded-lg bg-black" src={lesson.videoUrl}>Votre navigateur ne peut pas lire cette vidéo.</video> : <a href={lesson.videoUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#087C4B] underline"><ExternalLink className="h-3 w-3" />Ouvrir la ressource</a>)}
              </article>
            ))}
            {lessons.length === 0 && <p className="py-4 text-center text-xs text-[#69766F]">{lessonsLoading ? 'Chargement des leçons…' : 'Aucune leçon détaillée n’a encore été ajoutée.'}</p>}
          </div>
          <section className="mt-5 border-t border-[#E3EAE5] pt-4 space-y-3">
            <div><h4 className="text-sm font-bold text-[#17251D]">Séances virtuelles planifiées</h4><p className="mt-1 text-xs text-[#69766F]">Planification, lien de réunion et suivi de présence liés à ce cours.</p></div>
            {canManage && <form onSubmit={handleCreateVirtualSession} className="grid grid-cols-1 gap-3 rounded-lg border border-[#E3EAE5] bg-[#F7F9F7] p-3 sm:grid-cols-2">
              <label className="text-xs font-semibold sm:col-span-2">Titre de la séance *
                <input required maxLength={180} value={sessionTitle} onChange={event => setSessionTitle(event.target.value)} className={inputClass} />
              </label>
              <label className="text-xs font-semibold">Date et heure *
                <input required type="datetime-local" value={sessionScheduledAt} onChange={event => setSessionScheduledAt(event.target.value)} className={inputClass} />
              </label>
              <label className="text-xs font-semibold">Durée (minutes)
                <input required type="number" min={10} max={240} value={sessionDuration} onChange={event => setSessionDuration(event.target.value)} className={inputClass} />
              </label>
              <label className="text-xs font-semibold">Leçon associée (facultatif)
                <select value={sessionLessonId} onChange={event => setSessionLessonId(event.target.value)} className={inputClass}><option value="">Aucune leçon liée</option>{lessons.map(lesson => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}</select>
              </label>
              <label className="text-xs font-semibold">Lien de réunion HTTPS (facultatif)
                <input type="url" value={sessionMeetingUrl} onChange={event => setSessionMeetingUrl(event.target.value)} placeholder="https://" className={inputClass} />
              </label>
              <label className="text-xs font-semibold sm:col-span-2">Description
                <textarea rows={2} maxLength={2000} value={sessionDescription} onChange={event => setSessionDescription(event.target.value)} className={inputClass} />
              </label>
              <div className="sm:col-span-2 flex justify-end"><button type="submit" disabled={sessionSaving || !sessionTitle.trim() || !sessionScheduledAt} className="min-h-11 w-full rounded-lg bg-[#087C4B] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 sm:w-auto">{sessionSaving ? 'Planification…' : 'Planifier la séance'}</button></div>
            </form>}
            <div className="space-y-2">
              {virtualSessions.map(session => <article key={session.id} className="rounded-lg border border-[#E3EAE5] p-3">
                <div className="flex flex-wrap items-start justify-between gap-2"><div><h5 className="text-xs font-bold text-[#17251D]">{session.title}</h5><p className="mt-1 text-[11px] text-[#69766F]">{new Date(session.scheduledAt).toLocaleString()} · {session.durationMinutes} min</p>{session.description && <p className="mt-1 text-xs text-[#34443A]">{session.description}</p>}</div><span className="rounded-md bg-[#F1F6F2] px-2 py-1 text-[10px] font-bold text-[#087C4B]">{session.status}</span></div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {session.meetingUrl && <a href={session.meetingUrl} target="_blank" rel="noopener noreferrer" className="rounded-md border border-[#E3EAE5] px-3 py-2 text-[11px] font-semibold text-[#087C4B]">Ouvrir le lien de réunion</a>}
                  {session.status === 'IN_PROGRESS' && activeVirtualSessionId !== session.id && <button type="button" onClick={() => void joinVirtualSession(session.id)} className="rounded-md bg-[#087C4B] px-3 py-2 text-[11px] font-semibold text-white">{t('vc_join')}</button>}
                  {session.myAttendance === 'PRESENT' && activeVirtualSessionId !== session.id && session.status !== 'IN_PROGRESS' && <button type="button" onClick={() => void leaveVirtualSession(session.id)} className="rounded-md border border-[#E3EAE5] px-3 py-2 text-[11px] font-semibold">Clôturer ma participation</button>}
                  {canManage && session.status === 'SCHEDULED' && <button type="button" onClick={() => void updateVirtualSessionStatus(session.id, 'IN_PROGRESS')} className="rounded-md border border-[#E3EAE5] px-3 py-2 text-[11px] font-semibold">Démarrer</button>}
                  {canManage && session.status === 'IN_PROGRESS' && <button type="button" onClick={() => void updateVirtualSessionStatus(session.id, 'COMPLETED')} className="rounded-md border border-[#E3EAE5] px-3 py-2 text-[11px] font-semibold">Terminer</button>}
                  {canManage && (session.status === 'SCHEDULED' || session.status === 'IN_PROGRESS') && <button type="button" onClick={() => void updateVirtualSessionStatus(session.id, 'CANCELLED')} className="rounded-md border border-[#FECACA] px-3 py-2 text-[11px] font-semibold text-[#B91C1C]">Annuler</button>}
                  {canManage && <button type="button" onClick={() => void loadSessionAttendance(session.id)} className="rounded-md border border-[#E3EAE5] px-3 py-2 text-[11px] font-semibold">Registre de présence</button>}
                </div>
                {activeVirtualSessionId === session.id && <VirtualClassroom courseId={selectedCourse.id} sessionId={session.id} sessionTitle={session.title} onLeave={() => void leaveVirtualSession(session.id)} />}
                {attendanceSessionId === session.id && <div className="mt-3 border-t border-[#E3EAE5] pt-2">{attendanceLoading ? <p className="text-xs text-[#69766F]">Chargement du registre…</p> : sessionAttendance.length ? <ul className="space-y-2">{sessionAttendance.map(item => <li key={item.studentId} className="flex flex-wrap items-center justify-between gap-2 text-xs"><span>{item.fullName} · {item.matricule} · <strong>{item.status === 'NOT_RECORDED' ? 'À confirmer' : item.status}</strong></span>{canManage && item.userId && <span className="flex gap-1"><button type="button" onClick={() => void updateSessionAttendance(session.id, item.userId, 'PRESENT')} className="rounded border border-[#E3EAE5] px-2 py-1 text-[#087C4B]">Présent</button><button type="button" onClick={() => void updateSessionAttendance(session.id, item.userId, 'ABSENT')} className="rounded border border-[#FECACA] px-2 py-1 text-[#B91C1C]">Absent</button></span>}</li>)}</ul> : <p className="text-xs text-[#69766F]">Aucun élève inscrit dans cette classe.</p>}</div>}
              </article>)}
              {virtualSessions.length === 0 && <p className="py-3 text-center text-xs text-[#69766F]">{lessonsLoading ? 'Chargement…' : 'Aucune séance planifiée pour ce cours.'}</p>}
            </div>
          </section>
          {canManage && (
            <form onSubmit={handleAddLesson} className="mt-2 space-y-3 border-t border-[#E3EAE5] pt-4">
              <h4 className="text-xs font-bold text-[#17251D]">Ajouter une leçon</h4>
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
              <div className="flex justify-end"><button type="submit" disabled={lessonSaving || !lessonTitle.trim()} className="rounded-lg bg-[#087C4B] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{lessonSaving ? 'Enregistrement…' : 'Ajouter la leçon'}</button></div>
            </form>
          )}
        </div>
      )}

      {newModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="course-modal-title">
          <div className="max-h-[min(92dvh,900px)] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E3EAE5] bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5">
            <div className="flex items-start justify-between gap-3"><div><h3 id="course-modal-title" className="text-base font-bold text-[#17251D]">Publier un support pédagogique</h3><p className="mt-1 text-xs text-[#69766F]">Associez le support aux données réelles de l’établissement.</p></div><button type="button" onClick={() => setNewModal(false)} aria-label="Fermer" className="px-2 text-lg text-[#69766F]">×</button></div>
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
              <div className="flex justify-end gap-2 border-t border-[#E3EAE5] pt-3"><button type="button" onClick={() => setNewModal(false)} className="min-h-11 rounded-lg border border-[#E3EAE5] px-4 py-2.5 text-sm font-semibold">Annuler</button><button type="submit" disabled={saving || !classId || !subjectId || !title.trim() || (isDirection && !teacherId)} className="rounded-lg bg-[#087C4B] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{saving ? 'Publication…' : 'Publier le support'}</button></div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};

export default CoursesManager;
