import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
import { SCHOOL_DOCUMENT_ACCEPT, validateSchoolDocumentSelection } from '../../utils/schoolDocumentUpload';

type SchoolDocument = {
  id: string;
  title: string;
  category: string;
  fileUrl: string;
  studentId: string | null;
  createdAt: string;
  uploaderName: string;
  uploaderRole: string;
};

type StudentOption = {
  id: string;
  firstName: string;
  lastName: string;
  matricule: string;
};

const CATEGORIES = [
  { value: 'ADMINISTRATIVE', label: 'Administratif' },
  { value: 'ACADEMIC', label: 'Pédagogique' },
  { value: 'STUDENT_RECORD', label: 'Dossier élève' },
  { value: 'CERTIFICATE', label: 'Certificats et attestations' },
  { value: 'POLICY', label: 'Règlements et politiques' },
  { value: 'OTHER', label: 'Autre' },
];

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      if (comma < 0) return reject(new Error('Format du fichier illisible.'));
      resolve(result.slice(comma + 1));
    };
    reader.readAsDataURL(file);
  });
}

export const DocumentsManager: React.FC = () => {
  const { user } = useAuth();
  const { language } = useLanguage();
  const ht = language === 'ht';
  const categories = ht ? [
    { value: 'ADMINISTRATIVE', label: 'Administratif' },
    { value: 'ACADEMIC', label: 'Pedagojik' },
    { value: 'STUDENT_RECORD', label: 'Dosye elèv' },
    { value: 'CERTIFICATE', label: 'Sètifika ak atestasyon' },
    { value: 'POLICY', label: 'Règleman ak politik' },
    { value: 'OTHER', label: 'Lòt' },
  ] : CATEGORIES;
  const { showToast } = useToast();
  const [documents, setDocuments] = useState<SchoolDocument[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [permissionsLoaded, setPermissionsLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('ADMINISTRATIVE');
  const [studentId, setStudentId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<'empty' | 'too_large' | 'unsupported_type' | null>(null);

  const canRead = user?.role === 'DIRECTION' || permissions.includes('documents.read');
  const canManage = user?.role === 'DIRECTION' || permissions.includes('documents.manage');

  const loadDocuments = useCallback(async () => {
    if (!canRead) {
      setDocuments([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (categoryFilter) params.set('category', categoryFilter);
      const query = params.toString();
      const data = await apiFetch<SchoolDocument[]>(`/documents${query ? `?${query}` : ''}`);
      setDocuments(Array.isArray(data) ? data : []);
    } catch (error: any) {
      setDocuments([]);
      showToast(error?.message || (ht ? 'Li pa posib pou chaje dokiman yo.' : 'Impossible de charger les documents.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [canRead, categoryFilter, search, showToast, ht]);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ permissions: string[] }>('/auth/permissions')
      .then((data) => { if (!cancelled) setPermissions(Array.isArray(data.permissions) ? data.permissions : []); })
      .catch(() => { if (!cancelled) setPermissions([]); })
      .finally(() => { if (!cancelled) setPermissionsLoaded(true); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!permissionsLoaded || !canRead) return;
    loadDocuments();
  }, [permissionsLoaded, canRead, loadDocuments]);

  useEffect(() => {
    if (!canManage) return;
    apiFetch<StudentOption[]>('/students')
      .then((data) => setStudents(Array.isArray(data) ? data : []))
      .catch(() => setStudents([]));
  }, [canManage]);

  const visibleDocuments = useMemo(() => documents, [documents]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManage) {
      showToast(ht ? 'Kont ou pa gen dwa voye dokiman.' : 'Votre compte ne possède pas le droit de téléverser des documents.', 'error');
      return;
    }
    if (!title.trim() || !file) {
      showToast(ht ? 'Antre yon tit epi chwazi yon fichye.' : 'Indiquez un titre et sélectionnez un fichier.', 'error');
      return;
    }
    const selectionError = validateSchoolDocumentSelection(file);
    if (selectionError) {
      setFileError(selectionError);
      return;
    }
    setUploading(true);
    try {
      const fileData = await readFileAsBase64(file);
      await apiFetch('/documents', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          category,
          fileData,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          ...(studentId ? { studentId } : {}),
        }),
      });
      setTitle('');
      setCategory('ADMINISTRATIVE');
      setStudentId('');
      setFile(null);
      setFileError(null);
      const input = document.getElementById('school-document-file') as HTMLInputElement | null;
      if (input) input.value = '';
      showToast(ht ? 'Dokiman an voye epi anrejistre.' : 'Document téléversé et enregistré.', 'success');
      await loadDocuments();
    } catch (error: any) {
      showToast(error?.message || (ht ? 'Voye dokiman an echwe.' : 'Le téléversement du document a échoué.'), 'error');
    } finally {
      setUploading(false);
    }
  };

  if (!permissionsLoaded) {
    return <div className="bg-white border border-[#E8ECEA] p-5 text-sm text-[#69736D]">{ht ? 'Chajman otorizasyon yo...' : 'Chargement des autorisations...'}</div>;
  }
  if (!canRead) {
    return <div className="bg-white border border-[#E8ECEA] p-5 text-sm text-[#69736D]">{ht ? 'Kont ou pa gen otorizasyon pou konsilte dokiman yo. Kontakte Direksyon an pou jwenn aksè.' : 'Votre compte n’a pas l’autorisation de consulter les documents. Contactez la Direction pour obtenir cet accès.'}</div>;
  }

  return (
    <div className="n10-screen space-y-5">
      <header>
        <h2 className="text-base font-bold text-[#14231D]">{ht ? 'Dokiman lekòl' : 'Documents scolaires'}</h2>
        <p className="text-xs text-[#69736D] mt-1">{ht ? 'Rasanble dokiman administratif, pedagojik, sètifika ak dosye elèv etablisman an.' : 'Centralisez les documents administratifs, pédagogiques, certificats et dossiers des élèves de votre établissement.'}</p>
      </header>

      {canManage && (
        <form onSubmit={submit} className="bg-white border border-[#E8ECEA] p-4 md:p-5 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-[#14231D]">{ht ? 'Ajoute yon dokiman' : 'Ajouter un document'}</h3>
            <p className="text-[11px] text-[#69736D] mt-1">{ht ? 'Sèvè a verifye fichye yo anvan li estoke yo.' : 'Les fichiers sont contrôlés côté serveur avant leur stockage.'}</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[#46534B]">{ht ? 'Tit dokiman an' : 'Titre du document'}</span>
              <input required maxLength={180} value={title} onChange={(e) => setTitle(e.target.value)} className="min-h-11 w-full rounded-lg px-3 py-2.5 text-sm border border-[#E8ECEA] outline-none focus:border-[#18A66A]" placeholder={ht ? 'Egzanp: Règleman entèn' : 'Ex. Règlement intérieur'} />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[#46534B]">{ht ? 'Kategori' : 'Catégorie'}</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="min-h-11 w-full rounded-lg px-3 py-2.5 text-sm border border-[#E8ECEA] bg-white outline-none focus:border-[#18A66A]">
                {categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[#46534B]">{ht ? 'Mare ak yon elèv (si ou vle)' : 'Associer à un élève (facultatif)'}</span>
              <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="w-full px-3 py-2 border border-[#E8ECEA] bg-white text-xs outline-none focus:border-[#18A66A]">
                <option value="">{ht ? 'Dokiman jeneral lekòl la' : 'Document général de l’établissement'}</option>
                {students.map((student) => <option key={student.id} value={student.id}>{student.lastName} {student.firstName} — {student.matricule}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-semibold text-[#46534B]">{ht ? 'Fichye' : 'Fichier'}</span>
              <input
                id="school-document-file"
                required
                type="file"
                accept={SCHOOL_DOCUMENT_ACCEPT}
                aria-describedby="school-document-file-help"
                onChange={(event) => {
                  const selected = event.currentTarget.files?.[0] || null;
                  const error = selected ? validateSchoolDocumentSelection(selected) : null;
                  setFileError(error);
                  setFile(error ? null : selected);
                  if (error) event.currentTarget.value = '';
                }}
                className="min-h-12 w-full rounded-lg px-3 py-2.5 text-sm border border-[#E8ECEA] bg-white"
              />
              <p id="school-document-file-help" className="text-xs text-[#69736D]">
                {ht ? '2 Mo maksimòm pou voye dokiman sa a. PDF, imaj, Word, Excel, TXT ak CSV.' : '2 Mo maximum pour ce parcours. PDF, images, Word, Excel, TXT et CSV.'}
              </p>
              {fileError && (
                <p role="alert" aria-live="polite" className="text-xs font-medium text-red-700">
                  {fileError === 'empty'
                    ? (ht ? 'Fichye a vid.' : 'Le fichier est vide.')
                    : fileError === 'too_large'
                      ? (ht ? 'Fichye a depase limit 2 Mo pou telechajman sa a.' : 'Le fichier dépasse la limite de 2 Mo pour ce parcours de téléversement.')
                      : (ht ? 'Kalite fichye sa a pa aksepte.' : 'Ce type de fichier n’est pas accepté.')}
                </p>
              )}
            </label>
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={uploading} className="min-h-11 w-full px-4 py-2.5 bg-[#14231D] text-sm font-semibold text-white disabled:opacity-50 sm:w-auto">{uploading ? (ht ? 'Ap voye fichye a...' : 'Téléversement...') : (ht ? 'Voye dokiman an' : 'Téléverser le document')}</button>
          </div>
        </form>
      )}

      <section className="bg-white border border-[#E8ECEA] p-4 md:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <input aria-label={ht ? 'Chèche yon dokiman' : 'Rechercher un document'} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={ht ? 'Chèche yon dokiman...' : 'Rechercher un document...'} className="min-h-11 min-w-0 flex-1 rounded-lg px-3 py-2.5 text-sm border border-[#E8ECEA] outline-none focus:border-[#18A66A]" />
          <select aria-label={ht ? 'Filtre selon kategori dokiman' : 'Filtrer par catégorie de document'} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="min-h-11 w-full rounded-lg px-3 py-2.5 text-sm border border-[#E8ECEA] bg-white sm:w-56">
            <option value="">{ht ? 'Tout kategori yo' : 'Toutes les catégories'}</option>
            {categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
          <button type="button" onClick={loadDocuments} disabled={loading} className="min-h-11 px-4 py-2.5 border border-[#E8ECEA] text-sm font-semibold">{ht ? 'Mete ajou' : 'Actualiser'}</button>
        </div>

        <div className="divide-y divide-[#E8ECEA]">
          {visibleDocuments.map((doc) => (
            <div key={doc.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#14231D] break-words">{doc.title}</div>
                <div className="text-[10px] text-[#69736D] mt-1">{categories.find((item) => item.value === doc.category)?.label || doc.category} · {doc.uploaderName} · {new Date(doc.createdAt).toLocaleDateString(ht ? 'ht-HT' : 'fr-FR')}</div>
              </div>
              <a
                href={doc.fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={ht ? `Louvri dokiman ${doc.title} nan yon nouvo onglet` : `Ouvrir le document ${doc.title} dans un nouvel onglet`}
                className="flex min-h-12 shrink-0 items-center px-3 py-2 border border-[#DCE5DF] text-[#14231D] text-[11px] font-semibold"
              >
                {ht ? 'Louvri dokiman an' : 'Ouvrir le document'}
              </a>
            </div>
          ))}
          {!visibleDocuments.length && <div className="py-10 text-center text-xs text-[#69736D]">{loading ? (ht ? 'Ap chaje...' : 'Chargement...') : (ht ? 'Pa gen dokiman ki anrejistre.' : 'Aucun document enregistré.')}</div>}
        </div>
        <div className="text-[10px] text-[#69736D]">{visibleDocuments.length} {ht ? 'dokiman afiche.' : 'document(s) affiché(s).'}</div>
      </section>
    </div>
  );
};

export default DocumentsManager;
