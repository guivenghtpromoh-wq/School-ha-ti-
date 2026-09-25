import React, { useState, useEffect } from 'react';
import { SchoolClass, Subject } from '../../types/index.ts';
import { apiRequest } from '../../api/client.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { PlusCircle, Layers, BookOpen } from 'lucide-react';

export const ClassesAndSubjects: React.FC = () => {
  const { showToast } = useToast();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);

  // New Class modal
  const [showClassModal, setShowClassModal] = useState(false);
  const [className, setClassName] = useState('');
  const [level, setLevel] = useState('Secondaire 1');
  const [cycle, setCycle] = useState('Secondaire');
  const [capacity, setCapacity] = useState('35');

  // New Subject modal
  const [showSubjectModal, setShowSubjectModal] = useState(false);
  const [subjectName, setSubjectName] = useState('');
  const [subjectCode, setSubjectCode] = useState('');
  const [coefficient, setCoefficient] = useState('2');

  const fetchData = async () => {
    try {
      setLoading(true);
      const [cls, subs] = await Promise.all([
        apiRequest<SchoolClass[]>('/classes'),
        apiRequest<Subject[]>('/subjects'),
      ]);
      setClasses(cls);
      setSubjects(subs);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/classes', {
        method: 'POST',
        body: JSON.stringify({
          name: className,
          level,
          cycle,
          capacity: parseInt(capacity),
        }),
      });
      setShowClassModal(false);
      setClassName('');
      showToast('Classe créée avec succès.', 'success');
      await fetchData();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la création de la classe.', 'error');
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/subjects', {
        method: 'POST',
        body: JSON.stringify({
          name: subjectName,
          code: subjectCode.toUpperCase(),
          coefficient: parseFloat(coefficient),
        }),
      });
      setShowSubjectModal(false);
      setSubjectName('');
      setSubjectCode('');
      showToast('Matière créée avec succès.', 'success');
      await fetchData();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la création de la matière.', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      {/* Classes Column */}
      <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
        <div className="p-4 border-b border-[#E8ECEA] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#0B3D2E]" />
            <h3 className="text-xs font-bold text-[#0A0A0A] uppercase tracking-wider">
              Classes & Niveaux ({classes.length})
            </h3>
          </div>
          <button
            onClick={() => setShowClassModal(true)}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-[11px] font-medium transition cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" /> Nouvelle classe
          </button>
        </div>

        <div className="divide-y divide-[#E8ECEA]">
          {loading ? (
            <div className="p-6 text-center text-xs text-[#69736D]">Chargement...</div>
          ) : classes.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#69736D]">Aucune classe configurée.</div>
          ) : (
            classes.map((c) => (
              <div key={c.id} className="p-3.5 hover:bg-[#F7F8F7]/50 transition flex items-center justify-between">
                <div>
                  <span className="font-bold text-xs text-[#0A0A0A] block">{c.name}</span>
                  <span className="text-[11px] text-[#69736D]">
                    {c.level} · {c.cycle} · Capacité : {c.capacity || 30} élèves
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Subjects Column */}
      <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
        <div className="p-4 border-b border-[#E8ECEA] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#0B3D2E]" />
            <h3 className="text-xs font-bold text-[#0A0A0A] uppercase tracking-wider">
              Matières & Coefficients ({subjects.length})
            </h3>
          </div>
          <button
            onClick={() => setShowSubjectModal(true)}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-[11px] font-medium transition cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" /> Nouvelle matière
          </button>
        </div>

        <div className="divide-y divide-[#E8ECEA]">
          {loading ? (
            <div className="p-6 text-center text-xs text-[#69736D]">Chargement...</div>
          ) : subjects.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#69736D]">Aucune matière enregistrée.</div>
          ) : (
            subjects.map((s) => (
              <div key={s.id} className="p-3.5 hover:bg-[#F7F8F7]/50 transition flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F7F8F7] border border-[#E8ECEA] text-[#0B3D2E]">
                      {s.code}
                    </span>
                    <span className="font-bold text-xs text-[#0A0A0A]">{s.name}</span>
                  </div>
                </div>
                <span className="text-xs font-semibold text-[#18A66A]">Coeff: {s.coefficient}</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Class Modal */}
      {showClassModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-sm w-full p-5 shadow-xl">
            <h3 className="text-sm font-bold text-[#0A0A0A] mb-3">Ajouter une classe</h3>
            <form onSubmit={handleCreateClass} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Nom de la classe</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: NSIV A, 9ème AF, Terminale S"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Cycle d'enseignement</label>
                <select
                  value={cycle}
                  onChange={(e) => setCycle(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                >
                  <option value="Fondamental 1 & 2">Fondamental 1er & 2ème cycle</option>
                  <option value="Fondamental 3">Fondamental 3ème cycle (7e, 8e, 9e AF)</option>
                  <option value="Secondaire">Secondaire (Nouveau Secondaire 1 à 4)</option>
                  <option value="Technique">Technique & Professionnel</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Niveau scolaire</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Secondaire 4 (Philo)"
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Capacité maximale</label>
                <input
                  type="number"
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setShowClassModal(false)}
                  className="px-3 py-1.5 text-xs text-[#69736D] hover:text-[#0A0A0A] cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-medium rounded-lg transition cursor-pointer"
                >
                  Créer la classe
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Subject Modal */}
      {showSubjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-sm w-full p-5 shadow-xl">
            <h3 className="text-sm font-bold text-[#0A0A0A] mb-3">Ajouter une matière</h3>
            <form onSubmit={handleCreateSubject} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Nom de la matière</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Mathématiques, Créole, Physique"
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Code abrégé</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: MATH"
                    value={subjectCode}
                    onChange={(e) => setSubjectCode(e.target.value)}
                    className="w-full px-3 py-2 text-xs uppercase border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Coefficient</label>
                  <input
                    type="number"
                    step="0.5"
                    required
                    value={coefficient}
                    onChange={(e) => setCoefficient(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setShowSubjectModal(false)}
                  className="px-3 py-1.5 text-xs text-[#69736D] hover:text-[#0A0A0A] cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-medium rounded-lg transition cursor-pointer"
                >
                  Créer la matière
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
