type CampusLinkRoleContext = {
  label: string;
  homeMessage: string;
  composerPlaceholder: string;
};

const roleContexts: Record<string, CampusLinkRoleContext> = {
  DIRECTION: {
    label: 'Direction',
    composerPlaceholder: 'Partagez une annonce ou un projet de votre établissement…',
    homeMessage: 'Communiquez avec la communauté et mettez en valeur les projets de votre établissement.',
  },
  ADMINISTRATION: {
    label: 'Administration',
    composerPlaceholder: 'Partagez une information utile à la vie de l’établissement…',
    homeMessage: 'Retrouvez les échanges et les informations utiles à la vie de votre établissement.',
  },
  COMPTABILITE: {
    label: 'Comptabilité',
    composerPlaceholder: 'Partagez une information générale sans données financières personnelles…',
    homeMessage: 'Participez aux échanges de la communauté dans le respect des informations confidentielles.',
  },
  RH: {
    label: 'Ressources humaines',
    composerPlaceholder: 'Partagez une information générale sur la vie de l’établissement…',
    homeMessage: 'Échangez avec la communauté scolaire sans exposer les informations personnelles des membres.',
  },
  SERVICES_SCOLAIRES: {
    label: 'Services scolaires',
    composerPlaceholder: 'Présentez une activité ou un service utile à la communauté scolaire…',
    homeMessage: 'Partagez les informations utiles aux activités et à la vie scolaire.',
  },
  PROFESSEUR: {
    label: 'Enseignant',
    composerPlaceholder: 'Partagez une ressource, une idée ou un projet pédagogique…',
    homeMessage: 'Partagez des ressources, des projets pédagogiques et des moments de la vie scolaire.',
  },
  ELEVE: {
    label: 'Élève',
    composerPlaceholder: 'Partagez une idée, un talent ou un moment de votre campus…',
    homeMessage: 'Découvrez les clubs, les projets, les talents et les activités des communautés scolaires.',
  },
  PARENT: {
    label: 'Parent',
    composerPlaceholder: 'Partagez une information utile à la communauté scolaire…',
    homeMessage: 'Suivez la vie de la communauté scolaire et échangez avec les membres autorisés.',
  },
  PLATFORM_SUPERADMIN: {
    label: 'Super-administration',
    composerPlaceholder: 'Partagez une information institutionnelle autorisée…',
    homeMessage: 'Accédez aux espaces sociaux selon les autorisations de votre compte plateforme.',
  },
};

const defaultRoleContext: CampusLinkRoleContext = {
  label: 'Membre',
  homeMessage: 'Un espace privé pour les membres actifs de School Haïti.',
  composerPlaceholder: 'Qu’avez-vous envie de partager avec la communauté ?'
};

export const getCampusLinkRoleContext = (role?: string | null): CampusLinkRoleContext =>
  role ? roleContexts[role] || defaultRoleContext : defaultRoleContext;
