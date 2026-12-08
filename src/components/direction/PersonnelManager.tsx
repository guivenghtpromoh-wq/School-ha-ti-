import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Users, Plus, Mail, Shield, KeyRound, CheckCircle2, UserX } from 'lucide-react';

export const PersonnelManager: React.FC = () => {
  const { showToast } = useToast();
  const [personnel, setPersonnel] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    role: 'PROFESSEUR',
    telephone: '',
    poste: 'Enseignant',
  });

  const [createdInvite, setCreatedInvite] = useState<{ code: string; email: string } | null>(null);

  const loadPersonnel = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<any[]>('/personnel');
      setPersonnel(data || []);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du chargement du personnel.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPersonnel();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<any>('/personnel', {
        method: 'POST',
        body: JSON.stringify(formData),
      });
      showToast('Membre du personnel invité avec succès !', 'success');
      if (res.activationCode) {
        setCreatedInvite({ code: res.activationCode, email: formData.email });
      }
      setModalOpen(false);
      setFormData({
        name: '',
        email: '',
        role: 'PROFESSEUR',
        telephone: '',
        poste: 'Enseignant',
      });
      loadPersonnel();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de l’invitation.', 'error');
    }
  };

  const handleDeactivate = async (id: string) => {
    if (!confirm('Désactiver ce compte ?')) return;
    try {
      await apiFetch(`/personnel/${id}/deactivate`, { method: 'POST' });
      showToast('Compte désactivé.', 'info');
      loadPersonnel();
    } catch (err: any) {
      showToast(err.message || 'Erreur.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0A0A0A]">Gestion du Personnel & Enseignants</h2>
          <p className="text-xs text-[#69736D]">Membres de l'administration et corps professoral</p>
        </div>
        <button
          onClick={() => {
            setCreatedInvite(null);
            setModalOpen(true);
          }}
          className="px-4 py-2.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold rounded-xl flex items-center gap-2 transition cursor-pointer shadow-xs self-start"
        >
          <Plus className="w-4 h-4" />
          <span>Inviter un collaborateur</span>
        </button>
      </div>

      {createdInvite && (
        <div className="p-4 rounded-2xl bg-[#18A66A]/10 border border-[#18A66A]/30 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <KeyRound className="w-5 h-5 text-[#0B3D2E]" />
            <div>
              <div className="text-xs font-bold text-[#0B3D2E]">Code d'activation généré pour {createdInvite.email}</div>
              <div className="text-sm font-mono font-black text-[#0A0A0A] tracking-wider">{createdInvite.code}</div>
            </div>
          </div>
          <button
            onClick={() => {
              navigator.clipboard.writeText(createdInvite.code);
              showToast('Code d’activation copié !', 'info');
            }}
            className="px-3 py-1.5 rounded-lg bg-white border border-[#E8ECEA] text-xs font-semibold text-[#0B3D2E] cursor-pointer"
          >
            Copier le code
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E8ECEA] overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] uppercase text-[10px] tracking-wider font-semibold">
              <tr>
                <th className="p-3.5">Collaborateur</th>
                <th className="p-3.5">Rôle</th>
                <th className="p-3.5">Poste</th>
                <th className="p-3.5">Téléphone</th>
                <th className="p-3.5">Statut</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECEA]">
              {personnel.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[#69736D]">
                    {loading ? 'Chargement...' : 'Aucun personnel enregistré.'}
                  </td>
                </tr>
              ) : (
                personnel.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F7F8F7]/50">
                    <td className="p-3.5">
                      <div className="font-bold text-[#0A0A0A]">{p.name}</div>
                      <div className="text-[11px] text-[#69736D]">{p.email}</div>
                    </td>
                    <td className="p-3.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#0B3D2E]/10 text-[#0B3D2E]">
                        {p.role}
                      </span>
                    </td>
                    <td className="p-3.5 text-[#69736D]">{p.poste || '—'}</td>
                    <td className="p-3.5 font-mono text-[#69736D]">{p.telephone || '—'}</td>
                    <td className="p-3.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        p.status === 'ACTIVE'
                          ? 'bg-[#18A66A]/15 text-[#0B3D2E]'
                          : 'bg-amber-100 text-amber-800'
                      }`}>
                        {p.status || 'INVITÉ'}
                      </span>
                    </td>
                    <td className="p-3.5 text-right">
                      {p.status === 'ACTIVE' && (
                        <button
                          onClick={() => handleDeactivate(p.id)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                          title="Désactiver"
                        >
                          <UserX className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E8ECEA] max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-[#0A0A0A]">Inviter un collaborateur</h3>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom complet *</label>
                <input
                  type="text"
                  required
                  placeholder="ex: Marie Manigat"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Email professionnel *</label>
                <input
                  type="email"
                  required
                  placeholder="m.manigat@ecole.ht"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Rôle *</label>
                  <select
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs"
                  >
                    <option value="PROFESSEUR">Professeur</option>
                    <option value="DIRECTION">Direction</option>
                    <option value="PERSONNEL">Personnel Administratif</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Poste / Titre</label>
                  <input
                    type="text"
                    placeholder="Prof. Mathématiques"
                    value={formData.poste}
                    onChange={(e) => setFormData({ ...formData, poste: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Téléphone</label>
                <input
                  type="text"
                  placeholder="+509 ..."
                  value={formData.telephone}
                  onChange={(e) => setFormData({ ...formData, telephone: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 border border-[#E8ECEA] rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  Générer l'invitation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PersonnelManager;
