import React from 'react';
import {
  Home, Compass, Video, CalendarDays, Plus, Users, MessageCircle,
  Bell, UserRound, ShieldCheck, Building2,
} from 'lucide-react';
import type { CampusLinkSection } from './CampusLinkMobileNavigation';

export type CampusLinkNavigationItem = {
  id: CampusLinkSection;
  label: string;
  icon: React.ElementType;
};

export const campusLinkNavigation: CampusLinkNavigationItem[] = [
  { id: 'FOR_YOU', label: 'Accueil', icon: Home },
  { id: 'EXPLORE', label: 'Découvrir', icon: Compass },
  { id: 'VIDEOS', label: 'Clips', icon: Video },
  { id: 'EVENTS', label: 'Événements', icon: CalendarDays },
  { id: 'CREATE', label: 'Créer', icon: Plus },
  { id: 'GROUPS', label: 'Groupes', icon: Users },
  { id: 'MESSAGES', label: 'Messages', icon: MessageCircle },
  { id: 'NOTIFICATIONS', label: 'Notifications', icon: Bell },
  { id: 'PROFILE', label: 'Mon profil', icon: UserRound },
  { id: 'SECURITY', label: 'Sécurité', icon: ShieldCheck },
];

type Props = {
  section: CampusLinkSection;
  onNavigate: (section: CampusLinkSection) => void;
  unreadNotificationCount: number;
};

export const CampusLinkDesktopNavigation: React.FC<Props> = ({
  section,
  onNavigate,
  unreadNotificationCount,
}) => (
  <aside className="hidden lg:block">
    <div className="sticky top-[92px] space-y-5">
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
        <p className="px-2 pb-3 text-[10px] font-bold uppercase tracking-[.16em] text-[#69766F]">Navigation</p>
        <nav aria-label="Navigation CampusLink" className="space-y-1">
          {campusLinkNavigation.map(item => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[13px] font-semibold transition ${active ? 'bg-[#E7F2EB] text-[#087F5B]' : 'text-[#58645C] hover:bg-[#FFFFFF] hover:text-[#202522]'}`}
              >
                <Icon size={18} strokeWidth={active ? 2.3 : 1.8} aria-hidden="true" />
                <span>{item.label}</span>
                {item.id === 'NOTIFICATIONS' && unreadNotificationCount > 0 && (
                  <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-[#087F5B] px-1 text-[10px] font-bold text-white">
                    {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
      <div className="rounded-xl bg-[#202522] p-4 text-white">
        <div className="flex items-center gap-2 text-[#A8D5BA]">
          <ShieldCheck size={17} aria-hidden="true" />
          <span className="text-xs font-bold">Réseau privé</span>
        </div>
        <p className="mt-2 text-xs leading-5 text-white/65">
          CampusLink est réservé aux membres actifs des établissements inscrits sur School Haïti.
        </p>
        <div className="mt-3 flex items-center gap-2 text-[10px] font-semibold text-[#CDE8D8]">
          <Building2 size={13} aria-hidden="true" />
          Accès institutionnel vérifié
        </div>
      </div>
    </div>
  </aside>
);

export default CampusLinkDesktopNavigation;
