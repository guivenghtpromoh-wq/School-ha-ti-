import React, { useState, useEffect } from 'react';
import { Student, SchoolClass } from '../../types/index.ts';
import { apiRequest } from '../../api/client.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { PlusCircle, KeyRound, Search, CheckCircle } from 'lucide-react';

export const StudentsList: React.FC = () => {
  const { showToast } = useToast();
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // New Student modal
  const [showModal, setShowModal] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [classId, setClassId] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<'M' | 'F'>('M');
  const [parentEmail, setParentEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdStudentResult, setCreatedStudentResult] = useState<any | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [stus, cls] = await Promise.all([
        apiRequest<Student[]>('/students'),
        apiRequest<SchoolClass[]>('/classes'),
      ]);
      setStudents(stus);
      setClasses(cls);
      if (cls.length > 0) setClassId(cls[0].id);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest('/students', {
        method: 'POST',
        body: JSON.stringify({
          firstName,
          lastName,
          classId,
          dateOfBirth,
          gender,
          parentEmail: parentEmail || undefined,
        }),
      });
      setCreatedStudentResult(res);
      setFirstName('');
      setLastName('');
      showToast('Élève créé avec succès. Code d’activation généré.', 'success');
      await fetchData();
    } catch (err: any) {
      showToast(err.message || 'Erreur de création élève.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = students.filter(
    (s) =>
      s.firstName.toLowerCase().includes(search.toLowerCase()) ||
      s.lastName.toLowerCase().includes(search.toLowerCase()) ||
      s.matricule.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8ECEA] pb-3">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-bold text-[#0A0A0A] uppercase tracking-wider">
            Effectif des Élèves ({students.length})
          </h2>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-[#69736D]" />
            <input
              type="text"
              placeholder="Rechercher élève ou matricule..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
            />
          </div>
        </div>

        <button
          onClick={() => {
            setCreatedStudentResult(null);
            setShowModal(true);
          }}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-medium transition cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" /> Inscrire un élève
        </button>
      </div>

      <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
        {loading ? (
          <div className="p-8 text-center text-xs text-[#69736D]">Chargement des élèves...</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-xs text-[#69736D]">
            Aucun élève trouvé. Cliquez sur "Inscrire un élève".
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8F7] text-[#69736D] border-b border-[#E8ECEA]">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Matricule</th>
                  <th className="py-2.5 px-4 font-semibold">Nom & Prénom</th>
                  <th className="py-2.5 px-4 font-semibold">Classe</th>
                  <th className="py-2.5 px-4 font-semibold">Sexe</th>
                  <th className="py-2.5 px-4 font-semibold">Code Activation</th>
                  <th className="py-2.5 px-4 font-semibold">Compte activé</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8ECEA]">
                {filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F7F8F7]/50">
                    <td className="py-3 px-4 font-mono font-bold text-[#0B3D2E]">{s.matricule}</td>
                    <td className="py-3 px-4 font-semibold text-[#0A0A0A]">
                      {s.firstName} {s.lastName}
                    </td>
                    <td className="py-3 px-4 text-[#69736D]">{s.className || 'Non assigné'}</td>
                    <td className="py-3 px-4 text-[#69736D]">{s.gender === 'M' ? 'Masculin' : 'Féminin'}</td>
                    <td className="py-3 px-4">
                      {s.activationCode ? (
                        <span className="font-mono text-[11px] bg-amber-50 text-amber-900 px-2 py-0.5 rounded border border-amber-200">
                          {s.activationCode}
                        </span>
                      ) : (
                        <span className="text-[#69736D] text-[11px]">Déjà activé</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold text-[11px] ${
                          s.isActivated ? 'text-[#18A66A]' : 'text-amber-600'
                        }`}
                      >
                        {s.isActivated ? 'Actif' : 'En attente'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* New Student Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-md w-full p-5 shadow-xl">
            {createdStudentResult ? (
              <div className="space-y-4 text-center">
                <div className="w-12 h-12 bg-[#18A66A]/20 text-[#0B3D2E] rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle className="w-6 h-6 text-[#18A66A]" />
                </div>
                <h3 className="text-base font-bold text-[#0A0A0A]">Élève inscrit avec succès !</h3>
                <div className="bg-[#F7F8F7] p-4 rounded-lg border border-[#E8ECEA] text-xs text-left space-y-2">
                  <div>
                    <span className="text-[#69736D]">Matricule officiel : </span>
                    <span className="font-mono font-bold text-[#0B3D2E]">{createdStudentResult.matricule}</span>
                  </div>
                  <div>
                    <span className="text-[#69736D]">Code d'activation unique : </span>
                    <span className="font-mono font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded">
                      {createdStudentResult.activationCode}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-[#69736D]">
                  Remettez ce code à l'élève ou au parent pour leur première connexion sécurisée.
                </p>
                <button
                  onClick={() => setShowModal(false)}
                  className="w-full py-2 bg-[#0B3D2E] text-white text-xs font-semibold rounded-lg hover:bg-[#18A66A] cursor-pointer"
                >
                  Fermer
                </button>
              </div>
            ) : (
              <>
                <h3 className="text-sm font-bold text-[#0A0A0A] mb-3">Inscrire un nouvel élève</h3>
                <form onSubmit={handleCreateStudent} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Prénom</label>
                      <input
                        type="text"
                        required
                        placeholder="Ex: Jean"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Nom</label>
                      <input
                        type="text"
                        required
                        placeholder="Ex: Baptiste"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Classe</label>
                      <select
                        required
                        value={classId}
                        onChange={(e) => setClassId(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                      >
                        {classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Sexe</label>
                      <select
                        value={gender}
                        onChange={(e) => setGender(e.target.value as any)}
                        className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                      >
                        <option value="M">Masculin</option>
                        <option value="F">Féminin</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Date de naissance</label>
                    <input
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Email du parent responsable (optionnel)</label>
                    <input
                      type="email"
                      placeholder="parent@example.com"
                      value={parentEmail}
                      onChange={(e) => setParentEmail(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                    />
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
                      disabled={submitting}
                      className="px-4 py-1.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-medium rounded-lg transition cursor-pointer"
                    >
                      {submitting ? 'Inscription...' : 'Valider l’inscription'}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
