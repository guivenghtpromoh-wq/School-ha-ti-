import React from 'react';

type IconProps = React.SVGProps<SVGSVGElement> & { size?: number };
const Base: React.FC<IconProps> = ({ size = 20, children, ...props }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...props}>{children}</svg>
);

export const ArrowLeft: React.FC<IconProps> = p => <Base {...p}><path d="M19 12H5m7 7-7-7 7-7"/></Base>;
export const Search: React.FC<IconProps> = p => <Base {...p}><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></Base>;
export const SquarePen: React.FC<IconProps> = p => <Base {...p}><path d="M13 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="m15 4 5 5M9 15l9.8-9.8a2.1 2.1 0 0 1 3 3L12 18l-4 1z"/></Base>;
export const MoreVertical: React.FC<IconProps> = p => <Base {...p}><circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/></Base>;
export const LockKeyhole: React.FC<IconProps> = p => <Base {...p}><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></Base>;
export const Send: React.FC<IconProps> = p => <Base {...p}><path d="m21 3-7.2 18-3.6-7.2L3 10.2z"/><path d="M10.2 13.8 21 3"/></Base>;
export const Phone: React.FC<IconProps> = p => <Base {...p}><path d="M6.5 3.5 9 3l2 5-2 1.8a15 15 0 0 0 5.2 5.2L16 13l5 2-.5 2.5a3 3 0 0 1-3.2 2.5A17 17 0 0 1 4 6.7a3 3 0 0 1 2.5-3.2z"/></Base>;
export const Video: React.FC<IconProps> = p => <Base {...p}><rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/></Base>;
export const Sun: React.FC<IconProps> = p => <Base {...p}><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></Base>;
export const Moon: React.FC<IconProps> = p => <Base {...p}><path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5 8.8 8.8 0 1 0 20.5 15.2z"/></Base>;
export const Monitor: React.FC<IconProps> = p => <Base {...p}><rect x="2.5" y="3.5" width="19" height="14" rx="2"/><path d="M8 21h8m-4-3.5V21"/></Base>;
export const Paperclip: React.FC<IconProps> = p => <Base {...p}><path d="m8 12.5 7.8-7.8a3.5 3.5 0 0 1 5 5L10 20.5a5 5 0 0 1-7-7L13.5 3"/></Base>;
export const Smile: React.FC<IconProps> = p => <Base {...p}><circle cx="12" cy="12" r="9"/><path d="M8 14.5s1.3 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/></Base>;
export const Mic: React.FC<IconProps> = p => <Base {...p}><rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v4m-4 0h8"/></Base>;
export const Users: React.FC<IconProps> = p => <Base {...p}><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20v-1.5A5 5 0 0 1 7.5 13h3a5 5 0 0 1 5 5V20z"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.5m2 2a4.5 4.5 0 0 1 3.5 4.4V20"/></Base>;
export const MessageCircle: React.FC<IconProps> = p => <Base {...p}><path d="M20.5 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.8-4.4a8.5 8.5 0 1 1 15.7-5.1z"/><path d="M8 11.5h.01M12 11.5h.01M16 11.5h.01"/></Base>;
export const Settings: React.FC<IconProps> = p => <Base {...p}><path d="m9.5 3 .5-1h4l.5 1 1.7 1 .9-.2 2 3.5-.5.8v2l.5.8-2 3.5-.9-.2-1.7 1-.5 1h-4l-.5-1-1.7-1-.9.2-2-3.5.5-.8v-2l-.5-.8 2-3.5.9.2z"/><circle cx="12" cy="9.5" r="3"/></Base>;
export const ShieldCheck: React.FC<IconProps> = p => <Base {...p}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m8.5 12 2.3 2.3 4.8-5"/></Base>;
export const X: React.FC<IconProps> = p => <Base {...p}><path d="m5 5 14 14M19 5 5 19"/></Base>;
export const UserRound: React.FC<IconProps> = p => <Base {...p}><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></Base>;
export const CheckCheck: React.FC<IconProps> = p => <Base {...p}><path d="m2.5 12.5 4 4L15 8m-4 4.5 3.5 4L22 9"/></Base>;
export const Plus: React.FC<IconProps> = p => <Base {...p}><path d="M12 4v16M4 12h16"/></Base>;
export const ChevronRight: React.FC<IconProps> = p => <Base {...p}><path d="m9 5 7 7-7 7"/></Base>;
export const FileText: React.FC<IconProps> = p => <Base {...p}><path d="M6 2.5h8l4 4V21H6z"/><path d="M14 2.5v5h4M9 12h6m-6 4h6"/></Base>;
export const Image: React.FC<IconProps> = p => <Base {...p}><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></Base>;
export const Bell: React.FC<IconProps> = p => <Base {...p}><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12h4"/></Base>;
export const Globe: React.FC<IconProps> = p => <Base {...p}><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></Base>;
export const CircleHelp: React.FC<IconProps> = p => <Base {...p}><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 4.3 2c-1.2 1-1.8 1.3-1.8 3m0 3h.01"/></Base>;
export const SlidersHorizontal: React.FC<IconProps> = p => <Base {...p}><path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2" fill="currentColor"/><circle cx="16" cy="12" r="2" fill="currentColor"/><circle cx="10" cy="18" r="2" fill="currentColor"/></Base>;
export const MicOff: React.FC<IconProps> = p => <Base {...p}><path d="M9 9v4a3 3 0 0 0 5.2 2M15 9V6a3 3 0 0 0-5.8-1M5.5 11.5a6.5 6.5 0 0 0 11 4.6M12 18v4m-4 0h8M3 3l18 18"/></Base>;
export const VideoOff: React.FC<IconProps> = p => <Base {...p}><path d="m3 3 18 18M10 6h4a2 2 0 0 1 2 2v2l5-3v10l-4-2.4M3 7v10a2 2 0 0 0 2 2h10"/></Base>;
export const PhoneOff: React.FC<IconProps> = p => <Base {...p}><path d="m3 3 18 18M5 9l4-4 4 3-2 2m2 2 3 3 3-2 3 4-4 4"/></Base>;
export const UserX: React.FC<IconProps> = p => <Base {...p}><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20v-1.5A5 5 0 0 1 7.5 13h3a5 5 0 0 1 5 5V20m1-11 6 6m0-6-6 6"/></Base>;
