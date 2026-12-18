import React, { createContext, useContext, useEffect, useState } from 'react';

export type Language = 'fr' | 'ht';

export const getInitialLanguage = (): Language => {
  try {
    const stored = window.localStorage.getItem('school_hait_lang');
    return stored === 'fr' || stored === 'ht' ? stored : 'fr';
  } catch {
    return 'fr';
  }
};

export const translations: Record<string, Record<Language, string>> = {
  dashboard: { fr: 'Tableau de bord', ht: 'Tablo de bò' },
  my_space: { fr: 'Mon Espace', ht: 'Espas mwen' },
  students: { fr: 'Élèves', ht: 'Elèv yo' },
  teachers: { fr: 'Professeurs', ht: 'Pwofesè yo' },
  classes_subjects: { fr: 'Classes & Matières', ht: 'Klas & Matyè yo' },
  timetable: { fr: 'Emploi du temps', ht: 'Orè kou yo' },
  attendance: { fr: 'Présence', ht: 'Prezans / Apèl' },
  take_attendance: { fr: 'Faire l’appel', ht: 'Fè apèl la' },
  grades_exams: { fr: 'Notes & Examens', ht: 'Nòt & Egzamen' },
  grades_entry: { fr: 'Saisie des notes', ht: 'Mete nòt yo' },
  my_grades: { fr: 'Mes Notes', ht: 'Nòt mwen yo' },
  report_cards: { fr: 'Bulletins', ht: 'Bilten yo' },
  courses_homework: { fr: 'Cours & Devoirs', ht: 'Kou & Devwa' },
  cash_finance: { fr: 'Caisse & Finances', ht: 'Kès & Finans' },
  e2ee_messages: { fr: 'Messages E2EE', ht: 'Mesaj Chifre (E2EE)' },
  audit_log: { fr: 'Journal d’audit', ht: 'Jounal Odit' },
  logout: { fr: 'Déconnexion', ht: 'Dekonekte' },
  welcome: { fr: 'Bienvenue', ht: 'Byenvini' },
  role_direction: { fr: 'Direction Générale', ht: 'Direksyon Jeneral' },
  role_administration: { fr: 'Administration scolaire', ht: 'Administrasyon lekòl' },
  role_comptabilite: { fr: 'Comptabilité', ht: 'Kontablite' },
  role_rh: { fr: 'Ressources humaines', ht: 'Resous Imèn' },
  role_services_scolaires: { fr: 'Services scolaires', ht: 'Sèvis lekòl' },
  role_teacher: { fr: 'Enseignant', ht: 'Pwofesè' },
  role_student: { fr: 'Élève', ht: 'Elèv' },
  role_parent: { fr: 'Parent d’élève', ht: 'Paran Elèv' },
  invoices: { fr: 'Factures scolarité', ht: 'Fakti lekòl' },
  cash_counter: { fr: 'Guichet Encaissement Espèces', ht: 'Gichè Peman Lajan Kach' },
  receipts_history: { fr: 'Historique des reçus', ht: 'Istorik Resi yo' },
  accounting_journal: { fr: 'Journal Comptable', ht: 'Jounal Kontablite' },
  cash_payment_mode: { fr: 'Paiement en espèces (CASH)', ht: 'Peman an lajan kach (CASH)' },
  amount_received: { fr: 'Montant encaissé', ht: 'Kantite lajan ki resevwa' },
  balance_remaining: { fr: 'Solde restant', ht: 'Rès lajan ki rete' },
  print_receipt: { fr: 'Imprimer la quittance', ht: 'Enprime resi a' },
  official_report_card: { fr: 'BULLETIN DE NOTES OFFICIEL', ht: 'BILTEN NÒT OFISYÈL' },
  general_average: { fr: 'Moyenne Générale', ht: 'Mwayèn Jeneral' },
  rank: { fr: 'Rang', ht: 'Pozisyon / Rang' },
  mention: { fr: 'Mention', ht: 'Apresyasyon' },
  calculate_bulletins: { fr: 'Calculer et générer les bulletins', ht: 'Kalkile epi pwodui bilten yo' },
  audio_call: { fr: 'Appel vocal sécurisé', ht: 'Apèl vwa an sekirite' },
  video_call: { fr: 'Appel vidéo sécurisé', ht: 'Apèl videyo an sekirite' },
  call_incoming: { fr: 'Appel entrant...', ht: 'Apèl k ap antre...' },
  answer: { fr: 'Décrocher', ht: 'Reponn' },
  decline: { fr: 'Refuser', ht: 'Refize' },
  end_call: { fr: 'Raccrocher', ht: 'Koupe apèl la' },
  vc_room: { fr: 'Salle de classe virtuelle', ht: 'Sal klas vityèl' },
  vc_prepare_media: { fr: 'Préparation de la caméra et du microphone…', ht: 'Preparasyon kamera ak mikwofòn…' },
  vc_camera_audio_only: { fr: 'Caméra indisponible : connexion audio uniquement.', ht: 'Kamera pa disponib : koneksyon odyo sèlman.' },
  vc_video_only: { fr: 'Microphone indisponible : connexion vidéo uniquement.', ht: 'Mikwofòn pa disponib : koneksyon videyo sèlman.' },
  vc_media_permission: { fr: 'Autorisez le microphone ou la caméra pour rejoindre la séance.', ht: 'Pèmèt mikwofòn oswa kamera a pou antre nan sesyon an.' },
  vc_connecting: { fr: 'Connexion à la salle…', ht: 'Koneksyon ak sal la…' },
  vc_connected: { fr: 'Séance connectée.', ht: 'Sesyon an konekte.' },
  vc_network_error: { fr: 'Connexion à la salle interrompue.', ht: 'Koneksyon ak sal la koupe.' },
  vc_network_unstable: { fr: 'Connexion réseau instable. Vérifiez votre connexion.', ht: 'Rezo a pa estab. Verifye koneksyon ou.' },
  vc_room_full: { fr: 'La salle a atteint sa capacité maximale de 6 participants.', ht: 'Sal la rive nan limit 6 patisipan.' },
  vc_session_unavailable: { fr: 'Cette séance est indisponible ou vous n’êtes pas autorisé à y participer.', ht: 'Sesyon sa a pa disponib oswa ou pa gen otorizasyon pou patisipe ladan l.' },
  vc_room_busy: { fr: 'La salle est occupée. Réessayez.', ht: 'Sal la okipe. Eseye ankò.' },
  vc_access_denied: { fr: 'Accès à la salle refusé.', ht: 'Yo refize aksè nan sal la.' },
  vc_participant: { fr: 'Participant', ht: 'Patisipan' },
  vc_peer_connecting: { fr: 'connexion…', ht: 'koneksyon…' },
  vc_you: { fr: 'Vous', ht: 'Ou menm' },
  vc_audio_only: { fr: 'audio uniquement', ht: 'odyo sèlman' },
  vc_participants: { fr: 'participants', ht: 'patisipan' },
  vc_mute: { fr: 'Couper le micro', ht: 'Fèmen mikwofòn nan' },
  vc_unmute: { fr: 'Activer le micro', ht: 'Limen mikwofòn nan' },
  vc_camera_off: { fr: 'Couper la caméra', ht: 'Fèmen kamera a' },
  vc_camera_on: { fr: 'Activer la caméra', ht: 'Limen kamera a' },
  vc_leave: { fr: 'Quitter la classe', ht: 'Kite klas la' },
  vc_direct_note: { fr: 'Connexion directe entre participants. Qualité et stabilité selon le réseau et les capacités de l’appareil.', ht: 'Koneksyon dirèk ant patisipan yo. Kalite a depann de rezo a ak kapasite aparèy la.' },
  vc_join: { fr: 'Rejoindre la visioconférence', ht: 'Antre nan videyokonferans lan' },
};

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(getInitialLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    try {
      window.localStorage.setItem('school_hait_lang', lang);
    } catch {
      // The current session still works when browser storage is unavailable.
    }
  };

  const t = (key: string): string => {
    if (translations[key] && translations[key][language]) {
      return translations[key][language];
    }
    return key;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = (): LanguageContextType => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
