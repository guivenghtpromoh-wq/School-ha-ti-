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
  const [permissions, setPermissions] = useState<string[]>([]);
  const isDirection = user?.role === 'DIRECTION';
  const canManage = !isDirection || permissions.includes('academic.timetables.manage');
  const [classes, setClasses] = useState<any[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [schedule, setSchedule] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<any[]>([]);
  const [form, setForm] = useState({ subjectId: '', teacherId: '', dayOfWeek: '1', startTime: '08:00', endTime: '09:00', room: '' });
  const [saving, setSaving] = useState(false);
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
        const [subjectList, teacherList] = await Promise.all([apiFetch<any[]>('/subjects'), apiFetch<any[]>('/teachers').catch(() => [])]);
        if (cancelled) return;
        setSubjects(subjectList || []);
        setTeachers(teacherList || []);
        if (subjectList?.length) setForm(current => ({ ...current, subjectId: current.subjectId || subjectList[0].id }));
      } catch (err: any) {
        if (!cancelled) showToast(err.message || 'Erreur lors du chargement des classes.', 'error');
      }
    }
    loadClasses();
    return () => { cancelled = true; };
  }, [canManage, showToast]);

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

  const createSlot = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedClassId || !form.subjectId) return;
    setSaving(true);
    try {
      await apiFetch('/timetable', { method: 'POST', body: JSON.stringify({ classId: selectedClassId, subjectId: form.subjectId, teacherId: form.teacherId || null, dayOfWeek: Number(form.dayOfWeek), startTime: form.startTime, endTime: form.endTime, room: form.room }) });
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
        <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">Organisation pédagogique</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">Emploi du temps hebdomadaire</h2><p className="mt-2 text-sm leading-6 text-white/75">Consultez le planning des cours par classe et par journée.</p></div>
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
            <select required value={form.subjectId} onChange={e => setForm(v => ({...v, subjectId:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm"><option value="">Choisir</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}</select>
          </label>
          <label className="text-xs font-semibold text-[#46534B]">Enseignant *
            <select required value={form.teacherId} onChange={e => setForm(v => ({...v, teacherId:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm"><option value="">Choisir un enseignant</option>{teachers.map(x => <option key={x.id} value={x.id}>{x.fullName || x.name || x.id}</option>)}</select>
          </label>
          <label className="text-xs font-semibold text-[#46534B]">Jour *
            <select value={form.dayOfWeek} onChange={e => setForm(v => ({...v, dayOfWeek:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm">{DAYS.map((d,i) => <option key={d} value={i+1}>{d}</option>)}</select>
          </label>
          <label className="text-xs font-semibold text-[#46534B]">Début *
            <input required type="time" value={form.startTime} onChange={e => setForm(v => ({...v, startTime:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm"/>
          </label>
          <label className="text-xs font-semibold text-[#46534B]">Fin *
            <input required type="time" value={form.endTime} onChange={e => setForm(v => ({...v, endTime:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm"/>
          </label>
          <label className="text-xs font-semibold text-[#46534B]">Salle
            <input value={form.room} onChange={e => setForm(v => ({...v, room:e.target.value}))} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm"/>
          </label>
          <div className="sm:col-span-2 lg:col-span-3 flex justify-end"><button disabled={saving || !selectedClassId || !subjects.length || !teachers.length || !form.teacherId} className="min-h-11 rounded-lg bg-[#0B3D2E] px-5 text-sm font-bold text-white disabled:opacity-50">{saving ? 'Enregistrement…' : 'Ajouter au planning'}</button></div>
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
                      {entries.length ? entries.map((entry) => (
                        <div key={entry.id} className="space-y-0.5 + not-first:border-t not-first:border-[#E8ECEA] not-first:pt-2">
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
              {canManage ? PERIODS.map((period) => {
                const periodStart = period.split(' - ')[0];
                const entry = dayEntries.find((item) => item.startTime === periodStart);
                return <div key={period} className="flex gap-3 px-4 py-3">
                  <span className="w-24 shrink-0 pt-0.5 font-mono text-[10px] font-semibold text-[#78857D]">{period}</span>
                  <div className="min-w-0 flex-1">
                    {entry ? <><p className="text-sm font-semibold text-[#173D2C]">{entry.subjectName}</p><p className="mt-1 text-xs text-[#69766F]">{entry.teacherName || 'Enseignant non affecté'}{entry.room ? ' · ' + entry.room : ''}</p></> : <p className="text-xs text-[#A0AAA4]">Libre</p>}
                  </div>
                  {entry && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#F2C94C]" />}
                </div>;
              }) : dayEntries.sort((a, b) => a.startTime.localeCompare(b.startTime)).map((entry) => (
                <div key={entry.id} className="flex gap-3 px-4 py-3">
                  <span className="w-24 shrink-0 pt-0.5 font-mono text-[10px] font-semibold text-[#78857D]">{entry.startTime}–{entry.endTime}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#173D2C]">{entry.subjectName}</p>
                    <p className="mt-1 text-xs font-semibold text-[#69766F]">{entry.className}</p>
                    <p className="mt-1 text-xs text-[#69766F]">{entry.teacherName || 'Enseignant non affecté'}{entry.room ? ' · ' + entry.room : ''}</p>
                  </div>
                </div>
              ))}
            </div>
          </article>;
        })}
        {!loading && schedule.length === 0 && <p className="rounded-2xl border border-dashed border-[#D8E2DB] bg-white p-8 text-center text-sm text-[#69766F]">Aucun cours planifié pour cette classe.</p>}
      </section>
    </div>
  );
};

export default TimetableManager;
