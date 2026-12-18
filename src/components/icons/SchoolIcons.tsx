import React from 'react';

type IconProps = React.SVGProps<SVGSVGElement>;
type IconName =
  | 'dashboard' | 'users' | 'graduation-cap' | 'layers' | 'calendar' | 'user-check'
  | 'award' | 'file-text' | 'book-open' | 'banknote' | 'message-square' | 'bell'
  | 'globe' | 'shield-alert' | 'log-out' | 'building' | 'menu' | 'close' | 'search'
  | 'user' | 'lock' | 'inbox' | 'check-circle' | 'x-circle' | 'plus' | 'refresh'
  | 'user-cog' | 'user-plus' | 'headset' | 'settings' | 'key' | 'chart' | 'shield-check'
  | 'scroll' | 'more' | 'sun' | 'moon' | 'alert-circle' | 'info' | 'arrow-left' | 'arrow-right' | 'mail' | 'help-circle' | 'sparkles' | 'key' | 'copy' | 'alert-triangle' | 'send' | 'check' | 'clock' | 'external-link' | 'user-x' | 'link' | 'receipt' | 'printer' | 'history' | 'phone' | 'video' | 'chevron-left' | 'calculator' | 'trophy' | 'clipboard-list' | 'calendar-days' | 'activity' | 'list-filter' | 'check-check' | 'settings-sliders' | 'bus' | 'utensils' | 'package' | 'wrench' | 'heart-pulse' | 'bed-double' | 'door-open' | 'mic' | 'mic-off' | 'video-off' | 'phone-off' | 'wifi' | 'wifi-off' | 'clipboard-check' | 'wallet';

const paths: Record<IconName, React.ReactNode> = {
  dashboard: <><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
  'graduation-cap': <><path d="m2 10 10-6 10 6-10 6-10-6Z"/><path d="M6 12.5V17c3 2.5 9 2.5 12 0v-4.5M22 10v6"/></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
  'user-check': <><circle cx="9" cy="8" r="4"/><path d="M3 21v-2a6 6 0 0 1 12 0v2M16 11l2 2 4-4"/></>,
  award: <><circle cx="12" cy="8" r="6"/><path d="m8.2 13-1.2 8 5-3 5 3-1.2-8"/></>,
  'file-text': <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></>,
  'book-open': <><path d="M12 7v14M3 5a2 2 0 0 1 2-2h3a4 4 0 0 1 4 4 4 4 0 0 1 4-4h3a2 2 0 0 1 2 2v13a1 1 0 0 1-1 1h-4a4 4 0 0 0-4 2 4 4 0 0 0-4-2H4a1 1 0 0 1-1-1Z"/></>,
  banknote: <><rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 9h.01M18 15h.01"/></>,
  'message-square': <><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
  globe: <><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/></>,
  'shield-alert': <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="M12 8v4M12 16h.01"/></>,
  'log-out': <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></>,
  building: <><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 21V9h6v12M7 7h.01M17 7h.01M7 11h.01M17 11h.01"/></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>,
  close: <><path d="m18 6-12 12M6 6l12 12"/></>,
  search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
  user: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
  inbox: <><path d="M4 4h16l2 12h-6l-2 3h-4l-2-3H2L4 4Z"/><path d="M2 16h6l2 3h4l2-3h6"/></>,
  'check-circle': <><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>,
  'x-circle': <><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/></>,
  plus: <><path d="M12 5v14M5 12h14"/></>,
  refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9a7 7 0 0 1 12-2L20 12M4 12l2.4 5a7 7 0 0 0 12-2"/></>,
  'user-cog': <><circle cx="9" cy="8" r="4"/><path d="M3 21v-2a6 6 0 0 1 9-5.2M19 15l1 1 2-1-1 2 1 2-2-1-1 1-1-2 1-2-1-1Z"/></>,
  'user-plus': <><circle cx="9" cy="8" r="4"/><path d="M3 21v-2a6 6 0 0 1 9-5.2M19 8v6M16 11h6"/></>,
  headset: <><path d="M3 13v-2a9 9 0 0 1 18 0v2"/><path d="M5 13h2v7H5a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2Zm14 0h-2v7h2a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2Z"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.6a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.6-1.4-2.4 1.4-1.1a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.6a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.6 1.4 2.4-1.4 1.1a8 8 0 0 1 0 2Z"/></>,
  key: <><circle cx="8" cy="15" r="5"/><path d="m12 11 9-9m-4 4 3 3m-6-1 3 3"/></>,
  chart: <><path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6" rx="1"/><rect x="13" y="8" width="3" height="10" rx="1"/><rect x="19" y="4" width="3" height="14" rx="1"/></>,
  'shield-check': <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></>,
  scroll: <><path d="M8 21h12a2 2 0 0 0 2-2V7H8a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3ZM5 10a2 2 0 1 1 0-4h15V4a2 2 0 0 0-2-2H8"/></>,
  more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></>,
  moon: <><path d="M20.9 13A8.5 8.5 0 0 1 11 3.1 8.5 8.5 0 1 0 20.9 13Z"/></>,
  'alert-circle': <><circle cx="12" cy="12" r="9"/><path d="M12 7v5m0 4h.01"/></>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></>,
  'arrow-left': <><path d="M19 12H5m7 7-7-7 7-7"/></>,
  'arrow-right': <><path d="M5 12h14m-7-7 7 7-7 7"/></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></>,
  'help-circle': <><circle cx="12" cy="12" r="9"/><path d="M9.6 9a2.5 2.5 0 1 1 4.2 1.8c-1.1 1-1.8 1.3-1.8 3m0 3h.01"/></>,
  sparkles: <><path d="m12 3 1.6 5.4L19 10l-5.4 1.6L12 17l-1.6-5.4L5 10l5.4-1.6L12 3ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></>,
  'alert-triangle': <><path d="m10.3 3.9-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.1l-8-14a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/></>,
  send: <><path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/></>,
  check: <><path d="m5 12 4 4L19 6"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  'external-link': <><path d="M14 3h7v7m0-7-9 9"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></>,
  'user-x': <><circle cx="9" cy="8" r="4"/><path d="M3 21v-2a6 6 0 0 1 8.5-5.5M16 16l5 5m0-5-5 5"/></>,
  link: <><path d="M10 13a5 5 0 0 0 7.1 0l3-3A5 5 0 0 0 13 2.9l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.1 0l-3 3A5 5 0 0 0 11 21.1l1.7-1.7"/></>,
  receipt: <><path d="M4 3v18l4-2 4 2 4-2 4 2V3l-4 2-4-2-4 2-4-2Z"/><path d="M8 9h8M8 13h6"/></>,
  printer: <><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v7H6zM18 12h.01"/></>,
  history: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5m4-1v5l3 2"/></>,
  phone: <><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7l.4 2.8a2 2 0 0 1-.6 1.7L7.6 9.5a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 1.7-.6l2.8.4a2 2 0 0 1 1.6 1.9Z"/></>,
  video: <><rect x="3" y="5" width="13" height="14" rx="2"/><path d="m16 10 5-3v10l-5-3"/></>,
  'chevron-left': <><path d="m15 18-6-6 6-6"/></>,
  calculator: <><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 11h2m4 0h2M8 15h2m4 0h2M8 19h2m4 0h2"/></>,
  trophy: <><path d="M8 21h8m-4-4v4M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4v2a4 4 0 0 0 4 4m9-6h3v2a4 4 0 0 1-4 4"/></>,
  'clipboard-list': <><rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 4V2h6v2M9 10h6m-6 4h6m-6 4h3"/></>,
  'calendar-days': <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/></>,
  activity: <><path d="M3 12h4l3-8 4 16 3-8h4"/></>,
  'list-filter': <><path d="M4 6h16M7 12h10m-7 6h4"/></>,
  'check-check': <><path d="m3 12 4 4 8-8m-2 8 2 2 6-6"/></>,
  'settings-sliders': <><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="11" cy="18" r="2" fill="currentColor"/></>,
  bus: <><path d="M5 17h14l1-8a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3l1 8Z"/><path d="M5 12h14M7 17v3m10-3v3M7 9h.01M17 9h.01"/></>,
  utensils: <><path d="M7 2v8m-3-8v5a3 3 0 0 0 6 0V2M7 10v12M17 2v20m0-20c3 3 3 7 0 10"/></>,
  package: <><path d="m12 2 9 5v10l-9 5-9-5V7l9-5Z"/><path d="m3 7 9 5 9-5m-9 5v10m-5-15 10 5"/></>,
  wrench: <><path d="M14.7 6.3a5 5 0 0 0-6.4 6.4L2 19l3 3 6.3-6.3a5 5 0 0 0 6.4-6.4L14 13l-3-3 3.7-3.7Z"/></>,
  'heart-pulse': <><path d="M20.8 8.8c0 5.2-8.8 11-8.8 11s-8.8-5.8-8.8-11A4.8 4.8 0 0 1 12 6a4.8 4.8 0 0 1 8.8 2.8Z"/><path d="M3 12h4l2-3 3 6 2-3h7"/></>,
  'bed-double': <><path d="M3 18V6m18 12V9a2 2 0 0 0-2-2H9a2 2 0 0 0-2 2v9M3 14h18M7 10h.01M12 10h.01M3 18v3m18-3v3"/></>,
  'door-open': <><path d="M4 21h16M6 21V4a2 2 0 0 1 2-2h8v19M16 12h.01"/></>,
  mic: <><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8"/></>,
  'mic-off': <><path d="M9 9v3a3 3 0 0 0 5.1 2.1M15 9V5a3 3 0 0 0-5.8-1M5 10v2a7 7 0 0 0 11.9 5M19 10v2m-7 7v3m-4 0h8M2 2l20 20"/></>,
  'video-off': <><path d="m2 2 20 20M10.7 5H16a2 2 0 0 1 2 2v3l4-3v10l-4-3v1M6 6.2A2 2 0 0 0 4 8v8a2 2 0 0 0 2 2h10"/></>,
  'phone-off': <><path d="M10.6 10.6a16 16 0 0 0 2.8 2.8m3.2-.8 2.8.4a2 2 0 0 1 1.6 1.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 1.1 2.2M2 2l20 20"/></>,
  wifi: <><path d="M5 12.5a11 11 0 0 1 14 0M2 9a16 16 0 0 1 20 0m-14 7a6 6 0 0 1 8 0m-4 4h.01"/></>,
  'wifi-off': <><path d="M2 9a16 16 0 0 1 13-2m4 1a16 16 0 0 1 3 1m-17 3a11 11 0 0 1 5-2m5 1a11 11 0 0 1 3 2m-9 2a6 6 0 0 1 5 0m-2 4h.01M2 2l20 20"/></>,
  'clipboard-check': <><rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 4V2h6v2m-7 9 2 2 5-5"/></>,
  wallet: <><rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18m-5 5h2"/></>,
};

export const SchoolIcon: React.FC<IconProps & { name: IconName }> = ({ name, ...props }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...props}>
    {paths[name]}
  </svg>
);

const makeIcon = (name: IconName) => {
  const Component: React.FC<IconProps> = (props) => <SchoolIcon name={name} {...props} />;
  Component.displayName = name.replace(/(^|-)([a-z])/g, (_, _dash, letter) => letter.toUpperCase());
  return Component;
};

export const LayoutDashboard = makeIcon('dashboard');
export const Users = makeIcon('users');
export const GraduationCap = makeIcon('graduation-cap');
export const Layers = makeIcon('layers');
export const Calendar = makeIcon('calendar');
export const UserCheck = makeIcon('user-check');
export const Award = makeIcon('award');
export const FileText = makeIcon('file-text');
export const BookOpen = makeIcon('book-open');
export const Banknote = makeIcon('banknote');
export const MessageSquare = makeIcon('message-square');
export const Bell = makeIcon('bell');
export const Globe = makeIcon('globe');
export const ShieldAlert = makeIcon('shield-alert');
export const LogOut = makeIcon('log-out');
export const Building2 = makeIcon('building');
export const Menu = makeIcon('menu');
export const X = makeIcon('close');
export const Search = makeIcon('search');
export const UserRound = makeIcon('user');
export const LockKeyhole = makeIcon('lock');
export const Inbox = makeIcon('inbox');
export const Lock = makeIcon('lock');
export const CheckCircle2 = makeIcon('check-circle');
export const XCircle = makeIcon('x-circle');
export const Plus = makeIcon('plus');
export const RefreshCw = makeIcon('refresh');
export const UserCog = makeIcon('user-cog');
export const UserPlus = makeIcon('user-plus');
export const Headset = makeIcon('headset');
export const Settings = makeIcon('settings');
export const KeyRound = makeIcon('key');
export const BarChart3 = makeIcon('chart');
export const ShieldCheck = makeIcon('shield-check');
export const ScrollText = makeIcon('scroll');
export const MoreHorizontal = makeIcon('more');

export const Sun = makeIcon('sun');
export const Moon = makeIcon('moon');

export const AlertCircle = makeIcon('alert-circle');
export const Info = makeIcon('info');
export const ArrowLeft = makeIcon('arrow-left');
export const ArrowRight = makeIcon('arrow-right');
export const Mail = makeIcon('mail');
export const HelpCircle = makeIcon('help-circle');
export const Sparkles = makeIcon('sparkles');
export const Key = makeIcon('key');
export const Copy = makeIcon('copy');
export const AlertTriangle = makeIcon('alert-triangle');
export const Send = makeIcon('send');
export const Check = makeIcon('check');
export const Clock = makeIcon('clock');
export const ExternalLink = makeIcon('external-link');
export const UserX = makeIcon('user-x');
export const Link2 = makeIcon('link');
export const Receipt = makeIcon('receipt');
export const Printer = makeIcon('printer');
export const History = makeIcon('history');
export const Phone = makeIcon('phone');
export const Video = makeIcon('video');
export const ChevronLeft = makeIcon('chevron-left');
export const Calculator = makeIcon('calculator');
export const Trophy = makeIcon('trophy');
export const ClipboardList = makeIcon('clipboard-list');
export const CalendarDays = makeIcon('calendar-days');
export const Activity = makeIcon('activity');
export const Clock3 = makeIcon('clock');
export const ListFilter = makeIcon('list-filter');
export const CheckCheck = makeIcon('check-check');
export const Settings2 = makeIcon('settings-sliders');
export const Bus = makeIcon('bus');
export const Utensils = makeIcon('utensils');
export const Package = makeIcon('package');
export const Wrench = makeIcon('wrench');
export const HeartPulse = makeIcon('heart-pulse');
export const BedDouble = makeIcon('bed-double');
export const DoorOpen = makeIcon('door-open');
export const Mic = makeIcon('mic');
export const MicOff = makeIcon('mic-off');
export const VideoOff = makeIcon('video-off');
export const PhoneOff = makeIcon('phone-off');
export const Wifi = makeIcon('wifi');
export const WifiOff = makeIcon('wifi-off');
export const ClipboardCheck = makeIcon('clipboard-check');
export const Wallet = makeIcon('wallet');
