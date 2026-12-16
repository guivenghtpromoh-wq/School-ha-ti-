import React from 'react';
import {
  ArrowLeft, Bell, CalendarDays, Moon, Search, Sun, Video,
} from 'lucide-react';
import type { CampusLinkSection } from './CampusLinkMobileNavigation';

type Props = {
  onBack: () => void;
  searchValue: string;
  onSearchChange: (value: string) => void;
  showFeedFilter: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  section: CampusLinkSection;
  onNavigate: (section: CampusLinkSection) => void;
  unreadNotificationCount: number;
  userName: string;
  roleLabel: string;
  organizationName: string;
};

export const CampusLinkHeader: React.FC<Props> = ({
  onBack,
  searchValue,
  onSearchChange,
  showFeedFilter,
  theme,
  onToggleTheme,
  section,
  onNavigate,
  unreadNotificationCount,
  userName,
  roleLabel,
  organizationName,
}) => (
  <header className="sticky top-0 z-40 border-b border-[#E7F2EB] bg-white/95 backdrop-blur">
    <div className="mx-auto flex h-[68px] max-w-[1280px] items-center gap-4 px-4 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="flex h-11 w-11 items-center justify-center rounded-xl text-[#69766F] transition hover:bg-[#F0F5F1]"
        aria-label="Retour à School Haïti"
        title="Retour à School Haïti"
      >
        <ArrowLeft size={19} aria-hidden="true" />
      </button>
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#111111]">
          <svg viewBox="0 0 40 40" className="h-8 w-8" aria-hidden="true">
            <path d="M19.5 8.5c-5.8-4.2-13.2.5-12 7.2.7 3.7 4.4 5.2 8.3 6.2 5.7 1.4 9.3 3.1 9.3 7.3 0 4.2-4.3 7-8.7 5.6-3.1-1-5.1-3.4-5.5-6.2" fill="none" stroke="#F5C518" strokeWidth="5.2" strokeLinecap="round" />
            <path d="M20.5 31.5c5.8 4.2 13.2-.5 12-7.2-.7-3.7-4.4-5.2-8.3-6.2-5.7-1.4-9.3-3.1-9.3-7.3 0-4.2 4.3-7 8.7-5.6 3.1 1 5.1 3.4 5.5 6.2" fill="none" stroke="#087F5B" strokeWidth="5.2" strokeLinecap="round" />
            <circle cx="10" cy="6" r="3.3" fill="#F5C518" />
            <circle cx="31" cy="5.5" r="3.3" fill="#087F5B" />
          </svg>
        </div>
        <div className="min-w-0">
          <p data-campus-brand className="truncate text-[18px] font-extrabold tracking-[-.04em] text-[#111111]">
            Campus<span className="text-[#087F5B]">Link</span>
          </p>
          <p className="hidden text-[10px] font-semibold uppercase tracking-[.16em] text-[#69766F] sm:block">
            Connecter. Partager. Grandir.
          </p>
        </div>
      </div>
      {showFeedFilter && <div className="mx-auto hidden max-w-[460px] flex-1 md:block">
        <label className="flex h-11 items-center gap-2 rounded-full bg-[#F4F7F4] px-4 text-[#69766F] focus-within:ring-2 focus-within:ring-[#087F5B]/20">
          <Search size={17} aria-hidden="true" />
          <input
            value={searchValue}
            onChange={event => onSearchChange(event.target.value)}
            aria-label="Filtrer les publications"
            placeholder="Filtrer les publications"
            className="w-full bg-transparent text-sm text-[#202522] outline-none placeholder:text-[#69766F]"
          />
        </label>
      </div>}
      <div className="ml-auto flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleTheme}
          className="flex h-11 w-11 items-center justify-center rounded-full text-[#58645C] hover:bg-[#F4F7F4]"
          aria-label={theme === 'light' ? 'Activer le thème sombre' : 'Activer le thème clair'}
          aria-pressed={theme === 'dark'}
          title={theme === 'light' ? 'Thème sombre' : 'Thème clair'}
        >
          {theme === 'light' ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />}
        </button>
        <button
          type="button"
          onClick={() => onNavigate('VIDEOS')}
          className={`flex h-11 w-11 items-center justify-center hover:bg-[#F4F7F4] ${section === 'VIDEOS' ? 'text-[#087F5B]' : 'text-[#58645C]'}`}
          aria-label="Ouvrir Campus Clips"
          aria-current={section === 'VIDEOS' ? 'page' : undefined}
          title="Campus Clips"
        >
          <Video size={19} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('EVENTS')}
          className={`flex h-11 w-11 items-center justify-center hover:bg-[#F4F7F4] ${section === 'EVENTS' ? 'text-[#087F5B]' : 'text-[#58645C]'}`}
          aria-label="Ouvrir le calendrier des événements"
          aria-current={section === 'EVENTS' ? 'page' : undefined}
          title="Événements"
        >
          <CalendarDays size={19} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('EXPLORE')}
          className={`flex h-11 w-11 items-center justify-center hover:bg-[#F4F7F4] md:hidden ${section === 'EXPLORE' ? 'text-[#087F5B]' : 'text-[#58645C]'}`}
          aria-label="Ouvrir la recherche CampusLink"
          aria-current={section === 'EXPLORE' ? 'page' : undefined}
          title="Rechercher"
        >
          <Search size={19} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('NOTIFICATIONS')}
          className="relative flex h-11 w-11 items-center justify-center text-[#58645C] hover:bg-[#F4F7F4]"
          aria-label={`Ouvrir les notifications${unreadNotificationCount ? `, ${unreadNotificationCount} non lues` : ''}`}
          title="Notifications"
          aria-current={section === 'NOTIFICATIONS' ? 'page' : undefined}
        >
          <Bell size={19} aria-hidden="true" />
          {unreadNotificationCount > 0 && (
            <span className="absolute right-1 top-1 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-[#087F5B] px-1 text-[9px] font-bold leading-none text-white">
              {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => onNavigate('PROFILE')}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-[#E7F2EB] text-xs font-bold text-[#087F5B]"
          aria-label="Ouvrir mon profil"
          title="Mon profil"
          aria-current={section === 'PROFILE' ? 'page' : undefined}
        >
          {userName.slice(0, 1).toUpperCase()}
        </button>
        <div className="hidden text-right sm:block">
          <p className="max-w-[180px] truncate text-xs font-bold text-[#202522]">{userName}</p>
          <p className="max-w-[190px] truncate text-[10px] text-[#69766F]">{roleLabel} · {organizationName}</p>
        </div>
      </div>
    </div>
  </header>
);

export default CampusLinkHeader;
