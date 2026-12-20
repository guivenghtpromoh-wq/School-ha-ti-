/**
 * School Haïti Messages — custom SVG icon library.
 *
 * Drawn for this module on a 24 × 24 grid (2 px live-area padding),
 * stroke 1.8 px, round caps & joins, `currentColor` so every icon is themeable.
 * `active` holds the filled / selected variant when one is needed.
 * No third-party icon set is used.
 */

export type IconCategory =
  | 'navigation' | 'conversations' | 'messages' | 'reactions' | 'media' | 'calls'
  | 'groups' | 'communities' | 'status' | 'security' | 'settings';

export interface IconDef {
  category: IconCategory;
  label: { fr: string; ht: string };
  body: string;
  active?: string;
}

const F = 'fill="currentColor" stroke="none"';

export const icons = {
  /* ------------------------------------------------------------ navigation (14) */
  updates: {
    category: 'navigation', label: { fr: 'Actualités', ht: 'Nouvèl' },
    body: '<circle cx="12" cy="12" r="8.2" stroke-dasharray="4.6 2.2"/><circle cx="12" cy="12" r="3.4"/>',
    active: `<circle cx="12" cy="12" r="8.2" stroke-dasharray="4.6 2.2"/><circle cx="12" cy="12" r="4.2" ${F}/>`,
  },
  calls: {
    category: 'navigation', label: { fr: 'Appels', ht: 'Apèl' },
    body: '<path d="M8.1 3.6 9.9 7.7a1.5 1.5 0 0 1-.4 1.7l-1.6 1.3a11.4 11.4 0 0 0 5.4 5.4l1.3-1.6a1.5 1.5 0 0 1 1.7-.4l4.1 1.8a1.5 1.5 0 0 1 .9 1.6l-.4 2a2 2 0 0 1-2 1.6C10.6 21 3 13.4 3 4.6a2 2 0 0 1 1.6-2l2-.4a1.5 1.5 0 0 1 1.5 1.4Z"/>',
    active: `<path ${F} d="M8.1 3.6 9.9 7.7a1.5 1.5 0 0 1-.4 1.7l-1.6 1.3a11.4 11.4 0 0 0 5.4 5.4l1.3-1.6a1.5 1.5 0 0 1 1.7-.4l4.1 1.8a1.5 1.5 0 0 1 .9 1.6l-.4 2a2 2 0 0 1-2 1.6C10.6 21 3 13.4 3 4.6a2 2 0 0 1 1.6-2l2-.4a1.5 1.5 0 0 1 1.5 1.4Z"/>`,
  },
  communities: {
    category: 'navigation', label: { fr: 'Communautés', ht: 'Kominote' },
    body: '<circle cx="12" cy="8" r="3.2"/><circle cx="5.2" cy="10.4" r="2.3"/><circle cx="18.8" cy="10.4" r="2.3"/><path d="M6.6 19.5a5.4 5.4 0 0 1 10.8 0"/><path d="M2.4 18.4a3.6 3.6 0 0 1 4.2-3.3M21.6 18.4a3.6 3.6 0 0 0-4.2-3.3"/>',
    active: `<circle cx="12" cy="8" r="3.4" ${F}/><circle cx="5.2" cy="10.4" r="2.4" ${F}/><circle cx="18.8" cy="10.4" r="2.4" ${F}/><path ${F} d="M6.4 20.2a5.6 5.6 0 0 1 11.2 0Z"/><path d="M2.4 18.4a3.6 3.6 0 0 1 4.2-3.3M21.6 18.4a3.6 3.6 0 0 0-4.2-3.3"/>`,
  },
  chats: {
    category: 'navigation', label: { fr: 'Discussions', ht: 'Diskisyon' },
    body: '<path d="M12 3.4c4.9 0 8.6 3.5 8.6 8s-3.7 8-8.6 8a9.6 9.6 0 0 1-3.6-.7L4 19.9l1.2-3.7A7.7 7.7 0 0 1 3.4 11.4c0-4.5 3.7-8 8.6-8Z"/><path d="M8.4 10.4h7.2M8.4 13.6h4.6"/>',
    active: `<path ${F} d="M12 3.4c4.9 0 8.6 3.5 8.6 8s-3.7 8-8.6 8a9.6 9.6 0 0 1-3.6-.7L4 19.9l1.2-3.7A7.7 7.7 0 0 1 3.4 11.4c0-4.5 3.7-8 8.6-8Z"/>`,
  },
  you: {
    category: 'navigation', label: { fr: 'Vous', ht: 'Ou' },
    body: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="10" r="3"/><path d="M6.4 18.4a6.4 6.4 0 0 1 11.2 0"/>',
    active: `<path ${F} d="M12 3.4a8.6 8.6 0 1 0 0 17.2 8.6 8.6 0 0 0 0-17.2Zm0 3.6a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm0 12.4a7 7 0 0 1-5-2.1 6.2 6.2 0 0 1 10 0 7 7 0 0 1-5 2.1Z"/>`,
  },
  back: { category: 'navigation', label: { fr: 'Retour', ht: 'Retounen' }, body: '<path d="M15 4.5 7.5 12l7.5 7.5"/>' },
  forward: { category: 'navigation', label: { fr: 'Suivant', ht: 'Swivan' }, body: '<path d="m9 4.5 7.5 7.5L9 19.5"/>' },
  chevronRight: { category: 'navigation', label: { fr: 'Ouvrir', ht: 'Louvri' }, body: '<path d="m9.5 6 6 6-6 6"/>' },
  chevronDown: { category: 'navigation', label: { fr: 'Dérouler', ht: 'Desann' }, body: '<path d="m6 9.5 6 6 6-6"/>' },
  close: { category: 'navigation', label: { fr: 'Fermer', ht: 'Fèmen' }, body: '<path d="M6 6l12 12M18 6 6 18"/>' },
  more: { category: 'navigation', label: { fr: 'Plus d’options', ht: 'Plis opsyon' }, body: `<circle cx="5.5" cy="12" r="1.6" ${F}/><circle cx="12" cy="12" r="1.6" ${F}/><circle cx="18.5" cy="12" r="1.6" ${F}/>` },
  moreVertical: { category: 'navigation', label: { fr: 'Menu', ht: 'Meni' }, body: `<circle cx="12" cy="5.5" r="1.6" ${F}/><circle cx="12" cy="12" r="1.6" ${F}/><circle cx="12" cy="18.5" r="1.6" ${F}/>` },
  home: { category: 'navigation', label: { fr: 'Retour à School Haïti', ht: 'Retounen nan School Haïti' }, body: '<path d="M3.8 10.6 12 3.8l8.2 6.8"/><path d="M5.8 9v10.4a.8.8 0 0 0 .8.8H10v-5.4h4v5.4h3.4a.8.8 0 0 0 .8-.8V9"/>' },
  exitApp: { category: 'navigation', label: { fr: 'Quitter la messagerie', ht: 'Kite mesaj yo' }, body: '<path d="M10 4.2H6.2a1.6 1.6 0 0 0-1.6 1.6v12.4a1.6 1.6 0 0 0 1.6 1.6H10"/><path d="M14.6 8 10.6 12l4 4M10.8 12h9"/>' },

  /* ------------------------------------------------------------ conversations (12) */
  search: { category: 'conversations', label: { fr: 'Rechercher', ht: 'Chèche' }, body: '<circle cx="10.6" cy="10.6" r="6.6"/><path d="m15.6 15.6 4.8 4.8"/>' },
  newChat: { category: 'conversations', label: { fr: 'Nouvelle discussion', ht: 'Nouvo diskisyon' }, body: '<path d="M19.8 13v4.6a2.2 2.2 0 0 1-2.2 2.2H6.4a2.2 2.2 0 0 1-2.2-2.2V6.4a2.2 2.2 0 0 1 2.2-2.2H11"/><path d="M17.3 3.6a1.9 1.9 0 0 1 2.7 2.7l-7.6 7.6-3.4.8.8-3.4Z"/>' },
  pin: {
    category: 'conversations', label: { fr: 'Épingler', ht: 'Epengle' },
    body: '<path d="M14.6 3.6 20.4 9.4l-2.6.9-3.6 3.6.3 3.9-1.6 1.6-3.4-3.4-4.6 4.6M8.1 12.6l-3.4-3.4 1.6-1.6 3.9.3 3.6-3.6Z"/>',
    active: `<path ${F} d="m14.6 3.6 5.8 5.8-2.6.9-3.6 3.6.3 3.9-1.6 1.6-8.4-8.4 1.6-1.6 3.9.3 3.6-3.6Z"/><path d="m8.4 15.6-4.6 4.6"/>`,
  },
  unpin: { category: 'conversations', label: { fr: 'Désépingler', ht: 'Retire epeng' }, body: '<path d="M14.6 3.6 20.4 9.4l-2.6.9-1.7 1.7M12.4 7.9l2.2-4.3M8.1 12.6l-3.4-3.4 1.6-1.6 2.8.2M10.6 16.4l2.1 2.1 1.6-1.6-.2-2.6M8.4 15.6l-4.6 4.6M3.6 3.6l16.8 16.8"/>' },
  archive: { category: 'conversations', label: { fr: 'Archiver', ht: 'Achive' }, body: '<rect x="3.4" y="4.2" width="17.2" height="4.4" rx="1.2"/><path d="M5 8.6v9.6a1.6 1.6 0 0 0 1.6 1.6h10.8a1.6 1.6 0 0 0 1.6-1.6V8.6M9.6 12.4h4.8"/>' },
  unarchive: { category: 'conversations', label: { fr: 'Désarchiver', ht: 'Retire nan achiv' }, body: '<rect x="3.4" y="4.2" width="17.2" height="4.4" rx="1.2"/><path d="M5 8.6v9.6a1.6 1.6 0 0 0 1.6 1.6h10.8a1.6 1.6 0 0 0 1.6-1.6V8.6M12 17.2v-6M9.4 13.6 12 11l2.6 2.6"/>' },
  mute: { category: 'conversations', label: { fr: 'Silence', ht: 'Silans' }, body: '<path d="M10.6 5.2 6.6 9H4.2v6h2.4l4 3.8Z"/><path d="m15 9.4 5.2 5.2M20.2 9.4 15 14.6"/>' },
  unmute: { category: 'conversations', label: { fr: 'Réactiver le son', ht: 'Remete son' }, body: '<path d="M10.6 5.2 6.6 9H4.2v6h2.4l4 3.8Z"/><path d="M15 9a4.2 4.2 0 0 1 0 6M17.6 6.4a8 8 0 0 1 0 11.2"/>' },
  markUnread: { category: 'conversations', label: { fr: 'Marquer non lu', ht: 'Make pa li' }, body: `<path d="M20.2 11.4v.2c0 4.4-3.7 8-8.2 8a9 9 0 0 1-3.6-.7L4 19.9l1.2-3.7a7.7 7.7 0 0 1-1.8-4.8c0-4.4 3.7-8 8.6-8 .7 0 1.5.1 2.2.2"/><circle cx="18.6" cy="5.4" r="2.6" ${F}/>` },
  markRead: { category: 'conversations', label: { fr: 'Marquer lu', ht: 'Make li' }, body: '<path d="M12 3.4c4.9 0 8.6 3.5 8.6 8s-3.7 8-8.6 8a9.6 9.6 0 0 1-3.6-.7L4 19.9l1.2-3.7A7.7 7.7 0 0 1 3.4 11.4c0-4.5 3.7-8 8.6-8Z"/><path d="m8.6 11.6 2.4 2.4 4.4-4.6"/>' },
  filter: { category: 'conversations', label: { fr: 'Filtrer', ht: 'Filtre' }, body: '<path d="M4 6.4h16M7 12h10M10 17.6h4"/>' },
  list: { category: 'conversations', label: { fr: 'Liste', ht: 'Lis' }, body: `<path d="M9 6.4h11M9 12h11M9 17.6h11"/><circle cx="4.8" cy="6.4" r="1.2" ${F}/><circle cx="4.8" cy="12" r="1.2" ${F}/><circle cx="4.8" cy="17.6" r="1.2" ${F}/>` },
  favorite: {
    category: 'conversations', label: { fr: 'Favori', ht: 'Favori' },
    body: '<path d="m12 3.8 2.5 5.1 5.6.8-4 3.9 1 5.6-5.1-2.6-5 2.6.9-5.6-4-3.9 5.6-.8Z"/>',
    active: `<path ${F} d="m12 3.8 2.5 5.1 5.6.8-4 3.9 1 5.6-5.1-2.6-5 2.6.9-5.6-4-3.9 5.6-.8Z"/>`,
  },

  /* ------------------------------------------------------------ messages (20) */
  send: { category: 'messages', label: { fr: 'Envoyer', ht: 'Voye' }, body: `<path ${F} d="M4.2 3.9a.9.9 0 0 1 1.2-1.1l15.4 8.4a.9.9 0 0 1 0 1.6L5.4 21.2a.9.9 0 0 1-1.2-1.1L6.4 12Z"/>` },
  plus: { category: 'messages', label: { fr: 'Ajouter', ht: 'Ajoute' }, body: '<path d="M12 4.6v14.8M4.6 12h14.8"/>' },
  attach: { category: 'messages', label: { fr: 'Joindre', ht: 'Tache' }, body: '<path d="m19.6 11.6-7.4 7.4a4.8 4.8 0 0 1-6.8-6.8l7.8-7.8a3.2 3.2 0 0 1 4.6 4.6l-7.8 7.8a1.6 1.6 0 0 1-2.3-2.3l7-7"/>' },
  mic: { category: 'messages', label: { fr: 'Message vocal', ht: 'Mesaj vokal' }, body: '<rect x="8.6" y="3" width="6.8" height="11.4" rx="3.4"/><path d="M5.4 11.2a6.6 6.6 0 0 0 13.2 0M12 17.8v3.2"/>' },
  reply: { category: 'messages', label: { fr: 'Répondre', ht: 'Reponn' }, body: '<path d="M9.6 5.6 4 11.2l5.6 5.6"/><path d="M4.4 11.2h9.8a5.8 5.8 0 0 1 5.8 5.8v1.4"/>' },
  forwardMsg: { category: 'messages', label: { fr: 'Transférer', ht: 'Transfere' }, body: '<path d="m14.4 5.6 5.6 5.6-5.6 5.6"/><path d="M19.6 11.2H9.8A5.8 5.8 0 0 0 4 17v1.4"/>' },
  copy: { category: 'messages', label: { fr: 'Copier', ht: 'Kopye' }, body: '<rect x="8.4" y="8.4" width="11.6" height="11.6" rx="2.2"/><path d="M15.6 8.4V6.2A2.2 2.2 0 0 0 13.4 4H6.2A2.2 2.2 0 0 0 4 6.2v7.2a2.2 2.2 0 0 0 2.2 2.2h2.2"/>' },
  edit: { category: 'messages', label: { fr: 'Modifier', ht: 'Modifye' }, body: '<path d="M15.4 4.6a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/><path d="m13.6 6.4 3 3"/>' },
  trash: { category: 'messages', label: { fr: 'Supprimer', ht: 'Efase' }, body: '<path d="M4.4 6.6h15.2M9.4 6.6V4.8a.9.9 0 0 1 .9-.9h3.4a.9.9 0 0 1 .9.9v1.8M6.4 6.6l.8 12a1.8 1.8 0 0 0 1.8 1.6h6a1.8 1.8 0 0 0 1.8-1.6l.8-12M10.2 10.6v5.6M13.8 10.6v5.6"/>' },
  select: { category: 'messages', label: { fr: 'Sélectionner', ht: 'Chwazi' }, body: '<rect x="3.8" y="3.8" width="16.4" height="16.4" rx="4.6"/><path d="m8.2 12.2 2.6 2.6 5-5.2"/>' },
  checkCircle: {
    category: 'messages', label: { fr: 'Sélectionné', ht: 'Chwazi' },
    body: '<circle cx="12" cy="12" r="8.6"/>',
    active: `<circle cx="12" cy="12" r="9.4" ${F}/><path stroke="var(--shm-surface,#fff)" stroke-width="2" d="m8 12.2 2.8 2.8L16.2 9.6"/>`,
  },
  check: { category: 'messages', label: { fr: 'Envoyé', ht: 'Voye' }, body: '<path d="m5 12.6 4.4 4.4L19 7.4"/>' },
  checkDouble: { category: 'messages', label: { fr: 'Distribué', ht: 'Rive' }, body: '<path d="m2.6 12.6 4.4 4.4 9.6-9.6M12.4 16.4l.6.6 9.6-9.6"/>' },
  clock: { category: 'messages', label: { fr: 'En attente', ht: 'Ap tann' }, body: '<circle cx="12" cy="12" r="8.4"/><path d="M12 7.4V12l3 2"/>' },
  alertCircle: { category: 'messages', label: { fr: 'Échec de l’envoi', ht: 'Echèk' }, body: `<circle cx="12" cy="12" r="8.6"/><path d="M12 7.6v5.2"/><circle cx="12" cy="16.2" r="1.1" ${F}/>` },
  quote: { category: 'messages', label: { fr: 'Citation', ht: 'Sitasyon' }, body: `<path ${F} d="M5 17.6c0-4.8 1.6-8.2 5-10.2l.9 1.4c-1.6 1.1-2.6 2.5-2.8 4.4H10v4.4Zm8.4 0c0-4.8 1.6-8.2 5-10.2l.9 1.4c-1.6 1.1-2.6 2.5-2.8 4.4h1.9v4.4Z"/>` },
  mention: { category: 'messages', label: { fr: 'Mention', ht: 'Mansyon' }, body: '<circle cx="12" cy="12" r="3.6"/><path d="M15.6 12v1.6a2.6 2.6 0 0 0 5.2 0V12a8.8 8.8 0 1 0-3.5 7"/>' },
  deleted: { category: 'messages', label: { fr: 'Message supprimé', ht: 'Mesaj efase' }, body: '<circle cx="12" cy="12" r="8.6"/><path d="M5.9 5.9 18.1 18.1"/>' },
  sticker: { category: 'messages', label: { fr: 'Émoticônes', ht: 'Emotikon' }, body: `<circle cx="12" cy="12" r="8.6"/><path d="M8.2 14.2a4.6 4.6 0 0 0 7.6 0"/><circle cx="9" cy="9.8" r="1.2" ${F}/><circle cx="15" cy="9.8" r="1.2" ${F}/>` },
  keyboard: { category: 'messages', label: { fr: 'Clavier', ht: 'Klavye' }, body: '<rect x="2.8" y="6" width="18.4" height="12" rx="2.4"/><path d="M6.6 9.6h.01M10.2 9.6h.01M13.8 9.6h.01M17.4 9.6h.01M6.6 12.6h.01M17.4 12.6h.01M8.6 15.2h6.8M10.2 12.6h3.6"/>' },
  translate: { category: 'messages', label: { fr: 'Langue', ht: 'Lang' }, body: '<path d="M3.6 5.6h9M8.1 3.6v2M10.6 5.6c-.6 3.8-3 6.6-6.6 8M6 8.6c1 2.2 2.8 4 5 5"/><path d="m12.6 20.4 3.6-8.4 3.6 8.4M13.8 17.6h4.8"/>' },

  /* ------------------------------------------------------------ reactions (8) */
  heart: {
    category: 'reactions', label: { fr: 'J’aime', ht: 'Renmen' },
    body: '<path d="M12 19.6s-7.6-4.4-7.6-9.8A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.6 2.4c0 5.4-7.6 9.8-7.6 9.8Z"/>',
    active: `<path ${F} d="M12 19.6s-7.6-4.4-7.6-9.8A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.6 2.4c0 5.4-7.6 9.8-7.6 9.8Z"/>`,
  },
  thumbsUp: { category: 'reactions', label: { fr: 'Pouce levé', ht: 'Pous anlè' }, body: '<path d="M7.4 10.4v9.2H4.6a.8.8 0 0 1-.8-.8v-7.6a.8.8 0 0 1 .8-.8Zm0 0 3.6-6.6a2 2 0 0 1 2.8 2.2L13 9.4h5.2a2 2 0 0 1 2 2.4l-1.4 6.2a2 2 0 0 1-2 1.6H7.4"/>' },
  laugh: { category: 'reactions', label: { fr: 'Rire', ht: 'Ri' }, body: '<circle cx="12" cy="12" r="8.6"/><path d="M7.6 13h8.8a4.4 4.4 0 0 1-8.8 0ZM7.8 9.6l1.8-1 1.8 1M12.6 9.6l1.8-1 1.8 1"/>' },
  wow: { category: 'reactions', label: { fr: 'Surprise', ht: 'Sezi' }, body: `<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="15" r="2"/><circle cx="9" cy="9.6" r="1.1" ${F}/><circle cx="15" cy="9.6" r="1.1" ${F}/>` },
  sad: { category: 'reactions', label: { fr: 'Tristesse', ht: 'Tris' }, body: `<circle cx="12" cy="12" r="8.6"/><path d="M8.4 16.2a4.4 4.4 0 0 1 7.2 0"/><circle cx="9" cy="10" r="1.1" ${F}/><circle cx="15" cy="10" r="1.1" ${F}/>` },
  clap: { category: 'reactions', label: { fr: 'Bravo', ht: 'Bravo' }, body: '<path d="m7.6 11.6 4.2-4.2a1.5 1.5 0 0 1 2.1 2.1l-1.4 1.4 3-3a1.5 1.5 0 0 1 2.1 2.1l-1.4 1.4a1.5 1.5 0 0 1 2.1 2.1l-3.6 3.6a5 5 0 0 1-7.1 0l-.4-.4a3 3 0 0 1 0-4.2l1.8-1.8M15.6 3.4l.6-1.4M19 5.2l1.2-.8M20.4 8.6h1.4"/>' },
  pray: { category: 'reactions', label: { fr: 'Merci', ht: 'Mèsi' }, body: '<path d="M12 4.6v10.2M12 4.6 9.2 9.4a3.6 3.6 0 0 0-.4 2.4l.6 3-3.8 3.8 2.2 2.2 3.6-3.6a2.4 2.4 0 0 0 .6-1.8M12 4.6l2.8 4.8a3.6 3.6 0 0 1 .4 2.4l-.6 3 3.8 3.8-2.2 2.2-3.6-3.6a2.4 2.4 0 0 1-.6-1.8"/>' },
  addReaction: { category: 'reactions', label: { fr: 'Réagir', ht: 'Reyaji' }, body: `<path d="M20.4 12.6A8.6 8.6 0 1 1 11.4 3.4"/><path d="M8.2 14.2a4.6 4.6 0 0 0 7.6 0M18.4 2.8v5.2M15.8 5.4H21"/><circle cx="9" cy="9.8" r="1.1" ${F}/><circle cx="15" cy="9.8" r="1.1" ${F}/>` },

  /* ------------------------------------------------------------ media (14) */
  camera: { category: 'media', label: { fr: 'Caméra', ht: 'Kamera' }, body: '<path d="M3.4 8.6a1.8 1.8 0 0 1 1.8-1.8h2.4l1.6-2.4h5.6l1.6 2.4h2.4a1.8 1.8 0 0 1 1.8 1.8v9.2a1.8 1.8 0 0 1-1.8 1.8H5.2a1.8 1.8 0 0 1-1.8-1.8Z"/><circle cx="12" cy="13" r="3.6"/>' },
  photo: { category: 'media', label: { fr: 'Photo', ht: 'Foto' }, body: `<rect x="3.4" y="4.4" width="17.2" height="15.2" rx="2.6"/><circle cx="9" cy="9.6" r="1.6" ${F}/><path d="m3.8 17 4.8-4.6 3.6 3.4 2.8-2.6 5.2 4.8"/>` },
  gallery: { category: 'media', label: { fr: 'Galerie', ht: 'Galri' }, body: '<rect x="6.6" y="6.6" width="14" height="13" rx="2.2"/><path d="M17.4 6.6V5.2a1.8 1.8 0 0 0-1.8-1.8H5.2a1.8 1.8 0 0 0-1.8 1.8v9.2a1.8 1.8 0 0 0 1.8 1.8h1.4M7 17.4l4-3.8 3 2.8 2.2-2 4.2 3.6"/>' },
  video: { category: 'media', label: { fr: 'Vidéo', ht: 'Videyo' }, body: '<rect x="2.8" y="6" width="13.2" height="12" rx="2.4"/><path d="m16 10.4 5.2-3v9.2l-5.2-3Z"/>' },
  play: { category: 'media', label: { fr: 'Lire', ht: 'Jwe' }, body: `<path ${F} d="M7.6 4.9a1 1 0 0 1 1.5-.9l10.4 7.1a1 1 0 0 1 0 1.7L9.1 19.9a1 1 0 0 1-1.5-.8Z"/>` },
  pause: { category: 'media', label: { fr: 'Pause', ht: 'Poz' }, body: `<rect x="6.4" y="4.6" width="3.8" height="14.8" rx="1.2" ${F}/><rect x="13.8" y="4.6" width="3.8" height="14.8" rx="1.2" ${F}/>` },
  document: { category: 'media', label: { fr: 'Document', ht: 'Dokiman' }, body: '<path d="M13.6 3.4H7a1.8 1.8 0 0 0-1.8 1.8v13.6A1.8 1.8 0 0 0 7 20.6h10a1.8 1.8 0 0 0 1.8-1.8V8.6Z"/><path d="M13.6 3.4v5.2h5.2M8.6 13h6.8M8.6 16.4h4.4"/>' },
  link: { category: 'media', label: { fr: 'Lien', ht: 'Lyen' }, body: '<path d="M10.2 13.8a3.8 3.8 0 0 0 5.4 0l3-3a3.8 3.8 0 0 0-5.4-5.4l-1 1"/><path d="M13.8 10.2a3.8 3.8 0 0 0-5.4 0l-3 3a3.8 3.8 0 0 0 5.4 5.4l1-1"/>' },
  download: { category: 'media', label: { fr: 'Télécharger', ht: 'Telechaje' }, body: '<path d="M12 4v11M7.4 10.6 12 15.2l4.6-4.6M4.6 19.6h14.8"/>' },
  share: { category: 'media', label: { fr: 'Partager', ht: 'Pataje' }, body: '<path d="M12 14.6V3.8M8 7.6l4-4 4 4M7.6 10.4H6a1.6 1.6 0 0 0-1.6 1.6v6.8A1.6 1.6 0 0 0 6 20.4h12a1.6 1.6 0 0 0 1.6-1.6V12a1.6 1.6 0 0 0-1.6-1.6h-1.6"/>' },
  waveform: { category: 'media', label: { fr: 'Audio', ht: 'Odyo' }, body: '<path d="M3.6 10.4v3.2M7.2 7.6v8.8M10.8 4.6v14.8M14.4 8.4v7.2M18 6.4v11.2M21 10.6v2.8"/>' },
  text: { category: 'media', label: { fr: 'Texte', ht: 'Tèks' }, body: '<path d="M5 6.4V4.6h14v1.8M12 4.6v14.8M9 19.4h6"/>' },
  location: { category: 'media', label: { fr: 'Position', ht: 'Pozisyon' }, body: '<path d="M12 21s-6.6-6-6.6-11.2a6.6 6.6 0 0 1 13.2 0C18.6 15 12 21 12 21Z"/><circle cx="12" cy="9.8" r="2.4"/>' },
  storage: { category: 'media', label: { fr: 'Stockage', ht: 'Depo' }, body: '<ellipse cx="12" cy="6" rx="7.6" ry="2.8"/><path d="M4.4 6v6c0 1.5 3.4 2.8 7.6 2.8s7.6-1.3 7.6-2.8V6M4.4 12v6c0 1.5 3.4 2.8 7.6 2.8s7.6-1.3 7.6-2.8v-6"/>' },

  /* ------------------------------------------------------------ calls (12) */
  phone: { category: 'calls', label: { fr: 'Appel audio', ht: 'Apèl odyo' }, body: '<path d="M8.1 3.6 9.9 7.7a1.5 1.5 0 0 1-.4 1.7l-1.6 1.3a11.4 11.4 0 0 0 5.4 5.4l1.3-1.6a1.5 1.5 0 0 1 1.7-.4l4.1 1.8a1.5 1.5 0 0 1 .9 1.6l-.4 2a2 2 0 0 1-2 1.6C10.6 21 3 13.4 3 4.6a2 2 0 0 1 1.6-2l2-.4a1.5 1.5 0 0 1 1.5 1.4Z"/>' },
  videoCall: { category: 'calls', label: { fr: 'Appel vidéo', ht: 'Apèl videyo' }, body: '<rect x="2.8" y="6" width="13.2" height="12" rx="2.4"/><path d="m16 10.4 5.2-3v9.2l-5.2-3Z"/>' },
  phoneEnd: { category: 'calls', label: { fr: 'Raccrocher', ht: 'Rakwoche' }, body: `<path ${F} d="M12 8.6c3.6 0 6.9 1 9.3 2.7.6.4.8 1.2.5 1.9l-1 2.1a1.4 1.4 0 0 1-1.7.7l-3-1a1.4 1.4 0 0 1-1-1.3v-1.8a12 12 0 0 0-6.2 0v1.8a1.4 1.4 0 0 1-1 1.3l-3 1a1.4 1.4 0 0 1-1.7-.7l-1-2.1a1.5 1.5 0 0 1 .5-1.9C5.1 9.6 8.4 8.6 12 8.6Z"/>` },
  phoneIncoming: { category: 'calls', label: { fr: 'Appel entrant', ht: 'Apèl k ap antre' }, body: '<path d="M8.1 3.6 9.9 7.7a1.5 1.5 0 0 1-.4 1.7l-1.6 1.3a11.4 11.4 0 0 0 5.4 5.4l1.3-1.6a1.5 1.5 0 0 1 1.7-.4l4.1 1.8a1.5 1.5 0 0 1 .9 1.6l-.4 2a2 2 0 0 1-2 1.6C10.6 21 3 13.4 3 4.6a2 2 0 0 1 1.6-2l2-.4a1.5 1.5 0 0 1 1.5 1.4Z"/><path d="M20.4 3.6 15 9M15 4.8V9h4.2"/>' },
  phoneOutgoing: { category: 'calls', label: { fr: 'Appel sortant', ht: 'Apèl k ap soti' }, body: '<path d="M8.1 3.6 9.9 7.7a1.5 1.5 0 0 1-.4 1.7l-1.6 1.3a11.4 11.4 0 0 0 5.4 5.4l1.3-1.6a1.5 1.5 0 0 1 1.7-.4l4.1 1.8a1.5 1.5 0 0 1 .9 1.6l-.4 2a2 2 0 0 1-2 1.6C10.6 21 3 13.4 3 4.6a2 2 0 0 1 1.6-2l2-.4a1.5 1.5 0 0 1 1.5 1.4Z"/><path d="M15 9l5.4-5.4M16.2 3.6h4.2v4.2"/>' },
  phoneMissed: { category: 'calls', label: { fr: 'Appel manqué', ht: 'Apèl rate' }, body: '<path d="M8.1 3.6 9.9 7.7a1.5 1.5 0 0 1-.4 1.7l-1.6 1.3a11.4 11.4 0 0 0 5.4 5.4l1.3-1.6a1.5 1.5 0 0 1 1.7-.4l4.1 1.8a1.5 1.5 0 0 1 .9 1.6l-.4 2a2 2 0 0 1-2 1.6C10.6 21 3 13.4 3 4.6a2 2 0 0 1 1.6-2l2-.4a1.5 1.5 0 0 1 1.5 1.4Z"/><path d="m14.6 3.8 5.6 5.6M20.2 3.8l-5.6 5.6"/>' },
  micOff: { category: 'calls', label: { fr: 'Micro coupé', ht: 'Mikwo fèmen' }, body: '<path d="M15.4 10.4V6.4a3.4 3.4 0 0 0-6.6-1.1M8.6 8.8v2.6a3.4 3.4 0 0 0 5.4 2.8M18.6 11.2a6.6 6.6 0 0 1-1 3.4M5.4 11.2a6.6 6.6 0 0 0 10.2 5.6M12 17.8v3.2M3.6 3.6l16.8 16.8"/>' },
  speaker: { category: 'calls', label: { fr: 'Haut-parleur', ht: 'Opalè' }, body: '<path d="M10.6 5.2 6.6 9H4.2v6h2.4l4 3.8Z"/><path d="M14.6 9a4.2 4.2 0 0 1 0 6M17.4 6.2a8.2 8.2 0 0 1 0 11.6"/>' },
  videoOff: { category: 'calls', label: { fr: 'Caméra coupée', ht: 'Kamera fèmen' }, body: '<path d="M16 13.6v2a2.4 2.4 0 0 1-2.4 2.4H5.2a2.4 2.4 0 0 1-2.4-2.4V8.4A2.4 2.4 0 0 1 5.2 6h.6M9.4 6h4.2A2.4 2.4 0 0 1 16 8.4v2l5.2-3v9.2M3 3l18 18"/>' },
  flipCamera: { category: 'calls', label: { fr: 'Changer de caméra', ht: 'Chanje kamera' }, body: '<path d="M3.4 8.6a1.8 1.8 0 0 1 1.8-1.8h2.4l1.6-2.4h5.6l1.6 2.4h2.4a1.8 1.8 0 0 1 1.8 1.8v9.2a1.8 1.8 0 0 1-1.8 1.8H5.2a1.8 1.8 0 0 1-1.8-1.8Z"/><path d="M9 12.2a3 3 0 0 1 5.4-1.4M15 13.8a3 3 0 0 1-5.4 1.4M14.6 9v1.8h-1.8M9.4 17v-1.8h1.8"/>' },
  addParticipant: { category: 'calls', label: { fr: 'Ajouter un participant', ht: 'Ajoute moun' }, body: '<circle cx="9.4" cy="8" r="3.6"/><path d="M3 19.6a6.4 6.4 0 0 1 12.8 0M18.6 7.4v6M15.6 10.4h6"/>' },
  reconnect: { category: 'calls', label: { fr: 'Reconnexion', ht: 'Rekonekte' }, body: '<path d="M19.6 12a7.6 7.6 0 0 1-13.4 4.9M4.4 12a7.6 7.6 0 0 1 13.4-4.9"/><path d="M18.2 3.4v3.8h-3.8M5.8 20.6v-3.8h3.8"/>' },

  /* ------------------------------------------------------------ groups (10) */
  group: { category: 'groups', label: { fr: 'Groupe', ht: 'Gwoup' }, body: '<circle cx="9" cy="8.4" r="3.4"/><path d="M2.8 19.4a6.2 6.2 0 0 1 12.4 0"/><path d="M15.4 5.2a3.4 3.4 0 0 1 0 6.4M17.6 13.8a6.2 6.2 0 0 1 3.6 5.6"/>' },
  newGroup: { category: 'groups', label: { fr: 'Nouveau groupe', ht: 'Nouvo gwoup' }, body: '<circle cx="9" cy="8.4" r="3.4"/><path d="M2.8 19.4a6.2 6.2 0 0 1 12.4 0M18.6 7.4v6M15.6 10.4h6"/>' },
  admin: { category: 'groups', label: { fr: 'Administrateur', ht: 'Administratè' }, body: '<path d="M12 3.4 19 6v5.2c0 4.4-3 8.2-7 9.4-4-1.2-7-5-7-9.4V6Z"/><path d="m12 8.4 1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.2-2.4 1.2.5-2.6-1.9-1.8 2.6-.4Z"/>' },
  invite: { category: 'groups', label: { fr: 'Inviter par lien', ht: 'Envite ak lyen' }, body: '<path d="M10.2 13.8a3.8 3.8 0 0 0 5.4 0l3-3a3.8 3.8 0 0 0-5.4-5.4l-1 1"/><path d="M13.8 10.2a3.8 3.8 0 0 0-5.4 0l-3 3a3.8 3.8 0 0 0 5.4 5.4l1-1"/><path d="M18.4 15.6v5M15.9 18.1h5"/>' },
  members: { category: 'groups', label: { fr: 'Membres', ht: 'Manm' }, body: '<circle cx="8" cy="7.6" r="2.8"/><circle cx="16" cy="7.6" r="2.8"/><path d="M2.8 18.4a5.2 5.2 0 0 1 10.4 0M10.8 18.4a5.2 5.2 0 0 1 10.4 0"/>' },
  role: { category: 'groups', label: { fr: 'Rôle', ht: 'Wòl' }, body: '<rect x="3.4" y="5.4" width="17.2" height="13.2" rx="2.4"/><circle cx="9" cy="11" r="2.2"/><path d="M5.8 15.6a3.4 3.4 0 0 1 6.4 0M14.2 10h3.6M14.2 13.4h2.4"/>' },
  permissions: { category: 'groups', label: { fr: 'Permissions', ht: 'Pèmisyon' }, body: '<circle cx="8" cy="8.6" r="3.2"/><path d="M2.8 19a5.4 5.4 0 0 1 8.6-4.3"/><rect x="13.6" y="13.2" width="7.4" height="6.4" rx="1.4"/><path d="M15.2 13.2v-1.6a2.1 2.1 0 0 1 4.2 0v1.6"/>' },
  leave: { category: 'groups', label: { fr: 'Quitter le groupe', ht: 'Kite gwoup la' }, body: '<path d="M13.4 4.2h4.4a1.6 1.6 0 0 1 1.6 1.6v12.4a1.6 1.6 0 0 1-1.6 1.6h-4.4"/><path d="M8.6 8 4.6 12l4 4M4.8 12h9.4"/>' },
  description: { category: 'groups', label: { fr: 'Description', ht: 'Deskripsyon' }, body: '<path d="M4.4 6.4h15.2M4.4 10.4h15.2M4.4 14.4h10M4.4 18.4h6.4"/>' },
  announcement: { category: 'groups', label: { fr: 'Annonce', ht: 'Anons' }, body: '<path d="M4 10v4a1.4 1.4 0 0 0 1.4 1.4H7l7.4 4.2V4.4L7 8.6H5.4A1.4 1.4 0 0 0 4 10Z"/><path d="M7.6 15.4 8.8 20h2.4M18 9.4a3.6 3.6 0 0 1 0 5.2"/>' },

  /* ------------------------------------------------------------ communities (6) */
  school: { category: 'communities', label: { fr: 'Établissement', ht: 'Lekòl' }, body: '<path d="M12 3.6 2.6 8.2 12 12.8l9.4-4.6Z"/><path d="M6 9.9v5.3c0 1.6 2.7 3.2 6 3.2s6-1.6 6-3.2V9.9M21.4 8.2v6"/>' },
  community: { category: 'communities', label: { fr: 'Communauté', ht: 'Kominote' }, body: '<rect x="3.4" y="3.4" width="7.4" height="7.4" rx="2.2"/><rect x="13.2" y="3.4" width="7.4" height="7.4" rx="2.2"/><rect x="3.4" y="13.2" width="7.4" height="7.4" rx="2.2"/><rect x="13.2" y="13.2" width="7.4" height="7.4" rx="2.2"/>' },
  classroom: { category: 'communities', label: { fr: 'Classe', ht: 'Klas' }, body: '<rect x="3.2" y="4" width="17.6" height="11.6" rx="1.8"/><path d="M8 20h8M12 15.6V20M7 8.4h5.6M7 11.4h3.4"/>' },
  channel: { category: 'communities', label: { fr: 'Chaîne', ht: 'Chèn' }, body: `<circle cx="12" cy="12" r="2" ${F}/><path d="M8.2 15.8a5.4 5.4 0 0 1 0-7.6M15.8 8.2a5.4 5.4 0 0 1 0 7.6M5.4 18.6a9.4 9.4 0 0 1 0-13.2M18.6 5.4a9.4 9.4 0 0 1 0 13.2"/>` },
  event: { category: 'communities', label: { fr: 'Événement', ht: 'Evènman' }, body: '<rect x="3.6" y="5" width="16.8" height="15" rx="2.4"/><path d="M3.6 9.8h16.8M8.2 3.2v3.4M15.8 3.2v3.4M8 13.6h2.4v2.4H8Z"/>' },
  verified: { category: 'communities', label: { fr: 'Vérifié', ht: 'Verifye' }, body: `<path ${F} d="m12 2.6 2.3 1.7 2.8-.1.9 2.7 2.3 1.6-.9 2.7.9 2.7-2.3 1.6-.9 2.7-2.8-.1L12 21.4l-2.3-1.7-2.8.1-.9-2.7-2.3-1.6.9-2.7-.9-2.7 2.3-1.6.9-2.7 2.8.1Z"/><path stroke="#fff" stroke-width="1.9" d="m8.6 12 2.2 2.2 4.6-4.6"/>` },

  /* ------------------------------------------------------------ status (6) */
  statusAdd: { category: 'status', label: { fr: 'Ajouter un statut', ht: 'Ajoute yon estati' }, body: `<circle cx="12" cy="12" r="9.4" ${F}/><path stroke="var(--shm-surface,#fff)" stroke-width="2" d="M12 7.8v8.4M7.8 12h8.4"/>` },
  eye: { category: 'status', label: { fr: 'Vues', ht: 'Wè' }, body: '<path d="M2.6 12S6 5.6 12 5.6 21.4 12 21.4 12 18 18.4 12 18.4 2.6 12 2.6 12Z"/><circle cx="12" cy="12" r="3"/>' },
  eyeOff: { category: 'status', label: { fr: 'Masqué', ht: 'Kache' }, body: '<path d="M10 5.8a8.8 8.8 0 0 1 2-.2c6 0 9.4 6.4 9.4 6.4a16 16 0 0 1-2.4 3.2M6.4 7.4A15.6 15.6 0 0 0 2.6 12S6 18.4 12 18.4a8.6 8.6 0 0 0 4.6-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2M3.4 3.4l17.2 17.2"/>' },
  palette: { category: 'status', label: { fr: 'Couleur de fond', ht: 'Koulè fon' }, body: `<path d="M12 3.4a8.6 8.6 0 0 0 0 17.2c1 0 1.6-.8 1.6-1.6 0-.5-.2-.9-.5-1.2a1.6 1.6 0 0 1 1.2-2.7h1.9a4.4 4.4 0 0 0 4.4-4.4c0-4.1-3.8-7.3-8.6-7.3Z"/><circle cx="7.6" cy="11.4" r="1.2" ${F}/><circle cx="10.4" cy="7.6" r="1.2" ${F}/><circle cx="15" cy="7.8" r="1.2" ${F}/>` },
  timer: { category: 'status', label: { fr: 'Durée', ht: 'Dire' }, body: '<circle cx="12" cy="13.2" r="7.4"/><path d="M12 9.4v3.8l2.4 1.6M9.6 2.8h4.8M18.6 6.4l1.4-1.4"/>' },
  sparkle: { category: 'status', label: { fr: 'Nouveau', ht: 'Nouvo' }, body: '<path d="M12 3.4c.6 4.4 2.2 6 6.6 6.6-4.4.6-6 2.2-6.6 6.6-.6-4.4-2.2-6-6.6-6.6 4.4-.6 6-2.2 6.6-6.6ZM18.6 15.2c.3 2 1 2.7 3 3-2 .3-2.7 1-3 3-.3-2-1-2.7-3-3 2-.3 2.7-1 3-3Z"/>' },

  /* ------------------------------------------------------------ security (8) */
  lock: { category: 'security', label: { fr: 'Chiffré', ht: 'Chifre' }, body: '<rect x="4.6" y="10.2" width="14.8" height="10.2" rx="2.4"/><path d="M8 10.2V7.4a4 4 0 0 1 8 0v2.8M12 14.2v2.4"/>' },
  unlock: { category: 'security', label: { fr: 'Non chiffré', ht: 'Pa chifre' }, body: '<rect x="4.6" y="10.2" width="14.8" height="10.2" rx="2.4"/><path d="M8 10.2V7.4a4 4 0 0 1 7.6-1.7M12 14.2v2.4"/>' },
  shield: { category: 'security', label: { fr: 'Sécurité', ht: 'Sekirite' }, body: '<path d="M12 3.4 19 6v5.2c0 4.4-3 8.2-7 9.4-4-1.2-7-5-7-9.4V6Z"/><path d="m8.8 12 2.2 2.2 4.2-4.4"/>' },
  key: { category: 'security', label: { fr: 'Clé de sécurité', ht: 'Kle sekirite' }, body: '<circle cx="8" cy="15.4" r="4.2"/><path d="m11 12.4 8.6-8.6M16.2 7.2l2.6 2.6M14 9.4l1.8 1.8"/>' },
  fingerprint: { category: 'security', label: { fr: 'Empreinte de clé', ht: 'Anprent kle' }, body: '<path d="M6.2 6.4A8 8 0 0 1 20 12v1.4M4 10.4A8 8 0 0 0 4 12v2.6M8.4 20a10 10 0 0 0 1.2-4.6V12a2.4 2.4 0 0 1 4.8 0v1.8M12 12v3.2a14 14 0 0 1-1.6 6M16.8 13.4v1.8a14 14 0 0 1-.8 4.8M7.6 12a4.4 4.4 0 0 1 8.8 0"/>' },
  block: { category: 'security', label: { fr: 'Bloquer', ht: 'Bloke' }, body: '<circle cx="12" cy="12" r="8.6"/><path d="M5.9 18.1 18.1 5.9"/>' },
  report: { category: 'security', label: { fr: 'Signaler', ht: 'Siyale' }, body: '<path d="M5 20.6V4.2M5 4.6h11.4l-2.2 4.2 2.2 4.2H5"/>' },
  devices: { category: 'security', label: { fr: 'Appareils', ht: 'Aparèy' }, body: '<rect x="2.6" y="4.6" width="13.6" height="10" rx="1.8"/><path d="M6.4 18.4h6M9.4 14.6v3.8"/><rect x="16.6" y="8.6" width="4.8" height="10.8" rx="1.4"/><path d="M18.4 17h1.2"/>' },

  /* ------------------------------------------------------------ settings (14) */
  settings: { category: 'settings', label: { fr: 'Paramètres', ht: 'Paramèt' }, body: '<path d="M10.3 3.4h3.4l.5 2.3 1.6.9 2.2-.8 1.7 2.9-1.7 1.6v1.8l1.7 1.6-1.7 2.9-2.2-.8-1.6.9-.5 2.3h-3.4l-.5-2.3-1.6-.9-2.2.8-1.7-2.9 1.7-1.6v-1.8L4.3 8.7 6 5.8l2.2.8 1.6-.9Z"/><circle cx="12" cy="12" r="2.8"/>' },
  bell: { category: 'settings', label: { fr: 'Notifications', ht: 'Notifikasyon' }, body: '<path d="M6 16.4V11a6 6 0 0 1 12 0v5.4l1.6 1.8H4.4Z"/><path d="M10 20.4a2.2 2.2 0 0 0 4 0"/>' },
  bellOff: { category: 'settings', label: { fr: 'Notifications désactivées', ht: 'Notifikasyon fèmen' }, body: '<path d="M8.4 5.8A6 6 0 0 1 18 11v4M6 11v5.4l-1.6 1.8h12.4M10 20.4a2.2 2.2 0 0 0 4 0M3.4 3.4l17.2 17.2"/>' },
  sun: { category: 'settings', label: { fr: 'Thème clair', ht: 'Tèm klè' }, body: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4"/>' },
  moon: { category: 'settings', label: { fr: 'Thème sombre', ht: 'Tèm fonse' }, body: '<path d="M19.8 14.6A8.2 8.2 0 0 1 9.4 4.2a8.2 8.2 0 1 0 10.4 10.4Z"/>' },
  contrast: { category: 'settings', label: { fr: 'Noir pur', ht: 'Nwa pi' }, body: `<circle cx="12" cy="12" r="8.6"/><path ${F} d="M12 3.4a8.6 8.6 0 0 1 0 17.2Z"/>` },
  textSize: { category: 'settings', label: { fr: 'Taille du texte', ht: 'Gwosè tèks' }, body: '<path d="M3 18.6 7.6 6.4l4.6 12.2M4.6 14.4h6M14.4 18.6l3.2-8.4 3.2 8.4M15.4 16h4.4"/>' },
  accessibility: { category: 'settings', label: { fr: 'Accessibilité', ht: 'Aksesiblite' }, body: `<circle cx="12" cy="4.8" r="1.8" ${F}/><path d="M4.6 8.4c2.4.8 4.8 1.2 7.4 1.2s5-.4 7.4-1.2M12 9.6v4.6M12 14.2l-3 6.4M12 14.2l3 6.4"/>` },
  motion: { category: 'settings', label: { fr: 'Animations', ht: 'Animasyon' }, body: '<circle cx="15.6" cy="12" r="4.8"/><path d="M3 9h5M2.4 12h4.4M3 15h5"/>' },
  language: { category: 'settings', label: { fr: 'Langue', ht: 'Lang' }, body: '<circle cx="12" cy="12" r="8.6"/><path d="M3.4 12h17.2M12 3.4c2.3 2.4 3.4 5.3 3.4 8.6s-1.1 6.2-3.4 8.6c-2.3-2.4-3.4-5.3-3.4-8.6S9.7 5.8 12 3.4Z"/>' },
  account: { category: 'settings', label: { fr: 'Compte', ht: 'Kont' }, body: '<rect x="3.4" y="4.6" width="17.2" height="14.8" rx="2.4"/><circle cx="9.2" cy="10.6" r="2.4"/><path d="M5.8 16.4a3.6 3.6 0 0 1 6.8 0M14.4 9.6h3.4M14.4 13h2.4"/>' },
  privacy: { category: 'settings', label: { fr: 'Confidentialité', ht: 'Konfidansyalite' }, body: '<rect x="4.6" y="10.2" width="14.8" height="10.2" rx="2.4"/><path d="M8 10.2V7.4a4 4 0 0 1 8 0v2.8"/><circle cx="12" cy="15.2" r="1.6"/>' },
  help: { category: 'settings', label: { fr: 'Aide', ht: 'Èd' }, body: `<circle cx="12" cy="12" r="8.6"/><path d="M9.6 9.6a2.4 2.4 0 1 1 3.4 2.2c-.6.3-1 .9-1 1.6v.6"/><circle cx="12" cy="16.8" r="1.1" ${F}/>` },
  info: { category: 'settings', label: { fr: 'Informations', ht: 'Enfòmasyon' }, body: `<circle cx="12" cy="12" r="8.6"/><path d="M12 11v5.4"/><circle cx="12" cy="7.8" r="1.1" ${F}/>` },
  wifiOff: { category: 'settings', label: { fr: 'Hors ligne', ht: 'Pa konekte' }, body: `<path d="M2.6 8.8a14 14 0 0 1 4.2-2.6M10.4 5.4a14 14 0 0 1 11 3.4M5.6 12a9.6 9.6 0 0 1 3.8-2.2M14.4 9.8a9.6 9.6 0 0 1 4 2.2M8.8 15.2a5 5 0 0 1 6.4 0M3.4 3.4l17.2 17.2"/><circle cx="12" cy="19" r="1.2" ${F}/>` },
  refresh: { category: 'settings', label: { fr: 'Réessayer', ht: 'Eseye ankò' }, body: '<path d="M19.6 12a7.6 7.6 0 1 1-2.2-5.4M19.6 4.2v4h-4"/>' },
  logout: { category: 'settings', label: { fr: 'Déconnexion', ht: 'Dekonekte' }, body: '<path d="M14 4.2h3.8a1.6 1.6 0 0 1 1.6 1.6v12.4a1.6 1.6 0 0 1-1.6 1.6H14"/><path d="M9.4 8 5.4 12l4 4M5.6 12h9.4"/>' },
  qr: { category: 'settings', label: { fr: 'Code QR', ht: 'Kòd QR' }, body: `<rect x="3.6" y="3.6" width="6.4" height="6.4" rx="1.2"/><rect x="14" y="3.6" width="6.4" height="6.4" rx="1.2"/><rect x="3.6" y="14" width="6.4" height="6.4" rx="1.2"/><path d="M14 14h2.6v2.6H14ZM17.8 17.8h2.6v2.6h-2.6ZM14 18.8v1.6M18.8 14h1.6"/>` },
} satisfies Record<string, IconDef>;

export type IconName = keyof typeof icons;

export const iconNames = Object.keys(icons) as IconName[];

/** Icons grouped by category (used by the design lab and the icon inventory test). */
export const iconCategories: Record<IconCategory, IconName[]> = iconNames.reduce((acc, n) => {
  const cat = (icons[n] as IconDef).category;
  (acc[cat] ||= []).push(n);
  return acc;
}, {} as Record<IconCategory, IconName[]>);
