import React, { useState, useEffect } from 'react';
import { apiRequest } from '../../api/client.ts';
import { Student } from '../../types/index.ts';
import { Users, UserPlus, KeyRound, ShieldCheck, Check, AlertCircle } from 'lucide-react';

interface GuardianRecord {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  relationship: string;
  isActive: boolean;
  activationCodeMasked?: string;
  children: Array<{
    studentId: string;
    studentName: string;
    matricule: string;
    className: string;
    isPrimary: boolean;
    isFinancial: boolean;
    emergencyContact: boolean;
  }>;
}

export const GuardiansList: React.FC = () => {
  const [guardians, setGuardians] = useState<GuardianRecord[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);

  // New Guardian Form State
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [relationship, setRelationship] = useState('Parent');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [isPrimary, setIsPrimary] = useState(true);
  const [isFinancial, setIsFinancial] = useState(true);
  const [emergencyContact, setEmergencyContact] = useState(true);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successCode, setSuccessCode] = useState<{ name: string; code: string } | null>(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [guardiansData, studentsData] = await Promise.all([
        apiRequest<GuardianRecord[]>('/guardians'),
        apiRequest<Student[]>('/students'),
      ]);
      setGuardians(guardiansData);
      setStudents(studentsData);
    } catch (err: any) {
      setError(err.message || 'Impossible de charger les parents.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleAddGuardian = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedStudentIds.length === 0) {
      setError('Veuillez sélectionner au moins un enfant pour ce parent.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{
        guardianId: string;
        fullName: string;
        activationCode: string;
      }>('/guardians', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          relationship,
          studentIds: selectedStudentIds,
          isPrimary,
          isFinancial,
          emergencyContact,
        }),
      });

      setSuccessCode({ name: res.fullName, code: res.activationCode });
      setShowAddModal(false);
      setFullName('');
      setEmail('');
      setPhone('');
      setSelectedStudentIds([]);
      await fetchData();
    } catch (err: any) {
      setError(err.message || 'Erreur lors de l’enregistrement du parent.');
    } finally {
      setSaving(false);
    }
  };

  const toggleStudentSelection = (studentId: string) => {
    if (selectedStudentIds.includes(studentId)) {
      setSelectedStudentIds(selectedStudentIds.filter((id) => id !== studentId));
    } else {
      setSelectedStudentIds([...selectedStudentIds, studentId]);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#0A0A0A]">Gestion des Parents & Tuteurs</h2>
          <p className="text-xs text-[#69736D] mt-0.5">
            Liaison officielle élèves-parents, droits financiers et génération des codes d'activation.
          </p>
        </div>
        <button
          onClick={() => {
            setError(null);
            setShowAddModal(true);
          }}
          className="px-4 py-2 bg-[#0B3D2E] hover:bg-[#18A66A] text-white rounded-lg text-xs font-semibold transition flex items-center justify-center gap-2 cursor-pointer shadow-xs"
        >
          <UserPlus className="w-4 h-4" />
          <span>Inscrire un Parent</span>
        </button>
      </div>

      {/* Generated Activation Code Banner Modal */}
      {successCode && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-[#0B3D2E] flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
          <div>
            <div className="flex items-center gap-2 font-bold text-sm">
              <ShieldCheck className="w-5 h-5 text-[#18A66A]" />
              <span>Parent créé avec succès : {successCode.name}</span>
            </div>
            <p className="text-xs text-[#69736D] mt-1">
              Remettez ce code d'activation au parent. Il ne sera plus affiché en clair par la suite :
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-base font-bold bg-white px-3 py-1.5 rounded-lg border border-emerald-300 text-[#0B3D2E] tracking-wider">
              {successCode.code}
            </span>
            <button
              onClick={() => setSuccessCode(null)}
              className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-emerald-200/50 hover:bg-emerald-200 text-[#0B3D2E] cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Error alert */}
      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* List or Empty State */}
      {loading ? (
        <div className="p-12 text-center text-xs text-[#69736D] bg-white rounded-xl border border-[#E8ECEA]">
          Chargement de l'annuaire des parents...
        </div>
      ) : guardians.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-xl border border-[#E8ECEA] space-y-3">
          <Users className="w-10 h-10 text-[#A8B0AC] mx-auto" />
          <h3 className="text-sm font-bold text-[#0A0A0A]">Aucun parent enregistré</h3>
          <p className="text-xs text-[#69736D] max-w-sm mx-auto">
            Inscrivez les parents d'élèves pour leur délivrer un code d'activation et leur permettre de suivre leurs enfants.
          </p>
          <button
            onClick={() => setShowAddModal(true)}
            className="px-3.5 py-2 bg-[#0B3D2E] text-white rounded-lg text-xs font-semibold hover:bg-[#18A66A] transition cursor-pointer"
          >
            Inscrire un premier parent
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] font-semibold">
                <tr>
                  <th className="py-3 px-4">Parent / Tuteur</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Lien & Droits</th>
                  <th className="py-3 px-4">Enfants rattachés</th>
                  <th className="py-3 px-4 text-right">Statut Compte</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8ECEA]">
                {guardians.map((g) => (
                  <tr key={g.id} className="hover:bg-[#F7F8F7]/50">
                    <td className="py-3 px-4 font-semibold text-[#0A0A0A]">
                      {g.fullName}
                      <span className="block text-[11px] text-[#69736D] font-normal">{g.relationship}</span>
                    </td>
                    <td className="py-3 px-4 text-[#69736D]">
                      <div>{g.email}</div>
                      <div className="text-[11px]">{g.phone || 'Non renseigné'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {g.children.some((c) => c.isFinancial) && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                            Responsable Financier
                          </span>
                        )}
                        {g.children.some((c) => c.emergencyContact) && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-100 text-blue-800">
                            Urgence
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      {g.children.length === 0 ? (
                        <span className="text-[#A8B0AC] italic">Aucun enfant lié</span>
                      ) : (
                        <div className="space-y-1">
                          {g.children.map((c) => (
                            <div key={c.studentId} className="flex items-center gap-1.5 text-xs text-[#0A0A0A]">
                              <span className="font-medium">{c.studentName}</span>
                              <span className="text-[10px] text-[#69736D]">({c.className || 'Sans classe'})</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {g.isActive ? (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-green-100 text-green-800 inline-flex items-center gap-1">
                          <Check className="w-3 h-3" /> Actif
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 inline-flex items-center gap-1">
                          <KeyRound className="w-3 h-3" /> En attente activation
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Inscription Parent */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-lg w-full p-6 space-y-4 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E8ECEA] pb-3">
              <h3 className="text-sm font-bold text-[#0A0A0A]">Inscrire un Parent & Rattacher des Enfants</h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-[#69736D] hover:text-[#0A0A0A] text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddGuardian} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Nom complet du parent *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Jean-Baptiste Pierre"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-[#E8ECEA] text-xs focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    placeholder="parent@domaine.ht"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-lg border border-[#E8ECEA] text-xs focus:outline-none focus:border-[#18A66A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Téléphone</label>
                  <input
                    type="tel"
                    placeholder="+509 XXXX-XXXX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-lg border border-[#E8ECEA] text-xs focus:outline-none focus:border-[#18A66A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Lien de parenté</label>
                <select
                  value={relationship}
                  onChange={(e) => setRelationship(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-[#E8ECEA] text-xs focus:outline-none focus:border-[#18A66A]"
                >
                  <option value="Père">Père</option>
                  <option value="Mère">Mère</option>
                  <option value="Tuteur">Tuteur / Tutrice légale</option>
                  <option value="Parent">Parent</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                  Sélectionner les enfants rattachés à cette famille * ({selectedStudentIds.length} sélectionné(s))
                </label>
                <div className="max-h-40 overflow-y-auto border border-[#E8ECEA] rounded-lg p-2 divide-y divide-[#E8ECEA] bg-[#F7F8F7]/50">
                  {students.length === 0 ? (
                    <div className="p-3 text-xs text-[#69736D] text-center">Aucun élève dans l'établissement</div>
                  ) : (
                    students.map((s) => {
                      const isSelected = selectedStudentIds.includes(s.id);
                      return (
                        <div
                          key={s.id}
                          onClick={() => toggleStudentSelection(s.id)}
                          className={`flex items-center justify-between p-2 rounded cursor-pointer transition text-xs ${
                            isSelected ? 'bg-emerald-50 text-[#0B3D2E]' : 'hover:bg-white'
                          }`}
                        >
                          <div>
                            <span className="font-semibold">{s.firstName} {s.lastName}</span>
                            <span className="text-[11px] text-[#69736D] ml-2">({s.className || 'Sans classe'} - {s.matricule})</span>
                          </div>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}}
                            className="rounded text-[#18A66A]"
                          />
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="space-y-2 border-t border-[#E8ECEA] pt-3">
                <label className="flex items-center gap-2 text-xs text-[#0A0A0A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPrimary}
                    onChange={(e) => setIsPrimary(e.target.checked)}
                    className="rounded text-[#18A66A]"
                  />
                  <span>Parent principal (référent académique)</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-[#0A0A0A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isFinancial}
                    onChange={(e) => setIsFinancial(e.target.checked)}
                    className="rounded text-[#18A66A]"
                  />
                  <span>Responsable financier (accès quittances et factures cash)</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-[#0A0A0A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={emergencyContact}
                    onChange={(e) => setEmergencyContact(e.target.checked)}
                    className="rounded text-[#18A66A]"
                  />
                  <span>Contact d'urgence en priorité</span>
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-lg border border-[#E8ECEA] text-xs font-semibold text-[#69736D] hover:bg-[#F7F8F7] cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-[#0B3D2E] hover:bg-[#18A66A] text-white rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Génération en cours...' : 'Valider & Générer le code'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
