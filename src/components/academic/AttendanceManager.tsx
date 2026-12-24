import React, { useState, useEffect, useMemo } from 'react';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Check, X, Clock, AlertCircle } from 'lucide-react';

const getLocalDateString = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };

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
        setSelectedTimetableId(current => slots.some(slot => slot.id === current) ? current : (slots.length === 1 ? slots[0].id : ''));
        setLoadingTimetableSlots(false);
      })
      .catch((error: any) => { if (active) { setLoadingTimetableSlots(false); showToast(error.message || 'Impossible de charger les créneaux de cette date.', 'error'); } });
    return () => { active = false; };
  }, [selectedClassId, selectedSubjectId, attendanceDate, showToast]);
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
    if (!canReadAttendance || !selectedClassId) return;
    async function loadStudentsAndAttendance() {
      setLoading(true);
      try {
        const stRes: any[] = [];
        let page = 1;
        let hasMore = true;
        while (hasMore) {
          const pageResult = await apiFetch<any>(`/students?classId=${encodeURIComponent(selectedClassId)}&limit=100&page=${page}&paginated=true`);
          stRes.push(...(pageResult?.data || []));
          hasMore = Boolean(pageResult?.pagination?.hasMore);
          page += 1;
        }
        const attRes = await apiFetch<any[]>(`/attendance/records?classId=${encodeURIComponent(selectedClassId)}&date=${encodeURIComponent(attendanceDate)}&subjectId=${encodeURIComponent(selectedSubjectId)}&timetableId=${encodeURIComponent(selectedTimetableId)}`);
        setStudents(stRes);
        const recMap: Record<string, string> = {};
        const noteMap: Record<string, string> = {};
        const hasSavedRecords = Array.isArray(attRes) && attRes.length > 0;
        stRes.forEach((s) => {
          recMap[s.id] = canTakeAttendance && !hasSavedRecords ? 'PRESENT' : 'UNRECORDED';
        });
        (attRes || []).forEach((a) => {
          recMap[a.studentId] = a.status === 'RETARD' ? 'LATE' : a.status === 'EXCUSE' ? 'EXCUSED' : a.status;
          noteMap[a.studentId] = a.note || '';
        });
        setRecords(recMap);
        setNotes(noteMap);
      } catch (err: any) {
        showToast(err.message || 'Erreur de chargement des présences.', 'error');
      } finally {
        setLoading(false);
      }
    }
    loadStudentsAndAttendance();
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
      const payload = Object.entries(records).map(([studentId, status]) => ({
        studentId,
        classId: selectedClassId,
        date: attendanceDate,
        status: status === 'LATE' ? 'RETARD' : status === 'EXCUSED' ? 'EXCUSE' : status,
        note: notes[studentId]?.trim() || undefined,
      }));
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

  return (
    <div className="space-y-6">
      {canReadAttendance && (
        <div className="max-w-md space-y-1">
          <label htmlFor="attendance-subject" className="text-xs font-semibold text-[#344054]">Matière / séance</label>
          <select id="attendance-subject" value={selectedSubjectId} onChange={(e) => setSelectedSubjectId(e.target.value)} className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm" required disabled={!eligibleOptions.length}>
            {!eligibleOptions.length && <option value="">Aucune matière affectée</option>}
            {eligibleOptions.map((option) => <option key={option.subjectId} value={option.subjectId}>{option.subjectName} — {option.teacherName}</option>)}
          </select>
        </div>
      )}
      {canTakeAttendance && selectedSubjectId && (
        <p className="text-xs text-[#526157]">Professeur responsable : <strong>{eligibleOptions.find((option) => option.subjectId === selectedSubjectId)?.teacherName || 'Non défini'}</strong></p>
      )}
      <header className="flex flex-col gap-4 rounded-2xl border border-[#DDE7E0] bg-gradient-to-br from-[#0B3D2E] to-[#145A43] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">{canTakeAttendance ? 'Gestion scolaire' : 'Supervision scolaire'}</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">{canTakeAttendance ? 'Appel et contrôle des présences' : 'Synthèse des présences'}</h2><p className="mt-2 text-sm leading-6 text-white/75">{canTakeAttendance ? 'Enregistrez le statut de chaque élève pour la classe et la date sélectionnées.' : 'Consultez les présences de la classe et de la date sélectionnées.'}</p></div>
        {canTakeAttendance && <button
          onClick={handleSave}
          disabled={saving || loadingTimetableSlots || students.length === 0 || !selectedSubjectId || !selectedTeacherId || (timetableSlots.length > 0 && !selectedTimetableId)}
          className="min-h-11 self-start rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-[#0B3D2E] transition hover:bg-[#F0F5F1] disabled:opacity-50"
        >
          {saving ? 'Enregistrement...' : 'Enregistrer la présence'}
        </button>}
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[{label:"Présents",value:attendanceCounts.present},{label:"Absents",value:attendanceCounts.absent},{label:"En retard",value:attendanceCounts.late},{label:"Justifiés",value:attendanceCounts.excused},{label:"Non renseignés",value:attendanceCounts.unrecorded}].map(item=><div key={item.label} className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-[11px] font-semibold text-[#69736D]">{item.label}</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{item.value}</p></div>)}
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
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
          <select id="attendance-slot" value={selectedTimetableId} onChange={(e) => setSelectedTimetableId(e.target.value)} disabled={!timetableSlots.length} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 py-2 text-sm font-semibold">
            <option value="">{loadingTimetableSlots ? 'Chargement des créneaux…' : timetableSlots.length ? 'Choisir un créneau…' : 'Aucun créneau prévu ce jour'}</option>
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

      {canTakeAttendance && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setRecords(Object.fromEntries(students.map((student) => [student.id, 'PRESENT'])))} className="min-h-10 rounded-lg border border-[#B8DCC9] px-3 text-xs font-semibold text-[#176B49]">Toute la classe présente</button>
          <button type="button" onClick={() => setRecords(Object.fromEntries(students.map((student) => [student.id, 'ABSENT'])))} className="min-h-10 rounded-lg border border-[#E8C4C1] px-3 text-xs font-semibold text-[#A12B24]">Toute la classe absente</button>
        </div>
      )}
      <div className="overflow-hidden rounded-xl border border-[#E3EAE5] bg-white">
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
                    {loading ? 'Chargement...' : 'Aucun élève ne correspond à la recherche.'}
                  </td>
                </tr>
              ) : (
                filteredStudents.map((st) => {
                  const currentStatus = records[st.id] || (canTakeAttendance ? 'PRESENT' : 'UNRECORDED');
                  return (
                    <tr key={st.id} className="hover:bg-[#F7F8F7]/50">
                      <td className="p-3.5"><div className="flex items-center gap-2.5">{st.avatarUrl ? <img src={st.avatarUrl} alt="" className="h-9 w-9 rounded-full border border-[#E8ECEA] object-cover" loading="lazy" /> : <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E8ECEA] bg-[#EAF0EB] text-xs font-bold text-[#315C43]">{st.firstName?.[0]}{st.lastName?.[0]}</span>}<div><p className="font-bold text-[#0A0A0A]">{st.name || `${st.firstName || ''} ${st.lastName || ''}`.trim()}</p><p className="text-[11px] text-[#69736D]">{st.matricule || 'Matricule non renseigné'}{st.birthDate ? ' · ' + String(st.birthDate).slice(0, 10).split('-').reverse().join('/') : ''}</p></div></div></td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-1.5">
                          {canTakeAttendance ? <>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(st.id, 'PRESENT')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                              currentStatus === 'PRESENT'
                                ? 'bg-[#18A66A] text-white shadow-xs'
                                : 'bg-[#F7F8F7] text-[#69736D] hover:bg-[#E8ECEA]'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" /> Présent
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(st.id, 'ABSENT')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                              currentStatus === 'ABSENT'
                                ? 'bg-red-600 text-white shadow-xs'
                                : 'bg-[#F7F8F7] text-[#69736D] hover:bg-[#E8ECEA]'
                            }`}
                          >
                            <X className="w-3.5 h-3.5" /> Absent
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(st.id, 'LATE')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                              currentStatus === 'LATE'
                                ? 'bg-amber-500 text-white shadow-xs'
                                : 'bg-[#F7F8F7] text-[#69736D] hover:bg-[#E8ECEA]'
                            }`}
                          >
                            <Clock className="w-3.5 h-3.5" /> En retard
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(st.id, 'EXCUSED')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                              currentStatus === 'EXCUSED'
                                ? 'bg-blue-600 text-white shadow-xs'
                                : 'bg-[#F7F8F7] text-[#69736D] hover:bg-[#E8ECEA]'
                            }`}
                          >
                            <AlertCircle className="w-3.5 h-3.5" /> Justifié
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
          {filteredStudents.length === 0 ? <p className="px-4 py-10 text-center text-sm text-[#69736D]">{loading ? 'Chargement...' : 'Aucun élève dans cette classe.'}</p> : filteredStudents.map((st) => {
            const currentStatus = records[st.id] || (canTakeAttendance ? 'PRESENT' : 'UNRECORDED');
            const options = [
              { value: 'PRESENT', label: 'Présent', active: 'bg-[#00A85F] text-[#062016]' },
              { value: 'ABSENT', label: 'Absent', active: 'bg-[#B42318] text-white' },
              { value: 'LATE', label: 'En retard', active: 'bg-[#B7791F] text-white' },
              { value: 'EXCUSED', label: 'Justifié', active: 'bg-[#315C9B] text-white' },
            ];
            return <article key={st.id} className="space-y-3 border-b border-[#E8EDE9] p-4">
              <div className="flex items-center gap-2.5">{st.avatarUrl ? <img src={st.avatarUrl} alt="" className="h-10 w-10 rounded-full border border-[#E8ECEA] object-cover" loading="lazy" /> : <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E8ECEA] bg-[#EAF0EB] text-xs font-bold text-[#315C43]">{st.firstName?.[0]}{st.lastName?.[0]}</span>}<div><p className="text-sm font-semibold text-[#17251D]">{st.name || `${st.firstName || ''} ${st.lastName || ''}`.trim()}</p><p className="text-[11px] text-[#69736D]">{st.matricule || 'Matricule non renseigné'}{st.birthDate ? ' · ' + String(st.birthDate).slice(0, 10).split('-').reverse().join('/') : ''}</p></div></div>
              {canTakeAttendance && <input value={notes[st.id] || ''} onChange={(event) => setNotes((previous) => ({ ...previous, [st.id]: event.target.value }))} maxLength={500} placeholder="Observation (facultative)" className="min-h-10 w-full rounded-lg border border-[#E3EAE5] px-3 text-xs outline-none focus:border-[#0B3D2E]" />}
              <div className="grid grid-cols-2 gap-2">
                {canTakeAttendance ? options.map((option) => <button key={option.value} type="button" aria-pressed={currentStatus === option.value} onClick={() => handleStatusChange(st.id, option.value)} className={'min-h-11 rounded-xl px-3 py-2 text-xs font-semibold ' + (currentStatus === option.value ? option.active : 'border border-[#E3EAE5] bg-white text-[#69766F]')}>{option.label}</button>) : <span className="col-span-2 rounded-xl bg-[#F7F8F7] px-3 py-3 text-center text-xs font-semibold text-[#46534B]">{currentStatus === 'LATE' ? 'En retard' : currentStatus === 'EXCUSED' ? 'Justifié' : currentStatus === 'ABSENT' ? 'Absent' : currentStatus === 'UNRECORDED' ? 'Non renseigné' : 'Présent'}</span>}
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
