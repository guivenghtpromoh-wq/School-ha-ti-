import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Plus, KeyRound, UserX, UserCheck } from 'lucide-react';

type PersonnelRecord = {
  id: string;
  matricule: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  functionTitle: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
  userId?: string | null;
};

type PersonnelForm = {
  matricule: string;
  firstName: string;
  lastName: string;
  gender: 'M' | 'F';
  email: string;
  phone: string;
  functionTitle: string;
  departmentName: string;
  contractType: 'CDI' | 'CDD' | 'TEMPORAIRE' | 'VACATAIRE' | 'STAGIAIRE';
};

const EMPTY_FORM: PersonnelForm = {
  matricule: '',
  firstName: '',
  lastName: '',
  gender: 'F',
  email: '',
  phone: '',
  functionTitle: '',
  departmentName: '',
  contractType: 'CDI',
};

export const PersonnelManager: React.FC = () => {
  const { showToast } = useToast();
  const [personnel, setPersonnel] = useState<PersonnelRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState<PersonnelForm>(EMPTY_FORM);
  const [createdInvite, setCreatedInvite] = useState<{ code: string; recipient: string; role: string } | null>(null);

  const loadPersonnel = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<PersonnelRecord[]>('/personnel');
      setPersonnel(Array.isArray(data) ? data : []);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du chargement du personnel.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPersonnel();
  }, []);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setCreatedInvite(null);
    try {
      const created = await apiFetch<{ personnelId: string }>('/personnel', {
        method: 'POST',
        body: JSON.stringify({
          ...formData,
          email: formData.email.trim(),
          phone: formData.phone.trim(),
          departmentName: formData.departmentName.trim(),
        }),
      });
      setModalOpen(false);
      setFormData(EMPTY_FORM);
      await loadPersonnel();

      // The API creates a teacher profile only when the configured personnel
      // function is marked as teaching. Non-teaching staff never receive a
      // Direction account as a fallback.
      try {
        const result = await apiFetch<any>('/direction/personnel/' + created.personnelId + '/invitation', {
          method: 'POST',
        });
        if (result?.invitation?.rawCode) {
          setCreatedInvite({
            code: result.invitation.rawCode,
            recipient: result.invitation.recipient || formData.firstName + ' ' + formData.lastName,
            role: result.invitation.role || 'PROFESSEUR',
          });
          showToast('Fiche créée et invitation enseignant générée.', 'success');
        } else {
          showToast('Fiche créée. Aucun code d’activation n’a été retourné.', 'info');
        }
      } catch (inviteError: any) {
        showToast(
          'Fiche créée. Aucun compte n’a été créé pour cette fonction : ' +
            (inviteError.message || 'profil enseignant non disponible.'),
          'info',
        );
      }
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la création de la fiche.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSuspend = async (id: string) => {
    if (!window.confirm('Suspendre cette fiche de personnel ?')) return;
    const reason = window.prompt('Motif de suspension :');
    if (reason === null) return;
    if (!reason.trim()) {
      showToast('Le motif de suspension est requis.', 'error');
      return;
    }
    try {
      await apiFetch('/direction/personnel/' + id + '/suspend', {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      showToast('Membre du personnel suspendu.', 'info');
      await loadPersonnel();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la suspension.', 'error');
    }
  };

  const handleReactivate = async (id: string) => {
    if (!window.confirm('Réactiver cette fiche de personnel ?')) return;
    try {
      await apiFetch('/direction/personnel/' + id + '/reactivate', { method: 'POST' });
      showToast('Membre du personnel réactivé.', 'success');
      await loadPersonnel();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la réactivation.', 'error');
    }
  };

  const handleCopyCode = async () => {
    if (!createdInvite) return;
    try {
      await navigator.clipboard.writeText(createdInvite.code);
      showToast('Code d’activation copié.', 'info');
    } catch {
      showToast('Impossible de copier le code sur cet appareil.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0A0A0A]">Gestion du personnel</h2>
          <p className="text-xs text-[#69736D]">Fiches administratives et profils enseignants de votre établissement.</p>
        </div>
        <button
          onClick={() => {
            setCreatedInvite(null);
            setFormData(EMPTY_FORM);
            setModalOpen(true);
          }}
          className="px-4 py-2.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-bold rounded-xl flex items-center gap-2 transition cursor-pointer shadow-xs self-start"
        >
          <Plus className="w-4 h-4" />
          <span>Ajouter un membre</span>
        </button>
      </div>

      {createdInvite && (
        <div className="p-4 rounded-2xl bg-[#18A66A]/10 border border-[#18A66A]/30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <KeyRound className="w-5 h-5 text-[#0B3D2E] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#0B3D2E]">Code d’activation enseignant — {createdInvite.recipient}</div>
              <div className="text-[10px] text-[#69736D]">Rôle attribué : {createdInvite.role}</div>
              <div className="text-sm font-mono font-black text-[#0A0A0A] tracking-wider break-all">{createdInvite.code}</div>
            </div>
          </div>
          <button onClick={handleCopyCode} className="px-3 py-1.5 rounded-lg bg-white border border-[#E8ECEA] text-xs font-semibold text-[#0B3D2E] cursor-pointer shrink-0">
            Copier
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E8ECEA] overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] uppercase text-[10px] tracking-wider font-semibold">
              <tr>
                <th className="p-3.5">Collaborateur</th>
                <th className="p-3.5">Matricule</th>
                <th className="p-3.5">Fonction</th>
                <th className="p-3.5">Contact</th>
                <th className="p-3.5">Statut</th>
                <th className="p-3.5">Compte</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECEA]">
              {personnel.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-[#69736D]">
                    {loading ? 'Chargement...' : 'Aucun membre du personnel enregistré.'}
                  </td>
                </tr>
              ) : (
                personnel.map((person) => (
                  <tr key={person.id} className="hover:bg-[#F7F8F7]/50">
                    <td className="p-3.5">
                      <div className="font-bold text-[#0A0A0A]">{person.firstName} {person.lastName}</div>
                      <div className="text-[11px] text-[#69736D]">{person.email || 'Aucun email renseigné'}</div>
                    </td>
                    <td className="p-3.5 font-mono text-[#69736D]">{person.matricule}</td>
                    <td className="p-3.5 text-[#69736D]">{person.functionTitle}</td>
                    <td className="p-3.5 font-mono text-[#69736D]">{person.phone || '—'}</td>
                    <td className="p-3.5">
                      <span className={person.status === 'ACTIVE'
                        ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#18A66A]/15 text-[#0B3D2E]'
                        : 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800'}>
                        {person.status}
                      </span>
                    </td>
                    <td className="p-3.5 text-[#69736D]">{person.userId ? 'Compte lié' : 'Aucun compte lié'}</td>
                    <td className="p-3.5 text-right">
                      {person.status === 'ACTIVE' && (
                        <button onClick={() => handleSuspend(person.id)} className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer" title="Suspendre" aria-label="Suspendre">
                          <UserX className="w-4 h-4" />
                        </button>
                      )}
                      {person.status === 'SUSPENDED' && (
                        <button onClick={() => handleReactivate(person.id)} className="p-1.5 text-[#0B3D2E] hover:bg-[#18A66A]/10 rounded-lg cursor-pointer" title="Réactiver" aria-label="Réactiver">
                          <UserCheck className="w-4 h-4" />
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
          <div className="bg-white rounded-2xl border border-[#E8ECEA] max-w-xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-bold text-[#0A0A0A]">Créer une fiche de personnel</h3>
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Matricule *</label>
                  <input required maxLength={80} value={formData.matricule} onChange={(e) => setFormData({ ...formData, matricule: e.target.value })} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Fonction *</label>
                  <input required maxLength={120} value={formData.functionTitle} onChange={(e) => setFormData({ ...formData, functionTitle: e.target.value })} placeholder="Professeur de mathématiques" className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Prénom *</label>
                  <input required maxLength={100} value={formData.firstName} onChange={(e) => setFormData({ ...formData, firstName: e.target.value })} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom *</label>
                  <input required maxLength={100} value={formData.lastName} onChange={(e) => setFormData({ ...formData, lastName: e.target.value })} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Genre *</label>
                  <select value={formData.gender} onChange={(e) => setFormData({ ...formData, gender: e.target.value as 'M' | 'F' })} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs">
                    <option value="F">F</option>
                    <option value="M">M</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Type de contrat *</label>
                  <select value={formData.contractType} onChange={(e) => setFormData({ ...formData, contractType: e.target.value as PersonnelForm['contractType'] })} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs">
                    <option value="CDI">CDI</option>
                    <option value="CDD">CDD</option>
                    <option value="TEMPORAIRE">Temporaire</option>
                    <option value="VACATAIRE">Vacataire</option>
                    <option value="STAGIAIRE">Stagiaire</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Email</label>
                  <input type="email" maxLength={254} value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Téléphone</label>
                  <input type="tel" maxLength={40} value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Département</label>
                  <input maxLength={120} value={formData.departmentName} onChange={(e) => setFormData({ ...formData, departmentName: e.target.value })} className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs" />
                </div>
              </div>
              <p className="text-[11px] text-[#69736D]">
                Un code d’activation enseignant sera généré uniquement si cette fiche possède un profil enseignant. Aucun compte de Direction ne sera attribué aux autres fonctions.
              </p>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E8ECEA]">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-[#E8ECEA] rounded-xl text-xs font-semibold cursor-pointer">Annuler</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 bg-[#0B3D2E] hover:bg-[#18A66A] disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer">
                  {submitting ? 'Enregistrement...' : 'Créer la fiche'}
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
