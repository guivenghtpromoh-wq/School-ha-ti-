import React, { useState, useEffect } from 'react';
import { SchoolClass, Student, AttendanceRecord } from '../../types/index.ts';
import { apiRequest } from '../../api/client.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { Check, X, Clock, AlertCircle } from 'lucide-react';

export const AttendanceManager: React.FC = () => {
  const { showToast } = useToast();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [students, setStudents] = useState<Student[]>([]);
  const [attendanceMap, setAttendanceMap] = useState<Record<string, 'PRESENT' | 'ABSENT' | 'RETARD' | 'EXCUSE'>>({});
  const [history, setHistory] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const loadClasses = async () => {
      try {
        const cls = await apiRequest<SchoolClass[]>('/classes');
        setClasses(cls);
        if (cls.length > 0) {
          setSelectedClassId(cls[0].id);
        }
      } catch (err) {
        console.error(err);
      }
    };
    loadClasses();
  }, []);

  useEffect(() => {
    if (!selectedClassId) return;

    const loadStudents = async () => {
      try {
        setLoading(true);
        const stu = await apiRequest<Student[]>('/students');
        const classStudents = stu.filter((s) => s.classId === selectedClassId);
        setStudents(classStudents);

        // Default all to PRESENT
        const initialMap: Record<string, 'PRESENT' | 'ABSENT' | 'RETARD' | 'EXCUSE'> = {};
        classStudents.forEach((s) => {
          initialMap[s.id] = 'PRESENT';
        });
        setAttendanceMap(initialMap);

        // Load history
        const hist = await apiRequest<AttendanceRecord[]>(`/attendance?classId=${selectedClassId}`);
        setHistory(hist);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    loadStudents();
  }, [selectedClassId]);

  const handleSaveAttendance = async () => {
    if (!selectedClassId || students.length === 0) return;
    setSubmitting(true);
    try {
      const records = students.map((s) => ({
        studentId: s.id,
        status: attendanceMap[s.id] || 'PRESENT',
      }));

      await apiRequest('/attendance', {
        method: 'POST',
        body: JSON.stringify({
          classId: selectedClassId,
          date: selectedDate,
          records,
        }),
      });

      showToast('Appel de présence enregistré avec succès.', 'success');
      const hist = await apiRequest<AttendanceRecord[]>(`/attendance?classId=${selectedClassId}`);
      setHistory(hist);
    } catch (err: any) {
      showToast(err.message || "Erreur d'enregistrement.", 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Selector header */}
      <div className="bg-white rounded-xl border border-[#E8ECEA] p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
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
                  {c.name} ({c.level})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#69736D] mb-1">Date</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-3 py-1.5 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
            />
          </div>
        </div>

        <button
          onClick={handleSaveAttendance}
          disabled={submitting || students.length === 0}
          className="px-4 py-2 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-semibold rounded-lg transition disabled:opacity-50 cursor-pointer"
        >
          {submitting ? 'Enregistrement...' : 'Valider la présence'}
        </button>
      </div>

      {/* Attendance List */}
      <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
        <div className="p-4 border-b border-[#E8ECEA] flex items-center justify-between">
          <h3 className="text-xs font-bold text-[#0A0A0A] uppercase tracking-wider">
            Feuille de présence — {students.length} Élève(s)
          </h3>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-[#69736D]">Chargement de la classe...</div>
        ) : students.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#69736D]">
            Aucun élève inscrit dans cette classe.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8F7] text-[#69736D]">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Matricule</th>
                  <th className="py-2.5 px-4 font-semibold">Élève</th>
                  <th className="py-2.5 px-4 font-semibold text-center">Statut de présence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8ECEA]">
                {students.map((stu) => {
                  const status = attendanceMap[stu.id] || 'PRESENT';
                  return (
                    <tr key={stu.id} className="hover:bg-[#F7F8F7]/50 transition">
                      <td className="py-3 px-4 font-mono font-medium text-[#0B3D2E]">{stu.matricule}</td>
                      <td className="py-3 px-4 font-semibold text-[#0A0A0A]">
                        {stu.firstName} {stu.lastName}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => setAttendanceMap({ ...attendanceMap, [stu.id]: 'PRESENT' })}
                            className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 transition cursor-pointer ${
                              status === 'PRESENT'
                                ? 'bg-[#18A66A] text-white'
                                : 'bg-[#F7F8F7] text-[#69736D] hover:bg-gray-200'
                            }`}
                          >
                            <Check className="w-3 h-3" /> Présent
                          </button>
                          <button
                            type="button"
                            onClick={() => setAttendanceMap({ ...attendanceMap, [stu.id]: 'ABSENT' })}
                            className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 transition cursor-pointer ${
                              status === 'ABSENT'
                                ? 'bg-red-600 text-white'
                                : 'bg-[#F7F8F7] text-[#69736D] hover:bg-gray-200'
                            }`}
                          >
                            <X className="w-3 h-3" /> Absent
                          </button>
                          <button
                            type="button"
                            onClick={() => setAttendanceMap({ ...attendanceMap, [stu.id]: 'RETARD' })}
                            className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 transition cursor-pointer ${
                              status === 'RETARD'
                                ? 'bg-amber-600 text-white'
                                : 'bg-[#F7F8F7] text-[#69736D] hover:bg-gray-200'
                            }`}
                          >
                            <Clock className="w-3 h-3" /> Retard
                          </button>
                          <button
                            type="button"
                            onClick={() => setAttendanceMap({ ...attendanceMap, [stu.id]: 'EXCUSE' })}
                            className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 transition cursor-pointer ${
                              status === 'EXCUSE'
                                ? 'bg-blue-600 text-white'
                                : 'bg-[#F7F8F7] text-[#69736D] hover:bg-gray-200'
                            }`}
                          >
                            <AlertCircle className="w-3 h-3" /> Excusé
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
