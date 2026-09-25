import React, { useState } from 'react';
import { apiRequest } from '../../api/client.ts';
import { Building2, X, Send, CheckCircle, AlertCircle } from 'lucide-react';

interface SchoolRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const HAITI_DEPARTMENTS = [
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
    optionalDocuments: '',
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successResult, setSuccessResult] = useState<{ requestId: string; message: string } | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ success: boolean; requestId: string; message: string }>('/school-requests', {
        method: 'POST',
        body: JSON.stringify(formData),
      });
      setSuccessResult({ requestId: res.requestId, message: res.message });
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la soumission de la demande.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-xl w-full p-6 shadow-xl my-6">
        <div className="flex items-center justify-between pb-3 border-b border-[#E8ECEA] mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#0B3D2E] text-white flex items-center justify-center font-bold text-sm">
              SH
            </div>
            <div>
              <h2 className="text-base font-bold text-[#0A0A0A]">Demande d'ouverture d'un établissement</h2>
              <p className="text-[11px] text-[#69736D]">Rejoignez le réseau institutionnel SCHOOL HAÏT</p>
            </div>
          </div>
          <button onClick={onClose} className="text-[#69736D] hover:text-[#0A0A0A] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {successResult ? (
          <div className="text-center py-6 space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-[#0A0A0A]">Demande enregistrée avec succès</h3>
              <p className="text-xs text-[#69736D] max-w-md mx-auto">
                {successResult.message}
              </p>
            </div>
            <div className="bg-[#F7F8F7] border border-[#E8ECEA] p-3 rounded-lg text-xs font-mono text-[#0B3D2E]">
              Référence du dossier : {successResult.requestId}
            </div>
            <p className="text-[11px] text-[#69736D]">
              Nos équipes d'administration de la plateforme examineront votre dossier et prendront contact avec vous.
            </p>
            <button
              onClick={onClose}
              className="px-6 py-2 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-semibold rounded-lg transition cursor-pointer"
            >
              Fermer
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-3">
              <h4 className="font-bold text-[#0A0A0A] text-[11px] uppercase tracking-wider text-[#0B3D2E]">
                1. Établissement
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom de l'établissement *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: Collège Frères Unis"
                    value={formData.institutionName}
                    onChange={(e) => setFormData({ ...formData, institutionName: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Type d'enseignement *</label>
                  <select
                    value={formData.institutionType}
                    onChange={(e) => setFormData({ ...formData, institutionType: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg focus:border-[#18A66A] focus:outline-none"
                  >
                    <option value="FONDAMENTALE">École Fondamentale (1ère - 9ème AF)</option>
                    <option value="SECONDAIRE">Enseignement Secondaire (Nouveau Secondaire)</option>
                    <option value="COLLEGE">Collège / Mixte</option>
                    <option value="UNIVERSITE">Enseignement Supérieur / Université</option>
                    <option value="AUTRE">Autre structure éducative</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-1">
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Département *</label>
                  <select
                    value={formData.department}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg focus:border-[#18A66A] focus:outline-none"
                  >
                    {HAITI_DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-1">
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Ville / Commune *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: Port-au-Prince, Cap-Haïtien"
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
                <div className="md:col-span-1">
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Effectif élèves estimé *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={formData.estimatedStudentCount}
                    onChange={(e) => setFormData({ ...formData, estimatedStudentCount: parseInt(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg font-mono focus:border-[#18A66A] focus:outline-none"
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
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg focus:border-[#18A66A] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-[#E8ECEA]">
              <h4 className="font-bold text-[#0A0A0A] text-[11px] uppercase tracking-wider text-[#0B3D2E]">
                2. Responsable / Direction
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom et prénom du responsable *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: Jean-Claude Duval"
                    value={formData.responsibleName}
                    onChange={(e) => setFormData({ ...formData, responsibleName: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Fonction dans l'établissement *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: Directeur Général, Présidente du CA"
                    value={formData.responsibleFunction}
                    onChange={(e) => setFormData({ ...formData, responsibleFunction: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Numéro de téléphone officiel *</label>
                  <input
                    type="text"
                    required
                    placeholder="+509 ..."
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Email officiel de l'établissement *</label>
                  <input
                    type="email"
                    required
                    placeholder="contact@ecole.ht"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg focus:border-[#18A66A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Message ou précisions</label>
                <textarea
                  rows={2}
                  placeholder="Informations complémentaires, autorisations MENFP..."
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E8ECEA] rounded-lg focus:border-[#18A66A] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-[#E8ECEA]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-[#E8ECEA] hover:bg-[#F7F8F7] text-xs font-semibold text-[#0A0A0A] rounded-lg cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer"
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
