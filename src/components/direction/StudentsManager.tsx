import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

type Student = {
  id: string; firstName: string; lastName: string; matricule: string; gender: 'F' | 'M';
  birthDate: string; classId?: string | null; className?: string | null; status: string;
  userId?: string | null; activationCode?: string | null;
};
type SchoolClass = { id: string; name: string; level?: string };
type StudentForm = { firstName: string; lastName: string; gender: 'F' | 'M'; birthDate: string; matricule: string; classId: string };
type StudentPage = { data: Student[]; pagination: { total: number; page: number; limit: number; totalPages: number; hasMore: boolean } };

const formatDateOnly = (value: string) => { const [year, month, day] = String(value).slice(0, 10).split('-'); return year && month && day ? `${day}/${month}/${year}` : '—'; };
const EMPTY_FORM: StudentForm = { firstName: '', lastName: '', gender: 'F', birthDate: '', matricule: '', classId: '' };
const inputClass = 'mt-1 w-full rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-sm outline-none focus:border-[#0B3D2E] focus:ring-2 focus:ring-[#0B3D2E]/10';

export const StudentsManager: React.FC = () => {
  const { showToast } = useToast();
  const { user } = useAuth();
  const { language } = useLanguage();
  const ht = language === 'ht';
  const [permissions, setPermissions] = useState<string[]>([]);
  const [permissionsLoaded, setPermissionsLoaded] = useState(false);
  const canReadStudents = user?.role === 'DIRECTION' || permissions.includes('students.read');
  const canManageStudents = user?.role === 'DIRECTION' || permissions.includes('students.manage');
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<StudentForm>(EMPTY_FORM);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [createdCode, setCreatedCode] = useState<{ code: string; name: string; matricule: string; expiresAt?: string } | null>(null);

  const loadData = async (pageToLoad = page, searchValue = search) => {
    setLoading(true);
    try {
      const query = new URLSearchParams({ page: String(pageToLoad), limit: '50', paginated: 'true' });
      if (searchValue.trim()) query.set('search', searchValue.trim());
      const [studentPage, classRows] = await Promise.all([
        apiFetch<StudentPage>(`/students?${query.toString()}`),
        apiFetch<SchoolClass[]>('/classes?limit=100'),
      ]);
      setStudents(Array.isArray(studentPage?.data) ? studentPage.data : []);
      setTotal(studentPage?.pagination?.total || 0);
      setTotalPages(Math.max(1, studentPage?.pagination?.totalPages || 1));
      setPage(studentPage?.pagination?.page || pageToLoad);
      setClasses(Array.isArray(classRows) ? classRows : []);
    } catch (error: any) {
      showToast(error.message || 'Impossible de charger les élèves et les classes.', 'error');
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

  useEffect(() => {
    if (permissionsLoaded && canReadStudents) void loadData(1, '');
  }, [permissionsLoaded, canReadStudents]);

  const openCreate = () => { setEditingId(null); setForm(EMPTY_FORM); setCreatedCode(null); setModalOpen(true); };
  const openEdit = (student: Student) => {
    setEditingId(student.id);
    setForm({
      firstName: student.firstName, lastName: student.lastName, gender: student.gender,
      birthDate: String(student.birthDate || '').slice(0, 10), matricule: student.matricule,
      classId: student.classId || '',
    });
    setCreatedCode(null);
    setModalOpen(true);
  };

  const saveStudent = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setCreatedCode(null);
    try {
      if (editingId) {
        await apiFetch(`/students/${encodeURIComponent(editingId)}`, {
          method: 'PUT',
          body: JSON.stringify({
            firstName: form.firstName.trim(), lastName: form.lastName.trim(), gender: form.gender,
            birthDate: form.birthDate, classId: form.classId || null,
          }),
        });
        showToast('Dossier élève mis à jour.', 'success');
      } else {
        const result = await apiFetch<{ firstName: string; lastName: string; matricule: string; activationCode: string }>('/students', {
          method: 'POST',
          body: JSON.stringify({
            firstName: form.firstName.trim(), lastName: form.lastName.trim(), gender: form.gender,
            birthDate: form.birthDate, matricule: form.matricule.trim() || undefined, classId: form.classId || undefined,
          }),
        });
        setCreatedCode({ code: result.activationCode, name: result.firstName + ' ' + result.lastName, matricule: result.matricule });
        showToast('Élève inscrit. Le code d’activation est affiché une seule fois.', 'success');
      }
      setForm(EMPTY_FORM);
      setModalOpen(false);
      setEditingId(null);
      await loadData(page, search);
    } catch (error: any) {
      showToast(error.message || 'Impossible d’enregistrer ce dossier élève.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const renewCode = async (student: Student) => {
    try {
      const result = await apiFetch<{ activationCode: string; expiresAt?: string }>(`/students/${encodeURIComponent(student.id)}/activation-code`, { method: 'POST' });
      setCreatedCode({ code: result.activationCode, name: student.firstName + ' ' + student.lastName, matricule: student.matricule, expiresAt: result.expiresAt });
      showToast('Nouveau code créé. L’ancien code non utilisé est révoqué.', 'success');
      await loadData(page, search);
    } catch (error: any) {
      showToast(error.message || 'Impossible de renouveler ce code.', 'error');
    }
  };

  const copyCode = async () => {
    if (!createdCode) return;
    try { await navigator.clipboard.writeText(createdCode.code); showToast('Code copié.', 'success'); }
    catch { showToast('Copie impossible. Recopiez le code affiché.', 'error'); }
  };

  const statusLabel: Record<string, string> = ht ? { ENROLLED: 'Enskri', ACTIVE: 'Aktif', SUSPENDED: 'Sispann', TRANSFERRED: 'Transfere', GRADUATED: 'Gradye', ARCHIVED: 'Achive' } : { ENROLLED: 'Inscrit', ACTIVE: 'Actif', SUSPENDED: 'Suspendu', TRANSFERRED: 'Transféré', GRADUATED: 'Diplômé', ARCHIVED: 'Archivé' };

  const applySearch = (event: React.FormEvent) => {
    event.preventDefault();
    setSearch(searchInput);
    void loadData(1, searchInput);
  };

  if (!permissionsLoaded) return <div className="bg-white border border-[#E8ECEA] p-5 text-sm text-[#69736D]">{ht ? 'Ap chaje otorizasyon yo...' : 'Chargement des autorisations...'}</div>;
  if (!canReadStudents) return <div className="bg-white border border-[#E8ECEA] p-5 text-sm text-[#69736D]">{ht ? 'Kont ou pa gen otorizasyon pou konsilte dosye elèv yo.' : 'Votre compte n’a pas l’autorisation de consulter les dossiers des élèves.'}</div>;

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-[#0A0A0A]">{ht ? 'Jesyon elèv yo' : 'Gestion des élèves'}</h2>
          <p className="text-xs text-[#69736D]">{ht ? 'Enskripsyon, afektasyon, dosye ak aksè pèsonèl ki an sekirite.' : 'Inscriptions, affectations, dossiers et accès individuels sécurisés.'}</p>
        </div>
        {canManageStudents && <button type="button" onClick={openCreate} className="rounded-lg bg-[#0B3D2E] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#092f24]">{ht ? 'Enskri yon elèv' : 'Inscrire un élève'}</button>}
      </div>

      {createdCode && (
        <div className="rounded-xl border border-[#18A66A]/40 bg-[#18A66A]/10 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#0B3D2E]">{ht ? 'Kòd aktivasyon —' : 'Code d’activation —'} {createdCode.name}</p>
              <p className="mt-1 text-[11px] text-[#46534B]">{ht ? 'Matikil :' : 'Matricule :'} {createdCode.matricule}. {ht ? 'Bay kòd la sèlman elèv la oswa responsab legal li.' : 'Transmettez-le uniquement à l’élève ou à son responsable légal.'}</p>
              <p className="mt-2 break-all font-mono text-base font-black tracking-wider text-[#0A0A0A]">{createdCode.code}</p>
              <p className="mt-1 text-[10px] text-[#69736D]">{ht ? 'Kòd la parèt yon sèl fwa. Itilizatè a ap chwazi pwòp modpas li lè li aktive kont lan.' : 'Code affiché une seule fois. L’utilisateur définira son propre mot de passe à l’activation.'}</p>
            </div>
            <button type="button" onClick={copyCode} className="shrink-0 rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-xs font-semibold text-[#0B3D2E]">{ht ? 'Kopye kòd la' : 'Copier le code'}</button>
          </div>
          <button type="button" onClick={() => setCreatedCode(null)} className="mt-3 text-[11px] font-semibold text-[#46534B] underline">{ht ? 'Kache kòd la' : 'Masquer le code'}</button>
        </div>
      )}

      <form onSubmit={applySearch} className="flex flex-col gap-2 sm:flex-row">
        <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder={ht ? 'Non, prenon oswa matikil…' : 'Nom, prénom ou matricule…'} className="w-full max-w-xl rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-sm" />
        <button type="submit" disabled={loading} className="rounded-lg border border-[#D8DED9] bg-white px-4 py-2 text-xs font-semibold disabled:opacity-50">{ht ? 'Chèche' : 'Rechercher'}</button>
        <button type="button" onClick={() => { setSearchInput(''); setSearch(''); void loadData(1, ''); }} disabled={loading} className="rounded-lg px-3 py-2 text-xs font-semibold text-[#69736D] disabled:opacity-50">{ht ? 'Reyajiste' : 'Réinitialiser'}</button>
        <span className="self-center text-[11px] text-[#69736D]">{total} {ht ? 'elèv' : 'élève(s)'}</span>
      </form>

      <div className="overflow-hidden rounded-xl border border-[#E8ECEA] bg-white">
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[850px] text-left text-xs">
            <thead className="border-b border-[#E8ECEA] bg-[#F7F8F7] text-[10px] uppercase tracking-wide text-[#69736D]">
              <tr><th className="p-3">{ht ? 'Elèv' : 'Élève'}</th><th className="p-3">Matikil</th><th className="p-3">{ht ? 'Klas' : 'Classe'}</th><th className="p-3">{ht ? 'Dat nesans' : 'Naissance'}</th><th className="p-3">{ht ? 'Aksè' : 'Accès'}</th><th className="p-3">{ht ? 'Estati' : 'Statut'}</th><th className="p-3">{ht ? 'Aksyon' : 'Actions'}</th></tr>
            </thead>
            <tbody className="divide-y divide-[#E8ECEA]">
              {students.map((student) => (
                <tr key={student.id} className="hover:bg-[#FAFBFA]">
                  <td className="p-3 font-semibold text-[#0A0A0A]">{student.firstName} {student.lastName}</td>
                  <td className="p-3 font-mono text-[#46534B]">{student.matricule}</td>
                  <td className="p-3">{student.className || (ht ? 'Pa gen klas' : 'Non affecté')}</td>
                  <td className="p-3">{student.birthDate ? String(student.birthDate).slice(0, 10).split('-').reverse().join('/') : '—'}</td>
                  <td className="p-3">{student.userId ? <span className="font-semibold text-[#0B3D2E]">{ht ? 'Kont aktive' : 'Compte activé'}</span> : <span className="text-[#9A6415]">{student.activationCode ? (ht ? 'Ap tann aktivasyon' : 'Activation en attente') : (ht ? 'Kòd pou kreye' : 'Code à générer')}</span>}</td>
                  <td className="p-3">{statusLabel[student.status] || student.status}</td>
                  <td className="p-3">
                    {canManageStudents ? <div className="flex items-center gap-2">
                      <button type="button" onClick={() => openEdit(student)} className="rounded-md border border-[#D8DED9] px-2.5 py-1.5 text-[11px] font-semibold hover:bg-[#F7F8F7]">Modifier</button>
                      {!student.userId && <button type="button" onClick={() => void renewCode(student)} className="rounded-md border border-[#D8DED9] px-2.5 py-1.5 text-[11px] font-semibold text-[#0B3D2E] hover:bg-[#F7F8F7]">{student.activationCode ? (ht ? 'Renouvle kòd la' : 'Renouveler code') : (ht ? 'Jenere kòd la' : 'Générer code')}</button>}
                    </div> : <span className="text-[10px] text-[#69736D]">{ht ? 'Konsiltasyon' : 'Consultation'}</span>}
                  </td>
                </tr>
              ))}
              {students.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-[#69736D]">{loading ? (ht ? 'Ap chaje…' : 'Chargement…') : (ht ? 'Pa gen elèv ki koresponn ak rechèch sa a.' : 'Aucun élève ne correspond à cette recherche.')}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="divide-y divide-[#E8EDE9] md:hidden">
          {students.map((student) => (
            <article key={student.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#17251D]">{student.firstName} {student.lastName}</p>
                  <p className="mt-1 font-mono text-xs text-[#69766F]">{student.matricule}</p>
                </div>
                <span className="shrink-0 rounded-full bg-[#EAF7EF] px-2.5 py-1 text-[10px] font-semibold text-[#087C4B]">{statusLabel[student.status] || student.status}</span>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div><dt className="text-[#87928C]">Classe</dt><dd className="mt-1 font-medium text-[#26372E]">{student.className || 'Non affecté'}</dd></div>
                <div><dt className="text-[#87928C]">Accès</dt><dd className="mt-1 font-medium text-[#26372E]">{student.userId ? 'Compte activé' : student.activationCode ? 'Activation en attente' : 'Code à générer'}</dd></div>
              </dl>
              {canManageStudents && <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => openEdit(student)} className="mobile-action flex-1 border border-[#D8DED9] text-xs text-[#26372E]">Modifier</button>
                {!student.userId && <button type="button" onClick={() => void renewCode(student)} className="mobile-action flex-1 border border-[#087C4B] text-xs text-[#087C4B]">{student.activationCode ? 'Renouveler code' : 'Générer code'}</button>}
              </div>}
            </article>
          ))}
          {students.length === 0 && <p className="p-8 text-center text-sm text-[#69766F]">{loading ? 'Chargement…' : 'Aucun élève.'}</p>}
        </div>
        <div className="flex items-center justify-between border-t border-[#E8ECEA] px-4 py-3">
          <span className="text-[11px] text-[#69736D]">{ht ? 'Paj' : 'Page'} {page} {ht ? 'sou' : 'sur'} {totalPages}</span>
          <div className="flex gap-2">
            <button type="button" disabled={loading || page <= 1} onClick={() => void loadData(page - 1, search)} className="rounded-lg border border-[#D8DED9] px-3 py-1.5 text-xs font-semibold disabled:opacity-40">{ht ? 'Anvan' : 'Précédent'}</button>
            <button type="button" disabled={loading || page >= totalPages} onClick={() => void loadData(page + 1, search)} className="rounded-lg border border-[#D8DED9] px-3 py-1.5 text-xs font-semibold disabled:opacity-40">{ht ? 'Apre' : 'Suivant'}</button>
          </div>
        </div>
      </div>

      {modalOpen && canManageStudents && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="student-modal-title">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-[#E8ECEA] bg-white p-5">
            <div className="flex items-start justify-between gap-4">
              <div><h3 id="student-modal-title" className="text-base font-bold">{editingId ? (ht ? 'Modifye dosye elèv la' : 'Modifier le dossier élève') : (ht ? 'Enskri yon elèv' : 'Inscrire un élève')}</h3><p className="mt-1 text-xs text-[#69736D]">{ht ? 'Pa gen okenn enfòmasyon lekòl oswa finans ki envante davans.' : 'Aucune donnée scolaire ou financière n’est préremplie artificiellement.'}</p></div>
              <button type="button" onClick={() => setModalOpen(false)} aria-label={ht ? 'Fèmen' : 'Fermer'} className="rounded-lg px-2 py-1 text-lg text-[#69736D] hover:bg-[#F7F8F7]">×</button>
            </div>
            <form onSubmit={saveStudent} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold">Prénom *
                  <input required maxLength={100} value={form.firstName} onChange={(event) => setForm((current) => ({ ...current, firstName: event.target.value }))} className={inputClass} />
                </label>
                <label className="text-xs font-semibold">Nom *
                  <input required maxLength={100} value={form.lastName} onChange={(event) => setForm((current) => ({ ...current, lastName: event.target.value }))} className={inputClass} />
                </label>
                <label className="text-xs font-semibold">Genre *
                  <select value={form.gender} onChange={(event) => setForm((current) => ({ ...current, gender: event.target.value as 'F' | 'M' }))} className={inputClass}><option value="F">F</option><option value="M">M</option></select>
                </label>
                <label className="text-xs font-semibold">Date de naissance *
                  <input required type="date" value={form.birthDate} onChange={(event) => setForm((current) => ({ ...current, birthDate: event.target.value }))} className={inputClass} />
                </label>
                {!editingId && <label className="text-xs font-semibold">Matricule (facultatif)
                  <input maxLength={80} value={form.matricule} onChange={(event) => setForm((current) => ({ ...current, matricule: event.target.value }))} className={inputClass} />
                </label>}
                <label className="text-xs font-semibold">Classe
                  <select value={form.classId} onChange={(event) => setForm((current) => ({ ...current, classId: event.target.value }))} className={inputClass}>
                    <option value="">Sans affectation</option>
                    {classes.map((schoolClass) => <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.name}{schoolClass.level ? ` — ${schoolClass.level}` : ''}</option>)}
                  </select>
                </label>
              </div>
              <div className="flex justify-end gap-2 border-t border-[#E8ECEA] pt-3">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-[#D8DED9] px-4 py-2 text-xs font-semibold">{ht ? 'Anile' : 'Annuler'}</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-[#0B3D2E] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{saving ? (ht ? 'Ap anrejistre…' : 'Enregistrement…') : editingId ? (ht ? 'Anrejistre chanjman yo' : 'Enregistrer les modifications') : (ht ? 'Kreye epi jenere kòd la' : 'Créer et générer le code')}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};

export default StudentsManager;
