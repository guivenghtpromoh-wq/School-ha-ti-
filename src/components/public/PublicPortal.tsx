import React, { useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight, BookOpen, Building2, CalendarDays, ClipboardList, GraduationCap,
  HeartPulse, Library, MessageCircle, ShieldCheck, Users, Wallet, Bus,
  Utensils, Home, Video, BriefcaseBusiness, Globe2, Menu, X, Mail, Phone
} from 'lucide-react';

const Reveal: React.FC<{ children: React.ReactNode; className?: string; delay?: number }> = ({ children, className, delay = 0 }) => {
  const reduceMotion = useReducedMotion();
  return <motion.div className={className} initial={reduceMotion ? false : { opacity: 0, y: 28, filter: 'blur(6px)' }} whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }} viewport={{ once: true, amount: 0.16 }} transition={{ duration: 0.7, delay, ease: 'easeOut' }}>{children}</motion.div>;
};

const staggerContainer = { hidden: {}, visible: { transition: { staggerChildren: 0.07, delayChildren: 0.06 } } };
const staggerItem = { hidden: { opacity: 0, y: 22, scale: 0.97 }, visible: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.55, ease: 'easeOut' } } } as const;

const AnimatedOrbit: React.FC<{ reduceMotion: boolean | null }> = ({ reduceMotion }) => (
  <motion.svg aria-hidden="true" viewBox="0 0 520 420" className="pointer-events-none absolute -right-16 -top-14 -z-10 w-[min(115%,580px)] opacity-70 sm:-right-10 sm:-top-20" fill="none">
    <motion.circle cx="270" cy="205" r="142" stroke="#A9D8BC" strokeWidth="1.2" strokeDasharray="5 9"
      initial={{ pathLength: 0, opacity: 0 }} animate={reduceMotion ? { pathLength: 1, opacity: 0.45 } : { pathLength: 1, opacity: 0.7, rotate: 360 }}
      transition={{ pathLength: { duration: 1.8, ease: 'easeOut' }, opacity: { duration: 1 }, rotate: { duration: 48, repeat: Infinity, ease: 'linear' } }} style={{ transformOrigin: '270px 205px' }} />
    <motion.ellipse cx="270" cy="205" rx="205" ry="92" stroke="#C5E5D0" strokeWidth="1.2"
      initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 2.1, delay: 0.25, ease: 'easeInOut' }} />
    <motion.path d="M58 206 C125 90 245 55 350 112 S474 270 438 342" stroke="#74C99B" strokeWidth="1.5" strokeLinecap="round"
      initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 0.8 }} transition={{ duration: 2.4, delay: 0.4, ease: 'easeInOut' }} />
    <motion.circle cx="438" cy="342" r="5" fill="#15945D" initial={{ scale: 0 }} animate={reduceMotion ? { scale: 1 } : { scale: [1, 1.45, 1] }} transition={{ delay: 2.1, duration: 2.8, repeat: reduceMotion ? 0 : Infinity, ease: 'easeInOut' }} />
    <motion.circle cx="70" cy="206" r="4" fill="#8BCFA7" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 1.5, type: 'spring', stiffness: 180 }} />
  </motion.svg>
);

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
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const reduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const progressScale = useTransform(scrollYProgress, [0, 1], [0, 1]);

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen overflow-x-hidden bg-[#F7F9F7] text-[#17251D]">
      <motion.div aria-hidden="true" className="fixed left-0 right-0 top-0 z-[60] h-[3px] origin-left bg-[#00B96B]" style={{ scaleX: progressScale }} />
      <motion.header initial={reduceMotion ? false : { y: -22, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.6, ease: 'easeOut' }} className="sticky top-0 z-40 border-b border-[#E3EAE5] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-3.5 lg:px-8">
          <Link to="/" className="flex items-center gap-3" aria-label="School Haïti, accueil">
            <img src="/school-haiti.svg" alt="" className="h-11 w-11 object-contain" />
            <span>
              <span className="block text-sm font-extrabold tracking-[0.08em] text-[#071C15]">SCHOOL HAÏTI</span>
              <span className="block text-[11px] text-[#69766F]">Tout l’établissement. Un seul système.</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-semibold text-[#536159] md:flex">
            { [['#plateforme', 'La plateforme'], ['#espaces', 'Les espaces'], ['#modules', 'Les services'], ['#fondateur', 'Le fondateur'], ['#contact', 'Contact']].map(([href, label]) => (
              <motion.a key={href} href={href} whileHover={reduceMotion ? undefined : { y: -2, color: '#087C4B' }} className="relative py-1 transition-colors">
                {label}<motion.span className="absolute -bottom-1 left-0 h-0.5 w-full origin-left bg-[#00B96B]" initial={{ scaleX: 0 }} whileHover={{ scaleX: 1 }} />
              </motion.a>
            ))}
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            <Link to="/auth/personnel" className="rounded-xl px-4 py-2.5 text-sm font-bold text-[#0B3D2E] transition hover:bg-[#EAF7EF]">
              Se connecter
            </Link>
            <button onClick={() => navigate('/adhesion-etablissement')} className="rounded-xl bg-[#0B3D2E] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#087C4B]">
              Demander l’adhésion d’une école
            </button>
            <Link to="/inscription-eleve" className="rounded-xl border border-[#C9D8CE] px-4 py-2.5 text-sm font-bold text-[#0B3D2E] transition hover:bg-[#EAF7EF]">Inscrire un élève</Link>
          </div>

          <button onClick={() => setMenuOpen(!menuOpen)} className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E3EAE5] text-[#0B3D2E] md:hidden" aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'} aria-expanded={menuOpen}>
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        <AnimatePresence initial={false}>
        {menuOpen && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25, ease: 'easeOut' }} className="overflow-hidden border-t border-[#E3EAE5] bg-white px-5 py-4 md:hidden">
            <nav className="flex flex-col gap-3 text-sm font-semibold">
              <a href="#plateforme" onClick={() => setMenuOpen(false)}>La plateforme</a>
              <a href="#espaces" onClick={() => setMenuOpen(false)}>Les espaces</a>
              <a href="#modules" onClick={() => setMenuOpen(false)}>Les services</a>
              <a href="#fondateur" onClick={() => setMenuOpen(false)}>Le fondateur</a>
              <a href="#contact" onClick={() => setMenuOpen(false)}>Contact</a>
              <Link to="/auth/personnel" className="pt-2 text-[#087C4B]">Se connecter</Link>
              <Link to="/adhesion-etablissement" onClick={() => setMenuOpen(false)} className="rounded-xl bg-[#0B3D2E] px-4 py-3 text-left text-white">Demander l’adhésion d’une école</Link>
              <Link to="/inscription-eleve" onClick={() => setMenuOpen(false)} className="rounded-xl border border-[#C9D8CE] px-4 py-3 text-left text-[#0B3D2E]">Demander l’inscription d’un élève</Link>
            </nav>
          </motion.div>
        )}
        </AnimatePresence>
      </motion.header>

      <main>
        <section id="plateforme" className="relative isolate overflow-hidden">
          <motion.div aria-hidden="true" className="pointer-events-none absolute -right-24 top-16 -z-10 h-72 w-72 rounded-full border border-[#B9DCC6]/60" animate={reduceMotion ? undefined : { rotate: 360, scale: [1, 1.06, 1] }} transition={{ rotate: { duration: 36, repeat: Infinity, ease: 'linear' }, scale: { duration: 9, repeat: Infinity, ease: 'easeInOut' } }} />
          <motion.div aria-hidden="true" className="pointer-events-none absolute -left-20 bottom-8 -z-10 h-52 w-52 rounded-full bg-[#DDF2E4]/70 blur-3xl" animate={reduceMotion ? undefined : { x: [0, 24, 0], y: [0, -16, 0] }} transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }} />
          <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,_rgba(0,185,107,0.12),_transparent_48%)]" />
          <AnimatedOrbit reduceMotion={reduceMotion} />
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-16 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:px-8 lg:py-28">
            <motion.div className="max-w-2xl" initial={reduceMotion ? false : { opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.8, delay: 0.12, ease: 'easeOut' }}>
              <motion.span initial={reduceMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.28, duration: 0.5 }} className="inline-flex items-center gap-2 rounded-full border border-[#D5E9DC] bg-white px-3.5 py-2 text-xs font-bold tracking-wide text-[#087C4B]">
                <span className="h-2 w-2 rounded-full bg-[#00B96B]" />
                LA PLATEFORME DE GESTION SCOLAIRE
              </motion.span>
              <motion.h1 initial={reduceMotion ? false : { opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.42, duration: 0.72, ease: 'easeOut' }} className="mt-6 text-4xl font-black leading-[1.08] tracking-tight text-[#071C15] sm:text-5xl lg:text-6xl">
                <motion.span className="block overflow-hidden">
                  {["Tout", "votre", "établissement."].map((word, index) => <motion.span key={word} className="mr-[0.24em] inline-block" initial={reduceMotion ? false : { opacity: 0, y: "105%" }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.48 + index * 0.11, duration: 0.65, ease: [0.22, 1, 0.36, 1] }}>{word}</motion.span>)}
                </motion.span>
                <motion.span className="relative block text-[#087C4B]" initial={reduceMotion ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.86, duration: 0.7 }}>Un seul système.
                  <motion.svg aria-hidden="true" viewBox="0 0 320 12" preserveAspectRatio="none" className="mt-1 block h-2.5 w-56 max-w-full sm:w-72" fill="none"><motion.path d="M2 8 C72 2 162 2 318 7" stroke="#7CCB9D" strokeWidth="3" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 1.25, duration: 0.9, ease: 'easeOut' }} /></motion.svg>
                </motion.span>
              </motion.h1>
              <motion.p initial={reduceMotion ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.82, duration: 0.65 }} className="mt-6 max-w-xl text-base leading-8 text-[#5D6B63] sm:text-lg">
                School Haïti réunit les espaces de travail de l’école dans une plateforme numérique : gestion scolaire, suivi pédagogique, administration et communication avec les familles.
              </motion.p>
              <motion.div initial={reduceMotion ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1, duration: 0.6 }} className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link to="/auth/personnel" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#0B3D2E] px-6 py-3 text-sm font-bold text-white shadow-lg shadow-[#0B3D2E]/15 transition hover:-translate-y-0.5 hover:bg-[#087C4B]">
                  Accéder à mon espace <ArrowRight className="h-4 w-4" />
                </Link>
                <button onClick={() => navigate('/adhesion-etablissement')} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#C9D8CE] bg-white px-6 py-3 text-sm font-bold text-[#0B3D2E] transition hover:bg-[#EAF7EF]">
                  Présenter mon établissement <Building2 className="h-4 w-4" />
                </button>
                <Link to="/inscription-eleve" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#C9D8CE] bg-white px-6 py-3 text-sm font-bold text-[#0B3D2E] transition hover:bg-[#EAF7EF]">
                  Demander l’inscription d’un élève <GraduationCap className="h-4 w-4" />
                </Link>
              </motion.div>
              <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#69766F]">
                <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[#087C4B]" /> Accès par espace</span>
                <span className="inline-flex items-center gap-2"><Users className="h-4 w-4 text-[#087C4B]" /> Équipe et familles</span>
                <span className="inline-flex items-center gap-2"><Globe2 className="h-4 w-4 text-[#087C4B]" /> Pensé pour Haïti</span>
              </motion.div>
            </motion.div>

            <motion.div initial={reduceMotion ? false : { opacity: 0, x: 34, scale: 0.96 }} animate={{ opacity: 1, x: 0, scale: 1 }} transition={{ duration: 0.85, delay: 0.3, ease: 'easeOut' }} className="relative mx-auto w-full max-w-xl">
              <motion.div aria-hidden="true" className="absolute -inset-5 -z-10 rounded-[2rem] bg-[#DDEFE3] blur-2xl" animate={reduceMotion ? undefined : { opacity: [0.5, 0.9, 0.5], scale: [0.98, 1.03, 0.98] }} transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }} />
              <motion.div whileHover={reduceMotion ? undefined : { y: -4, rotateX: 1.2, rotateY: -1.2 }} transition={{ type: "spring", stiffness: 160, damping: 22 }} className="overflow-hidden rounded-[1.7rem] border border-[#DCE7DF] bg-white shadow-2xl shadow-[#163B29]/10" style={{ transformPerspective: 1100 }}>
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
                  <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="mt-5 grid grid-cols-2 gap-3">
                    {[
                      ['01', 'Direction', Building2],
                      ['02', 'Enseignants', BookOpen],
                      ['03', 'Élèves & parents', Users],
                      ['04', 'Administration', ClipboardList],
                    ].map(([number, label, Icon]: any) => (
                      <motion.div key={number} variants={staggerItem} whileHover={reduceMotion ? undefined : { y: -4, scale: 1.025 }} className="rounded-xl border border-[#E5ECE7] bg-[#FAFCFA] p-3.5">
                        <div className="flex items-center justify-between"><span className="text-[10px] font-bold text-[#9AA69E]">{number}</span><Icon className="h-4 w-4 text-[#15945D]" /></div>
                        <p className="mt-3 text-xs font-bold text-[#26382D]">{label}</p>
                      </motion.div>
                    ))}
                  </motion.div>
                  <motion.div initial={reduceMotion ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.05, duration: 0.5 }} className="mt-4 rounded-xl bg-[#0B3D2E] p-4 text-white">
                    <p className="text-[10px] font-bold tracking-[0.14em] text-[#A9D8BE]">UNE PLATEFORME UNIFIÉE</p>
                    <p className="mt-1 text-sm font-semibold">Les outils essentiels de la vie scolaire, dans un même environnement.</p>
                  </motion.div>
                </div>
              </motion.div>
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.35 }} className="mt-3 text-center text-[10px] text-[#849188]">Illustration de présentation de la plateforme</motion.p>
            </motion.div>
          </div>
        </section>

        <section id="espaces" className="bg-white py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            <Reveal className="max-w-2xl">
              <p className="text-xs font-extrabold tracking-[0.18em] text-[#087C4B]">DES ACCÈS ORGANISÉS</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-[#071C15] sm:text-4xl">Chaque acteur a son espace.</h2>
              <p className="mt-4 text-sm leading-7 text-[#69766F] sm:text-base">Les accès sont structurés selon les responsabilités de chaque membre de la communauté scolaire.</p>
            </Reveal>
            <motion.div variants={staggerContainer} initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.12 }} className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {spaces.map(({ title, detail, icon: Icon }) => (
                <motion.article key={title} variants={staggerItem} whileHover={reduceMotion ? undefined : { y: -7, scale: 1.02 }} whileTap={reduceMotion ? undefined : { scale: 0.985 }} className="rounded-2xl border border-[#E3EAE5] bg-[#FBFCFB] p-5 transition-colors hover:border-[#B9D8C5] hover:shadow-lg hover:shadow-[#0B3D2E]/5">
                  <motion.div whileHover={reduceMotion ? undefined : { rotate: 7, scale: 1.1 }} transition={{ type: "spring", stiffness: 260, damping: 14 }} className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EAF7EF] text-[#087C4B]"><Icon className="h-5 w-5" /></motion.div>
                  <h3 className="mt-4 text-sm font-extrabold text-[#14251B]">{title}</h3>
                  <p className="mt-2 text-xs leading-6 text-[#69766F]">{detail}</p>
                </motion.article>
              ))}
            </motion.div>
          </div>
        </section>

        <section id="modules" className="bg-[#F1F6F2] py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            <Reveal className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-extrabold tracking-[0.18em] text-[#087C4B]">AU-DELÀ DE L’ADMINISTRATION</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-[#071C15] sm:text-4xl">Les services de la vie scolaire.</h2>
              <p className="mt-4 text-sm leading-7 text-[#69766F]">Un ensemble de modules conçu pour accompagner les activités et les besoins des établissements.</p>
            </Reveal>
            <motion.div variants={staggerContainer} initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.12 }} className="mt-9 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {modules.map(({ title, icon: Icon }) => (
                <motion.div key={title} variants={staggerItem} whileHover={reduceMotion ? undefined : { x: 5, scale: 1.015 }} className="flex min-h-[76px] items-center gap-4 rounded-xl border border-[#DFE9E1] bg-white px-5 py-4">
                  <motion.span whileHover={reduceMotion ? undefined : { rotate: -7, scale: 1.12 }} transition={{ type: "spring", stiffness: 260, damping: 14 }} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EAF7EF] text-[#087C4B]"><Icon className="h-5 w-5" /></motion.span>
                  <span className="text-sm font-bold text-[#26382D]">{title}</span>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </section>

        <section id="fondateur" className="bg-white py-16 sm:py-20">
          <Reveal className="mx-auto max-w-4xl px-5 lg:px-8">
            <div className="max-w-3xl">
              <p className="text-xs font-extrabold tracking-[0.18em] text-[#087C4B]">À L’ORIGINE DU PROJET</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-[#071C15] sm:text-4xl">Le fondateur de School Haïti</h2>
              <p className="mt-5 text-base leading-8 text-[#536159]">Guivendjy Michel est à l’origine de School Haïti, une initiative conçue pour accompagner la transformation numérique du secteur éducatif haïtien.</p>
              <p className="mt-4 text-sm leading-7 text-[#69766F]">Sa démarche repose sur une vision claire : réunir les outils essentiels de la vie scolaire dans un environnement numérique cohérent, accessible et adapté aux réalités des établissements, des équipes éducatives, des élèves et des familles.</p>
              <p className="mt-4 text-sm leading-7 text-[#69766F]">School Haïti traduit cette ambition en une plateforme intégrée qui vise à simplifier l’organisation, améliorer le suivi scolaire et faciliter la communication au sein de la communauté éducative.</p>
            </div>
          </Reveal>
        </section>

        <section id="contact" className="bg-[#F1F6F2] py-14 sm:py-16">
          <div className="mx-auto max-w-7xl px-5 lg:px-8">
            <Reveal className="max-w-2xl">
              <p className="text-xs font-extrabold tracking-[0.18em] text-[#087C4B]">CONTACT ET ASSISTANCE</p>
              <h2 className="mt-3 text-3xl font-black tracking-tight text-[#071C15] sm:text-4xl">Restons en contact.</h2>
              <p className="mt-4 text-sm leading-7 text-[#69766F]">Pour toute question concernant School Haïti, une demande d’information ou un besoin d’assistance, utilisez les coordonnées officielles ci-dessous.</p>
            </Reveal>
            <motion.div variants={staggerContainer} initial="hidden" whileInView="visible" viewport={{ once: true, amount: 0.15 }} className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <motion.a variants={staggerItem} whileHover={reduceMotion ? undefined : { y: -5 }} href="mailto:schoolhaiti07@gmail.com" className="flex items-center gap-4 rounded-2xl border border-[#DFE9E1] bg-white p-5 transition hover:border-[#B9D8C5]">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EAF7EF] text-[#087C4B]"><Mail className="h-5 w-5" /></span>
                <span><span className="block text-xs font-semibold text-[#849188]">E-mail</span><span className="mt-1 block text-sm font-bold text-[#14251B]">schoolhaiti07@gmail.com</span></span>
              </motion.a>
              <motion.div variants={staggerItem} whileHover={reduceMotion ? undefined : { y: -5 }} className="flex items-center gap-4 rounded-2xl border border-[#DFE9E1] bg-white p-5">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EAF7EF] text-[#087C4B]"><Phone className="h-5 w-5" /></span>
                <span><span className="block text-xs font-semibold text-[#849188]">Contact téléphonique</span><span className="mt-1 block text-sm font-bold text-[#14251B]">+509 4229 2126 / 5552 8787</span></span>
              </motion.div>
              <motion.a variants={staggerItem} whileHover={reduceMotion ? undefined : { y: -5 }} href="mailto:schoolhaiti07@gmail.com" className="flex items-center gap-4 rounded-2xl border border-[#DFE9E1] bg-white p-5 transition hover:border-[#B9D8C5]">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EAF7EF] text-[#087C4B]"><Mail className="h-5 w-5" /></span>
                <span><span className="block text-xs font-semibold text-[#849188]">Support</span><span className="mt-1 block text-sm font-bold text-[#14251B]">schoolhaiti07@gmail.com</span></span>
              </motion.a>
            </motion.div>
          </div>
        </section>

        <motion.section initial={reduceMotion ? false : { opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.7 }} className="relative overflow-hidden bg-[#071C15] py-14 text-white sm:py-16">
          <motion.div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full border border-white/10" animate={reduceMotion ? undefined : { rotate: -360 }} transition={{ duration: 48, repeat: Infinity, ease: 'linear' }} />
          <motion.div aria-hidden="true" className="pointer-events-none absolute -bottom-24 left-[18%] h-64 w-64 rounded-full border border-[#7CD6A6]/15" animate={reduceMotion ? undefined : { rotate: 360, scale: [1, 1.08, 1] }} transition={{ rotate: { duration: 56, repeat: Infinity, ease: 'linear' }, scale: { duration: 10, repeat: Infinity, ease: 'easeInOut' } }} />
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-7 px-5 md:flex-row md:items-center lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-extrabold tracking-[0.18em] text-[#7CD6A6]">REJOINDRE SCHOOL HAÏTI</p>
              <h2 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">Votre établissement souhaite rejoindre la plateforme ?</h2>
              <p className="mt-3 text-sm leading-7 text-[#C1D0C6]">Transmettez les informations de votre école pour soumettre une demande d’adhésion.</p>
            </div>
            <button onClick={() => navigate('/adhesion-etablissement')} className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-xl bg-[#00B96B] px-6 py-3 text-sm font-extrabold text-[#062719] transition hover:bg-[#70DDA6]">
              Inscrire une école <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </motion.section>
      </main>

      <Reveal><footer className="border-t border-[#E3EAE5] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-5 py-7 text-xs text-[#69766F] sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <div className="flex items-center gap-2.5"><img src="/school-haiti.svg" alt="" className="h-8 w-8 object-contain" /><span className="font-bold text-[#26382D]">SCHOOL HAÏTI</span></div>
          <p>Tout l’établissement. Un seul système.</p>
          <p>schoolhaiti07@gmail.com · +509 4229 2126 / 5552 8787</p>
          <Link to="/auth/personnel" className="font-bold text-[#087C4B] hover:underline">Accès à la plateforme</Link>
        </div>
      </footer></Reveal>
    </div>
    </MotionConfig>
  );
};

export default PublicPortal;
