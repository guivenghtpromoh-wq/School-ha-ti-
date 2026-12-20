import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  Award,
  BookOpen,
  Building2,
  CalendarDays,
  ClipboardCheck,
  FileText,
  GraduationCap,
  MessageSquare,
  Users,
  Wallet,
} from 'lucide-react';

type SchoolRole = 'DIRECTION' | 'ADMINISTRATION' | 'COMPTABILITE' | 'RH' | 'SERVICES_SCOLAIRES' | 'PROFESSEUR' | 'ELEVE' | 'PARENT';

type DashboardStats = {
  studentsCount?: number;
  teachersCount?: number;
  classesCount?: number;
  invoicesCount?: number;
  paymentsCount?: number;
  hasOpenRegister?: boolean;
  totalCashBalance?: string;
};

type Props = {
  role: SchoolRole;
  name: string;
  organizationName?: string;
  stats: DashboardStats | null;
  onNavigate: (tab: string) => void;
  language: 'fr' | 'ht';
};

type Action = {
  tab: string;
  title: string;
  description: string;
  icon: React.ElementType;
};

const copy = {
  fr: {
    DIRECTION: {
      title: 'Pilotage de l’établissement',
      description: 'Vue générale des activités scolaires et accès aux outils de gestion.',
      actions: [
        { tab: 'PERSONNEL', title: 'Personnel et enseignants', description: 'Dossiers, affectations et suivi de l’équipe.', icon: Users },
        { tab: 'CLASSES_SUBJECTS', title: 'Classes et matières', description: 'Organisation pédagogique de l’établissement.', icon: GraduationCap },
        { tab: 'ATTENDANCE', title: 'Présences', description: 'Consulter et suivre les appels par classe.', icon: ClipboardCheck },
        { tab: 'GRADES', title: 'Notes et examens', description: 'Suivre les évaluations et les résultats.', icon: Award },
        { tab: 'FINANCE', title: 'Finances scolaires', description: 'Accéder à la caisse et aux opérations financières.', icon: Wallet },
        { tab: 'AUDIT', title: 'Journal d’audit', description: 'Consulter les opérations enregistrées.', icon: Activity },
      ],
    },
    ADMINISTRATION: {
      title: 'Espace Administration',
      description: 'Gestion des dossiers scolaires, des admissions et des opérations administratives quotidiennes.',
      actions: [
        { tab: 'STUDENTS', title: 'Dossiers des élèves', description: 'Consulter et traiter les dossiers scolaires autorisés.', icon: GraduationCap },
        { tab: 'GUARDIANS', title: 'Parents et tuteurs', description: 'Gérer les liens entre les familles et les élèves.', icon: Users },
        { tab: 'DOCUMENTS', title: 'Documents scolaires', description: 'Gérer les dossiers, certificats et documents de l’établissement.', icon: FileText },
        { tab: 'OPERATIONS', title: 'Admissions et opérations', description: 'Traiter les admissions et les opérations administratives.', icon: ClipboardCheck },
        { tab: 'MESSAGES', title: 'Communications', description: 'Échanger avec les interlocuteurs autorisés.', icon: MessageSquare },
      ],
    },
    COMPTABILITE: {
      title: 'Espace Comptabilité et Finances',
      description: 'Gestion des factures, des encaissements, des reçus et du suivi comptable.',
      actions: [
        { tab: 'FINANCE', title: 'Gestion financière', description: 'Accéder aux opérations autorisées de caisse et de facturation.', icon: Wallet },
        { tab: 'MESSAGES', title: 'Communications', description: 'Échanger avec la direction et les familles autorisées.', icon: MessageSquare },
      ],
    },
    RH: {
      title: 'Espace Ressources humaines',
      description: 'Suivi des dossiers du personnel, des contrats, des congés et de la paie selon vos autorisations.',
      actions: [
        { tab: 'OPERATIONS', title: 'Gestion RH', description: 'Consulter et traiter les opérations RH autorisées.', icon: Users },
        { tab: 'MESSAGES', title: 'Communications', description: 'Échanger avec les interlocuteurs autorisés.', icon: MessageSquare },
      ],
    },
    SERVICES_SCOLAIRES: {
      title: 'Espace Services scolaires',
      description: 'Coordination des services de l’établissement et suivi des opérations quotidiennes.',
      actions: [
        { tab: 'OPERATIONS', title: 'Services de l’établissement', description: 'Gérer les services autorisés : internat, infirmerie, bibliothèque, transport, cantine, stocks et maintenance.', icon: Building2 },
        { tab: 'MESSAGES', title: 'Communications', description: 'Échanger avec les interlocuteurs autorisés.', icon: MessageSquare },
      ],
    },
    PROFESSEUR: {
      title: 'Espace pédagogique',
      description: 'Vos outils de cours, de suivi des classes et d’évaluation.',
      actions: [
        { tab: 'TIMETABLE', title: 'Mon emploi du temps', description: 'Consulter les horaires et les séances prévues.', icon: CalendarDays },
        { tab: 'ATTENDANCE', title: 'Faire l’appel', description: 'Enregistrer les présences des classes autorisées.', icon: ClipboardCheck },
        { tab: 'COURSES', title: 'Cours et devoirs', description: 'Préparer les contenus et suivre les travaux.', icon: BookOpen },
        { tab: 'GRADES', title: 'Saisie des notes', description: 'Saisir et consulter les évaluations autorisées.', icon: Award },
        { tab: 'BULLETINS', title: 'Bulletins', description: 'Consulter les relevés et résultats publiés.', icon: FileText },
        { tab: 'MESSAGES', title: 'Communications', description: 'Échanger avec les membres autorisés.', icon: MessageSquare },
      ],
    },
    ELEVE: {
      title: 'Mon parcours scolaire',
      description: 'Retrouvez les cours, les devoirs, les résultats et les informations de votre scolarité.',
      actions: [
        { tab: 'COURSES', title: 'Mes cours et devoirs', description: 'Consulter les ressources et travaux disponibles.', icon: BookOpen },
        { tab: 'TIMETABLE', title: 'Mon emploi du temps', description: 'Voir les cours et les horaires publiés.', icon: CalendarDays },
        { tab: 'GRADES', title: 'Mes résultats', description: 'Consulter les notes rendues accessibles.', icon: Award },
        { tab: 'BULLETINS', title: 'Mes bulletins', description: 'Accéder aux bulletins publiés.', icon: FileText },
        { tab: 'ATTENDANCE', title: 'Mes présences', description: 'Consulter le suivi de présence disponible.', icon: ClipboardCheck },
        { tab: 'MESSAGES', title: 'Mes messages', description: 'Consulter les communications de l’établissement.', icon: MessageSquare },
      ],
    },
    PARENT: {
      title: 'Suivi de la scolarité familiale',
      description: 'Accédez aux informations scolaires des enfants qui vous sont rattachés.',
      actions: [
        { tab: 'ATTENDANCE', title: 'Suivi des présences', description: 'Consulter les absences et présences accessibles.', icon: ClipboardCheck },
        { tab: 'GRADES', title: 'Résultats scolaires', description: 'Suivre les notes publiées des enfants liés.', icon: Award },
        { tab: 'BULLETINS', title: 'Bulletins scolaires', description: 'Consulter les bulletins disponibles.', icon: FileText },
        { tab: 'TIMETABLE', title: 'Emploi du temps', description: 'Voir les horaires communiqués par l’école.', icon: CalendarDays },
        { tab: 'FINANCE', title: 'Frais de scolarité', description: 'Consulter les factures et paiements autorisés.', icon: Wallet },
        { tab: 'MESSAGES', title: 'Contacter l’établissement', description: 'Échanger avec les interlocuteurs autorisés.', icon: MessageSquare },
      ],
    },
  },
  ht: {
    DIRECTION: {
      title: 'Jesyon etablisman an',
      description: 'Apèsi sou aktivite lekòl la ak zouti administrasyon yo.',
      actions: [
        { tab: 'PERSONNEL', title: 'Pèsonèl ak pwofesè', description: 'Dosye, afektasyon ak swivi ekip la.', icon: Users },
        { tab: 'CLASSES_SUBJECTS', title: 'Klas ak matyè', description: 'Òganizasyon pedagojik lekòl la.', icon: GraduationCap },
        { tab: 'ATTENDANCE', title: 'Prezans', description: 'Swiv apèl nan klas yo.', icon: ClipboardCheck },
        { tab: 'GRADES', title: 'Nòt ak egzamen', description: 'Swiv evalyasyon ak rezilta yo.', icon: Award },
        { tab: 'FINANCE', title: 'Finans lekòl la', description: 'Aksede kès ak operasyon finansye yo.', icon: Wallet },
        { tab: 'AUDIT', title: 'Jounal odit', description: 'Konsilte operasyon ki anrejistre yo.', icon: Activity },
      ],
    },
    ADMINISTRATION: {
      title: 'Espas Administrasyon',
      description: 'Jesyon dosye elèv, admisyon ak operasyon administratif chak jou.',
      actions: [
        { tab: 'STUDENTS', title: 'Dosye elèv yo', description: 'Konsilte epi trete dosye lekòl ki otorize yo.', icon: GraduationCap },
        { tab: 'GUARDIANS', title: 'Paran ak responsab', description: 'Jere lyen ant fanmi yo ak elèv yo.', icon: Users },
        { tab: 'DOCUMENTS', title: 'Dokiman lekòl', description: 'Jere dosye, sètifika ak dokiman lekòl la.', icon: FileText },
        { tab: 'OPERATIONS', title: 'Admisyon ak operasyon', description: 'Trete admisyon ak operasyon administratif yo.', icon: ClipboardCheck },
        { tab: 'MESSAGES', title: 'Kominikasyon', description: 'Kominike ak moun ki otorize yo.', icon: MessageSquare },
      ],
    },
    COMPTABILITE: {
      title: 'Espas Kontablite ak Finans',
      description: 'Jesyon fakti, peman, resi ak swivi kontablite.',
      actions: [
        { tab: 'FINANCE', title: 'Jesyon finansye', description: 'Aksede operasyon kès ak fakti ou gen dwa jere yo.', icon: Wallet },
        { tab: 'MESSAGES', title: 'Kominikasyon', description: 'Kominike ak direksyon ak fanmi ki otorize yo.', icon: MessageSquare },
      ],
    },
    RH: {
      title: 'Espas Resous Imèn',
      description: 'Swivi dosye pèsonèl, kontra, konje ak salè selon otorizasyon ou.',
      actions: [
        { tab: 'OPERATIONS', title: 'Jesyon RH', description: 'Konsilte epi trete operasyon RH ki otorize yo.', icon: Users },
        { tab: 'MESSAGES', title: 'Kominikasyon', description: 'Kominike ak moun ki otorize yo.', icon: MessageSquare },
      ],
    },
    SERVICES_SCOLAIRES: {
      title: 'Espas Sèvis Lekòl',
      description: 'Kowòdone sèvis lekòl la epi suiv operasyon chak jou yo.',
      actions: [
        { tab: 'OPERATIONS', title: 'Sèvis etablisman an', description: 'Jere sèvis ki otorize yo: internat, enfimyè, bibliyotèk, transpò, kantin, stok ak antretyen.', icon: Building2 },
        { tab: 'MESSAGES', title: 'Kominikasyon', description: 'Kominike ak moun ki otorize yo.', icon: MessageSquare },
      ],
    },
    PROFESSEUR: {
      title: 'Espas pedagojik',
      description: 'Zouti pou kou, swivi klas ak evalyasyon ou yo.',
      actions: [
        { tab: 'TIMETABLE', title: 'Orè mwen', description: 'Konsilte orè ak sesyon ki prevwa yo.', icon: CalendarDays },
        { tab: 'ATTENDANCE', title: 'Fè apèl', description: 'Anrejistre prezans nan klas ou gen dwa antre ladan yo.', icon: ClipboardCheck },
        { tab: 'COURSES', title: 'Kou ak devwa', description: 'Prepare kontni epi suiv travay yo.', icon: BookOpen },
        { tab: 'GRADES', title: 'Antre nòt', description: 'Antre epi konsilte evalyasyon ki otorize yo.', icon: Award },
        { tab: 'BULLETINS', title: 'Bilten', description: 'Konsilte rezilta ki pibliye yo.', icon: FileText },
        { tab: 'MESSAGES', title: 'Mesaj', description: 'Kominike ak moun ou gen otorizasyon pale ak yo.', icon: MessageSquare },
      ],
    },
    ELEVE: {
      title: 'Chemen lekòl mwen',
      description: 'Jwenn kou, devwa, rezilta ak enfòmasyon sou etid ou.',
      actions: [
        { tab: 'COURSES', title: 'Kou ak devwa mwen', description: 'Konsilte resous ak travay ki disponib yo.', icon: BookOpen },
        { tab: 'TIMETABLE', title: 'Orè mwen', description: 'Gade kou ak lè yo pibliye yo.', icon: CalendarDays },
        { tab: 'GRADES', title: 'Rezilta mwen', description: 'Konsilte nòt ki disponib yo.', icon: Award },
        { tab: 'BULLETINS', title: 'Bilten mwen', description: 'Aksede bilten ki pibliye yo.', icon: FileText },
        { tab: 'ATTENDANCE', title: 'Prezans mwen', description: 'Konsilte swivi prezans ki disponib la.', icon: ClipboardCheck },
        { tab: 'MESSAGES', title: 'Mesaj mwen', description: 'Konsilte mesaj lekòl la voye yo.', icon: MessageSquare },
      ],
    },
    PARENT: {
      title: 'Swivi lekòl fanmi an',
      description: 'Aksede enfòmasyon lekòl timoun ki asosye ak kont ou.',
      actions: [
        { tab: 'ATTENDANCE', title: 'Swivi prezans', description: 'Konsilte absans ak prezans ki disponib yo.', icon: ClipboardCheck },
        { tab: 'GRADES', title: 'Rezilta lekòl', description: 'Swiv nòt timoun ki asosye yo.', icon: Award },
        { tab: 'BULLETINS', title: 'Bilten lekòl', description: 'Konsilte bilten ki disponib yo.', icon: FileText },
        { tab: 'TIMETABLE', title: 'Orè lekòl', description: 'Gade orè lekòl la kominike yo.', icon: CalendarDays },
        { tab: 'FINANCE', title: 'Frè lekòl', description: 'Konsilte fakti ak peman ou gen dwa wè yo.', icon: Wallet },
        { tab: 'MESSAGES', title: 'Kontakte lekòl la', description: 'Kominike ak moun ki otorize yo.', icon: MessageSquare },
      ],
    },
  },
} as const;

const labels = {
  fr: { students: 'Élèves inscrits', teachers: 'Enseignants', classes: 'Classes actives', noData: 'Donnée non disponible' },
  ht: { students: 'Elèv ki enskri', teachers: 'Pwofesè', classes: 'Klas aktif', noData: 'Done pa disponib' },
};

export const RoleOverview: React.FC<Props> = ({ role, name, organizationName, stats, language }) => {
  const content = copy[language][role];
  const words = labels[language];
  const reduceMotion = useReducedMotion();
  const metrics = role === 'DIRECTION' ? [
    { label: words.students, value: stats?.studentsCount, note: language === 'fr' ? 'Effectif inscrit' : 'Kantite elèv ki enskri', icon: GraduationCap, tone: 'blue' },
    { label: words.teachers, value: stats?.teachersCount, note: language === 'fr' ? 'Équipe pédagogique' : 'Ekip pedagojik la', icon: Users, tone: 'green' },
    { label: words.classes, value: stats?.classesCount, note: language === 'fr' ? 'Groupes actifs' : 'Gwoup aktif yo', icon: Building2, tone: 'violet' },
  ] : [];

  const cardTones: Record<string, string> = {
    blue: 'from-[#2563EB] to-[#1D4ED8]',
    green: 'from-[#16A36A] to-[#087C4B]',
    violet: 'from-[#7C3AED] to-[#5B21B6]',
  };

  return (
    <motion.section
      className="mx-auto w-full max-w-[1440px] space-y-6"
      aria-labelledby="role-overview-title"
      initial={reduceMotion ? false : { opacity: 0, y: 22 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.65, ease: 'easeOut' }}
    >
      <motion.header
        className="relative isolate overflow-hidden rounded-[22px] bg-[#071C15] px-5 py-7 text-white sm:px-8 sm:py-9"
        initial={reduceMotion ? false : { opacity: 0, y: 18, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.75, ease: 'easeOut' }}
      >
        <motion.span className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full border border-white/10"
          animate={reduceMotion ? undefined : { rotate: 360 }} transition={{ duration: 46, repeat: Infinity, ease: 'linear' }} aria-hidden="true" />
        <motion.span className="pointer-events-none absolute -right-2 -top-10 h-40 w-40 rounded-full border border-[#F2C94C]/30"
          animate={reduceMotion ? undefined : { scale: [1, 1.08, 1], opacity: [0.45, 0.9, 0.45] }} transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }} aria-hidden="true" />
        <motion.span className="pointer-events-none absolute bottom-[-90px] right-[22%] h-44 w-44 rounded-full bg-[#0B754B]/25 blur-3xl"
          animate={reduceMotion ? undefined : { x: [0, 24, 0], y: [0, -12, 0] }} transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }} aria-hidden="true" />
        <motion.p className="relative flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#C9E4D5]"
          initial={reduceMotion ? false : { opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.12, duration: 0.5 }}>
          <motion.span className="h-2 w-2 rounded-full bg-[#F2C94C]" animate={reduceMotion ? undefined : { scale: [1, 1.5, 1] }} transition={{ duration: 2.2, repeat: Infinity }} />
          {organizationName || 'SCHOOL HAÏTI'}
        </motion.p>
        <motion.h2 id="role-overview-title" className="relative mt-4 text-[27px] font-semibold leading-tight tracking-[-0.035em] sm:text-3xl"
          initial={reduceMotion ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.6 }}>
          {language === 'fr' ? 'Bonjour' : 'Bonjou'}, {name}
        </motion.h2>
        <motion.h3 className="relative mt-3 max-w-2xl text-base font-semibold text-white sm:text-lg"
          initial={reduceMotion ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, duration: 0.55 }}>{content.title}</motion.h3>
        <motion.p className="relative mt-1 max-w-2xl text-sm leading-6 text-[#D2DFD8]"
          initial={reduceMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4, duration: 0.55 }}>{content.description}</motion.p>
        <motion.div className="relative mt-6 h-[3px] w-14 origin-left rounded-full bg-[#F2C94C]"
          initial={reduceMotion ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 0.55, duration: 0.8, ease: 'easeOut' }} />
      </motion.header>

      {metrics.length > 0 && (
        <motion.div className="grid grid-cols-1 gap-4 sm:grid-cols-3" variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.12, delayChildren: 0.08 } } }} initial="hidden" animate="visible">
          {metrics.map((metric) => {
            const Icon = metric.icon;
            return (
              <motion.article key={metric.label}
                className={`relative isolate overflow-hidden rounded-2xl bg-gradient-to-br ${cardTones[metric.tone]} p-5 text-white shadow-lg shadow-[#10251B]/10`}
                variants={{ hidden: { opacity: 0, y: 24, scale: 0.96 }, visible: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.6, ease: 'easeOut' } } }}
                whileHover={reduceMotion ? undefined : { y: -5, scale: 1.015 }}
                transition={{ type: 'spring', stiffness: 260, damping: 22 }}
              >
                <motion.span className="pointer-events-none absolute -right-7 -top-8 h-28 w-28 rounded-full border border-white/15" animate={reduceMotion ? undefined : { rotate: 360 }} transition={{ duration: 32, repeat: Infinity, ease: 'linear' }} />
                <div className="relative flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-white/75">{metric.label}</p>
                    <p className="mt-3 text-3xl font-bold tracking-tight tabular-nums">{typeof metric.value === 'number' ? metric.value.toLocaleString(language === 'fr' ? 'fr-FR' : 'ht-HT') : words.noData}</p>
                    <p className="mt-2 text-xs text-white/75">{metric.note}</p>
                  </div>
                  <motion.span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/20"
                    whileHover={reduceMotion ? undefined : { rotate: 12, scale: 1.1 }}>
                    <Icon size={23} strokeWidth={1.8} aria-hidden="true" />
                  </motion.span>
                </div>
              </motion.article>
            );
          })}
        </motion.div>
      )}

      <motion.div
        className="relative overflow-hidden rounded-2xl border border-[#E1E7E3] bg-white px-5 py-5 shadow-sm sm:px-6"
        initial={reduceMotion ? false : { opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.48, duration: 0.65, ease: 'easeOut' }}
      >
        <motion.div className="absolute inset-x-0 top-0 h-[3px] origin-left bg-gradient-to-r from-[#087C4B] via-[#F2C94C] to-[#2563EB]"
          initial={reduceMotion ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 0.65, duration: 1.1, ease: 'easeInOut' }} />
        <div className="flex items-start gap-4">
          <motion.div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EAF7EF] text-[#087C4B]"
            animate={reduceMotion ? undefined : { y: [0, -3, 0] }} transition={{ duration: 3.5, repeat: Infinity, ease: 'easeInOut' }}>
            <Activity size={21} strokeWidth={1.8} />
          </motion.div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#17251D]">{language === 'fr' ? 'Vue synthétique de votre espace' : 'Apèsi sou espas ou'}</h3>
            <p className="mt-1 text-sm leading-6 text-[#69766F]">
              {language === 'fr'
                ? 'Les indicateurs et graphiques seront affichés ici à partir des données réelles auxquelles votre compte est autorisé à accéder.'
                : 'Endikatè ak grafik yo ap parèt isit la apati done reyèl kont ou gen otorizasyon pou konsilte.'}
            </p>
          </div>
        </div>
        <div className="mt-5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#829087]">
          <motion.span className="h-1.5 w-1.5 rounded-full bg-[#0A9B61]" animate={reduceMotion ? undefined : { opacity: [0.35, 1, 0.35] }} transition={{ duration: 2, repeat: Infinity }} />
          {language === 'fr' ? 'Données réelles uniquement' : 'Done reyèl sèlman'}
        </div>
      </motion.div>
    </motion.section>
  );
};

export default RoleOverview;
