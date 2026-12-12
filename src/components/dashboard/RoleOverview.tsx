import React from 'react';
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

export const RoleOverview: React.FC<Props> = ({ role, name, organizationName, stats, onNavigate, language }) => {
  const content = copy[language][role];
  const words = labels[language];

  return (
    <section className="space-y-6" aria-labelledby="role-overview-title">
      <header className="border-b border-[#E4E9E6] pb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#527064]">{organizationName || 'SCHOOL HAÏT'}</p>
        <h2 id="role-overview-title" className="mt-2 text-2xl font-semibold tracking-tight text-[#14231D]">
          {language === 'fr' ? 'Bonjour' : 'Bonjou'}, {name}
        </h2>
        <h3 className="mt-4 text-base font-semibold text-[#14231D]">{content.title}</h3>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-[#66736C]">{content.description}</p>
      </header>

      {role === 'DIRECTION' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { label: words.students, value: stats?.studentsCount },
            { label: words.teachers, value: stats?.teachersCount },
            { label: words.classes, value: stats?.classesCount },
          ].map((metric) => (
            <div key={metric.label} className="border border-[#E1E7E3] bg-white p-4">
              <p className="text-xs font-medium text-[#66736C]">{metric.label}</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-[#14231D]">
                {typeof metric.value === 'number' ? metric.value : words.noData}
              </p>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {content.actions.map((action: Action) => {
          const Icon = action.icon;
          return (
    <section className="mx-auto w-full max-w-[1440px] space-y-7" aria-labelledby="role-overview-title">
      <header className="relative overflow-hidden rounded-[22px] bg-[#071C15] px-5 py-7 text-white sm:px-8 sm:py-9">
        <span className="absolute -right-10 -top-16 h-56 w-56 rounded-full border border-white/10" aria-hidden="true" />
        <span className="absolute -right-2 -top-8 h-36 w-36 rounded-full border border-[#F2C94C]/30" aria-hidden="true" />
        <p className="relative flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#C9E4D5]">
          <span className="h-2 w-2 rounded-full bg-[#F2C94C]" />
          {organizationName || 'SCHOOL HAÏT'}
        </p>
        <h2 id="role-overview-title" className="relative mt-4 text-[27px] font-semibold leading-tight tracking-[-0.035em] sm:text-3xl">
          {language === 'fr' ? 'Bonjour' : 'Bonjou'}, {name}
        </h2>
        <h3 className="relative mt-3 max-w-2xl text-base font-semibold text-white sm:text-lg">{content.title}</h3>
        <p className="relative mt-1 max-w-2xl text-sm leading-6 text-[#D2DFD8]">{content.description}</p>
        <div className="relative mt-6 h-[3px] w-14 rounded-full bg-[#F2C94C]" />
      </header>

      {role === 'DIRECTION' && (
        <div className="grid grid-cols-1 gap-0 overflow-hidden rounded-xl border border-[#E1E7E3] bg-white sm:grid-cols-3">
          {[
            { label: words.students, value: stats?.studentsCount },
            { label: words.teachers, value: stats?.teachersCount },
            { label: words.classes, value: stats?.classesCount },
          ].map((metric, index) => (
            <div key={metric.label} className={'px-5 py-4 ' + (index ? 'border-t border-[#E8EDE9] sm:border-l sm:border-t-0' : '')}>
              <p className="text-xs font-medium text-[#68766E]">{metric.label}</p>
              <p className="mt-2 text-[27px] font-semibold tracking-tight tabular-nums text-[#10251B]">
                {typeof metric.value === 'number' ? metric.value : words.noData}
              </p>
            </div>
          ))}
        </div>
      )}

      <section aria-labelledby="overview-actions-title" className="overflow-hidden rounded-xl border border-[#E1E7E3] bg-white">
        <div className="flex items-end justify-between gap-3 border-b border-[#E8EDE9] px-5 py-4 sm:px-6">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8A968F]">{language === 'fr' ? 'Votre espace de travail' : 'Espas travay ou'}</p>
            <h3 id="overview-actions-title" className="mt-1 text-base font-semibold tracking-tight text-[#10251B]">
              {language === 'fr' ? 'Accès aux rubriques' : 'Aksè ak seksyon yo'}
            </h3>
          </div>
          <span className="hidden rounded-full bg-[#EAF7EF] px-3 py-1 text-[11px] font-semibold text-[#087C4B] sm:inline-flex">
            {content.actions.length} {language === 'fr' ? 'rubriques' : 'seksyon'}
          </span>
        </div>
        <div className="divide-y divide-[#EDF0ED]">
          {content.actions.map((action: Action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.tab}
                type="button"
                onClick={() => onNavigate(action.tab)}
                className="group flex min-h-[82px] w-full items-center gap-4 border-l-[3px] border-l-transparent px-5 py-4 text-left transition-colors hover:border-l-[#F2C94C] hover:bg-[#F7FBF8] focus:outline-none focus-visible:bg-[#F7FBF8] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00A85F] sm:px-6"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF7EF] text-[#087C4B] transition-colors group-hover:bg-[#DDF3E5]">
                  <Icon size={19} strokeWidth={1.9} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-[#17251D]">{action.title}</span>
                  <span className="mt-1 block text-xs leading-5 text-[#69766F]">{action.description}</span>
                </span>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#87948C] transition-colors group-hover:bg-[#F2C94C] group-hover:text-[#10251B]" aria-hidden="true">
                  <span className="text-xl leading-none">›</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </section>
  );
};

export default RoleOverview;
