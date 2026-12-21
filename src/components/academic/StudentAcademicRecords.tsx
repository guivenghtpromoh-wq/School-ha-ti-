import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

type Child = { id: string; firstName: string; lastName: string; matricule: string; className?: string };
type GradeRow = {
  id: string; studentId: string; studentFirstName: string; studentLastName: string;
  studentMatricule: string; className: string; subjectName: string; assessmentTitle: string;
  assessmentDate: string; maxScore: number; weight: number; score: number; comment?: string; termName: string;
};
type AttendanceRow = {
  id: string; studentId: string; studentFirstName: string; studentLastName: string;
  studentMatricule: string; className: string; subjectName?: string; date: string;
  status: 'PRESENT' | 'ABSENT' | 'RETARD' | 'EXCUSE'; note?: string;
};

type Props = { initialView?: 'grades' | 'attendance' };

export const StudentAcademicRecords: React.FC<Props> = ({ initialView = 'grades' }) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [view, setView] = useState<'grades' | 'attendance'>(initialView);
  const [children, setChildren] = useState<Child[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [grades, setGrades] = useState<GradeRow[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<Child[]>('/students?limit=100')
      .then(rows => {
        if (!active) return;
        const available = rows || [];
        setChildren(available);
        if (user?.role === 'ELEVE') setSelectedStudentId(available[0]?.id || '');
        else setSelectedStudentId(current => current && available.some(item => item.id === current) ? current : '');
      })
      .catch((error: any) => { if (active) showToast(error.message || 'Impossible de charger les élèves liés au compte.', 'error'); });
    return () => { active = false; };
  }, [user?.role, showToast]);

  useEffect(() => {
    let active = true;
    async function loadRecords() {
      setLoading(true);
      try {
        const suffix = selectedStudentId ? `?studentId=${encodeURIComponent(selectedStudentId)}` : '';
        const [gradeRows, attendanceRows] = await Promise.all([
          apiFetch<GradeRow[]>(`/grades/my-results${suffix}`),
          apiFetch<AttendanceRow[]>(`/attendance/my-records${suffix}`),
        ]);
        if (!active) return;
        setGrades(gradeRows || []);
        setAttendance(attendanceRows || []);
      } catch (error: any) {
        if (active) {
          setGrades([]);
          setAttendance([]);
          showToast(error.message || 'Impossible de charger le dossier académique.', 'error');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    if (selectedStudentId || user?.role === 'PARENT') loadRecords();
    else { setGrades([]); setAttendance([]); setLoading(false); }
    return () => { active = false; };
  }, [selectedStudentId, user?.role, showToast]);

  const statusLabels: Record<string, string> = {
    PRESENT: 'Présent', ABSENT: 'Absent', RETARD: 'En retard', EXCUSE: 'Justifié',
  };
  const selectedChild = children.find(child => child.id === selectedStudentId);

  return (
    <section className="space-y-5">
      <header className="rounded-xl bg-[#047857] p-5 text-white">
        <p className="text-xs font-semibold uppercase tracking-wider text-white/70">Dossier académique</p>
        <h2 className="mt-1 text-2xl font-bold">{user?.role === 'PARENT' ? 'Suivi scolaire de la famille' : 'Mon dossier scolaire'}</h2>
        <p className="mt-2 text-sm text-white/80">Seules les notes publiées par l’établissement et les présences associées à votre compte sont affichées.</p>
      </header>

      {user?.role === 'PARENT' && (
        <label className="block rounded-xl border border-[#E2E8F0] bg-white p-4 text-xs font-semibold text-[#334155]">
          Enfant
          <select value={selectedStudentId} onChange={event => setSelectedStudentId(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm">
            <option value="">Tous les enfants liés</option>
            {children.map(child => <option key={child.id} value={child.id}>{child.firstName} {child.lastName}{child.className ? ` · ${child.className}` : ''}</option>)}
          </select>
        </label>
      )}

      <div className="flex gap-2 border-b border-[#E2E8F0]">
        <button type="button" onClick={() => setView('grades')} aria-pressed={view === 'grades'} className={`min-h-11 border-b-2 px-4 text-sm font-semibold ${view === 'grades' ? 'border-[#047857] text-[#047857]' : 'border-transparent text-[#64748B]'}`}>Résultats</button>
        <button type="button" onClick={() => setView('attendance')} aria-pressed={view === 'attendance'} className={`min-h-11 border-b-2 px-4 text-sm font-semibold ${view === 'attendance' ? 'border-[#047857] text-[#047857]' : 'border-transparent text-[#64748B]'}`}>Présences</button>
      </div>

      {loading ? <div className="rounded-xl border border-[#E2E8F0] bg-white p-10 text-center text-sm text-[#64748B]">Chargement du dossier…</div> : view === 'grades' ? (
        grades.length === 0 ? <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-10 text-center"><h3 className="font-semibold text-[#0F172A]">Aucun résultat publié</h3><p className="mt-1 text-sm text-[#64748B]">Les résultats apparaîtront ici après validation et publication par l’établissement.</p></div> :
        <div className="space-y-3">
          {grades.map(row => <article key={row.id} className="rounded-xl border border-[#E2E8F0] bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0"><p className="text-xs text-[#64748B]">{row.termName} · {row.assessmentDate}</p><h3 className="mt-1 font-bold text-[#0F172A]">{row.subjectName}</h3><p className="text-sm text-[#64748B]">{row.assessmentTitle}</p>{user?.role === 'PARENT' && <p className="mt-1 text-xs text-[#64748B]">{row.studentFirstName} {row.studentLastName} · {row.className}</p>}</div>
              <div className="shrink-0 text-right"><p className="text-xl font-bold tabular-nums text-[#047857]">{Number(row.score).toFixed(2)} <span className="text-xs font-medium text-[#64748B]">/ {Number(row.maxScore).toFixed(2)}</span></p><p className="text-xs text-[#64748B]">{((Number(row.score) / Number(row.maxScore)) * 100).toFixed(1)} %</p></div>
            </div>
            {row.comment && <p className="mt-3 border-t border-[#F1F5F9] pt-3 text-sm text-[#334155]">{row.comment}</p>}
          </article>)}
        </div>
      ) : attendance.length === 0 ? <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-10 text-center"><h3 className="font-semibold text-[#0F172A]">Aucun relevé de présence</h3><p className="mt-1 text-sm text-[#64748B]">Les appels enregistrés par l’établissement apparaîtront ici.</p></div> :
        <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
          <div className="divide-y divide-[#F1F5F9]">{attendance.map(row => <article key={row.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div><p className="font-semibold text-[#0F172A]">{row.date}</p><p className="text-xs text-[#64748B]">{row.className}{row.subjectName ? ` · ${row.subjectName}` : ''}</p>{user?.role === 'PARENT' && <p className="text-xs text-[#64748B]">{row.studentFirstName} {row.studentLastName}</p>}{row.note && <p className="mt-1 text-xs text-[#334155]">{row.note}</p>}</div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${row.status === 'PRESENT' ? 'bg-[#E7F3EA] text-[#065F46]' : row.status === 'ABSENT' ? 'bg-[#FBEDEC] text-[#A33E38]' : 'bg-[#EEF3FA] text-[#345A86]'}`}>{statusLabels[row.status] || row.status}</span>
          </article>)}</div>
        </div>
      }
      {user?.role === 'PARENT' && !selectedStudentId && children.length === 0 && <p className="text-sm text-[#64748B]">Aucun enfant n’est actuellement rattaché à ce compte parent.</p>}
      {selectedChild && <p className="text-xs text-[#64748B]">Dossier consulté : {selectedChild.firstName} {selectedChild.lastName}.</p>}
    </section>
  );
};

export default StudentAcademicRecords;
