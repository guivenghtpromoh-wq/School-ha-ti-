import React, { useState, useEffect, useMemo } from 'react';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

const getLocalDateString = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };

const AttendanceIcon: React.FC<{ name: 'check' | 'close' | 'clock' | 'alert'; className?: string }> = ({ name, className }) => {
  const paths = {
    check: <path d="m5 12 4 4L19 6" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    alert: <><circle cx="12" cy="12" r="9" /><path d="M12 8v4m0 4h.01" /></>,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
};

export const AttendanceManager: React.FC = () => {
  const { showToast } = useToast();
  const { user } = useAuth();
  const [permissions, setPermissions] = useState<string[]>([]);
  const canTakeAttendance = user?.role === 'PROFESSEUR' || (user?.role === 'DIRECTION' && permissions.includes('academic.attendance.take'));
  const canReadAttendance = user?.role === 'PROFESSEUR' || (user?.role === 'DIRECTION' && (permissions.includes('academic.attendance.read') || canTakeAttendance));
  const [classes, setClasses] = useState<any[]>([]);
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [eligibleOptions, setEligibleOptions] = useState<any[]>([]);
  const [timetableSlots, setTimetableSlots] = useState<any[]>([]);
  const [selectedTimetableId, setSelectedTimetableId] = useState('');
  const [loadingTimetableSlots, setLoadingTimetableSlots] = useState(false);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [students, setStudents] = useState<any[]>([]);
  const [attendanceSessions, setAttendanceSessions] = useState<any[]>([]);
  const [attendanceDate, setAttendanceDate] = useState(getLocalDateString());
  const [records, setRecords] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');

  useEffect(() => {
    if (user?.role !== 'DIRECTION') return;
    let cancelled = false;
    apiFetch<{ permissions: string[] }>('/auth/permissions')
      .then(data => { if (!cancelled) setPermissions(Array.isArray(data.permissions) ? data.permissions : []); })
      .catch(() => { if (!cancelled) setPermissions([]); });
  return () => { cancelled = true; };
  }, [user?.role]);

  useEffect(() => {
    if (!canReadAttendance) {
      setClasses([]);
      setSelectedClassId('');
      return;
    }
    async function loadClasses() {
      try {
        const data = await apiFetch<any[]>('/classes');
        setClasses(data || []);
        if (data && data.length > 0) {
          setSelectedClassId(data[0].id);
        }
      } catch (err: any) {
        showToast(err.message || 'Erreur lors du chargement des classes.', 'error');
      }
    }
    loadClasses();
  }, [user?.role, canReadAttendance]);

  useEffect(() => {
    let active = true;
    setEligibleOptions([]);
    setSelectedSubjectId('');
    setSelectedTeacherId('');
    async function loadEligibleOptions() {
      if (!canReadAttendance || !selectedClassId) return;
      try {
        const rows = await apiFetch<any[]>(`/attendance/eligible-options?classId=${encodeURIComponent(selectedClassId)}`);
        if (!active) return;
        const available = Array.isArray(rows) ? rows : [];
        setEligibleOptions(available);
        setSelectedSubjectId(available[0]?.subjectId || '');
        setSelectedTeacherId(available[0]?.teacherId || '');
      } catch (error: any) {
        if (active) showToast(error.message || 'Impossible de charger les matières affectées à cette classe.', 'error');
      }
    }
    loadEligibleOptions();
    return () => { active = false; };
  }, [user?.role, canReadAttendance, selectedClassId, showToast]);

  useEffect(() => {
    let active = true;
    setTimetableSlots([]);
    if (!selectedClassId || !selectedSubjectId) { setLoadingTimetableSlots(false); return () => { active = false; }; }
    setLoadingTimetableSlots(true);
    apiFetch<any[]>(`/timetable?classId=${encodeURIComponent(selectedClassId)}`)
      .then(rows => {
        if (!active) return;
        const [year, month, day] = attendanceDate.split('-').map(Number);
        const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay() || 7;
        const slots = (Array.isArray(rows) ? rows : []).filter(slot => slot.subjectId === selectedSubjectId && slot.dayOfWeek === weekday);
        setTimetableSlots(slots);
        setSelectedTimetableId(current => slots.some(slot => slot.id === current) || attendanceSessions.some(session => session.date === attendanceDate && session.subjectId === selectedSubjectId && session.timetableId === current) ? current : (slots.length === 1 ? slots[0].id : ''));
        setLoadingTimetableSlots(false);
      })
      .catch((error: any) => { if (active) { setLoadingTimetableSlots(false); showToast(error.message || 'Impossible de charger les créneaux de cette date.', 'error'); } });
    return () => { active = false; };
  }, [selectedClassId, selectedSubjectId, attendanceDate, attendanceSessions, showToast]);
  useEffect(() => {
    const option = eligibleOptions.find((item) => item.subjectId === selectedSubjectId);
    setSelectedTeacherId(option?.teacherId || '');
  }, [eligibleOptions, selectedSubjectId]);

  useEffect(() => {
    let active = true;
    if (!canReadAttendance || !selectedClassId) {
      setAttendanceSessions([]);
      return () => { active = false; };
    }
    apiFetch<any[]>(`/attendance?classId=${encodeURIComponent(selectedClassId)}`)
      .then(rows => { if (active) setAttendanceSessions(Array.isArray(rows) ? rows : []); })
      .catch((error: any) => { if (active) showToast(error.message || 'Impossible de charger l’historique des appels.', 'error'); });
    return () => { active = false; };
  }, [selectedClassId, canReadAttendance, showToast]);

  useEffect(() => {
    let active = true;
    if (!canReadAttendance || !selectedClassId) {
      setStudents([]);
      setRecords({});
      setNotes({});
      setLoading(false);
      return () => { active = false; };
    }
    async function loadStudentsAndAttendance() {
      setLoading(true);
      try {
        const stRes: any[] = [];
        let page = 1;
        let hasMore = true;
        while (hasMore) {
          const pageResult = await apiFetch<any>(`/students?classId=${encodeURIComponent(selectedClassId)}&limit=100&page=${page}&paginated=true`);
          if (!active) return;
          stRes.push(...(pageResult?.data || []));
          hasMore = Boolean(pageResult?.pagination?.hasMore);
          page += 1;
        }
        const attRes = await apiFetch<any[]>(`/attendance/records?classId=${encodeURIComponent(selectedClassId)}&date=${encodeURIComponent(attendanceDate)}&subjectId=${encodeURIComponent(selectedSubjectId)}&timetableId=${encodeURIComponent(selectedTimetableId)}`);
        if (!active) return;
        setStudents(stRes);
        const recMap: Record<string, string> = {};
        const noteMap: Record<string, string> = {};
        const hasSavedRecords = Array.isArray(attRes) && attRes.length > 0;
        stRes.forEach((student) => {
          recMap[student.id] = canTakeAttendance && !hasSavedRecords ? 'PRESENT' : 'UNRECORDED';
        });
        (attRes || []).forEach((record) => {
          recMap[record.studentId] = record.status === 'RETARD' ? 'LATE' : record.status === 'EXCUSE' ? 'EXCUSED' : record.status;
          noteMap[record.studentId] = record.note || '';
        });
        setRecords(recMap);
        setNotes(noteMap);
      } catch (err: any) {
        if (active) showToast(err.message || 'Erreur de chargement des présences.', 'error');
      } finally {
        if (active) setLoading(false);
      }
    }
    loadStudentsAndAttendance();
    return () => { active = false; };
  }, [selectedClassId, selectedSubjectId, selectedTimetableId, attendanceDate, canReadAttendance]);

  const filteredStudents = useMemo(() => { const term=studentSearch.trim().toLocaleLowerCase('fr'); return students.filter((student) => !term || [student.name, student.firstName, student.lastName, student.matricule].some((value) => String(value || '').toLocaleLowerCase('fr').includes(term))); }, [students, studentSearch]);
  const attendanceCounts = useMemo(() => ({
    present: students.filter(student => records[student.id] === 'PRESENT').length,
    absent: students.filter(student => records[student.id] === 'ABSENT').length,
    late: students.filter(student => records[student.id] === 'LATE').length,
    excused: students.filter(student => records[student.id] === 'EXCUSED').length,
    unrecorded: students.filter(student => !records[student.id] || records[student.id] === 'UNRECORDED').length,
  }), [students, records]);

  const handleStatusChange = (studentId: string, status: string) => {
    if (!canTakeAttendance) return;
    setRecords((prev) => ({ ...prev, [studentId]: status }));
  };

  const handleSave = async () => {
    if (!canTakeAttendance) return;
    setSaving(true);
    try {
      const payload = Object.entries(records)
        .filter(([, status]) => ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'].includes(status))
        .map(([studentId, status]) => ({
          studentId,
          status: status === 'LATE' ? 'RETARD' : status === 'EXCUSED' ? 'EXCUSE' : status,
          note: notes[studentId]?.trim() || undefined,
        }));
      if (payload.length === 0) {
        throw new Error('Renseignez au moins une présence avant d’enregistrer la feuille.');
      }
      if (user?.role === 'DIRECTION' && !selectedTeacherId) {
        throw new Error('Sélectionnez l’enseignant responsable de cette séance.');
      }
      await apiFetch('/attendance', {
        method: 'POST',
        body: JSON.stringify({
          classId: selectedClassId,
          teacherId: selectedTeacherId || undefined,
          subjectId: selectedSubjectId || undefined,
          timetableId: selectedTimetableId || undefined,
          date: attendanceDate,
          records: payload.map(({ studentId, status, note }) => ({ studentId, status, note })),
        }),
      });
      const refreshedSessions = await apiFetch<any[]>(`/attendance?classId=${encodeURIComponent(selectedClassId)}`);
      setAttendanceSessions(Array.isArray(refreshedSessions) ? refreshedSessions : []);
      showToast('Feuille de présence enregistrée avec succès !', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de l’enregistrement.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const attendanceCompletion = students.length ? Math.round(((students.length - attendanceCounts.unrecorded) / students.length) * 100) : 0;

  return (
    <div className="attendance-workspace space-y-6">
      <style>{`
        @keyframes attendance-enter { from { opacity: 0; transform: translateY(12px) scale(.99); } to { opacity: 1; transform: translateY(0) scale(1); } }
        @keyframes attendance-count { 0% { opacity: .35; transform: translateY(5px); } 100% { opacity: 1; transform: translateY(0); } }
        @keyframes attendance-pulse { 0%,100% { box-shadow: 0 0 0 0 rgba(39,183,101,0); } 50% { box-shadow: 0 0 0 5px rgba(39,183,101,.12); } }\n        @keyframes attendance-shimmer { to { background-position: -180% 0; } }\n        .attendance-loading { background: linear-gradient(100deg,#edf2ee 20%,#f8faf8 42%,#edf2ee 64%); background-size: 200% 100%; animation: attendance-shimmer 1.35s linear infinite; }
        .attendance-workspace .attendance-reveal { animation: attendance-enter .48s cubic-bezier(.2,.75,.25,1) both; }
        .attendance-workspace .attendance-stat { transition: transform .24s ease, border-color .24s ease, background .24s ease; }
        .attendance-workspace .attendance-stat:hover { transform: translateY(-3px); border-color: rgba(39,183,101,.45); }
        .attendance-workspace .attendance-number { animation: attendance-count .35s ease both; }
        .attendance-workspace .attendance-student { animation: attendance-enter .42s cubic-bezier(.2,.75,.25,1) both; }
        .attendance-workspace .attendance-action { transition: transform .18s ease, box-shadow .18s ease, background .18s ease; }
        .attendance-workspace .attendance-action:active { transform: scale(.96); }
        .attendance-workspace .attendance-action[aria-pressed="true"] { animation: attendance-pulse .55s ease-out; }
        .attendance-workspace .attendance-progress { transition: width .65s cubic-bezier(.2,.75,.25,1); }
        @media (prefers-reduced-motion: reduce) { .attendance-workspace *, .attendance-workspace *::before, .attendance-workspace *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; scroll-behavior: auto !important; transition-duration: .01ms !important; } }
      `}</style>
      {canReadAttendance && (
        <div className="max-w-md space-y-1">
          <label htmlFor="attendance-subject" className="text-xs font-semibold text-[#344054]">Matière / séance</label>
          <select id="attendance-subject" value={selectedSubjectId} onChange={(e) => setSelectedSubjectId(e.target.value)} className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm" required disabled={!eligibleOptions.length}>
            {!eligibleOptions.length && <option value="">Aucune matière affectée</option>}
            {selectedSubjectId && !eligibleOptions.some(option => option.subjectId === selectedSubjectId) && attendanceSessions.some(session => session.subjectId === selectedSubjectId) && <option value={selectedSubjectId}>{attendanceSessions.find(session => session.subjectId === selectedSubjectId)?.subjectName || 'Matière historique'} — archive</option>}
            {eligibleOptions.map((option) => <option key={option.subjectId} value={option.subjectId}>{option.subjectName} — {option.teacherName}</option>)}
          </select>
        </div>
      )}
      {canTakeAttendance && selectedSubjectId && (
        <p className="text-xs text-[#526157]">Professeur responsable : <strong>{eligibleOptions.find((option) => option.subjectId === selectedSubjectId)?.teacherName || 'Non défini'}</strong></p>
      )}
      <header className="attendance-reveal relative isolate flex flex-col gap-5 overflow-hidden rounded-[1.6rem] border border-[#26372D] bg-[#08110C] p-5 text-white shadow-[0_18px_55px_rgba(5,24,14,.18)] sm:flex-row sm:items-center sm:justify-between sm:p-7">
        <div className="relative z-10 max-w-2xl"><p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#65D99A]">{canTakeAttendance ? 'Registre académique · Appel de classe' : 'Registre académique · Consultation'}</p><h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-[1.85rem]">{canTakeAttendance ? 'Suivi des présences' : 'Synthèse des présences'}</h2><p className="mt-2 max-w-xl text-sm leading-6 text-[#B6C5BB]">{canTakeAttendance ? 'Enregistrez les présences, retards et absences de votre classe.' : 'Consultez les présences enregistrées pour la classe sélectionnée.'}</p><div className="mt-5 max-w-md"><div className="mb-2 flex items-center justify-between text-[11px] font-medium text-[#B6C5BB]"><span>Appel renseigné</span><span className="tabular-nums text-white">{attendanceCompletion}%</span></div><div role="progressbar" aria-label="Progression de l’appel" aria-valuemin={0} aria-valuemax={100} aria-valuenow={attendanceCompletion} className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="attendance-progress h-full rounded-full bg-[#36C879]" style={{ width: `${attendanceCompletion}%` }} /></div></div></div><div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-24 h-64 w-64 rounded-full border border-[#36C879]/15" /><div aria-hidden="true" className="pointer-events-none absolute -right-2 -top-16 h-48 w-48 rounded-full border border-[#36C879]/10" />
        {canTakeAttendance && <button
          onClick={handleSave}
          disabled={saving || loadingTimetableSlots || students.length === 0 || !Object.values(records).some(status => ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'].includes(status)) || !selectedSubjectId || !selectedTeacherId || (timetableSlots.length > 0 && !selectedTimetableId)}
          className="attendance-action relative z-10 min-h-12 self-start rounded-xl bg-[#EAF8EF] px-5 py-3 text-sm font-bold text-[#0B3D2E] shadow-lg shadow-black/10 transition hover:-translate-y-0.5 hover:bg-white disabled:cursor-not-allowed disabled:opacity-45"
        >
          {saving ? 'Enregistrement...' : 'Enregistrer la présence'}
        </button>}
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[{label:"Présents",value:attendanceCounts.present},{label:"Absents",value:attendanceCounts.absent},{label:"En retard",value:attendanceCounts.late},{label:"Justifiés",value:attendanceCounts.excused},{label:"Non renseignés",value:attendanceCounts.unrecorded}].map(item=><div key={item.label} className="attendance-stat attendance-reveal rounded-2xl border border-[#E3EAE5] bg-white p-4 shadow-[0_5px_20px_rgba(16,38,24,.035)]" style={{ animationDelay: `${['Présents','Absents','En retard','Justifiés','Non renseignés'].indexOf(item.label) * 55}ms` }}><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#758078]">{item.label}</p><p key={item.value} className="attendance-number mt-2 text-2xl font-semibold tabular-nums tracking-tight text-[#14251C]">{item.value}</p></div>)}
      </div>

      <div className="attendance-reveal grid grid-cols-1 gap-3 rounded-2xl border border-[#E3EAE5] bg-white p-4 shadow-[0_8px_30px_rgba(16,38,24,.035)] sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Classe</label>
          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 py-2 text-sm font-semibold focus:border-[#0B3D2E] focus:outline-none"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="attendance-slot" className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Créneau horaire</label>
          <select id="attendance-slot" value={selectedTimetableId} onChange={(e) => setSelectedTimetableId(e.target.value)} disabled={!timetableSlots.length && !attendanceSessions.some(session => session.date === attendanceDate && session.subjectId === selectedSubjectId && session.timetableId === selectedTimetableId)} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 py-2 text-sm font-semibold">
            <option value="">{loadingTimetableSlots ? 'Chargement des créneaux…' : timetableSlots.length ? 'Choisir un créneau…' : 'Aucun créneau prévu ce jour'}</option>
            {selectedTimetableId && !timetableSlots.some(slot => slot.id === selectedTimetableId) && attendanceSessions.some(session => session.date === attendanceDate && session.subjectId === selectedSubjectId && session.timetableId === selectedTimetableId) && <option value={selectedTimetableId}>Créneau historique</option>}
            {timetableSlots.map(slot => <option key={slot.id} value={slot.id}>{slot.startTime}–{slot.endTime}{slot.room ? ` · ${slot.room}` : ''}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Date</label>
          <input
            type="date"
            value={attendanceDate}
            onChange={(e) => setAttendanceDate(e.target.value)}
            className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 py-2 text-sm font-semibold focus:border-[#0B3D2E] focus:outline-none"
          >
          </input>
        </div>
        <label className="block text-xs font-semibold text-[#46534B] sm:col-span-1">Rechercher un élève
          <input type="search" value={studentSearch} onChange={event=>setStudentSearch(event.target.value)} placeholder="Nom ou matricule…" className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm outline-none focus:border-[#0B3D2E]" />
        </label>
      </div>

      <div className="flex items-center justify-between gap-3 text-xs text-[#69736D]">
        <span>{loading ? "Chargement de la liste…" : `${filteredStudents.length} élève(s) affiché(s) sur ${students.length}`}</span>
        {studentSearch.trim() && <button type="button" onClick={() => setStudentSearch("")} className="font-semibold text-[#176B49] underline-offset-2 hover:underline">Effacer la recherche</button>}
      </div>
      {canTakeAttendance && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setRecords(Object.fromEntries(students.map((student) => [student.id, 'PRESENT'])))} className="attendance-action min-h-10 rounded-lg border border-[#B8DCC9] px-3 text-xs font-semibold text-[#176B49] hover:-translate-y-0.5 hover:bg-[#F0FAF4]">Toute la classe présente</button>
          <button type="button" onClick={() => setRecords(Object.fromEntries(students.map((student) => [student.id, 'ABSENT'])))} className="attendance-action min-h-10 rounded-lg border border-[#E8C4C1] px-3 text-xs font-semibold text-[#A12B24] hover:-translate-y-0.5 hover:bg-[#FFF5F4]">Toute la classe absente</button>
        </div>
      )}
      <div aria-busy={loading} className="attendance-reveal overflow-hidden rounded-2xl border border-[#E3EAE5] bg-white shadow-[0_8px_30px_rgba(16,38,24,.035)]">
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] uppercase text-[10px] tracking-wider font-semibold">
              <tr>
                <th className="p-3.5">Élève</th>
                <th className="p-3.5">Statut de présence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECEA]">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={2} className="p-8 text-center text-[#69736D]">
                    {loading ? <span className="mx-auto block max-w-xs space-y-2"><span className="attendance-loading block h-3 w-full rounded-full" /><span className="attendance-loading block h-3 w-2/3 rounded-full" /></span> : "Aucun élève ne correspond à la recherche."}
                  </td>
                </tr>
              ) : (
                filteredStudents.map((st) => {
                  const currentStatus = records[st.id] || (canTakeAttendance ? 'PRESENT' : 'UNRECORDED');
                  return (
                    <tr key={st.id} className="attendance-student hover:bg-[#F3F8F4]" style={{ animationDelay: `${Math.min(filteredStudents.indexOf(st), 12) * 28}ms` }}>
                      <td className="p-3.5"><div className="flex items-center gap-2.5">{st.avatarUrl ? <img src={st.avatarUrl} alt="" className="h-9 w-9 rounded-full border border-[#E8ECEA] object-cover" loading="lazy" /> : <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E8ECEA] bg-[#EAF0EB] text-xs font-bold text-[#315C43]">{st.firstName?.[0]}{st.lastName?.[0]}</span>}<div><p className="font-bold text-[#0A0A0A]">{st.name || `${st.firstName || ''} ${st.lastName || ''}`.trim()}</p><p className="text-[11px] text-[#69736D]">{st.matricule || 'Matricule non renseigné'}{st.birthDate ? ' · ' + String(st.birthDate).slice(0, 10).split('-').reverse().join('/') : ''}</p></div></div></td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-1.5">
                          {canTakeAttendance ? <>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(st.id, 'PRESENT')}
                            aria-pressed={currentStatus === 'PRESENT'}
                            className={`attendance-action px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                              currentStatus === 'PRESENT'
                                ? 'bg-[#18A66A] text-white shadow-xs'
                                : 'bg-[#F7F8F7] text-[#69736D] hover:bg-[#E8ECEA]'
                            }`}
                          >
                            <AttendanceIcon name="check" className="h-3.5 w-3.5" /> Présent
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(st.id, 'ABSENT')}
                            aria-pressed={currentStatus === 'ABSENT'}
                            className={`attendance-action px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                              currentStatus === 'ABSENT'
                                ? 'bg-red-600 text-white shadow-xs'
                                : 'bg-[#F7F8F7] text-[#69736D] hover:bg-[#E8ECEA]'
                            }`}
                          >
                            <AttendanceIcon name="close" className="h-3.5 w-3.5" /> Absent
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(st.id, 'LATE')}
                            aria-pressed={currentStatus === 'LATE'}
                            className={`attendance-action px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                              currentStatus === 'LATE'
                                ? 'bg-amber-500 text-white shadow-xs'
                                : 'bg-[#F7F8F7] text-[#69736D] hover:bg-[#E8ECEA]'
                            }`}
                          >
                            <AttendanceIcon name="clock" className="h-3.5 w-3.5" /> En retard
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(st.id, 'EXCUSED')}
                            aria-pressed={currentStatus === 'EXCUSED'}
                            className={`attendance-action px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                              currentStatus === 'EXCUSED'
                                ? 'bg-blue-600 text-white shadow-xs'
                                : 'bg-[#F7F8F7] text-[#69736D] hover:bg-[#E8ECEA]'
                            }`}
                          >
                            <AttendanceIcon name="alert" className="h-3.5 w-3.5" /> Justifié
                          </button>
                          </> : <span className="rounded-lg bg-[#F7F8F7] px-3 py-1.5 text-xs font-semibold text-[#46534B]">{currentStatus === 'LATE' ? 'En retard' : currentStatus === 'EXCUSED' ? 'Justifié' : currentStatus === 'ABSENT' ? 'Absent' : currentStatus === 'UNRECORDED' ? 'Non renseigné' : 'Présent'}</span>}
                        </div>
                        {canTakeAttendance && <input value={notes[st.id] || ''} onChange={(event) => setNotes((previous) => ({ ...previous, [st.id]: event.target.value }))} maxLength={500} placeholder="Observation (facultative)" className="mt-2 min-h-9 w-full max-w-md rounded-lg border border-[#E3EAE5] px-3 text-xs outline-none focus:border-[#0B3D2E]" />}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="divide-y divide-[#E8EDE9] md:hidden">
          {filteredStudents.length === 0 ? <p className="px-4 py-10 text-center text-sm text-[#69736D]">{loading ? <span className="mx-auto block max-w-xs space-y-2"><span className="attendance-loading block h-3 w-full rounded-full" /><span className="attendance-loading block h-3 w-2/3 rounded-full" /></span> : "Aucun élève dans cette classe."}</p> : filteredStudents.map((st) => {
            const currentStatus = records[st.id] || (canTakeAttendance ? 'PRESENT' : 'UNRECORDED');
            const options = [
              { value: 'PRESENT', label: 'Présent', active: 'bg-[#00A85F] text-[#062016]' },
              { value: 'ABSENT', label: 'Absent', active: 'bg-[#B42318] text-white' },
              { value: 'LATE', label: 'En retard', active: 'bg-[#B7791F] text-white' },
              { value: 'EXCUSED', label: 'Justifié', active: 'bg-[#315C9B] text-white' },
            ];
            return <article key={st.id} className="attendance-student space-y-3 border-b border-[#E8EDE9] p-4 transition-colors duration-200 hover:bg-[#F7FAF7]" style={{ animationDelay: `${Math.min(filteredStudents.indexOf(st), 12) * 35}ms` }}>
              <div className="flex items-center gap-2.5">{st.avatarUrl ? <img src={st.avatarUrl} alt="" className="h-10 w-10 rounded-full border border-[#E8ECEA] object-cover" loading="lazy" /> : <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E8ECEA] bg-[#EAF0EB] text-xs font-bold text-[#315C43]">{st.firstName?.[0]}{st.lastName?.[0]}</span>}<div><p className="text-sm font-semibold text-[#17251D]">{st.name || `${st.firstName || ''} ${st.lastName || ''}`.trim()}</p><p className="text-[11px] text-[#69736D]">{st.matricule || 'Matricule non renseigné'}{st.birthDate ? ' · ' + String(st.birthDate).slice(0, 10).split('-').reverse().join('/') : ''}</p></div></div>
              {canTakeAttendance && <input value={notes[st.id] || ''} onChange={(event) => setNotes((previous) => ({ ...previous, [st.id]: event.target.value }))} maxLength={500} placeholder="Observation (facultative)" className="min-h-10 w-full rounded-lg border border-[#E3EAE5] px-3 text-xs outline-none focus:border-[#0B3D2E]" />}
              <div className="grid grid-cols-2 gap-2">
                {canTakeAttendance ? options.map((option) => <button key={option.value} type="button" aria-pressed={currentStatus === option.value} onClick={() => handleStatusChange(st.id, option.value)} className={'attendance-action min-h-11 rounded-xl px-3 py-2 text-xs font-semibold ' + (currentStatus === option.value ? option.active + ' shadow-md shadow-black/10' : 'border border-[#E3EAE5] bg-white text-[#69766F] hover:border-[#9BCBAD] hover:bg-[#F5FAF6]')}>{option.label}</button>) : <span className="col-span-2 rounded-xl bg-[#F7F8F7] px-3 py-3 text-center text-xs font-semibold text-[#46534B]">{currentStatus === 'LATE' ? 'En retard' : currentStatus === 'EXCUSED' ? 'Justifié' : currentStatus === 'ABSENT' ? 'Absent' : currentStatus === 'UNRECORDED' ? 'Non renseigné' : 'Présent'}</span>}
              </div>
            </article>;
          })}
        </div>
      </div>
      <section className="space-y-3">
        <div>
          <h3 className="font-bold text-[#17251D]">Historique des appels</h3>
          <p className="text-xs text-[#69736D]">Sélectionnez un appel précédent pour consulter ou corriger sa feuille.</p>
        </div>
        <div className="overflow-hidden rounded-xl border border-[#E3EAE5] bg-white">
          {attendanceSessions.length === 0 ? <p className="p-5 text-sm text-[#69736D]">Aucun appel enregistré pour cette classe.</p> : attendanceSessions.map(session => (
            <button key={session.id} type="button" onClick={() => { setAttendanceDate(session.date); setSelectedSubjectId(session.subjectId || ''); setSelectedTimetableId(session.timetableId || ''); }} className="flex min-h-14 w-full items-center justify-between gap-3 border-b border-[#EDF0ED] px-4 py-3 text-left last:border-b-0 hover:bg-[#F7F9F7]">
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-[#24392D]">{session.subjectName || 'Appel général'}{session.startTime && session.endTime ? ` · ${session.startTime}–${session.endTime}` : ''}</span>
                <span className="block text-xs text-[#69736D]">{String(session.date || '').split('-').reverse().join('/')} · {session.className}</span>
              </span>
              <span className="shrink-0 rounded-full bg-[#EAF4ED] px-2.5 py-1 text-[11px] font-semibold text-[#176B49]">{session.status === 'COMPLETED' ? 'Terminé' : 'En cours'}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};

export default AttendanceManager;
