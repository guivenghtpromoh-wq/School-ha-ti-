import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, BookOpen, Building2, CalendarDays, ClipboardList, GraduationCap,
  HeartPulse, Library, MessageCircle, ShieldCheck, Users, Wallet, Bus,
  Utensils, Home, Video, BriefcaseBusiness, Globe2, Menu, X, Mail, Phone
} from 'lucide-react';
import SchoolRequestModal from './SchoolRequestModal';

const spaces = [
  { title: 'Direction', detail: 'Pilotage de l’établissement et suivi des activités.', icon: Building2 },
  { title: 'Enseignants', detail: 'Classes, cours, évaluations et suivi pédagogique.', icon: BookOpen },
  { title: 'Élèves', detail: 'Notes, devoirs, présences et parcours scolaire.', icon: GraduationCap },
  { title: 'Parents', detail: 'Informations et suivi de la scolarité.', icon: Users },
  { title: 'Secrétariat', detail: 'Dossiers, inscriptions et documents scolaires.', icon: ClipboardList },
  { title: 'Comptabilité', detail: 'Frais scolaires, caisse et suivi financier.', icon: Wallet },
  { title: 'Ressources humaines', detail: 'Personnel et organisation des équipes.', icon: BriefcaseBusiness },
  { title: 'Services scolaires', detail: 'Organisation des services de l’établissement.', icon: CalendarDays },
  { title: 'Administration plateforme', detail: 'Gestion et supervision de la plateforme.', icon: ShieldCheck },
  { title: 'Portail public', detail: 'Présentation et demandes d’adhésion.', icon: Globe2 },
];

const modules = [
  { title: 'Santé scolaire', icon: HeartPulse },
  { title: 'Transport scolaire', icon: Bus },
  { title: 'Internat', icon: Home },
  { title: 'Restauration', icon: Utensils },
  { title: 'Bibliothèque', icon: Library },
  { title: 'Cours vidéo et classes virtuelles', icon: Video },
  { title: 'Messagerie éducative', icon: MessageCircle },
];

export const PublicPortal: React.FC = () => {
  const [requestOpen, setRequestOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F7F9F7] text-[#17251D]">
      <header className="sticky top-0 z-40 border-b border-[#E3EAE5] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-3.5 lg:px-8">
          <Link to="/" className="flex items-center gap-3" aria-label="School Haïti, accueil">
            <img src="/school-haiti.svg" alt="" className="h-11 w-11 object-contain" />
            <span>
              <span className="block text-sm font-extrabold tracking-[0.08em] text-[#071C15]">SCHOOL HAÏTI</span>
              <span className="block text-[11px] text-[#69766F]">Tout l’établissement. Un seul système.</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-semibold text-[#536159] md:flex">
            <a href="#plateforme" className="transition hover:text-[#087C4B]">La plateforme</a>
            <a href="#espaces" className="transition hover:text-[#087C4B]">Les espaces</a>
            <a href="#modules" className="transition hover:text-[#087C4B]">Les services</a>
            <a href="#fondateur" className="transition hover:text-[#087C4B]">Le fondateur</a>
            <a href="#contact" className="transition hover:text-[#087C4B]">Contact</a>
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            <Link to="/auth/personnel" className="rounded-xl px-4 py-2.5 text-sm font-bold text-[#0B3D2E] transition hover:bg-[#EAF7EF]">
              Se connecter
            </Link>
            <button onClick={() => setRequestOpen(true)} className="rounded-xl bg-[#0B3D2E] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#087C4B]">
              Inscrire une école
            </button>
          </div>

          <button onClick={() => setMenuOpen(!menuOpen)} className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E3EAE5] text-[#0B3D2E] md:hidden" aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'} aria-expanded={menuOpen}>
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        {menuOpen && (
          <div className="border-t border-[#E3EAE5] bg-white px-5 py-4 md:hidden">
            <nav className="flex flex-col gap-3 text-sm font-semibold">
              <a href="#plateforme" onClick={() => setMenuOpen(false)}>La plateforme</a>
              <a href="#espaces" onClick={() => setMenuOpen(false)}>Les espaces</a>
              <a href="#modules" onClick={() => setMenuOpen(false)}>Les services</a>
              <a href="#fondateur" onClick={() => setMenuOpen(false)}>Le fondateur</a>
              <a href="#contact" onClick={() => setMenuOpen(false)}>Contact</a>
              <Link to="/auth/personnel" className="pt-2 text-[#087C4B]">Se connecter</Link>
              <button onClick={() => { setMenuOpen(false); setRequestOpen(true); }} className="rounded-xl bg-[#0B3D2E] px-4 py-3 text-left text-white">Inscrire une école</button>
            </nav>
          </div>
        )}
      </header>

      <main>
        <section id="plateforme" className="relative isolate overflow-hidden">
          <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,_rgba(0,185,107,0.12),_transparent_48%)]" />
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-16 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:px-8 lg:py-28">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#D5E9DC] bg-white px-3.5 py-2 text-xs font-bold tracking-wide text-[#087C4B]">
                <span className="h-2 w-2 rounded-full bg-[#00B96B]" />
                LA PLATEFORME DE GESTION SCOLAIRE
              </span>
              <h1 className="mt-6 text-4xl font-black leading-[1.08] tracking-tight text-[#071C15] sm:text-5xl lg:text-6xl">
                Tout votre établissement.
                <span className="block text-[#087C4B]">Un seul système.</span>
              </h1>
              <p className="mt-6 max-w-xl text-base leading-8 text-[#5D6B63] sm:text-lg">
                School Haïti réunit les espaces de travail de l’école dans une plateforme numérique : gestion scolaire, suivi pédagogique, administration et communication avec les familles.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link to="/auth/personnel" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#0B3D2E] px-6 py-3 text-sm font-bold text-white shadow-lg shadow-[#0B3D2E]/15 transition hover:-translate-y-0.5 hover:bg-[#087C4B]">
                  Accéder à mon espace <ArrowRight className="h-4 w-4" />
                </Link>
                <button onClick={() => setRequestOpen(true)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#C9D8CE] bg-white px-6 py-3 text-sm font-bold text-[#0B3D2E] transition hover:bg-[#EAF7EF]">
                  Présenter mon établissement <Building2 className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#69766F]">
                <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[#087C4B]" /> Accès par espace</span>
                <span className="inline-flex items-center gap-2"><Users className="h-4 w-4 text-[#087C4B]" /> Équipe et familles</span>
                <span className="inline-flex items-center gap-2"><Globe2 className="h-4 w-4 text-[#087C4B]" /> Pensé pour Haïti</span>
              </div>
            </div>

            <div className="relative mx-auto w-full max-w-xl">
              <div className="absolute -inset-5 -z-10 rounded-[2rem] bg-[#DDEFE3] blur-2xl" />
              <div className="overflow-hidden rounded-[1.7rem] border border-[#DCE7DF] bg-white shadow-2xl shadow-[#163B29]/10">
                <div className="flex items-center justify-between border-b border-[#E7EEE9] px-5 py-4">
                  <div className="flex items-center gap-2.5">
                    <img src="/school-haiti.svg" alt="" className="h-8 w-8 object-contain" />
                    <div><p className="text-xs font-extrabold text-[#0B3D2E]">SCHOOL HAÏTI</p><p className="text-[10px] text-[#7B8980]">Espace établissement</p></div>
                  </div>
                  <span className="rounded-full bg-[#EAF7EF] px-3 py-1 text-[10px] font-bold text-[#087C4B]">Vue d’ensemble</span>
                </div>
                <div className="p-5 sm:p-6">
                  <p className="text-xs font-semibold text-[#718077]">ORGANISATION SCOLAIRE</p>
                  <h2 className="mt-1 text-xl font-extrabold text-[#14251B]">Les espaces réunis</h2>
                  <div className="mt-5 grid grid-cols-2 gap-3">
                    {[
                      ['01', 'Direction', Building2],
                      ['02', 'Enseignants', BookOpen],
                      ['03', 'Élèves & parents', Users],
                      ['04', 'Administration', ClipboardList],
                    ].map(([number, label, Icon]: any) => (
                      <div key={number} className="rounded-xl border border-[#E5ECE7] bg-[#FAFCFA] p-3.5">
                        <div className="flex items-center justify-between"><span className="text-[10px] font-bold text-[#9AA69E]">{number}</span><Icon className="h-4 w-4 text-[#15945D]" /></div>
                        <p className="mt-3 text-xs font-bold text-[#26382D]">{label}</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 rounded-xl bg-[#0B3D2E] p-4 text-white">
                    <p className="text-[10px] font-bold tracking-[0.14em] text-[#A9D8BE]">UNE PLATEFORME UNIFIÉE</p>
                    <p className="mt-1 text-sm font-semibold">Les outils essentiels de la vie scolaire, dans un même environnement.</p>
                  </div>
                </div>
              </div>
              <p className="mt-3 text-center text-[10px] text-[#849188]">Illustration de présentation de la plateforme</p>
            </div>
          </div>
        </section>

        <section id="espaces" className="bg-white py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-extrabold tracking-[0.18em] text-[#087C4B]">DES ACCÈS ORGANISÉS</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-[#071C15] sm:text-4xl">Chaque acteur a son espace.</h2>
              <p className="mt-4 text-sm leading-7 text-[#69766F] sm:text-base">Les accès sont structurés selon les responsabilités de chaque membre de la communauté scolaire.</p>
            </div>
            <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {spaces.map(({ title, detail, icon: Icon }) => (
                <article key={title} className="rounded-2xl border border-[#E3EAE5] bg-[#FBFCFB] p-5 transition hover:-translate-y-1 hover:border-[#B9D8C5] hover:shadow-lg hover:shadow-[#0B3D2E]/5">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EAF7EF] text-[#087C4B]"><Icon className="h-5 w-5" /></div>
                  <h3 className="mt-4 text-sm font-extrabold text-[#14251B]">{title}</h3>
                  <p className="mt-2 text-xs leading-6 text-[#69766F]">{detail}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="modules" className="bg-[#F1F6F2] py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-extrabold tracking-[0.18em] text-[#087C4B]">AU-DELÀ DE L’ADMINISTRATION</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-[#071C15] sm:text-4xl">Les services de la vie scolaire.</h2>
              <p className="mt-4 text-sm leading-7 text-[#69766F]">Un ensemble de modules conçu pour accompagner les activités et les besoins des établissements.</p>
            </div>
            <div className="mt-9 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {modules.map(({ title, icon: Icon }) => (
                <div key={title} className="flex min-h-[76px] items-center gap-4 rounded-xl border border-[#DFE9E1] bg-white px-5 py-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EAF7EF] text-[#087C4B]"><Icon className="h-5 w-5" /></span>
                  <span className="text-sm font-bold text-[#26382D]">{title}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="fondateur" className="bg-white py-16 sm:py-20">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 lg:grid-cols-[0.8fr_1.2fr] lg:px-8">
            <div className="mx-auto w-full max-w-sm overflow-hidden rounded-[1.75rem] border border-[#E3EAE5] bg-[#F1F6F2] shadow-xl shadow-[#0B3D2E]/10">
              <img src="https://raw.githubusercontent.com/guivenghtpromoh-wq/School-ha-ti-/feat/school-haiti-complete-platform/public/founder.jpg" alt="Portrait du fondateur de School Haïti" className="aspect-[4/5] w-full object-cover object-center" loading="lazy" />
            </div>
            <div>
              <p className="text-xs font-extrabold tracking-[0.18em] text-[#087C4B]">À L’ORIGINE DU PROJET</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-[#071C15] sm:text-4xl">Le fondateur de School Haïti</h2>
              <p className="mt-5 text-base leading-8 text-[#536159]">Guivendjy Michel est à l’origine de School Haïti, une initiative conçue pour accompagner la transformation numérique du secteur éducatif haïtien.</p>
              <p className="mt-4 text-sm leading-7 text-[#69766F]">Sa démarche repose sur une vision claire : réunir les outils essentiels de la vie scolaire dans un environnement numérique cohérent, accessible et adapté aux réalités des établissements, des équipes éducatives, des élèves et des familles.</p>
              <p className="mt-4 text-sm leading-7 text-[#69766F]">School Haïti traduit cette ambition en une plateforme intégrée qui vise à simplifier l’organisation, améliorer le suivi scolaire et faciliter la communication au sein de la communauté éducative.</p>
            </div>
          </div>
        </section>

        <section id="contact" className="bg-[#F1F6F2] py-14 sm:py-16">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-extrabold tracking-[0.18em] text-[#087C4B]">CONTACT ET ASSISTANCE</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-[#071C15] sm:text-4xl">Restons en contact.</h2>
              <p className="mt-4 text-sm leading-7 text-[#69766F]">Pour toute question concernant School Haïti, une demande d’information ou un besoin d’assistance, utilisez les coordonnées officielles ci-dessous.</p>
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <a href="mailto:schoolhaiti07@gmail.com" className="flex items-center gap-4 rounded-2xl border border-[#DFE9E1] bg-white p-5 transition hover:border-[#B9D8C5]">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EAF7EF] text-[#087C4B]"><Mail className="h-5 w-5" /></span>
                <span><span className="block text-xs font-semibold text-[#849188]">E-mail</span><span className="mt-1 block text-sm font-bold text-[#14251B]">schoolhaiti07@gmail.com</span></span>
              </a>
              <div className="flex items-center gap-4 rounded-2xl border border-[#DFE9E1] bg-white p-5">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EAF7EF] text-[#087C4B]"><Phone className="h-5 w-5" /></span>
                <span><span className="block text-xs font-semibold text-[#849188]">Contact téléphonique</span><span className="mt-1 block text-sm font-bold text-[#14251B]">+509 4229 2126 / 5552 8787</span></span>
              </div>
              <a href="mailto:schoolhaiti07@gmail.com" className="flex items-center gap-4 rounded-2xl border border-[#DFE9E1] bg-white p-5 transition hover:border-[#B9D8C5]">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EAF7EF] text-[#087C4B]"><Mail className="h-5 w-5" /></span>
                <span><span className="block text-xs font-semibold text-[#849188]">Support</span><span className="mt-1 block text-sm font-bold text-[#14251B]">schoolhaiti07@gmail.com</span></span>
              </a>
            </div>
          </div>
        </section>

        <section className="bg-[#071C15] py-14 text-white sm:py-16">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-7 px-5 md:flex-row md:items-center lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-extrabold tracking-[0.18em] text-[#7CD6A6]">REJOINDRE SCHOOL HAÏTI</p>
              <h2 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">Votre établissement souhaite rejoindre la plateforme ?</h2>
              <p className="mt-3 text-sm leading-7 text-[#C1D0C6]">Transmettez les informations de votre école pour soumettre une demande d’adhésion.</p>
            </div>
            <button onClick={() => setRequestOpen(true)} className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-xl bg-[#00B96B] px-6 py-3 text-sm font-extrabold text-[#062719] transition hover:bg-[#70DDA6]">
              Inscrire une école <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E3EAE5] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-5 py-7 text-xs text-[#69766F] sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <div className="flex items-center gap-2.5"><img src="/school-haiti.svg" alt="" className="h-8 w-8 object-contain" /><span className="font-bold text-[#26382D]">SCHOOL HAÏTI</span></div>
          <p>Tout l’établissement. Un seul système.</p>
          <p>schoolhaiti07@gmail.com · +509 4229 2126 / 5552 8787</p>
          <Link to="/auth/personnel" className="font-bold text-[#087C4B] hover:underline">Accès à la plateforme</Link>
        </div>
      </footer>
      <SchoolRequestModal isOpen={requestOpen} onClose={() => setRequestOpen(false)} />
    </div>
  );
};

export default PublicPortal;
