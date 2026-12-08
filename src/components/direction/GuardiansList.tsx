import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';

type StudentOption = { id: string; firstName: string; lastName: string; matricule: string; className?: string | null };
type GuardianForm = {
  fullName: string;
  email: string;
  phone: string;
  relationship: string;
  studentIds: string[];
  isPrimary: boolean;
  isFinancial: boolean;
  emergencyContact: boolean;
};

const EMPTY_FORM: GuardianForm = {
  fullName: '',
  email: '',
  phone: '',
  relationship: 'Parent',
  studentIds: [],
  isPrimary: true,
  isFinancial: true,
  emergencyContact: false,
};

export const GuardiansList: React.FC = () => {
  const { showToast } = useToast();
  const [guardians, setGuardians] = useState<any[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<GuardianForm>(EMPTY_FORM);
  const [createdCode, setCreatedCode] = useState<{ code: string; name: string; email: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [guardianRows, studentRows] = await Promise.all([
        apiFetch<any[]>('/guardians'),
        apiFetch<StudentOption[]>('/students'),
      ]);
      setGuardians(Array.isArray(guardianRows) ? guardianRows : []);
      setStudents(Array.isArray(studentRows) ? studentRows : []);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du chargement des parents et élèves.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const createGuardian = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (!form.studentIds.length) {
      showToast('Associez au moins un élève à ce parent ou tuteur.', 'error');
      return;
    }
    setSaving(true);
    setCreatedCode(null);
    try {
      const result = await apiFetch<{ fullName: string; email: string; activationCode: string }>('/guardians', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          fullName: form.fullName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
        }),
      });
      setCreatedCode({ code: result.activationCode, name: result.fullName, email: result.email });
      setForm(EMPTY_FORM);
      setModalOpen(false);
      showToast('Parent enregistré. Le code d’activation est affiché une seule fois.', 'success');
      await load();
    } catch (err: any) {
      showToast(err.message || 'Impossible de créer ce parent ou tuteur.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const copyCode = async () => {
    if (!createdCode) return;
    try {
      await navigator.clipboard.writeText(createdCode.code);
      showToast('Code d’activation copié.', 'success');
    } catch {
      showToast('Copie impossible sur cet appareil. Recopiez le code affiché.', 'error');
    }
  };

  const toggleStudent = (studentId: string) => {
    setForm((current) => ({
      ...current,
      studentIds: current.studentIds.includes(studentId)
        ? current.studentIds.filter((id) => id !== studentId)
        : [...current.studentIds, studentId],
    }));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-[#0A0A0A]">Parents et tuteurs légaux</h2>
          <p className="text-xs text-[#69736D]">Contacts responsables et accès liés aux élèves de l’établissement.</p>
        </div>
        <button type="button" onClick={() => { setCreatedCode(null); setForm(EMPTY_FORM); setModalOpen(true); }} className="rounded-xl bg-[#0B3D2E] px-4 py-2.5 text-xs font-bold text-white">Ajouter un parent</button>
      </div>

      {createdCode && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#18A66A]/40 bg-[#18A66A]/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#0B3D2E]">Code d’activation parent — {createdCode.name}</p>
            <p className="text-[10px] text-[#69736D]">{createdCode.email}. Le parent utilisera ce code pour activer son compte et choisir son propre mot de passe.</p>
            <p className="mt-2 break-all font-mono text-base font-black tracking-wider text-[#0A0A0A]">{createdCode.code}</p>
          </div>
          <button type="button" onClick={copyCode} className="shrink-0 rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-xs font-semibold text-[#0B3D2E]">Copier le code</button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-[#E8ECEA] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-[#E8ECEA] bg-[#F7F8F7] text-[10px] uppercase tracking-wide text-[#69736D]">
              <tr><th className="p-3.5">Parent / Tuteur</th><th className="p-3.5">Élève associé</th><th className="p-3.5">Téléphone</th><th className="p-3.5">Email</th><th className="p-3.5">Lien de parenté</th></tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECEA]">
              {guardians.map((guardian) => (
                <tr key={guardian.id}>
                  <td className="p-3.5 font-bold text-[#0A0A0A]">{guardian.name || guardian.user?.name || 'Parent'}</td>
                  <td className="p-3.5 font-semibold text-[#0B3D2E]">{guardian.studentName || '—'}</td>
                  <td className="p-3.5 font-mono text-[#69736D]">{guardian.phone || guardian.telephone || '—'}</td>
                  <td className="p-3.5 text-[#69736D]">{guardian.email || guardian.user?.email || '—'}</td>
                  <td className="p-3.5">{guardian.relationship || 'Tuteur'}</td>
                </tr>
              ))}
              {guardians.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-[#69736D]">{loading ? 'Chargement…' : 'Aucun parent ou tuteur enregistré.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-[#E8ECEA] bg-white p-5">
            <h3 className="text-base font-bold">Créer un parent ou tuteur</h3>
            <p className="mt-1 text-xs text-[#69736D]">Un compte parent sera créé et un code à usage unique sera affiché après l’enregistrement.</p>
            <form onSubmit={createGuardian} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold">Nom complet *
                  <input required maxLength={180} value={form.fullName} onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold">Email *
                  <input required type="email" maxLength={254} value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold">Téléphone
                  <input type="tel" maxLength={40} value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold">Lien de parenté
                  <select value={form.relationship} onChange={(event) => setForm((current) => ({ ...current, relationship: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm">
                    <option value="Père">Père</option><option value="Mère">Mère</option><option value="Tuteur">Tuteur</option><option value="Tutrice">Tutrice</option><option value="Autre">Autre</option>
                  </select>
                </label>
              </div>
              <fieldset className="rounded-lg border border-[#E8ECEA] p-3">
                <legend className="px-1 text-xs font-bold">Élèves associés *</legend>
                <div className="max-h-40 space-y-2 overflow-y-auto">
                  {students.map((student) => (
                    <label key={student.id} className="flex items-center gap-2 text-xs">
                      <input type="checkbox" checked={form.studentIds.includes(student.id)} onChange={() => toggleStudent(student.id)} />
                      <span>{student.firstName} {student.lastName} · {student.matricule}{student.className ? ` · ${student.className}` : ''}</span>
                    </label>
                  ))}
                  {students.length === 0 && <p className="text-xs text-[#69736D]">Inscrivez d’abord un élève avant de créer son lien parent.</p>}
                </div>
              </fieldset>
              <div className="space-y-2 rounded-lg border border-[#E8ECEA] p-3 text-xs">
                <label className="flex items-center gap-2"><input type="checkbox" checked={form.isPrimary} onChange={(event) => setForm((current) => ({ ...current, isPrimary: event.target.checked }))} /> Contact principal</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={form.isFinancial} onChange={(event) => setForm((current) => ({ ...current, isFinancial: event.target.checked }))} /> Responsable financier</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={form.emergencyContact} onChange={(event) => setForm((current) => ({ ...current, emergencyContact: event.target.checked }))} /> Contact d’urgence</label>
              </div>
              <div className="flex justify-end gap-2 border-t border-[#E8ECEA] pt-3">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-[#D8DED9] px-4 py-2 text-xs font-semibold">Annuler</button>
                <button type="submit" disabled={saving || !students.length} className="rounded-lg bg-[#0B3D2E] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{saving ? 'Enregistrement…' : 'Créer et générer le code'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default GuardiansList;
