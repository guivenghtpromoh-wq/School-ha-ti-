import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';

type Student = { id: string; firstName: string; lastName: string; matricule: string };
type SchoolDocument = { id: string; title: string; category: string; studentId: string | null; fileUrl: string };
type Certificate = {
  id: string; student_id: string; document_id: string; certificate_number: string;
  certificate_type: string; title: string; academic_year: string | null; status: string;
  issued_at: string; revoked_at: string | null; revocation_reason: string | null;
  first_name: string; last_name: string;
};
type IssuedCertificate = { id: string; certificateNumber: string; status: string; issuedAt: string; verificationToken: string; verificationPath: string; publicPagePath: string };

const types = [
  { value: 'ENROLLMENT', fr: 'Certificat de scolarité', ht: 'Sètifika lekòl' },
  { value: 'ATTENDANCE', fr: 'Attestation de fréquentation', ht: 'Atestasyon prezans' },
  { value: 'COMPLETION', fr: 'Certificat de réussite', ht: 'Sètifika reyisit' },
  { value: 'CONDUCT', fr: 'Certificat de bonne conduite', ht: 'Sètifika bon konduit' },
  { value: 'TRANSFER', fr: 'Certificat de transfert', ht: 'Sètifika transfè' },
  { value: 'OTHER', fr: 'Autre certificat', ht: 'Lòt sètifika' },
];

const CertificateManager: React.FC = () => {
  const { showToast } = useToast();
  const { organization } = useAuth();
  const { language } = useLanguage();
  const ht = language === 'ht';
  const [students, setStudents] = useState<Student[]>([]);
  const [documents, setDocuments] = useState<SchoolDocument[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [certificateType, setCertificateType] = useState('ENROLLMENT');
  const [title, setTitle] = useState('Certificat de scolarité');
  const [academicYear, setAcademicYear] = useState('');
  const [issuedCertificate, setIssuedCertificate] = useState<IssuedCertificate | null>(null);
  const [issuedStudent, setIssuedStudent] = useState<Student | null>(null);
  const [issuedDetails, setIssuedDetails] = useState<{ title: string; academicYear: string; certificateType: string } | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [revokeId, setRevokeId] = useState('');
  const [revokeReason, setRevokeReason] = useState('');
  const [reauthPassword, setReauthPassword] = useState('');

  const copy = (value: string) => {
    void navigator.clipboard.writeText(value).then(
      () => showToast(ht ? 'Lyen an kopye.' : 'Lien copié.', 'success'),
      () => showToast(ht ? 'Kopi a pa mache.' : 'Copie impossible.', 'error'),
    );
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [studentRows, documentRows, certificateRows] = await Promise.all([
        apiFetch<Student[]>('/students'),
        apiFetch<SchoolDocument[]>('/documents?category=CERTIFICATE'),
        apiFetch<Certificate[]>('/certificates'),
      ]);
      setStudents(Array.isArray(studentRows) ? studentRows : []);
      setDocuments(Array.isArray(documentRows) ? documentRows.filter((item) => item.studentId) : []);
      setCertificates(Array.isArray(certificateRows) ? certificateRows : []);
    } catch (error: any) {
      showToast(error?.message || (ht ? 'Pa kapab chaje rejis sètifika a.' : 'Impossible de charger le registre des certificats.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast, ht]);

  useEffect(() => { void load(); }, [load]);

  const eligibleDocuments = useMemo(
    () => documents.filter((document) => document.studentId === studentId),
    [documents, studentId],
  );

  useEffect(() => {
    if (!eligibleDocuments.some((document) => document.id === documentId)) {
      setDocumentId(eligibleDocuments[0]?.id || '');
    }
  }, [eligibleDocuments, documentId]);

  const issue = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!studentId || !title.trim()) {
      showToast(ht ? 'Chwazi yon elèv.' : 'Sélectionnez un élève.', 'error');
      return;
    }
    setSaving(true);
    try {
      const result = await apiFetch<IssuedCertificate>('/certificates', {
        method: 'POST',
        body: JSON.stringify({ studentId, documentId: documentId || null, certificateType, title: title.trim(), academicYear: academicYear.trim() || null }),
      });
      setIssuedCertificate(result);
      setIssuedStudent(students.find((item) => item.id === studentId) || null);
      setIssuedDetails({ title: title.trim(), academicYear: academicYear.trim(), certificateType });
      const publicUrl = window.location.origin + result.publicPagePath;
      const qr = await QRCode.toDataURL(publicUrl, { width: 220, margin: 1, errorCorrectionLevel: 'M' });
      setQrDataUrl(qr);
      showToast(ht ? 'Sètifika a anrejistre.' : 'Certificat enregistré.', 'success');
      await load();
    } catch (error: any) {
      showToast(error?.message || (ht ? 'Emisyon an echwe.' : 'Émission impossible.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const revoke = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!revokeId || revokeReason.trim().length < 12 || !reauthPassword) {
      showToast(ht ? 'Bay yon rezon ak modpas ou.' : 'Indiquez un motif détaillé et votre mot de passe.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/certificates/' + revokeId + '/revoke', {
        method: 'POST',
        body: JSON.stringify({ reason: revokeReason.trim(), reauthPassword }),
      });
      setRevokeId('');
      setRevokeReason('');
      setReauthPassword('');
      showToast(ht ? 'Sètifika a revoke.' : 'Certificat révoqué.', 'success');
      await load();
    } catch (error: any) {
      showToast(error?.message || (ht ? 'Revokasyon an echwe.' : 'Révocation impossible.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const printCertificate = () => {
    if (!issuedCertificate || !qrDataUrl) return;
    const student = issuedStudent;
    if (!student || !issuedDetails) return;
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showToast(ht ? 'Pèmèt fenèt pop-up yo pou enprime.' : 'Autorisez les fenêtres pop-up pour imprimer.', 'error');
      return;
    }
    const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (character) => {
      if (character === '&') return '&amp;';
      if (character === '<') return '&lt;';
      if (character === '>') return '&gt;';
      if (character === '"') return '&quot;';
      return '&#39;';
    });
    const certificateTypeLabel = types.find((item) => item.value === issuedDetails.certificateType);
    const schoolName = escapeHtml(organization?.name || '');
    const studentName = escapeHtml(student.firstName + ' ' + student.lastName);
    const typeLabel = escapeHtml(issuedDetails.title || (certificateTypeLabel ? (ht ? certificateTypeLabel.ht : certificateTypeLabel.fr) : 'Certificat'));
    const number = escapeHtml(issuedCertificate.certificateNumber);
    const year = escapeHtml(issuedDetails.academicYear || '—');
    const date = escapeHtml(new Intl.DateTimeFormat(ht ? 'ht-HT' : 'fr-FR', { dateStyle: 'long' }).format(new Date(issuedCertificate.issuedAt)));
    const matricule = escapeHtml(student.matricule);
    const qr = escapeHtml(qrDataUrl);
    const heading = ht ? 'SÈTIFIKA OFISYÈL' : 'CERTIFICAT OFFICIEL';
    const bodyText = ht
      ? 'Nou sètifye dokiman sa a soti nan rejis ofisyèl etablisman an.'
      : 'Le présent document est délivré à partir des données scolaires enregistrées par l’établissement.';
    printWindow.document.open();
    printWindow.document.write('<!doctype html><html lang="' + (ht ? 'ht' : 'fr') + '"><head><meta charset="utf-8"><title>' + number + '</title><style>' +
      'body{font-family:Georgia,serif;color:#17251d;margin:0;padding:44px;background:#fff}.sheet{max-width:850px;margin:0 auto;border:8px double #176b4a;padding:54px 48px;min-height:620px;position:relative}.school{text-align:center;font:700 17px Arial,sans-serif;letter-spacing:2px;color:#176b4a;text-transform:uppercase}.line{height:1px;background:#c9d5cd;margin:24px 0}.heading{text-align:center;font-size:32px;letter-spacing:2px;margin:38px 0}.copy{text-align:center;font-size:18px;line-height:1.8;margin:38px 0}.name{text-align:center;font-size:29px;font-weight:bold;border-bottom:1px solid #9aab9f;padding:12px}.meta{display:flex;justify-content:space-between;gap:24px;margin-top:54px;font:14px Arial,sans-serif}.qr{width:118px;height:118px}.footer{margin-top:44px;display:flex;justify-content:space-between;align-items:end;font:12px Arial,sans-serif}.number{font-weight:bold;color:#176b4a}@media print{body{padding:0}.sheet{max-width:none;min-height:690px;margin:0;border:8px double #176b4a;page-break-inside:avoid}@page{size:A4;margin:14mm}}</style></head><body><main class="sheet"><div class="school">' + schoolName + '</div><div class="line"></div><h1 class="heading">' + heading + '</h1><p class="copy">' + bodyText + '</p><div class="name">' + studentName + '</div><p style="text-align:center;font:14px Arial,sans-serif">Matricule : ' + matricule + '</p><p class="copy">' + typeLabel + '</p><div class="meta"><div><p>Année scolaire / Ane akademik : <strong>' + year + '</strong></p><p>Numéro / Nimewo : <span class="number">' + number + '</span></p><p>Date : ' + date + '</p></div><img class="qr" src="' + qr + '" alt="QR verification"></div><div class="footer"><span>Vérification publique / Verifikasyon piblik</span><span>Direction</span></div></main></body></html>');
    printWindow.document.close();
    const image = printWindow.document.querySelector('img');
    if (image) {
      image.onload = () => printWindow.print();
      image.onerror = () => printWindow.print();
    } else printWindow.print();
  };

  const formatDate = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(ht ? 'ht-HT' : 'fr-FR', { dateStyle: 'medium' }).format(date);
  };

  return (
    <section className="mx-auto w-full max-w-6xl space-y-5 p-3 sm:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--sh-text)]">{ht ? 'Rejis sètifika' : 'Registre des certificats'}</h2>
          <p className="mt-1 text-sm text-[var(--sh-muted)]">{ht ? 'Emisyon, verifikasyon ak revokasyon dokiman ofisyèl.' : 'Émission, vérification et révocation des documents officiels.'}</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="min-h-11 rounded-lg border border-[var(--sh-border)] px-4 text-sm font-semibold">
          {ht ? 'Rafrechi' : 'Actualiser'}
        </button>
      </header>

      <form onSubmit={issue} className="grid gap-4 rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)] p-4 sm:grid-cols-2">
        <h3 className="text-base font-semibold sm:col-span-2">{ht ? 'Anrejistre yon nouvo sètifika' : 'Enregistrer un nouveau certificat'}</h3>
        <label className="text-sm">{ht ? 'Elèv' : 'Élève'}
          <select value={studentId} onChange={(event) => setStudentId(event.target.value)} required className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3">
            <option value="">{ht ? 'Chwazi yon elèv' : 'Choisir un élève'}</option>
            {students.map((student) => <option key={student.id} value={student.id}>{student.firstName} {student.lastName} · {student.matricule}</option>)}
          </select>
        </label>
        <label className="text-sm">{ht ? 'Dokiman PDF deja telechaje (opsyonèl)' : 'Document PDF déjà téléversé (facultatif)'}
          <select value={documentId} onChange={(event) => setDocumentId(event.target.value)} required disabled={!eligibleDocuments.length} className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3">
            <option value="">{ht ? 'Pa gen dokiman ajoute' : 'Aucun document joint'}</option>
            {eligibleDocuments.map((document) => <option key={document.id} value={document.id}>{document.title}</option>)}
          </select>
        </label>
        <label className="text-sm">{ht ? 'Kalite sètifika' : 'Type de certificat'}
          <select value={certificateType} onChange={(event) => {
            const value = event.target.value;
            setCertificateType(value);
            const item = types.find((entry) => entry.value === value);
            if (item) setTitle(ht ? item.ht : item.fr);
          }} className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3">
            {types.map((item) => <option key={item.value} value={item.value}>{ht ? item.ht : item.fr}</option>)}
          </select>
        </label>
        <label className="text-sm">{ht ? 'Ane akademik' : 'Année scolaire'}
          <input value={academicYear} onChange={(event) => setAcademicYear(event.target.value)} maxLength={20} placeholder="2026-2027" className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3" />
        </label>
        <label className="text-sm sm:col-span-2">{ht ? 'Tit sètifika a' : 'Intitulé du certificat'}
          <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} required className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3" />
        </label>
        <button type="submit" disabled={saving || loading || !studentId} className="min-h-11 rounded-lg bg-[#176B4A] px-4 font-semibold text-white disabled:opacity-50 sm:col-span-2">
          {saving ? (ht ? 'Ap trete...' : 'Traitement…') : (ht ? 'Anrejistre sètifika a' : 'Émettre le certificat')}
        </button>
      </form>

      {issuedCertificate && (
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)] p-4">
          {qrDataUrl && <img src={qrDataUrl} alt={ht ? 'Kòd QR verifikasyon' : 'QR code de vérification'} className="h-28 w-28" />}
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{issuedCertificate.certificateNumber}</p>
            <p className="mt-1 break-all text-xs text-[var(--sh-muted)]">{window.location.origin + issuedCertificate.publicPagePath}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => copy(window.location.origin + issuedCertificate.publicPagePath)} className="min-h-10 rounded-lg border border-[var(--sh-border)] px-3 text-sm">
                {ht ? 'Kopye lyen verifikasyon' : 'Copier le lien de vérification'}
              </button>
              <button type="button" onClick={printCertificate} className="min-h-10 rounded-lg bg-[#176B4A] px-3 text-sm font-semibold text-white">
                {ht ? 'Enprime / sove PDF' : 'Imprimer / enregistrer en PDF'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)]">
        <div className="border-b border-[var(--sh-border)] p-4">
          <h3 className="font-semibold">{ht ? 'Sètifika ki anrejistre' : 'Certificats enregistrés'} ({certificates.length})</h3>
        </div>
        {loading ? <p className="p-4 text-sm text-[var(--sh-muted)]">{ht ? 'Ap chaje...' : 'Chargement…'}</p> : certificates.length === 0 ? (
          <p className="p-4 text-sm text-[var(--sh-muted)]">{ht ? 'Pa gen sètifika nan rejis la.' : 'Aucun certificat dans le registre.'}</p>
        ) : (
          <div className="divide-y divide-[var(--sh-border)]">
            {certificates.map((certificate) => (
              <article key={certificate.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="font-semibold">{certificate.certificate_number} · {certificate.title}</p>
                  <p className="mt-1 text-sm text-[var(--sh-muted)]">{certificate.first_name} {certificate.last_name} · {certificate.academic_year || '—'} · {formatDate(certificate.issued_at)}</p>
                  <p className="mt-1 text-xs text-[var(--sh-muted)]">{certificate.status === 'ISSUED' ? (ht ? 'Valab' : 'Valide') : (ht ? 'Revoke' : 'Révoqué')}</p>
                  {certificate.revocation_reason && <p className="mt-1 text-xs text-[var(--sh-muted)]">{certificate.revocation_reason}</p>}
                </div>
                {certificate.status === 'ISSUED' && <button type="button" onClick={() => setRevokeId(certificate.id)} className="min-h-10 rounded-lg border border-red-500/40 px-3 text-sm text-red-600">{ht ? 'Revoke' : 'Révoquer'}</button>}
              </article>
            ))}
          </div>
        )}
      </div>

      {revokeId && (
        <form onSubmit={revoke} className="space-y-3 rounded-xl border border-red-500/30 bg-[var(--sh-surface)] p-4">
          <h3 className="font-semibold">{ht ? 'Konfime revokasyon an' : 'Confirmer la révocation'}</h3>
          <label className="block text-sm">{ht ? 'Rezon revokasyon' : 'Motif de révocation'}
            <textarea value={revokeReason} onChange={(event) => setRevokeReason(event.target.value)} minLength={12} maxLength={500} required rows={3} className="mt-1 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] p-3" />
          </label>
          <label className="block text-sm">{ht ? 'Modpas ou pou verifye aksyon an' : 'Mot de passe pour confirmer l’action'}
            <input type="password" value={reauthPassword} onChange={(event) => setReauthPassword(event.target.value)} autoComplete="current-password" required className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={saving} className="min-h-11 rounded-lg bg-red-600 px-4 font-semibold text-white">{ht ? 'Revoke sètifika a' : 'Confirmer la révocation'}</button>
            <button type="button" onClick={() => { setRevokeId(''); setRevokeReason(''); setReauthPassword(''); }} className="min-h-11 rounded-lg border border-[var(--sh-border)] px-4">{ht ? 'Anile' : 'Annuler'}</button>
          </div>
        </form>
      )}
    </section>
  );
};

export default CertificateManager;
