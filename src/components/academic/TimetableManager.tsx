import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Calendar, Clock, Plus, BookOpen } from 'lucide-react';

const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi'];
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
  const [classes, setClasses] = useState<any[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [schedule, setSchedule] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    async function loadClasses() {
      try {
        const data = await apiFetch<any[]>('/classes');
        setClasses(data || []);
        if (data && data.length > 0) setSelectedClassId(data[0].id);
      } catch (err: any) {
        showToast(err.message || 'Erreur lors du chargement des classes.', 'error');
      }
    }
    loadClasses();
  }, []);

  useEffect(() => {
    if (!selectedClassId) return;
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
  }, [selectedClassId]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0A0A0A]">Emploi du Temps Hebdomadaire</h2>
          <p className="text-xs text-[#69736D]">Planning officiel des cours par classe</p>
        </div>
        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-[#0A0A0A]">Classe :</label>
          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="px-3 py-2 border border-[#E8ECEA] bg-white rounded-xl text-xs font-semibold focus:border-[#18A66A] focus:outline-none"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E8ECEA] p-4 overflow-x-auto shadow-xs">
        <div className="min-w-[700px]">
          <div className="grid grid-cols-6 gap-2 text-center text-xs font-bold pb-3 border-b border-[#E8ECEA] text-[#69736D]">
            <div>Horaire</div>
            {DAYS.map((d) => (
              <div key={d} className="text-[#0B3D2E] font-bold">
                {d}
              </div>
            ))}
          </div>

          <div className="divide-y divide-[#E8ECEA]">
            {PERIODS.map((periodStr) => (
              <div key={periodStr} className="grid grid-cols-6 gap-2 py-3 items-center text-xs">
                <div className="font-mono text-[11px] text-[#69736D] text-center font-semibold">
                  {periodStr}
                </div>
                {DAYS.map((day) => {
                  const entry = schedule.find((s) => s.day === day && s.timeSlot === periodStr);
                  return (
                    <div
                      key={day}
                      className="p-2.5 rounded-xl border border-dashed border-[#E8ECEA] min-h-[56px] flex flex-col justify-center items-center text-center hover:border-[#18A66A] transition bg-[#F7F8F7]/40"
                    >
                      {entry ? (
                        <div className="space-y-0.5">
                          <div className="font-bold text-[#0B3D2E]">{entry.subjectName}</div>
                          <div className="text-[10px] text-[#69736D]">{entry.teacherName}</div>
                        </div>
                      ) : (
                        <span className="text-[10px] text-[#69736D]/60">—</span>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TimetableManager;
