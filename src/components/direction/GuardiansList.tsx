import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

type StudentOption = { id: string; firstName: string; lastName: string; matricule: string; className?: string | null };
type GuardianRecord = {
  guardian: { id: string; relationship: string; createdAt: string };
  user: { id: string; fullName: string; email: string; phone?: string | null; isActive: boolean };
  relationship: string;
  status: 'ACTIVE' | 'INACTIVE';
  children: Array<{ id: string; firstName: string; lastName: string; matricule: string; className?: string | null }>;
  isPrimary: boolean;
  isFinancial: boolean;
  emergencyContact: boolean;
  activationCode?: string | null;
};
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
  fullName: '', email: '', phone: '', relationship: 'Parent',
  studentIds: [], isPrimary: true, isFinancial: true, emergencyContact: false,
};

const inputClass = 'mt-1 w-full rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-sm outline-none focus:border-[#0B3D2E] focus:ring-2 focus:ring-[#0B3D2E]/10';

export const GuardiansList: React.FC = () => {
  const { showToast } = useToast();
  const { user } = useAuth();
  const { language } = useLanguage();
  const ht = language === 'ht';
  const [permissions, setPermissions] = useState<string[]>([]);
  const [permissionsLoaded, setPermissionsLoaded] = useState(false);
  const canReadGuardians = user?.role === 'DIRECTION' || permissions.includes('guardians.read');
  const canManageGuardians = user?.role === 'DIRECTION' || permissions.includes('guardians.manage');
  const canCreateGuardians = canManageGuardians && (user?.role === 'DIRECTION' || permissions.includes('students.read'));
  const [guardians, setGuardians] = useState<GuardianRecord[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<GuardianForm>(EMPTY_FORM);
  const [search, setSearch] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [createdCode, setCreatedCode] = useState<{ code: string; name: string; email: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const guardianRows = await apiFetch<GuardianRecord[]>('/guardians');
      setGuardians(Array.isArray(guardianRows) ? guardianRows : []);
      if (canCreateGuardians) {
        const studentRows = await apiFetch<StudentOption[]>('/students?limit=100');
        setStudents(Array.isArray(studentRows) ? studentRows : []);
      } else {
        setStudents([]);
      }
    } catch (err: any) {
      showToast(err.message || 'Impossible de charger les parents et les élèves.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ permissions: string[] }>('/auth/permissions')
      .then((data) => { if (!cancelled) setPermissions(Array.isArray(data.permissions) ? data.permissions : []); })
      .catch(() => { if (!cancelled) setPermissions([]); })
      .finally(() => { if (!cancelled) setPermissionsLoaded(true); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => { if (permissionsLoaded && canReadGuardians) void load(); }, [permissionsLoaded, canReadGuardians, canCreateGuardians]);

  const filteredGuardians = useMemo(() => guardians.filter((item) => {
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return [item.user?.fullName, item.user?.email, item.user?.phone, item.relationship,
      ...(item.children || []).flatMap((child) => [child.firstName, child.lastName, child.matricule])]
      .some((value) => String(value || '').toLowerCase().includes(query));
  }), [guardians, search]);

  const filteredStudents = useMemo(() => students.filter((student) =>
    [student.firstName, student.lastName, student.matricule, student.className || '']
      .some((value) => value.toLowerCase().includes(studentSearch.trim().toLowerCase())),
  ), [students, studentSearch]);

  const searchStudentOptions = async () => {
    try {
      const query = studentSearch.trim();
      const rows = await apiFetch<StudentOption[]>(`/students?limit=100${query ? `&search=${encodeURIComponent(query)}` : ''}`);
      setStudents(Array.isArray(rows) ? rows : []);
    } catch (error: any) {
      showToast(error.message || 'Impossible de rechercher les élèves.', 'error');
    }
  };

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
          email: form.email.trim().toLowerCase(),
          phone: form.phone.trim(),
        }),
      });
      setCreatedCode({ code: result.activationCode, name: result.fullName, email: result.email });
      setForm(EMPTY_FORM);
      setStudentSearch('');
      setModalOpen(false);
      showToast('Compte parent créé. Le code est affiché une seule fois.', 'success');
      await load();
    } catch (err: any) {
      showToast(err.message || 'Impossible de créer ce parent ou tuteur.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const renewCode = async (item: GuardianRecord) => {
    try {
      const result = await apiFetch<{ activationCode: string }>('/guardians/' + encodeURIComponent(item.guardian.id) + '/activation-code', { method: 'POST' });
      setCreatedCode({ code: result.activationCode, name: item.user.fullName, email: item.user.email });
      showToast('Nouveau code généré. Le code précédent non utilisé est révoqué.', 'success');
      await load();
    } catch (error: any) {
      showToast(error.message || 'Impossible de renouveler le code de ce parent.', 'error');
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

  const toggleStudent = (studentId: string) => setForm((current) => ({
    ...current,
    studentIds: current.studentIds.includes(studentId)
      ? current.studentIds.filter((id) => id !== studentId)
      : [...current.studentIds, studentId],
  }));

  if (!permissionsLoaded) return <div className="bg-white border border-[#E8ECEA] p-5 text-sm text-[#69736D]">{ht ? 'Ap chaje otorizasyon yo...' : 'Chargement des autorisations...'}</div>;
  if (!canReadGuardians) return <div className="bg-white border border-[#E8ECEA] p-5 text-sm text-[#69736D]">{ht ? 'Kont ou pa gen otorizasyon pou konsilte dosye paran ak responsab yo.' : 'Votre compte n’a pas l’autorisation de consulter les dossiers des parents et tuteurs.'}</div>;

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-[#0A0A0A]">{ht ? 'Paran ak responsab legal' : 'Parents et tuteurs légaux'}</h2>
          <p className="text-xs text-[#69736D]">{ht ? 'Kont responsab yo, lyen ak elèv yo ak wòl kontak yo.' : 'Comptes responsables, liens avec les élèves et rôles de contact.'}</p>
        </div>
        {canCreateGuardians && <button type="button" onClick={() => { setCreatedCode(null); setForm(EMPTY_FORM); setModalOpen(true); }} className="rounded-lg bg-[#0B3D2E] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#092f24]">{ht ? 'Ajoute yon paran' : 'Ajouter un parent'}</button>}
      </div>

      {createdCode && (
        <div className="rounded-xl border border-[#18A66A]/40 bg-[#18A66A]/10 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#0B3D2E]">{ht ? 'Kòd aktivasyon pou bay —' : 'Code d’activation à transmettre —'} {createdCode.name}</p>
              <p className="mt-1 text-[11px] text-[#46534B]">{createdCode.email}. {ht ? 'Paran an ap sèvi avè l pou aktive kont li epi chwazi modpas pa li.' : 'Le parent l’utilise pour activer son compte et définir son propre mot de passe.'}</p>
              <p className="mt-2 break-all font-mono text-base font-black tracking-wider text-[#0A0A0A]">{createdCode.code}</p>
              <p className="mt-1 text-[10px] text-[#69736D]">{ht ? 'Kòd sa a parèt sèlman nan etap sa a. Kenbe l an sekrè.' : 'Ce code n’est affiché qu’à cette étape. Conservez-le de manière confidentielle.'}</p>
            </div>
            <button type="button" onClick={copyCode} className="shrink-0 rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-xs font-semibold text-[#0B3D2E]">{ht ? 'Kopye kòd la' : 'Copier le code'}</button>
          </div>
          <button type="button" onClick={() => setCreatedCode(null)} className="mt-3 text-[11px] font-semibold text-[#46534B] underline">{ht ? 'Kache kòd la' : 'Masquer le code'}</button>
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={ht ? 'Chèche yon paran, imèl oswa elèv…' : 'Rechercher un parent, un email ou un élève…'} className="w-full max-w-xl rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-sm" />
        <button type="button" onClick={() => void load()} disabled={loading} className="rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50">{loading ? (ht ? 'Ap mete ajou…' : 'Actualisation…') : (ht ? 'Mete ajou' : 'Actualiser')}</button>
      </div>

      <div className="overflow-hidden rounded-xl border border-[#E8ECEA] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-[#E8ECEA] bg-[#F7F8F7] text-[10px] uppercase tracking-wide text-[#69736D]">
              <tr><th className="p-3.5">{ht ? 'Paran / Responsab' : 'Parent / Tuteur'}</th><th className="p-3.5">{ht ? 'Elèv ki asosye' : 'Élèves associés'}</th><th className="p-3.5">{ht ? 'Telefòn' : 'Téléphone'}</th><th className="p-3.5">{ht ? 'Relasyon' : 'Lien'}</th><th className="p-3.5">{ht ? 'Responsablite' : 'Responsabilités'}</th><th className="p-3.5">{ht ? 'Kont' : 'Compte'}</th><th className="p-3.5">{ht ? 'Aksyon' : 'Action'}</th></tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECEA]">
              {filteredGuardians.map((item) => (
                <tr key={item.guardian.id}>
                  <td className="p-3.5">
                    <p className="font-bold text-[#0A0A0A]">{item.user?.fullName || (ht ? 'Non pa disponib' : 'Nom non disponible')}</p>
                    <p className="mt-0.5 text-[11px] text-[#69736D]">{item.user?.email || (ht ? 'Imèl pa disponib' : 'Email non renseigné')}</p>
                  </td>
                  <td className="p-3.5">
                    {(item.children || []).length ? item.children.map((child) => (
                      <p key={child.id} className="mb-1 last:mb-0 font-semibold text-[#0B3D2E]">{child.firstName} {child.lastName}<span className="ml-1 font-normal text-[#69736D]">· {child.matricule}</span></p>
                    )) : <span className="text-[#69736D]">{ht ? 'Pa gen lyen' : 'Aucun lien'}</span>}
                  </td>
                  <td className="p-3.5 font-mono text-[#69736D]">{item.user?.phone || '—'}</td>
                  <td className="p-3.5">{item.relationship || '—'}</td>
                  <td className="p-3.5">
                    <div className="flex flex-wrap gap-1">
                      {item.isPrimary && <span className="rounded bg-[#EAF2EE] px-2 py-1 text-[10px] text-[#0B3D2E]">{ht ? 'Prensipal' : 'Principal'}</span>}
                      {item.isFinancial && <span className="rounded bg-[#F5F0E5] px-2 py-1 text-[10px] text-[#775A16]">{ht ? 'Finansye' : 'Financier'}</span>}
                      {item.emergencyContact && <span className="rounded bg-[#FCEEEE] px-2 py-1 text-[10px] text-[#8A3030]">{ht ? 'Ijans' : 'Urgence'}</span>}
                    </div>
                  </td>
                  <td className="p-3.5">
                    <span className={item.status === 'ACTIVE' ? 'font-semibold text-[#0B3D2E]' : 'font-semibold text-[#9A5A12]'}>{item.activationCode ? (ht ? 'Ap tann aktivasyon' : 'Activation en attente') : item.status === 'ACTIVE' ? (ht ? 'Kont aktif' : 'Compte actif') : (ht ? 'Inaktif' : 'Inactif')}</span>
                    {!item.user?.isActive && <p className="mt-1 text-[10px] text-[#69736D]">{ht ? 'Aksè dezaktive' : 'Accès désactivé'}</p>}
                    {item.activationCode && <p className="mt-1 text-[10px] text-[#69736D]">{ht ? 'Kòd kache · pa aktive' : 'Code masqué · non activé'}</p>}
                  </td>
                  <td className="p-3.5">{canManageGuardians && item.activationCode ? <button type="button" onClick={() => void renewCode(item)} className="rounded-md border border-[#D8DED9] px-2 py-1.5 text-[10px] font-semibold text-[#0B3D2E]">{ht ? 'Renouvle kòd la' : 'Renouveler code'}</button> : '—'}</td>
                </tr>
              ))}
              {filteredGuardians.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-[#69736D]">{loading ? (ht ? 'Ap chaje…' : 'Chargement…') : (ht ? 'Pa gen paran oswa responsab ki koresponn.' : 'Aucun parent ou tuteur correspondant.')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && canCreateGuardians && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="guardian-modal-title">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#E8ECEA] bg-white p-5">
            <div className="flex items-start justify-between gap-4">
              <div><h3 id="guardian-modal-title" className="text-base font-bold">{ht ? 'Kreye yon paran oswa responsab' : 'Créer un parent ou tuteur'}</h3><p className="mt-1 text-xs text-[#69736D]">{ht ? 'Kont lan ap kreye nan etablisman sa a sèlman.' : 'Le compte est créé dans cet établissement uniquement.'}</p></div>
              <button type="button" onClick={() => setModalOpen(false)} aria-label={ht ? 'Fèmen' : 'Fermer'} className="rounded-lg px-2 py-1 text-lg text-[#69736D] hover:bg-[#F7F8F7]">×</button>
            </div>
            <form onSubmit={createGuardian} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold">{ht ? 'Non konplè *' : 'Nom complet *'}
                  <input required maxLength={180} value={form.fullName} onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))} className={inputClass} />
                </label>
                <label className="text-xs font-semibold">{ht ? 'Imèl *' : 'Email *'}
                  <input required type="email" maxLength={254} value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} className={inputClass} />
                </label>
                <label className="text-xs font-semibold">{ht ? 'Telefòn' : 'Téléphone'}
                  <input type="tel" maxLength={40} value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} className={inputClass} />
                </label>
                <label className="text-xs font-semibold">{ht ? 'Relasyon familyal *' : 'Lien de parenté *'}
                  <select required value={form.relationship} onChange={(event) => setForm((current) => ({ ...current, relationship: event.target.value }))} className={inputClass}>
                    <option value="Parent">{ht ? 'Paran' : 'Parent'}</option><option value="Père">{ht ? 'Papa' : 'Père'}</option><option value="Mère">{ht ? 'Manman' : 'Mère'}</option><option value="Tuteur">{ht ? 'Responsab gason' : 'Tuteur'}</option><option value="Tutrice">{ht ? 'Responsab fi' : 'Tutrice'}</option><option value="Autre">{ht ? 'Lòt' : 'Autre'}</option>
                  </select>
                </label>
              </div>
              <fieldset className="rounded-lg border border-[#E8ECEA] p-3">
                <legend className="px-1 text-xs font-bold">{ht ? 'Elèv ki asosye *' : 'Élèves associés *'} ({form.studentIds.length} {ht ? 'chwazi' : 'sélectionné(s)'})</legend>
                <div className="mb-3 flex gap-2"><input value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} placeholder={ht ? 'Non, matikil oswa klas…' : 'Nom, matricule ou classe…'} className="min-w-0 flex-1 rounded-lg border border-[#D8DED9] px-3 py-2 text-xs" /><button type="button" onClick={() => void searchStudentOptions()} className="rounded-lg border border-[#D8DED9] px-3 py-2 text-[11px] font-semibold">{ht ? 'Chèche' : 'Rechercher'}</button></div>
                <div className="max-h-48 space-y-2 overflow-y-auto">
                  {filteredStudents.map((student) => (
                    <label key={student.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-[#F7F8F7]">
                      <input type="checkbox" checked={form.studentIds.includes(student.id)} onChange={() => toggleStudent(student.id)} />
                      <span>{student.firstName} {student.lastName} · {student.matricule}{student.className ? ` · ${student.className}` : ''}</span>
                    </label>
                  ))}
                  {filteredStudents.length === 0 && <p className="text-xs text-[#69736D]">{ht ? 'Pa jwenn elèv nan premye 100 rezilta yo. Enskri oswa chèche elèv la nan jesyon elèv yo.' : 'Aucun élève trouvé dans les 100 premiers résultats chargés. Inscrivez ou recherchez l’élève dans la gestion des élèves.'}</p>}
                </div>
              </fieldset>
              <div className="space-y-2 rounded-lg border border-[#E8ECEA] p-3 text-xs">
                <p className="font-bold">{ht ? 'Responsablite pou elèv ou chwazi yo' : 'Responsabilités pour les élèves sélectionnés'}</p>
                <label className="flex items-center gap-2"><input type="checkbox" checked={form.isPrimary} onChange={(event) => setForm((current) => ({ ...current, isPrimary: event.target.checked }))} /> {ht ? 'Kontak prensipal' : 'Contact principal'}</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={form.isFinancial} onChange={(event) => setForm((current) => ({ ...current, isFinancial: event.target.checked }))} /> {ht ? 'Responsab finansye' : 'Responsable financier'}</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={form.emergencyContact} onChange={(event) => setForm((current) => ({ ...current, emergencyContact: event.target.checked }))} /> {ht ? 'Kontak ijans' : 'Contact d’urgence'}</label>
              </div>
              <div className="flex justify-end gap-2 border-t border-[#E8ECEA] pt-3">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-[#D8DED9] px-4 py-2 text-xs font-semibold">{ht ? 'Anile' : 'Annuler'}</button>
                <button type="submit" disabled={saving || !students.length || !form.studentIds.length} className="rounded-lg bg-[#0B3D2E] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{saving ? (ht ? 'Ap anrejistre…' : 'Enregistrement…') : (ht ? 'Kreye kont lan epi jenere kòd la' : 'Créer le compte et générer le code')}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};

export default GuardiansList;
