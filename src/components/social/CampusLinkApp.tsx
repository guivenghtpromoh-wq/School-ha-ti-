import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Bell, Compass, Download, Home, ImagePlus, MessageCircle,
  MoreHorizontal, Plus, Search, Send, ShieldCheck, Users, UserPlus, UserCheck, Ban,
  Heart, MessageSquare, X, GraduationCap, Building2, UserRound, Video, CalendarDays, ChevronLeft, ChevronRight, Moon, Sun, Bookmark,
} from '../../assets/icons/campuslink-icons';
import './CampusLinkDesignSystem.css';
import { apiFetch, getPrivateKey, storePrivateKey, generateE2EEKeyPair, encryptE2EEMessage, decryptE2EEMessage, checkPeerKeyFingerprint, acceptPeerKeyFingerprint, exportE2EERecoveryBackup, restoreE2EERecoveryBackup } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { CampusLinkVideoEditor } from './CampusLinkVideoEditor';
import { CampusLinkStories } from './CampusLinkStories';

function campusBytesToBase64(bytes: Uint8Array): string {
  let binary=''; const chunk=0x8000; for(let i=0;i<bytes.length;i+=chunk)binary+=String.fromCharCode(...bytes.subarray(i,i+chunk)); return btoa(binary);
}
function campusBase64ToBytes(value: string): Uint8Array {
  const binary=atob(value);const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return bytes;
}
async function encryptCampusAttachment(file: File): Promise<{encryptedBase64:string;key:string;iv:string}> {
  const rawKey=crypto.getRandomValues(new Uint8Array(32));const iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await crypto.subtle.importKey('raw',rawKey,{name:'AES-GCM'},false,['encrypt']);
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,await file.arrayBuffer());
  return {encryptedBase64:campusBytesToBase64(new Uint8Array(encrypted)),key:campusBytesToBase64(rawKey),iv:campusBytesToBase64(iv)};
}

type SocialPost = {
  id: string;
  organizationId: string;
  institutionName?: string;
  authorId: string;
  authorName: string;
  authorRole?: string;
  authorAvatar?: string;
  content: string;
  mediaUrl?: string;
  mediaType?: string;
  poll?: { id: string; question: string; endsAt: string | null; totalVotes: number; myOptionId: string | null; options: { id: string; label: string; position: number; votesCount: number }[] } | null;
  commentsCount?: number;
  myReaction?: 'LIKE' | 'LOVE' | 'APPLAUD' | null;
  reactionCounts?: { LIKE: number; LOVE: number; APPLAUD: number };
  createdAt: string;
  likesCount: number;
  hasLiked: boolean;
};

type SocialGroup = { id: string; organizationId: string; institutionName?: string; name: string; description?: string; visibility?: 'PUBLIC'|'PRIVATE'; creatorId: string; creatorName?: string; memberCount: number | null; isMember: boolean; requestStatus?: string | null; };
type SocialSection = 'FOR_YOU' | 'EXPLORE' | 'VIDEOS' | 'STORIES' | 'EVENTS' | 'CREATE' | 'GROUPS' | 'MESSAGES' | 'NOTIFICATIONS' | 'SAVED' | 'PROFILE' | 'SETTINGS';

const navigation: { id: SocialSection; label: string; icon: React.ElementType }[] = [
  { id: 'FOR_YOU', label: 'Accueil', icon: Home },
  { id: 'EXPLORE', label: 'Explorer', icon: Compass },
  { id: 'STORIES', label: 'Stories', icon: ImagePlus },
  { id: 'GROUPS', label: 'Communautés', icon: Users },
  { id: 'EVENTS', label: 'Événements', icon: CalendarDays },
  { id: 'MESSAGES', label: 'Messages', icon: MessageCircle },
  { id: 'NOTIFICATIONS', label: 'Notifications', icon: Bell },
  { id: 'SAVED', label: 'Enregistrements', icon: Bookmark },
  { id: 'PROFILE', label: 'Profil', icon: UserRound },
  { id: 'CREATE', label: 'Studio', icon: Plus },
  { id: 'SETTINGS', label: 'Paramètres', icon: ShieldCheck },
];

const mobileNavigation: { id: SocialSection; label: string; icon: React.ElementType }[] = [
  { id: 'FOR_YOU', label: 'Accueil', icon: Home },
  { id: 'EXPLORE', label: 'Explorer', icon: Compass },
  { id: 'CREATE', label: 'Créer', icon: Plus },
  { id: 'MESSAGES', label: 'Messages', icon: MessageCircle },
  { id: 'PROFILE', label: 'Profil', icon: UserRound },
];

const campusDateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;

const formatVideoSize = (bytes: number) => bytes < 1024 * 1024
  ? `${Math.max(1, Math.round(bytes / 1024))} Ko`
  : `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;

export const CampusLinkApp: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, organization } = useAuth();
  const { showToast } = useToast();
  const [section, setSection] = useState<SocialSection>('FOR_YOU');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try { return window.localStorage.getItem('campuslink:theme') === 'dark' ? 'dark' : 'light'; }
    catch { return 'light'; }
  });
  useEffect(() => {
    try { window.localStorage.setItem('campuslink:theme', theme); } catch { /* Storage may be unavailable. */ }
  }, [theme]);
  const [sharedPostId, setSharedPostId] = useState<string | null>(() => {
    const value = new URLSearchParams(location.search).get('post');
    return value && value.length <= 128 ? value : null;
  });
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const requested = params.get('section');
    const postId = params.get('post');
    if (postId && postId.length <= 128) {
      setSharedPostId(postId);
      setSection('FOR_YOU');
    } else {
      setSharedPostId(null);
      if (requested === 'EVENTS' || requested === 'PROFILE' || requested === 'STORIES') setSection(requested);
    }
  }, [location.search]);
  const [campusEvents, setCampusEvents] = useState<any[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsCursor, setEventsCursor] = useState<string|null>(null);
  const [eventsHasMore, setEventsHasMore] = useState(false);
  const [eventsMoreLoading, setEventsMoreLoading] = useState(false);
  const [eventsMonth, setEventsMonth] = useState(() => new Date());
  const [selectedEventDate, setSelectedEventDate] = useState(() => campusDateKey(new Date()));
  const [globalEventGroupId, setGlobalEventGroupId] = useState('');
  const [globalEventDraft, setGlobalEventDraft] = useState({title:'',description:'',location:'',startsAt:'',endsAt:''});
  const [globalEventCreating, setGlobalEventCreating] = useState(false);
  const [feedMode, setFeedMode] = useState<'recent' | 'following'>('recent');
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [postsCursor, setPostsCursor] = useState<string | null>(null);
  const [postsHasMore, setPostsHasMore] = useState(false);
  const [postsMoreLoading, setPostsMoreLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [studioSavedDrafts, setStudioSavedDrafts] = useState<any[]>([]);
  const [studioSavedDraftsLoading, setStudioSavedDraftsLoading] = useState(false);
  const [studioDraftTitle, setStudioDraftTitle] = useState('');
  const [renamingStudioDraftId, setRenamingStudioDraftId] = useState<string | null>(null);
  const [renamingStudioDraftTitle, setRenamingStudioDraftTitle] = useState('');
  const [studioDraftSaving, setStudioDraftSaving] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordChanging, setPasswordChanging] = useState(false);
  const [accountSessions, setAccountSessions] = useState<any[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [revokingSessionId, setRevokingSessionId] = useState('');
  const studioDraftReadyRef = React.useRef(false);
  const studioDraftSaveWarningRef = React.useRef(false);
  useEffect(() => {
    let cancelled = false;
    studioDraftReadyRef.current = false;
    if (!user?.id) return;
    const restoreDraft = async () => {
      let localDraft = '';
      try {
        localDraft = window.localStorage.getItem(`campuslink:studio:draft:${user.id}`) || '';
      } catch {
        showToast('Les brouillons locaux ne sont pas disponibles sur cet appareil.', 'error');
      }
      try {
        const remoteDraft = await apiFetch<any>('/social/studio/draft');
        if (cancelled) return;
        const restored = typeof remoteDraft?.content === 'string' ? remoteDraft.content : localDraft;
        setDraft(restored);
        if (restored.trim()) {
          try { window.localStorage.setItem(`campuslink:studio:draft:${user.id}`, restored); } catch { /* Server copy remains available. */ }
        }
      } catch {
        if (cancelled) return;
        setDraft(localDraft);
        showToast('Le brouillon en ligne est momentanément indisponible. La copie locale est conservée.', 'error');
      } finally {
        if (!cancelled) studioDraftReadyRef.current = true;
      }
    };
    void restoreDraft();
    return () => { cancelled = true; };
  }, [user?.id]);
  useEffect(() => {
    if (!user?.id || !studioDraftReadyRef.current) return;
    const key = `campuslink:studio:draft:${user.id}`;
    try {
      if (draft.trim()) window.localStorage.setItem(key, draft);
      else window.localStorage.removeItem(key);
    } catch {
      showToast('Impossible de sauvegarder le brouillon sur cet appareil.', 'error');
    }
    const timeout = window.setTimeout(async () => {
      try {
        await apiFetch('/social/studio/draft', {
          method: 'PUT',
          body: JSON.stringify({ content: draft }),
        });
        studioDraftSaveWarningRef.current = false;
      } catch {
        if (!studioDraftSaveWarningRef.current) {
          studioDraftSaveWarningRef.current = true;
          showToast('Synchronisation du brouillon impossible. La copie locale reste disponible.', 'error');
        }
      }
    }, 900);
    return () => window.clearTimeout(timeout);
  }, [draft, user?.id]);
  const loadAccountSessions = async () => {
    setSessionsLoading(true);
    try {
      const result = await apiFetch<any>('/auth/sessions');
      setAccountSessions(Array.isArray(result?.items) ? result.items : []);
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger les sessions.', 'error');
    } finally {
      setSessionsLoading(false);
    }
  };

  useEffect(() => {
    if (section === 'SETTINGS') void loadAccountSessions();
  }, [section, user?.id]);

  const revokeAccountSession = async (id: string) => {
    if (!id || revokingSessionId) return;
    setRevokingSessionId(id);
    try {
      await apiFetch(`/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setAccountSessions(previous => previous.filter(item => item.id !== id));
      showToast('Session révoquée.', 'success');
    } catch (error: any) {
      showToast(error?.message || 'Impossible de révoquer cette session.', 'error');
    } finally {
      setRevokingSessionId('');
    }
  };

  const changeCampusLinkPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (passwordChanging) return;
    if (newPassword.length < 8) {
      showToast('Le nouveau mot de passe doit comporter au moins 8 caractères.', 'error');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      showToast('La confirmation du nouveau mot de passe ne correspond pas.', 'error');
      return;
    }
    setPasswordChanging(true);
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      showToast('Mot de passe modifié. Les autres sessions ont été révoquées.', 'success');
    } catch (error: any) {
      showToast(error?.message || 'Impossible de modifier le mot de passe.', 'error');
    } finally {
      setPasswordChanging(false);
    }
  };

  const loadStudioSavedDrafts = async () => {
    setStudioSavedDraftsLoading(true);
    try {
      const result = await apiFetch<any>('/social/studio/drafts');
      setStudioSavedDrafts(Array.isArray(result?.items) ? result.items : []);
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger la bibliothèque Studio.', 'error');
    } finally {
      setStudioSavedDraftsLoading(false);
    }
  };

  useEffect(() => {
    if (section === 'CREATE') void loadStudioSavedDrafts();
  }, [section, user?.id]);

  const saveStudioDraftToLibrary = async () => {
    const title = studioDraftTitle.trim();
    if (!title || !draft.trim() || studioDraftSaving) return;
    setStudioDraftSaving(true);
    try {
      const saved = await apiFetch<any>('/social/studio/drafts', {
        method: 'POST',
        body: JSON.stringify({ title, content: draft, mediaKind: postKind === 'POLL' ? 'TEXT' : postKind }),
      });
      setStudioSavedDrafts(previous => [saved, ...previous]);
      setStudioDraftTitle('');
      showToast('Brouillon ajouté à votre bibliothèque Studio.', 'success');
    } catch (error: any) {
      showToast(error?.message || 'Impossible d’enregistrer ce brouillon.', 'error');
    } finally {
      setStudioDraftSaving(false);
    }
  };

  const resumeStudioSavedDraft = (saved: any) => {
    setDraft(typeof saved.content === 'string' ? saved.content : '');
    setPostKind(saved.mediaKind === 'PHOTO' || saved.mediaKind === 'VIDEO' ? saved.mediaKind : 'TEXT');
    showToast('Brouillon chargé dans le compositeur. Les fichiers sources doivent être sélectionnés à nouveau.', 'info');
  };

  const beginRenameStudioDraft = (saved: any) => {
    setRenamingStudioDraftId(saved.id);
    setRenamingStudioDraftTitle(saved.title || '');
  };

  const saveStudioDraftRename = async (id: string) => {
    const title = renamingStudioDraftTitle.trim();
    if (!title || title.length > 80) {
      showToast('Le titre doit contenir entre 1 et 80 caractères.', 'error');
      return;
    }
    try {
      const updated = await apiFetch<any>(`/social/studio/drafts/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ title }),
      });
      setStudioSavedDrafts(previous => previous.map(item => item.id === id ? { ...item, ...updated } : item));
      setRenamingStudioDraftId(null);
      setRenamingStudioDraftTitle('');
      showToast('Titre du brouillon mis à jour.', 'success');
    } catch (error: any) {
      showToast(error?.message || 'Impossible de renommer ce brouillon.', 'error');
    }
  };

  const deleteStudioSavedDraft = async (id: string) => {
    try {
      await apiFetch(`/social/studio/drafts/${encodeURIComponent(id)}`, { method: 'DELETE', body: JSON.stringify({}) });
      setStudioSavedDrafts(previous => previous.filter(item => item.id !== id));
      showToast('Brouillon supprimé.', 'success');
    } catch (error: any) {
      showToast(error?.message || 'Impossible de supprimer ce brouillon.', 'error');
    }
  };

  const [postKind, setPostKind] = useState<'TEXT' | 'PHOTO' | 'VIDEO' | 'POLL'>('TEXT');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState('');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [pollEndsAt, setPollEndsAt] = useState('');
  const [pollVotingPostId, setPollVotingPostId] = useState<string | null>(null);
  const [reactionBusyPostId, setReactionBusyPostId] = useState<string | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState('');
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [posting, setPosting] = useState(false);
  const [search, setSearch] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(null);
  const [reportingPostId, setReportingPostId] = useState<string | null>(null);
  const [postActionPostId, setPostActionPostId] = useState<string | null>(null);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editPostDraft, setEditPostDraft] = useState('');
  const [postSavingId, setPostSavingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportSending, setReportSending] = useState(false);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, any[]>>({});
  const [commentCursorsByPost, setCommentCursorsByPost] = useState<Record<string, string | null>>({});
  const [commentMoreLoadingPostId, setCommentMoreLoadingPostId] = useState<string | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentSendingPostId, setCommentSendingPostId] = useState<string | null>(null);
  const [groupsList, setGroupsList] = useState<SocialGroup[]>([]);
  const [people, setPeople] = useState<any[]>([]);
  const [profileData, setProfileData] = useState<any>(null);
  const [publicProfileId, setPublicProfileId] = useState<string | null>(null);
  const [publicProfileData, setPublicProfileData] = useState<any>(null);
  const [publicProfilePosts, setPublicProfilePosts] = useState<any[]>([]);
  const [publicProfileCollections, setPublicProfileCollections] = useState<any[]>([]);
  const [publicCollectionItems, setPublicCollectionItems] = useState<any[]>([]);
  const [selectedPublicCollectionId, setSelectedPublicCollectionId] = useState<string | null>(null);
  const [publicProfileLoading, setPublicProfileLoading] = useState(false);
  const [publicProfileCursor, setPublicProfileCursor] = useState<string | null>(null);
  const [publicProfileHasMore, setPublicProfileHasMore] = useState(false);
  const [discoverPeople, setDiscoverPeople] = useState<any[]>([]);
  const [discoverCommunities, setDiscoverCommunities] = useState<any[]>([]);
  const [discoverSchools, setDiscoverSchools] = useState<any[]>([]);
  const [discoverEvents, setDiscoverEvents] = useState<any[]>([]);
  const [discoverKind, setDiscoverKind] = useState<'ALL'|'POSTS'|'VIDEOS'|'PEOPLE'|'COMMUNITIES'|'SCHOOLS'|'EVENTS'|'HASHTAGS'>('ALL');
  const [relationCursor, setRelationCursor] = useState<string | null>(null);
  const [relationTargetId, setRelationTargetId] = useState<string | null>(null);
  const [relationHasMore, setRelationHasMore] = useState(false);
  const [collections, setCollections] = useState<any[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState('');
  const [selectedCollectionItems, setSelectedCollectionItems] = useState<any[]>([]);
  const [selectedRelation, setSelectedRelation] = useState<'followers'|'following'|''>('');
  const [relationPeople, setRelationPeople] = useState<any[]>([]);
  const [relationLoading, setRelationLoading] = useState(false);
  const [collectionName, setCollectionName] = useState('');
  const [collectionVisibility, setCollectionVisibility] = useState<'PRIVATE'|'PUBLIC'>('PRIVATE');
  const [collectionBusy, setCollectionBusy] = useState(false);
  const [discoverResults, setDiscoverResults] = useState<any[]>([]);
  const [discoverRecommended, setDiscoverRecommended] = useState<any[]>([]);
  const [discoverHashtags, setDiscoverHashtags] = useState<any[]>([]);
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverCursor, setDiscoverCursor] = useState<string | null>(null);
  const [discoverHasMore, setDiscoverHasMore] = useState(false);
  const [discoverMoreLoading, setDiscoverMoreLoading] = useState(false);
  const [profileBioDraft, setProfileBioDraft] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [socialNotifications, setSocialNotifications] = useState<any[]>([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsCursor, setNotificationsCursor] = useState<string | null>(null);
  const [notificationsHasMore, setNotificationsHasMore] = useState(false);
  const [notificationsMoreLoading, setNotificationsMoreLoading] = useState(false);
  const [mutedNotificationTypes, setMutedNotificationTypes] = useState<string[]>([]);
  const [notificationPreferencesLoading, setNotificationPreferencesLoading] = useState(false);
  const [notificationPreferenceSaving, setNotificationPreferenceSaving] = useState(false);
  const [peopleQuery, setPeopleQuery] = useState('');
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [followActionId, setFollowActionId] = useState<string | null>(null);
  const [blockedActionId, setBlockedActionId] = useState<string | null>(null);
  const [blockedMembers, setBlockedMembers] = useState<any[]>([]);
  const [blockedMembersLoading, setBlockedMembersLoading] = useState(false);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [groupsCursor, setGroupsCursor] = useState<string | null>(null);
  const [groupsHasMore, setGroupsHasMore] = useState(false);
  const [groupsMoreLoading, setGroupsMoreLoading] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [groupVisibility, setGroupVisibility] = useState<'PUBLIC'|'PRIVATE'>('PUBLIC');
  const [groupFiles, setGroupFiles] = useState<any[]>([]);
  const [groupFilesCursor, setGroupFilesCursor] = useState<string|null>(null);
  const [groupFilesHasMore, setGroupFilesHasMore] = useState(false);
  const [groupFilesMoreLoading, setGroupFilesMoreLoading] = useState(false);
  const [groupEvents, setGroupEvents] = useState<any[]>([]);
  const [groupEventsCursor, setGroupEventsCursor] = useState<string|null>(null);
  const [groupEventsHasMore, setGroupEventsHasMore] = useState(false);
  const [groupEventsMoreLoading, setGroupEventsMoreLoading] = useState(false);
  const [groupRequests, setGroupRequests] = useState<any[]>([]);
  const [groupResourcesLoading, setGroupResourcesLoading] = useState(false);
  const [groupFileUploading, setGroupFileUploading] = useState(false);
  const [eventDraft, setEventDraft] = useState({title:'',description:'',location:'',startsAt:'',endsAt:''});
  const [eventCreating, setEventCreating] = useState(false);
  const [groupCreating, setGroupCreating] = useState(false);
  const [groupActionId, setGroupActionId] = useState<string | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<any>(null);
  const [groupPosts, setGroupPosts] = useState<SocialPost[]>([]);
  const [groupPostsLoading, setGroupPostsLoading] = useState(false);
  const [groupPostsCursor, setGroupPostsCursor] = useState<string | null>(null);
  const [groupPostsHasMore, setGroupPostsHasMore] = useState(false);
  const [groupPostsMoreLoading, setGroupPostsMoreLoading] = useState(false);
  const [groupPostDraft, setGroupPostDraft] = useState('');
  const [groupPostSending, setGroupPostSending] = useState(false);
  const [groupDetailsLoading, setGroupDetailsLoading] = useState(false);
  const [groupMembersCursor, setGroupMembersCursor] = useState<string | null>(null);
  const [groupMembersHasMore, setGroupMembersHasMore] = useState(false);
  const [groupMembersLoadingMore, setGroupMembersLoadingMore] = useState(false);
  const [conversations, setConversations] = useState<any[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [memberQuery, setMemberQuery] = useState('');
  const [memberResults, setMemberResults] = useState<any[]>([]);
  const [memberSearching, setMemberSearching] = useState(false);
  const [friendRequests, setFriendRequests] = useState<any[]>([]);
  const [sentFriendRequests, setSentFriendRequests] = useState<any[]>([]);
  const [friendRequestsLoading, setFriendRequestsLoading] = useState(false);
  const [friendRequestBusyId, setFriendRequestBusyId] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messageHistory, setMessageHistory] = useState<any[]>([]);
  const [messageCursor, setMessageCursor] = useState<string|null>(null);
  const [messageHasMore, setMessageHasMore] = useState(false);
  const [messageMoreLoading, setMessageMoreLoading] = useState(false);
  const [messageDraft, setMessageDraft] = useState('');
  const [messageSending, setMessageSending] = useState(false);
  const [privateKey, setPrivateKey] = useState<CryptoKey | null>(null);
  const [ownPublicKey, setOwnPublicKey] = useState(user?.publicKeyE2ee || '');
  const [keyReady, setKeyReady] = useState(false);
  const [decryptedMessages, setDecryptedMessages] = useState<Record<string, string>>({});
  const [keyWarning, setKeyWarning] = useState('');
  const [pendingPeerFingerprint, setPendingPeerFingerprint] = useState<{ id: string; key: string; fingerprint: string } | null>(null);
  const [recoveryPassphrase, setRecoveryPassphrase] = useState('');
  const [recoveryBackup, setRecoveryBackup] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [conversationMembers, setConversationMembers] = useState<any[]>([]);
  const [groupTitle, setGroupTitle] = useState('');
  const [selectedGroupMemberIds, setSelectedGroupMemberIds] = useState<string[]>([]);
  const [attachmentFiles, setAttachmentFiles] = useState<File[]>([]);
  const [decryptedAttachments, setDecryptedAttachments] = useState<Record<string,any[]>>({});
  const [callStatus, setCallStatus] = useState<'idle'|'calling'|'incoming'|'connecting'|'connected'>('idle');
  const [incomingCall, setIncomingCall] = useState<any|null>(null);
  const [activeCall, setActiveCall] = useState<any|null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream|null>(null);
  const [localStream, setLocalStream] = useState<MediaStream|null>(null);
  const [iceServers, setIceServers] = useState<RTCIceServer[]>([{urls:'stun:stun.l.google.com:19302'}]);
  const [callHistory, setCallHistory] = useState<any[]>([]);
  const callSocketRef = React.useRef<WebSocket|null>(null);
  const callTimeoutRef = React.useRef<number|null>(null);
  const callStatusRef = React.useRef(callStatus);
  const activeCallRef = React.useRef<any|null>(null);
  callStatusRef.current=callStatus;activeCallRef.current=activeCall;
  const activeConversationIdRef = React.useRef<string|null>(null);
  const conversationLoadSequenceRef = React.useRef(0);
  activeConversationIdRef.current=activeConversationId;
  const peerConnectionRef = React.useRef<RTCPeerConnection|null>(null);
  const localStreamRef = React.useRef<MediaStream|null>(null);
  const pendingIceRef = React.useRef<RTCIceCandidateInit[]>([]);
  const localIceQueueRef = React.useRef<RTCIceCandidateInit[]>([]);
  const callSignalingReadyRef = React.useRef(false);
  const remoteVideoRef = React.useRef<HTMLVideoElement|null>(null);
  const remoteAudioRef = React.useRef<HTMLAudioElement|null>(null);
  const localVideoRef = React.useRef<HTMLVideoElement|null>(null);


  const loadPosts = async (mode: 'recent' | 'following' = feedMode, postId: string | null = sharedPostId) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ feed: postId ? 'recent' : mode });
      if (postId) params.set('postId', postId);
      const result = await apiFetch<{items:SocialPost[];nextCursor:string|null}>(`/social/posts?${params.toString()}`);
      setPosts(Array.isArray(result.items) ? result.items : []);
      setPostsCursor(result.nextCursor || null);
      setPostsHasMore(!!result.nextCursor);
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger le fil CampusLink.', 'error');
    } finally { setLoading(false); }
  };

  const loadCampusEvents = async (append=false) => {
    if(append&&(!eventsCursor||eventsMoreLoading))return;
    if(append)setEventsMoreLoading(true);else setEventsLoading(true);
    try {
      const start = new Date(eventsMonth.getFullYear(), eventsMonth.getMonth(), 1);
      const end = new Date(eventsMonth.getFullYear(), eventsMonth.getMonth()+1, 1);
      const cursorSuffix=append&&eventsCursor?`&cursor=${encodeURIComponent(eventsCursor)}`:'';
      const result = await apiFetch<{items:any[];nextCursor:string|null}>(`/social/events?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}${cursorSuffix}`);
      const items=Array.isArray(result.items)?result.items:[];
      setCampusEvents(previous=>append?[...previous,...items]:items);
      setEventsCursor(result.nextCursor||null);
      setEventsHasMore(!!result.nextCursor);
    } catch (error:any) {
      showToast(error?.message || 'Impossible de charger le calendrier CampusLink.', 'error');
      if (!append) setCampusEvents([]);
    } finally { if(append)setEventsMoreLoading(false);else setEventsLoading(false); }
  };

  const createCampusEvent = async (event: React.FormEvent) => {
    event.preventDefault();
    if (globalEventCreating || !globalEventGroupId) return;
    const title = globalEventDraft.title.trim();
    if (title.length < 3 || !globalEventDraft.startsAt || !globalEventDraft.endsAt) return;
    setGlobalEventCreating(true);
    try {
      const created = await apiFetch<any>(`/social/groups/${encodeURIComponent(globalEventGroupId)}/events`, {
        method:'POST',
        body:JSON.stringify({...globalEventDraft,title,startsAt:new Date(globalEventDraft.startsAt).toISOString(),endsAt:new Date(globalEventDraft.endsAt).toISOString(),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'America/Port-au-Prince'}),
      });
      setGlobalEventDraft({title:'',description:'',location:'',startsAt:'',endsAt:''});
      setSelectedEventDate(campusDateKey(new Date(created.startsAt)));
      const createdDate = new Date(created.startsAt);
      setEventsMonth(new Date(createdDate.getFullYear(),createdDate.getMonth(),1));
      showToast('Événement ajouté au calendrier.', 'success');
    } catch (error:any) { showToast(error?.message || 'Impossible de créer cet événement.', 'error'); }
    finally { setGlobalEventCreating(false); }
  };

  const changeEventsMonth = (offset:number) => {
    const next = new Date(eventsMonth.getFullYear(),eventsMonth.getMonth()+offset,1);
    setEventsMonth(next);
    setSelectedEventDate(campusDateKey(next));
  };

  const respondToCampusEvent = async (item:any,status:'GOING'|'INTERESTED'|'NOT_GOING') => {
    try {
      await apiFetch(`/social/groups/${encodeURIComponent(item.groupId)}/events/${encodeURIComponent(item.id)}/rsvp`,{method:'PUT',body:JSON.stringify({status})});
      await loadCampusEvents();
    } catch(error:any) { showToast(error?.message || 'Impossible d’enregistrer votre réponse.', 'error'); }
  };

  const loadMorePosts = async () => {
    if (!postsCursor || postsMoreLoading) return;
    setPostsMoreLoading(true);
    try {
      const profileSuffix = section === 'PROFILE' && user?.id ? `&authorId=${encodeURIComponent(user.id)}` : '';
      const activeFeed = section === 'PROFILE' ? 'recent' : feedMode;
      const result = await apiFetch<{items:SocialPost[];nextCursor:string|null}>(`/social/posts?feed=${activeFeed}${profileSuffix}&cursor=${encodeURIComponent(postsCursor)}`);
      setPosts(previous => [...previous, ...(Array.isArray(result.items) ? result.items : [])]);
      setPostsCursor(result.nextCursor || null);
      setPostsHasMore(!!result.nextCursor);
    } catch (error: any) { showToast(error?.message || 'Impossible de charger les publications suivantes.', 'error'); }
    finally { setPostsMoreLoading(false); }
  };

  useEffect(() => { if (section === 'FOR_YOU') loadPosts(sharedPostId ? 'recent' : feedMode, sharedPostId); }, [section, feedMode, sharedPostId]);

  useEffect(() => {
    if (!photoFile) { setPhotoPreviewUrl(''); return; }
    const previewUrl = URL.createObjectURL(photoFile);
    setPhotoPreviewUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [photoFile]);

  const selectPhotoFile = (file: File | null) => {
    if (!file) { setPhotoFile(null); return; }
    const extension = file.name.toLowerCase().split('.').pop();
    const valid = (extension === 'jpg' || extension === 'jpeg') && file.type === 'image/jpeg'
      || extension === 'png' && file.type === 'image/png'
      || extension === 'webp' && file.type === 'image/webp';
    if (!valid) { showToast('Formats acceptés : JPG, PNG ou WebP.', 'error'); return; }
    if (file.size > 10 * 1024 * 1024) { showToast('La photo ne peut pas dépasser 10 Mo.', 'error'); return; }
    setPhotoFile(file);
    setVideoFile(null);
  };

  useEffect(() => {
    if (!videoFile) {
      setVideoPreviewUrl('');
      setVideoDuration(null);
      return;
    }
    const previewUrl = URL.createObjectURL(videoFile);
    setVideoPreviewUrl(previewUrl);
    const probe=document.createElement('video');
    probe.preload='metadata';
    probe.onloadedmetadata=()=>{
      const duration=Number.isFinite(probe.duration)?probe.duration:null;
      setVideoDuration(duration);
      if(duration!==null&&duration>90){setVideoFile(null);setVideoDuration(null);showToast('Campus Clips accepte des vidéos de 90 secondes maximum.','error');}
    };
    probe.onerror=()=>{};
    probe.src=previewUrl;
    return () => {probe.onloadedmetadata=null;probe.onerror=null;probe.src='';URL.revokeObjectURL(previewUrl);};
  }, [videoFile]);

  const selectVideoFile = (file: File | null) => {
    if (!file) { setVideoFile(null); setVideoDuration(null); return; }
    const extension = file.name.toLowerCase().split('.').pop();
    const validType = (extension === 'mp4' && file.type === 'video/mp4') || (extension === 'webm' && file.type === 'video/webm');
    if (!validType) {
      showToast('Format non pris en charge. Choisissez une vidéo MP4 ou WebM.', 'error');
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      showToast('La vidéo ne peut pas dépasser 100 Mo.', 'error');
      return;
    }
    setVideoDuration(null);
    setVideoFile(file);
  };

  const loadGroups = async () => {
    setGroupsLoading(true);
    try {
      const result = await apiFetch<{items:SocialGroup[];nextCursor:string|null}>('/social/groups');
      setGroupsList(Array.isArray(result.items) ? result.items : []);
      setGroupsCursor(result.nextCursor||null);
      setGroupsHasMore(!!result.nextCursor);
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger les groupes.', 'error');
    } finally {
      setGroupsLoading(false);
    }
  };

  const loadGroupResources = async (groupId: string) => {
    setGroupResourcesLoading(true);
    try {
      const [files, events] = await Promise.all([
        apiFetch<{items:any[];nextCursor:string|null}>(`/social/groups/${encodeURIComponent(groupId)}/files`),
        apiFetch<{items:any[];nextCursor:string|null}>(`/social/groups/${encodeURIComponent(groupId)}/events`),
      ]);
      setGroupFiles(Array.isArray(files.items) ? files.items : []);
      setGroupFilesCursor(files.nextCursor||null);setGroupFilesHasMore(!!files.nextCursor);
      setGroupEvents(Array.isArray(events.items) ? events.items : []);
      setGroupEventsCursor(events.nextCursor||null);setGroupEventsHasMore(!!events.nextCursor);
      if (selectedGroup?.myRole === 'ADMIN' || selectedGroup?.creatorId === user?.id) {
        const requests = await apiFetch<any[]>(`/social/groups/${encodeURIComponent(groupId)}/requests`);
        setGroupRequests(Array.isArray(requests) ? requests : []);
      } else setGroupRequests([]);
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger les ressources de la communauté.', 'error');
    } finally { setGroupResourcesLoading(false); }
  };

  const uploadGroupFile = async (file?: File) => {
    if (!file || !selectedGroup?.id || groupFileUploading) return;
    if (file.size > 15 * 1024 * 1024) { showToast('Le fichier ne peut pas dépasser 15 Mo.', 'error'); return; }
    setGroupFileUploading(true);
    try {
      const uploaded = await apiFetch<any>(`/social/groups/${encodeURIComponent(selectedGroup.id)}/files`, {
        method: 'POST',
        headers: { 'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name) },
        body: file,
      });
      setGroupFiles(previous => [uploaded, ...previous]);
      showToast('Fichier partagé.', 'success');
    } catch (error: any) { showToast(error?.message || 'Impossible de partager ce fichier.', 'error'); }
    finally { setGroupFileUploading(false); }
  };

  const loadMoreGroupFiles = async () => {
    if(!selectedGroup?.id||!groupFilesCursor||groupFilesMoreLoading)return;setGroupFilesMoreLoading(true);
    try{const page=await apiFetch<{items:any[];nextCursor:string|null}>(`/social/groups/${encodeURIComponent(selectedGroup.id)}/files?cursor=${encodeURIComponent(groupFilesCursor)}`);setGroupFiles(p=>[...p,...(page.items||[])]);setGroupFilesCursor(page.nextCursor||null);setGroupFilesHasMore(!!page.nextCursor);}
    catch(e:any){showToast(e?.message||'Impossible de charger les fichiers suivants.','error');}finally{setGroupFilesMoreLoading(false);}
  };
  const loadMoreGroupEvents = async () => {
    if(!selectedGroup?.id||!groupEventsCursor||groupEventsMoreLoading)return;setGroupEventsMoreLoading(true);
    try{const page=await apiFetch<{items:any[];nextCursor:string|null}>(`/social/groups/${encodeURIComponent(selectedGroup.id)}/events?cursor=${encodeURIComponent(groupEventsCursor)}`);setGroupEvents(p=>[...p,...(page.items||[])]);setGroupEventsCursor(page.nextCursor||null);setGroupEventsHasMore(!!page.nextCursor);}
    catch(e:any){showToast(e?.message||'Impossible de charger les événements suivants.','error');}finally{setGroupEventsMoreLoading(false);}
  };

  const createGroupEvent = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedGroup?.id || eventCreating) return;
    setEventCreating(true);
    try {
      const created = await apiFetch<any>(`/social/groups/${encodeURIComponent(selectedGroup.id)}/events`, {
        method: 'POST',
        body: JSON.stringify({ ...eventDraft, startsAt: new Date(eventDraft.startsAt).toISOString(), endsAt: new Date(eventDraft.endsAt).toISOString(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Port-au-Prince' }),
      });
      setGroupEvents(previous => [...previous, created].sort((a,b) => new Date(a.startsAt).getTime()-new Date(b.startsAt).getTime()));
      setEventDraft({title:'',description:'',location:'',startsAt:'',endsAt:''});
      showToast('Événement créé.', 'success');
    } catch (error: any) { showToast(error?.message || 'Impossible de créer cet événement.', 'error'); }
    finally { setEventCreating(false); }
  };

  const respondToGroupEvent = async (eventId: string, status: 'GOING'|'INTERESTED'|'NOT_GOING') => {
    try {
      await apiFetch(`/social/groups/${encodeURIComponent(selectedGroup.id)}/events/${encodeURIComponent(eventId)}/rsvp`, { method:'PUT', body:JSON.stringify({status}) });
      setGroupEvents(previous => previous.map(item => {
        if (item.id !== eventId) return item;
        const counts = { ...(item.rsvpCounts || {}) };
        if (item.myRsvp) counts[item.myRsvp] = Math.max(0, (counts[item.myRsvp] || 0) - 1);
        counts[status] = (counts[status] || 0) + 1;
        return { ...item, myRsvp:status, rsvpCounts:counts };
      }));
    } catch (error: any) { showToast(error?.message || 'Impossible d’enregistrer votre réponse.', 'error'); }
  };

  const reviewGroupRequest = async (requestId: string, decision: 'APPROVED'|'REJECTED') => {
    try {
      await apiFetch(`/social/groups/${encodeURIComponent(selectedGroup.id)}/requests/${encodeURIComponent(requestId)}`, { method:'PATCH', body:JSON.stringify({decision}) });
      setGroupRequests(previous => previous.filter(item => item.id !== requestId));
      if (decision === 'APPROVED') {
        const details = await apiFetch<any>(`/social/groups/${encodeURIComponent(selectedGroup.id)}/details`);
        setSelectedGroup(details);
        setGroupMembersCursor(details.membersNextCursor||null);
        setGroupMembersHasMore(!!details.membersNextCursor);
        setGroupsList(previous => previous.map(item => item.id === selectedGroup.id ? {...item, memberCount:details.memberCount} : item));
      }
      showToast(decision === 'APPROVED' ? 'Demande acceptée.' : 'Demande refusée.', 'success');
    } catch (error: any) { showToast(error?.message || 'Impossible de traiter cette demande.', 'error'); }
  };

  const loadMoreGroupMembers = async () => {
    if (!selectedGroup?.id || !groupMembersCursor || groupMembersLoadingMore) return;
    setGroupMembersLoadingMore(true);
    try {
      const page = await apiFetch<{items:any[];nextCursor:string|null}>('/social/groups/'+encodeURIComponent(selectedGroup.id)+'/members?cursor='+encodeURIComponent(groupMembersCursor));
      setSelectedGroup((current:any)=>current?.id!==selectedGroup.id?current:{...current,members:[...(current.members||[]),...(page.items||[])]});
      setGroupMembersCursor(page.nextCursor||null);
      setGroupMembersHasMore(!!page.nextCursor);
    } catch(error:any){showToast(error?.message||'Impossible de charger les membres suivants.','error');}
    finally{setGroupMembersLoadingMore(false);}
  };

  const loadMoreGroups = async () => {
    if (!groupsCursor || groupsMoreLoading) return;
    setGroupsMoreLoading(true);
    try {
      const result = await apiFetch<{items:SocialGroup[];nextCursor:string|null}>('/social/groups?cursor='+encodeURIComponent(groupsCursor));
      setGroupsList(previous=>[...previous,...(result.items||[])]);
      setGroupsCursor(result.nextCursor||null);
      setGroupsHasMore(!!result.nextCursor);
    } catch(error:any){showToast(error?.message||'Impossible de charger les communautés suivantes.','error');}
    finally{setGroupsMoreLoading(false);}
  };

  const loadGroupPosts = async (groupId: string) => {
    setGroupPostsLoading(true);
    setGroupPostsCursor(null);
    setGroupPostsHasMore(false);
    try {
      const result = await apiFetch<{ items: SocialPost[]; nextCursor: string | null }>(`/social/groups/${encodeURIComponent(groupId)}/posts`);
      setGroupPosts(Array.isArray(result.items) ? result.items : []);
      setGroupPostsCursor(result.nextCursor || null);
      setGroupPostsHasMore(Boolean(result.nextCursor));
    } catch (error: any) {
      setGroupPosts([]);
      showToast(error?.message || 'Impossible de charger les publications de cette communauté.', 'error');
    } finally {
      setGroupPostsLoading(false);
    }
  };

  const loadMoreGroupPosts = async () => {
    if (!selectedGroup?.id || !groupPostsCursor || groupPostsMoreLoading) return;
    setGroupPostsMoreLoading(true);
    try {
      const result = await apiFetch<{ items: SocialPost[]; nextCursor: string | null }>(`/social/groups/${encodeURIComponent(selectedGroup.id)}/posts?cursor=${encodeURIComponent(groupPostsCursor)}`);
      setGroupPosts(previous => [...previous, ...(Array.isArray(result.items) ? result.items : [])]);
      setGroupPostsCursor(result.nextCursor || null);
      setGroupPostsHasMore(Boolean(result.nextCursor));
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger la suite des publications.', 'error');
    } finally {
      setGroupPostsMoreLoading(false);
    }
  };

  const publishGroupPost = async (event: React.FormEvent) => {
    event.preventDefault();
    const content = groupPostDraft.trim();
    if (!selectedGroup?.id || !selectedGroup?.isMember || !content || groupPostSending) return;
    setGroupPostSending(true);
    try {
      const created = await apiFetch<SocialPost>(`/social/groups/${encodeURIComponent(selectedGroup.id)}/posts`, {
        method: 'POST',
        body: JSON.stringify({ content }),
      });
      setGroupPosts(previous => [created, ...previous]);
      setGroupPostDraft('');
      showToast('Publication ajoutée à la communauté.', 'success');
    } catch (error: any) {
      showToast(error?.message || 'Impossible de publier dans cette communauté.', 'error');
    } finally {
      setGroupPostSending(false);
    }
  };

  useEffect(() => {
    if (selectedGroup?.id && selectedGroup?.isMember) {
      loadGroupPosts(selectedGroup.id);
      loadGroupResources(selectedGroup.id);
    } else {
      setGroupPosts([]);
      setGroupFiles([]);
      setGroupEvents([]);
      setGroupRequests([]);
    }
  }, [selectedGroup?.id, selectedGroup?.isMember, selectedGroup?.myRole]);

  const openGroupDetails = async (group: SocialGroup) => {
    setGroupDetailsLoading(true);
    setSelectedGroup(null);
    try {
      const result = await apiFetch<any>(`/social/groups/${encodeURIComponent(group.id)}/details`);
      setSelectedGroup(result);
      setGroupMembersCursor(result.membersNextCursor || null);
      setGroupMembersHasMore(!!result.membersNextCursor);
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger cette communauté.', 'error');
    } finally {
      setGroupDetailsLoading(false);
    }
  };

  useEffect(() => { if (section === 'GROUPS') loadGroups(); }, [section]);
 
  const loadPeople = async (query = '') => {
    setPeopleLoading(true);
    try {
      const suffix = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
      const result = await apiFetch<any[]>(`/social/people${suffix}`);
      setPeople(Array.isArray(result) ? result : []);
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger les membres.', 'error');
    } finally { setPeopleLoading(false); }
  };

  useEffect(() => { if (section === 'EXPLORE') { loadPeople(); loadDiscover(''); } }, [section]);

  const loadProfile = async () => {
    if (!user?.id) return;
    setProfileLoading(true);setLoading(true);
    try {
      const [result, feed] = await Promise.all([
        apiFetch<any>(`/social/users/${encodeURIComponent(user.id)}/profile`),
        apiFetch<{items:SocialPost[];nextCursor:string|null}>(`/social/posts?feed=recent&authorId=${encodeURIComponent(user.id)}`),
      ]);
      setProfileData(result);
      setProfileBioDraft(result.bio || '');
      setPosts(Array.isArray(feed.items)?feed.items:[]);
      setPostsCursor(feed.nextCursor||null);setPostsHasMore(!!feed.nextCursor);
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger votre profil.', 'error');
    } finally { setProfileLoading(false);setLoading(false); }
  };

  const loadCollections = async () => {
    try { const result=await apiFetch<any[]>('/social/collections'); setCollections(Array.isArray(result)?result:[]); }
    catch(error:any){showToast(error?.message||'Impossible de charger les collections.','error');}
  };
  const createCollection = async () => {
    const name=collectionName.trim(); if(!name||collectionBusy)return; setCollectionBusy(true);
    try { const created=await apiFetch<any>('/social/collections',{method:'POST',body:JSON.stringify({name,visibility:collectionVisibility})}); setCollections(previous=>[created,...previous]); setCollectionName(''); showToast('Collection créée.','success'); }
    catch(error:any){showToast(error?.message||'Impossible de créer la collection.','error');}
    finally{setCollectionBusy(false);}
  };
  const saveProfileBio = async () => {
    if(profileSaving)return;setProfileSaving(true);
    try{const result=await apiFetch<any>('/social/users/me/profile',{method:'PATCH',body:JSON.stringify({bio:profileBioDraft})});setProfileData((p:any)=>p?{...p,bio:result.bio}:p);showToast('Biographie mise à jour.','success');}
    catch(error:any){showToast(error?.message||'Impossible de modifier la biographie.','error');}
    finally{setProfileSaving(false);}
  };
  const updateProfileAvatar = async (file:File|null) => {
    if(!file||avatarSaving)return;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)){showToast('Formats acceptés : JPG, PNG ou WebP.','error');return;}
    if(file.size>1_500_000){showToast('La photo doit faire 1,5 Mo maximum.','error');return;}
    const reader=new FileReader();
    reader.onerror=()=>showToast('Impossible de lire cette image.','error');
    reader.onload=async()=>{
      const avatarData=typeof reader.result==='string'?reader.result:'';
      if(!avatarData.startsWith('data:image/')){showToast('Image invalide.','error');return;}
      setAvatarSaving(true);
      try{
        const result=await apiFetch<any>('/social/users/me/avatar',{method:'POST',body:JSON.stringify({avatarData})});
        setProfileData((previous:any)=>previous?{...previous,avatarUrl:result.avatarUrl}:previous);
        setPosts(previous=>previous.map(post=>post.authorId===user?.id?{...post,authorAvatar:result.avatarUrl}:post));
        showToast('Photo de profil mise à jour.','success');
      }catch(error:any){showToast(error?.message||'Impossible de mettre à jour la photo.','error');}
      finally{setAvatarSaving(false);}
    };
    reader.readAsDataURL(file);
  };

  const loadDiscover = async (query='', append=false, kindOverride?: 'ALL'|'POSTS'|'VIDEOS'|'PEOPLE'|'COMMUNITIES'|'SCHOOLS'|'EVENTS'|'HASHTAGS') => {
    if (append && (!discoverCursor || discoverMoreLoading)) return;
    if (append) setDiscoverMoreLoading(true); else setDiscoverLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (append && discoverCursor) params.set('cursor', discoverCursor);
      params.set('limit', '20');
      params.set('kind', kindOverride || discoverKind);
      const result = await apiFetch<any>('/social/discover?' + params.toString());
      const nextItems = Array.isArray(result.items) ? result.items : [];
      setDiscoverResults(previous => append ? [...previous, ...nextItems] : nextItems);
      if (!append) setDiscoverPeople(Array.isArray(result.people) ? result.people : []);
      if (!append) setDiscoverCommunities(Array.isArray(result.communities) ? result.communities : []);
      if (!append) setDiscoverSchools(Array.isArray(result.schools) ? result.schools : []);
      if (!append) setDiscoverEvents(Array.isArray(result.events) ? result.events : []);
      if (!append) {
        setDiscoverHashtags(Array.isArray(result.hashtags) ? result.hashtags : []);
        setDiscoverRecommended(Array.isArray(result.recommended) ? result.recommended : []);
      }
      setDiscoverCursor(result.nextCursor || null);
      setDiscoverHasMore(Boolean(result.hasMore && result.nextCursor));
    } catch(error:any) {
      if (!append) {
        setDiscoverResults([]);
        setDiscoverPeople([]);
        setDiscoverCommunities([]);
        setDiscoverSchools([]);
        setDiscoverEvents([]);
        setDiscoverHashtags([]);
        setDiscoverRecommended([]);
        setDiscoverCursor(null);
        setDiscoverHasMore(false);
      }
      showToast(error?.message || 'Recherche CampusLink indisponible.','error');
    } finally {
      setDiscoverLoading(false);
      setDiscoverMoreLoading(false);
    }
  };

  const loadCollectionPosts = async (id:string) => {
    try{const result=await apiFetch<any>('/social/collections/'+encodeURIComponent(id)+'/posts');setSelectedCollectionId(id);setSelectedCollectionItems(Array.isArray(result.items)?result.items:[]);}
    catch(error:any){showToast(error?.message||'Impossible de charger cette collection.','error');}
  };
  const savePostToCollection = async (postId:string) => {
    try {
      let targetId = selectedCollectionId;
      if (!targetId) {
        const currentCollections = await apiFetch<any[]>('/social/collections');
        const safeCollections = Array.isArray(currentCollections) ? currentCollections : [];
        setCollections(safeCollections);
        let defaultCollection = safeCollections.find((item:any) => item.name === 'Enregistrements' && item.visibility === 'PRIVATE');
        if (!defaultCollection) {
          defaultCollection = await apiFetch<any>('/social/collections', { method:'POST', body:JSON.stringify({ name:'Enregistrements', visibility:'PRIVATE' }) });
        }
        targetId = defaultCollection.id;
        setSelectedCollectionId(targetId);
        setCollections(previous => previous.some((item:any)=>item.id===targetId) ? previous : [defaultCollection, ...previous]);
      }
      await apiFetch('/social/collections/'+encodeURIComponent(targetId)+'/posts',{method:'POST',body:JSON.stringify({postId})});
      showToast('Publication enregistrée dans vos collections.','success');
      await loadCollections();
    } catch(error:any) { showToast(error?.message||'Impossible d’enregistrer cette publication.','error'); }
  };
  const loadRelationPeople = async (relation:'followers'|'following', append=false, targetIdOverride?:string) => {
    const targetId = append ? relationTargetId : (targetIdOverride || publicProfileId || user?.id);
    if(!targetId || (append && !relationCursor))return;
    setSelectedRelation(relation);setRelationTargetId(targetId);setRelationLoading(true);
    try{
      const params=new URLSearchParams({limit:'25'});
      if(append&&relationCursor)params.set('cursor',relationCursor);
      const result=await apiFetch<any>('/social/users/'+encodeURIComponent(targetId)+'/'+relation+'?'+params.toString());
      setRelationPeople(previous=>append?[...previous,...(Array.isArray(result.items)?result.items:[])]:Array.isArray(result.items)?result.items:[]);
      setRelationCursor(result.nextCursor||null);setRelationHasMore(Boolean(result.nextCursor));
    }catch(error:any){showToast(error?.message||'Impossible de charger cette liste.','error');if(!append)setRelationPeople([]);}
    finally{setRelationLoading(false);}
  };
  const openPublicProfile = async (person:any) => {
    if(!person?.id)return;
    setPublicProfileId(person.id);setPublicProfileData(null);setPublicProfilePosts([]);setPublicProfileCollections([]);setSelectedPublicCollectionId(null);setPublicCollectionItems([]);
    setPublicProfileCursor(null);setPublicProfileHasMore(false);setSelectedRelation('');setRelationPeople([]);
    setPublicProfileLoading(true);
    try{
      const [profile,postsResult,collectionsResult]=await Promise.all([
        apiFetch<any>('/social/users/'+encodeURIComponent(person.id)+'/profile'),
        apiFetch<any>('/social/users/'+encodeURIComponent(person.id)+'/posts?limit=15'),
        apiFetch<any[]>('/social/users/'+encodeURIComponent(person.id)+'/collections'),
      ]);
      setPublicProfileData(profile);
      setPublicProfilePosts(Array.isArray(postsResult.items)?postsResult.items:[]);
      setPublicProfileCursor(postsResult.nextCursor||null);setPublicProfileHasMore(Boolean(postsResult.nextCursor));
      setPublicProfileCollections(Array.isArray(collectionsResult)?collectionsResult:[]);
    }catch(error:any){showToast(error?.message||'Impossible de charger ce profil.','error');setPublicProfileId(null);}
    finally{setPublicProfileLoading(false);}
  };
  const openPublicCollection = async (collection:any) => {
    if(!collection?.id)return;
    setSelectedPublicCollectionId(collection.id);setPublicCollectionItems([]);
    try{
      const result=await apiFetch<any>('/social/collections/'+encodeURIComponent(collection.id)+'/posts');
      setPublicCollectionItems(Array.isArray(result.items)?result.items:[]);
    }catch(error:any){showToast(error?.message||'Impossible de charger cette collection.','error');setSelectedPublicCollectionId(null);}
  };
  const loadMorePublicProfilePosts = async () => {
    if(!publicProfileId||!publicProfileCursor||publicProfileLoading)return;
    setPublicProfileLoading(true);
    try{
      const params=new URLSearchParams({limit:'15',cursor:publicProfileCursor});
      const result=await apiFetch<any>('/social/users/'+encodeURIComponent(publicProfileId)+'/posts?'+params.toString());
      setPublicProfilePosts(previous=>[...previous,...(Array.isArray(result.items)?result.items:[])]);
      setPublicProfileCursor(result.nextCursor||null);setPublicProfileHasMore(Boolean(result.nextCursor));
    }catch(error:any){showToast(error?.message||'Impossible de charger les publications suivantes.','error');}
    finally{setPublicProfileLoading(false);}
  };

  const loadBlockedMembers = async () => {
    setBlockedMembersLoading(true);
    try {
      const result = await apiFetch<any[]>('/social/blocks');
      setBlockedMembers(Array.isArray(result) ? result : []);
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger les membres bloqués.', 'error');
    } finally { setBlockedMembersLoading(false); }
  };

  const unblockMember = async (member: any) => {
    if (blockedActionId) return;
    setBlockedActionId(member.id);
    try {
      await apiFetch(`/social/users/${encodeURIComponent(member.id)}/block`, { method: 'DELETE' });
      setBlockedMembers(previous => previous.filter(item => item.id !== member.id));
      showToast('Membre débloqué.', 'success');
    } catch (error: any) {
      showToast(error?.message || 'Impossible de débloquer ce membre.', 'error');
    } finally { setBlockedActionId(null); }
  };

  useEffect(() => { if (section === 'PROFILE') { loadProfile(); loadBlockedMembers(); loadCollections(); } }, [section, user?.id]);
  useEffect(() => { if (section === 'SAVED') loadCollections(); }, [section, user?.id]);


  const loadUnreadNotificationCount = async () => {
    try {
      const result = await apiFetch<any>('/social/notifications/unread-count');
      setUnreadNotificationCount(Math.max(0, Number(result?.unreadCount) || 0));
    } catch {
      // Keep the last confirmed count when a refresh is temporarily unavailable.
    }
  };

  const loadNotificationPreferences = async () => {
    setNotificationPreferencesLoading(true);
    try {
      const result = await apiFetch<any>('/social/notifications/preferences');
      setMutedNotificationTypes(Array.isArray(result?.mutedTypes) ? result.mutedTypes : []);
      await loadNotifications();
      await loadUnreadNotificationCount();
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger les préférences de notification.', 'error');
    } finally {
      setNotificationPreferencesLoading(false);
    }
  };

  const toggleNotificationPreference = async (type: string) => {
    if (notificationPreferenceSaving) return;
    const previous = mutedNotificationTypes;
    const next = previous.includes(type) ? previous.filter(item => item !== type) : [...previous, type];
    setMutedNotificationTypes(next);
    setNotificationPreferenceSaving(true);
    try {
      await apiFetch('/social/notifications/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ mutedTypes: next }),
      });
      await loadNotifications();
      await loadUnreadNotificationCount();
    } catch (error: any) {
      setMutedNotificationTypes(previous);
      showToast(error?.message || 'Impossible d’enregistrer cette préférence.', 'error');
    } finally {
      setNotificationPreferenceSaving(false);
    }
  };

  const loadNotifications = async () => {
    setNotificationsLoading(true);
    try {
      const result = await apiFetch<any>('/social/notifications?limit=20');
      const items = Array.isArray(result) ? result : (Array.isArray(result?.items) ? result.items : []);
      setSocialNotifications(items);
      setNotificationsCursor(result?.nextCursor || null);
      setNotificationsHasMore(Boolean(result?.nextCursor));
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger les notifications.', 'error');
    } finally { setNotificationsLoading(false); }
  };

  const loadMoreNotifications = async () => {
    if (!notificationsCursor || notificationsMoreLoading) return;
    setNotificationsMoreLoading(true);
    try {
      const params = new URLSearchParams({ limit: '20', cursor: notificationsCursor });
      const result = await apiFetch<any>(`/social/notifications?${params.toString()}`);
      const items = Array.isArray(result?.items) ? result.items : [];
      setSocialNotifications(previous => {
        const existing = new Set(previous.map(item => item.id));
        return [...previous, ...items.filter((item: any) => !existing.has(item.id))];
      });
      setNotificationsCursor(result?.nextCursor || null);
      setNotificationsHasMore(Boolean(result?.nextCursor));
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger les notifications suivantes.', 'error');
    } finally { setNotificationsMoreLoading(false); }
  };

  useEffect(() => { void loadNotificationPreferences(); }, [user?.id]);
  useEffect(() => { if (section === 'NOTIFICATIONS') loadNotifications(); }, [section]);
  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') { void loadNotifications(); void loadUnreadNotificationCount(); }
    };
    const interval = window.setInterval(refreshWhenVisible, 60000);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [user?.id]);

  const markNotificationRead = async (notification: any) => {
    if (notification.isRead) return;
    try {
      await apiFetch(`/social/notifications/${encodeURIComponent(notification.id)}/read`, { method: 'PATCH', body: JSON.stringify({}) });
      setSocialNotifications(previous => previous.map(item => item.id === notification.id ? { ...item, isRead: true } : item));
      setUnreadNotificationCount(previous => Math.max(0, previous - 1));
    } catch (error: any) {
      showToast(error?.message || 'Impossible de mettre la notification à jour.', 'error');
    }
  };

  const openNotification = async (notification: any) => {
    await markNotificationRead(notification);
    const target = typeof notification.link === 'string' ? notification.link.trim() : '';
    if (target.startsWith('/') && !target.startsWith('//')) navigate(target);
  };

  const markAllNotificationsRead = async () => {
    const unread = socialNotifications.filter(item => !item.isRead).length;
    if (!unread) return;
    try {
      await apiFetch('/social/notifications/read-all', { method: 'PATCH', body: JSON.stringify({}) });
      setSocialNotifications(previous => previous.map(item => ({ ...item, isRead: true })));
      setUnreadNotificationCount(0);
      showToast(`${unread} notification(s) marquée(s) comme lue(s).`, 'success');
    } catch (error: any) {
      showToast(error?.message || 'Impossible de marquer toutes les notifications comme lues.', 'error');
    }
  };


  const toggleFollow = async (person: any) => {
    if (followActionId) return;
    setFollowActionId(person.id);
    try {
      if (person.isFollowing) {
        await apiFetch(`/social/users/${encodeURIComponent(person.id)}/follow`, { method: 'DELETE' });
      } else {
        await apiFetch(`/social/users/${encodeURIComponent(person.id)}/follow`, { method: 'POST', body: JSON.stringify({}) });
      }
      setPeople(previous => previous.map(item => item.id === person.id ? {
        ...item, isFollowing: !person.isFollowing,
        followerCount: Math.max(0, item.followerCount + (person.isFollowing ? -1 : 1)),
      } : item));
      setDiscoverPeople(previous => previous.map(item => item.id === person.id ? {...item,isFollowing:!person.isFollowing,followerCount:Math.max(0,(item.followerCount||0)+(person.isFollowing?-1:1))}:item));
      setPublicProfileData(previous => previous?.id===person.id?{...previous,isFollowing:!person.isFollowing,followerCount:Math.max(0,(previous.followerCount||0)+(person.isFollowing?-1:1))}:previous);
      setProfileData(previous => previous?.id===person.id?{...previous,isFollowing:!person.isFollowing,followerCount:Math.max(0,(previous.followerCount||0)+(person.isFollowing?-1:1))}:previous);
      setProfileData(previous => previous?.id===user?.id?{...previous,followingCount:Math.max(0,(previous.followingCount||0)+(person.isFollowing?-1:1))}:previous);
    } catch (error: any) {
      showToast(error?.message || 'Impossible de modifier cet abonnement.', 'error');
    } finally { setFollowActionId(null); }
  };


  const blockMember = async (person: any) => {
    if (blockedActionId) return;
    setBlockedActionId(person.id);
    try {
      await apiFetch(`/social/users/${encodeURIComponent(person.id)}/block`, { method: 'POST', body: JSON.stringify({}) });
      setPeople(previous => previous.filter(item => item.id !== person.id));
      setPosts(previous => previous.filter(item => item.authorId !== person.id));
      setMemberResults(previous => previous.filter(item => item.id !== person.id));
      showToast('Membre bloqué. Ses contenus et ses interactions ne seront plus visibles.', 'success');
    } catch (error: any) {
      showToast(error?.message || 'Impossible de bloquer ce membre.', 'error');
    } finally { setBlockedActionId(null); }
  };

  const createGroup = async (event: React.FormEvent) => {
    event.preventDefault();
    if (groupCreating || groupName.trim().length < 3) return;
    setGroupCreating(true);
    try {
      const group = await apiFetch<SocialGroup>('/social/groups', {
        method: 'POST',
        body: JSON.stringify({ name: groupName.trim(), description: groupDescription.trim(), visibility: groupVisibility }),
      });
      setGroupsList(previous => [group, ...previous]);
      setGroupName('');
      setGroupDescription('');
      setGroupVisibility('PUBLIC');
      showToast('Communauté créée.', 'success');
    } catch (error: any) {
      showToast(error?.message || 'Impossible de créer le groupe.', 'error');
    } finally {
      setGroupCreating(false);
    }
  };

  const changeMembership = async (group: SocialGroup) => {
    if (groupActionId) return;
    setGroupActionId(group.id);
    try {
      let requested = false;
      if (group.isMember) {
        await apiFetch(`/social/groups/${encodeURIComponent(group.id)}/membership`, { method: 'DELETE' });
      } else if (group.visibility === 'PRIVATE') {
        await apiFetch(`/social/groups/${encodeURIComponent(group.id)}/requests`, { method:'POST', body:JSON.stringify({}) });
        requested = true;
      } else {
        await apiFetch(`/social/groups/${encodeURIComponent(group.id)}/join`, { method: 'POST', body: JSON.stringify({}) });
      }
      setGroupsList(previous => previous.map(item => item.id !== group.id ? item : {
        ...item,
        isMember: group.isMember ? false : group.visibility === 'PRIVATE' ? false : true,
        requestStatus: requested ? 'PENDING' : group.isMember ? null : item.requestStatus,
        memberCount: Math.max(0, (item.memberCount || 0) + (group.isMember ? -1 : group.visibility === 'PRIVATE' ? 0 : 1)),
      }));
      setSelectedGroup((current: any) => current?.id !== group.id ? current : {
        ...current,
        isMember: group.isMember ? false : group.visibility === 'PRIVATE' ? false : true,
        requestStatus: requested ? 'PENDING' : group.isMember ? null : current.requestStatus,
        myRole: group.isMember ? null : group.visibility === 'PRIVATE' ? null : 'MEMBER',
        memberCount: Math.max(0, (current.memberCount || 0) + (group.isMember ? -1 : group.visibility === 'PRIVATE' ? 0 : 1)),
        members: group.isMember
          ? (current.members || []).filter((member: any) => member.id !== user?.id)
          : group.visibility === 'PRIVATE' ? (current.members || [])
          : [...(current.members || []), { id: user?.id, name: user?.name, role: user?.role, memberRole: 'MEMBER', avatarUrl: user?.avatarUrl }],
      });
      showToast(group.isMember ? 'Vous avez quitté la communauté.' : requested ? 'Demande d’adhésion envoyée.' : 'Vous avez rejoint la communauté.', 'success');
    } catch (error: any) {
      showToast(error?.message || 'Impossible de modifier votre adhésion.', 'error');
    } finally {
      setGroupActionId(null);
    }
  };

  const visiblePosts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('fr');
    let result = posts;
    if (section === 'PROFILE') result = result.filter(post => post.authorId === user?.id);
    if (section === 'VIDEOS') result = result.filter(post => post.mediaType === 'VIDEO');
    if (query) result = result.filter(post =>
      [post.content, post.authorName, post.institutionName, post.authorRole]
        .some(value => String(value || '').toLocaleLowerCase('fr').includes(query))
    );
    return result;
  }, [posts, search, section, user?.id]);

  const publish = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (posting) return;
    if (postKind === 'TEXT' && !text) return;
    if (postKind === 'PHOTO' && !photoFile) return;
    if (postKind === 'PHOTO' && text.length > 1000) { showToast('La légende d’une photo est limitée à 1 000 caractères.', 'error'); return; }
    if (postKind === 'VIDEO' && !videoFile) return;
    if (postKind === 'POLL' && (pollQuestion.trim().length < 5 || pollOptions.filter(value => value.trim()).length < 2)) return;
    setPosting(true);
    try {
      let post: SocialPost;
      if (postKind === 'POLL') {
        const options = pollOptions.map(value => value.trim()).filter(Boolean);
        post = await apiFetch<SocialPost>('/social/posts/poll', {
          method: 'POST', body: JSON.stringify({ content: text, question: pollQuestion.trim(), options, endsAt: pollEndsAt ? new Date(pollEndsAt).toISOString() : null }),
        });
      } else if (postKind === 'PHOTO' && photoFile) {
        post = await apiFetch<SocialPost>('/social/posts/photo', {
          method: 'POST',
          headers: { 'Content-Type': photoFile.type, 'X-File-Name': encodeURIComponent(photoFile.name), 'X-Post-Content': encodeURIComponent(text) },
          body: photoFile,
        });
      } else if (postKind === 'VIDEO' && videoFile) {
        const extension = videoFile.name.toLowerCase().split('.').pop();
        const contentType = extension === 'webm' ? 'video/webm' : extension === 'mp4' ? 'video/mp4' : '';
        if (!contentType || videoFile.type !== contentType) throw new Error('Choisissez une vidéo MP4 ou WebM valide.');
        if (videoFile.size > 100 * 1024 * 1024) throw new Error('La vidéo ne peut pas dépasser 100 Mo.');
        setUploadProgress(2);
        let uploaded: { storageKey: string; contentType: string; contentLength: number };
        try {
          const ticket = await apiFetch<{uploadUrl:string;storageKey:string;contentType:string;method:'PUT'}>('/social/videos/upload-ticket', {
            method:'POST', body:JSON.stringify({fileName:videoFile.name,contentType,contentLength:videoFile.size}),
          });
          await new Promise<void>((resolve,reject)=>{
            const xhr=new XMLHttpRequest();
            xhr.open('PUT',ticket.uploadUrl);
            xhr.setRequestHeader('Content-Type',contentType);
            xhr.upload.onprogress=event=>{if(event.lengthComputable)setUploadProgress(Math.min(92,Math.round(8+event.loaded/event.total*84)));};
            xhr.onload=()=>xhr.status>=200&&xhr.status<300?resolve():reject(new Error('Le stockage direct a refusé le téléversement.'));
            xhr.onerror=()=>reject(new Error('Le stockage direct est inaccessible depuis ce navigateur.'));
            xhr.onabort=()=>reject(new Error('Téléversement interrompu.'));
            xhr.send(videoFile);
          });
          uploaded={storageKey:ticket.storageKey,contentType:ticket.contentType,contentLength:videoFile.size};
        } catch {
          setUploadProgress(5);
          uploaded=await apiFetch<{storageKey:string;contentType:string;contentLength:number}>('/social/videos/upload', {
            method:'POST', headers:{'Content-Type':contentType,'X-File-Name':encodeURIComponent(videoFile.name)}, body:videoFile,
          });
        }
        if (!uploaded?.storageKey || uploaded.contentLength !== videoFile.size || uploaded.contentType !== contentType) {
          throw new Error('Le serveur n’a pas confirmé l’enregistrement complet de la vidéo.');
        }
        setUploadProgress(100);
        post = await apiFetch<SocialPost>('/social/posts/video', {
          method: 'POST',
          body: JSON.stringify({ content: text, storageKey: uploaded.storageKey }),
        });
      } else {
        post = await apiFetch<SocialPost>('/social/posts', {
          method: 'POST', body: JSON.stringify({ content: text, mediaType: 'TEXT' }),
        });
      }
      if (feedMode === 'recent') setPosts(previous => [post, ...previous]);
      setDraft('');
      setPhotoFile(null);
      setVideoFile(null);
      setPollQuestion(''); setPollOptions(['', '']); setPollEndsAt(''); setPostKind('TEXT');
      setUploadProgress(0);
      setSection('FOR_YOU');
      showToast('Publication ajoutée à CampusLink.', 'success');
    } catch (error: any) {
      showToast(error?.message || 'La publication n’a pas pu être créée.', 'error');
    } finally {
      setPosting(false);
      setUploadProgress(0);
    }
  };


  const savePostEdit = async (postId: string) => {
    const content = editPostDraft.trim();
    if (content.length > 5000 || postSavingId) return;
    setPostSavingId(postId);
    try {
      const result = await apiFetch<{updated:boolean;content:string}>(`/social/posts/${encodeURIComponent(postId)}`, {
        method: 'PATCH', body: JSON.stringify({ content }),
      });
      setPosts(previous => previous.map(post => post.id === postId ? { ...post, content: result.content } : post));
      setEditingPostId(null); setEditPostDraft('');
      showToast('Publication modifiée.', 'success');
    } catch (error: any) { showToast(error?.message || 'Modification impossible.', 'error'); }
    finally { setPostSavingId(null); }
  };

  const sharePost = async (post: SocialPost) => {
    const link = new URL('/campuslink', window.location.origin);
    link.searchParams.set('post', post.id);
    const shareUrl = link.toString();
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: 'CampusLink', text: 'Publication sur CampusLink', url: shareUrl });
        showToast('Publication partagée.', 'success');
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Lien de la publication copié.', 'success');
        return;
      }
      window.prompt('Copiez le lien de cette publication :', shareUrl);
    } catch (error: any) {
      if (error?.name === 'AbortError') return;
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Lien de la publication copié.', 'success');
      } catch {
        showToast('Impossible de partager cette publication depuis ce navigateur.', 'error');
      }
    }
  };

  const removePost = async (post: SocialPost) => {
    if (post.authorId !== user?.id) return;
    if (!window.confirm('Retirer cette publication de votre fil ?')) return;
    try {
      await apiFetch(`/social/posts/${encodeURIComponent(post.id)}`, { method: 'DELETE' });
      setPosts(previous => previous.filter(item => item.id !== post.id));
      setPostActionPostId(null);
      showToast('Publication supprimée.', 'success');
    } catch (error: any) { showToast(error?.message || 'Suppression impossible.', 'error'); }
  };

  const submitPostReport = async (event: React.FormEvent, postId: string) => {
    event.preventDefault();
    const reason = reportReason.trim();
    if (reason.length < 5 || reportSending) return;
    setReportSending(true);
    try {
      await apiFetch(`/social/posts/${encodeURIComponent(postId)}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      setReportingPostId(null);
      setReportReason('');
      showToast('Signalement transmis à la modération.', 'success');
    } catch (error: any) {
      showToast(error?.message || 'Impossible de transmettre le signalement.', 'error');
    } finally { setReportSending(false); }
  };

  const votePoll = async (post: SocialPost, optionId: string) => {
    if (!post.poll || pollVotingPostId) return;
    setPollVotingPostId(post.id);
    try {
      const result = await apiFetch<{pollId:string;totalVotes:number;myOptionId:string;options:{id:string;label:string;position:number;votesCount:number}[]}>(`/social/posts/${encodeURIComponent(post.id)}/poll/vote`, {
        method: 'POST', body: JSON.stringify({ optionId }),
      });
      setPosts(previous => previous.map(item => item.id === post.id && item.poll ? { ...item, poll: { ...item.poll, totalVotes: result.totalVotes, myOptionId: result.myOptionId, options: result.options } } : item));
    } catch (error: any) { showToast(error?.message || 'Vote impossible.', 'error'); }
    finally { setPollVotingPostId(null); }
  };

  const toggleReaction = async (post: SocialPost, reactionType: 'LIKE' | 'LOVE' | 'APPLAUD') => {
    if (reactionBusyPostId) return;
    setReactionBusyPostId(post.id);
    try {
      const result = await apiFetch<{ liked: boolean; reactionType: 'LIKE' | 'LOVE' | 'APPLAUD' | null }>(`/social/posts/${encodeURIComponent(post.id)}/react`, {
        method: 'POST', body: JSON.stringify({ reactionType }),
      });
      const previousType = post.myReaction || (post.hasLiked ? 'LIKE' : null);
      const nextType = result.liked ? (result.reactionType || reactionType) : null;
      const update = (items: SocialPost[]) => items.map(item => {
        if (item.id !== post.id) return item;
        const counts = { LIKE: item.reactionCounts?.LIKE || 0, LOVE: item.reactionCounts?.LOVE || 0, APPLAUD: item.reactionCounts?.APPLAUD || 0 };
        if (previousType) counts[previousType] = Math.max(0, counts[previousType] - 1);
        if (nextType) counts[nextType] += 1;
        return { ...item, myReaction: nextType, hasLiked: !!nextType, reactionCounts: counts,
          likesCount: Math.max(0, item.likesCount + (nextType ? 1 : 0) - (previousType ? 1 : 0)) };
      });
      setPosts(update); setGroupPosts(update);
    } catch (error: any) { showToast(error?.message || 'Réaction impossible.', 'error'); }
    finally { setReactionBusyPostId(null); }
  };

  const toggleComments = async (postId: string) => {
    if (openCommentsPostId === postId) { setOpenCommentsPostId(null); return; }
    setOpenCommentsPostId(postId);
    if (commentsByPost[postId]) return;
    try {
      const result = await apiFetch<{items:any[];nextCursor:string|null}>(`/social/posts/${encodeURIComponent(postId)}/comments`);
      setCommentsByPost(previous => ({ ...previous, [postId]: Array.isArray(result.items) ? result.items : [] }));
      setCommentCursorsByPost(previous => ({ ...previous, [postId]: result.nextCursor || null }));
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger les commentaires.', 'error');
    }
  };

  const loadMoreComments = async (postId: string) => {
    const cursor = commentCursorsByPost[postId];
    if (!cursor || commentMoreLoadingPostId) return;
    setCommentMoreLoadingPostId(postId);
    try {
      const page = await apiFetch<{items:any[];nextCursor:string|null}>(`/social/posts/${encodeURIComponent(postId)}/comments?cursor=${encodeURIComponent(cursor)}`);
      setCommentsByPost(previous => ({ ...previous, [postId]: [...(page.items || []), ...(previous[postId] || [])] }));
      setCommentCursorsByPost(previous => ({ ...previous, [postId]: page.nextCursor || null }));
    } catch (error: any) { showToast(error?.message || 'Impossible de charger les commentaires précédents.', 'error'); }
    finally { setCommentMoreLoadingPostId(null); }
  };

  const submitComment = async (event: React.FormEvent, postId: string) => {
    event.preventDefault();
    const content = (commentDrafts[postId] || '').trim();
    if (!content || commentSendingPostId) return;
    setCommentSendingPostId(postId);
    try {
      const comment = await apiFetch<any>(`/social/posts/${encodeURIComponent(postId)}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content }),
      });
      setCommentsByPost(previous => ({ ...previous, [postId]: [...(previous[postId] || []), comment] }));
      setPosts(previous => previous.map(post => post.id === postId ? { ...post, commentsCount: (post.commentsCount || 0) + 1 } : post));
      setGroupPosts(previous => previous.map(post => post.id === postId ? { ...post, commentsCount: (post.commentsCount || 0) + 1 } : post));
      setCommentDrafts(previous => ({ ...previous, [postId]: '' }));
      showToast('Commentaire publié.', 'success');
    } catch (error: any) {
      showToast(error?.message || 'Impossible de publier le commentaire.', 'error');
    } finally {
      setCommentSendingPostId(null);
    }
  };


  useEffect(() => {
    let cancelled = false;
    const initializeE2EE = async () => {
      if (!user?.id) return;
      try {
        let key = await getPrivateKey(user.id);
        let publicKey = user.publicKeyE2ee || '';
        if (!key && publicKey) {
          if (!cancelled) setKeyWarning('Une clé publique existe déjà, mais la clé privée locale est absente. Une nouvelle clé rendrait les anciens messages illisibles.');
          return;
        }
        if (!key) {
          const pair = await generateE2EEKeyPair();
          key = pair.privateKey;
          publicKey = pair.publicKeyJwk;
          await storePrivateKey(user.id, key);
          await apiFetch('/auth/update-public-key', { method: 'POST', body: JSON.stringify({ publicKeyE2ee: publicKey }) });
        }
        if (!cancelled) { setPrivateKey(key); setOwnPublicKey(publicKey); setKeyReady(true); setKeyWarning(''); }
      } catch (error: any) { if (!cancelled) setKeyWarning(error?.message || 'Initialisation du chiffrement impossible.'); }
    };
    initializeE2EE();
    return () => { cancelled = true; };
  }, [user?.id]);
  const loadFriendRequests = async () => {
    setFriendRequestsLoading(true);
    try {
      const [received, sent] = await Promise.all([
        apiFetch<{items:any[]}>('/social/friend-requests?direction=received'),
        apiFetch<{items:any[]}>('/social/friend-requests?direction=sent'),
      ]);
      setFriendRequests(Array.isArray(received.items) ? received.items : []);
      setSentFriendRequests(Array.isArray(sent.items) ? sent.items : []);
    } catch (error:any) { showToast(error?.message || 'Impossible de charger les demandes de contact.', 'error'); }
    finally { setFriendRequestsLoading(false); }
  };

  const sendFriendRequest = async (member:any) => {
    if (!member?.id || friendRequestBusyId) return;
    setFriendRequestBusyId(member.id);
    try {
      await apiFetch('/social/friend-requests/' + encodeURIComponent(member.id), { method:'POST', body:JSON.stringify({}) });
      setMemberResults(previous => previous.map(item => item.id === member.id ? {...item, requestStatus:'PENDING'} : item));
      await loadFriendRequests();
      showToast('Demande de contact envoyée.', 'success');
    } catch (error:any) { showToast(error?.message || 'Impossible d’envoyer la demande.', 'error'); }
    finally { setFriendRequestBusyId(null); }
  };

  const respondFriendRequest = async (requestId:string, action:'ACCEPT'|'DECLINE'|'CANCEL') => {
    if (friendRequestBusyId) return;
    setFriendRequestBusyId(requestId);
    try {
      await apiFetch('/social/friend-requests/' + encodeURIComponent(requestId), { method:'PATCH', body:JSON.stringify({action}) });
      await loadFriendRequests();
      if (action === 'ACCEPT') await loadMemberDirectory(memberQuery);
      showToast(action === 'ACCEPT' ? 'Demande acceptée.' : action === 'DECLINE' ? 'Demande refusée.' : 'Demande annulée.', 'success');
    } catch (error:any) { showToast(error?.message || 'Impossible de traiter cette demande.', 'error'); }
    finally { setFriendRequestBusyId(null); }
  };

  const loadMemberDirectory = async (query='') => {
    const suffix = query.trim().length >= 2 ? '?q=' + encodeURIComponent(query.trim()) : '';
    const result = await apiFetch<{items:any[]}>('/social/messages/members' + suffix);
    setMemberResults(Array.isArray(result.items) ? result.items : []);
  };

  const loadConversations = async () => {
    setConversationsLoading(true);
    try {
      const result = await apiFetch<any[]>('/social/messages/conversations');
      setConversations(Array.isArray(result) ? result : []);
    } catch (error: any) {
      showToast(error?.message || 'Impossible de charger les conversations.', 'error');
    } finally { setConversationsLoading(false); }
  };

  const searchMembers = async (value: string) => {
    setMemberQuery(value);
    if (value.trim().length < 2) { setMemberResults([]); return; }
    setMemberSearching(true);
    try {
      await loadMemberDirectory(value.trim());
    } catch (error: any) {
      showToast(error?.message || 'Recherche des membres impossible.', 'error');
    } finally { setMemberSearching(false); }
  };

  const openConversation = async (id: string, participantOverride?: any) => {
    const sequence=++conversationLoadSequenceRef.current;
    setActiveConversationId(id);setMessageMoreLoading(false);
    setHistoryLoading(true);
    try {
      const [historyPage,members,calls] = await Promise.all([
        apiFetch<{items:any[];nextCursor:string|null}>(`/social/messages/conversations/${encodeURIComponent(id)}`),
        apiFetch<any[]>(`/social/messages/conversations/${encodeURIComponent(id)}/members`),
        apiFetch<any[]>(`/social/messages/conversations/${encodeURIComponent(id)}/calls`).catch(()=>[]),
      ]);
      if(sequence!==conversationLoadSequenceRef.current)return;
      const result=Array.isArray(historyPage.items)?historyPage.items:[];setMessageHistory(result);setMessageCursor(historyPage.nextCursor||null);setMessageHasMore(!!historyPage.nextCursor);setConversationMembers(Array.isArray(members)?members:[]);setCallHistory(Array.isArray(calls)?calls:[]);
      const selected = conversations.find(item => item.id === id);
      const peer = selected?.participant || participantOverride || (Array.isArray(members)?members.find((member:any)=>member.id!==user?.id):null);
      if (!privateKey || !ownPublicKey) { setKeyWarning('Clé de chiffrement locale indisponible.'); setDecryptedMessages({}); }
      else {
        let changed:any=null;
        for(const member of (Array.isArray(members)?members:[])){if(member.id===user?.id||!member.publicKeyE2ee)continue;const trust=await checkPeerKeyFingerprint(member.id,member.publicKeyE2ee);if(trust.changed){changed={id:member.id,key:member.publicKeyE2ee,fingerprint:trust.currentFingerprint};break;}}
        if(sequence!==conversationLoadSequenceRef.current)return;
        if(changed){setPendingPeerFingerprint(changed);setKeyWarning('Vérification requise : comparez cette empreinte avec le participant par un autre canal, lors du premier contact ou après un changement de clé.');setDecryptedMessages({});}
        else {
          const decoded:Record<string,string>={},attachments:Record<string,any[]>={};
          for(const item of result){
            const senderKey=item.senderId===user?.id?(item.hasRecipientEnvelope?ownPublicKey:(peer?.publicKeyE2ee||ownPublicKey)):item.senderPublicKey;
            if(!item.ciphertext||!senderKey){decoded[item.id]='[Clé de chiffrement indisponible]';continue;}
            const plain=await decryptE2EEMessage(item.ciphertext,item.iv,privateKey,senderKey);
            try{const parsed=JSON.parse(plain);if(parsed&&typeof parsed==='object'&&('text'in parsed||'attachments'in parsed)){decoded[item.id]=typeof parsed.text==='string'?parsed.text:'';attachments[item.id]=Array.isArray(parsed.attachments)?parsed.attachments:[];}else decoded[item.id]=plain;}catch{decoded[item.id]=plain;}
          }
          if(sequence!==conversationLoadSequenceRef.current)return;
          setDecryptedMessages(decoded);setDecryptedAttachments(attachments);setKeyWarning('');setPendingPeerFingerprint(null);
        }
      }
      if(sequence===conversationLoadSequenceRef.current)await loadConversations();
    } catch (error: any) {
      if(sequence===conversationLoadSequenceRef.current)showToast(error?.message || 'Impossible de charger cette conversation.', 'error');
    } finally { if(sequence===conversationLoadSequenceRef.current)setHistoryLoading(false); }
  };

  const createKeyBackup = async () => {
    if (!user?.id || recoveryPassphrase.length < 12) { showToast('Utilisez une phrase secrète d’au moins 12 caractères.', 'error'); return; }
    setRecoveryBusy(true);
    try {
      const backup = await exportE2EERecoveryBackup(user.id, recoveryPassphrase);
      const blob = new Blob([backup], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url; link.download = 'campuslink-e2ee-recovery.json'; link.click(); URL.revokeObjectURL(url);
      showToast('Sauvegarde chiffrée téléchargée. Conservez-la séparément.', 'success');
    } catch (error: any) { showToast(error?.message || 'Création de la sauvegarde impossible.', 'error'); }
    finally { setRecoveryBusy(false); }
  };
  const restoreKeyBackup = async () => {
    if (!user?.id || !recoveryBackup.trim() || recoveryPassphrase.length < 12) return;
    setRecoveryBusy(true);
    try {
      await restoreE2EERecoveryBackup(user.id, recoveryBackup, recoveryPassphrase, ownPublicKey);
      const restored = await getPrivateKey(user.id);
      if (!restored) throw new Error('La clé restaurée est introuvable.');
      setPrivateKey(restored); setKeyReady(true); setKeyWarning(''); setRecoveryBackup('');
      showToast('Clé privée restaurée sur cet appareil.', 'success');
    } catch (error: any) { showToast(error?.message || 'Restauration impossible. Vérifiez le fichier et la phrase secrète.', 'error'); }
    finally { setRecoveryBusy(false); }
  };
  const loadOlderCampusMessages = async () => {
    const conversationId=activeConversationId,cursor=messageCursor;if(!conversationId||!cursor||messageMoreLoading)return;setMessageMoreLoading(true);
    try{const page=await apiFetch<{items:any[];nextCursor:string|null}>('/social/messages/conversations/'+encodeURIComponent(conversationId)+'?cursor='+encodeURIComponent(cursor));if(activeConversationIdRef.current!==conversationId)return;setMessageHistory(previous=>[...(page.items||[]),...previous]);setMessageCursor(page.nextCursor||null);setMessageHasMore(!!page.nextCursor);
      const decoded:Record<string,string>={},attachments:Record<string,any[]>={};for(const item of page.items||[]){const peer=conversationMembers.find(x=>x.id!==user?.id);const senderKey=item.senderId===user?.id?(item.hasRecipientEnvelope?ownPublicKey:(peer?.publicKeyE2ee||ownPublicKey)):item.senderPublicKey;if(!senderKey||!privateKey)continue;const plain=await decryptE2EEMessage(item.ciphertext,item.iv,privateKey,senderKey);try{const parsed=JSON.parse(plain);if(parsed&&typeof parsed==='object'&&('text'in parsed||'attachments'in parsed)){decoded[item.id]=typeof parsed.text==='string'?parsed.text:'';attachments[item.id]=Array.isArray(parsed.attachments)?parsed.attachments:[];}else decoded[item.id]=plain;}catch{decoded[item.id]=plain;}}if(activeConversationIdRef.current!==conversationId)return;setDecryptedMessages(previous=>({...previous,...decoded}));setDecryptedAttachments(previous=>({...previous,...attachments}));
    }catch(error:any){if(activeConversationIdRef.current===conversationId)showToast(error?.message||'Impossible de charger les anciens messages.','error');}finally{if(activeConversationIdRef.current===conversationId)setMessageMoreLoading(false);}
  };

  const downloadMessageAttachment = async (attachment:any) => {
    try{const response=await fetch('/api/social/messages/attachments/'+encodeURIComponent(attachment.id)+'/download',{credentials:'include'});if(!response.ok)throw new Error('Téléchargement refusé ou fichier indisponible.');
      const encrypted=await response.arrayBuffer();const keyBytes=campusBase64ToBytes(attachment.key).slice();const ivBytes=campusBase64ToBytes(attachment.iv).slice();const key=await crypto.subtle.importKey('raw',keyBytes.buffer as ArrayBuffer,{name:'AES-GCM'},false,['decrypt']);
      const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:ivBytes.buffer as ArrayBuffer},key,encrypted);const blob=new Blob([clear],{type:attachment.type||'application/octet-stream'});
      const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=String(attachment.name||'piece-jointe').replace(/[\\/\\\\]/g,'_');link.click();window.setTimeout(()=>URL.revokeObjectURL(url),30000);
    }catch(error:any){showToast(error?.message||'Impossible de télécharger cette pièce jointe.','error');}
  };

  const sendCampusMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    const active=conversations.find(item=>item.id===activeConversationId);
    if((!messageDraft.trim()&&!attachmentFiles.length)||!activeConversationId||!privateKey||!ownPublicKey||messageSending||keyWarning)return;
    setMessageSending(true);const uploadedAttachmentIds:string[]=[];
    try{
      const attachmentMetadata:any[]=[];
      for(const attachmentFile of attachmentFiles){
        if(attachmentFile.size>1_572_848)throw new Error(`${attachmentFile.name} dépasse la limite de 1,5 Mo.`);
        const encryptedFile=await encryptCampusAttachment(attachmentFile);
        const uploaded=await apiFetch<{id:string}>('/social/messages/conversations/'+encodeURIComponent(activeConversationId)+'/attachments',{method:'POST',body:JSON.stringify({fileName:attachmentFile.name,contentType:'application/octet-stream',encryptedBase64:encryptedFile.encryptedBase64})});
        uploadedAttachmentIds.push(uploaded.id);
        attachmentMetadata.push({id:uploaded.id,name:attachmentFile.name,type:attachmentFile.type||'application/octet-stream',size:attachmentFile.size,key:encryptedFile.key,iv:encryptedFile.iv});
      }
      const participants=conversationMembers.length?conversationMembers:[{id:user?.id,publicKeyE2ee:ownPublicKey},{id:active?.participant?.id,publicKeyE2ee:active?.participant?.publicKeyE2ee}];
      const envelopePayload=JSON.stringify({text:messageDraft.trim(),attachments:attachmentMetadata});const encryptedPayloads:Record<string,{ciphertext:string;iv:string}>={};
      for(const member of participants){if(!member?.id||!member.publicKeyE2ee)throw new Error('Tous les participants doivent disposer d’une clé de chiffrement valide.');encryptedPayloads[member.id]=await encryptE2EEMessage(envelopePayload,privateKey,member.publicKeyE2ee);}
      const ownEnvelope=encryptedPayloads[user!.id];
      const sent=await apiFetch<any>('/social/messages/conversations/'+encodeURIComponent(activeConversationId),{method:'POST',body:JSON.stringify({...ownEnvelope,encryptedPayloads,senderPublicKey:ownPublicKey,attachmentIds:attachmentMetadata.map(x=>x.id)})});
      setMessageHistory(previous=>[...previous,sent]);setDecryptedMessages(previous=>({...previous,[sent.id]:messageDraft.trim()}));setDecryptedAttachments(previous=>({...previous,[sent.id]:attachmentMetadata}));setMessageDraft('');setAttachmentFiles([]);try{sendCallSignal({type:'CAMPUS_NEW_MESSAGE',conversationId:activeConversationId});}catch{}await loadConversations();
    }catch(error:any){for(const attachmentId of uploadedAttachmentIds){try{await apiFetch('/social/messages/attachments/'+encodeURIComponent(attachmentId),{method:'DELETE'});}catch{}}showToast(error?.message||'Envoi du message impossible.','error');}
    finally{setMessageSending(false);}
  };
  const startConversation = async (member: any) => {
    try {
      if (!keyReady) throw new Error(keyWarning || 'Le chiffrement de ce compte n’est pas prêt.');
      if (!member.publicKeyE2ee) throw new Error('Ce membre n’a pas encore configuré sa clé de chiffrement.');
      if (!member.isFriend) throw new Error('Cette personne doit accepter votre demande de contact avant toute conversation privée.');
      const result = await apiFetch<{ id: string }>('/social/messages/conversations', {
        method: 'POST', body: JSON.stringify({ recipientId: member.id }),
      });
      setMemberQuery('');
      setMemberResults([]);
      await loadConversations();
      await openConversation(result.id, { id: member.id, fullName: member.fullName, organizationName: organization?.name, publicKeyE2ee: member.publicKeyE2ee });
    } catch (error: any) {
      showToast(error?.message || 'Impossible de créer la conversation.', 'error');
    }
  };

  const sendCallSignal = (payload:any) => {
    const socket=callSocketRef.current;if(!socket||socket.readyState!==WebSocket.OPEN)throw new Error('Connexion temps réel indisponible. Rechargez CampusLink avant de lancer un appel.');
    socket.send(JSON.stringify(payload));
  };
  const cleanupCampusCall = () => {
    if(callTimeoutRef.current!==null){window.clearTimeout(callTimeoutRef.current);callTimeoutRef.current=null;}
    try{peerConnectionRef.current?.close();}catch{}peerConnectionRef.current=null;
    localStreamRef.current?.getTracks().forEach(track=>track.stop());localStreamRef.current=null;setLocalStream(null);setRemoteStream(null);
    pendingIceRef.current=[];localIceQueueRef.current=[];callSignalingReadyRef.current=false;setIncomingCall(null);setActiveCall(null);setCallStatus('idle');
  };
  const createCampusPeer = (call:any, stream:MediaStream) => {
    callSignalingReadyRef.current=false;localIceQueueRef.current=[];
    const pc=new RTCPeerConnection({iceServers});
    stream.getTracks().forEach(track=>pc.addTrack(track,stream));
    pc.ontrack=event=>{const remote=event.streams?.[0];if(remote)setRemoteStream(remote);};
    pc.onicecandidate=event=>{if(event.candidate){const candidate=event.candidate.toJSON();if(!callSignalingReadyRef.current){localIceQueueRef.current.push(candidate);return;}try{sendCallSignal({type:'CAMPUS_CALL_ICE',callId:call.callId,conversationId:call.conversationId,targetUserId:call.targetUserId,candidate});}catch(error){showToast((error as any)?.message||'Signal réseau indisponible.','error');}}};
    pc.onconnectionstatechange=()=>{if(pc.connectionState==='connected'){if(callTimeoutRef.current!==null){window.clearTimeout(callTimeoutRef.current);callTimeoutRef.current=null;}setCallStatus('connected');}if(pc.connectionState==='failed'){try{sendCallSignal({type:'CAMPUS_CALL_HANGUP',callId:call.callId,conversationId:call.conversationId});}catch{}cleanupCampusCall();showToast('Connexion audio/vidéo interrompue. Vérifiez le réseau ou le serveur TURN.','error');}};
    peerConnectionRef.current=pc;return pc;
  };
  const flushCampusIce = (call:any) => {callSignalingReadyRef.current=true;for(const candidate of localIceQueueRef.current.splice(0)){try{sendCallSignal({type:'CAMPUS_CALL_ICE',callId:call.callId,conversationId:call.conversationId,targetUserId:call.targetUserId,candidate});}catch(error:any){showToast(error?.message||'Signal réseau indisponible.','error');}}};
  const startCampusCall = async (type:'AUDIO'|'VIDEO') => {
    const conversation=conversations.find(item=>item.id===activeConversationId);
    if(!conversation||conversation.type!=='DIRECT'){showToast('Les appels sont disponibles dans les conversations individuelles.','error');return;}
    if(!navigator.mediaDevices?.getUserMedia){showToast('Cet appareil ou navigateur ne permet pas l’accès au microphone/caméra.','error');return;}
    let createdCallId:string|null=null;
    try{
      if(!callSocketRef.current||callSocketRef.current.readyState!==WebSocket.OPEN)throw new Error('La connexion temps réel n’est pas prête.');
      const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:type==='VIDEO'});localStreamRef.current=stream;setLocalStream(stream);
      const created=await apiFetch<{id:string;targetUserId:string}>('/social/messages/conversations/'+encodeURIComponent(activeConversationId!)+'/calls',{method:'POST',body:JSON.stringify({callType:type})});createdCallId=created.id;
      const call={callId:created.id,conversationId:activeConversationId,targetUserId:created.targetUserId,callType:type};setActiveCall(call);setCallStatus('calling');
      const pc=createCampusPeer(call,stream);const offer=await pc.createOffer();await pc.setLocalDescription(offer);
      sendCallSignal({type:'CAMPUS_CALL_OFFER',callId:call.callId,conversationId:call.conversationId,targetUserId:call.targetUserId,callType:type,sdp:pc.localDescription});flushCampusIce(call);
      callTimeoutRef.current=window.setTimeout(()=>{if(activeCallRef.current?.callId===call.callId&&callStatusRef.current!=='connected'){try{sendCallSignal({type:'CAMPUS_CALL_HANGUP',callId:call.callId,conversationId:call.conversationId,reason:'MISSED'});}catch{}cleanupCampusCall();showToast('Aucune réponse à l’appel.','error');}},45000);
    }catch(error:any){if(createdCallId){try{await apiFetch('/social/messages/calls/'+encodeURIComponent(createdCallId)+'/cancel',{method:'PATCH'});}catch{}}cleanupCampusCall();showToast(error?.message||'Impossible de démarrer l’appel. Vérifiez les autorisations du microphone et de la caméra.','error');}
  };
  const acceptCampusCall = async () => {
    const incoming=incomingCall;if(!incoming||!navigator.mediaDevices?.getUserMedia)return;
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:incoming.callType==='VIDEO'});localStreamRef.current=stream;setLocalStream(stream);
      const call={callId:incoming.callId,conversationId:incoming.conversationId,targetUserId:incoming.fromUserId,callType:incoming.callType};setActiveCall(call);
      const pc=createCampusPeer(call,stream);await pc.setRemoteDescription(new RTCSessionDescription(incoming.sdp));
      for(const candidate of pendingIceRef.current.splice(0))await pc.addIceCandidate(new RTCIceCandidate(candidate));
      const answer=await pc.createAnswer();await pc.setLocalDescription(answer);
      sendCallSignal({type:'CAMPUS_CALL_ANSWER',callId:call.callId,conversationId:call.conversationId,sdp:pc.localDescription});flushCampusIce(call);setIncomingCall(null);setCallStatus('connecting');
    }catch(error:any){showToast(error?.message||'Impossible de rejoindre cet appel.','error');try{sendCallSignal({type:'CAMPUS_CALL_REJECT',callId:incoming.callId,conversationId:incoming.conversationId});}catch{}cleanupCampusCall();}
  };
  const declineCampusCall = () => {if(incomingCall){try{sendCallSignal({type:'CAMPUS_CALL_REJECT',callId:incomingCall.callId,conversationId:incomingCall.conversationId});}catch{}}cleanupCampusCall();};
  const endCampusCall = () => {if(activeCall){try{sendCallSignal({type:'CAMPUS_CALL_HANGUP',callId:activeCall.callId,conversationId:activeCall.conversationId});}catch{}}cleanupCampusCall();};

  const addSelectedMembersToConversation = async () => {
    if(!activeConversationId||!selectedGroupMemberIds.length)return;
    try{const result=await apiFetch<{added:number}>('/social/messages/conversations/'+encodeURIComponent(activeConversationId)+'/members',{method:'POST',body:JSON.stringify({memberIds:selectedGroupMemberIds})});setSelectedGroupMemberIds([]);await openConversation(activeConversationId);await loadConversations();showToast(result.added+' membre(s) ajouté(s).','success');}
    catch(error:any){showToast(error?.message||'Impossible d’ajouter ces membres.','error');}
  };
  const changeGroupMemberRole = async (memberId:string,role:'ADMIN'|'MEMBER') => {
    if(!activeConversationId)return;
    try{await apiFetch('/social/messages/conversations/'+encodeURIComponent(activeConversationId)+'/members/'+encodeURIComponent(memberId)+'/role',{method:'PATCH',body:JSON.stringify({role})});await openConversation(activeConversationId);showToast(role==='ADMIN'?'Responsable de groupe ajouté.':'Droits de responsable retirés.','success');}
    catch(error:any){showToast(error?.message||'Impossible de modifier le rôle.','error');}
  };

  const removeGroupMember = async (memberId:string) => {
    if(!activeConversationId||!window.confirm('Retirer ce membre du groupe ?'))return;
    try{await apiFetch('/social/messages/conversations/'+encodeURIComponent(activeConversationId)+'/members/'+encodeURIComponent(memberId),{method:'DELETE'});await openConversation(activeConversationId);await loadConversations();showToast('Membre retiré du groupe.','success');}
    catch(error:any){showToast(error?.message||'Impossible de retirer ce membre.','error');}
  };

  const leaveGroupConversation = async () => {
    if(!activeConversationId||!window.confirm('Quitter cette conversation de groupe ?'))return;
    try{await apiFetch('/social/messages/conversations/'+encodeURIComponent(activeConversationId)+'/members/me',{method:'DELETE'});setActiveConversationId(null);setMessageHistory([]);setConversationMembers([]);await loadConversations();showToast('Vous avez quitté le groupe.','success');}
    catch(error:any){showToast(error?.message||'Impossible de quitter le groupe.','error');}
  };

  const createGroupConversation = async () => {
    if(groupTitle.trim().length<3||selectedGroupMemberIds.length<2||groupCreating)return;
    setGroupCreating(true);
    try{const result=await apiFetch<{id:string}>('/social/messages/conversations',{method:'POST',body:JSON.stringify({type:'GROUP',title:groupTitle.trim(),memberIds:selectedGroupMemberIds})});setGroupTitle('');setSelectedGroupMemberIds([]);setMemberQuery('');setMemberResults([]);await loadConversations();await openConversation(result.id);showToast('Conversation de groupe créée.','success');}
    catch(error:any){showToast(error?.message||'Création du groupe impossible.','error');}finally{setGroupCreating(false);}
  };

  useEffect(() => {
    if(!user?.id)return;
    let disposed=false;let reconnectTimer:number|null=null;let reconnectAttempt=0;
    void apiFetch<{iceServers:RTCIceServer[]}>('/social/messages/ice-servers').then(config=>{if(Array.isArray(config.iceServers)&&config.iceServers.length)setIceServers(config.iceServers);}).catch(()=>{});
    const protocol=window.location.protocol==='https:'?'wss:':'ws:';
    const connect=()=>{
      if(disposed)return;
      const socket=new WebSocket(protocol+'//'+window.location.host+'/ws/signaling');callSocketRef.current=socket;
      socket.onopen=()=>{reconnectAttempt=0;};
      socket.onmessage=async(event)=>{
        try{const message=JSON.parse(String(event.data));
          if(message.type==='CAMPUS_NEW_MESSAGE'){if(activeConversationIdRef.current===message.conversationId){void openConversation(message.conversationId);}else{void loadConversations();}return;}
          if(message.type==='CAMPUS_CALL_OFFER'){pendingIceRef.current=[];setIncomingCall(message);setCallStatus('incoming');setActiveConversationId(message.conversationId);setSection('MESSAGES');void loadConversations();void openConversation(message.conversationId);return;}
          if(message.type==='CAMPUS_CALL_ANSWER'){const pc=peerConnectionRef.current;if(pc&&message.sdp){await pc.setRemoteDescription(new RTCSessionDescription(message.sdp));for(const candidate of pendingIceRef.current.splice(0))await pc.addIceCandidate(new RTCIceCandidate(candidate));setCallStatus('connecting');}return;}
          if(message.type==='CAMPUS_CALL_ICE'){const pc=peerConnectionRef.current;if(message.candidate){if(pc?.remoteDescription)await pc.addIceCandidate(new RTCIceCandidate(message.candidate));else pendingIceRef.current.push(message.candidate);}return;}
          if(message.type==='CAMPUS_CALL_REJECT'){cleanupCampusCall();showToast('L’appel a été refusé.','error');return;}
          if(message.type==='CAMPUS_CALL_HANGUP'){cleanupCampusCall();showToast('L’appel est terminé.','success');return;}
        }catch(error){console.warn('CampusLink signaling message rejected:',error);}
      };
      socket.onclose=()=>{if(callSocketRef.current===socket)callSocketRef.current=null;if(!disposed){const delay=Math.min(30000,1000*Math.pow(2,reconnectAttempt++));reconnectTimer=window.setTimeout(connect,delay);}};
      socket.onerror=()=>{try{socket.close();}catch{}};
    };
    connect();
    return()=>{disposed=true;if(reconnectTimer!==null)window.clearTimeout(reconnectTimer);callSocketRef.current?.close();callSocketRef.current=null;cleanupCampusCall();};
  },[user?.id]);
  useEffect(()=>{if(remoteVideoRef.current)remoteVideoRef.current.srcObject=remoteStream;if(remoteAudioRef.current)remoteAudioRef.current.srcObject=remoteStream;if(localVideoRef.current)localVideoRef.current.srcObject=localStream;},[remoteStream,localStream]);

  useEffect(() => { if (section === 'MESSAGES') { loadConversations(); loadFriendRequests(); loadMemberDirectory().catch(error => showToast(error?.message || 'Annuaire indisponible.', 'error')); } }, [section]);
  useEffect(() => { if (section === 'EVENTS') loadCampusEvents(); }, [section, eventsMonth]);
  useEffect(() => { if (section === 'EVENTS') loadGroups(); }, [section]);

  const currentNav = navigation.find(item => item.id === section);
  const isFeed = ['FOR_YOU', 'VIDEOS', 'PROFILE'].includes(section);
  const calendarDays = useMemo(() => {
    const first = new Date(eventsMonth.getFullYear(), eventsMonth.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    return Array.from({length:42},(_,index)=>new Date(eventsMonth.getFullYear(),eventsMonth.getMonth(),1-offset+index));
  }, [eventsMonth]);
  const eventsByDate = useMemo(() => campusEvents.reduce((map:any,item:any)=>{
    const key=campusDateKey(new Date(item.startsAt));
    (map[key] ||= []).push(item);
    return map;
  },{} as Record<string,any[]>),[campusEvents]);
  const selectedDayEvents = eventsByDate[selectedEventDate] || [];
  const ThemeIcon = theme === 'dark' ? Sun : Moon;


  return (
    <div className="campuslink min-h-screen" data-theme={theme}>


      <header className="sticky top-0 z-40 border-b border-[#E7F2EB] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-[68px] max-w-[1280px] items-center gap-4 px-4 sm:px-6">
          <button onClick={() => navigate('/')} className="flex h-10 w-10 items-center justify-center rounded-xl text-[#69766F] transition hover:bg-[#F3F7F3]" aria-label="Retour à School Haïti" title="Retour à School Haïti">
            <ArrowLeft size={19} />
          </button>
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#111111]">
              <svg viewBox="0 0 40 40" className="h-8 w-8" aria-hidden="true">
                <defs><linearGradient id="campuslink-mark" x1="4" y1="4" x2="36" y2="36"><stop stopColor="#F1D000"/><stop offset=".48" stopColor="#D5A600"/><stop offset="1" stopColor="#078C69"/></linearGradient></defs>
                <path d="M19.5 8.5c-5.8-4.2-13.2.5-12 7.2.7 3.7 4.4 5.2 8.3 6.2 5.7 1.4 9.3 3.1 9.3 7.3 0 4.2-4.3 7-8.7 5.6-3.1-1-5.1-3.4-5.5-6.2" fill="none" stroke="url(#campuslink-mark)" strokeWidth="5.2" strokeLinecap="round"/>
                <path d="M20.5 31.5c5.8 4.2 13.2-.5 12-7.2-.7-3.7-4.4-5.2-8.3-6.2-5.7-1.4-9.3-3.1-9.3-7.3 0-4.2 4.3-7 8.7-5.6 3.1 1 5.1 3.4 5.5 6.2" fill="none" stroke="url(#campuslink-mark)" strokeWidth="5.2" strokeLinecap="round"/>
                <circle cx="10" cy="6" r="3.3" fill="#D9A900"/><circle cx="31" cy="5.5" r="3.3" fill="#E0B51B"/>
              </svg>
            </div>
            <div className="min-w-0">
              <p className="campuslink-brand-word truncate text-[18px] font-extrabold tracking-[-.04em]">Campus<span className="campuslink-brand-accent">Link</span></p>
              <p className="hidden text-[10px] font-semibold uppercase tracking-[.16em] text-[#69766F] sm:block">Connecter. Partager. Grandir.</p>
            </div>
          </div>
          <div className="mx-auto hidden max-w-[460px] flex-1 md:block">
            <label className="flex h-11 items-center gap-2 rounded-full bg-[#F4F7F4] px-4 text-[#69766F] focus-within:ring-2 focus-within:ring-[#087F5B]/20">
              <Search size={17}/>
              <input aria-label="Rechercher dans CampusLink" value={search} onChange={event => setSearch(event.target.value)} placeholder="Rechercher dans CampusLink" className="w-full bg-transparent text-sm text-[#202522] outline-none placeholder:text-[#69766F]"/>
            </label>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={() => setTheme(current => current === 'light' ? 'dark' : 'light')} className="flex h-10 w-10 items-center justify-center rounded-full text-[#58645C] hover:bg-[#F4F7F4]" aria-label={theme === 'dark' ? 'Activer le thème clair' : 'Activer le thème sombre'} title={theme === 'dark' ? 'Thème clair' : 'Thème sombre'}><ThemeIcon size={18}/></button>
            <button type="button" onClick={() => setSection('STORIES')} className={`flex h-10 w-10 items-center justify-center hover:bg-[#F4F7F4] ${section==='STORIES'?'text-[#087F5B]':'text-[#58645C]'}`} aria-label="Ouvrir les Stories" title="Stories"><ImagePlus size={19}/></button>
             <button type="button" onClick={() => setSection('VIDEOS')} className={`flex h-10 w-10 items-center justify-center hover:bg-[#F4F7F4] ${section==='VIDEOS'?'text-[#087F5B]':'text-[#58645C]'}`} aria-label="Ouvrir Campus Clips" title="Campus Clips"><Video size={19}/></button>
            <button type="button" onClick={() => setSection('EVENTS')} className={`flex h-10 w-10 items-center justify-center hover:bg-[#F4F7F4] ${section==='EVENTS'?'text-[#087F5B]':'text-[#58645C]'}`} aria-label="Ouvrir le calendrier des événements" title="Événements"><CalendarDays size={19}/></button>
            <button type="button" onClick={() => setSection('NOTIFICATIONS')} className="relative flex h-10 w-10 items-center justify-center text-[#58645C] hover:bg-[#F4F7F4]" aria-label={`Ouvrir les notifications${unreadNotificationCount ? `, ${unreadNotificationCount} non lues` : ''}`} title="Notifications"><Bell size={19}/>{unreadNotificationCount > 0 && <span className="absolute right-1 top-1 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-[#087F5B] px-1 text-[9px] font-bold leading-none text-white">{unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}</span>}</button>
            <button type="button" onClick={() => setSection('PROFILE')} className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E7F2EB] text-xs font-bold text-[#087F5B]" aria-label="Ouvrir mon profil" title="Mon profil">{(user?.name || 'M').slice(0, 1).toUpperCase()}</button>
            <div className="hidden text-right sm:block">
              <p className="max-w-[180px] truncate text-xs font-bold text-[#202522]">{user?.name || 'Membre'}</p>
              <p className="max-w-[180px] truncate text-[10px] text-[#69766F]">{organization?.name || 'Établissement vérifié'}</p>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-6 px-3 pb-24 pt-5 sm:px-6 lg:grid-cols-[230px_minmax(0,1fr)_280px]">
        <aside className="hidden lg:block">
          <div className="sticky top-[92px] space-y-5">
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
              <p className="px-2 pb-3 text-[10px] font-bold uppercase tracking-[.16em] text-[#69766F]">Navigation</p>
              <nav className="space-y-1">
                {navigation.map(item => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  return <button key={item.id} type="button" onClick={() => setSection(item.id)} aria-current={active ? "page" : undefined} className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[13px] font-semibold transition ${active ? 'bg-[#E7F2EB] text-[#087F5B]' : 'text-[#58645C] hover:bg-[#FCFDFC] hover:text-[#202522]'}`}>
                    <Icon size={18} strokeWidth={active ? 2.3 : 1.8}/>{item.label}
                    {item.id === 'NOTIFICATIONS' && unreadNotificationCount > 0 && <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-[#087F5B] px-1 text-[10px] font-bold text-white">{unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}</span>}
                  </button>;
                })}
              </nav>
            </div>
            <div className="rounded-xl bg-[#202522] p-4 text-white">
              <div className="flex items-center gap-2 text-[#A8D5BA]"><ShieldCheck size={17}/><span className="text-xs font-bold">Réseau privé</span></div>
              <p className="mt-2 text-xs leading-5 text-white/65">CampusLink est réservé aux membres actifs des établissements inscrits sur School Haïti.</p>
              <div className="mt-3 flex items-center gap-2 text-[10px] font-semibold text-[#CDE8D8]"><Building2 size={13}/> Accès institutionnel vérifié</div>
            </div>
          </div>
        </aside>

        <main className="min-w-0">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#69766F]">CampusLink / {currentNav?.label || 'Accueil'}</p>
              <h1 className="mt-1 text-[25px] font-extrabold tracking-[-.04em] text-[#171A18]">{section === 'FOR_YOU' ? 'Le fil de votre communauté' : section === 'VIDEOS' ? 'Vidéos des membres' : section === 'EXPLORE' ? 'Découvrir les membres' : section === 'PROFILE' ? 'Mon profil' : currentNav?.label}</h1>
            </div>
            {isFeed && <button onClick={() => loadPosts()} className="hidden rounded-full border border-[#E1E8E2] bg-white px-3 py-2 text-xs font-semibold text-[#087F5B] hover:bg-[#FCFDFC] sm:inline-flex">Actualiser le fil</button>}
          </div>

          {isFeed ? <>
            {section === 'FOR_YOU' && <form onSubmit={publish} className="mb-5 rounded-xl border border-[#E4E7EC] bg-white p-4 sm:p-5">
              <div className="flex gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E7F2EB] font-bold text-[#087F5B]">{(user?.name || 'M').slice(0,1).toUpperCase()}</div>
                <div className="min-w-0 flex-1">
                  <textarea aria-label="Texte de la publication" value={draft} onChange={event => setDraft(event.target.value)} maxLength={5000} rows={3} placeholder="Qu’avez-vous envie de partager avec la communauté ?" className="min-h-[88px] w-full resize-y rounded-lg border border-[#ECEEF2] bg-[#F8F9FB] p-3 text-sm leading-6 text-[#202522] outline-none placeholder:text-[#69766F] focus:ring-2 focus:ring-[#087F5B]/20"/>
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-[#F0EDF5] pt-3">
                    {([['TEXT','Texte'],['PHOTO','Photo'],['VIDEO','Vidéo'],['POLL','Sondage']] as const).map(([kind,label]) => <button key={kind} type="button" onClick={() => setPostKind(kind)} aria-pressed={postKind===kind} className={`min-h-9 rounded-lg border px-3 text-[11px] font-semibold ${postKind===kind?'border-[#087F5B] bg-[#E7F2EB] text-[#066B4D]':'border-[#E1E8E2] text-[#69766F]'}`}>{label}</button>)}
                  </div>
                  {postKind === 'PHOTO' && <div className="mt-3 space-y-2">
                    <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#E1E8E2] px-3 text-[11px] font-semibold text-[#087F5B]"><ImagePlus size={15}/>Choisir une photo<input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" className="sr-only" onChange={event => { selectPhotoFile(event.target.files?.[0] || null); event.target.value=''; }}/></label>
                    {photoFile && <div className="flex items-center gap-3"><img src={photoPreviewUrl} alt="Aperçu de la photo à publier" className="h-20 w-20 rounded-lg border border-[#E1E8E2] object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-[#202522]">{photoFile.name}</p><p className="text-[11px] text-[#69766F]">{formatVideoSize(photoFile.size)} · 10 Mo maximum</p></div><button type="button" onClick={() => selectPhotoFile(null)} className="text-xs font-semibold text-[#9A3D48]">Retirer</button></div>}
                  </div>}
                  {postKind === 'VIDEO' && <div className="mt-3 flex flex-wrap items-center gap-3">
                    <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#E1E8E2] px-3 text-[11px] font-semibold text-[#087F5B]"><ImagePlus size={15}/>Choisir une vidéo<input type="file" accept="video/mp4,video/webm,.mp4,.webm" className="sr-only" capture="environment" onChange={event => { selectVideoFile(event.target.files?.[0] || null); event.target.value=''; }}/></label>
                    <span className="text-[11px] text-[#69766F]">{videoFile ? videoFile.name + ' · ' + formatVideoSize(videoFile.size) : 'MP4 / WebM · 100 Mo maximum'}</span>
                    {videoFile && <button type="button" onClick={() => selectVideoFile(null)} className="text-[11px] font-semibold text-[#9A3D48]">Retirer</button>}
                  </div>}
                  {postKind === 'POLL' && <div className="mt-3 space-y-2 rounded-lg border border-[#E1E8E2] p-3">
                    <input aria-label="Question du sondage" value={pollQuestion} onChange={event=>setPollQuestion(event.target.value)} maxLength={240} placeholder="Posez votre question…" className="min-h-10 w-full rounded-lg border border-[#E1E8E2] px-3 text-xs outline-none focus:border-[#087F5B]"/>
                    {pollOptions.map((option,index)=><div key={index} className="flex gap-2"><input aria-label={`Choix ${index+1} du sondage`} value={option} onChange={event=>setPollOptions(previous=>previous.map((value,i)=>i===index?event.target.value:value))} maxLength={80} placeholder={`Choix ${index+1}`} className="min-h-9 min-w-0 flex-1 rounded-lg border border-[#E1E8E2] px-3 text-xs outline-none focus:border-[#087F5B]"/>{pollOptions.length>2&&<button type="button" onClick={()=>setPollOptions(previous=>previous.filter((_,i)=>i!==index))} className="px-2 text-xs text-[#9A3D48]">Retirer</button>}</div>)}
                    {pollOptions.length<6&&<button type="button" onClick={()=>setPollOptions(previous=>[...previous,''])} className="text-[11px] font-semibold text-[#087F5B]">+ Ajouter un choix</button>}
                    <label className="block text-[11px] text-[#69766F]">Clôture facultative<input aria-label="Date de clôture du sondage" type="datetime-local" value={pollEndsAt} onChange={event=>setPollEndsAt(event.target.value)} className="mt-1 block min-h-9 w-full rounded-lg border border-[#E1E8E2] px-3 text-xs text-[#202522]"/></label>
                  </div>}
                  <div className="mt-3 flex justify-end border-t border-[#F0EDF5] pt-3">
                    <button disabled={posting || (postKind==='TEXT'&&!draft.trim()) || (postKind==='PHOTO'&&!photoFile) || (postKind==='VIDEO'&&!videoFile) || (postKind==='POLL'&&(pollQuestion.trim().length<5||pollOptions.filter(value=>value.trim()).length<2))} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#066B4D] px-4 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"><Send size={14}/>{posting ? 'Envoi…' : 'Publier'}</button>
                  </div>
                  {postKind === 'VIDEO' && videoFile && posting && <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#E7F2EB]" role="progressbar" aria-label="Progression du téléversement vidéo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadProgress}><div className="h-full rounded-full bg-[#087F5B] transition-[width] duration-150" style={{ width: `${uploadProgress}%` }}/></div>}
                </div>
              </div>
            </form>}

            {section === 'FOR_YOU' && <div className="mb-4 flex items-center gap-2 overflow-x-auto border-b border-[#E1E8E2] pb-2">
              <button type="button" onClick={() => setFeedMode('recent')} aria-pressed={feedMode === 'recent'} className={`border-b-2 px-3 py-2 text-sm font-bold transition ${feedMode === 'recent' ? 'border-[#087F5B] text-[#087F5B]' : 'border-transparent text-[#69766F] hover:text-[#202522]'}`}>Récents</button>
              <button type="button" onClick={() => setFeedMode('following')} aria-pressed={feedMode === 'following'} className={`border-b-2 px-3 py-2 text-sm font-bold transition ${feedMode === 'following' ? 'border-[#087F5B] text-[#087F5B]' : 'border-transparent text-[#69766F] hover:text-[#202522]'}`}>Abonnements</button>
            </div>}

            {section === 'VIDEOS' && !loading && visiblePosts.length > 0 ? <div className="mx-auto h-[min(76vh,820px)] max-w-[620px] snap-y snap-mandatory space-y-4 overflow-y-auto overscroll-contain rounded-2xl" aria-label="Fil de vidéos Campus Clips">
              {visiblePosts.map(post => <article key={post.id} className="relative flex min-h-[min(76vh,820px)] snap-start flex-col overflow-hidden rounded-2xl bg-[#111111] text-white shadow-sm">
                <div className="flex items-center gap-3 px-4 py-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#066B4D] text-sm font-bold">{post.authorAvatar ? <img src={post.authorAvatar} alt="" loading="lazy" className="h-full w-full object-cover"/> : (post.authorName || 'M').slice(0,1).toUpperCase()}</div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{post.authorName || 'Membre CampusLink'}</p>
                    <p className="truncate text-[11px] text-white/60">{post.institutionName || 'Établissement membre'} · {post.createdAt ? new Date(post.createdAt).toLocaleDateString('fr-FR') : ''}</p>
                  </div>
                  <button type="button" onClick={() => { setReportingPostId(reportingPostId === post.id ? null : post.id); setReportReason(''); }} className="flex h-10 w-10 items-center justify-center rounded-full text-white/80 hover:bg-white/10" aria-label="Signaler cette vidéo"><MoreHorizontal size={20}/></button>
                </div>
                <div className="flex min-h-0 flex-1 items-center justify-center bg-black">
                  <video className="max-h-full w-full object-contain" controls playsInline preload="metadata" src={`/api/social/videos/${encodeURIComponent(post.id)}`} aria-label={`Vidéo publiée par ${post.authorName}`}>
                    Votre navigateur ne prend pas en charge la lecture vidéo.
                  </video>
                </div>
                <div className="space-y-3 px-4 py-3">
                  {post.content && <p className="line-clamp-3 whitespace-pre-wrap text-sm leading-5">{post.content}</p>}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <button type="button" onClick={() => toggleReaction(post, 'LIKE')} disabled={reactionBusyPostId===post.id} className={`inline-flex min-h-10 items-center gap-2 text-xs font-semibold ${post.hasLiked ? 'text-[#E0B51B]' : 'text-white'}`}><Heart size={19} fill={post.hasLiked ? 'currentColor' : 'none'}/>{post.likesCount || 0}</button>
                      <button type="button" onClick={() => toggleComments(post.id)} aria-expanded={openCommentsPostId === post.id} className="inline-flex min-h-10 items-center gap-2 text-xs font-semibold text-white"><MessageCircle size={19}/>Commenter</button>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => sharePost(post)} className="inline-flex min-h-10 items-center rounded-lg px-3 text-xs font-semibold text-white hover:bg-white/10">Partager</button>
                      <a href={`/api/social/videos/${encodeURIComponent(post.id)}?download=1`} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-xs font-semibold text-white hover:bg-white/10" aria-label="Télécharger cette vidéo"><Download size={17}/> Télécharger</a>
                    </div>
                  </div>
                  {openCommentsPostId === post.id && <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg bg-white/10 p-3">
                    {commentCursorsByPost[post.id] && <button type="button" onClick={() => loadMoreComments(post.id)} disabled={commentMoreLoadingPostId===post.id} className="text-[10px] font-semibold text-white underline disabled:opacity-50">{commentMoreLoadingPostId===post.id?'Chargement…':'Commentaires précédents'}</button>}
                    {(commentsByPost[post.id] || []).length === 0 ? <p className="text-xs text-white/65">Aucun commentaire pour le moment.</p> : (commentsByPost[post.id] || []).map(comment => <div key={comment.id} className="text-xs"><span className="font-bold">{comment.authorName || 'Membre'} </span><span className="text-white/85">{comment.content}</span></div>)}
                    <form onSubmit={event => submitComment(event, post.id)} className="flex gap-2">
                      <input aria-label="Votre commentaire" value={commentDrafts[post.id] || ''} onChange={event => setCommentDrafts(previous => ({ ...previous, [post.id]: event.target.value }))} maxLength={2000} placeholder="Ajouter un commentaire…" className="min-h-9 min-w-0 flex-1 rounded-lg border-0 bg-white px-3 text-xs text-[#202522] outline-none"/>
                      <button disabled={commentSendingPostId === post.id || !(commentDrafts[post.id] || '').trim()} className="rounded-lg bg-[#087F5B] px-3 text-xs font-bold text-white disabled:opacity-50">{commentSendingPostId === post.id ? '…' : 'Envoyer'}</button>
                    </form>
                  </div>}
                  {reportingPostId === post.id && <form onSubmit={event => submitPostReport(event, post.id)} className="space-y-2 rounded-lg bg-white/10 p-3">
                    <label className="block text-xs font-semibold" htmlFor={`clip-report-${post.id}`}>Motif du signalement</label>
                    <textarea id={`clip-report-${post.id}`} value={reportReason} onChange={event => setReportReason(event.target.value)} minLength={5} maxLength={500} rows={2} required className="w-full rounded-lg bg-white p-2 text-xs text-[#202522]"/>
                    <div className="flex justify-end gap-2"><button type="button" onClick={() => setReportingPostId(null)} className="px-3 py-2 text-xs">Annuler</button><button type="submit" disabled={reportSending || reportReason.trim().length < 5} className="rounded-lg bg-[#8F3048] px-3 py-2 text-xs font-bold disabled:opacity-50">{reportSending ? 'Envoi…' : 'Signaler'}</button></div>
                  </form>}
                </div>
              </article>)}
            </div> : <div className="space-y-4">
              {loading ? <div className="rounded-2xl border border-[#E7F2EB] bg-white p-8 text-center text-sm text-[#69766F]">Chargement du fil…</div> :
                visiblePosts.length === 0 ? <div className="rounded-xl border border-dashed border-[#D6DCE4] bg-white px-6 py-12 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E7F2EB] text-[#087F5B]"><MessageSquare size={22}/></div>
                  <h2 className="mt-4 text-sm font-bold text-[#202522]">{section === 'PROFILE' ? 'Aucune publication personnelle' : section === 'VIDEOS' ? 'Aucune vidéo disponible' : 'Le fil commence ici'}</h2>
                  <p className="mx-auto mt-2 max-w-sm text-xs leading-5 text-[#69766F]">{section === 'PROFILE' ? 'Vos publications apparaîtront ici.' : section === 'VIDEOS' ? 'Les vidéos publiées par les membres actifs apparaîtront ici.' : 'Aucune publication disponible pour le moment. Les publications des membres actifs des établissements apparaîtront ici.'}</p>
                </div> :
                visiblePosts.map(post => <article key={post.id} className="overflow-hidden rounded-xl border border-[#E4E7EC] bg-white">
                  <div className="flex items-start gap-3 px-4 pt-4 sm:px-5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#D8DDE5] bg-white p-[2px]">
                      <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-white text-xs font-bold text-[#087F5B]">{post.authorAvatar ? <img src={post.authorAvatar} alt="" loading="lazy" className="h-full w-full object-cover"/> : (post.authorName || 'M').slice(0,1).toUpperCase()}</div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-bold text-[#202522]">{post.authorName || 'Membre CampusLink'}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-[#69766F]">
                        <span>{post.authorRole || 'Membre'}</span><span>·</span><span>{post.institutionName || 'Établissement membre'}</span><span>·</span><span>{post.createdAt ? new Date(post.createdAt).toLocaleDateString('fr-FR') : ''}</span>
                      </div>
                    </div>
                    <button type="button" onClick={() => setPostActionPostId(postActionPostId===post.id?null:post.id)} className="rounded-lg p-2 text-[#69766F] hover:bg-[#F4F7F4]" aria-label="Options de publication" aria-expanded={postActionPostId===post.id}><MoreHorizontal size={19}/></button>
                  </div>
                  {postActionPostId===post.id&&<div className="flex flex-wrap gap-2 border-t border-[#F0EDF5] bg-[#FCFDFC] px-4 py-2 sm:px-5"><button type="button" onClick={()=>savePostToCollection(post.id)} className="min-h-9 rounded-md border border-[#DDE5DE] px-3 text-xs font-semibold text-[#087F5F]">Enregistrer</button>
                    <button type="button" onClick={()=>sharePost(post)} className="min-h-9 rounded-md border border-[#DDE5DE] px-3 text-xs font-semibold text-[#087F5F]">Partager</button>
                    {post.authorId===user?.id&&<button type="button" onClick={()=>{setEditingPostId(post.id);setEditPostDraft(post.content);setPostActionPostId(null);}} className="min-h-9 rounded-md border border-[#DDE5DE] px-3 text-xs font-semibold text-[#087F5B]">Modifier le texte</button>}
                    {post.authorId===user?.id&&<button type="button" onClick={()=>removePost(post)} className="min-h-9 rounded-md border border-[#E8D9DC] px-3 text-xs font-semibold text-[#9A3D48]">Supprimer</button>}
                    <button type="button" onClick={()=>{setReportingPostId(post.id);setReportReason('');setPostActionPostId(null);}} className="min-h-9 rounded-md border border-[#DDE5DE] px-3 text-xs font-semibold text-[#69766F]">Signaler</button>
                  </div>}
                  {editingPostId===post.id?<div className="space-y-2 px-4 py-3 sm:px-5"><textarea aria-label="Modifier le texte de la publication" value={editPostDraft} onChange={event=>setEditPostDraft(event.target.value)} maxLength={5000} rows={4} className="w-full rounded-lg border border-[#DDE5DE] bg-white p-3 text-sm leading-6 text-[#202522] outline-none focus:border-[#087F5B]"/><div className="flex justify-end gap-2"><button type="button" onClick={()=>setEditingPostId(null)} className="min-h-9 rounded-md border border-[#DDE5DE] px-3 text-xs">Annuler</button><button type="button" onClick={()=>savePostEdit(post.id)} disabled={postSavingId===post.id} className="min-h-9 rounded-md bg-[#087F5B] px-3 text-xs font-semibold text-white disabled:opacity-50">{postSavingId===post.id?'Enregistrement…':'Enregistrer'}</button></div></div>:<p className="whitespace-pre-wrap px-4 pb-4 pt-4 text-[13px] leading-6 text-[#303530] sm:px-5">{post.content}</p>}
                  {post.mediaType === 'VIDEO' && <div className="border-y border-[#F0EDF5] bg-black">
                    <video
                      className="max-h-[560px] w-full"
                      controls
                      playsInline
                      preload="metadata"
                      src={`/api/social/videos/${encodeURIComponent(post.id)}`}
                      aria-label={`Vidéo publiée par ${post.authorName}`}
                    >
                      Votre navigateur ne prend pas en charge la lecture vidéo.
                    </video>
                    <div className="flex justify-end border-t border-white/10 px-4 py-2">
                      <a
                        href={`/api/social/videos/${encodeURIComponent(post.id)}?download=1`}
                        className="inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-xs font-semibold text-white/90 hover:bg-white/10"
                        aria-label="Télécharger cette vidéo"
                      >
                        <Download size={15}/> Télécharger
                      </a>
                    </div>
                  </div>}
                  {post.mediaType === 'PHOTO' && <div className="border-y border-[#F0EDF5] bg-[#F8FAF8]"><img src={`/api/social/photos/${encodeURIComponent(post.id)}`} alt={post.content ? `Photo publiée par ${post.authorName}` : 'Photo publiée sur CampusLink'} loading="lazy" className="max-h-[620px] w-full object-contain"/></div>}
                  {post.poll && <section className="mx-4 mb-4 rounded-lg border border-[#E1E8E2] bg-[#FCFDFC] p-4 sm:mx-5" aria-label="Sondage">
                    <h3 className="text-sm font-bold leading-5 text-[#202522]">{post.poll.question}</h3>
                    <div className="mt-3 space-y-2">
                      {post.poll.options.map(option => {
                        const voted = post.poll?.myOptionId === option.id;
                        const percent = post.poll?.totalVotes ? Math.round(option.votesCount / post.poll.totalVotes * 100) : 0;
                        const closed = !!post.poll?.endsAt && new Date(post.poll.endsAt).getTime() <= Date.now();
                        return <button key={option.id} type="button" onClick={() => votePoll(post, option.id)} disabled={closed || pollVotingPostId===post.id} className={`relative flex min-h-10 w-full items-center justify-between gap-3 overflow-hidden rounded-md border px-3 py-2 text-left text-xs ${voted?'border-[#087F5B] bg-[#E7F2EB] text-[#066B4D]':'border-[#DDE5DE] bg-white text-[#303530]'} disabled:cursor-default`}>
                          <span className="absolute inset-y-0 left-0 bg-[#E7F2EB]" style={{width:`${percent}%`}}/>
                          <span className="relative z-10 font-semibold">{option.label}</span><span className="relative z-10 tabular-nums">{post.poll?.totalVotes ? `${percent}% · ${option.votesCount}` : 'Voter'}</span>
                        </button>;
                      })}
                    </div>
                    <div className="mt-3 flex items-center justify-between text-[10px] text-[#69766F]"><span>{post.poll.totalVotes} vote(s)</span><span>{post.poll.endsAt ? (new Date(post.poll.endsAt).getTime() <= Date.now() ? 'Sondage terminé' : `Clôture le ${new Date(post.poll.endsAt).toLocaleDateString('fr-FR')}`) : 'Sans date de clôture'}</span></div>
                  </section>}
                  <div className="flex items-center justify-between border-t border-[#F0EDF5] px-4 py-3 text-[11px] text-[#69766F] sm:px-5">
                    <span>{post.likesCount || 0} réactions · {post.commentsCount || 0} commentaire(s)</span><span>Publication institutionnelle</span>
                  </div>
                  <div className="grid grid-cols-2 border-t border-[#F0EDF5] px-2 py-1 sm:grid-cols-4">
                    {([['LIKE','J’aime'],['LOVE','J’adore'],['APPLAUD','Bravo']] as const).map(([type,label])=><button key={type} type="button" onClick={()=>toggleReaction(post,type)} disabled={reactionBusyPostId===post.id} aria-pressed={post.myReaction===type} className={`flex min-h-10 items-center justify-center rounded-lg text-xs font-semibold transition hover:bg-[#FCFDFC] ${post.myReaction===type?'text-[#087F5B]':'text-[#69766F]'}`}>{label} <span className="ml-1 tabular-nums">{post.reactionCounts?.[type] || 0}</span></button>)}
                    <button onClick={() => toggleComments(post.id)} aria-expanded={openCommentsPostId === post.id} className="flex min-h-10 items-center justify-center gap-2 rounded-lg text-xs font-semibold text-[#69766F] transition hover:bg-[#FCFDFC]"><MessageCircle size={16}/>Commenter</button>
                  </div>
                  {reportingPostId === post.id && <form onSubmit={event => submitPostReport(event, post.id)} className="space-y-3 border-t border-[#F0EDF5] bg-[#FFFCFC] px-4 py-4 sm:px-5">
                    <label className="block text-xs font-semibold text-[#303530]" htmlFor={`report-${post.id}`}>Pourquoi signalez-vous cette publication ?</label>
                    <textarea id={`report-${post.id}`} value={reportReason} onChange={event => setReportReason(event.target.value)} minLength={5} maxLength={500} rows={3} required placeholder="Décrivez le problème de manière précise…" className="w-full rounded-lg border border-[#E4DDE1] bg-white p-3 text-xs leading-5 outline-none focus:border-[#B64A65]"/>
                    <div className="flex justify-end gap-2"><button type="button" onClick={() => setReportingPostId(null)} className="min-h-9 rounded-lg border border-[#E0E3E9] px-3 text-xs font-semibold text-[#626879]">Annuler</button><button type="submit" disabled={reportSending || reportReason.trim().length < 5} className="min-h-9 rounded-lg bg-[#8F3048] px-3 text-xs font-semibold text-white disabled:opacity-50">{reportSending ? 'Envoi…' : 'Envoyer le signalement'}</button></div>
                  </form>}
                  {openCommentsPostId === post.id && <div className="space-y-3 border-t border-[#F0EDF5] bg-[#FCFDFC] px-4 py-4 sm:px-5">
                    {commentCursorsByPost[post.id] && <button type="button" onClick={() => loadMoreComments(post.id)} disabled={commentMoreLoadingPostId===post.id} className="text-[11px] font-semibold text-[#087F5B] disabled:opacity-50">{commentMoreLoadingPostId===post.id?'Chargement…':'Afficher les commentaires précédents'}</button>}
                    {(commentsByPost[post.id] || []).length === 0 ? <p className="text-xs text-[#69766F]">Aucun commentaire pour le moment.</p> : (commentsByPost[post.id] || []).map(comment => <div key={comment.id} className="flex gap-2.5">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E7F2EB] text-[10px] font-bold text-[#087F5B]">{comment.authorAvatar ? <img src={comment.authorAvatar} alt="" loading="lazy" className="h-full w-full object-cover"/> : (comment.authorName || 'M').slice(0,1).toUpperCase()}</div>
                      <div className="min-w-0 flex-1 rounded-xl bg-white px-3 py-2">
                        <p className="text-[11px] font-bold text-[#303530]">{comment.authorName || 'Membre'}</p>
                        <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[#58645C]">{comment.content}</p>
                      </div>
                    </div>)}
                    <form onSubmit={event => submitComment(event, post.id)} className="flex gap-2">
                      <input value={commentDrafts[post.id] || ''} onChange={event => setCommentDrafts(previous => ({ ...previous, [post.id]: event.target.value }))} maxLength={2000} placeholder="Écrire un commentaire…" className="min-h-10 min-w-0 flex-1 rounded-xl border border-[#E7F2EB] bg-white px-3 text-xs outline-none focus:border-[#087F5B]"/>
                      <button disabled={commentSendingPostId === post.id || !(commentDrafts[post.id] || '').trim()} className="rounded-xl bg-[#087F5B] px-3 text-xs font-bold text-white disabled:opacity-50">{commentSendingPostId === post.id ? '…' : 'Envoyer'}</button>
                    </form>
                  </div>}
                </article>)}
              {postsHasMore && <div className="flex justify-center py-3"><button type="button" onClick={loadMorePosts} disabled={postsMoreLoading} className="min-h-10 rounded-lg border border-[#DDE5DE] bg-white px-5 text-xs font-semibold text-[#087F5B] disabled:opacity-50">{postsMoreLoading ? 'Chargement…' : 'Charger plus de publications'}</button></div>}
            </div>}
          </> : section === 'EVENTS' ? <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E7EC] pb-4">
              <div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#087F5B]">Calendrier CampusLink</p><h2 className="mt-1 text-lg font-extrabold text-[#202522]">Les événements des communautés</h2><p className="mt-1 text-xs text-[#69766F]">Les événements publics et ceux des communautés que vous avez rejointes.</p></div>
              <div className="flex items-center gap-2"><button type="button" onClick={()=>changeEventsMonth(-1)} className="flex h-9 w-9 items-center justify-center border border-[#D7E6DB] text-[#066B4D]" aria-label="Mois précédent"><ChevronLeft size={17}/></button><span className="min-w-[145px] text-center text-sm font-bold capitalize text-[#202522]">{eventsMonth.toLocaleDateString('fr-FR',{month:'long',year:'numeric'})}</span><button type="button" onClick={()=>changeEventsMonth(1)} className="flex h-9 w-9 items-center justify-center border border-[#D7E6DB] text-[#066B4D]" aria-label="Mois suivant"><ChevronRight size={17}/></button></div>
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(280px,.8fr)]">
              <section className="border border-[#E4E7EC] bg-white p-3 sm:p-4">
                <div className="grid grid-cols-7 gap-1 text-center">{['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].map(day=><span key={day} className="py-2 text-[10px] font-bold uppercase text-[#69766F]">{day}</span>)}</div>
                <div className="grid grid-cols-7 gap-1">{calendarDays.map(day=>{const key=campusDateKey(day);const inMonth=day.getMonth()===eventsMonth.getMonth();const countForDay=(eventsByDate[key]||[]).length;const active=selectedEventDate===key;return <button key={key} type="button" onClick={()=>setSelectedEventDate(key)} aria-label={`${day.toLocaleDateString('fr-FR')} : ${countForDay} événement(s)`} aria-pressed={active} className={`relative flex min-h-[54px] flex-col items-center justify-center border text-xs ${active?'border-[#087F5B] bg-[#E7F2EB] text-[#066B4D]':inMonth?'border-[#EEF1EE] text-[#202522]':'border-transparent text-[#B0B8B1]'}`}><span className="font-semibold">{day.getDate()}</span>{countForDay>0&&<span className="mt-1 h-1.5 min-w-1.5 rounded-full bg-[#D9A900]"/>}</button>})}</div>
                {eventsLoading&&<p className="mt-3 text-center text-[11px] text-[#69766F]">Chargement du calendrier…</p>}
                {!eventsLoading&&campusEvents.length===0&&<p className="mt-3 border-t border-[#EEF1EE] pt-3 text-center text-[11px] text-[#69766F]">Aucun événement enregistré pour ce mois.</p>}
                {eventsHasMore&&<button type="button" onClick={()=>loadCampusEvents(true)} disabled={eventsMoreLoading} className="mt-3 min-h-9 w-full border border-[#D7E6DB] text-[11px] font-semibold text-[#066B4D] disabled:opacity-50">{eventsMoreLoading?'Chargement…':'Afficher plus d’événements'}</button>}
              </section>
              <section className="border border-[#E4E7EC] bg-white p-4">
                <div className="border-b border-[#EEF1EE] pb-3"><p className="text-[10px] font-bold uppercase tracking-wide text-[#087F5B]">Agenda du jour</p><h3 className="mt-1 text-sm font-extrabold text-[#202522]">{new Date(`${selectedEventDate}T12:00:00`).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</h3></div>
                {selectedDayEvents.length===0?<p className="py-8 text-center text-xs text-[#69766F]">Aucun événement à cette date.</p>:<div className="divide-y divide-[#EEF1EE]">{selectedDayEvents.map((item:any)=><article key={item.id} className="py-3"><p className="text-sm font-bold text-[#202522]">{item.title}</p><p className="mt-1 text-[10px] text-[#69766F]">{new Date(item.startsAt).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit',timeZone:item.timezone})} · {item.groupName} · {item.organizationName}</p>{item.location&&<p className="mt-1 text-xs text-[#4B554E]">{item.location}</p>}{item.description&&<p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[#58645C]">{item.description}</p>}{item.canRSVP?<div className="mt-3 flex flex-wrap gap-2">{(['GOING','INTERESTED','NOT_GOING'] as const).map(status=><button key={status} type="button" onClick={()=>respondToCampusEvent(item,status)} className={`min-h-8 border px-2 text-[10px] font-semibold ${item.myRsvp===status?'border-[#087F5B] bg-[#E7F2EB] text-[#066B4D]':'border-[#D7E6DB] text-[#69766F]'}`}>{status==='GOING'?'J’y vais':status==='INTERESTED'?'Intéressé':'Absent'} · {item.rsvpCounts?.[status]||0}</button>)}</div>:<p className="mt-2 text-[10px] text-[#69766F]">Rejoignez la communauté pour vous inscrire.</p>}</article>)}</div>}
              </section>
            </div>
            <section className="border border-[#E4E7EC] bg-white p-4 sm:p-5"><div className="mb-4"><h3 className="text-sm font-extrabold text-[#202522]">Créer un événement</h3><p className="mt-1 text-xs text-[#69766F]">La création reste liée à une communauté dont vous êtes membre ou responsable.</p></div>
              <form onSubmit={createCampusEvent} className="grid gap-3 sm:grid-cols-2">
                <label className="text-[11px] font-semibold text-[#58645C] sm:col-span-2">Communauté<select aria-label="Communauté organisatrice" required value={globalEventGroupId} onChange={event=>setGlobalEventGroupId(event.target.value)} className="mt-1 min-h-10 w-full border border-[#DDE2E8] bg-white px-3 text-xs"><option value="">Choisir une communauté</option>{groupsList.filter(group=>group.isMember).map(group=><option key={group.id} value={group.id}>{group.name}</option>)}</select></label>
                <input aria-label="Titre de l’événement" required minLength={3} maxLength={120} value={globalEventDraft.title} onChange={event=>setGlobalEventDraft(p=>({...p,title:event.target.value}))} placeholder="Titre de l’événement" className="min-h-10 border border-[#DDE2E8] px-3 text-xs"/>
                <input aria-label="Lieu de l’événement" maxLength={240} value={globalEventDraft.location} onChange={event=>setGlobalEventDraft(p=>({...p,location:event.target.value}))} placeholder="Lieu (facultatif)" className="min-h-10 border border-[#DDE2E8] px-3 text-xs"/>
                <textarea aria-label="Description de l’événement" maxLength={2000} value={globalEventDraft.description} onChange={event=>setGlobalEventDraft(p=>({...p,description:event.target.value}))} placeholder="Description (facultative)" className="min-h-20 border border-[#DDE2E8] p-3 text-xs sm:col-span-2"/>
                <label className="text-[10px] text-[#69766F]">Début<input aria-label="Début de l’événement" type="datetime-local" required value={globalEventDraft.startsAt} onChange={event=>setGlobalEventDraft(p=>({...p,startsAt:event.target.value}))} className="mt-1 min-h-10 w-full border border-[#DDE2E8] px-2 text-xs"/></label>
                <label className="text-[10px] text-[#69766F]">Fin<input aria-label="Fin de l’événement" type="datetime-local" required value={globalEventDraft.endsAt} onChange={event=>setGlobalEventDraft(p=>({...p,endsAt:event.target.value}))} className="mt-1 min-h-10 w-full border border-[#DDE2E8] px-2 text-xs"/></label>
                <button type="submit" disabled={globalEventCreating||!globalEventGroupId||globalEventDraft.title.trim().length<3||!globalEventDraft.startsAt||!globalEventDraft.endsAt} className="min-h-10 bg-[#087F5B] px-4 text-xs font-bold text-white disabled:opacity-40 sm:col-span-2">{globalEventCreating?'Création…':'Ajouter au calendrier'}</button>
              </form>
              {!groupsList.some(group=>group.isMember)&&<p className="mt-3 text-[11px] text-[#69766F]">Rejoignez une communauté pour pouvoir y créer un événement.</p>}
            </section>
          </section> : section === 'STORIES' ? <CampusLinkStories /> : section === 'CREATE' ? <section className="mx-auto max-w-2xl space-y-4">
            <div className="border-b border-[#E4E7EC] pb-4">
              <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#087F5B]">CampusLink Studio</p>
              <h2 className="mt-1 text-lg font-bold text-[#202522]">Créer une publication</h2>
              <p className="mt-1 text-sm leading-6 text-[#69766F]">Préparez un texte, une photo, une vidéo ou un sondage avant de le partager avec votre communauté scolaire.</p>
            </div>
            <section className="border border-[#E4E7EC] bg-white p-4 sm:p-5">
              <h3 className="text-sm font-bold text-[#202522]">Bibliothèque de brouillons</h3>
              <p className="mt-1 text-xs leading-5 text-[#69766F]">Enregistrez plusieurs versions et retrouvez-les sur vos appareils. Les fichiers photo et vidéo devront être ajoutés de nouveau avant publication.</p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input aria-label="Nom du brouillon" value={studioDraftTitle} onChange={event=>setStudioDraftTitle(event.target.value)} maxLength={80} placeholder="Nom du brouillon" className="min-h-10 min-w-0 flex-1 border border-[#DDE2E8] px-3 text-xs outline-none focus:border-[#087F5B]"/>
                <button type="button" onClick={saveStudioDraftToLibrary} disabled={studioDraftSaving||!studioDraftTitle.trim()||!draft.trim()} className="min-h-10 bg-[#087F5B] px-4 text-xs font-bold text-white disabled:opacity-40">{studioDraftSaving?'Enregistrement…':'Enregistrer le brouillon'}</button>
              </div>
              {studioSavedDraftsLoading ? <p className="mt-3 text-xs text-[#69766F]">Chargement de la bibliothèque…</p> :
                studioSavedDrafts.length===0 ? <p className="mt-3 text-xs text-[#69766F]">Aucun brouillon enregistré.</p> :
                <div className="mt-3 divide-y divide-[#E7F2EB]">{studioSavedDrafts.map(saved=><div key={saved.id} className="flex flex-wrap items-center gap-3 py-3">
                  {renamingStudioDraftId === saved.id ? <div className="flex min-w-0 flex-1 flex-wrap gap-2">
                    <input aria-label="Nouveau titre du brouillon" autoFocus value={renamingStudioDraftTitle} onChange={event=>setRenamingStudioDraftTitle(event.target.value)} maxLength={80} className="min-h-9 min-w-0 flex-1 border border-[#D7E6DB] px-2 text-xs"/>
                    <button type="button" onClick={()=>saveStudioDraftRename(saved.id)} className="min-h-9 bg-[#087F5B] px-3 text-[10px] font-semibold text-white">Enregistrer</button>
                    <button type="button" onClick={()=>setRenamingStudioDraftId(null)} className="min-h-9 border border-[#D7E6DB] px-3 text-[10px] font-semibold text-[#69766F]">Annuler</button>
                  </div> : <>
                    <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-[#202522]">{saved.title}</p><p className="mt-1 text-[10px] text-[#69766F]">{saved.mediaKind==='VIDEO'?'Vidéo':saved.mediaKind==='PHOTO'?'Photo':'Texte'} · Modifié le {new Date(saved.updatedAt).toLocaleDateString('fr-FR')}</p></div>
                    <button type="button" onClick={()=>resumeStudioSavedDraft(saved)} className="min-h-9 border border-[#D7E6DB] px-3 text-[10px] font-semibold text-[#066B4D]">Reprendre</button>
                    <button type="button" onClick={()=>beginRenameStudioDraft(saved)} className="min-h-9 border border-[#D7E6DB] px-3 text-[10px] font-semibold text-[#066B4D]">Renommer</button>
                    <button type="button" onClick={()=>deleteStudioSavedDraft(saved.id)} className="min-h-9 px-2 text-[10px] font-semibold text-[#9A3D48]">Supprimer</button>
                  </>}
                </div>)}</div>}
            </section>
            <form onSubmit={publish} className="space-y-4 border border-[#E4E7EC] bg-white p-4 sm:p-6">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#E7F2EB] text-sm font-bold text-[#066B4D]">{(user?.name || 'M').slice(0,1).toUpperCase()}</div>
                <div className="min-w-0"><p className="truncate text-sm font-semibold text-[#202522]">{user?.name || 'Votre profil'}</p><p className="text-xs text-[#69766F]">{organization?.name || 'Établissement vérifié'}</p></div>
              </div>
              <textarea aria-label="Texte de la publication" value={draft} onChange={event => setDraft(event.target.value)} maxLength={5000} rows={6} placeholder="Écrivez une légende pour accompagner votre publication…" className="min-h-[130px] w-full resize-y border border-[#DDE2E8] bg-[#FCFDFC] p-4 text-sm leading-6 text-[#202522] outline-none focus:border-[#087F5B]"/>
              <div className="flex flex-wrap gap-2">
                {([['TEXT','Texte'],['PHOTO','Photo'],['VIDEO','Vidéo'],['POLL','Sondage']] as const).map(([kind,label])=><button key={kind} type="button" onClick={()=>setPostKind(kind)} aria-pressed={postKind===kind} className={`min-h-9 border px-3 text-xs font-semibold ${postKind===kind?'border-[#087F5B] bg-[#E7F2EB] text-[#066B4D]':'border-[#E1E8E2] text-[#69766F]'}`}>{label}</button>)}
              </div>
              {postKind === 'PHOTO' && <div className="space-y-2">
                <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 border border-[#E1E8E2] px-3 text-xs font-semibold text-[#087F5F]"><ImagePlus size={16}/>Choisir une photo<input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" className="sr-only" onChange={event=>{selectPhotoFile(event.target.files?.[0]||null);event.target.value='';}}/></label>
                {photoFile&&<div className="flex items-center gap-3"><img src={photoPreviewUrl} alt="Aperçu de la photo" className="h-24 w-24 border border-[#E1E8E2] object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-[#202522]">{photoFile.name}</p><p className="text-[11px] text-[#69766F]">{formatVideoSize(photoFile.size)} · 10 Mo maximum</p></div><button type="button" onClick={()=>selectPhotoFile(null)} className="text-xs text-[#9A3D48]">Retirer</button></div>}
              </div>}
              {postKind === 'VIDEO' && <>
                <CampusLinkVideoEditor onVideoReady={selectVideoFile}/>
                {videoFile&&videoPreviewUrl&&<div className="overflow-hidden border border-[#E1E8E2] bg-[#111111]"><video src={videoPreviewUrl} controls playsInline preload="metadata" className="max-h-[420px] w-full bg-black"/><div className="bg-white px-3 py-3"><p className="truncate text-xs font-semibold text-[#202522]">Montage prêt : {videoFile.name}</p><p className="mt-1 text-[11px] text-[#69766F]">{formatVideoSize(videoFile.size)} · Vérifiez le résultat avant publication.</p></div></div>}
              </>}
              {postKind === 'POLL' && <div className="space-y-2 border border-[#E1E8E2] p-3">
                <input value={pollQuestion} onChange={event=>setPollQuestion(event.target.value)} maxLength={240} placeholder="Question du sondage" className="min-h-10 w-full border border-[#E1E8E2] px-3 text-sm outline-none focus:border-[#087F5B]"/>
                {pollOptions.map((option,index)=><div key={index} className="flex gap-2"><input value={option} onChange={event=>setPollOptions(previous=>previous.map((value,i)=>i===index?event.target.value:value))} maxLength={80} placeholder={`Choix ${index+1}`} className="min-h-10 min-w-0 flex-1 border border-[#E1E8E2] px-3 text-xs outline-none focus:border-[#087F5B]"/>{pollOptions.length>2&&<button type="button" onClick={()=>setPollOptions(previous=>previous.filter((_,i)=>i!==index))} className="px-2 text-xs text-[#9A3D48]">Retirer</button>}</div>)}
                {pollOptions.length<6&&<button type="button" onClick={()=>setPollOptions(previous=>[...previous,''])} className="text-xs font-semibold text-[#087F5B]">+ Ajouter un choix</button>}
                <label className="block text-xs text-[#69766F]">Date de clôture facultative<input type="datetime-local" value={pollEndsAt} onChange={event=>setPollEndsAt(event.target.value)} className="mt-1 block min-h-10 w-full border border-[#E1E8E2] px-3 text-xs text-[#202522]"/></label>
              </div>}
              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#EEF0F3] pt-4">
                <button type="submit" disabled={posting||(postKind==='TEXT'&&!draft.trim())||(postKind==='PHOTO'&&!photoFile)||(postKind==='VIDEO'&&!videoFile)||(postKind==='POLL'&&(pollQuestion.trim().length<5||pollOptions.filter(value=>value.trim()).length<2))} className="inline-flex min-h-11 items-center gap-2 bg-[#066B4D] px-5 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"><Send size={14}/>{posting?'Envoi en cours…':'Publier'}</button>
              </div>
              {postKind==='VIDEO'&&videoFile&&posting&&<div className="h-1.5 overflow-hidden bg-[#E7F2EB]" role="progressbar" aria-label="Progression du téléversement vidéo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadProgress}><div className="h-full bg-[#087F5B] transition-[width] duration-150" style={{width:`${uploadProgress}%`}}/></div>}
            </form>
          </section> : section === 'EXPLORE' ? <section className="space-y-4">
            <div className="border border-[#E1E8E2] bg-white p-4 sm:p-5">
              <label htmlFor="campuslink-discover-search" className="block text-xs font-semibold text-[#303530]">Rechercher des personnes, publications, vidéos, communautés et hashtags</label>
              <div className="mt-2 flex gap-2">
                <input id="campuslink-discover-search" value={discoverQuery} onChange={event=>setDiscoverQuery(event.target.value)} onKeyDown={event=>{if(event.key==="Enter")loadDiscover(discoverQuery);}} placeholder="Sujet, mot-clé ou #hashtag…" className="min-h-11 min-w-0 flex-1 border border-[#DDE2E8] bg-[#FCFDFC] px-3 text-sm outline-none focus:border-[#087F5B]"/>
                <button type="button" onClick={()=>loadDiscover(discoverQuery)} disabled={discoverLoading||discoverQuery.trim().length===1} className="min-h-11 bg-[#066B4D] px-4 text-xs font-bold text-white disabled:opacity-50">Explorer</button></div><div className="mt-3 flex flex-wrap gap-2">{([{value:'ALL',label:'Tout'},{value:'PEOPLE',label:'Personnes'},{value:'POSTS',label:'Publications'},{value:'VIDEOS',label:'Clips'},{value:'COMMUNITIES',label:'Communautés'},{value:'SCHOOLS',label:'Établissements'},{value:'EVENTS',label:'Événements'},{value:'HASHTAGS',label:'Hashtags'}] as const).map(item=><button key={item.value} type="button" onClick={()=>{setDiscoverKind(item.value);loadDiscover(discoverQuery,false,item.value);}} className={discoverKind===item.value?"min-h-9 bg-[#066B4D] px-3 text-xs font-semibold text-white":"min-h-9 border border-[#D7E6DB] px-3 text-xs font-semibold text-[#066B4D]"}>{item.label}</button>)}</div>
              {discoverCommunities.length>0&&<div className="mt-4 rounded-xl border border-[#E4E7EC] bg-white p-4"><h3 className="text-xs font-bold text-[#202522]">Communautés correspondantes</h3><div className="mt-2 divide-y divide-[#E7F2EB]">{discoverCommunities.map(group=><button key={group.id} type="button" onClick={()=>{setSection('GROUPS');openGroupDetails(group);}} className="block w-full py-3 text-left"><span className="block text-xs font-semibold text-[#066B4D]">{group.name}</span><span className="mt-1 block text-[10px] text-[#69766F]">{group.institution} · {group.visibility==='PUBLIC'?'Publique':'Privée'}</span><span className="mt-1 block text-xs text-[#535A68]">{group.description||'Communauté School Haïti.'}</span></button>)}</div></div>}
              {discoverSchools.length>0&&<div className="mt-4 rounded-xl border border-[#E4E7EC] bg-white p-4"><h3 className="text-xs font-bold text-[#202522]">Établissements</h3>{discoverSchools.map(school=><div key={school.id} className="border-t border-[#E7F2EB] py-3"><p className="text-xs font-semibold text-[#066B4D]">{school.name}</p>{school.address&&<p className="mt-1 text-[10px] text-[#69766F]">{school.address}</p>}</div>)}</div>}
              {discoverEvents.length>0&&<div className="mt-4 rounded-xl border border-[#E4E7EC] bg-white p-4"><h3 className="text-xs font-bold text-[#202522]">Événements à venir</h3>{discoverEvents.map(event=><button key={event.id} type="button" onClick={()=>{setSection('GROUPS');openGroupDetails({id:event.groupId} as any);}} className="block w-full border-t border-[#E7F2EB] py-3 text-left"><span className="block text-xs font-semibold text-[#066B4D]">{event.title}</span><span className="mt-1 block text-[10px] text-[#69766F]">{event.groupName} · {event.institution} · {new Date(event.startsAt).toLocaleString('fr-FR')}</span><span className="mt-1 block text-xs text-[#535A68]">{event.location||event.description||'Événement CampusLink'}</span></button>)}</div>}
              {discoverHashtags.length>0&&<div className="mt-3 flex flex-wrap gap-2">{discoverHashtags.map((tag:any)=><button key={tag.tag} type="button" onClick={()=>{setDiscoverQuery(tag.tag);setDiscoverKind('POSTS');loadDiscover(tag.tag,false,'POSTS');}} className="border border-[#D7E6DB] bg-[#F6FAF7] px-3 py-2 text-xs font-semibold text-[#066B4D]">{tag.tag} <span className="ml-1 text-[#69766F]">{tag.count}</span></button>)}</div>}
              {discoverRecommended.length>0&&<div className="mt-4 border-t border-[#E7F2EB] pt-3"><h3 className="text-xs font-bold text-[#202522]">Publications les plus engagées récemment</h3><div className="mt-2 divide-y divide-[#E7F2EB]">{discoverRecommended.map((item:any)=><article key={item.id} className="py-3"><p className="text-[11px] font-semibold text-[#066B4D]">{item.authorName} · {item.institution}</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#303530]">{item.content}</p>{item.mediaType==='VIDEO'&&<video controls playsInline preload="metadata" src={`/api/social/videos/${encodeURIComponent(item.id)}`} className="mt-2 max-h-64 w-full"/>}{item.mediaType==='PHOTO'&&<img src={`/api/social/photos/${encodeURIComponent(item.id)}`} alt="Photo de publication" loading="lazy" className="mt-2 max-h-64 w-full object-contain"/>}</article>)}</div></div>}
              {discoverLoading?<p className="mt-3 text-xs text-[#69766F]">Recherche en cours…</p>:discoverResults.length>0?<div className="mt-3 divide-y divide-[#E7F2EB]">{discoverResults.map((item:any)=><article key={item.id} className="py-3"><button type="button" onClick={()=>openPublicProfile({id:item.authorId,name:item.authorName})} className="text-left text-[11px] font-semibold text-[#066B4D]">{item.authorName} · {item.institution}</button><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#303530]">{item.content}</p>{item.mediaType==='VIDEO'&&<video controls playsInline preload="metadata" src={`/api/social/videos/${encodeURIComponent(item.id)}`} className="mt-2 max-h-64 w-full"/>}{item.mediaType==='PHOTO'&&<img src={`/api/social/photos/${encodeURIComponent(item.id)}`} alt="Photo publiée" loading="lazy" className="mt-2 max-h-64 w-full object-contain"/>}<p className="mt-1 text-[10px] text-[#69766F]">{item.createdAt?new Date(item.createdAt).toLocaleDateString("fr-FR"):""}</p></article>)}</div>:<p className="mt-3 text-xs text-[#69766F]">{discoverKind==='PEOPLE'?'Aucun membre correspondant.':discoverKind==='COMMUNITIES'?'Aucune communauté correspondante.':discoverKind==='SCHOOLS'?'Aucun établissement correspondant.':discoverKind==='EVENTS'?'Aucun événement correspondant.':discoverKind==='HASHTAGS'?'Aucun hashtag correspondant.':(discoverPeople.length||discoverCommunities.length||discoverSchools.length||discoverEvents.length)?'Aucun résultat de publication pour cette recherche.':'Aucune publication correspondante pour le moment.'}</p>}
              {discoverHasMore&&<div className="mt-3 flex justify-center"><button type="button" onClick={()=>loadDiscover(discoverQuery,true)} disabled={discoverMoreLoading} className="min-h-10 border border-[#D7E6DB] px-4 text-xs font-semibold text-[#066B4D] disabled:opacity-50">{discoverMoreLoading?'Chargement…':'Charger plus de publications'}</button></div>}
            </div>
            <div className="rounded-xl border border-[#E4E7EC] bg-white p-4 sm:p-5">
              <label className="block text-xs font-semibold text-[#303530]" htmlFor="campuslink-people-search">Découvrir les membres</label>
              <div className="mt-2 flex gap-2">
                <input id="campuslink-people-search" value={peopleQuery} onChange={event => setPeopleQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') loadPeople(peopleQuery); }} placeholder="Nom ou établissement…" className="min-h-11 min-w-0 flex-1 rounded-lg border border-[#DDE2E8] bg-[#F8F9FB] px-3 text-sm outline-none focus:border-[#087F5B]" />
                <button type="button" onClick={() => loadPeople(peopleQuery)} disabled={peopleLoading || peopleQuery.trim().length === 1} className="min-h-11 rounded-lg bg-[#066B4D] px-4 text-xs font-bold text-white disabled:opacity-50">Rechercher</button>
              </div>
              <p className="mt-2 text-[11px] text-[#777C87]">Annuaire réservé aux membres actifs des établissements School Haïti.</p>
            </div>
            {peopleLoading ? <div className="rounded-xl border border-[#E4E7EC] bg-white p-8 text-center text-sm text-[#777C87]">Chargement des membres…</div> :
              people.length === 0 ? <div className="rounded-xl border border-dashed border-[#D6DCE4] bg-white px-6 py-12 text-center"><Users size={24} className="mx-auto text-[#087F5B]"/><h2 className="mt-3 text-sm font-bold text-[#202522]">Aucun membre trouvé</h2><p className="mt-2 text-xs text-[#777C87]">Essayez un autre nom ou établissement.</p></div> :
              <div className="grid gap-3 sm:grid-cols-2">{people.map(person => <article key={person.id} className="rounded-xl border border-[#E4E7EC] bg-white p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E7F2EB] text-sm font-bold text-[#066B4D]">{person.avatarUrl ? <img src={person.avatarUrl} alt="" className="h-full w-full object-cover"/> : (person.name || 'M').slice(0,1).toUpperCase()}</div>
                  <div className="min-w-0 flex-1"><h2 className="truncate text-sm font-bold text-[#202522]">{person.name}</h2><p className="mt-1 truncate text-[11px] text-[#777C87]">{person.role || 'Membre'} · {person.institution}</p><p className="mt-2 line-clamp-2 text-xs leading-5 text-[#5E6370]">{person.bio || 'Membre de la communauté School Haïti.'}</p></div>
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#EEF0F3] pt-3"><span className="text-[11px] text-[#777C87]">{person.followerCount} abonné(s)</span><div className="flex items-center gap-2"><button type="button" onClick={() => blockMember(person)} disabled={blockedActionId === person.id} title="Bloquer ce membre" aria-label={`Bloquer ${person.name}`} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[#E5D7D7] px-3 text-xs font-semibold text-[#9A3D48] disabled:opacity-50"><Ban size={14}/>{blockedActionId === person.id ? '…' : 'Bloquer'}</button><button type="button" onClick={() => toggleFollow(person)} disabled={followActionId === person.id} className={`inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-xs font-semibold ${person.isFollowing ? 'border border-[#D8DCE4] bg-white text-[#414656]' : 'bg-[#066B4D] text-white'} disabled:opacity-50`}>{person.isFollowing ? <UserCheck size={14}/> : <UserPlus size={14}/>}{followActionId === person.id ? '…' : person.isFollowing ? 'Abonné' : 'Suivre'}</button></div></div>
              </article>)}</div>}
            {discoverPeople.length>0&&<div className="rounded-xl border border-[#E4E7EC] bg-white p-4">
              <h3 className="text-sm font-bold text-[#202522]">Membres correspondants</h3>
              <div className="mt-3 divide-y divide-[#E7F2EB]">{discoverPeople.map(person=><div key={person.id} className="flex items-center gap-3 py-3">
                <button type="button" onClick={()=>openPublicProfile(person)} className="flex min-w-0 flex-1 items-center gap-3 text-left"><span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E7F2EB] text-sm font-bold text-[#066B4D]">{person.avatarUrl?<img src={person.avatarUrl} alt="" className="h-full w-full object-cover"/>:(person.name||'M').slice(0,1).toUpperCase()}</span><span className="min-w-0"><span className="block truncate text-xs font-semibold text-[#202522]">{person.name}</span><span className="mt-1 block truncate text-[10px] text-[#69766F]">{person.role||'Membre'} · {person.institution}</span></span></button>
                <button type="button" onClick={()=>toggleFollow(person)} disabled={followActionId===person.id} className={person.isFollowing?"min-h-9 border border-[#D7E6DB] px-3 text-xs font-semibold text-[#066B4D]":"min-h-9 bg-[#066B4D] px-3 text-xs font-semibold text-white"}>{followActionId===person.id?'…':person.isFollowing?'Abonné':'Suivre'}</button>
              </div>)}</div>
            </div>}
            {publicProfileId&&<div className="rounded-xl border border-[#D7E6DB] bg-white p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3 border-b border-[#E7F2EB] pb-3"><h3 className="text-sm font-bold text-[#202522]">Profil du membre</h3><button type="button" onClick={()=>{setPublicProfileId(null);setPublicProfileData(null);setPublicProfilePosts([]);setPublicProfileCollections([]);setSelectedPublicCollectionId(null);setPublicCollectionItems([]);setSelectedRelation('');}} className="text-xs font-semibold text-[#69766F]">Fermer</button></div>
              {publicProfileLoading&&!publicProfileData?<p className="py-8 text-center text-xs text-[#69766F]">Chargement du profil…</p>:publicProfileData&&<>
                <div className="flex items-center gap-3 pt-4"><span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E7F2EB] text-xl font-bold text-[#066B4D]">{publicProfileData.avatarUrl?<img src={publicProfileData.avatarUrl} alt="" className="h-full w-full object-cover"/>:(publicProfileData.name||'M').slice(0,1).toUpperCase()}</span><div className="min-w-0 flex-1"><h4 className="truncate text-base font-bold text-[#202522]">{publicProfileData.name}</h4><p className="mt-1 text-[11px] text-[#69766F]">{publicProfileData.role||'Membre'} · {publicProfileData.institution}</p></div>{!publicProfileData.isOwnProfile&&<button type="button" onClick={()=>toggleFollow(publicProfileData)} disabled={followActionId===publicProfileData.id} className={publicProfileData.isFollowing?"min-h-9 border border-[#D7E6DB] px-3 text-xs font-semibold text-[#066B4D]":"min-h-9 bg-[#066B4D] px-3 text-xs font-semibold text-white"}>{publicProfileData.isFollowing?'Abonné':'Suivre'}</button>}</div>
                <p className="mt-3 whitespace-pre-wrap text-xs leading-5 text-[#535A68]">{publicProfileData.bio||'Aucune biographie renseignée.'}</p>
                <div className="mt-4 grid grid-cols-3 divide-x divide-[#E7F2EB] border-y border-[#E7F2EB] py-3 text-center"><div><p className="text-sm font-bold">{publicProfileData.postCount}</p><p className="text-[10px] text-[#69766F]">Publications</p></div><button type="button" onClick={()=>loadRelationPeople('followers',false,publicProfileId||undefined)}><p className="text-sm font-bold">{publicProfileData.followerCount}</p><p className="text-[10px] text-[#69766F]">Abonnés</p></button><button type="button" onClick={()=>loadRelationPeople('following',false,publicProfileId||undefined)}><p className="text-sm font-bold">{publicProfileData.followingCount}</p><p className="text-[10px] text-[#69766F]">Abonnements</p></button></div>
                {selectedRelation&&<div className="mt-3 border border-[#E7F2EB] p-3"><div className="flex items-center justify-between"><h4 className="text-xs font-bold">{selectedRelation==='followers'?'Abonnés':'Abonnements'}</h4><button type="button" onClick={()=>setSelectedRelation('')} className="text-xs">Fermer</button></div>{relationLoading?<p className="py-2 text-xs">Chargement…</p>:relationPeople.length===0?<p className="py-2 text-xs">Aucun membre à afficher.</p>:relationPeople.map(person=><button type="button" key={person.id} onClick={()=>openPublicProfile(person)} className="flex w-full items-center gap-2 border-t border-[#E7F2EB] py-2 text-left"><span className="text-xs font-semibold">{person.name}</span><span className="text-[10px] text-[#69766F]">{person.role||'Membre'} · {person.institution}</span></button>)}{relationHasMore&&<button type="button" onClick={()=>loadRelationPeople(selectedRelation,true)} disabled={relationLoading} className="mt-2 min-h-9 w-full border border-[#D7E6DB] text-xs">{relationLoading?'Chargement…':'Charger plus'}</button>}</div>}
                {publicProfileCollections.length>0&&<div className="mt-4 border-t border-[#E7F2EB] pt-3"><h4 className="text-xs font-bold">Collections publiques</h4>{publicProfileCollections.map(collection=><div key={collection.id} className="flex items-center justify-between gap-2 py-2 text-xs"><span>{collection.name} · {collection.postCount} publication(s)</span><button type="button" onClick={()=>openPublicCollection(collection)} className="shrink-0 font-semibold text-[#066B4D]">Ouvrir</button></div>)}
                  {selectedPublicCollectionId&&<div className="mt-2 border border-[#E7F2EB] p-3"><div className="flex items-center justify-between"><span className="text-xs font-semibold">Publications enregistrées</span><button type="button" onClick={()=>setSelectedPublicCollectionId(null)} className="text-xs">Fermer</button></div>{publicCollectionItems.length===0?<p className="py-2 text-xs text-[#69766F]">Cette collection ne contient aucune publication visible.</p>:publicCollectionItems.map(item=><p key={item.id} className="border-t border-[#EEF2EE] py-2 text-xs">{item.content||'Publication média'}</p>)}</div>}</div>}
                <div className="mt-4 border-t border-[#E7F2EB] pt-3"><h4 className="text-xs font-bold">Publications</h4>{publicProfilePosts.length===0?<p className="py-3 text-xs text-[#69766F]">Aucune publication publique pour le moment.</p>:publicProfilePosts.map(post=><article key={post.id} className="border-b border-[#EEF2EE] py-3"><p className="whitespace-pre-wrap text-xs leading-5 text-[#303530]">{post.content}</p>{post.mediaType==='PHOTO'&&<img src={`/api/social/photos/${encodeURIComponent(post.id)}`} alt="Photo publiée" loading="lazy" className="mt-2 max-h-72 w-full object-contain"/>}{post.mediaType==='VIDEO'&&<video controls playsInline preload="metadata" src={`/api/social/videos/${encodeURIComponent(post.id)}`} className="mt-2 max-h-72 w-full"/>}<p className="mt-2 text-[10px] text-[#69766F]">{post.createdAt?new Date(post.createdAt).toLocaleDateString('fr-FR'):''}</p></article>)}</div>
                {publicProfileHasMore&&<button type="button" onClick={loadMorePublicProfilePosts} disabled={publicProfileLoading} className="mt-3 min-h-10 w-full border border-[#D7E6DB] text-xs font-semibold text-[#066B4D]">{publicProfileLoading?'Chargement…':'Charger plus de publications'}</button>}
              </>}
            </div>}
          </section> : section === 'SAVED' ? <section className="space-y-4">
            <div className="campuslink-panel p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="campuslink-section-kicker">Votre bibliothèque</p><h2 className="mt-1 text-lg font-bold">Enregistrements</h2><p className="mt-1 max-w-xl text-sm campuslink-muted">Retrouvez les publications que vous avez conservées. Les nouvelles collections sont privées par défaut.</p></div>
                <Bookmark size={22} className="text-[#078C69]" aria-hidden="true"/>
              </div>
              <div className="mt-5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_160px_auto]">
                <label className="sr-only" htmlFor="campuslink-saved-collection-name">Nom de la collection</label>
                <input id="campuslink-saved-collection-name" value={collectionName} onChange={event=>setCollectionName(event.target.value)} maxLength={60} placeholder="Nom de la collection" className="min-h-11 min-w-0 rounded-lg border border-[#D7E6DB] px-3 text-xs"/>
                <label className="sr-only" htmlFor="campuslink-saved-collection-visibility">Visibilité de la collection</label>
                <select id="campuslink-saved-collection-visibility" value={collectionVisibility} onChange={event=>setCollectionVisibility(event.target.value as 'PRIVATE'|'PUBLIC')} className="min-h-11 rounded-lg border border-[#D7E6DB] bg-white px-3 text-xs"><option value="PRIVATE">Privée</option><option value="PUBLIC">Publique</option></select>
                <button type="button" onClick={createCollection} disabled={collectionBusy||!collectionName.trim()} className="min-h-11 rounded-lg bg-[#087F5B] px-4 text-xs font-bold text-white disabled:opacity-50">{collectionBusy?'Création…':'Créer une collection'}</button>
              </div>
            </div>
            {selectedCollectionId && <div className="campuslink-panel p-4">
              <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-bold">Publications enregistrées</h3><button type="button" onClick={()=>{setSelectedCollectionId('');setSelectedCollectionItems([]);}} className="text-xs font-semibold campuslink-muted">Fermer</button></div>
              {selectedCollectionItems.length===0 ? <p className="mt-3 text-sm campuslink-muted">Cette collection est vide.</p> : selectedCollectionItems.map((item:any)=><article key={item.id} className="border-t border-[#E7F2EB] py-3"><p className="whitespace-pre-wrap text-sm">{item.content}</p><button type="button" onClick={async()=>{try{await apiFetch('/social/collections/'+encodeURIComponent(selectedCollectionId)+'/posts/'+encodeURIComponent(item.id),{method:'DELETE'});setSelectedCollectionItems(previous=>previous.filter(x=>x.id!==item.id));await loadCollections();}catch(error:any){showToast(error?.message||'Impossible de retirer cette publication.','error');}}} className="mt-2 text-xs font-semibold text-[#A3333D]">Retirer de la collection</button></article>)}
            </div>}
            <div className="campuslink-panel divide-y divide-[#E2E4DA] px-4">
              {collections.length===0 ? <div className="py-10 text-center"><Bookmark size={24} className="mx-auto campuslink-muted"/><p className="mt-3 text-sm font-semibold">Aucune collection enregistrée</p><p className="mt-1 text-xs campuslink-muted">Créez une collection ou enregistrez une publication depuis le fil.</p></div> : collections.map((collection:any)=><div key={collection.id} className="flex flex-wrap items-center gap-3 py-4">
                <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{collection.name}</p><p className="mt-1 text-xs campuslink-muted">{collection.postCount} publication(s) · {collection.visibility==='PRIVATE'?'Privée':'Publique'}</p></div>
                <button type="button" onClick={()=>loadCollectionPosts(collection.id)} className="min-h-9 rounded-lg border border-[#D7E6DB] px-3 text-xs font-semibold text-[#078C69]">Ouvrir</button>
                <button type="button" onClick={async()=>{const next=collection.visibility==='PRIVATE'?'PUBLIC':'PRIVATE';try{const updated=await apiFetch<any>('/social/collections/'+encodeURIComponent(collection.id),{method:'PATCH',body:JSON.stringify({visibility:next})});setCollections(previous=>previous.map(item=>item.id===collection.id?{...item,...updated}:item));}catch(error:any){showToast(error?.message||'Impossible de modifier la visibilité.','error');}}} className="min-h-9 rounded-lg border border-[#D7E6DB] px-3 text-xs font-semibold text-[#078C69]">{collection.visibility==='PRIVATE'?'Rendre publique':'Rendre privée'}</button>
              </div>)}
            </div>
          </section> : section === 'SETTINGS' ? <section className="mx-auto max-w-2xl space-y-4">
            <div className="border-b border-[#E4E7EC] pb-4">
              <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#087F5B]">Compte CampusLink</p>
              <h2 className="mt-1 text-lg font-bold text-[#202522]">Sécurité du compte</h2>
              <p className="mt-1 text-sm leading-6 text-[#69766F]">Modifiez le mot de passe de votre compte School Haïti. Cette action ferme les autres sessions ouvertes sur vos appareils.</p>
            </div>
            <form onSubmit={changeCampusLinkPassword} className="space-y-3 border border-[#E4E7EC] bg-white p-4 sm:p-6">
              <label className="block text-xs font-semibold text-[#303530]">Mot de passe actuel<input aria-label="Mot de passe actuel" type="password" autoComplete="current-password" required value={currentPassword} onChange={event=>setCurrentPassword(event.target.value)} className="mt-2 min-h-11 w-full border border-[#DDE2E8] px-3 text-sm outline-none focus:border-[#087F5B]"/></label>
              <label className="block text-xs font-semibold text-[#303530]">Nouveau mot de passe<input aria-label="Nouveau mot de passe" type="password" autoComplete="new-password" minLength={8} required value={newPassword} onChange={event=>setNewPassword(event.target.value)} className="mt-2 min-h-11 w-full border border-[#DDE2E8] px-3 text-sm outline-none focus:border-[#087F5B]"/></label>
              <label className="block text-xs font-semibold text-[#303530]">Confirmer le nouveau mot de passe<input aria-label="Confirmer le nouveau mot de passe" type="password" autoComplete="new-password" minLength={8} required value={confirmNewPassword} onChange={event=>setConfirmNewPassword(event.target.value)} className="mt-2 min-h-11 w-full border border-[#DDE2E8] px-3 text-sm outline-none focus:border-[#087F5B]"/></label>
              <p className="text-[11px] leading-5 text-[#69766F]">Minimum 8 caractères. Le serveur vérifie le mot de passe actuel et révoque les sessions précédentes après modification.</p>
              <button type="submit" disabled={passwordChanging||!currentPassword||!newPassword||!confirmNewPassword} className="min-h-11 bg-[#087F5B] px-5 text-xs font-bold text-white disabled:opacity-40">{passwordChanging?'Modification…':'Modifier le mot de passe'}</button>
            </form>
            <div className="border border-[#E4E7EC] bg-white p-4 sm:p-6">
              <div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-bold text-[#202522]">Sessions actives</h3><p className="mt-1 text-xs text-[#69766F]">Fermez une session ouverte sur un autre appareil.</p></div><button type="button" onClick={loadAccountSessions} disabled={sessionsLoading} className="text-xs font-semibold text-[#087F5B] disabled:opacity-40">Actualiser</button></div>
              {sessionsLoading ? <p className="mt-4 text-xs text-[#69766F]">Chargement des sessions…</p> :
                accountSessions.length===0 ? <p className="mt-4 text-xs text-[#69766F]">Aucune autre session active trouvée.</p> :
                <div className="mt-3 divide-y divide-[#E7ECE8]">{accountSessions.map(session=><div key={session.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1"><p className="text-xs font-semibold text-[#202522]">{session.isCurrent?'Cet appareil':'Autre appareil'}</p><p className="mt-1 break-words text-[10px] text-[#69766F]">{session.userAgent||'Appareil non identifié'}</p><p className="mt-1 text-[10px] text-[#69766F]">Ouverte le {new Date(session.createdAt).toLocaleString('fr-FR')}</p></div>
                  {session.isCurrent ? <span className="border border-[#D7E6DB] px-2 py-1 text-[10px] font-semibold text-[#087F5B]">Session actuelle</span> : <button type="button" onClick={()=>revokeAccountSession(session.id)} disabled={!!revokingSessionId} className="min-h-9 border border-[#E8D6D8] px-3 text-[10px] font-semibold text-[#9A3D48] disabled:opacity-40">{revokingSessionId===session.id?'Fermeture…':'Révoquer'}</button>}
                </div>)}</div>}
            </div>
          </section> : section === 'PROFILE' ? <section className="space-y-4">
            {profileLoading ? <div className="rounded-xl border border-[#E4E7EC] bg-white p-8 text-center text-sm text-[#777C87]">Chargement du profil…</div> : profileData ? <>
              <div className="rounded-xl border border-[#E4E7EC] bg-white p-5 sm:p-6">
                <div className="flex items-center gap-4">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E7F2EB] text-2xl font-bold text-[#066B4D]">{profileData.avatarUrl ? <img src={profileData.avatarUrl} alt="" className="h-full w-full object-cover"/> : (profileData.name || 'M').slice(0,1).toUpperCase()}</div>
                  <div className="min-w-0 flex-1"><h2 className="truncate text-lg font-bold text-[#202522]">{profileData.name}</h2><p className="mt-1 text-xs text-[#6F7583]">{profileData.role || 'Membre'} · {profileData.institution}</p><label className="mt-2 inline-flex min-h-8 cursor-pointer items-center border border-[#D7E6DB] px-3 text-[11px] font-semibold text-[#066B4D]">{avatarSaving?'Envoi…':'Changer la photo'}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={avatarSaving} onChange={event=>{updateProfileAvatar(event.target.files?.[0]||null);event.currentTarget.value='';}}/></label></div>
                </div>
                <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-[#535A68]">{profileData.bio || 'Votre biographie apparaîtra ici lorsqu’elle sera renseignée dans les paramètres du compte.'}</p>
                <div className="mt-5 grid grid-cols-3 divide-x divide-[#E9ECF1] border-y border-[#E9ECF1] py-3 text-center">
 <div><p className="text-lg font-bold text-[#202522]">{profileData.postCount}</p><p className="text-[10px] text-[#7B8290]">Publications</p></div>
 <button type="button" onClick={()=>loadRelationPeople('followers',false,user?.id)} className="hover:bg-[#F6FAF7]"><p className="text-lg font-bold text-[#202522]">{profileData.followerCount}</p><p className="text-[10px] text-[#7B8290]">Abonnés</p></button>
 <button type="button" onClick={()=>loadRelationPeople('following',false,user?.id)} className="hover:bg-[#F6FAF7]"><p className="text-lg font-bold text-[#202522]">{profileData.followingCount}</p><p className="text-[10px] text-[#7B8290]">Abonnements</p></button>
</div>
{selectedRelation&&<div className="mt-3 border border-[#E1E8E2] p-3">
  <div className="flex items-center justify-between"><p className="text-xs font-bold">{selectedRelation==='followers'?'Abonnés':'Abonnements'}</p><button type="button" onClick={()=>setSelectedRelation('')} className="text-xs">Fermer</button></div>
  {relationLoading?<p className="mt-2 text-xs">Chargement…</p>:relationPeople.length===0?<p className="mt-2 text-xs">Aucun membre à afficher.</p>:relationPeople.map(person=><button type="button" key={person.id} onClick={()=>{setSection('EXPLORE');openPublicProfile(person);}} className="block w-full border-t border-[#E7F2EB] py-2 text-left"><p className="text-xs font-semibold">{person.name}</p><p className="text-[10px] text-[#69766F]">{person.role||'Membre'} · {person.institution}</p></button>)}
  {relationHasMore&&<button type="button" onClick={()=>loadRelationPeople(selectedRelation,true)} disabled={relationLoading} className="mt-2 min-h-9 w-full border border-[#D7E6DB] text-xs">{relationLoading?'Chargement…':'Charger plus'}</button>}
</div>}
                <div className="mt-5 border-t border-[#E7F2EB] pt-4">
                  <label htmlFor="campuslink-profile-bio" className="block text-xs font-semibold text-[#202522]">Ma biographie</label>
                  <textarea id="campuslink-profile-bio" value={profileBioDraft} onChange={event=>setProfileBioDraft(event.target.value)} maxLength={300} rows={3} className="mt-2 w-full border border-[#D7E6DB] bg-[#FCFDFC] p-3 text-sm outline-none focus:border-[#087F5B]" placeholder="Présentez-vous en quelques lignes."/>
                  <div className="mt-2 flex items-center justify-between"><span className="text-[10px] text-[#69766F]">{profileBioDraft.length}/300</span><button type="button" onClick={saveProfileBio} disabled={profileSaving||profileBioDraft.length>300} className="min-h-9 bg-[#066B4D] px-4 text-xs font-bold text-white disabled:opacity-50">{profileSaving?"Enregistrement…":"Enregistrer"}</button></div>
                </div>
                <div className="mt-5 border-t border-[#E7F2EB] pt-4">
                  <h3 className="text-sm font-bold text-[#202522]">Mes collections</h3><p className="mt-1 text-xs text-[#69766F]">Organisez vos publications publiques enregistrées.</p>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row"><input aria-label="Nom de la collection" value={collectionName} onChange={event=>setCollectionName(event.target.value)} maxLength={60} placeholder="Nom de la collection" className="min-h-10 min-w-0 flex-1 border border-[#D7E6DB] px-3 text-xs outline-none focus:border-[#087F5B]"/><select aria-label="Visibilité de la collection" value={collectionVisibility} onChange={event=>setCollectionVisibility(event.target.value as "PRIVATE"|"PUBLIC")} className="min-h-10 border border-[#D7E6DB] bg-white px-3 text-xs"><option value="PRIVATE">Privée</option><option value="PUBLIC">Publique</option></select><button type="button" onClick={createCollection} disabled={collectionBusy||!collectionName.trim()} className="min-h-10 bg-[#066B4D] px-4 text-xs font-bold text-white disabled:opacity-50">{collectionBusy?"Création…":"Créer"}</button></div>
                  {selectedCollectionId&&<div className="mt-3 border border-[#D7E6DB] p-3"><div className="flex items-center justify-between"><p className="text-xs font-bold text-[#202522]">Publications enregistrées</p><button type="button" onClick={()=>{setSelectedCollectionId('');setSelectedCollectionItems([]);}} className="text-xs text-[#69766F]">Fermer</button></div>{selectedCollectionItems.length===0?<p className="mt-2 text-xs text-[#69766F]">Cette collection est vide.</p>:selectedCollectionItems.map((item:any)=><div key={item.id} className="flex items-start justify-between gap-3 border-t border-[#E7F2EB] py-3"><p className="min-w-0 whitespace-pre-wrap text-xs text-[#303530]">{item.content}</p><button type="button" onClick={async()=>{try{await apiFetch('/social/collections/'+encodeURIComponent(selectedCollectionId)+'/posts/'+encodeURIComponent(item.id),{method:'DELETE'});setSelectedCollectionItems(p=>p.filter(x=>x.id!==item.id));loadCollections();}catch(e:any){showToast(e?.message||'Retrait impossible.','error');}}} className="shrink-0 text-xs text-[#9A3D48]">Retirer</button></div>)}</div>}
                  {collections.length===0?<p className="mt-3 text-xs text-[#69766F]">Aucune collection créée.</p>:<div className="mt-3 divide-y divide-[#E7F2EB]">{collections.map((collection:any)=><div key={collection.id} className="flex items-center justify-between gap-3 py-3"><div><p className="text-xs font-semibold text-[#202522]">{collection.name}</p><p className="mt-1 text-[10px] text-[#69766F]">{collection.postCount} publication(s) · {collection.visibility==="PRIVATE"?"Privée":"Publique"}</p></div><div className="flex gap-3"><button type="button" onClick={async()=>{const nextName=window.prompt("Nouveau nom de la collection",collection.name);if(nextName===null||!nextName.trim())return;try{const updated=await apiFetch<any>("/social/collections/"+encodeURIComponent(collection.id),{method:"PATCH",body:JSON.stringify({name:nextName.trim()})});setCollections(p=>p.map(x=>x.id===collection.id?{...x,...updated}:x));showToast("Collection renommée.","success");}catch(e:any){showToast(e?.message||"Renommage impossible.","error");}}} className="text-xs font-semibold text-[#066B4D]">Renommer</button><button type="button" onClick={async()=>{const visibility=collection.visibility==="PRIVATE"?"PUBLIC":"PRIVATE";try{const updated=await apiFetch<any>("/social/collections/"+encodeURIComponent(collection.id),{method:"PATCH",body:JSON.stringify({visibility})});setCollections(p=>p.map(x=>x.id===collection.id?{...x,...updated}:x));showToast(visibility==="PUBLIC"?"Collection rendue publique.":"Collection rendue privée.","success");}catch(e:any){showToast(e?.message||"Impossible de modifier la visibilité.","error");}}} className="text-xs font-semibold text-[#066B4D]">{collection.visibility==="PRIVATE"?"Rendre publique":"Rendre privée"}</button><button type="button" onClick={()=>loadCollectionPosts(collection.id)} className="text-xs font-semibold text-[#066B4D]">Ouvrir</button><button type="button" onClick={async()=>{if(!window.confirm("Supprimer cette collection ?"))return;try{await apiFetch("/social/collections/"+encodeURIComponent(collection.id),{method:"DELETE"});setCollections(p=>p.filter(x=>x.id!==collection.id));if(selectedCollectionId===collection.id){setSelectedCollectionId("");setSelectedCollectionItems([]);}}catch(e:any){showToast(e?.message||"Suppression impossible.","error");}}} className="text-xs font-semibold text-[#9A3D48]">Supprimer</button></div></div>)}</div>}
                </div>
                <div className="mt-4 flex items-center gap-2 text-[11px] text-[#626879]"><ShieldCheck size={15} className="text-[#066B4D]"/>Profil réservé aux membres actifs de CampusLink.</div>
              </div>
              <div className="rounded-xl border border-[#E4E7EC] bg-white p-5">
                <div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-bold text-[#202522]">Membres bloqués</h3><p className="mt-1 text-xs text-[#777C87]">Ils ne verront plus vos publications et ne pourront pas vous contacter.</p></div><span className="rounded-full bg-[#F4F7F4] px-2.5 py-1 text-xs font-semibold text-[#066B4D]">{blockedMembers.length}</span></div>
                {blockedMembersLoading ? <p className="mt-4 text-xs text-[#777C87]">Chargement…</p> : blockedMembers.length === 0 ? <p className="mt-4 text-xs text-[#777C87]">Aucun membre bloqué.</p> :
                  <div className="mt-3 divide-y divide-[#EEF0F3]">{blockedMembers.map(member => <div key={member.id} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate text-xs font-semibold text-[#202522]">{member.name}</p><p className="mt-1 truncate text-[10px] text-[#777C87]">{member.role} · {member.institution}</p></div><button type="button" onClick={() => unblockMember(member)} disabled={blockedActionId === member.id} className="min-h-9 shrink-0 rounded-lg border border-[#D8DCE4] px-3 text-xs font-semibold text-[#414656] disabled:opacity-50">{blockedActionId === member.id ? '…' : 'Débloquer'}</button></div>)}</div>}
              </div>
            </> : <div className="rounded-xl border border-dashed border-[#D6DCE4] bg-white p-8 text-center text-sm text-[#777C87]">Profil indisponible.</div>}
          </section> : section === 'NOTIFICATIONS' ? <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-[#777C87]">Les alertes liées à votre activité sur CampusLink.</p><div className="flex items-center gap-3"><button type="button" onClick={markAllNotificationsRead} disabled={notificationsLoading || !socialNotifications.some(item => !item.isRead)} className="text-xs font-semibold text-[#066B4D] disabled:opacity-40">Tout marquer comme lu</button><button type="button" onClick={loadNotifications} disabled={notificationsLoading} className="text-xs font-semibold text-[#066B4D] disabled:opacity-50">Actualiser</button></div></div>
            <div className="border border-[#E1E8E2] bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xs font-bold text-[#202522]">Préférences de notification</h2><span className="text-[10px] text-[#69766F]">Les catégories désactivées sont masquées du fil et du compteur.</span></div>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {([{type:'SOCIAL_FOLLOW',label:'Nouveaux abonnés'},{type:'SOCIAL_EVENT',label:'Événements'},{type:'SOCIAL_EVENT_RSVP',label:'Réponses aux événements'}] as const).map(item=><label key={item.type} className="flex min-h-10 items-center gap-2 text-xs text-[#303530]">
                  <input type="checkbox" checked={!mutedNotificationTypes.includes(item.type)} disabled={notificationPreferencesLoading||notificationPreferenceSaving} onChange={()=>toggleNotificationPreference(item.type)} className="h-4 w-4 accent-[#087F5B]"/>
                  <span>{item.label}</span>
                </label>)}
              </div>
              {notificationPreferencesLoading&&<p className="mt-2 text-[10px] text-[#69766F]">Chargement des préférences…</p>}
            </div>
            {notificationsLoading ? <div className="rounded-xl border border-[#E4E7EC] bg-white p-8 text-center text-sm text-[#777C87]">Chargement des notifications…</div> :
              socialNotifications.length === 0 ? <div className="rounded-xl border border-dashed border-[#D6DCE4] bg-white px-6 py-12 text-center"><Bell size={24} className="mx-auto text-[#087F5B]"/><h2 className="mt-3 text-sm font-bold text-[#202522]">Aucune notification</h2><p className="mt-2 text-xs text-[#777C87]">Les nouvelles interactions apparaîtront ici.</p></div> :
              socialNotifications.map(notification => <button key={notification.id} type="button" onClick={() => openNotification(notification)} className={`flex w-full items-start gap-3 rounded-xl border p-4 text-left ${notification.isRead ? 'border-[#E4E7EC] bg-white' : 'border-[#CDE8D8] bg-[#FCFDFC]'}`}>
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#E7F2EB] text-[#066B4D]"><Bell size={16}/></span>
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-[#202522]">{notification.title}</span><span className="mt-1 block text-xs leading-5 text-[#626879]">{notification.body}</span><span className="mt-2 block text-[10px] text-[#69766F]">{notification.createdAt ? new Date(notification.createdAt).toLocaleString('fr-FR') : ''}</span></span>
                {!notification.isRead && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#087F5B]"/>}
              </button>)}
            {notificationsHasMore && <div className="flex justify-center py-2"><button type="button" onClick={loadMoreNotifications} disabled={notificationsMoreLoading} className="min-h-10 rounded-lg border border-[#D8E1DA] px-4 text-xs font-semibold text-[#066B4D] disabled:opacity-50">{notificationsMoreLoading ? 'Chargement…' : 'Afficher les notifications précédentes'}</button></div>}
          </section> : section === 'GROUPS' ? <div className="space-y-5">
            {groupDetailsLoading && <div className="border border-[#E1E8E2] bg-white p-5 text-sm text-[#69766F]">Chargement de la communauté…</div>}
            {selectedGroup && <section className="border border-[#E1E8E2] bg-white p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div><p className="text-[10px] font-bold uppercase tracking-wider text-[#087F5B]">Communauté CampusLink</p><h2 className="mt-1 text-xl font-bold text-[#111111]">{selectedGroup.name}</h2><p className="mt-1 text-xs text-[#69766F]">{selectedGroup.institutionName} · Créée par {selectedGroup.creatorName}</p></div>
                <button type="button" onClick={() => setSelectedGroup(null)} className="min-h-9 border border-[#D7E6DB] px-3 text-xs font-semibold text-[#066B4D]">Fermer</button>
              </div>
              {selectedGroup.description && <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-[#303530]">{selectedGroup.description}</p>}<span className="mt-3 inline-flex border border-[#D7E6DB] px-2 py-1 text-[10px] font-bold text-[#066B4D]">{selectedGroup.visibility === 'PRIVATE' ? 'Communauté privée' : 'Communauté publique'}</span>
              <div className="mt-4 flex items-center gap-4 border-y border-[#E7F2EB] py-3 text-xs"><span><strong>{selectedGroup.memberCount ?? '—'}</strong> membres</span><span>{selectedGroup.myRole === 'ADMIN' ? 'Vous administrez cette communauté' : selectedGroup.isMember ? 'Vous êtes membre' : 'Vous n’êtes pas membre'}</span></div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {selectedGroup.isMember ? <button type="button" onClick={() => changeMembership(selectedGroup)} disabled={groupActionId === selectedGroup.id || selectedGroup.myRole === 'ADMIN'} className="min-h-10 border border-[#D7E6DB] bg-white px-4 text-xs font-bold text-[#066B4D] disabled:opacity-50">{groupActionId === selectedGroup.id ? 'Traitement…' : 'Quitter la communauté'}</button> : selectedGroup.visibility === 'PRIVATE' ? <>{selectedGroup.requestStatus === 'PENDING' ? <><span className="px-3 text-xs font-semibold text-[#69766F]">Demande en attente</span><button type="button" onClick={async()=>{try{await apiFetch(`/social/groups/${encodeURIComponent(selectedGroup.id)}/requests/me`,{method:'DELETE'});setSelectedGroup((g:any)=>({...g,requestStatus:'CANCELLED'}));setGroupsList(p=>p.map(x=>x.id===selectedGroup.id?{...x,requestStatus:'CANCELLED'}:x));}catch(e:any){showToast(e?.message||'Impossible d’annuler la demande.','error');}}} className="min-h-10 border border-[#D7E6DB] px-4 text-xs font-bold text-[#066B4D]">Annuler la demande</button></> : <button type="button" onClick={() => changeMembership(selectedGroup)} disabled={groupActionId === selectedGroup.id} className="min-h-10 bg-[#087F5B] px-4 text-xs font-bold text-white disabled:opacity-50">{groupActionId === selectedGroup.id ? 'Traitement…' : 'Demander à rejoindre'}</button>}</> : <button type="button" onClick={() => changeMembership(selectedGroup)} disabled={groupActionId === selectedGroup.id} className="min-h-10 bg-[#087F5B] px-4 text-xs font-bold text-white disabled:opacity-50">{groupActionId === selectedGroup.id ? 'Traitement…' : 'Rejoindre la communauté'}</button>}
              </div>
              {selectedGroup.isMember && <section className="mt-6 border-t border-[#E7F2EB] pt-5 space-y-6">
                <div>
                  <div className="flex items-center justify-between"><h3 className="text-sm font-bold text-[#202522]">Fichiers partagés</h3><span className="text-[10px] text-[#69766F]">15 Mo maximum par fichier</span></div>
                  <label className="mt-3 inline-flex min-h-10 cursor-pointer items-center border border-[#D7E6DB] px-3 text-xs font-semibold text-[#066B4D]">{groupFileUploading ? 'Envoi…' : 'Ajouter un fichier'}<input type="file" className="sr-only" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.docx,.xlsx" disabled={groupFileUploading} onChange={event=>{uploadGroupFile(event.target.files?.[0]);event.currentTarget.value='';}}/></label>
                  {groupResourcesLoading ? <p className="mt-3 text-xs text-[#69766F]">Chargement des ressources…</p> : groupFiles.length ? <div className="mt-3 divide-y divide-[#E7F2EB]">{groupFiles.map(file=><div key={file.id} className="flex items-center gap-3 py-3"><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-[#202522]">{file.fileName}</p><p className="text-[10px] text-[#69766F]">{Math.ceil(file.sizeBytes/1024)} Ko · {file.uploaderName||'Membre'}</p></div><button type="button" onClick={async()=>{const tab=window.open('about:blank','_blank');try{const result=await apiFetch<{url:string}>(`/social/groups/${encodeURIComponent(selectedGroup.id)}/files/${encodeURIComponent(file.id)}/download`);if(tab)tab.location.href=result.url;}catch(e:any){tab?.close();showToast(e?.message||'Téléchargement impossible.','error');}}} className="text-xs font-bold text-[#066B4D]">Télécharger</button>{(file.uploadedByUserId===user?.id||selectedGroup.myRole==='ADMIN')&&<button type="button" onClick={async()=>{try{await apiFetch(`/social/groups/${encodeURIComponent(selectedGroup.id)}/files/${encodeURIComponent(file.id)}`,{method:'DELETE'});setGroupFiles(p=>p.filter(x=>x.id!==file.id));}catch(e:any){showToast(e?.message||'Suppression impossible.','error');}}} className="text-xs font-semibold text-[#8A3030]">Retirer</button>}</div>)}</div> : <p className="mt-3 text-xs text-[#69766F]">Aucun fichier partagé.</p>}{groupFilesHasMore&&<button type="button" onClick={loadMoreGroupFiles} disabled={groupFilesMoreLoading} className="mt-3 min-h-9 border border-[#D7E6DB] px-4 text-xs font-semibold text-[#066B4D]">{groupFilesMoreLoading?'Chargement…':'Afficher plus de fichiers'}</button>}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#202522]">Événements de la communauté</h3>
                  <form onSubmit={createGroupEvent} className="mt-3 grid gap-2 border border-[#D7E6DB] bg-[#FCFDFC] p-3 sm:grid-cols-2">
                    <input required minLength={3} maxLength={120} value={eventDraft.title} onChange={e=>setEventDraft(p=>({...p,title:e.target.value}))} placeholder="Titre de l’événement" className="min-h-10 border border-[#DDE5DF] bg-white px-3 text-xs"/>
                    <input maxLength={240} value={eventDraft.location} onChange={e=>setEventDraft(p=>({...p,location:e.target.value}))} placeholder="Lieu (facultatif)" className="min-h-10 border border-[#DDE5DF] bg-white px-3 text-xs"/>
                    <textarea maxLength={2000} value={eventDraft.description} onChange={e=>setEventDraft(p=>({...p,description:e.target.value}))} placeholder="Description (facultative)" className="min-h-16 border border-[#DDE5DF] bg-white p-2 text-xs sm:col-span-2"/>
                    <label className="text-[10px] text-[#69766F]">Début<input type="datetime-local" required value={eventDraft.startsAt} onChange={e=>setEventDraft(p=>({...p,startsAt:e.target.value}))} className="mt-1 min-h-10 w-full border border-[#DDE5DF] bg-white px-2 text-xs"/></label>
                    <label className="text-[10px] text-[#69766F]">Fin<input type="datetime-local" required value={eventDraft.endsAt} onChange={e=>setEventDraft(p=>({...p,endsAt:e.target.value}))} className="mt-1 min-h-10 w-full border border-[#DDE5DF] bg-white px-2 text-xs"/></label>
                    <button disabled={eventCreating} className="min-h-10 bg-[#087F5B] px-4 text-xs font-bold text-white disabled:opacity-50 sm:col-span-2">{eventCreating?'Création…':'Créer un événement'}</button>
                  </form>
                  {groupEvents.length ? <div className="mt-3 divide-y divide-[#E7F2EB]">{groupEvents.map(item=><article key={item.id} className="py-3"><p className="text-sm font-semibold text-[#202522]">{item.title}</p><p className="mt-1 text-[10px] text-[#69766F]">{new Date(item.startsAt).toLocaleString('fr-FR',{timeZone:item.timezone})} – {new Date(item.endsAt).toLocaleString('fr-FR',{timeZone:item.timezone})} · {item.timezone}</p>{item.location&&<p className="mt-1 text-xs text-[#4B554E]">{item.location}</p>}{item.description&&<p className="mt-2 whitespace-pre-wrap text-xs text-[#4B554E]">{item.description}</p>}<div className="mt-2 flex flex-wrap gap-2">{(['GOING','INTERESTED','NOT_GOING'] as const).map(status=><button key={status} type="button" onClick={()=>respondToGroupEvent(item.id,status)} className={`min-h-8 border px-2 text-[10px] font-semibold ${item.myRsvp===status?'border-[#087F5B] bg-[#E7F2EB] text-[#066B4D]':'border-[#D7E6DB] text-[#69766F]'}`}>{status==='GOING'?'J’y vais':status==='INTERESTED'?'Intéressé':'Absent'} · {item.rsvpCounts?.[status]||0}</button>)}</div>{(item.createdByUserId===user?.id||selectedGroup.myRole==='ADMIN')&&<div className="mt-2 flex gap-3"><button type="button" onClick={async()=>{const title=window.prompt('Titre de l’événement',item.title);if(title===null||title.trim().length<3)return;const location=window.prompt('Lieu',item.location||'');if(location===null)return;try{await apiFetch(`/social/groups/${encodeURIComponent(selectedGroup.id)}/events/${encodeURIComponent(item.id)}`,{method:'PATCH',body:JSON.stringify({title:title.trim(),location})});setGroupEvents(p=>p.map(x=>x.id===item.id?{...x,title:title.trim(),location}:x));}catch(e:any){showToast(e?.message||'Modification impossible.','error');}}} className="text-[10px] font-semibold text-[#066B4D]">Modifier</button><button type="button" onClick={async()=>{if(!window.confirm('Annuler cet événement ?'))return;try{await apiFetch(`/social/groups/${encodeURIComponent(selectedGroup.id)}/events/${encodeURIComponent(item.id)}`,{method:'DELETE'});setGroupEvents(p=>p.filter(x=>x.id!==item.id));}catch(e:any){showToast(e?.message||'Annulation impossible.','error');}}} className="text-[10px] font-semibold text-[#8A3030]">Annuler l’événement</button></div>}</article>)}</div> : <p className="mt-3 text-xs text-[#69766F]">Aucun événement programmé.</p>}{groupEventsHasMore&&<button type="button" onClick={loadMoreGroupEvents} disabled={groupEventsMoreLoading} className="mt-3 min-h-9 border border-[#D7E6DB] px-4 text-xs font-semibold text-[#066B4D]">{groupEventsMoreLoading?'Chargement…':'Afficher plus d’événements'}</button>}
                </div>
                {(selectedGroup.myRole==='ADMIN'||selectedGroup.creatorId===user?.id)&&<div><h3 className="text-sm font-bold text-[#202522]">Demandes d’adhésion</h3>{groupRequests.length?groupRequests.map(request=><div key={request.id} className="flex items-center gap-3 border-b border-[#E7F2EB] py-3"><div className="min-w-0 flex-1"><p className="text-xs font-semibold text-[#202522]">{request.name}</p><p className="text-[10px] text-[#69766F]">{new Date(request.createdAt).toLocaleDateString('fr-FR')}</p></div><button type="button" onClick={()=>reviewGroupRequest(request.id,'APPROVED')} className="min-h-8 bg-[#087F5B] px-3 text-[10px] font-bold text-white">Accepter</button><button type="button" onClick={()=>reviewGroupRequest(request.id,'REJECTED')} className="min-h-8 border border-[#E6D8D8] px-3 text-[10px] font-semibold text-[#8A3030]">Refuser</button></div>):<p className="mt-2 text-xs text-[#69766F]">Aucune demande en attente.</p>}</div>}
              </section>}
              {selectedGroup.isMember && <section className="mt-6 border-t border-[#E7F2EB] pt-5">
                <div className="flex items-center justify-between gap-3">
                  <div><h3 className="text-sm font-bold text-[#202522]">Publications de la communauté</h3><p className="mt-1 text-xs text-[#69766F]">Échangez avec les membres de ce groupe.</p></div>
                  <span className="text-[10px] font-semibold text-[#066B4D]">{groupPosts.length} publication{groupPosts.length > 1 ? 's' : ''}</span>
                </div>
                <form onSubmit={publishGroupPost} className="mt-4 space-y-3 border border-[#D7E6DB] bg-[#FCFDFC] p-3">
                  <label htmlFor="campuslink-group-post" className="block text-xs font-semibold text-[#303530]">Écrire une publication</label>
                  <textarea id="campuslink-group-post" value={groupPostDraft} onChange={event => setGroupPostDraft(event.target.value)} rows={3} maxLength={5000} placeholder="Partagez une idée avec les membres…" className="w-full resize-y border border-[#DDE2E8] bg-white p-3 text-sm outline-none focus:border-[#087F5B]"/>
                  <div className="flex items-center justify-between gap-3"><span className="text-[10px] text-[#69766F]">{groupPostDraft.length}/5000</span><button type="submit" disabled={groupPostSending || !groupPostDraft.trim()} className="min-h-10 bg-[#087F5B] px-4 text-xs font-bold text-white disabled:opacity-50">{groupPostSending ? 'Publication…' : 'Publier'}</button></div>
                </form>
                {groupPostsLoading ? <p className="py-6 text-center text-xs text-[#69766F]">Chargement des publications…</p> :
                  groupPosts.length === 0 ? <div className="mt-3 border border-dashed border-[#D7E6DB] px-4 py-8 text-center"><p className="text-sm font-semibold text-[#202522]">Aucune publication pour le moment</p><p className="mt-1 text-xs text-[#69766F]">La première publication peut commencer ici.</p></div> :
                  <div className="mt-3 divide-y divide-[#E7F2EB]">{groupPosts.map(post => <article key={post.id} className="py-4">
                    <div className="flex items-center gap-2"><div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-[#E7F2EB] text-xs font-bold text-[#066B4D]">{post.authorAvatar ? <img src={post.authorAvatar} alt="" className="h-full w-full object-cover"/> : (post.authorName || 'M').slice(0,1).toUpperCase()}</div><div className="min-w-0"><p className="truncate text-xs font-semibold text-[#202522]">{post.authorName}</p><p className="text-[10px] text-[#69766F]">{post.createdAt ? new Date(post.createdAt).toLocaleString('fr-FR') : ''}</p></div></div>
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#303530]">{post.content}</p>
                    {(post.authorId === user?.id || selectedGroup.myRole === 'ADMIN') && <div className="mt-2 flex gap-3 text-[10px]">
                      <button type="button" onClick={async () => {
                        const nextContent = window.prompt('Modifier la publication', post.content);
                        if (nextContent === null || !nextContent.trim() || nextContent.trim() === post.content) return;
                        try {
                          await apiFetch(`/social/groups/${encodeURIComponent(selectedGroup.id)}/posts/${encodeURIComponent(post.id)}`, { method: 'PATCH', body: JSON.stringify({ content: nextContent }) });
                          setGroupPosts(previous => previous.map(item => item.id === post.id ? { ...item, content: nextContent.trim() } : item));
                          showToast('Publication modifiée.', 'success');
                        } catch (error: any) { showToast(error?.message || 'Impossible de modifier cette publication.', 'error'); }
                      }} className="font-semibold text-[#066B4D]">Modifier</button>
                      <button type="button" onClick={async () => {
                        if (!window.confirm('Retirer définitivement cette publication de la communauté ?')) return;
                        try {
                          await apiFetch(`/social/groups/${encodeURIComponent(selectedGroup.id)}/posts/${encodeURIComponent(post.id)}`, { method: 'DELETE' });
                          setGroupPosts(previous => previous.filter(item => item.id !== post.id));
                          showToast('Publication retirée.', 'success');
                        } catch (error: any) { showToast(error?.message || 'Impossible de retirer cette publication.', 'error'); }
                      }} className="font-semibold text-[#8A3030]">Supprimer</button>
                    </div>}
                    <div className="mt-3 flex items-center gap-4 border-t border-[#EEF3EF] pt-3">
                      <button type="button" onClick={() => toggleReaction(post, 'LIKE')} className={`inline-flex min-h-9 items-center gap-2 text-xs font-semibold ${post.hasLiked ? 'text-[#087F5B]' : 'text-[#69766F]'}`} aria-pressed={post.hasLiked}><Heart size={15} fill={post.hasLiked ? 'currentColor' : 'none'}/> {post.likesCount || 0} J’aime</button>
                      <button type="button" onClick={() => toggleComments(post.id)} className="inline-flex min-h-9 items-center gap-2 text-xs font-semibold text-[#69766F]"><MessageSquare size={15}/> Commenter</button>
                    </div>
                    {openCommentsPostId === post.id && <div className="mt-2 border-t border-[#EEF3EF] pt-3">
                      <div className="space-y-3">
                        {(commentsByPost[post.id] || []).map(comment => <div key={comment.id} className="text-xs"><span className="font-semibold text-[#202522]">{comment.authorName}</span><p className="mt-1 whitespace-pre-wrap leading-5 text-[#4B554E]">{comment.content}</p></div>)}
                        {commentsByPost[post.id]?.length === 0 && <p className="text-xs text-[#69766F]">Aucun commentaire pour le moment.</p>}
                      </div>
                      <form onSubmit={event => submitComment(event, post.id)} className="mt-3 flex items-end gap-2">
                        <textarea value={commentDrafts[post.id] || ''} onChange={event => setCommentDrafts(previous => ({ ...previous, [post.id]: event.target.value }))} rows={2} maxLength={2000} placeholder="Écrire un commentaire…" className="min-h-10 flex-1 resize-y border border-[#DDE5DF] bg-white p-2 text-xs outline-none focus:border-[#087F5B]"/>
                        <button type="submit" disabled={commentSendingPostId === post.id || !(commentDrafts[post.id] || '').trim()} className="min-h-10 bg-[#087F5B] px-3 text-xs font-bold text-white disabled:opacity-50">{commentSendingPostId === post.id ? 'Envoi…' : 'Envoyer'}</button>
                      </form>
                    </div>}
                  </article>)}</div>}{groupsHasMore&&<div className="pt-2 text-center"><button type="button" onClick={loadMoreGroups} disabled={groupsMoreLoading} className="min-h-10 border border-[#D7E6DB] px-5 text-xs font-semibold text-[#066B4D]">{groupsMoreLoading?'Chargement…':'Afficher plus de communautés'}</button></div>}
                {groupPostsHasMore && <div className="pt-4 text-center"><button type="button" onClick={loadMoreGroupPosts} disabled={groupPostsMoreLoading} className="min-h-10 border border-[#D7E6DB] px-5 text-xs font-semibold text-[#066B4D] disabled:opacity-50">{groupPostsMoreLoading ? 'Chargement…' : 'Afficher les publications précédentes'}</button></div>}
              </section>}
              <h3 className="mt-5 text-sm font-bold text-[#202522]">Membres</h3>
              {selectedGroup.members?.length ? <div className="mt-2 divide-y divide-[#EEF0F3]">{selectedGroup.members.map((member: any) => <div key={member.id} className="flex items-center gap-3 py-3">
                <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-[#E7F2EB] text-xs font-bold text-[#066B4D]">{member.avatarUrl ? <img src={member.avatarUrl} alt="" className="h-full w-full object-cover"/> : (member.name || 'M').slice(0,1).toUpperCase()}</div>
                <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-[#202522]">{member.name}</p><p className="mt-1 text-[10px] text-[#69766F]">{member.role}</p></div>
                {member.memberRole === 'ADMIN' && <span className="text-[10px] font-bold text-[#087F5B]">Responsable</span>}
                {selectedGroup.myRole === 'ADMIN' && member.id !== selectedGroup.creatorId && member.id !== user?.id && <div className="ml-auto flex flex-wrap gap-2">
                  <button type="button" onClick={async () => {
                    try {
                      const nextRole = member.memberRole === 'ADMIN' ? 'MEMBER' : 'ADMIN';
                      await apiFetch(`/social/groups/${encodeURIComponent(selectedGroup.id)}/members/${encodeURIComponent(member.id)}`, { method: 'PATCH', body: JSON.stringify({ role: nextRole }) });
                      setSelectedGroup((current: any) => current?.id !== selectedGroup.id ? current : { ...current, members: current.members.map((item: any) => item.id === member.id ? { ...item, memberRole: nextRole } : item) });
                      showToast('Rôle du membre mis à jour.', 'success');
                    } catch (error: any) { showToast(error?.message || 'Impossible de modifier ce rôle.', 'error'); }
                  }} className="min-h-8 border border-[#D7E6DB] px-2 text-[10px] font-semibold text-[#066B4D]">{member.memberRole === 'ADMIN' ? 'Retirer responsable' : 'Nommer responsable'}</button>
                  <button type="button" onClick={async () => {
                    if (!window.confirm('Retirer ce membre de la communauté ?')) return;
                    try {
                      await apiFetch(`/social/groups/${encodeURIComponent(selectedGroup.id)}/members/${encodeURIComponent(member.id)}`, { method: 'DELETE' });
                      setSelectedGroup((current: any) => current?.id !== selectedGroup.id ? current : { ...current, memberCount: Math.max(0, current.memberCount - 1), members: current.members.filter((item: any) => item.id !== member.id) });
                      setGroupsList(previous => previous.map(item => item.id === selectedGroup.id ? { ...item, memberCount: Math.max(0, item.memberCount - 1) } : item));
                      showToast('Membre retiré de la communauté.', 'success');
                    } catch (error: any) { showToast(error?.message || 'Impossible de retirer ce membre.', 'error'); }
                  }} className="min-h-8 border border-[#E6D8D8] px-2 text-[10px] font-semibold text-[#8A3030]">Retirer</button>
                </div>}
              </div>)}</div> : <p className="mt-3 text-xs text-[#69766F]">Aucun membre visible.</p>}{groupMembersHasMore&&<div className="mt-3 text-center"><button type="button" onClick={loadMoreGroupMembers} disabled={groupMembersLoadingMore} className="min-h-9 border border-[#D7E6DB] px-4 text-xs font-semibold text-[#066B4D]">{groupMembersLoadingMore?'Chargement…':'Afficher plus de membres'}</button></div>}
            </section>}
            <form onSubmit={createGroup} className="border border-[#E5E7EB] bg-white p-5">
              <div className="mb-4"><h2 className="text-sm font-extrabold text-[#202522]">Créer une communauté</h2><p className="mt-1 text-xs text-[#69766F]">Choisissez une communauté publique ou privée. Les communautés privées ne sont pas visibles dans les résultats des non-membres.</p></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <input aria-label="Nom de la communauté" value={groupName} onChange={event => setGroupName(event.target.value)} minLength={3} maxLength={80} required placeholder="Nom du groupe" className="min-h-11 rounded-xl border border-[#E7F2EB] bg-[#FCFDFC] px-3 text-xs outline-none focus:border-[#087F5B]"/>
                <input aria-label="Description de la communauté" value={groupDescription} onChange={event => setGroupDescription(event.target.value)} maxLength={500} placeholder="Description (facultative)" className="min-h-11 border border-[#E7F2EB] bg-[#FCFDFC] px-3 text-xs outline-none focus:border-[#087F5B]"/>
                <select value={groupVisibility} onChange={event=>setGroupVisibility(event.target.value as 'PUBLIC'|'PRIVATE')} className="min-h-11 border border-[#E7F2EB] bg-[#FCFDFC] px-3 text-xs"><option value="PUBLIC">Publique — adhésion directe</option><option value="PRIVATE">Privée — demande à approuver</option></select>
              </div>
              <div className="mt-3 flex justify-end"><button disabled={groupCreating || groupName.trim().length < 3} className="min-h-10 rounded-xl bg-[#087F5B] px-4 text-xs font-bold text-white disabled:opacity-50">{groupCreating ? 'Création…' : 'Créer le groupe'}</button></div>
            </form>
            {groupsLoading ? <div className="rounded-2xl border border-[#E7F2EB] bg-white p-8 text-center text-sm text-[#69766F]">Chargement des communautés…</div> :
              groupsList.length === 0 ? <div className="rounded-2xl border border-dashed border-[#D7E6DB] bg-white px-6 py-12 text-center"><Users size={25} className="mx-auto text-[#087F5B]"/><h2 className="mt-3 text-sm font-bold text-[#202522]">Aucun groupe pour le moment</h2><p className="mt-2 text-xs text-[#69766F]">Créez la première communauté de CampusLink.</p></div> :
              <div className="grid gap-3 md:grid-cols-2">{groupsList.map(group => <article key={group.id} className="rounded-2xl border border-[#E7F2EB] bg-white p-5">
                <div className="flex items-start justify-between gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7F2EB] text-[#087F5B]"><Users size={19}/></div><span className="border border-[#D7E6DB] px-2.5 py-1 text-[10px] font-semibold text-[#69766F]">{group.visibility==='PRIVATE'?'Privée':'Publique'} · {group.memberCount ?? '—'} membre(s)</span></div>
                <h3 className="mt-4 text-sm font-extrabold text-[#202522]">{group.name}</h3>
                <button type="button" onClick={() => openGroupDetails(group)} className="mt-2 text-xs font-bold text-[#087F5B] underline-offset-4 hover:underline">Voir la communauté et ses membres</button>
                <p className="mt-1 min-h-10 text-xs leading-5 text-[#69766F]">{group.description || 'Communauté CampusLink ouverte aux membres des établissements actifs.'}</p>
                <p className="mt-3 text-[10px] text-[#69766F]">Créé par {group.creatorName || 'un membre'} · {group.institutionName || 'Établissement membre'}</p>
                {group.creatorId === user?.id ? <div className="mt-4 flex min-h-10 items-center justify-center rounded-xl bg-[#F4F7F4] text-xs font-bold text-[#087F5B]">Administrateur du groupe</div> : <button onClick={() => changeMembership(group)} disabled={groupActionId === group.id || group.requestStatus==='PENDING'} className={`mt-4 min-h-10 w-full rounded-xl text-xs font-bold ${group.isMember ? 'border border-[#E1E8E2] bg-white text-[#087F5B]' : 'bg-[#087F5B] text-white'} disabled:opacity-50`}>{groupActionId === group.id ? 'Patientez…' : group.isMember ? 'Quitter le groupe' : group.visibility==='PRIVATE' ? group.requestStatus==='PENDING' ? 'Demande en attente' : 'Demander à rejoindre' : 'Rejoindre le groupe'}</button>}
              </article>)}</div>}{groupsHasMore&&<div className="pt-2 text-center"><button type="button" onClick={loadMoreGroups} disabled={groupsMoreLoading} className="min-h-10 border border-[#D7E6DB] px-5 text-xs font-semibold text-[#066B4D]">{groupsMoreLoading?'Chargement…':'Afficher plus de communautés'}</button></div>}
          </div> : section === 'MESSAGES' ? <div className="grid gap-4 lg:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)]">
            <section className="rounded-xl border border-[#E4E7EC] bg-white p-4">
              <h2 className="text-sm font-extrabold text-[#202522]">Nouvelle conversation</h2>
              <p className="mt-1 text-xs leading-5 text-[#69766F]">L’annuaire est limité aux membres actifs de votre établissement. Envoyez une demande de contact avant de démarrer une conversation privée.</p>
              <div className="relative mt-3">
                <Search size={15} className="absolute left-3 top-3 text-[#69766F]"/>
                <input aria-label="Rechercher un membre pour une conversation" value={memberQuery} onChange={event => searchMembers(event.target.value)} placeholder="Nom ou établissement…" className="h-10 w-full rounded-xl border border-[#E7F2EB] bg-[#FCFDFC] pl-9 pr-3 text-xs outline-none focus:border-[#087F5B]"/>
              </div>
              {memberSearching && <p className="py-3 text-xs text-[#69766F]">Recherche…</p>}
              {memberResults.map(member => <div key={member.id} className="mt-2 flex items-center gap-3 rounded-xl border border-[#F0EDF5] p-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E7F2EB] text-xs font-bold text-[#087F5B]">{(member.fullName||'M').slice(0,1).toUpperCase()}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold text-[#202522]">{member.fullName}</span><span className="mt-1 block truncate text-[10px] text-[#69766F]">{member.role} · Même établissement</span>{!member.publicKeyE2ee && <span className="mt-1 block text-[10px] text-[#A16A24]">Clé de chiffrement non configurée</span>}</span>
                {member.isFriend ? <button type="button" disabled={!member.publicKeyE2ee || !keyReady} onClick={() => startConversation(member)} className="min-h-8 border border-[#D7E6DB] px-2 text-[10px] font-bold text-[#087F5B] disabled:opacity-40">Message</button> : friendRequests.some(request=>request.userId===member.id) ? <button type="button" disabled={friendRequestBusyId!==null} onClick={() => respondFriendRequest(friendRequests.find(request=>request.userId===member.id)!.id,'ACCEPT')} className="min-h-8 bg-[#087F5B] px-2 text-[10px] font-bold text-white disabled:opacity-40">Accepter</button> : <button type="button" disabled={friendRequestBusyId===member.id || (member.requestStatus==='PENDING'||member.hasPendingRequest)} onClick={() => sendFriendRequest(member)} className="min-h-8 bg-[#087F5B] px-2 text-[10px] font-bold text-white disabled:opacity-40">{friendRequestBusyId===member.id?'Envoi…':(member.requestStatus==='PENDING'||member.hasPendingRequest)?'Demande envoyée':'Ajouter'}</button>}
                {member.isFriend && <label className="flex shrink-0 items-center gap-1 text-[10px] text-[#69766F]"><input type="checkbox" disabled={!member.publicKeyE2ee||!keyReady} checked={selectedGroupMemberIds.includes(member.id)} onChange={event=>setSelectedGroupMemberIds(current=>event.target.checked?[...current,member.id]:current.filter(id=>id!==member.id))}/> Groupe</label>}
              </div>)}
              <div className="mt-4 border-t border-[#F0EDF5] pt-3">
                <div className="flex items-center justify-between"><h3 className="text-xs font-extrabold text-[#202522]">Demandes de contact reçues</h3><button type="button" onClick={loadFriendRequests} className="text-[10px] font-semibold text-[#087F5B]">Actualiser</button></div>
                {friendRequestsLoading ? <p className="py-2 text-[10px] text-[#69766F]">Chargement des demandes…</p> : friendRequests.length===0 ? <p className="py-2 text-[10px] text-[#69766F]">Aucune demande reçue.</p> : friendRequests.map(request=><div key={request.id} className="mt-2 flex items-center gap-2 border border-[#E7F2EB] p-2"><span className="min-w-0 flex-1"><strong className="block truncate text-[11px] text-[#202522]">{request.fullName}</strong><span className="text-[10px] text-[#69766F]">{request.role}</span></span><button type="button" disabled={friendRequestBusyId===request.id} onClick={()=>respondFriendRequest(request.id,'ACCEPT')} className="min-h-8 bg-[#087F5B] px-2 text-[10px] font-bold text-white">Accepter</button><button type="button" disabled={friendRequestBusyId===request.id} onClick={()=>respondFriendRequest(request.id,'DECLINE')} className="min-h-8 border border-[#E5D5D5] px-2 text-[10px] font-bold text-[#8A3030]">Refuser</button></div>)}
                <h3 className="mt-3 text-xs font-extrabold text-[#202522]">Demandes envoyées</h3>
                {sentFriendRequests.length===0 ? <p className="py-2 text-[10px] text-[#69766F]">Aucune demande en attente.</p> : sentFriendRequests.map(request=><div key={request.id} className="mt-2 flex items-center gap-2 border border-[#E7F2EB] p-2"><span className="min-w-0 flex-1 truncate text-[11px] text-[#202522]">{request.fullName}</span><span className="text-[9px] text-[#A16A24]">En attente</span><button type="button" disabled={friendRequestBusyId===request.id} onClick={()=>respondFriendRequest(request.id,'CANCEL')} className="min-h-8 border border-[#E5D5D5] px-2 text-[10px] font-bold text-[#8A3030]">Annuler</button></div>)}
              </div>
              <div className="mt-3 border-t border-[#F0EDF5] pt-3">{conversations.find(item=>item.id===activeConversationId)?.type==='GROUP'&&['OWNER','ADMIN'].includes(conversationMembers.find((x:any)=>x.id===user?.id)?.memberRole)&&<button type="button" onClick={addSelectedMembersToConversation} disabled={!selectedGroupMemberIds.length} className="mb-3 min-h-9 w-full border border-[#D7E6DB] px-3 text-[10px] font-bold text-[#066B4D] disabled:opacity-40">Ajouter les membres sélectionnés à ce groupe</button>}<p className="text-[10px] font-bold uppercase tracking-wide text-[#69766F]">Créer une conversation de groupe</p>
                <input aria-label="Nom du groupe de discussion" value={groupTitle} onChange={event=>setGroupTitle(event.target.value)} maxLength={80} placeholder="Nom du groupe" className="mt-2 h-10 w-full rounded-lg border border-[#E7F2EB] px-3 text-xs"/>
                <p className="mt-1 text-[10px] text-[#69766F]">{selectedGroupMemberIds.length} membre(s) sélectionné(s) · 2 minimum, 19 maximum</p>
                <button type="button" onClick={createGroupConversation} disabled={groupCreating||!keyReady||groupTitle.trim().length<3||selectedGroupMemberIds.length<2} className="mt-2 min-h-10 w-full bg-[#087F5B] px-3 text-xs font-bold text-white disabled:opacity-40">{groupCreating?'Création…':'Créer le groupe'}</button></div>
              {memberQuery.trim().length >= 2 && !memberSearching && memberResults.length === 0 && <p className="py-3 text-xs text-[#69766F]">Aucun membre actif trouvé.</p>}
              <div className="my-4 border-t border-[#F0EDF5]"/>
              <h3 className="text-xs font-extrabold text-[#202522]">Vos conversations</h3>
              {conversationsLoading ? <p className="py-5 text-center text-xs text-[#69766F]">Chargement…</p> : conversations.length === 0 ? <p className="py-5 text-center text-xs text-[#69766F]">Aucune conversation pour le moment.</p> : conversations.map(conversation => <button key={conversation.id} onClick={() => openConversation(conversation.id)} className={`mt-2 flex w-full items-center gap-3 rounded-xl p-3 text-left ${activeConversationId === conversation.id ? 'bg-[#E7F2EB]' : 'hover:bg-[#FCFDFC]'}`}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E7F2EB] text-xs font-bold text-[#087F5B]">{(conversation.type==='GROUP'?conversation.title:(conversation.participant?.fullName||'M')).slice(0,1).toUpperCase()}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold text-[#202522]">{conversation.type==='GROUP'?conversation.title:(conversation.participant?.fullName||'Membre')}</span><span className="block truncate text-[10px] text-[#69766F]">{conversation.type==='GROUP'?(conversation.memberCount+' participants'):(conversation.participant?.organizationName||'Établissement')}</span></span>
                {conversation.unreadCount > 0 && <span className="rounded-full bg-[#087F5B] px-2 py-1 text-[9px] font-bold text-white">{conversation.unreadCount}</span>}
              </button>)}
            </section>
            <section className="flex min-h-[420px] flex-col rounded-2xl border border-[#E7F2EB] bg-white p-4">
              <div className="flex items-center justify-between gap-2"><div><h2 className="text-sm font-extrabold text-[#202522]">{conversations.find(item=>item.id===activeConversationId)?.type==='GROUP'?(conversations.find(item=>item.id===activeConversationId)?.title||'Groupe'):'Conversation privée'}</h2>{conversations.find(item=>item.id===activeConversationId)?.type==='GROUP'&&<><p className="mt-1 text-[10px] text-[#69766F]">{conversationMembers.length} participants · messages chiffrés individuellement</p><div className="mt-2 flex flex-wrap gap-2">{conversationMembers.map((member:any)=><span key={member.id} className="inline-flex items-center gap-1 border border-[#E7F2EB] px-2 py-1 text-[9px] text-[#69766F]">{member.name}{member.memberRole==='OWNER'?' · propriétaire':''}{member.id!==user?.id&&member.memberRole!=='OWNER'&&['OWNER','ADMIN'].includes(conversationMembers.find((x:any)=>x.id===user?.id)?.memberRole)&&<>{conversationMembers.find((x:any)=>x.id===user?.id)?.memberRole==='OWNER'&&<button type="button" onClick={()=>changeGroupMemberRole(member.id,member.memberRole==='ADMIN'?'MEMBER':'ADMIN')} className="ml-1 font-semibold text-[#066B4D]">{member.memberRole==='ADMIN'?'Retirer admin':'Nommer admin'}</button>}<button type="button" onClick={()=>removeGroupMember(member.id)} className="ml-1 font-bold text-[#8A3030]">Retirer</button></>}</span>)}</div><button type="button" onClick={leaveGroupConversation} className="mt-2 text-[10px] font-semibold text-[#8A3030]">Quitter le groupe</button></>}</div>{activeConversationId&&conversations.find(item=>item.id===activeConversationId)?.type==='DIRECT'&&<div className="flex gap-1"><button type="button" onClick={()=>startCampusCall('AUDIO')} disabled={callStatus!=='idle'} className="min-h-9 border border-[#D7E6DB] px-2 text-[10px] font-bold text-[#066B4D]">Appel audio</button><button type="button" onClick={()=>startCampusCall('VIDEO')} disabled={callStatus!=='idle'} className="min-h-9 border border-[#D7E6DB] px-2 text-[10px] font-bold text-[#066B4D]">Vidéo</button></div>}</div><details className="mt-3 rounded-xl border border-[#E7F2EB] bg-[#FCFDFC] p-3"><summary className="cursor-pointer text-[11px] font-bold text-[#087F5B]">Sauvegarde et récupération de la clé privée</summary><p className="mt-2 text-[10px] leading-5 text-[#69766F]">La sauvegarde est chiffrée localement avec une phrase secrète. Ne partagez ni le fichier ni cette phrase. Sans sauvegarde, la perte de cet appareil peut rendre les anciens messages illisibles.</p><input aria-label="Phrase secrète de récupération" type="password" value={recoveryPassphrase} onChange={event => setRecoveryPassphrase(event.target.value)} placeholder="Phrase secrète (12 caractères minimum)" className="mt-2 h-9 w-full rounded-lg border border-[#E7F2EB] bg-white px-3 text-xs"/><div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={createKeyBackup} disabled={!keyReady || recoveryBusy || recoveryPassphrase.length < 12} className="rounded-lg bg-[#087F5B] px-3 py-2 text-[10px] font-bold text-white disabled:opacity-40">Télécharger la sauvegarde</button></div><textarea aria-label="Contenu de la sauvegarde de clé" value={recoveryBackup} onChange={event => setRecoveryBackup(event.target.value)} rows={3} placeholder="Coller ici le contenu du fichier de sauvegarde pour restaurer…" className="mt-3 w-full rounded-lg border border-[#E7F2EB] bg-white p-2 text-[10px]"/><button type="button" onClick={restoreKeyBackup} disabled={!recoveryBackup.trim() || recoveryBusy || recoveryPassphrase.length < 12} className="mt-2 rounded-lg border border-[#D7E6DB] px-3 py-2 text-[10px] font-bold text-[#087F5B] disabled:opacity-40">Restaurer cette clé sur cet appareil</button></details>
              {!activeConversationId ? <div className="flex flex-1 flex-col items-center justify-center text-center"><MessageCircle size={28} className="text-[#A8D5BA]"/><p className="mt-3 text-xs text-[#69766F]">Sélectionnez une conversation ou recherchez un membre.</p></div> :
                historyLoading ? <p className="flex-1 py-10 text-center text-xs text-[#69766F]">Chargement des messages…</p> :
                <div className="mt-4 flex-1 space-y-3 overflow-y-auto">{messageHasMore&&<div className="text-center"><button type="button" onClick={loadOlderCampusMessages} disabled={messageMoreLoading} className="min-h-8 border border-[#D7E6DB] px-3 text-[10px] font-semibold text-[#066B4D]">{messageMoreLoading?'Chargement…':'Afficher les messages précédents'}</button></div>}{messageHistory.length === 0 ? <p className="py-10 text-center text-xs text-[#69766F]">Cette conversation est vide.</p> : messageHistory.map(message => <div key={message.id} className={`max-w-[88%] rounded-xl p-3 text-xs ${message.senderId === user?.id ? 'ml-auto bg-[#E7F2EB] text-[#066B4D]' : 'bg-[#F4F7F4] text-[#514C61]'}`}><p className="whitespace-pre-wrap font-semibold">{decryptedMessages[message.id] || "[Message chiffré]"}</p>{(decryptedAttachments[message.id]||[]).map((attachment:any)=><div key={attachment.id} className="mt-2 flex items-center justify-between gap-2 border-t border-current/10 pt-2"><span className="min-w-0 truncate text-[10px]">{attachment.name} · {Math.ceil(attachment.size/1024)} Ko</span><button type="button" onClick={()=>downloadMessageAttachment(attachment)} className="shrink-0 text-[10px] font-bold underline">Déchiffrer et télécharger</button></div>)}<p className="mt-1 text-[10px] opacity-70">{new Date(message.createdAt).toLocaleString('fr-FR')}</p></div>)}</div>}
              {keyWarning && <div className="mt-4 rounded-xl border border-[#F0DDB8] bg-[#FFFAF0] p-3 text-[11px] leading-5 text-[#795B25]"><ShieldCheck size={14} className="mr-1 inline"/>{keyWarning}{pendingPeerFingerprint && <><p className="mt-2 break-all font-mono text-[10px]">{pendingPeerFingerprint.fingerprint}</p><button type="button" onClick={async () => { await acceptPeerKeyFingerprint(pendingPeerFingerprint.id, pendingPeerFingerprint.key); setPendingPeerFingerprint(null); setKeyWarning(""); if (activeConversationId) await openConversation(activeConversationId); }} className="mt-2 rounded-lg bg-[#087F5B] px-3 py-2 text-[10px] font-bold text-white">J’ai vérifié et j’accepte cette clé</button></>}</div>}{callHistory.length>0&&<div className="mt-3 border-t border-[#EEF3EF] pt-2"><p className="text-[10px] font-bold text-[#69766F]">Appels récents</p>{callHistory.slice(0,3).map((call:any)=><p key={call.id} className="mt-1 text-[10px] text-[#69766F]">{call.callType==='VIDEO'?'Vidéo':'Audio'} · {call.status} · {new Date(call.startedAt).toLocaleString('fr-FR')}</p>)}</div>}{callStatus!=='idle'&&<div className="mt-3 rounded-xl border border-[#D7E6DB] bg-[#FCFDFC] p-3"><p className="text-xs font-bold text-[#066B4D]">{callStatus==='incoming'?'Appel entrant':callStatus==='calling'?'Appel en cours de sonnerie':callStatus==='connected'?'Appel connecté':'Connexion à l’appel…'}</p>{incomingCall&&<div className="mt-2 flex gap-2"><button type="button" onClick={acceptCampusCall} className="min-h-9 bg-[#087F5B] px-3 text-xs font-bold text-white">Accepter</button><button type="button" onClick={declineCampusCall} className="min-h-9 border border-[#D7E6DB] px-3 text-xs font-bold text-[#8A3030]">Refuser</button></div>}{activeCall&&<div className="mt-2 space-y-2">{activeCall.callType==='VIDEO'&&<video ref={localVideoRef} autoPlay muted playsInline className="max-h-28 w-full bg-black object-cover"/>}{activeCall.callType==='VIDEO'?<video ref={remoteVideoRef} autoPlay playsInline className="max-h-40 w-full bg-black object-cover"/>:<audio ref={remoteAudioRef} autoPlay/>}<button type="button" onClick={endCampusCall} className="min-h-9 bg-[#8A3030] px-4 text-xs font-bold text-white">Terminer l’appel</button></div>}</div>}{!keyWarning && <form onSubmit={sendCampusMessage} className="mt-4 space-y-2 border-t border-[#F0EDF5] pt-3"><div className="flex gap-2"><input aria-label="Message à envoyer" value={messageDraft} onChange={event => setMessageDraft(event.target.value)} maxLength={4000} placeholder={keyReady ? "Écrire un message chiffré…" : "Initialisation des clés…"} disabled={!keyReady || messageSending} className="h-10 min-w-0 flex-1 rounded-xl border border-[#E7F2EB] px-3 text-xs outline-none focus:border-[#087F5B]"/><button type="submit" disabled={(!messageDraft.trim()&&!attachmentFiles.length) || !keyReady || messageSending} className="flex h-10 items-center gap-2 rounded-xl bg-[#087F5B] px-4 text-xs font-bold text-white disabled:opacity-40"><Send size={14}/>{messageSending ? "Envoi…" : "Envoyer"}</button></div><div className="flex flex-wrap items-center gap-2"><label className="cursor-pointer text-[10px] font-semibold text-[#066B4D]"><input type="file" multiple className="hidden" accept="image/*,application/pdf,audio/*,video/*" onChange={event=>{const chosen=Array.from(event.target.files||[]);if(chosen.length>5){showToast('Cinq pièces jointes maximum par message.','error');event.currentTarget.value='';return;}const oversized=chosen.find(file=>file.size>1_572_848);if(oversized){showToast(`${oversized.name} dépasse la limite de 1,5 Mo.`,'error');event.currentTarget.value='';return;}setAttachmentFiles(chosen);event.currentTarget.value='';}}/>Joindre des fichiers</label>{attachmentFiles.map((file,index)=><span key={`${file.name}-${file.lastModified}-${index}`} className="max-w-[220px] truncate text-[10px] text-[#69766F]">{file.name} · {Math.ceil(file.size/1024)} Ko <button type="button" onClick={()=>setAttachmentFiles(previous=>previous.filter((_,i)=>i!==index))} className="ml-1 font-bold text-[#8A3030]">Retirer</button></span>)}<span className="text-[10px] text-[#69766F]">Jusqu’à 5 fichiers chiffrés avant envoi · 1,5 Mo chacun</span></div></form>}
            </section>
          </div> : <div className="rounded-xl border border-[#E4E7EC] bg-white px-6 py-12 text-center"><p className="text-sm font-semibold text-[#303530]">Cette rubrique n’est pas disponible.</p></div>}
        </main>

        <aside className="hidden lg:block">
          <div className="sticky top-[92px] space-y-4">
            <div className="rounded-2xl border border-[#E7F2EB] bg-white p-4">
              <h2 className="text-xs font-extrabold text-[#202522]">Votre établissement</h2>
              <div className="mt-3 flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7F2EB] text-[#087F5B]"><GraduationCap size={20}/></div><div className="min-w-0"><p className="truncate text-xs font-bold">{organization?.name || 'Établissement'}</p><p className="mt-1 text-[10px] text-[#69766F]">Membre de CampusLink</p></div></div>
              <div className="mt-4 flex items-center gap-2 rounded-lg bg-[#F4F7F4] p-2.5 text-[10px] leading-4 text-[#69766F]"><ShieldCheck size={14} className="shrink-0 text-[#087F5B]"/>Votre accès dépend de votre compte scolaire actif.</div>
            </div>
            <div className="rounded-2xl border border-[#E7F2EB] bg-white p-4">
              <h2 className="text-xs font-extrabold text-[#202522]">À propos de CampusLink</h2>
              <p className="mt-2 text-[11px] leading-5 text-[#69766F]">Un espace privé pour les élèves, parents, enseignants et personnels des établissements inscrits sur School Haïti.</p>
              <p className="mt-3 text-[10px] font-semibold text-[#087F5B]">Connecter. Partager. Grandir.</p>
            </div>
          </div>
        </aside>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E7F2EB] bg-white/95 px-2 pb-[max(.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur lg:hidden" aria-label="Navigation principale">
        <div className="mx-auto grid max-w-xl grid-cols-5 items-end gap-1">
          {mobileNavigation.map(item => {
            const Icon = item.icon; const active = section === item.id;
            const isCreate = item.id === 'CREATE';
            return <button key={item.id} type="button" onClick={() => setSection(item.id)} aria-current={active ? 'page' : undefined} className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-semibold ${isCreate ? 'campuslink-mobile-create' : active ? 'text-[#087F5B]' : 'text-[#69766F]'}`}><Icon size={isCreate ? 21 : 18} strokeWidth={isCreate ? 2.5 : 2}/><span>{item.label}</span></button>;
          })}
        </div>
      </nav>
    </div>
  );
};

export default CampusLinkApp;
