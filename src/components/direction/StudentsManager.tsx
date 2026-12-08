import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';

type Student = {
  id: string;
  firstName: string;
  lastName: string;
  matricule: string;
  gender: string;
  birthDate: string;
  classId?: string | null;
  className?: string | null;
  status: string;
  userId?: string | null;
  activationCode?: string | null;
};

type SchoolClass = { id: string; name: string; level?: string };

type StudentForm = {
  firstName: string;
  lastName: string;
  gender: 'F' | 'M';
  birthDate: string;
  matricule: string;
  classId: string;
};

const EMPTY_FORM: StudentForm = {
  firstName: '',
  lastName: '',
  gender: 'F',
  birthDate: '',
  matricule: '',
  classId: '',
};

export const StudentsManager: React.FC = () => {
  const { showToast } = useToast();
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<StudentForm>(EMPTY_FORM);
  const [search, setSearch] = useState('');
  const [createdCode, setCreatedCode] = useState<{ code: string; name: string; matricule: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [studentRows, classRows] = await Promise.all([
        apiFetch<Student[]>('/students'),
        apiFetch<SchoolClass[]>('/classes'),
      ]);
      setStudents(Array.isArray(studentRows) ? studentRows : []);
      setClasses(Array.isArray(classRows) ? classRows : []);
    } catch (error: any) {
      showToast(error.message || 'Impossible de charger les élèves et les classes.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const createStudent = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setCreatedCode(null);
    try {
      const result = await apiFetch<{ id: string; firstName: string; lastName: string; matricule: string; activationCode: string }>('/students', {
        method: 'POST',
        body: JSON.stringify({
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          gender: form.gender,
          birthDate: form.birthDate,
          matricule: form.matricule.trim() || undefined,
          classId: form.classId || undefined,
        }),
      });
      setCreatedCode({
        code: result.activationCode,
        name: result.firstName + ' ' + result.lastName,
        matricule: result.matricule,
      });
      setForm(EMPTY_FORM);
      setModalOpen(false);
      showToast('Élève enregistré. Le code d’activation est affiché une seule fois.', 'success');
      await loadData();
    } catch (error: any) {
      showToast(error.message || 'Impossible de créer cet élève.', 'error');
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

  const filtered = students.filter((student) =>
    [student.firstName, student.lastName, student.matricule, student.className || '']
      .some((value) => value.toLowerCase().includes(search.trim().toLowerCase())),
  );

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-[#0A0A0A]">Gestion des élèves</h2>
          <p className="text-xs text-[#69736D]">Inscription, affectation en classe et accès individuel par code d’activation.</p>
        </div>
        <button type="button" onClick={() => { setCreatedCode(null); setForm(EMPTY_FORM); setModalOpen(true); }} className="rounded-xl bg-[#0B3D2E] px-4 py-2.5 text-xs font-bold text-white">Inscrire un élève</button>
      </div>

      {createdCode && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#18A66A]/40 bg-[#18A66A]/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#0B3D2E]">Code d’activation — {createdCode.name}</p>
            <p className="text-[10px] text-[#69736D]">Matricule : {createdCode.matricule}. Transmettez ce code au bon élève ou à son responsable. Il servira à créer son accès et à choisir son mot de passe.</p>
            <p className="mt-2 break-all font-mono text-base font-black tracking-wider text-[#0A0A0A]">{createdCode.code}</p>
          </div>
          <button type="button" onClick={copyCode} className="shrink-0 rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-xs font-semibold text-[#0B3D2E]">Copier le code</button>
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher par nom, matricule ou classe…" className="w-full rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-sm sm:max-w-md" />
        <button type="button" onClick={loadData} disabled={loading} className="rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-xs font-semibold">Actualiser</button>
      </div>

      <div className="overflow-hidden rounded-xl border border-[#E8ECEA] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="border-b border-[#E8ECEA] bg-[#F7F8F7] text-[10px] uppercase tracking-wide text-[#69736D]">
              <tr><th className="p-3">Élève</th><th className="p-3">Matricule</th><th className="p-3">Classe</th><th className="p-3">Naissance</th><th className="p-3">Compte</th><th className="p-3">Statut</th></tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECEA]">
              {filtered.map((student) => (
                <tr key={student.id}>
                  <td className="p-3 font-semibold text-[#0A0A0A]">{student.firstName} {student.lastName}</td>
                  <td className="p-3 font-mono text-[#46534B]">{student.matricule}</td>
                  <td className="p-3">{student.className || 'Non affecté'}</td>
                  <td className="p-3">{student.birthDate || '—'}</td>
                  <td className="p-3">{student.userId ? 'Activé' : student.activationCode ? `En attente · ${student.activationCode}` : 'Aucun accès actif'}</td>
                  <td className="p-3">{student.status}</td>
                </tr>
              ))}
              {filtered.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-[#69736D]">{loading ? 'Chargement…' : 'Aucun élève enregistré.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-[#E8ECEA] bg-white p-5">
            <h3 className="text-base font-bold">Inscrire un élève</h3>
            <p className="mt-1 text-xs text-[#69736D]">La date de naissance réelle est obligatoire. Aucun mot de passe initial partagé n’est créé.</p>
            <form onSubmit={createStudent} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold">Prénom *
                  <input required maxLength={100} value={form.firstName} onChange={(event) => setForm((current) => ({ ...current, firstName: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold">Nom *
                  <input required maxLength={100} value={form.lastName} onChange={(event) => setForm((current) => ({ ...current, lastName: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold">Genre *
                  <select value={form.gender} onChange={(event) => setForm((current) => ({ ...current, gender: event.target.value as 'F' | 'M' }))} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm"><option value="F">F</option><option value="M">M</option></select>
                </label>
                <label className="text-xs font-semibold">Date de naissance *
                  <input required type="date" value={form.birthDate} onChange={(event) => setForm((current) => ({ ...current, birthDate: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold">Matricule (facultatif)
                  <input maxLength={80} value={form.matricule} onChange={(event) => setForm((current) => ({ ...current, matricule: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold">Classe
                  <select value={form.classId} onChange={(event) => setForm((current) => ({ ...current, classId: event.target.value }))} className="mt-1 w-full rounded-lg border border-[#D8DED9] px-3 py-2 text-sm">
                    <option value="">Sans affectation</option>
                    {classes.map((schoolClass) => <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.name}{schoolClass.level ? ` — ${schoolClass.level}` : ''}</option>)}
                  </select>
                </label>
              </div>
              <div className="flex justify-end gap-2 border-t border-[#E8ECEA] pt-3">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-[#D8DED9] px-4 py-2 text-xs font-semibold">Annuler</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-[#0B3D2E] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{saving ? 'Enregistrement…' : 'Créer et générer le code'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};

export default StudentsManager;
