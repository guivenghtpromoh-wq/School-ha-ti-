import React from 'react';

type CampusIconProps = React.SVGProps<SVGSVGElement> & { size?: number | string };

const paths: Record<string, string> = {
  ArrowLeft: 'M19 12H5 M12 19l-7-7 7-7',
  Bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4',
  Compass: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20 M16.2 7.8l-2.8 6.4-6.4 2.8 2.8-6.4z',
  Download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3',
  Home: 'M3 10.5 12 3l9 7.5 M5 9v12h14V9 M9 21v-7h6v7',
  ImagePlus: 'M3 3h14v14H3z M3 13l4-4 4 4 2-2 4 4 M19 8v6 M16 11h6',
  MessageCircle: 'M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z',
  MoreHorizontal: 'M5 12h.01 M12 12h.01 M19 12h.01',
  Plus: 'M12 5v14 M5 12h14',
  Search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16 M21 21l-4.3-4.3',
  Send: 'M22 2 11 13 M22 2l-7 20-4-9-9-4z',
  ShieldCheck: 'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11 M9 12l2 2 4-4',
  Users: 'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 21v-2a4 4 0 0 0-3-3.9 M16 3.1a4 4 0 0 1 0 7.8',
  UserPlus: 'M15 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M19 8v6 M16 11h6',
  UserCheck: 'M15 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M16 11l2 2 4-4',
  Ban: 'M18.4 5.6a9 9 0 1 0 0 12.8 9 9 0 0 0 0-12.8 M5.6 18.4 18.4 5.6',
  Heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8z',
  MessageSquare: 'M21 15a4 4 0 0 1-4 4H7l-4 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z',
  X: 'M18 6 6 18 M6 6l12 12',
  GraduationCap: 'M22 10 12 5 2 10l10 5 10-5z M6 12v5c4 3 8 3 12 0v-5 M22 10v6',
  Building2: 'M3 21h18 M5 21V5l7-3 7 3v16 M9 9h2 M9 13h2 M9 17h2 M15 9h2 M15 13h2 M15 17h2',
  UserRound: 'M20 21a8 8 0 0 0-16 0 M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10',
  Video: 'M15 10l5-3v10l-5-3 M3 6h12v12H3z',
  CalendarDays: 'M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2 M8 14h.01 M12 14h.01 M16 14h.01 M8 17h.01 M12 17h.01',
  ChevronLeft: 'm15 18-6-6 6-6',
  ChevronRight: 'm9 18 6-6-6-6',
  Moon: 'M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13z',
  Sun: 'M12 3v2 M12 19v2 M5.6 5.6 7 7 M17 17l1.4 1.4 M3 12h2 M19 12h2 M5.6 18.4 7 17 M17 7l1.4-1.4 M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  Bookmark: 'M6 3h12v18l-6-4-6 4z',
  Scissors: 'M6 6a2 2 0 1 0 0 .01 M6 18a2 2 0 1 0 0 .01 M8 7l12 10 M8 17 20 7 M14 12l-2 2',
  Trash2: 'M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6 M10 11v5 M14 11v5',
  Film: 'M4 4h16v16H4z M4 8h16 M4 16h16 M8 4v4 M16 4v4 M8 16v4 M16 16v4',
  Share2: 'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M8.6 10.5l6.8-3 M8.6 13.5l6.8 3',
  Sparkles: 'm12 3 1.5 5.5L19 10l-5.5 1.5L12 17l-1.5-5.5L5 10l5.5-1.5z M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8z M5 3l.7 2.3L8 6l-2.3.7L5 9l-.7-2.3L2 6l2.3-.7z',
};

function makeIcon(name: string) {
  const Icon = ({ size = 24, fill = 'none', strokeWidth = 1.8, ...props }: CampusIconProps) => (
    <svg viewBox="0 0 24 24" width={size} height={size} fill={fill} stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" focusable="false" {...props}>
      <path d={paths[name]} />
    </svg>
  );
  Icon.displayName = name;
  return Icon;
}

export const ArrowLeft = makeIcon('ArrowLeft');
export const Bell = makeIcon('Bell');
export const Compass = makeIcon('Compass');
export const Download = makeIcon('Download');
export const Home = makeIcon('Home');
export const ImagePlus = makeIcon('ImagePlus');
export const MessageCircle = makeIcon('MessageCircle');
export const MoreHorizontal = makeIcon('MoreHorizontal');
export const Plus = makeIcon('Plus');
export const Search = makeIcon('Search');
export const Send = makeIcon('Send');
export const ShieldCheck = makeIcon('ShieldCheck');
export const Users = makeIcon('Users');
export const UserPlus = makeIcon('UserPlus');
export const UserCheck = makeIcon('UserCheck');
export const Ban = makeIcon('Ban');
export const Heart = makeIcon('Heart');
export const MessageSquare = makeIcon('MessageSquare');
export const X = makeIcon('X');
export const GraduationCap = makeIcon('GraduationCap');
export const Building2 = makeIcon('Building2');
export const UserRound = makeIcon('UserRound');
export const Video = makeIcon('Video');
export const CalendarDays = makeIcon('CalendarDays');
export const ChevronLeft = makeIcon('ChevronLeft');
export const ChevronRight = makeIcon('ChevronRight');
export const Moon = makeIcon('Moon');
export const Sun = makeIcon('Sun');
export const Bookmark = makeIcon('Bookmark');
export const Scissors = makeIcon('Scissors');
export const Trash2 = makeIcon('Trash2');
export const Film = makeIcon('Film');
export const Share2 = makeIcon('Share2');
export const Sparkles = makeIcon('Sparkles');
