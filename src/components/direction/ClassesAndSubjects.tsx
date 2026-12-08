import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { BookOpen, Plus, Layers, Award } from 'lucide-react';

export const ClassesAndSubjects: React.FC = () => {
  const { showToast } = useToast();
  const [classes, setClasses] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<'CLASSES' | 'SUBJECTS'>('CLASSES');
  const [newClassModal, setNewClassModal] = useState(false);
  const [className, setClassName] = useState('');
  const [classLevel, setClassLevel] = useState('Secondaire');

  const [newSubjectModal, setNewSubjectModal] = useState(false);
  const [subjectName, setSubjectName] = useState('');
  const [subjectCode, setSubjectCode] = useState('');
  const [coefficient, setCoefficient] = useState(2);

  const loadData = async () => {
    setLoading(true);
    try {
      const [cRes, sRes] = await Promise.all([
        apiFetch<any[]>('/classes').catch(() => []),
        apiFetch<any[]>('/subjects').catch(() => []),
      ]);
      setClasses(cRes || []);
      setSubjects(sRes || []);
    } catch (err: any) {
      showToast(err.message || 'Erreur de chargement.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/classes', {
        method: 'POST',
        body: JSON.stringify({ name: className, level: classLevel }),
      });
      showToast('Classe ajoutée !', 'success');
      setNewClassModal(false);
      setClassName('');
      loadData();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la création.', 'error');
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/subjects', {
        method: 'POST',
        body: JSON.stringify({ name: subjectName, code: subjectCode.toUpperCase(), coefficient }),
      });
      showToast('Matière ajoutée !', 'success');
      setNewSubjectModal(false);
      setSubjectName('');
      setSubjectCode('');
      loadData();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la création.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0A0A0A]">Structure Pédagogique</h2>
          <p className="text-xs text-[#69736D]">Classes, filières et coefficients des matières</p>
        </div>
        <div className="flex gap-2">
          {activeTab === 'CLASSES' ? (
            <button
              onClick={() => setNewClassModal(true)}
              className="px-4 py-2.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4" /> Nouvelle classe
            </button>
          ) : (
            <button
              onClick={() => setNewSubjectModal(true)}
              className="px-4 py-2.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4" /> Nouvelle matière
            </button>
          )}
        </div>
      </div>

      <div className="flex gap-2 border-b border-[#E8ECEA] pb-2 text-xs font-semibold">
        <button
          onClick={() => setActiveTab('CLASSES')}
          className={`px-4 py-2 rounded-xl transition cursor-pointer ${
            activeTab === 'CLASSES' ? 'bg-[#0B3D2E] text-white' : 'text-[#69736D] hover:bg-[#F7F8F7]'
          }`}
        >
          Classes ({classes.length})
        </button>
        <button
          onClick={() => setActiveTab('SUBJECTS')}
          className={`px-4 py-2 rounded-xl transition cursor-pointer ${
            activeTab === 'SUBJECTS' ? 'bg-[#0B3D2E] text-white' : 'text-[#69736D] hover:bg-[#F7F8F7]'
          }`}
        >
          Matières ({subjects.length})
        </button>
      </div>

      {activeTab === 'CLASSES' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {classes.length === 0 ? (
            <div className="col-span-full bg-white p-8 rounded-2xl border border-[#E8ECEA] text-center text-xs text-[#69736D]">
              Aucune classe enregistrée.
            </div>
          ) : (
            classes.map((c) => (
              <div key={c.id} className="bg-white p-5 rounded-2xl border border-[#E8ECEA] shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#18A66A] bg-[#18A66A]/10 px-2 py-0.5 rounded-full">
                    {c.level || 'Général'}
                  </span>
                  <Layers className="w-4 h-4 text-[#69736D]" />
                </div>
                <h3 className="text-base font-bold text-[#0A0A0A]">{c.name}</h3>
                <p className="text-xs text-[#69736D]">Année académique en cours</p>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E8ECEA] overflow-hidden shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] uppercase text-[10px] tracking-wider font-semibold">
              <tr>
                <th className="p-3.5">Matière</th>
                <th className="p-3.5">Code</th>
                <th className="p-3.5">Coefficient</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECEA]">
              {subjects.length === 0 ? (
                <tr>
                  <td colSpan={3} className="p-8 text-center text-[#69736D]">
                    Aucune matière enregistrée.
                  </td>
                </tr>
              ) : (
                subjects.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F7F8F7]/50">
                    <td className="p-3.5 font-bold text-[#0A0A0A]">{s.name}</td>
                    <td className="p-3.5 font-mono text-[#0B3D2E] font-semibold">{s.code}</td>
                    <td className="p-3.5 font-mono font-bold text-[#18A66A]">{s.coefficient || 1}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {newClassModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8ECEA] max-w-sm w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-[#0A0A0A]">Créer une classe</h3>
            <form onSubmit={handleCreateClass} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom de la classe *</label>
                <input
                  type="text"
                  required
                  placeholder="ex: NS4 (Terminale)"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Niveau *</label>
                <select
                  value={classLevel}
                  onChange={(e) => setClassLevel(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs"
                >
                  <option value="Fondamentale">Fondamentale</option>
                  <option value="Secondaire">Secondaire</option>
                  <option value="Professionnel">Professionnel</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setNewClassModal(false)}
                  className="px-3.5 py-1.5 border border-[#E8ECEA] rounded-xl text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold rounded-xl"
                >
                  Créer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {newSubjectModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8ECEA] max-w-sm w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-[#0A0A0A]">Créer une matière</h3>
            <form onSubmit={handleCreateSubject} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom de la matière *</label>
                <input
                  type="text"
                  required
                  placeholder="ex: Mathématiques"
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Code / Sigle *</label>
                <input
                  type="text"
                  required
                  placeholder="ex: MATH"
                  value={subjectCode}
                  onChange={(e) => setSubjectCode(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Coefficient *</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  required
                  value={coefficient}
                  onChange={(e) => setCoefficient(parseInt(e.target.value) || 1)}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setNewSubjectModal(false)}
                  className="px-3.5 py-1.5 border border-[#E8ECEA] rounded-xl text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold rounded-xl"
                >
                  Créer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ClassesAndSubjects;
