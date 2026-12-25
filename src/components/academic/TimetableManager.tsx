import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Calendar, Clock, Plus, BookOpen } from 'lucide-react';

const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const PERIODS = [
  '08:00 - 09:00',
  '09:00 - 10:00',
  '10:15 - 11:15',
  '11:15 - 12:15',
  '13:00 - 14:00',
  '14:00 - 15:00',
];

export const TimetableManager: React.FC = () => {
  const { showToast } = useToast();
  const { user } = useAuth();
  const canViewStudentRecords = user?.role === 'DIRECTION';
  const isProfessor = user?.role === 'PROFESSEUR';
  const [permissions, setPermissions] = useState<string[]>([]);
  const isDirection = user?.role === 'DIRECTION';
  const canManage = !isDirection || permissions.includes('academic.timetables.manage');
  const [classes, setClasses] = useState<any[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [schedule, setSchedule] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [timetableOptions, setTimetableOptions] = useState<any[]>([]);
  const [form, setForm] = useState({ subjectId: '', teacherId: '', dayOfWeek: '1', startTime: '08:00', endTime: '09:00', room: '' });
  const [saving, setSaving] = useState(false);
  const [rosterSlot, setRosterSlot] = useState<any | null>(null);
  const [classStudents, setClassStudents] = useState<any[]>([]);
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterLoading, setRosterLoading] = useState(false);
  const [studentSummary, setStudentSummary] = useState<any | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const displayPeriods = Array.from(new Set([
    ...PERIODS,
    ...schedule.map((entry) => `${entry.startTime} - ${entry.endTime}`),
  ])).sort((a, b) => a.localeCompare(b));

  useEffect(() => {
    if (!isDirection) return;
    let cancelled = false;
    apiFetch<{ permissions: string[] }>('/auth/permissions')
      .then(data => { if (!cancelled) setPermissions(Array.isArray(data.permissions) ? data.permissions : []); })
      .catch(() => { if (!cancelled) setPermissions([]); });
    return () => { cancelled = true; };
  }, [isDirection]);

  useEffect(() => {
    let cancelled = false;
    async function loadClasses() {
      try {
        if (!canManage) {
          const data = await apiFetch<any[]>('/timetable');
          if (!cancelled) setSchedule(data || []);
          return;
        }
        const data = await apiFetch<any[]>('/classes');
        if (cancelled) return;
        setClasses(data || []);
        if (data && data.length > 0) setSelectedClassId(data[0].id);

      } catch (err: any) {
        if (!cancelled) showToast(err.message || 'Erreur lors du chargement des classes.', 'error');
      }
    }
    loadClasses();
    return () => { cancelled = true; };
  }, [canManage, showToast]);

  useEffect(() => {
    if (!canManage || !selectedClassId) return;
    let cancelled = false;
    setTimetableOptions([]);
    setForm(current => ({ ...current, subjectId: '', teacherId: '' }));
    apiFetch<any[]>(`/timetable/eligible-options?classId=${encodeURIComponent(selectedClassId)}`)
      .then(options => {
        if (cancelled) return;
        const available = Array.isArray(options) ? options : [];
        setTimetableOptions(available);
        setForm(current => ({
          ...current,
          subjectId: available[0]?.subjectId || '',
          teacherId: available[0]?.teacherId || '',
        }));
      })
      .catch(err => {
        if (!cancelled) showToast(err.message || 'Impossible de charger les matières affectées à cette classe.', 'error');
      });
    return () => { cancelled = true; };
  }, [selectedClassId, canManage, showToast]);

  useEffect(() => {
    if (!canManage || !selectedClassId) return;
    async function loadSchedule() {
      setLoading(true);
      try {
        const data = await apiFetch<any[]>(`/timetable?classId=${selectedClassId}`);
        setSchedule(data || []);
      } catch (err: any) {
        showToast(err.message || 'Erreur de chargement de l’emploi du temps.', 'error');
      } finally {
        setLoading(false);
      }
    }
    loadSchedule();
  }, [selectedClassId, canManage]);

  const openClassRoster = async (entry: any) => {
    if (!canViewStudentRecords || !entry.classId) return;
    setRosterSlot(entry);
    setStudentSummary(null);
    setClassStudents([]);
    setRosterSearch('');
    setRosterLoading(true);
    try {
      const firstPage = await apiFetch<{ data: any[]; pagination: { totalPages: number } }>(`/students?classId=${encodeURIComponent(entry.classId)}&page=1&limit=100&paginated=true`);
      const allRows = Array.isArray(firstPage.data) ? [...firstPage.data] : [];
      const totalPages = Math.max(1, Number(firstPage.pagination?.totalPages) || 1);
      for (let page = 2; page <= totalPages; page += 1) {
        const nextPage = await apiFetch<{ data: any[] }>(`/students?classId=${encodeURIComponent(entry.classId)}&page=${page}&limit=100&paginated=true`);
        if (Array.isArray(nextPage.data)) allRows.push(...nextPage.data);
      }
      setClassStudents(allRows);
    } catch (err: any) {
      showToast(err.message || 'Impossible de charger les élèves de cette classe.', 'error');
      setRosterSlot(null);
    } finally {
      setRosterLoading(false);
    }
  };

  const openStudentSummary = async (student: any) => {
    setSummaryLoading(true);
    setStudentSummary(null);
    try {
      const summary = await apiFetch<any>(`/students/${encodeURIComponent(student.id)}/academic-summary`);
      setStudentSummary(summary);
    } catch (err: any) {
      showToast(err.message || 'Impossible de charger le dossier de cet élève.', 'error');
    } finally {
      setSummaryLoading(false);
    }
  };

  const formatDateOnly = (value?: string) => {
    if (!value) return '—';
    const [year, month, day] = String(value).slice(0, 10).split('-');
    return year && month && day ? `${day}/${month}/${year}` : '—';
  };

  const createSlot = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedClassId || !form.subjectId || !timetableOptions.some(option => option.subjectId === form.subjectId && option.teacherId === form.teacherId)) {
      showToast('Choisissez une matière configurée avec son professeur responsable pour cette classe.', 'error');
      return;
    }
    if (form.startTime >= form.endTime) {
      showToast('L’heure de fin doit être postérieure à l’heure de début.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/timetable', { method: 'POST', body: JSON.stringify({ classId: selectedClassId, subjectId: form.subjectId, ...(!isProfessor ? { teacherId: form.teacherId } : {}), dayOfWeek: Number(form.dayOfWeek), startTime: form.startTime, endTime: form.endTime, room: form.room }) });
      const refreshed = await apiFetch<any[]>('/timetable?classId=' + encodeURIComponent(selectedClassId));
      setSchedule(refreshed || []);
      showToast('Cours ajouté à l’emploi du temps.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Impossible d’ajouter ce cours.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-[#DDE7E0] bg-gradient-to-br from-[#0B3D2E] to-[#145A43] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">Organisation pédagogique</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">Emploi du temps hebdomadaire</h2><p className="mt-2 text-sm leading-6 text-white/75">Consultez le planning des cours par classe et par journée.</p>{canViewStudentRecords && <p className="mt-2 text-xs font-semibold text-white/90">Sélectionnez un cours pour afficher les élèves de sa classe et ouvrir leur dossier scolaire.</p>}</div>
        {canManage ? (
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
            <label className="text-xs font-semibold text-white/80">Classe :</label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-white/25 bg-white px-3 py-2 text-sm font-semibold text-[#14251C] sm:min-w-48"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        ) : <p className="text-sm font-semibold text-white/85">Vue d’ensemble · toutes les classes</p>}
      </header>

      {canManage && (
      <section className="rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-5">
        <h3 className="text-sm font-bold text-[#0B3D2E]">Créer un cours pour cette classe</h3>
        <form onSubmit={createSlot} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-xs font-semibold text-[#46534B]">Matière *
            <select required value={form.subjectId} onChange={e => {
              const selected = timetableOptions.find(option => option.subjectId === e.target.value);
              setForm(current => ({ ...current, subjectId: e.target.value, teacherId: selected?.teacherId || '' }));
            }} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm">
              <option value="">Choisir</option>
              {timetableOptions.map(option => <option key={option.subjectId} value={option.subjectId}>{option.subjectName} ({option.subjectCode})</option>)}
            </select>
          </label>
          {!isProfessor && <label className="text-xs font-semibold text-[#46534B]">Professeur responsable
            <input readOnly value={timetableOptions.find(option => option.subjectId === form.subjectId)?.teacherName || 'Aucun professeur affecté'} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-[#F5F7F5] px-3 text-sm text-[#46534B]" />
          </label>}
          <label className="text-xs font-semibold text-[#46534B]">Jour *
            <select value={form.dayOfWeek} onChange={e => setForm(v => ({...v, dayOfWeek:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm">{DAYS.map((d,i) => <option key={d} value={i+1}>{d}</option>)}</select>
          </label>
          <label className="text-xs font-semibold text-[#46534B]">Début *
            <input required type="time" max={form.endTime} value={form.startTime} onChange={e => setForm(v => ({...v, startTime:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm"/>
          </label>
          <label className="text-xs font-semibold text-[#46534B]">Fin *
            <input required type="time" min={form.startTime} value={form.endTime} onChange={e => setForm(v => ({...v, endTime:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm"/>
          </label>
          <label className="text-xs font-semibold text-[#46534B]">Salle
            <input value={form.room} onChange={e => setForm(v => ({...v, room:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm"/>
          </label>
          <div className="sm:col-span-2 lg:col-span-3 flex justify-end"><button disabled={saving || !selectedClassId || !timetableOptions.length || !form.subjectId || !form.teacherId} className="min-h-11 rounded-lg bg-[#0B3D2E] px-5 text-sm font-bold text-white disabled:opacity-50">{saving ? 'Enregistrement…' : 'Ajouter au planning'}</button></div>
        </form>
      </section>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-[11px] font-semibold text-[#69736D]">Cours planifiés</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#0B3D2E]">{schedule.length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-[11px] font-semibold text-[#69736D]">Jours avec cours</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#0B3D2E]">{new Set(schedule.map(entry=>entry.dayOfWeek)).size}</p></div>
        <div className="col-span-2 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:col-span-1"><p className="text-[11px] font-semibold text-[#69736D]">Classe sélectionnée</p><p className="mt-2 truncate text-sm font-bold text-[#14251C]">{canManage ? (classes.find(item=>item.id===selectedClassId)?.name||'—') : 'Toutes les classes'}</p></div>
      </div>
      <div className="hidden overflow-x-auto rounded-xl border border-[#E3EAE5] bg-white p-4 md:block">
        <div className="min-w-[700px]">
          <div className="grid grid-cols-8 gap-2 text-center text-xs font-bold pb-3 border-b border-[#E8ECEA] text-[#69736D]">
            <div>Horaire</div>
            {DAYS.map((d) => (
              <div key={d} className="text-[#0B3D2E] font-bold">
                {d}
              </div>
            ))}
          </div>

          <div className="divide-y divide-[#E8ECEA]">
            {displayPeriods.map((periodStr) => (
              <div key={periodStr} className="grid grid-cols-8 gap-2 py-3 items-center text-xs">
                <div className="font-mono text-[11px] text-[#69736D] text-center font-semibold">
                  {periodStr}
                </div>
                {DAYS.map((day) => {
                  const [periodStart, periodEnd] = periodStr.split(' - ');
                  const entries = schedule.filter((s) =>
                    Number(s.dayOfWeek) === DAYS.indexOf(day) + 1 &&
                    s.startTime === periodStart &&
                    s.endTime === periodEnd
                  );
                  return (
                    <div
                      key={day}
                      className="p-2.5 rounded-xl border border-dashed border-[#E8ECEA] min-h-[56px] flex flex-col justify-center items-center text-center hover:border-[#18A66A] transition bg-[#F7F8F7]/40"
                    >
                      {entries.length ? entries.map((entry) => canViewStudentRecords ? (
                        <button type="button" key={entry.id} onClick={() => void openClassRoster(entry)} className="w-full space-y-0.5 rounded-lg border-t border-[#E8ECEA] px-1 pt-2 text-center first:border-0 first:pt-0 hover:bg-[#EAF7EF] focus:outline-none focus:ring-2 focus:ring-[#0B3D2E]">
                          <div className="font-bold text-[#0B3D2E]">{entry.subjectName}</div>
                          {!canManage && <div className="text-[10px] font-semibold text-[#69736D]">{entry.className}</div>}
                          <div className="text-[10px] text-[#69736D]">{entry.teacherName || 'Enseignant non affecté'}{entry.room ? ' · ' + entry.room : ''}</div>
                          <span className="text-[9px] font-semibold text-[#0B3D2E]">Voir les élèves</span>
                        </button>
                      ) : (
                        <div key={entry.id} className="space-y-0.5 border-t border-[#E8ECEA] pt-2 first:border-0 first:pt-0">
                          <div className="font-bold text-[#0B3D2E]">{entry.subjectName}</div>
                          {!canManage && <div className="text-[10px] font-semibold text-[#69736D]">{entry.className}</div>}
                          <div className="text-[10px] text-[#69736D]">{entry.teacherName || 'Enseignant non affecté'}{entry.room ? ' · ' + entry.room : ''}</div>
                        </div>
                      )) : <span className="text-[10px] text-[#69736D]/60">—</span>}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <section className="space-y-3 md:hidden">
        {DAYS.map((day) => {
          const dayEntries = schedule.filter((entry) => Number(entry.dayOfWeek) === DAYS.indexOf(day) + 1);
          return <article key={day} className="overflow-hidden rounded-2xl border border-[#E3EAE5] bg-white">
            <header className="flex items-center justify-between border-b border-[#E8EDE9] px-4 py-3">
              <h3 className="text-sm font-semibold text-[#10251B]">{day}</h3>
              <span className="rounded-full bg-[#EAF7EF] px-2.5 py-1 text-[10px] font-semibold text-[#087C4B]">{dayEntries.length} cours</span>
            </header>
            <div className="divide-y divide-[#EDF0ED]">
              {dayEntries.length === 0 ? <p className="px-4 py-5 text-center text-xs text-[#A0AAA4]">Aucun cours planifié.</p> : dayEntries.sort((a, b) => a.startTime.localeCompare(b.startTime)).map((entry) => (
                <div key={entry.id} className="flex gap-3 px-4 py-3">
                  <span className="w-24 shrink-0 pt-0.5 font-mono text-[10px] font-semibold text-[#78857D]">{entry.startTime}–{entry.endTime}</span>
                  <div className="min-w-0 flex-1">
                    {canViewStudentRecords ? <button type="button" onClick={() => void openClassRoster(entry)} className="w-full rounded-lg py-1 text-left hover:bg-[#EAF7EF]"><p className="text-sm font-semibold text-[#173D2C]">{entry.subjectName}</p><p className="mt-1 text-xs font-semibold text-[#69766F]">{entry.className}</p><p className="mt-1 text-xs text-[#69766F]">{entry.teacherName || 'Enseignant non affecté'}{entry.room ? ' · ' + entry.room : ''}</p><p className="mt-1 text-[10px] font-semibold text-[#0B3D2E]">Voir les élèves</p></button> : <><p className="text-sm font-semibold text-[#173D2C]">{entry.subjectName}</p><p className="mt-1 text-xs font-semibold text-[#69766F]">{entry.className}</p><p className="mt-1 text-xs text-[#69766F]">{entry.teacherName || 'Enseignant non affecté'}{entry.room ? ' · ' + entry.room : ''}</p></>}
                  </div>
                </div>
              ))}
            </div>
          </article>;
        })}
        {!loading && schedule.length === 0 && <p className="rounded-2xl border border-dashed border-[#D8E2DB] bg-white p-8 text-center text-sm text-[#69766F]">Aucun cours planifié pour cette classe.</p>}
      </section>

      {rosterSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-5" role="dialog" aria-modal="true" aria-labelledby="class-roster-title">
          <section className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E3EAE5] bg-white p-4 shadow-xl sm:p-6">
            <header className="flex items-start justify-between gap-4"><div><p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0B3D2E]">Emploi du temps · {rosterSlot.subjectName}</p><h2 id="class-roster-title" className="mt-1 text-xl font-bold text-[#14251C]">Élèves de {rosterSlot.className || 'la classe'}</h2><p className="mt-1 text-xs text-[#69736D]">Sélectionnez un élève pour consulter son dossier scolaire.</p></div><button type="button" onClick={() => { setRosterSlot(null); setStudentSummary(null); }} className="rounded-lg border border-[#D8DED9] px-3 py-2 text-sm">Fermer</button></header>
            {rosterLoading ? <p className="py-12 text-center text-sm text-[#69736D]">Chargement de tous les élèves de la classe…</p> : classStudents.length ? <>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs font-semibold text-[#46534B]">{classStudents.length} élève(s) inscrit(s)</p><input type="search" value={rosterSearch} onChange={event => setRosterSearch(event.target.value)} placeholder="Rechercher par nom ou matricule…" className="min-h-10 w-full rounded-lg border border-[#D8E1DA] px-3 text-xs sm:max-w-xs" /></div>
              <div className="mt-3 divide-y divide-[#E8ECEA] rounded-xl border border-[#E3EAE5]">{classStudents.filter(student => [student.firstName, student.lastName, student.matricule].some(value => String(value || '').toLocaleLowerCase('fr').includes(rosterSearch.trim().toLocaleLowerCase('fr')))).map(student => <div key={student.id} className="flex items-center gap-3 p-3"><div className="flex min-w-0 flex-1 items-center gap-3">{student.avatarUrl ? <img src={student.avatarUrl} alt={`Photo de profil de ${student.firstName} ${student.lastName}`} className="h-11 w-11 rounded-full border border-[#E3EAE5] object-cover" loading="lazy" /> : <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#EAF0EB] text-xs font-bold text-[#315C43]">{student.firstName?.[0]}{student.lastName?.[0]}</span>}<div className="min-w-0"><p className="truncate text-sm font-semibold text-[#14251C]">{student.firstName} {student.lastName}</p><p className="mt-1 text-[11px] text-[#69736D]">{student.matricule || 'Matricule non renseigné'} · Né(e) le {formatDateOnly(student.birthDate)}</p><div className="mt-1 flex flex-wrap items-center gap-1.5"><span className="rounded-full bg-[#EEF2EF] px-2 py-0.5 text-[10px] font-semibold text-[#46534B]">{student.className || rosterSlot.className || 'Classe non affectée'}</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${student.status === 'ENROLLED' ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>{student.status === 'ENROLLED' ? 'Inscrit' : student.status || 'Statut non renseigné'}</span></div></div></div><button type="button" onClick={() => void openStudentSummary(student)} className="shrink-0 rounded-lg border border-[#0B3D2E] px-3 py-2 text-[11px] font-semibold text-[#0B3D2E]">Moyenne et notes</button></div>)}
              {classStudents.filter(student => [student.firstName, student.lastName, student.matricule].some(value => String(value || '').toLocaleLowerCase('fr').includes(rosterSearch.trim().toLocaleLowerCase('fr')))).length === 0 && <p className="p-6 text-center text-xs text-[#69736D]">Aucun élève ne correspond à cette recherche.</p>}
              </div>
            </> : <p className="mt-4 rounded-xl border border-dashed border-[#D8E2DC] p-8 text-center text-sm text-[#69736D]">Aucun élève n’est inscrit dans cette classe.</p>}
          </section>
        </div>
      )}

      {(summaryLoading || studentSummary) && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-3 sm:p-5" role="dialog" aria-modal="true" aria-labelledby="timetable-student-summary-title">
          <section className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <header className="flex items-start justify-between gap-3"><div><p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0B3D2E]">Dossier scolaire</p><h2 id="timetable-student-summary-title" className="mt-1 text-lg font-bold text-[#14251C]">Fiche de l’élève</h2></div><button type="button" onClick={() => setStudentSummary(null)} className="rounded-lg border border-[#D8DED9] px-3 py-2 text-sm">Retour</button></header>
            {summaryLoading ? <p className="py-10 text-center text-sm text-[#69736D]">Chargement du dossier…</p> : studentSummary && <>
              <div className="mt-4 flex items-center gap-3 rounded-xl bg-[#F8FAF8] p-3">{studentSummary.student.avatarUrl ? <img src={studentSummary.student.avatarUrl} alt={`Photo de profil de ${studentSummary.student.firstName} ${studentSummary.student.lastName}`} className="h-16 w-16 rounded-full object-cover" /> : <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#EAF0EB] font-bold text-[#315C43]">{studentSummary.student.firstName?.[0]}{studentSummary.student.lastName?.[0]}</span>}<div className="min-w-0"><p className="font-bold text-[#14251C]">{studentSummary.student.firstName} {studentSummary.student.lastName}</p><p className="text-xs text-[#69736D]">{studentSummary.student.matricule} · {studentSummary.student.className || 'Classe non affectée'}</p><p className="mt-1 text-xs text-[#69736D]">Date de naissance : {formatDateOnly(studentSummary.student.birthDate)}</p><span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${studentSummary.student.status === 'ENROLLED' ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>{studentSummary.student.status === 'ENROLLED' ? 'Élève inscrit' : studentSummary.student.status || 'Statut non renseigné'}</span></div></div>
              <div className="mt-3 rounded-xl border border-[#E3EAE5] p-3"><p className="text-xs text-[#69736D]">Moyenne des résultats publiés</p>{studentSummary.average === null ? <span className="mt-1 inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">{studentSummary.missingPublishedAssessments ? `Incomplète · ${studentSummary.missingPublishedAssessments} note(s) manquante(s)` : 'Non disponible'}</span> : <span className="mt-1 inline-flex rounded-full bg-[#EAF7EF] px-2.5 py-1 text-sm font-bold text-[#087C4B]">{Number(studentSummary.average).toFixed(2)} / {studentSummary.averageScale}</span>}</div>
              <section className="mt-4"><div className="flex items-center justify-between"><h3 className="text-sm font-bold text-[#14251C]">Évaluations et publication</h3><span className="rounded-full bg-[#EEF2EF] px-2 py-1 text-[10px] font-semibold text-[#46534B]">{studentSummary.evaluations.length}</span></div>{studentSummary.evaluations.length ? <div className="mt-2 space-y-2">{studentSummary.evaluations.map((item: any) => {
                const statusLabels: Record<string, string> = { DRAFT: 'Brouillon', SUBMITTED: 'Soumise', APPROVED: 'Approuvée', PUBLISHED: 'Publiée', LOCKED: 'Verrouillée' };
                const statusClass = item.status === 'SUBMITTED' ? 'bg-amber-100 text-amber-800' : item.status === 'APPROVED' ? 'bg-blue-100 text-blue-800' : item.status === 'PUBLISHED' ? 'bg-emerald-100 text-emerald-800' : item.status === 'LOCKED' ? 'bg-slate-200 text-slate-700' : 'bg-slate-100 text-slate-700';
                return <article key={item.id} className="flex items-center justify-between gap-3 rounded-lg border border-[#E3EAE5] p-3"><div className="min-w-0"><p className="text-xs font-semibold text-[#14251C]">{item.subjectName} · {item.assessmentTitle}</p><p className="mt-1 text-[10px] text-[#69736D]">{item.termName} · {formatDateOnly(item.assessmentDate)} · Coefficient {item.weight}</p></div><div className="text-right"><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${statusClass}`}>{statusLabels[item.status] || item.status}</span>{item.score === null || item.score === undefined ? <p className="mt-1 text-[10px] font-semibold text-amber-800">{item.status === 'DRAFT' ? 'À saisir' : 'Note manquante'}</p> : <p className="mt-1 text-xs font-bold tabular-nums text-[#14251C]">{Number(item.score).toFixed(2)} / {Number(item.maxScore).toFixed(2)}</p>}</div></article>;
              })}</div> : <p className="mt-2 rounded-lg border border-dashed border-[#D8E2DC] p-5 text-center text-xs text-[#69736D]">Aucune évaluation enregistrée.</p>}</section>
            </>}
          </section>
        </div>
      )}
    </div>
  );
};

export default TimetableManager;
