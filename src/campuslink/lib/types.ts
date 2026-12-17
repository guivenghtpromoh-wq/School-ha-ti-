export type FollowStatus = 'NONE' | 'PENDING' | 'ACCEPTED' | 'SELF';
export interface MiniUser { id: string; handle: string; displayName: string; avatarUrl: string | null; isVerified?: boolean }
export interface Post {
  id: string; kind: 'VIDEO' | 'IMAGE' | 'TEXT'; status: string; visibility: string; title: string; description: string;
  language: string; category: string; hashtags: string[]; isOfficial: boolean; durationMs: number | null;
  allowComments: boolean; allowShares: boolean; createdAt: string; publishedAt: string | null; failureReason?: string; editSpec?: any;
  author: MiniUser; institution: { id: string; name: string; isVerified: boolean } | null;
  community: { id: string; name: string; slug: string; kind: string } | null; event: { id: string; title: string } | null;
  media: { url: string; mime: string; width: number | null; height: number | null } | null;
  cover: { url: string } | null; captions: { url: string } | null;
  counts: { likes: number; comments: number; saves: number; shares: number; views: number };
  viewer: { liked: boolean; saved: boolean; followStatus: FollowStatus; isOwner: boolean };
  reason?: { code: string; detail: string | null };
}
export interface Profile extends MiniUser {
  bio: string; links: { label: string; url: string }[]; isPrivate: boolean; isMinor?: boolean;
  institution: { id: string; name: string; isVerified: boolean; hiddenFromOthers: boolean } | null; roleLabel: string | null;
  showInstitution?: boolean; showRole?: boolean; accountStatus?: string;
  counts: { followers: number; following: number; posts: number };
  viewer: { isSelf: boolean; followStatus: FollowStatus; followsMe: boolean; iBlocked: boolean; locked: boolean };
}
export interface Community {
  id: string; kind: 'COMMUNITY' | 'CLUB'; slug: string; name: string; description: string; category: string; rules: string;
  coverUrl: string | null; visibility: string; joinPolicy: string; status: string; institution: { id: string; name: string } | null;
  memberCount: number; postCount: number; viewer: { role: string | null; status: string; canManage: boolean; canModerate: boolean };
}
export interface ClEvent {
  id: string; title: string; description: string; rules: string; eventType: string; coverUrl: string | null; startsAt: string; endsAt: string | null;
  mode: string; location: string; onlineUrl: string; visibility: string; isOfficial: boolean; capacity: number | null; showParticipants: boolean;
  status: string; timeline: 'UPCOMING' | 'ONGOING' | 'PAST' | 'CANCELLED'; participantCount: number; organizer: MiniUser;
  institution: { id: string; name: string } | null; community: { id: string; name: string; slug: string } | null;
  viewer: { going: boolean; canManage: boolean };
}
export interface Me {
  scope: 'SCHOOL' | 'PLATFORM';
  capabilities: { isMember: boolean; isMinor: boolean; canModerate: boolean; isPlatformAdmin: boolean; canPublishOfficial: boolean; canPostPublic: boolean; accountStatus: string; restrictedUntil: string | null };
  profile: Profile | null;
  settings: Record<string, any> | null;
  unread?: { notifications: number; conversations: number; message_requests: number; follow_requests: number };
}
