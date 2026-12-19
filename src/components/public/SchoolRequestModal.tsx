import React, { useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Building2, X, Send, CheckCircle2 } from '../icons/SchoolIcons';

interface SchoolRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const DEPARTMENTS = [
  'Ouest',
  'Artibonite',
  'Nord',
  'Nord-Est',
  'Nord-Ouest',
  'Sud',
  'Sud-Est',
  'Grand’Anse',
  'Nippes',
  'Centre',
];

export const SchoolRequestModal: React.FC<SchoolRequestModalProps> = ({ isOpen, onClose }) => {
  const { showToast } = useToast();
  const [formData, setFormData] = useState({
    institutionName: '',
    institutionType: 'FONDAMENTALE',
    address: '',
    city: '',
    department: 'Ouest',
    phone: '',
    email: '',
    responsibleName: '',
    responsibleFunction: 'Directeur Général',
    estimatedStudentCount: 200,
    message: '',
  });

  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await apiFetch('/school-requests', {
        method: 'POST',
        body: JSON.stringify(formData),
      });
      setSubmitted(true);
      showToast('Demande envoyée avec succès à la commission de validation.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la soumission de la demande.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-[#E8ECEA] max-w-xl w-full p-6 shadow-2xl my-6">
        <div className="flex items-center justify-between pb-3 border-b border-[#E8ECEA] mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0B3D2E] text-white flex items-center justify-center font-bold">
              <Building2 className="w-5 h-5 text-[#18A66A]" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0A0A0A]">Demande d'adhésion d'établissement</h3>
              <p className="text-xs text-[#69736D]">Rejoignez le réseau scolaire national SCHOOL HAÏT</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-[#69736D] hover:text-[#0A0A0A] rounded-lg cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {submitted ? (
          <div className="py-8 text-center space-y-3">
            <div className="w-14 h-14 rounded-full bg-[#18A66A]/20 text-[#18A66A] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h4 className="text-base font-bold text-[#0A0A0A]">Demande enregistrée</h4>
            <p className="text-xs text-[#69736D] max-w-md mx-auto">
              Votre dossier a été transmis aux administrateurs de SCHOOL HAÏT. Une vérification institutionnelle sera effectuée et vous recevrez vos identifiants par email.
            </p>
            <button
              onClick={onClose}
              className="mt-4 px-5 py-2.5 bg-[#0B3D2E] text-white text-xs font-semibold rounded-xl hover:bg-[#0B3D2E]/90 cursor-pointer"
            >
              Fermer
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-3">
              <h4 className="font-bold text-[11px] uppercase tracking-wider text-[#0B3D2E]">1. Informations de l'établissement</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom de l'école *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: Collège Frère Polycarpe"
                    value={formData.institutionName}
                    onChange={(e) => setFormData({ ...formData, institutionName: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Type d'enseignement *</label>
                  <select
                    value={formData.institutionType}
                    onChange={(e) => setFormData({ ...formData, institutionType: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  >
                    <option value="FONDAMENTALE">Fondamentale (1ère - 9ème AF)</option>
                    <option value="SECONDAIRE">Secondaire (NS1 - NS4)</option>
                    <option value="COLLEGE">Collège</option>
                    <option value="UNIVERSITE">Université</option>
                    <option value="AUTRE">Autre établissement</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Département *</label>
                  <select
                    value={formData.department}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Ville / Commune *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: Port-au-Prince"
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Effectif estimé *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={formData.estimatedStudentCount}
                    onChange={(e) => setFormData({ ...formData, estimatedStudentCount: parseInt(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Adresse physique *</label>
                <input
                  type="text"
                  required
                  placeholder="Numéro, rue, zone..."
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-[#E8ECEA]">
              <h4 className="font-bold text-[11px] uppercase tracking-wider text-[#0B3D2E]">2. Responsable / Direction</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom et prénom du responsable *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: Jean-Claude Duval"
                    value={formData.responsibleName}
                    onChange={(e) => setFormData({ ...formData, responsibleName: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Fonction *</label>
                  <input
                    type="text"
                    required
                    placeholder="Directeur Général, Censeur..."
                    value={formData.responsibleFunction}
                    onChange={(e) => setFormData({ ...formData, responsibleFunction: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Numéro de téléphone *</label>
                  <input
                    type="text"
                    required
                    placeholder="+509 ..."
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Email officiel *</label>
                  <input
                    type="email"
                    required
                    placeholder="direction@ecole.ht"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Message ou précisions</label>
                <textarea
                  rows={2}
                  placeholder="Informations complémentaires, accréditation MENFP..."
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg text-xs focus:border-[#18A66A] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E8ECEA]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-[#E8ECEA] hover:bg-[#F7F8F7] text-xs font-semibold text-[#0A0A0A] rounded-xl cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer shadow-xs"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{loading ? 'Soumission...' : 'Soumettre la demande'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default SchoolRequestModal;
