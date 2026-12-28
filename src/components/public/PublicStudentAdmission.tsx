import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { ArrowLeft, ClipboardCheck, FileText, Search, ShieldCheck } from 'lucide-react';

type AdmissionResult = {
  admissionId: string;
  trackingCode: string;
  submittedAt: string;
  message: string;
};

type TrackingResult = {
  status: string;
  message: string;
  decisionReason?: string;
  submittedAt?: string;
  updatedAt?: string;
};

const PublicStudentAdmission: React.FC = () => {
  const [form, setForm] = useState({
    organizationCode: '',
    candidateFirstName: '',
    candidateLastName: '',
    birthDate: '',
    gender: 'M',
    targetClassId: '',
    parentName: '',
    parentEmail: '',
    parentPhone: '',
  });
  const [loading, setLoading] = useState(false);
  const [tracking, setTracking] = useState('');
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [result, setResult] = useState<AdmissionResult | null>(null);
  const [status, setStatus] = useState<TrackingResult | null>(null);
  const [classOptions, setClassOptions] = useState<Array<{ id: string; name: string; level: string }>>([]);
  const [classLookupLoading, setClassLookupLoading] = useState(false);
  const [classLookupError, setClassLookupError] = useState('');
  const [documentCategory, setDocumentCategory] = useState('BIRTH_CERTIFICATE');
  const [documentUploading, setDocumentUploading] = useState(false);
  const [uploadedDocuments, setUploadedDocuments] = useState<Array<{ id: string; category: string; fileName: string; fileSize: number }>>([]);
  const [error, setError] = useState('');

  const update = (key: keyof typeof form, value: string) => setForm(current => ({ ...current, [key]: value }));

  const loadClasses = async () => {
    const code = form.organizationCode.trim();
    if (!code) return;
    setClassLookupLoading(true);
    setClassLookupError('');
    try {
      const rows = await apiFetch<Array<{ id: string; name: string; level: string }>>('/public/admissions/classes/' + encodeURIComponent(code.toUpperCase()));
      setClassOptions(Array.isArray(rows) ? rows : []);
      setForm(current => ({ ...current, targetClassId: '' }));
    } catch (e: any) {
      setClassOptions([]);
      setClassLookupError(e?.message || 'Impossible de charger les classes.');
    } finally {
      setClassLookupLoading(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await apiFetch<AdmissionResult>('/public/admissions', {
        method: 'POST',
        body: JSON.stringify({ ...form, organizationCode: form.organizationCode.trim().toUpperCase(), targetClassId: form.targetClassId || undefined }),
      });
      setResult(response);
    } catch (e: any) {
      setError(e?.message || 'Impossible de transmettre la demande.');
    } finally {
      setLoading(false);
    }
  };

  const uploadDocument = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !result) return;
    if (file.size <= 0 || file.size > 2 * 1024 * 1024) {
      setError('Chaque pièce doit être inférieure ou égale à 2 Mo.');
      return;
    }
    setDocumentUploading(true);
    setError('');
    try {
      const fileData = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Lecture du fichier impossible.'));
        reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
        reader.readAsDataURL(file);
      });
      const uploaded = await apiFetch<{ id: string; category: string; fileName: string; fileSize: number }>(
        '/public/admissions/documents',
        { method: 'POST', body: JSON.stringify({ trackingCode: result.trackingCode, category: documentCategory, fileName: file.name, fileData }) },
      );
      setUploadedDocuments(current => [...current, uploaded]);
    } catch (e: any) {
      setError(e?.message || 'Impossible de téléverser cette pièce.');
    } finally {
      setDocumentUploading(false);
    }
  };

  const checkStatus = async (event: React.FormEvent) => {
    event.preventDefault();
    setTrackingLoading(true);
    setStatus(null);
    setError('');
    try {
      const response = await apiFetch<TrackingResult>('/public/admissions/status', { method: 'POST', body: JSON.stringify({ trackingCode: tracking.trim() }) });
      setStatus(response);
    } catch (e: any) {
      setError(e?.message || 'Code de suivi invalide.');
    } finally {
      setTrackingLoading(false);
    }
  };

  const inputClass = 'mt-1 min-h-11 w-full rounded-lg border border-[#DCE5DF] bg-white px-3 text-sm text-[#17251D] outline-none focus:border-[#168451] focus:ring-2 focus:ring-[#168451]/10';
  const labelClass = 'block text-xs font-semibold text-[#405047]';

  return (
    <main className="min-h-screen bg-[#F5F8F5] px-4 py-8 text-[#17251D] sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link to="/" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-[#0B6841] hover:underline"><ArrowLeft className="h-4 w-4" /> Retour au portail School Haïti</Link>
        <header className="mt-6 rounded-2xl bg-[#082A1D] p-6 text-white sm:p-8">
          <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10"><ClipboardCheck className="h-5 w-5" /></span><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-[#91DAB1]">Admission scolaire</p><h1 className="mt-1 text-2xl font-black sm:text-3xl">Préinscription d’un élève</h1></div></div>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-[#D0E0D5]">Transmettez une demande à l’établissement concerné. Une préinscription n’est pas une inscription définitive : l’établissement doit examiner et accepter le dossier avant de créer le dossier élève.</p>
        </header>

        {result ? (
          <section className="mt-5 rounded-2xl border border-[#C9E5D3] bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2 text-[#0B6841]"><ShieldCheck className="h-5 w-5" /><h2 className="text-lg font-bold">Demande transmise</h2></div>
            <p className="mt-2 text-sm text-[#526158]">{result.message}</p>
            <div className="mt-4 rounded-xl border border-dashed border-[#A8CDB5] bg-[#F3FAF5] p-4">
              <p className="text-xs font-semibold text-[#526158]">Votre code de suivi — affiché une seule fois</p>
              <p className="mt-2 break-all font-mono text-lg font-bold tracking-wide text-[#0B3D2E]">{result.trackingCode}</p>
              <button type="button" onClick={() => { void navigator.clipboard?.writeText(result.trackingCode); }} className="mt-3 min-h-10 rounded-lg border border-[#B8D7C2] px-3 text-xs font-bold text-[#0B6841]">Copier le code</button>
            </div>
            <section className="mt-5 border-t border-[#EDF1ED] pt-5">
              <h3 className="text-sm font-bold text-[#0B3D2E]">Pièces justificatives</h3>
              <p className="mt-1 text-xs leading-5 text-[#69766F]">Formats acceptés : PDF, PNG, JPG, WEBP, DOCX, XLSX, DOC, XLS, TXT et CSV. Maximum 2 Mo par fichier. Les pièces restent privées et accessibles au personnel autorisé de l’établissement.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1.4fr]">
                <label className={labelClass}>Type de pièce<select value={documentCategory} onChange={e => setDocumentCategory(e.target.value)} className={inputClass}><option value="BIRTH_CERTIFICATE">Acte de naissance</option><option value="IDENTITY">Pièce d’identité</option><option value="SCHOOL_REPORT">Bulletin scolaire</option><option value="OTHER">Autre justificatif</option></select></label>
                <label className={labelClass}>Ajouter un fichier<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.txt,.csv" disabled={documentUploading} onChange={uploadDocument} className={inputClass + ' py-2'} /></label>
              </div>
              {documentUploading && <p className="mt-2 text-xs text-[#526158]">Téléversement sécurisé en cours…</p>}
              {uploadedDocuments.length > 0 && <ul className="mt-3 space-y-2">{uploadedDocuments.map(doc => <li key={doc.id} className="flex items-center justify-between gap-3 rounded-lg bg-[#F3FAF5] px-3 py-2 text-xs"><span className="min-w-0 truncate font-semibold text-[#304238]">{doc.fileName}</span><span className="shrink-0 text-[#69766F]">{Math.ceil(doc.fileSize / 1024)} Ko</span></li>)}</ul>}
            </section>
            <p className="mt-3 text-xs leading-5 text-[#69766F]">Conservez ce code. Il permet de consulter uniquement l’état de votre demande. Ne le partagez pas publiquement.</p>
            <button type="button" onClick={() => { setResult(null); setForm({ organizationCode: '', candidateFirstName: '', candidateLastName: '', birthDate: '', gender: 'M', targetClassId: '', parentName: '', parentEmail: '', parentPhone: '' }); }} className="mt-5 min-h-11 rounded-lg bg-[#0B3D2E] px-4 text-sm font-semibold text-white">Nouvelle demande</button>
          </section>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-5 rounded-2xl border border-[#E0E8E2] bg-white p-5 shadow-sm sm:p-7">
            <section><h2 className="text-sm font-bold text-[#0B3D2E]">1. Établissement et candidat</h2><div className="mt-3 grid gap-4 sm:grid-cols-2">
              <label className={labelClass}>Code de l’établissement *<input required maxLength={40} value={form.organizationCode} onChange={e => { update('organizationCode', e.target.value); setClassOptions([]); }} onBlur={() => { void loadClasses(); }} className={inputClass} placeholder="Ex. ECOLE-001" autoCapitalize="characters" /></label>
              <label className={labelClass}>Classe souhaitée (facultatif)<select value={form.targetClassId} onChange={e => update('targetClassId', e.target.value)} className={inputClass}><option value="">{classLookupLoading ? 'Chargement des classes…' : classOptions.length ? 'Choisir une classe' : 'Code établissement requis'}</option>{classOptions.map(item => <option key={item.id} value={item.id}>{item.name}{item.level ? ' — ' + item.level : ''}</option>)}</select>{classLookupError && <span className="mt-1 block text-[11px] text-[#9B2C2C]">{classLookupError}</span>}</label>
              <label className={labelClass}>Prénom de l’élève *<input required maxLength={100} value={form.candidateFirstName} onChange={e => update('candidateFirstName', e.target.value)} className={inputClass} /></label>
              <label className={labelClass}>Nom de l’élève *<input required maxLength={100} value={form.candidateLastName} onChange={e => update('candidateLastName', e.target.value)} className={inputClass} /></label>
              <label className={labelClass}>Date de naissance *<input required type="date" value={form.birthDate} onChange={e => update('birthDate', e.target.value)} className={inputClass} /></label>
              <label className={labelClass}>Sexe *<select value={form.gender} onChange={e => update('gender', e.target.value)} className={inputClass}><option value="M">Masculin</option><option value="F">Féminin</option><option value="OTHER">Autre / non précisé</option></select></label>
            </div></section>
            <section className="border-t border-[#EDF1ED] pt-5"><h2 className="text-sm font-bold text-[#0B3D2E]">2. Parent ou responsable légal</h2><div className="mt-3 grid gap-4 sm:grid-cols-2">
              <label className={labelClass}>Nom complet *<input required maxLength={160} value={form.parentName} onChange={e => update('parentName', e.target.value)} className={inputClass} /></label>
              <label className={labelClass}>Téléphone *<input required maxLength={40} value={form.parentPhone} onChange={e => update('parentPhone', e.target.value)} className={inputClass} placeholder="+509 ..." /></label>
              <label className={labelClass + ' sm:col-span-2'}>Adresse e-mail *<input required type="email" maxLength={180} value={form.parentEmail} onChange={e => update('parentEmail', e.target.value)} className={inputClass} /></label>
            </div></section>
            {error && <p role="alert" className="rounded-lg border border-[#F0CACA] bg-[#FFF6F6] p-3 text-sm text-[#9B2C2C]">{error}</p>}
            <p className="text-xs leading-5 text-[#69766F]">Les informations sont transmises à l’établissement choisi. Aucun compte élève ou parent n’est créé à cette étape.</p>
            <button disabled={loading} type="submit" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#0B3D2E] px-5 text-sm font-bold text-white transition hover:bg-[#087C4B] disabled:cursor-not-allowed disabled:opacity-60"><FileText className="h-4 w-4" />{loading ? 'Transmission…' : 'Envoyer la demande'}</button>
          </form>
        )}

        <section className="mt-7 rounded-2xl border border-[#E0E8E2] bg-white p-5 sm:p-6">
          <div className="flex items-center gap-2"><Search className="h-5 w-5 text-[#0B6841]" /><h2 className="text-base font-bold text-[#0B3D2E]">Suivre une demande</h2></div>
          <form onSubmit={checkStatus} className="mt-3 flex flex-col gap-2 sm:flex-row"><input required value={tracking} onChange={e => setTracking(e.target.value)} className={inputClass + ' mt-0 flex-1'} placeholder="Coller le code de suivi" /><button disabled={trackingLoading} className="min-h-11 rounded-lg bg-[#E7F3EA] px-4 text-sm font-bold text-[#0B6841] disabled:opacity-60">{trackingLoading ? 'Vérification…' : 'Consulter'}</button></form>
          {status && <div className="mt-4 rounded-lg border border-[#DCE8DF] bg-[#F7FAF7] p-4"><p className="text-sm font-bold text-[#0B3D2E]">{status.message}</p><p className="mt-1 text-xs text-[#69766F]">État : {status.status}</p>{status.decisionReason && <p className="mt-2 whitespace-pre-wrap text-sm text-[#46534B]">Précision de l’établissement : {status.decisionReason}</p>}</div>}
        </section>
        <p className="mt-5 text-center text-xs text-[#849188]">School Haïti — Tout l’établissement. Un seul système.</p>
      </div>
    </main>
  );
};

export default PublicStudentAdmission;
