import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useLanguage } from '../../context/LanguageContext';

type Verification = {
  status: 'VALID' | 'REVOKED';
  certificateNumber: string;
  certificateType: string;
  organizationName: string;
  issuedAt: string;
};

const CertificateVerificationPage: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  const { language } = useLanguage();
  const ht = language === 'ht';
  const [result, setResult] = useState<Verification | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);
    apiFetch<Verification>('/certificates/verify/' + encodeURIComponent(token))
      .then((data) => { if (active) setResult(data); })
      .catch(() => { if (active) { setResult(null); setNotFound(true); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  const date = result?.issuedAt ? new Intl.DateTimeFormat(ht ? 'ht-HT' : 'fr-FR', { dateStyle: 'long' }).format(new Date(result.issuedAt)) : '—';

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F4F7F4] p-4 text-[#18251D]">
      <section className="w-full max-w-xl rounded-2xl border border-[#D6E0D8] bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#176B4A]">School Haïti</p>
        <h1 className="mt-3 text-2xl font-bold">{ht ? 'Verifikasyon sètifika' : 'Vérification du certificat'}</h1>
        {loading ? (
          <p className="mt-6 text-sm text-[#66736A]">{ht ? 'Ap verifye dokiman an...' : 'Vérification du document…'}</p>
        ) : notFound || !result ? (
          <div className="mt-6 rounded-xl border border-[#D8B8B8] bg-[#FFF5F5] p-4">
            <p className="font-semibold text-[#A42D2D]">{ht ? 'Sètifika sa a pa jwenn.' : 'Certificat introuvable.'}</p>
            <p className="mt-1 text-sm text-[#765858]">{ht ? 'Lyen an pa valab oswa dokiman an pa nan rejis la.' : 'Le lien est invalide ou le document ne figure pas dans le registre officiel.'}</p>
          </div>
        ) : (
          <>
            <div className={result.status === 'VALID' ? 'mt-6 rounded-xl border border-[#A8D6BC] bg-[#F0FAF4] p-4' : 'mt-6 rounded-xl border border-[#E6B7B7] bg-[#FFF4F4] p-4'}>
              <p className={result.status === 'VALID' ? 'font-bold text-[#176B4A]' : 'font-bold text-[#A42D2D]'}>
                {result.status === 'VALID' ? (ht ? 'SÈTIFIKA VALAB' : 'CERTIFICAT AUTHENTIQUE ET VALIDE') : (ht ? 'SÈTIFIKA REVOKE' : 'CERTIFICAT RÉVOQUÉ')}
              </p>
              <p className="mt-1 text-sm">{result.status === 'VALID'
                ? (ht ? 'Nimewo sa a prezan nan rejis ofisyèl lekòl la.' : 'Ce numéro figure dans le registre officiel de l’établissement.')
                : (ht ? 'Lekòl la revoke sètifika sa a.' : 'L’établissement a révoqué ce certificat.')}</p>
            </div>
            <dl className="mt-6 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
              <div><dt className="text-[#68756D]">{ht ? 'Etablisman' : 'Établissement'}</dt><dd className="mt-1 font-semibold">{result.organizationName}</dd></div>
              <div><dt className="text-[#68756D]">{ht ? 'Nimewo sètifika' : 'Numéro du certificat'}</dt><dd className="mt-1 font-semibold">{result.certificateNumber}</dd></div>
              <div><dt className="text-[#68756D]">{ht ? 'Kalite' : 'Type'}</dt><dd className="mt-1 font-semibold">{result.certificateType}</dd></div>
              <div><dt className="text-[#68756D]">{ht ? 'Dat emisyon' : 'Date d’émission'}</dt><dd className="mt-1 font-semibold">{date}</dd></div>
            </dl>
            <p className="mt-6 border-t border-[#E3E9E4] pt-4 text-xs leading-5 text-[#68756D]">
              {ht ? 'Verifikasyon sa a pa montre enfòmasyon pèsonèl elèv la.' : 'Cette vérification ne révèle aucune donnée personnelle de l’élève.'}
            </p>
          </>
        )}
      </section>
    </main>
  );
};

export default CertificateVerificationPage;
