import React, { useState, useEffect } from 'react';
import { TimetableSlot, SchoolClass, Subject, Teacher } from '../../types/index.ts';
import { apiRequest } from '../../api/client.ts';
import { PlusCircle, Clock, MapPin } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';

const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi'];

export const TimetableManager: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isDirection = user?.role === 'DIRECTION';

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [loading, setLoading] = useState(true);

  // New slot modal
  const [showModal, setShowModal] = useState(false);
  const [day, setDay] = useState('Lundi');
  const [subjectId, setSubjectId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('09:30');
  const [room, setRoom] = useState('');

  const fetchMeta = async () => {
    try {
      setLoading(true);
      const [clsList, subList, tchList] = await Promise.all([
        apiRequest<SchoolClass[]>('/classes'),
        apiRequest<Subject[]>('/subjects'),
        apiRequest<Teacher[]>('/teachers'),
      ]);
      setClasses(clsList);
      setSubjects(subList);
      setTeachers(tchList);
      if (clsList.length > 0) setSelectedClassId(clsList[0].id);
      if (subList.length > 0) setSubjectId(subList[0].id);
      if (tchList.length > 0) setTeacherId(tchList[0].id);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMeta();
  }, []);

  const fetchSlots = async () => {
    if (!selectedClassId) return;
    try {
      const data = await apiRequest<TimetableSlot[]>(`/timetable?classId=${selectedClassId}`);
      setSlots(data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchSlots();
  }, [selectedClassId]);

  const handleAddSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/timetable', {
        method: 'POST',
        body: JSON.stringify({
          classId: selectedClassId,
          subjectId,
          teacherId: teacherId || undefined,
          dayOfWeek: day,
          startTime,
          endTime,
          room: room || undefined,
        }),
      });
      setShowModal(false);
      setRoom('');
      showToast('Créneau ajouté avec succès.', 'success');
      await fetchSlots();
    } catch (err: any) {
      showToast(err.message || "Erreur d'ajout de créneau.", 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8ECEA] pb-3">
        <div className="flex items-center gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#69736D] mb-1">Classe</label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="px-3 py-1.5 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {isDirection && (
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-medium transition cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" /> Ajouter un créneau
          </button>
        )}
      </div>

      {/* Week Grid */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        {DAYS.map((dayName) => {
          const daySlots = slots.filter((s) => s.dayOfWeek === dayName);
          return (
            <div key={dayName} className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm flex flex-col">
              <div className="p-3 bg-[#F7F8F7] border-b border-[#E8ECEA] text-center">
                <span className="font-bold text-xs text-[#0A0A0A] uppercase tracking-wider">{dayName}</span>
              </div>

              <div className="p-3 space-y-2 flex-1">
                {daySlots.length === 0 ? (
                  <div className="text-center py-6 text-[11px] text-[#69736D]">Aucun cours</div>
                ) : (
                  daySlots.map((slot) => (
                    <div
                      key={slot.id}
                      className="p-2.5 rounded-lg border border-[#E8ECEA] bg-[#F7F8F7]/60 space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs text-[#0B3D2E]">{slot.subjectName}</span>
                      </div>
                      <div className="flex items-center gap-1 text-[10px] text-[#69736D]">
                        <Clock className="w-3 h-3" />
                        <span>
                          {slot.startTime} - {slot.endTime}
                        </span>
                      </div>
                      {slot.teacherName && (
                        <div className="text-[10px] text-[#0A0A0A] font-medium">Prof: {slot.teacherName}</div>
                      )}
                      {slot.room && (
                        <div className="flex items-center gap-1 text-[10px] text-[#69736D]">
                          <MapPin className="w-3 h-3" />
                          <span>Salle : {slot.room}</span>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Slot Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-md w-full p-5 shadow-xl">
            <h3 className="text-sm font-bold text-[#0A0A0A] mb-3">Ajouter un créneau d'emploi du temps</h3>
            <form onSubmit={handleAddSlot} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Jour</label>
                  <select
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  >
                    {DAYS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Salle</label>
                  <input
                    type="text"
                    placeholder="Ex: Salle 102"
                    value={room}
                    onChange={(e) => setRoom(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Matière</label>
                <select
                  required
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Enseignant</label>
                <select
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                >
                  <option value="">-- Aucun enseignant assigné --</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>{t.fullName}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Heure début</label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Heure fin</label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3 py-1.5 text-xs text-[#69736D] hover:text-[#0A0A0A] cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-medium rounded-lg transition cursor-pointer"
                >
                  Enregistrer le cours
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
