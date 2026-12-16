type CampusLinkRoleContext = {
  label: string;
  homeMessage: string;
};

const roleContexts: Record<string, CampusLinkRoleContext> = {
  DIRECTION: {
    label: 'Direction',
    homeMessage: 'Communiquez avec la communauté et mettez en valeur les projets de votre établissement.',
  },
  ADMINISTRATION: {
    label: 'Administration',
    homeMessage: 'Retrouvez les échanges et les informations utiles à la vie de votre établissement.',
  },
  COMPTABILITE: {
    label: 'Comptabilité',
    homeMessage: 'Participez aux échanges de la communauté dans le respect des informations confidentielles.',
  },
  RH: {
    label: 'Ressources humaines',
    homeMessage: 'Échangez avec la communauté scolaire sans exposer les informations personnelles des membres.',
  },
  SERVICES_SCOLAIRES: {
    label: 'Services scolaires',
    homeMessage: 'Partagez les informations utiles aux activités et à la vie scolaire.',
  },
  PROFESSEUR: {
    label: 'Enseignant',
    homeMessage: 'Partagez des ressources, des projets pédagogiques et des moments de la vie scolaire.',
  },
  ELEVE: {
    label: 'Élève',
    homeMessage: 'Découvrez les clubs, les projets, les talents et les activités des communautés scolaires.',
  },
  PARENT: {
    label: 'Parent',
    homeMessage: 'Suivez la vie de la communauté scolaire et échangez avec les membres autorisés.',
  },
  PLATFORM_SUPERADMIN: {
    label: 'Super-administration',
    homeMessage: 'Accédez aux espaces sociaux selon les autorisations de votre compte plateforme.',
  },
};

const defaultRoleContext: CampusLinkRoleContext = {
  label: 'Membre',
  homeMessage: 'Un espace privé pour les membres actifs de School Haïti.',
};

export const getCampusLinkRoleContext = (role?: string | null): CampusLinkRoleContext =>
  role ? roleContexts[role] || defaultRoleContext : defaultRoleContext;
