import React from 'react';
import { Home, Users, Plus, MessageCircle, UserRound } from 'lucide-react';

export type CampusLinkSection =
  | 'FOR_YOU'
  | 'EXPLORE'
  | 'VIDEOS'
  | 'EVENTS'
  | 'CREATE'
  | 'GROUPS'
  | 'MESSAGES'
  | 'NOTIFICATIONS'
  | 'PROFILE'
  | 'SECURITY';

type NavigationItem = {
  id: CampusLinkSection;
  label: string;
  icon: React.ElementType;
};

const mobileNavigation: NavigationItem[] = [
  { id: 'FOR_YOU', label: 'Accueil', icon: Home },
  { id: 'GROUPS', label: 'Groupes', icon: Users },
  { id: 'CREATE', label: 'Créer', icon: Plus },
  { id: 'MESSAGES', label: 'Messages', icon: MessageCircle },
  { id: 'PROFILE', label: 'Profil', icon: UserRound },
];

type Props = {
  section: CampusLinkSection;
  onNavigate: (section: CampusLinkSection) => void;
};

export const CampusLinkMobileNavigation: React.FC<Props> = ({ section, onNavigate }) => (
  <nav
    aria-label="Navigation principale mobile CampusLink"
    className="campuslink-mobile-nav fixed inset-x-0 bottom-0 z-40 border-t border-[#E7F2EB] bg-white/95 px-2 pb-[max(.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur lg:hidden"
  >
    <div className="mx-auto grid max-w-xl grid-cols-5 gap-1">
      {mobileNavigation.map(item => {
        const Icon = item.icon;
        const active = section === item.id;
        return (
          <button
            key={item.id}
            type="button"
            data-nav-id={item.id}
            onClick={() => onNavigate(item.id)}
            aria-current={active ? 'page' : undefined}
            aria-label={item.label}
            className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-semibold ${active ? 'text-[#087F5B]' : 'text-[#69766F]'}`}
          >
            <Icon size={19} aria-hidden="true" />
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  </nav>
);

export default CampusLinkMobileNavigation;
