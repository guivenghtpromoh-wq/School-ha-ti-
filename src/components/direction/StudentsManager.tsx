import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { StudentLifecyclePanel } from './StudentLifecyclePanel';

type Student = {
  id: string; firstName: string; lastName: string; matricule: string; gender: 'F' | 'M';
  birthDate: string; classId?: string | null; className?: string | null; status: string;
  userId?: string | null; avatarUrl?: string | null; activationCode?: string | null;
};
type SchoolClass = { id: string; name: string; level?: string };
type StudentForm = { firstName: string; lastName: string; gender: 'F' | 'M'; birthDate: string; matricule: string; classId: string };
type StudentPage = { data: Student[]; pagination: { total: number; page: number; limit: number; totalPages: number; hasMore: boolean } };
type StudentAcademicSummary = {
  student: Student;
  average: number | null;
  averageScale: number;
  missingPublishedAssessments: number;
  publishedAssessments: Array<{ id: string; assessmentTitle: string; assessmentDate: string; score: number | null; maxScore: number; weight: number; subjectName: string; termName: string; status: string }>;
  evaluations: Array<{ id: string; assessmentTitle: string; assessmentDate: string; score: number | null; maxScore: number; weight: number; subjectName: string; termName: string; status: string }>;
};

type StudentDossier = {
  family: Array<{ guardianId: string; relationship: string; isPrimary: boolean; isFinancial: boolean; emergencyContact: boolean; fullName: string; email: string; phone: string }>;
  enrollments: Array<{ id: string; academicYearName: string; className?: string | null; status: string; startDate: string; endDate: string }>;
  classHistory: Array<{ id: string; academicYearName: string; fromClassId?: string | null; toClassId?: string | null; effectiveDate: string; reason: string }>;
  documents: Array<{ id: string; title: string; category: string; createdAt: string }>;
};

const formatDateOnly = (value: string) => { const [year, month, day] = String(value).slice(0, 10).split('-'); return year && month && day ? `${day}/${month}/${year}` : '—'; };
const EMPTY_FORM: StudentForm = { firstName: '', lastName: '', gender: 'F', birthDate: '', matricule: '', classId: '' };
const inputClass = 'mt-1 w-full rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-sm outline-none focus:border-[#0B3D2E] focus:ring-2 focus:ring-[#0B3D2E]/10';

const parseCsvRows = (text: string): string[][] => {
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false;
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delimiter = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' && quoted && text[i + 1] === '"') { cell += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === delimiter && !quoted) { row.push(cell.trim()); cell = ''; }
    else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
  return rows;
};

export const StudentsManager: React.FC = () => {
  const { showToast } = useToast();
  const { user } = useAuth();
  const { language } = useLanguage();
  const ht = language === 'ht';
  const [permissions, setPermissions] = useState<string[]>([]);
  const [permissionsLoaded, setPermissionsLoaded] = useState(false);
  const canReadStudents = user?.role === 'DIRECTION' || permissions.includes('students.read');
  const canManageStudents = permissions.includes('students.manage');
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [studentSummary, setStudentSummary] = useState<StudentAcademicSummary | null>(null);
  const [studentDossier, setStudentDossier] = useState<StudentDossier | null>(null);
  const [familyLinkEditingId, setFamilyLinkEditingId] = useState<string | null>(null);
  const [familyLinkSaving, setFamilyLinkSaving] = useState(false);
  const [familyLinkForm, setFamilyLinkForm] = useState({ relationship: '', isPrimary: false, isFinancial: false, emergencyContact: false });
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<StudentForm>(EMPTY_FORM);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingOriginalClassId, setEditingOriginalClassId] = useState('');
  const [classChangeReason, setClassChangeReason] = useState('');
  const [createdCode, setCreatedCode] = useState<{ code: string; name: string; matricule: string; expiresAt?: string } | null>(null);
  const [bulkRows, setBulkRows] = useState<Array<{ firstName: string; lastName: string; gender: 'M' | 'F'; birthDate: string; classId: string; matricule?: string }>>([]);
  const [bulkFileName, setBulkFileName] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkCodes, setBulkCodes] = useState<Array<{ studentName: string; matricule: string; activationCode: string }>>([]);
  const readBulkFile = async (file?: File) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) { showToast('Importez un CSV UTF-8. Enregistrez votre fichier Excel au format CSV.', 'error'); return; }
    const matrix = parseCsvRows(await file.text());
    if (matrix.length < 2) { showToast('Le fichier ne contient aucune ligne.', 'error'); return; }
    const headers = matrix[0].map((value) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ''));
    const index = (names: string[]) => headers.findIndex((header) => names.includes(header));
    const first = index(['prenom','firstname']), last = index(['nom','lastname']), gender = index(['sexe','gender']);
    const birth = index(['datenaissance','birthdate']), classIndex = index(['classe','classid']), matricule = index(['matricule','studentid']);
    if ([first,last,gender,birth,classIndex].some((value) => value < 0)) { showToast('Colonnes requises : prenom, nom, sexe, date_naissance, classe. matricule est facultatif.', 'error'); return; }
    const parsed = matrix.slice(1).map((cells) => ({
      firstName: cells[first] || '', lastName: cells[last] || '',
      gender: (cells[gender] || '').toUpperCase() as 'M' | 'F',
      birthDate: cells[birth] || '', classId: cells[classIndex] || '',
      ...(matricule >= 0 && cells[matricule] ? { matricule: cells[matricule] } : {}),
    }));
    setBulkRows(parsed); setBulkFileName(file.name); setBulkCodes([]);
  };
  const submitBulkImport = async () => {
    if (!bulkRows.length || bulkBusy) return;
    setBulkBusy(true);
    try {
      const result = await apiFetch<{ imported: number; students: Array<{ studentName: string; matricule: string; activationCode: string }> }>('/students/bulk-import', { method: 'POST', body: JSON.stringify({ rows: bulkRows }) });
      setBulkCodes(result.students || []); setBulkRows([]);
      showToast(result.imported + ' élèves importés. Codes affichés une seule fois.', 'success');
      await loadData(1, '');
    } catch (error: any) { showToast(error.message || 'Importation impossible.', 'error'); }
    finally { setBulkBusy(false); }
  };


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

  const openStudentSummary = async (student: Student) => {
    setStudentSummary(null);
    setStudentDossier(null);
    setSummaryLoading(true);
    try {
      const summary = await apiFetch<StudentAcademicSummary>(`/students/${encodeURIComponent(student.id)}/academic-summary`);
      setStudentSummary(summary);
      if (canManageStudents) {
        try {
          const dossier = await apiFetch<StudentDossier>(`/students/${encodeURIComponent(student.id)}/dossier`);
          setStudentDossier(dossier);
        } catch { setStudentDossier(null); }
      }
    } catch (error: any) {
      showToast(error.message || 'Impossible de charger le dossier académique.', 'error');
    } finally {
      setSummaryLoading(false);
    }
  };

  const saveFamilyLink = async (event: React.FormEvent, guardianId: string) => {
    event.preventDefault();
    if (!studentSummary || familyLinkSaving) return;
    setFamilyLinkSaving(true);
    try {
      await apiFetch(`/students/${encodeURIComponent(studentSummary.student.id)}/guardians/${encodeURIComponent(guardianId)}`, {
        method: 'PUT', body: JSON.stringify(familyLinkForm),
      });
      const dossier = await apiFetch<StudentDossier>(`/students/${encodeURIComponent(studentSummary.student.id)}/dossier`);
      setStudentDossier(dossier);
      setFamilyLinkEditingId(null);
      showToast('Lien familial mis à jour.', 'success');
    } catch (error: any) {
      showToast(error.message || 'Impossible de modifier le lien familial.', 'error');
    } finally { setFamilyLinkSaving(false); }
  };

  const openCreate = () => {
    setEditingId(null); setEditingOriginalClassId(''); setClassChangeReason('');
    setForm(EMPTY_FORM); setCreatedCode(null); setModalOpen(true);
  };
  const openEdit = (student: Student) => {
    setEditingId(student.id);
    setEditingOriginalClassId(student.classId || '');
    setClassChangeReason('');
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
    if (editingId && form.classId !== editingOriginalClassId && classChangeReason.trim().length < 3) {
      showToast('Indiquez un motif d’au moins 3 caractères pour réaffecter cet élève.', 'error');
      return;
    }
    setSaving(true);
    setCreatedCode(null);
    try {
      if (editingId) {
        await apiFetch(`/students/${encodeURIComponent(editingId)}`, {
          method: 'PUT',
          body: JSON.stringify({
            firstName: form.firstName.trim(), lastName: form.lastName.trim(), gender: form.gender,
            birthDate: form.birthDate, classId: form.classId || null,
            ...(form.classId !== editingOriginalClassId ? { classChangeReason: classChangeReason.trim() } : {}),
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
      setEditingOriginalClassId('');
      setClassChangeReason('');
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
        {canManageStudents && <div className="flex flex-wrap gap-2">
          <label className="cursor-pointer rounded-lg border border-[#0B3D2E] px-4 py-2.5 text-xs font-bold text-[#0B3D2E] hover:bg-[#F2F6F3]">Importer CSV<input type="file" accept=".csv,text/csv" className="hidden" onChange={(event) => void readBulkFile(event.target.files?.[0])} /></label>
          <button type="button" onClick={openCreate} className="rounded-lg bg-[#0B3D2E] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#092f24]">{ht ? 'Enskri yon elèv' : 'Inscrire un élève'}</button>
        </div>}
      </div>

      {bulkRows.length > 0 && canManageStudents && (
        <div className="rounded-xl border border-[#D8E1DA] bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold text-[#14251C]">Vérifier l’importation — {bulkFileName}</h3><p className="text-xs text-[#69736D]">{bulkRows.length} ligne(s), maximum 500 par importation.</p></div><button type="button" onClick={() => setBulkRows([])} className="text-xs font-semibold text-[#69736D]">Annuler</button></div>
          <p className="text-xs text-[#69736D]">Colonnes : prenom, nom, sexe (M/F), date_naissance (AAAA-MM-JJ), classe (identifiant), matricule (facultatif).</p>
          <div className="max-h-56 overflow-auto rounded-lg border border-[#E8ECEA]"><table className="w-full text-left text-xs"><thead className="sticky top-0 bg-[#F4F7F4]"><tr><th className="p-2">Élève</th><th className="p-2">Sexe</th><th className="p-2">Naissance</th><th className="p-2">Classe (ID)</th></tr></thead><tbody>{bulkRows.slice(0,50).map((row,index)=><tr key={index} className="border-t border-[#EDF1ED]"><td className="p-2">{row.firstName} {row.lastName}</td><td className="p-2">{row.gender}</td><td className="p-2">{row.birthDate}</td><td className="p-2">{row.classId}</td></tr>)}</tbody></table></div>
          {bulkRows.length > 50 && <p className="text-xs text-[#69736D]">Aperçu des 50 premières lignes.</p>}
          <button type="button" onClick={() => void submitBulkImport()} disabled={bulkBusy || bulkRows.length > 500} className="min-h-11 rounded-lg bg-[#0B3D2E] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{bulkBusy ? 'Importation…' : 'Valider et importer ' + bulkRows.length + ' élèves'}</button>
        </div>
      )}
      {bulkCodes.length > 0 && (
        <div className="rounded-xl border border-[#D8E1DA] bg-white p-4 space-y-2"><h3 className="text-sm font-bold text-[#14251C]">Codes d’activation — affichés une seule fois</h3><p className="text-xs text-[#69736D]">Conservez ces codes de manière sécurisée et remettez-les individuellement aux familles.</p><div className="max-h-64 overflow-auto"><table className="w-full text-left text-xs"><thead><tr><th className="p-2">Élève</th><th className="p-2">Matricule</th><th className="p-2">Code temporaire</th></tr></thead><tbody>{bulkCodes.map((item)=><tr key={item.matricule} className="border-t border-[#EDF1ED]"><td className="p-2">{item.studentName}</td><td className="p-2 font-mono">{item.matricule}</td><td className="p-2 font-mono font-bold">{item.activationCode}</td></tr>)}</tbody></table></div><button type="button" onClick={() => setBulkCodes([])} className="text-xs font-semibold text-[#69736D]">Masquer les codes</button></div>
      )}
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
                  <td className="p-3"><div className="flex items-center gap-2.5">{student.avatarUrl ? <img src={student.avatarUrl} alt="" className="h-9 w-9 rounded-full border border-[#E8ECEA] object-cover" loading="lazy" /> : <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E8ECEA] bg-[#EAF0EB] text-xs font-bold text-[#315C43]">{student.firstName?.[0]}{student.lastName?.[0]}</span>}<span className="font-semibold text-[#0A0A0A]">{student.firstName} {student.lastName}</span></div></td>
                  <td className="p-3 font-mono text-[#46534B]">{student.matricule}</td>
                  <td className="p-3">{student.className || (ht ? 'Pa gen klas' : 'Non affecté')}</td>
                  <td className="p-3">{student.birthDate ? String(student.birthDate).slice(0, 10).split('-').reverse().join('/') : '—'}</td>
                  <td className="p-3">{student.userId ? <span className="font-semibold text-[#0B3D2E]">{ht ? 'Kont aktive' : 'Compte activé'}</span> : <span className="text-[#9A6415]">{student.activationCode ? (ht ? 'Ap tann aktivasyon' : 'Activation en attente') : (ht ? 'Kòd pou kreye' : 'Code à générer')}</span>}</td>
                  <td className="p-3">{statusLabel[student.status] || student.status}</td>
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => void openStudentSummary(student)} className="rounded-md border border-[#0B3D2E] px-2.5 py-1.5 text-[11px] font-semibold text-[#0B3D2E] hover:bg-[#F0F6F1]">Voir la fiche</button>
                      {canManageStudents && <button type="button" onClick={() => openEdit(student)} className="rounded-md border border-[#D8DED9] px-2.5 py-1.5 text-[11px] font-semibold hover:bg-[#F7F8F7]">Modifier</button>}
                      {canManageStudents && !student.userId && <button type="button" onClick={() => void renewCode(student)} className="rounded-md border border-[#D8DED9] px-2.5 py-1.5 text-[11px] font-semibold text-[#0B3D2E] hover:bg-[#F7F8F7]">{student.activationCode ? (ht ? 'Renouvle kòd la' : 'Renouveler code') : (ht ? 'Jenere kòd la' : 'Générer code')}</button>}
                    </div>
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
                <div className="flex min-w-0 items-center gap-2.5">
                  {student.avatarUrl ? <img src={student.avatarUrl} alt="" className="h-10 w-10 shrink-0 rounded-full border border-[#E8ECEA] object-cover" loading="lazy" /> : <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E8ECEA] bg-[#EAF0EB] text-xs font-bold text-[#315C43]">{student.firstName?.[0]}{student.lastName?.[0]}</span>}
                  <div className="min-w-0"><p className="truncate text-sm font-semibold text-[#17251D]">{student.firstName} {student.lastName}</p>
                  <p className="mt-1 font-mono text-xs text-[#69766F]">{student.matricule}</p></div>
                </div>
                <span className="shrink-0 rounded-full bg-[#EAF7EF] px-2.5 py-1 text-[10px] font-semibold text-[#087C4B]">{statusLabel[student.status] || student.status}</span>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div><dt className="text-[#87928C]">Classe</dt><dd className="mt-1 font-medium text-[#26372E]">{student.className || 'Non affecté'}</dd></div>
                <div><dt className="text-[#87928C]">Accès</dt><dd className="mt-1 font-medium text-[#26372E]">{student.userId ? 'Compte activé' : student.activationCode ? 'Activation en attente' : 'Code à générer'}</dd></div>
              </dl>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void openStudentSummary(student)} className="mobile-action flex-1 border border-[#0B3D2E] text-xs text-[#0B3D2E]">Voir la fiche</button>
                {canManageStudents && <button type="button" onClick={() => openEdit(student)} className="mobile-action flex-1 border border-[#D8DED9] text-xs text-[#26372E]">Modifier</button>}
                {canManageStudents && !student.userId && <button type="button" onClick={() => void renewCode(student)} className="mobile-action flex-1 border border-[#087C4B] text-xs text-[#087C4B]">{student.activationCode ? 'Renouveler code' : 'Générer code'}</button>}
              </div>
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

      {(summaryLoading || studentSummary) && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-3 sm:p-5" role="dialog" aria-modal="true" aria-labelledby="student-summary-title">
          <section className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E3EAE5] bg-white p-4 shadow-xl sm:p-6">
            <header className="flex items-start justify-between gap-4">
              <div><p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0B3D2E]">Dossier scolaire</p><h2 id="student-summary-title" className="mt-1 text-xl font-bold text-[#14251C]">Fiche de l’élève</h2></div>
              <button type="button" onClick={() => { setStudentSummary(null); setStudentDossier(null); }} aria-label="Fermer" className="rounded-lg border border-[#D8DED9] px-3 py-2 text-sm">Fermer</button>
            </header>
            {summaryLoading ? <p className="py-12 text-center text-sm text-[#69736D]">Chargement du dossier…</p> : studentSummary && <>
              <div className="mt-5 flex flex-col gap-4 rounded-xl border border-[#E3EAE5] bg-[#F8FAF8] p-4 sm:flex-row sm:items-center">
                {studentSummary.student.avatarUrl ? <img src={studentSummary.student.avatarUrl} alt="" className="h-20 w-20 rounded-full border border-[#D8E2DC] object-cover" /> : <span className="flex h-20 w-20 items-center justify-center rounded-full bg-[#EAF0EB] text-xl font-bold text-[#315C43]">{studentSummary.student.firstName?.[0]}{studentSummary.student.lastName?.[0]}</span>}
                <div className="min-w-0 flex-1"><h3 className="text-lg font-bold text-[#14251C]">{studentSummary.student.firstName} {studentSummary.student.lastName}</h3><p className="mt-1 font-mono text-xs text-[#69736D]">{studentSummary.student.matricule}</p><div className="mt-2 flex flex-wrap gap-2"><span className="rounded-full bg-[#EAF7EF] px-2.5 py-1 text-[11px] font-semibold text-[#087C4B]">{statusLabel[studentSummary.student.status] || studentSummary.student.status}</span><span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#46534B]">{studentSummary.student.className || 'Classe non affectée'}</span></div></div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-[#E3EAE5] p-3"><p className="text-[11px] text-[#69736D]">Date de naissance</p><p className="mt-1 text-sm font-semibold text-[#14251C]">{formatDateOnly(studentSummary.student.birthDate)}</p></div>
                <div className="rounded-lg border border-[#E3EAE5] p-3"><p className="text-[11px] text-[#69736D]">Matricule</p><p className="mt-1 break-all font-mono text-sm font-semibold text-[#14251C]">{studentSummary.student.matricule}</p></div>
                <div className="col-span-2 rounded-lg border border-[#E3EAE5] p-3 sm:col-span-1"><p className="text-[11px] text-[#69736D]">Moyenne publiée</p>{studentSummary.average === null ? <span className="mt-1 inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">{studentSummary.missingPublishedAssessments ? `Incomplète · ${studentSummary.missingPublishedAssessments} note(s) manquante(s)` : 'Non disponible'}</span> : <span className="mt-1 inline-flex rounded-full bg-[#EAF7EF] px-2.5 py-1 text-sm font-bold text-[#087C4B]">{studentSummary.average.toFixed(2)} / {studentSummary.averageScale}</span>}</div>
              </div>
              {studentDossier && <section className="mt-5 space-y-4">
                <div><h3 className="text-sm font-bold text-[#14251C]">Responsables légaux</h3>
                  {studentDossier.family.length ? <div className="mt-2 space-y-2">{studentDossier.family.map((item) => <article key={item.guardianId} className="rounded-lg border border-[#E3EAE5] p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-semibold text-[#14251C]">{item.fullName} · {item.relationship}</p><p className="mt-1 text-xs text-[#69736D]">{item.email} · {item.phone || 'Téléphone non renseigné'}</p><p className="mt-1 text-[11px] text-[#69736D]">{[item.isPrimary ? 'Responsable principal' : '', item.isFinancial ? 'Contact financier' : '', item.emergencyContact ? 'Contact d’urgence' : ''].filter(Boolean).join(' · ') || 'Aucun rôle de contact défini'}</p></div>{canManageStudents && <button type="button" onClick={() => { setFamilyLinkEditingId(item.guardianId); setFamilyLinkForm({ relationship: item.relationship, isPrimary: item.isPrimary, isFinancial: item.isFinancial, emergencyContact: item.emergencyContact }); }} className="rounded-md border border-[#D8DED9] px-2.5 py-1.5 text-[11px] font-semibold text-[#0B3D2E]">Modifier le lien</button>}</div>{familyLinkEditingId === item.guardianId && <form onSubmit={(event) => void saveFamilyLink(event, item.guardianId)} className="mt-3 grid grid-cols-1 gap-2 border-t border-[#E8ECEA] pt-3 sm:grid-cols-2"><label className="text-xs font-semibold sm:col-span-2">Lien familial<input required minLength={2} maxLength={40} value={familyLinkForm.relationship} onChange={(event) => setFamilyLinkForm((current) => ({ ...current, relationship: event.target.value }))} className={inputClass} /></label><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={familyLinkForm.isPrimary} onChange={(event) => setFamilyLinkForm((current) => ({ ...current, isPrimary: event.target.checked }))} />Responsable principal</label><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={familyLinkForm.isFinancial} onChange={(event) => setFamilyLinkForm((current) => ({ ...current, isFinancial: event.target.checked }))} />Contact financier</label><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={familyLinkForm.emergencyContact} onChange={(event) => setFamilyLinkForm((current) => ({ ...current, emergencyContact: event.target.checked }))} />Contact d’urgence</label><div className="flex justify-end gap-2 sm:col-span-2"><button type="button" onClick={() => setFamilyLinkEditingId(null)} className="rounded-md border border-[#D8DED9] px-3 py-2 text-xs">Annuler</button><button type="submit" disabled={familyLinkSaving} className="rounded-md bg-[#0B3D2E] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{familyLinkSaving ? 'Enregistrement…' : 'Enregistrer'}</button></div></form>}</article>)}</div> : <p className="mt-2 text-xs text-[#69736D]">Aucun responsable associé.</p>}
                </div>
                <div><h3 className="text-sm font-bold text-[#14251C]">Inscriptions annuelles et affectations</h3>
                  {studentDossier.enrollments.length ? <div className="mt-2 space-y-2">{studentDossier.enrollments.map((item) => <article key={item.id} className="rounded-lg border border-[#E3EAE5] p-3"><p className="text-sm font-semibold text-[#14251C]">{item.academicYearName} · {item.className || 'Classe non affectée'}</p><p className="mt-1 text-xs text-[#69736D]">{item.status} · Du {formatDateOnly(item.startDate)}{item.endDate ? ` au ${formatDateOnly(item.endDate)}` : ''}</p></article>)}</div> : <p className="mt-2 text-xs text-[#69736D]">Aucune inscription annuelle historisée pour le moment.</p>}
                  {studentDossier.classHistory.length > 0 && <ol className="mt-2 space-y-2 border-l-2 border-[#DCE8DF] pl-3">{studentDossier.classHistory.map((item) => <li key={item.id} className="text-xs text-[#46534B]"><strong>{formatDateOnly(item.effectiveDate)}</strong> · {item.fromClassId || 'Sans classe'} → {item.toClassId || 'Sans classe'}<p className="mt-1 text-[#69736D]">{item.reason}</p></li>)}</ol>}
                </div>
                <div><h3 className="text-sm font-bold text-[#14251C]">Documents du dossier</h3>
                  {studentDossier.documents.length ? <ul className="mt-2 space-y-1">{studentDossier.documents.map((item) => <li key={item.id} className="flex justify-between gap-3 rounded-lg border border-[#E3EAE5] p-2 text-xs"><span className="font-medium text-[#14251C]">{item.title} · {item.category}</span><span className="shrink-0 text-[#69736D]">{formatDateOnly(item.createdAt)}</span></li>)}</ul> : <p className="mt-2 text-xs text-[#69736D]">Aucun document enregistré.</p>}
                </div>
              </section>}
              {studentSummary && canManageStudents && <StudentLifecyclePanel studentId={studentSummary.student.id} status={studentSummary.student.status} onUpdated={(status) => { setStudentSummary(current => current ? { ...current, student: { ...current.student, status } } : current); setStudents(current => current.map(item => item.id === studentSummary.student.id ? { ...item, status } : item)); }} />}
              <section className="mt-5"><div className="flex items-center justify-between gap-3"><h3 className="text-sm font-bold text-[#14251C]">Évaluations et publication</h3><span className="rounded-full bg-[#EEF2EF] px-2.5 py-1 text-[11px] font-semibold text-[#46534B]">{studentSummary.evaluations.length} évaluation(s)</span></div>
                {studentSummary.evaluations.length ? <div className="mt-3 space-y-2">{studentSummary.evaluations.map(item => {
                  const statusLabels: Record<string, string> = { DRAFT: 'Brouillon', SUBMITTED: 'Soumise', APPROVED: 'Approuvée', PUBLISHED: 'Publiée', LOCKED: 'Verrouillée' };
                  const statusClass = item.status === 'SUBMITTED' ? 'bg-amber-100 text-amber-800' : item.status === 'APPROVED' ? 'bg-blue-100 text-blue-800' : item.status === 'PUBLISHED' ? 'bg-emerald-100 text-emerald-800' : item.status === 'LOCKED' ? 'bg-slate-200 text-slate-700' : 'bg-slate-100 text-slate-700';
                  return <article key={item.id} className="flex flex-col gap-2 rounded-lg border border-[#E3EAE5] p-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="text-sm font-semibold text-[#14251C]">{item.subjectName} · {item.assessmentTitle}</p><p className="mt-1 text-xs text-[#69736D]">{item.termName} · {formatDateOnly(item.assessmentDate)} · Coefficient {item.weight}</p></div><div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusClass}`}>{statusLabels[item.status] || item.status}</span>{item.score === null || item.score === undefined ? <span className="rounded-full bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">{item.status === 'DRAFT' ? 'À saisir' : 'Note manquante'}</span> : <strong className="whitespace-nowrap text-sm tabular-nums text-[#14251C]">{Number(item.score).toFixed(2)} / {Number(item.maxScore).toFixed(2)}</strong>}</div></article>;
                })}</div> : <p className="mt-3 rounded-lg border border-dashed border-[#D8E2DC] p-6 text-center text-sm text-[#69736D]">Aucune évaluation enregistrée pour cet élève.</p>}
              </section>
            </>}
          </section>
        </div>
      )}

      {modalOpen && canManageStudents && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="student-modal-title">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-[#E8ECEA] bg-white p-5">
            <div className="flex items-start justify-between gap-4">
              <div><h3 id="student-modal-title" className="text-base font-bold">{editingId ? (ht ? 'Modifye dosye elèv la' : 'Modifier le dossier élève') : (ht ? 'Enskri yon elèv' : 'Inscrire un élève')}</h3><p className="mt-1 text-xs text-[#69736D]">{ht ? 'Pa gen okenn enfòmasyon lekòl oswa finans ki envante davans.' : 'Aucune donnée scolaire ou financière n’est préremplie artificiellement.'}</p></div>
              <button type="button" onClick={() => setModalOpen(false)} aria-label={ht ? 'Fèmen' : 'Fermer'} className="rounded-lg px-2 py-1 text-lg text-[#69736D] hover:bg-[#F7F8F7]">×</button>
            </div>
            <form onSubmit={saveStudent} className="mt-5 space-y-5">
              <fieldset className="space-y-3">
                <legend className="text-xs font-bold uppercase tracking-[0.12em] text-[#315C43]">{ht ? 'Idantite ak eta sivil' : 'Identité et état civil'}</legend>
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E3EAE5] bg-[#FAFBFA] p-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold">{ht ? 'Prenon *' : 'Prénom *'}
                    <input required maxLength={100} autoComplete="given-name" value={form.firstName} onChange={(event) => setForm((current) => ({ ...current, firstName: event.target.value }))} className={inputClass} />
                  </label>
                  <label className="text-xs font-semibold">{ht ? 'Siyati *' : 'Nom *'}
                    <input required maxLength={100} autoComplete="family-name" value={form.lastName} onChange={(event) => setForm((current) => ({ ...current, lastName: event.target.value }))} className={inputClass} />
                  </label>
                  <label className="text-xs font-semibold">{ht ? 'Sèks *' : 'Genre *'}
                    <select value={form.gender} onChange={(event) => setForm((current) => ({ ...current, gender: event.target.value as 'F' | 'M' }))} className={inputClass}><option value="F">{ht ? 'Fi' : 'Féminin'}</option><option value="M">{ht ? 'Gason' : 'Masculin'}</option></select>
                  </label>
                  <label className="text-xs font-semibold">{ht ? 'Dat nesans *' : 'Date de naissance *'}
                    <input required type="date" max={new Date().toISOString().slice(0, 10)} value={form.birthDate} onChange={(event) => setForm((current) => ({ ...current, birthDate: event.target.value }))} className={inputClass} />
                  </label>
                </div>
              </fieldset>
              <fieldset className="space-y-3">
                <legend className="text-xs font-bold uppercase tracking-[0.12em] text-[#315C43]">{ht ? 'Enskripsyon nan lekòl' : 'Inscription scolaire'}</legend>
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E3EAE5] bg-[#FAFBFA] p-3 sm:grid-cols-2">
                  {!editingId && <label className="text-xs font-semibold">{ht ? 'Matrikil (opsyonèl)' : 'Matricule (facultatif)'}
                    <input maxLength={80} autoComplete="off" value={form.matricule} onChange={(event) => setForm((current) => ({ ...current, matricule: event.target.value }))} placeholder={ht ? 'Li ap jenere otomatikman si li vid' : 'Attribué automatiquement si vide'} className={inputClass} />
                  </label>}
                  <label className="text-xs font-semibold">{ht ? 'Klas' : 'Classe d’affectation'}
                    <select value={form.classId} onChange={(event) => setForm((current) => ({ ...current, classId: event.target.value }))} className={inputClass}>
                      <option value="">{ht ? 'Pa gen klas pou kounye a' : 'En attente d’affectation'}</option>
                      {classes.map((schoolClass) => <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.name}{schoolClass.level ? ` — ${schoolClass.level}` : ''}</option>)}
                    </select>
                  </label>
                  {editingId && form.classId !== editingOriginalClassId && <label className="text-xs font-semibold sm:col-span-2">{ht ? 'Rezon chanjman klas la *' : 'Motif de réaffectation *'}
                    <textarea required minLength={3} maxLength={500} rows={3} value={classChangeReason} onChange={(event) => setClassChangeReason(event.target.value)} placeholder={ht ? 'Eksplike rezon chanjman an…' : 'Expliquez la raison du changement de classe…'} className={inputClass} />
                  </label>}
                </div>
              </fieldset>
              <div className="flex items-start gap-3 rounded-xl border border-[#DCE8DF] bg-[#F3F8F4] p-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#315C43]"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h3l1.5-2h7L17 7h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.2"/></svg></span>
                <div><p className="text-xs font-semibold text-[#26372E]">{ht ? 'Foto pwofil elèv la' : 'Photo de profil de l’élève'}</p><p className="mt-1 text-[11px] leading-5 text-[#69736D]">{ht ? 'Apre kont li aktive, elèv la ap kapab ajoute foto li nan paramèt kont li. Foto a ap parèt otomatikman nan lis yo, prezans yo, nòt yo ak dosye Direksyon an.' : 'Après l’activation de son compte, l’élève pourra ajouter sa photo depuis ses paramètres. Elle apparaîtra automatiquement dans les listes, les présences, les notes et son dossier à la Direction.'}</p></div>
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
