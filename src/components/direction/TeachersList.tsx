import React, { useState, useEffect } from 'react';
import { Teacher } from '../../types/index.ts';
import { apiRequest } from '../../api/client.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { PlusCircle, CheckCircle } from 'lucide-react';

export const TeachersList: React.FC = () => {
  const { showToast } = useToast();
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<any | null>(null);

  const fetchTeachers = async () => {
    try {
      setLoading(true);
      const data = await apiRequest<Teacher[]>('/teachers');
      setTeachers(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTeachers();
  }, []);

  const handleCreateTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest('/teachers', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, phone }),
      });
      setResult(res);
      setFullName('');
      setEmail('');
      setPhone('');
      showToast('Enseignant créé avec succès. Code généré.', 'success');
      await fetchTeachers();
    } catch (err: any) {
      showToast(err.message || "Erreur de création de l'enseignant.", 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between border-b border-[#E8ECEA] pb-3">
        <h2 className="text-sm font-bold text-[#0A0A0A] uppercase tracking-wider">
          Corps Professoral ({teachers.length})
        </h2>
        <button
          onClick={() => {
            setResult(null);
            setShowModal(true);
          }}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-medium transition cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" /> Recruter un enseignant
        </button>
      </div>

      <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
        {loading ? (
          <div className="p-8 text-center text-xs text-[#69736D]">Chargement du corps enseignant...</div>
        ) : teachers.length === 0 ? (
          <div className="p-12 text-center text-xs text-[#69736D]">
            Aucun enseignant enregistré. Cliquez sur "Recruter un enseignant".
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8F7] text-[#69736D] border-b border-[#E8ECEA]">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Matricule</th>
                  <th className="py-2.5 px-4 font-semibold">Nom & Prénom</th>
                  <th className="py-2.5 px-4 font-semibold">Email</th>
                  <th className="py-2.5 px-4 font-semibold">Téléphone</th>
                  <th className="py-2.5 px-4 font-semibold">Code Activation</th>
                  <th className="py-2.5 px-4 font-semibold">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8ECEA]">
                {teachers.map((t) => (
                  <tr key={t.id} className="hover:bg-[#F7F8F7]/50">
                    <td className="py-3 px-4 font-mono font-bold text-[#0B3D2E]">{t.matricule}</td>
                    <td className="py-3 px-4 font-semibold text-[#0A0A0A]">{t.fullName}</td>
                    <td className="py-3 px-4 text-[#69736D]">{t.email}</td>
                    <td className="py-3 px-4 text-[#69736D]">{t.phone || '-'}</td>
                    <td className="py-3 px-4">
                      {t.activationCode ? (
                        <span className="font-mono text-[11px] bg-amber-50 text-amber-900 px-2 py-0.5 rounded border border-amber-200">
                          {t.activationCode}
                        </span>
                      ) : (
                        <span className="text-[#69736D] text-[11px]">Activé</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold text-[11px] ${
                          t.isActivated ? 'text-[#18A66A]' : 'text-amber-600'
                        }`}
                      >
                        {t.isActivated ? 'En service' : 'Non activé'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-md w-full p-5 shadow-xl">
            {result ? (
              <div className="space-y-4 text-center">
                <div className="w-12 h-12 bg-[#18A66A]/20 text-[#0B3D2E] rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle className="w-6 h-6 text-[#18A66A]" />
                </div>
                <h3 className="text-base font-bold text-[#0A0A0A]">Enseignant créé avec succès !</h3>
                <div className="bg-[#F7F8F7] p-4 rounded-lg border border-[#E8ECEA] text-xs text-left space-y-2">
                  <div>
                    <span className="text-[#69736D]">Matricule enseignant : </span>
                    <span className="font-mono font-bold text-[#0B3D2E]">{result.matricule}</span>
                  </div>
                  <div>
                    <span className="text-[#69736D]">Code d'activation : </span>
                    <span className="font-mono font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded">
                      {result.activationCode}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-[#69736D]">
                  Fournissez ce code à l'enseignant pour qu'il active son compte depuis le portail public "Professeur".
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
                <h3 className="text-sm font-bold text-[#0A0A0A] mb-3">Recruter un enseignant</h3>
                <form onSubmit={handleCreateTeacher} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Nom et prénom complet</label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Nom et Prénom de l’enseignant"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Email professionnel</label>
                    <input
                      type="email"
                      required
                      placeholder="enseignant@etablissement.edu.ht"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Téléphone</label>
                    <input
                      type="tel"
                      placeholder="+509 ..."
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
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
                      {submitting ? 'Création...' : 'Créer le compte enseignant'}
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
