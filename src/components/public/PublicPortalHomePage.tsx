import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import SchoolRequestModal from './SchoolRequestModal';

const PublicPortalHomePage: React.FC = () => {
  const navigate = useNavigate();
  const { language, setLanguage } = useLanguage();
  const ht = language === 'ht';
  const [requestOpen, setRequestOpen] = useState(false);

  return (
    <main className="min-h-screen bg-[#F7F9F7] text-[#17231B]">
      <header className="border-b border-[#E1E8E2] bg-white">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <a href="/" aria-label="School Haïti, accueil" className="flex min-w-0 items-center gap-3">
            <img src="/school-haiti.svg" alt="" className="h-10 w-10 shrink-0 object-contain" />
            <span className="min-w-0">
              <strong className="block text-sm font-bold tracking-wide">SCHOOL HAÏTI</strong>
              <span className="block text-[11px] text-[#647168]">{ht ? 'Platfòm edikasyon an' : 'Plateforme éducative'}</span>
            </span>
          </a>
          <div className="flex shrink-0 items-center gap-1 rounded-lg border border-[#DCE6DE] p-1" role="group" aria-label={ht ? 'Chwazi lang' : 'Choisir la langue'}>
            <button type="button" onClick={() => setLanguage('fr')} aria-pressed={!ht} className={(!ht ? 'bg-[#E7F1E9] text-[#174D35]' : 'text-[#647168] hover:bg-[#F4F7F4]') + ' min-h-11 rounded-md px-2.5 text-xs font-semibold'}>FR</button>
            <button type="button" onClick={() => setLanguage('ht')} aria-pressed={ht} className={(ht ? 'bg-[#E7F1E9] text-[#174D35]' : 'text-[#647168] hover:bg-[#F4F7F4]') + ' min-h-11 rounded-md px-2.5 text-xs font-semibold'}>HT</button>
          </div>
          <button
            type="button"
            onClick={() => navigate('/auth/personnel')}
            className="min-h-11 rounded-lg border border-[#CBD8CE] px-4 text-sm font-semibold text-[#174D35] transition hover:bg-[#F1F6F2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18794E]"
          >
            {ht ? 'Konekte' : 'Connexion'}
          </button>
        </div>
      </header>

      <section className="relative overflow-hidden border-b border-[#E1E8E2] bg-white">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[1.1fr_0.9fr] lg:px-8 lg:py-24">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#18794E]">
              {ht ? 'Edikasyon • Òganizasyon • Koneksyon' : 'Éducation • Organisation • Connexion'}
            </p>
            <h1 className="mt-5 text-4xl font-bold leading-tight tracking-tight text-[#17231B] sm:text-5xl lg:text-6xl">
              {ht ? 'Yon sèl espas pou lavi lekòl la.' : 'Toute la vie scolaire, dans un seul espace.'}
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-[#5E6C62] sm:text-lg">
              {ht
                ? 'School Haïti ede lekòl yo òganize travay yo, fasilite kominikasyon epi akonpaye elèv yo ak fanmi yo.'
                : 'School Haïti aide les établissements à organiser leurs activités, simplifier les échanges et accompagner les élèves comme les familles.'}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => setRequestOpen(true)}
                className="inline-flex min-h-12 items-center justify-center rounded-lg bg-[#176B43] px-6 text-sm font-semibold text-white transition hover:bg-[#125735] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176B43]"
              >
                {ht ? 'Mande pou lekòl ou antre' : 'Demander l’adhésion de mon établissement'}
              </button>
              <button
                type="button"
                onClick={() => navigate('/auth/personnel')}
                className="inline-flex min-h-12 items-center justify-center rounded-lg border border-[#CBD8CE] bg-white px-6 text-sm font-semibold text-[#174D35] transition hover:bg-[#F4F7F4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176B43]"
              >
                {ht ? 'Antre nan espas mwen' : 'Accéder à mon espace'}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-[#DCE6DE] bg-[#F4F8F4] p-6 sm:p-8">
            <div className="flex items-center gap-3 border-b border-[#DCE6DE] pb-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#E1F0E6] text-[#176B43]">
                <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-5h6v5M9 9h.01M15 9h.01M9 12h.01M15 12h.01" />
                </svg>
              </div>
              <div>
                <p className="text-sm font-bold">{ht ? 'Pou etablisman yo' : 'Pour les établissements'}</p>
                <p className="mt-1 text-xs text-[#647168]">{ht ? 'Jesyon ak swivi nan menm platfòm nan' : 'Gestion et suivi au même endroit'}</p>
              </div>
            </div>
            <ul className="mt-5 space-y-4">
              {[
                ht ? 'Òganizasyon pedagojik ak administratif' : 'Organisation pédagogique et administrative',
                ht ? 'Swivi elèv, fanmi ak pèsonèl' : 'Suivi des élèves, familles et personnels',
                ht ? 'Finans, resous ak sèvis lekòl' : 'Finances, ressources et services scolaires',
                ht ? 'Kominikasyon ak kominote edikatif la' : 'Communication avec la communauté éducative',
              ].map((item) => (
                <li key={item} className="flex items-start gap-3 text-sm leading-6 text-[#405046]">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#21945D]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <p className="mt-6 border-t border-[#DCE6DE] pt-4 text-xs leading-5 text-[#647168]">
              {ht
                ? 'Chak itilizatè jwenn aksè sèlman ak enfòmasyon wòl li otorize pou wè.'
                : 'Chaque utilisateur accède uniquement aux informations autorisées pour son rôle.'}
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-5 px-4 py-12 sm:grid-cols-3 sm:px-6 lg:px-8 lg:py-16">
        <article className="border-t-2 border-[#21945D] pt-5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#18794E]">{ht ? 'Aprantisaj' : 'Pédagogie'}</p>
          <h2 className="mt-2 text-lg font-bold">{ht ? 'Swiv pwogrè chak elèv' : 'Suivre le parcours de chaque élève'}</h2>
          <p className="mt-2 text-sm leading-6 text-[#647168]">{ht ? 'Zouti pou kou, prezans, evalyasyon ak kominikasyon ant lekòl ak fanmi.' : 'Des outils pour les cours, les présences, les évaluations et les échanges entre l’école et les familles.'}</p>
        </article>
        <article className="border-t-2 border-[#21945D] pt-5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#18794E]">{ht ? 'Administrasyon' : 'Administration'}</p>
          <h2 className="mt-2 text-lg font-bold">{ht ? 'Òganize operasyon lekòl la' : 'Structurer les opérations scolaires'}</h2>
          <p className="mt-2 text-sm leading-6 text-[#647168]">{ht ? 'Jesyon pèsonèl, finans, dokiman, ekipman ak sèvis yo.' : 'Gestion du personnel, des finances, des documents, des équipements et des services.'}</p>
        </article>
        <article className="border-t-2 border-[#21945D] pt-5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#18794E]">{ht ? 'Kominote' : 'Communauté'}</p>
          <h2 className="mt-2 text-lg font-bold">{ht ? 'Rete konekte ak kominote a' : 'Garder la communauté connectée'}</h2>
          <p className="mt-2 text-sm leading-6 text-[#647168]">{ht ? 'Espas kominikasyon ak pataj pou kominote edikatif la.' : 'Des espaces de communication et de partage pour la communauté éducative.'}</p>
        </article>
      </section>

      <section className="border-y border-[#E1E8E2] bg-[#EEF4EF]">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-9 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-lg font-bold">{ht ? 'Sètifika ofisyèl ak verifikasyon an sekirite' : 'Certificats officiels et vérification sécurisée'}</h2>
            <p className="mt-1 text-sm leading-6 text-[#647168]">
              {ht
                ? 'Lyen verifikasyon oswa kòd QR yon sètifika pèmèt konfime estati li san montre enfòmasyon pèsonèl elèv la.'
                : 'Le lien de vérification ou le QR code d’un certificat permet d’en confirmer le statut sans afficher les données personnelles de l’élève.'}
            </p>
          </div>
          <span className="shrink-0 text-xs font-semibold text-[#176B43]">{ht ? 'Pwoteksyon done pèsonèl' : 'Protection des données personnelles'}</span>
        </div>
      </section>

      <footer className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-7 text-xs text-[#718076] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <span>© {new Date().getFullYear()} School Haïti</span>
        <span>{ht ? 'Platfòm dijital pou kominote edikatif la.' : 'Plateforme numérique au service de la communauté éducative.'}</span>
      </footer>

      <SchoolRequestModal isOpen={requestOpen} onClose={() => setRequestOpen(false)} />
    </main>
  );
};

export default PublicPortalHomePage;
