import { apiFetch } from '../../api/client';

export type CampusLinkFeedMode = 'recent' | 'following';
export type CampusLinkDiscoverKind =
  | 'ALL'
  | 'POSTS'
  | 'VIDEOS'
  | 'PEOPLE'
  | 'COMMUNITIES'
  | 'SCHOOLS'
  | 'EVENTS'
  | 'HASHTAGS';

export type CampusLinkReaction = 'LIKE' | 'LOVE' | 'APPLAUD';

export interface CampusLinkPost {
  id: string;
  organizationId: string;
  institutionName?: string;
  authorId: string;
  authorName: string;
  authorRole?: string;
  authorAvatar?: string | null;
  content: string;
  mediaUrl?: string | null;
  mediaType?: string | null;
  poll?: {
    id: string;
    question: string;
    endsAt: string | null;
    totalVotes: number;
    myOptionId: string | null;
    options: Array<{ id: string; label: string; position: number; votesCount: number }>;
  } | null;
  commentsCount?: number;
  myReaction?: CampusLinkReaction | null;
  reactionCounts?: { LIKE: number; LOVE: number; APPLAUD: number };
  createdAt: string;
  likesCount: number;
  hasLiked: boolean;
}

export interface CampusLinkGroup {
  id: string;
  organizationId: string;
  institutionName?: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  visibility?: 'PUBLIC' | 'PRIVATE';
  creatorId: string;
  creatorName?: string;
  memberCount: number | null;
  isMember: boolean;
  requestStatus?: string | null;
}

export interface CampusLinkPage<T> {
  items: T[];
  nextCursor: string | null;
}

export interface CampusLinkEvent {
  id: string;
  title: string;
  description?: string | null;
  location?: string | null;
  startsAt: string;
  endsAt: string;
  groupId: string;
  groupName?: string | null;
  institution?: string | null;
  organizationName?: string | null;
  timezone?: string;
  creatorName?: string | null;
  canManage?: boolean;
  canRSVP?: boolean;
  myRsvp?: string | null;
  rsvpCounts?: Record<string, number>;
  [key: string]: unknown;
}

export interface CampusLinkDiscoverPost {
  id: string;
  content: string;
  mediaUrl?: string | null;
  mediaType?: string | null;
  createdAt: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string | null;
  institution: string;
}

export interface CampusLinkDiscoverPerson {
  id: string;
  name: string;
  role: string;
  avatarUrl?: string | null;
  bio?: string | null;
  institution: string;
  followerCount?: number;
  isFollowing: boolean;
}

export interface CampusLinkDiscoverCommunity {
  id: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  visibility: 'PUBLIC' | 'PRIVATE';
  creatorId: string;
  institution: string;
  creatorName: string;
}

export interface CampusLinkDiscoverSchool {
  id: string;
  name: string;
  address?: string | null;
}

export interface CampusLinkDirectoryPerson {
  id: string;
  name: string;
  role: string;
  avatarUrl?: string | null;
  bio?: string | null;
  institution: string;
  followingCount: number;
  followerCount: number;
  isFollowing: boolean;
}

export interface CampusLinkDiscoverResponse {
  items: CampusLinkDiscoverPost[];
  people: CampusLinkDiscoverPerson[];
  communities: CampusLinkDiscoverCommunity[];
  schools: CampusLinkDiscoverSchool[];
  events: CampusLinkEvent[];
  hashtags: Array<{ tag: string; count: number }>;
  recommended: CampusLinkDiscoverPost[];
  hasMore: boolean;
  nextCursor: string | null;
}

const toQuery = (values: Record<string, string | undefined>) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== '') params.set(key, value);
  }
  const query = params.toString();
  return query ? `?${query}` : '';
};

/** The API remains the authority for membership, visibility and pagination. */
export const getCampusLinkFeed = (options: {
  feed?: CampusLinkFeedMode;
  cursor?: string | null;
  authorId?: string;
  mediaType?: 'VIDEO';
} = {}) => apiFetch<CampusLinkPage<CampusLinkPost>>(
  '/social/posts' + toQuery({
    feed: options.feed || 'recent',
    cursor: options.cursor || undefined,
    authorId: options.authorId,
    mediaType: options.mediaType,
  }),
);

export const getCampusLinkGroups = (cursor?: string | null) =>
  apiFetch<CampusLinkPage<CampusLinkGroup>>(
    '/social/groups' + toQuery({ cursor: cursor || undefined }),
  );

export const getCampusLinkEvents = (options: {
  start: Date;
  end: Date;
  cursor?: string | null;
}) => apiFetch<CampusLinkPage<CampusLinkEvent>>(
  '/social/events' + toQuery({
    start: options.start.toISOString(),
    end: options.end.toISOString(),
    cursor: options.cursor || undefined,
  }),
);

export const getCampusLinkPeople = (query = '') =>
  apiFetch<CampusLinkDirectoryPerson[]>(
    '/social/people' + toQuery({ q: query.trim() || undefined }),
  );

export const getCampusLinkDiscover = (options: {
  query?: string;
  kind?: CampusLinkDiscoverKind;
  cursor?: string | null;
  limit?: number;
}) => apiFetch<CampusLinkDiscoverResponse>(
  '/social/discover' + toQuery({
    q: options.query?.trim(),
    kind: options.kind || 'ALL',
    cursor: options.cursor || undefined,
    limit: String(options.limit || 20),
  }),
);
