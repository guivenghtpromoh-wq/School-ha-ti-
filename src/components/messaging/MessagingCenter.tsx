import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useCall } from '../CallModal';
import { GroupCallPanel } from './GroupCallPanel';
import { useToast } from '../../context/ToastContext';
import {
  apiFetch, getPrivateKey, encryptE2EEMessage, decryptE2EEMessage, checkPeerKeyFingerprint, acceptPeerKeyFingerprint, computeFingerprint,
} from '../../api/client';
import {
  ArrowLeft, Search, SquarePen, MoreVertical, LockKeyhole, Send, Phone, Video, Sun, Moon, Monitor,
  Paperclip, Smile, Mic, Users, MessageCircle, Settings, ShieldCheck, X,
  UserRound, CheckCheck, Plus, ChevronRight, FileText, Image as ImageIcon,
  Bell, Globe, CircleHelp, SlidersHorizontal,
} from './MessagingIcons';

type MessageTab = 'MESSAGES' | 'CONTACTS' | 'CALLS' | 'SETTINGS';
type Contact = { id: string; fullName: string; role: string; avatarUrl?: string; publicKeyE2ee?: string; conversationRole?: 'ADMIN' | 'MEMBER' };
type Conversation = {
  id: string; members?: Contact[]; peerId?: string; peerName?: string;
  peerPublicKey?: string; isGroup?: boolean; name?: string; description?: string; createdBy?: string; lastMessage?: string;
  createdAt?: string; updatedAt?: string; lastMessageAt?: string | null; lastMessageSenderId?: string | null; unreadCount?: number;
  pinnedAt?: string | null; archivedAt?: string | null; deletedAt?: string | null; lastReadAt?: string | null;
};
const roleLabels: Record<string, string> = {
  DIRECTION: 'Direction', ADMINISTRATION: 'Administration', COMPTABILITE: 'Comptabilité',
  RH: 'Ressources humaines', SERVICES_SCOLAIRES: 'Services scolaires',
  PROFESSEUR: 'Professeur', ELEVE: 'Élève', PARENT: 'Parent',
};
const initials = (value?: string) => (value || 'SH').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
const formatTime = (value?: string) => value ? new Date(value).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';

const Avatar: React.FC<{ name?: string; url?: string; size?: 'sm' | 'md' | 'lg'; tone?: number }> = ({ name, url, size = 'md', tone = 0 }) => {
  const sizes = { sm: 'h-9 w-9 text-[11px]', md: 'h-11 w-11 text-xs', lg: 'h-14 w-14 text-sm' };
  const tones = ['bg-[#DCEFE5] text-[#176B4C]', 'bg-[#E7EAF8] text-[#4C6099]', 'bg-[#F8EBDD] text-[#98632D]', 'bg-[#EDE5F5] text-[#75519A]'];
  return <div className={`relative ${sizes[size]} shrink-0 overflow-hidden rounded-full ${tones[tone % tones.length]} flex items-center justify-center font-bold`}>
    {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : initials(name)}
  </div>;
};

const SecureMessagingAttachment: React.FC<{ attachmentUrl: string; mimeType: string; fileName: string; senderPublicKey: string; userId: string }> = ({ attachmentUrl, mimeType, fileName, senderPublicKey, userId }) => {
  const [blobUrl, setBlobUrl] = useState('');
  const [displayFileName, setDisplayFileName] = useState(fileName);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    let cancelled = false;
    let createdUrl = '';
    setStatus('loading'); setBlobUrl(''); setDisplayFileName(fileName);
    const load = async () => {
      try {
        const response = await fetch(attachmentUrl, { credentials: 'include' });
        if (!response.ok) throw new Error('Téléchargement protégé indisponible.');
        const declaredLength = Number(response.headers.get('Content-Length') || 0);
        if (declaredLength > 15 * 1024 * 1024) throw new Error('Pièce jointe chiffrée trop volumineuse.');
        const containerText = await response.text();
        if (containerText.length > 15 * 1024 * 1024) throw new Error('Pièce jointe chiffrée trop volumineuse.');
        const encryptedContainer = JSON.parse(containerText);
        const envelope = encryptedContainer?.envelopes?.[userId];
        if (encryptedContainer?.v !== 2 || encryptedContainer?.mimeType !== mimeType ||
            !Number.isSafeInteger(encryptedContainer?.fileSize) || encryptedContainer.fileSize < 1 || encryptedContainer.fileSize > 10 * 1024 * 1024 ||
            typeof envelope?.ciphertext !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(envelope.ciphertext) ||
            typeof envelope?.iv !== 'string' || !/^[A-Za-z0-9+/]{16}$/.test(envelope.iv) ||
            typeof encryptedContainer?.payload?.ciphertext !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(encryptedContainer.payload.ciphertext) ||
            typeof encryptedContainer?.payload?.iv !== 'string') throw new Error('Enveloppe chiffrée invalide ou clé absente pour ce compte.');
        const privateKey = await getPrivateKey(userId);
        if (!privateKey) throw new Error('Clé privée de chiffrement indisponible.');
        const keyBase64 = await decryptE2EEMessage(envelope.ciphertext, envelope.iv, privateKey, senderPublicKey);
        if (!keyBase64 || keyBase64 === '[Message chiffré illisible]') throw new Error('Déchiffrement de la clé média impossible.');
        const decodeBase64 = (value: string) => { const binary = atob(value); const bytes = new Uint8Array(binary.length); for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index); return bytes; };
        const payloadIv = decodeBase64(encryptedContainer.payload.iv);
        const payloadCiphertext = decodeBase64(encryptedContainer.payload.ciphertext);
        if (payloadIv.byteLength !== 12 || payloadCiphertext.byteLength !== encryptedContainer.fileSize + 16) throw new Error('Contenu chiffré incomplet ou invalide.');
        const aesKey = await window.crypto.subtle.importKey('raw', decodeBase64(keyBase64), { name: 'AES-GCM' }, false, ['decrypt']);
        const plainBytes = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: payloadIv }, aesKey, payloadCiphertext);
        if (encryptedContainer.fileName && typeof encryptedContainer.fileName.ciphertext === 'string' && typeof encryptedContainer.fileName.iv === 'string') {
          const encryptedName = decodeBase64(encryptedContainer.fileName.ciphertext);
          const nameIv = decodeBase64(encryptedContainer.fileName.iv);
          if (nameIv.byteLength !== 12 || encryptedName.byteLength > 1024) throw new Error('Nom de fichier chiffré invalide.');
          const nameBytes = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: nameIv }, aesKey, encryptedName);
          const decryptedName = new TextDecoder().decode(nameBytes).split(/[\\/]/).pop()?.replace(/[\\u0000-\\u001F\\u007F]/g, '').slice(0, 180);
          if (!cancelled && decryptedName) setDisplayFileName(decryptedName);
        }
        if (cancelled) return;
        createdUrl = URL.createObjectURL(new Blob([plainBytes], { type: mimeType }));
        setBlobUrl(createdUrl);
        setStatus('ready');
      } catch { if (!cancelled) setStatus('error'); }
    };
    void load();
    return () => { cancelled = true; if (createdUrl) URL.revokeObjectURL(createdUrl); };
  }, [attachmentUrl, mimeType, senderPublicKey, userId]);
  if (status === 'loading') return <div className="mb-2 rounded-lg bg-black/5 px-3 py-2 text-[10px] opacity-70">Déchiffrement de la pièce jointe…</div>;
  if (status === 'error' || !blobUrl) return <div className="mb-2 rounded-lg bg-black/5 px-3 py-2 text-[10px]">Pièce jointe chiffrée — impossible à déchiffrer sur cet appareil.</div>;
  if (mimeType.startsWith('image/') && mimeType !== 'image/heic' && mimeType !== 'image/heif') return <a href={blobUrl} target="_blank" rel="noreferrer"><img src={blobUrl} alt={displayFileName} loading="lazy" className="mb-2 max-h-72 max-w-full rounded-lg object-contain"/></a>;
  if (mimeType.startsWith('video/')) return <video src={blobUrl} controls playsInline className="mb-2 max-h-72 max-w-full rounded-lg"/>;
  if (mimeType.startsWith('audio/')) return <audio src={blobUrl} controls className="mb-2 max-w-full"/>;
  return <a href={blobUrl} download={displayFileName} className="mb-2 flex items-center gap-2 rounded-lg bg-black/5 px-3 py-2 text-[11px] underline"><FileText className="h-4 w-4"/>{displayFileName || 'Télécharger le document'}</a>;
};

export const MessagingCenter: React.FC<{ onExit?: () => void }> = ({ onExit }) => {
  const { user, organization } = useAuth();
  const { language, setLanguage } = useLanguage();
  const tr = (fr: string, ht: string) => language === 'ht' ? ht : fr;
  const { startCall } = useCall();
  const { showToast } = useToast();
  const [tab, setTab] = useState<MessageTab>('MESSAGES');
  const [ownKeyFingerprint, setOwnKeyFingerprint] = useState('');
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => { try { return localStorage.getItem('sh-message-notifications:' + (user?.id || 'guest')) === 'true' && typeof Notification !== 'undefined' && Notification.permission === 'granted'; } catch { return false; } });
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const serviceWorkerRef = useRef<ServiceWorkerRegistration | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!user?.publicKeyE2ee) { setOwnKeyFingerprint(''); return () => { cancelled = true; }; }
    void computeFingerprint(user.publicKeyE2ee).then((fingerprint) => {
      if (!cancelled) setOwnKeyFingerprint(fingerprint);
    }).catch(() => { if (!cancelled) setOwnKeyFingerprint(''); });
    return () => { cancelled = true; };
  }, [user?.publicKeyE2ee]);
  const copyOwnKeyFingerprint = async () => {
    if (!ownKeyFingerprint) return;
    try { await navigator.clipboard.writeText(ownKeyFingerprint); showToast('Empreinte copiée.', 'success'); }
    catch { showToast('Copie indisponible sur cet appareil.', 'error'); }
  };
  const [realtimeMessageVersion, setRealtimeMessageVersion] = useState(0);
  const [incomingGroupCall, setIncomingGroupCall] = useState<{ id: string; title: string; body: string; link: string; createdAt: string } | null>(null);
  const notifiedIdsRef = useRef<Set<string>>(new Set());
  const seenRealtimeMessageIdsRef = useRef<Set<string>>(new Set());
  const seenRealtimeInvitationIdsRef = useRef<Set<string>>(new Set());
  const notificationSessionStartedAtRef = useRef(Date.now());
  const dismissedGroupCallIdsRef = useRef<Set<string>>(new Set());
  const rememberBoundedId = (collection: Set<string>, value: string, limit = 500) => {
    collection.add(value);
    if (collection.size > limit) {
      const oldest = collection.values().next().value;
      if (oldest) collection.delete(oldest);
    }
  };
  const showMessagingSystemNotification = async (title: string, body: string, id: string, link: string) => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const options: NotificationOptions = { body, tag: id, data: { link }, icon: '/school-haiti.svg', badge: '/school-haiti.svg' };
    if ('serviceWorker' in navigator) {
      try {
        const registration = serviceWorkerRef.current || await navigator.serviceWorker.register('/messaging-sw.js', { scope: '/' });
        serviceWorkerRef.current = registration;
        await registration.showNotification(title, options);
        return;
      } catch { /* Fall back to the browser notification API where supported. */ }
    }
    try {
      const notification = new Notification(title, options);
      notification.onclick = () => { window.focus(); if (link) window.location.assign(link); notification.close(); };
    } catch { /* Some mobile browsers require a service worker for system notifications. */ }
  };
  const [theme, setTheme] = useState<'light' | 'dark' | 'amoled'>(() => {
    try { const saved = localStorage.getItem(`school-haiti-messages-theme:${user?.id || 'guest'}`); return saved === 'dark' || saved === 'amoled' ? saved : 'light'; } catch { return 'light'; }
  });

  const notificationPreferenceLoadedForUserRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user?.id) return;
    if (notificationPreferenceLoadedForUserRef.current !== user.id) {
      notificationPreferenceLoadedForUserRef.current = user.id;
      try {
        const enabled = localStorage.getItem('sh-message-notifications:' + user.id) === 'true' &&
          typeof Notification !== 'undefined' && Notification.permission === 'granted';
        setNotificationsEnabled(enabled);
      } catch { setNotificationsEnabled(false); }
      return;
    }
    try { localStorage.setItem('sh-message-notifications:' + user.id, String(notificationsEnabled)); } catch {}
  }, [notificationsEnabled, user?.id]);
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    void (async () => {
      try {
        const registration = 'serviceWorker' in navigator
          ? serviceWorkerRef.current || await navigator.serviceWorker.getRegistration('/')
          : undefined;
        const subscription = registration && 'PushManager' in window
          ? await registration.pushManager.getSubscription()
          : null;
        const endpoint = subscription?.endpoint || '';
        const config = await apiFetch<{ enabled: boolean; subscribed: boolean }>(
          '/messaging/push/config?endpoint=' + encodeURIComponent(endpoint),
        );
        if (!cancelled) setNotificationsEnabled(
          Boolean(endpoint) && config.enabled && config.subscribed &&
          typeof Notification !== 'undefined' && Notification.permission === 'granted',
        );
      } catch {
        if (!cancelled) setNotificationsEnabled(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    const refreshNotifications = async () => {
      try {
        const result = await apiFetch<{ unreadCount: number; notifications: Array<{ id: string; title: string; body: string; link?: string; createdAt: string }> }>('/messaging/notifications');
        if (cancelled) return;
        setUnreadNotificationCount(result.unreadCount || 0);
        const incoming = [...(result.notifications || [])].reverse().find((item) =>
          Boolean(item.link?.includes('groupCall=')) &&
          Date.now() - new Date(item.createdAt).getTime() < 5 * 60 * 1000 &&
          !dismissedGroupCallIdsRef.current.has(item.id)
        );
        if (incoming) setIncomingGroupCall(current => current || { ...incoming, link: incoming.link || '' });
        if (notificationsEnabled && document.visibilityState !== 'visible' && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          let hasPushSubscription = false;
          if ('serviceWorker' in navigator && 'PushManager' in window) {
            try {
              const registration = serviceWorkerRef.current || await navigator.serviceWorker.getRegistration('/');
              hasPushSubscription = Boolean(await registration?.pushManager.getSubscription());
            } catch { hasPushSubscription = false; }
          }
          if (!hasPushSubscription) for (const item of [...(result.notifications || [])].reverse()) {
            if (notifiedIdsRef.current.has(item.id) || dismissedGroupCallIdsRef.current.has(item.id)) continue;
            rememberBoundedId(notifiedIdsRef.current, item.id);
            const createdAt = Date.parse(item.createdAt || '');
            if (!Number.isFinite(createdAt) || createdAt < notificationSessionStartedAtRef.current - 60000) continue;
            const notificationOptions: NotificationOptions = { body: item.body, tag: item.id, data: { link: item.link || '' }, icon: '/school-haiti.svg', badge: '/school-haiti.svg' };
            if ('serviceWorker' in navigator) {
              try {
                const registration = serviceWorkerRef.current || await navigator.serviceWorker.register('/messaging-sw.js', { scope: '/' });
                serviceWorkerRef.current = registration;
                await registration.showNotification(item.title, notificationOptions);
              } catch {
                const notification = new Notification(item.title, notificationOptions);
                notification.onclick = () => { window.focus(); if (item.link) window.location.assign(item.link); notification.close(); };
              }
            } else {
              const notification = new Notification(item.title, notificationOptions);
              notification.onclick = () => { window.focus(); if (item.link) window.location.assign(item.link); notification.close(); };
            }
          }
        }
      } catch { /* Notification polling must not interrupt messaging. */ }
    };
    void refreshNotifications();
    const timer = window.setInterval(() => { void refreshNotifications(); }, 20000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [user?.id, notificationsEnabled]);
  useEffect(() => {
    if (!incomingGroupCall) return;
    const expiresIn = 5 * 60 * 1000 - (Date.now() - Date.parse(incomingGroupCall.createdAt));
    if (expiresIn <= 0) { setIncomingGroupCall(null); return; }
    const timer = window.setTimeout(() => setIncomingGroupCall(null), expiresIn);
    return () => window.clearTimeout(timer);
  }, [incomingGroupCall?.id]);

  const [wallpaper, setWallpaper] = useState<'plain' | 'sage' | 'sand' | 'midnight' | 'custom'>(() => { try { const value = localStorage.getItem('sh-message-wallpaper:' + (user?.id || 'guest')); return value === 'sage' || value === 'sand' || value === 'midnight' || value === 'custom' ? value : 'plain'; } catch { return 'plain'; } });
  const [wallpaperImage, setWallpaperImage] = useState<string>(() => { try { return localStorage.getItem('sh-message-wallpaper-image:' + (user?.id || 'guest')) || ''; } catch { return ''; } });
  const [bubblePalette, setBubblePalette] = useState<'emerald' | 'ocean' | 'violet' | 'slate'>(() => { try { return (localStorage.getItem('sh-message-bubbles:' + (user?.id || 'guest')) as any) || 'emerald'; } catch { return 'emerald'; } });
  const [bubbleShape, setBubbleShape] = useState<'soft' | 'round' | 'square'>(() => { try { return (localStorage.getItem('sh-message-shape:' + (user?.id || 'guest')) as any) || 'soft'; } catch { return 'soft'; } });
  const visualPreferencesLoadedForUserRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user?.id) return;
    if (visualPreferencesLoadedForUserRef.current !== user.id) {
      visualPreferencesLoadedForUserRef.current = user.id;
      try {
        const savedTheme = localStorage.getItem('school-haiti-messages-theme:' + user.id);
        setTheme(savedTheme === 'dark' || savedTheme === 'amoled' ? savedTheme : 'light');
        const savedWallpaper = localStorage.getItem('sh-message-wallpaper:' + user.id);
        setWallpaper(savedWallpaper === 'sage' || savedWallpaper === 'sand' || savedWallpaper === 'midnight' || savedWallpaper === 'custom' ? savedWallpaper : 'plain');
        setWallpaperImage(localStorage.getItem('sh-message-wallpaper-image:' + user.id) || '');
        const savedPalette = localStorage.getItem('sh-message-bubbles:' + user.id);
        setBubblePalette(savedPalette === 'ocean' || savedPalette === 'violet' || savedPalette === 'slate' ? savedPalette : 'emerald');
        const savedShape = localStorage.getItem('sh-message-shape:' + user.id);
        setBubbleShape(savedShape === 'round' || savedShape === 'square' ? savedShape : 'soft');
      } catch {
        setTheme('light'); setWallpaper('plain'); setWallpaperImage(''); setBubblePalette('emerald'); setBubbleShape('soft');
      }
      return;
    }
    try {
      localStorage.setItem('school-haiti-messages-theme:' + user.id, theme);
      localStorage.setItem('sh-message-wallpaper:' + user.id, wallpaper);
      localStorage.setItem('sh-message-bubbles:' + user.id, bubblePalette);
      localStorage.setItem('sh-message-shape:' + user.id, bubbleShape);
      if (wallpaperImage) localStorage.setItem('sh-message-wallpaper-image:' + user.id, wallpaperImage);
      else localStorage.removeItem('sh-message-wallpaper-image:' + user.id);
    } catch {}
  }, [theme, wallpaper, wallpaperImage, bubblePalette, bubbleShape, user?.id]);
  const wallpaperStyles: Record<typeof wallpaper, React.CSSProperties> = { plain: { backgroundColor: theme === 'amoled' ? '#000' : theme === 'dark' ? '#101512' : '#F4F7F4' }, sage: { backgroundColor: theme === 'light' ? '#E8F1E9' : theme === 'amoled' ? '#000' : '#121A15', backgroundImage: 'radial-gradient(circle,' + (theme === 'light' ? '#9ABBA522' : '#7FAF8B18') + ' 1px,transparent 2px)', backgroundSize: '22px 22px' }, sand: { backgroundColor: theme === 'light' ? '#F3EDE2' : theme === 'amoled' ? '#000' : '#191713', backgroundImage: 'repeating-linear-gradient(135deg,' + (theme === 'light' ? '#E7DCCB' : '#B9A98B16') + ' 0 7px,transparent 7px 14px)' }, midnight: { backgroundColor: '#07131B', backgroundImage: 'radial-gradient(circle at 20% 20%,#2D607044,transparent 40%),radial-gradient(circle at 80% 75%,#244C6544,transparent 42%)' }, custom: wallpaperImage ? { backgroundColor: '#101512', backgroundImage: 'linear-gradient(#0002,#0002),url(' + wallpaperImage + ')', backgroundPosition: 'center', backgroundSize: 'cover' } : { backgroundColor: theme === 'amoled' ? '#000' : theme === 'dark' ? '#101512' : '#F4F7F4' } };
  const bubbleColors = { emerald: { mine: '#0B6747', other: theme === 'light' ? '#FFFFFF' : '#202B23', border: theme === 'light' ? '#E4EBE5' : '#334238' }, ocean: { mine: '#1766A5', other: theme === 'light' ? '#FFFFFF' : '#202E3A', border: theme === 'light' ? '#DCE8F0' : '#30495C' }, violet: { mine: '#6846A5', other: theme === 'light' ? '#FFFFFF' : '#30263D', border: theme === 'light' ? '#E7DFF0' : '#49365E' }, slate: { mine: '#46545F', other: theme === 'light' ? '#FFFFFF' : '#2A2E32', border: theme === 'light' ? '#E1E5E8' : '#3B4146' } }[bubblePalette];
  const bubbleRadius = bubbleShape === 'round' ? '26px' : bubbleShape === 'square' ? '8px' : '18px';
  const acceptIncomingGroupCall = () => {
    if (!incomingGroupCall) return;
    if (checkingPeerKeys || !isKeyTrustVerified) { showToast('Vérifiez les empreintes de chiffrement avant de rejoindre cet appel.', 'error'); return; }
    try {
      const callAge = Date.now() - Date.parse(incomingGroupCall.createdAt);
      if (!Number.isFinite(callAge) || callAge < 0 || callAge > 5 * 60 * 1000) throw new Error('Cet appel de groupe a expiré.');
      const url = new URL(incomingGroupCall.link, window.location.origin);
      const conversationId = url.searchParams.get('conversation');
      const callType = url.searchParams.get('groupCall');
      const conversation = conversations.find(item => item.id === conversationId && item.isGroup);
      if (!conversation || (callType !== 'audio' && callType !== 'video')) throw new Error('Cet appel n’est plus disponible.');
      setActiveConvId(conversation.id);
      setTab('MESSAGES');
      setGroupCallType(callType === 'audio' ? 'AUDIO' : 'VIDEO');
      rememberBoundedId(dismissedGroupCallIdsRef.current, incomingGroupCall.id, 100);
      setIncomingGroupCall(null);
    } catch (error: any) {
      showToast(error.message || 'Impossible de rejoindre cet appel.', 'error');
      rememberBoundedId(dismissedGroupCallIdsRef.current, incomingGroupCall.id, 100);
      setIncomingGroupCall(null);
    }
  };
  const dismissIncomingGroupCall = () => {
    if (incomingGroupCall) rememberBoundedId(dismissedGroupCallIdsRef.current, incomingGroupCall.id, 100);
    setIncomingGroupCall(null);
  };

  const handleWallpaperUpload = (file?: File) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      showToast('Choisissez une image JPG, PNG ou WebP de 10 Mo maximum.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => showToast('Impossible de lire cette image.', 'error');
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => showToast('Le fichier sélectionné n’est pas une image valide.', 'error');
      image.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d');
        if (!context) { showToast('Préparation de l’image impossible.', 'error'); return; }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/jpeg', 0.68);
        if (compressed.length > 550000) { showToast('Cette image reste trop volumineuse après compression. Choisissez une autre image.', 'error'); return; }
        setWallpaperImage(compressed);
        setWallpaper('custom');
        showToast('Fond de discussion mis à jour.', 'success');
      };
      image.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [hasMoreConversations, setHasMoreConversations] = useState(false);
  const [loadingMoreConversations, setLoadingMoreConversations] = useState(false);
  const conversationPageRef = useRef(1);
  const includeDeletedModeRef = useRef(false);
  const includeDeletedIdRef = useRef<string | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const activeConvIdRef = useRef<string | null>(null);
  useEffect(() => { activeConvIdRef.current = activeConvId; }, [activeConvId]);
  const [messages, setMessages] = useState<any[]>([]);
  const [decryptedTextMap, setDecryptedTextMap] = useState<Record<string, string>>({});
  const [unverifiedPeerKeys, setUnverifiedPeerKeys] = useState<Array<{ id: string; name: string; publicKey: string; currentFingerprint: string; previousFingerprint?: string; error?: string }>>([]);
  const [checkingPeerKeys, setCheckingPeerKeys] = useState(false);
  const [verifiedPeerKeySignature, setVerifiedPeerKeySignature] = useState('');
  const [inputText, setInputText] = useState('');
  const [pendingAttachment, setPendingAttachment] = useState<{ id: string; conversationId: string; fileName: string; mimeType: string; fileSize: number; attachmentUrl: string } | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const recordingChunksRef = useRef<BlobPart[]>([]);
  const mountedRef = useRef(true);
  const activeConversationIdRef = useRef<string | null>(activeConvId);
  const recordingConversationIdRef = useRef<string | null>(null);
  activeConversationIdRef.current = activeConvId;


  const [search, setSearch] = useState('');
  const [messageSearch, setMessageSearch] = useState('');
  const [showMessageSearch, setShowMessageSearch] = useState(false);
  const [messageSearchLoading, setMessageSearchLoading] = useState(false);
  const messageSearchRef = useRef('');
  useEffect(() => { messageSearchRef.current = messageSearch; }, [messageSearch]);
  const [contactSearch, setContactSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'DIRECT' | 'GROUP'>('ALL');
  const [viewFilter, setViewFilter] = useState<'INBOX' | 'ARCHIVED'>('INBOX');
  const [loading, setLoading] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [showNewMessage, setShowNewMessage] = useState(false);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [selectedGroupMembers, setSelectedGroupMembers] = useState<string[]>([]);
  const [groupContacts, setGroupContacts] = useState<Contact[]>([]);
  const [groupSearch, setGroupSearch] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [showAddGroupMembers, setShowAddGroupMembers] = useState(false);
  const [addingGroupMembers, setAddingGroupMembers] = useState(false);
  const [editingGroup, setEditingGroup] = useState(false);
  const [savingGroup, setSavingGroup] = useState(false);
  const [editGroupName, setEditGroupName] = useState('');
  const [editGroupDescription, setEditGroupDescription] = useState('');
  const [newMessageSearch, setNewMessageSearch] = useState('');
  const [newMessageContacts, setNewMessageContacts] = useState<Contact[]>([]);
  const [searchingContacts, setSearchingContacts] = useState(false);
  const [groupInvitations, setGroupInvitations] = useState<Array<{ id: string; conversationId: string; groupName: string; inviterName: string; createdAt: string }>>([]);
  const [showInvitations, setShowInvitations] = useState(false);
  const [sendingInvitations, setSendingInvitations] = useState(false);
  const [invitationMode, setInvitationMode] = useState<'ADD' | 'INVITE'>('ADD');

  const [showConversationInfo, setShowConversationInfo] = useState(false);
  const [groupCallType, setGroupCallType] = useState<'AUDIO' | 'VIDEO' | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const stickToLatestRef = useRef(true);

  const requestedHiddenConversationRef = useRef<string | null>(null);
  const hiddenConversationActiveRef = useRef<string | null>(null);
  const normalizeConversationRows = (rows: any[]) => rows.map((conversation) => {
    const peer = Array.isArray(conversation.members)
      ? conversation.members.find((member: Contact) => member.id !== user?.id)
      : undefined;
    return {
      ...conversation,
      peerId: peer?.id || conversation.peerId,
      peerName: conversation.isGroup ? (conversation.name || 'Groupe') : (peer?.fullName || conversation.peerName),
      peerPublicKey: peer?.publicKeyE2ee || conversation.peerPublicKey,
    };
  });

  const buildConversationPageQuery = (page: number) => {
    const params = new URLSearchParams({ page: String(page), limit: '50', paginated: 'true' });
    if (includeDeletedIdRef.current) params.set('includeDeletedId', includeDeletedIdRef.current);
    else if (includeDeletedModeRef.current) params.set('includeDeleted', 'true');
    return '/conversations?' + params.toString();
  };

  const loadConversations = async (keepSelection = true, silent = false, includeDeleted = false, includeDeletedId?: string) => {
    const requestedHiddenId = includeDeletedId || hiddenConversationActiveRef.current || undefined;
    includeDeletedModeRef.current = includeDeleted;
    includeDeletedIdRef.current = requestedHiddenId || null;
    const previouslyLoadedPage = conversationPageRef.current;
    const preserveLoadedPages = keepSelection && previouslyLoadedPage > 1;
    if (!silent && !preserveLoadedPages) conversationPageRef.current = 1;
    if (!silent) setLoading(true);
    try {
      const result = await apiFetch<{ data: Conversation[]; pagination: { hasMore: boolean; totalPages: number } }>(buildConversationPageQuery(1));
      const normalized = normalizeConversationRows(Array.isArray(result.data) ? result.data : []);
      const visibleConversations = normalized.filter((conversation) => !conversation.deletedAt || includeDeleted || conversation.id === requestedHiddenId);
      if (previouslyLoadedPage > 1 && (silent || preserveLoadedPages)) {
        setConversations((current) => {
          const byId = new Map(current.map((conversation) => [conversation.id, conversation]));
          visibleConversations.forEach((conversation) => byId.set(conversation.id, conversation));
          return Array.from(byId.values()).filter((conversation) => !conversation.deletedAt || includeDeleted || conversation.id === requestedHiddenId);
        });
      } else {
        setConversations(visibleConversations);
      }
      setHasMoreConversations(previouslyLoadedPage > 1 && (silent || preserveLoadedPages)
        ? previouslyLoadedPage < (result.pagination?.totalPages || 0)
        : result.pagination?.hasMore === true);
      if (!keepSelection || (!silent && !visibleConversations.some((item) => item.id === activeConvId) && !conversations.some((item) => item.id === activeConvId))) {
        setActiveConvId(visibleConversations[0]?.id || null);
      }
    } catch (err: any) {
      showToast(err.message || 'Impossible de charger les conversations.', 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const loadMoreConversations = async () => {
    if (loadingMoreConversations || !hasMoreConversations) return;
    const nextPage = conversationPageRef.current + 1;
    setLoadingMoreConversations(true);
    try {
      const result = await apiFetch<{ data: Conversation[]; pagination: { hasMore: boolean; totalPages: number } }>(buildConversationPageQuery(nextPage));
      const normalized = normalizeConversationRows(Array.isArray(result.data) ? result.data : []);
      setConversations((current) => {
        const byId = new Map(current.map((conversation) => [conversation.id, conversation]));
        normalized.forEach((conversation) => {
          if (!conversation.deletedAt || includeDeletedModeRef.current || conversation.id === includeDeletedIdRef.current) {
            byId.set(conversation.id, conversation);
          }
        });
        return Array.from(byId.values());
      });
      conversationPageRef.current = nextPage;
      setHasMoreConversations(result.pagination?.hasMore === true);
    } catch (err: any) {
      showToast(err.message || 'Impossible de charger davantage de conversations.', 'error');
    } finally {
      setLoadingMoreConversations(false);
    }
  };

  useEffect(() => { void loadConversations(); }, []);
  const loadConversationsRef = useRef(loadConversations);
  useEffect(() => { loadConversationsRef.current = loadConversations; });
  useEffect(() => {
    const hiddenId = hiddenConversationActiveRef.current;
    if (hiddenId && activeConvId !== hiddenId) {
      hiddenConversationActiveRef.current = null;
      void loadConversationsRef.current(true, true, false);
    }
  }, [activeConvId]);
  useEffect(() => {
    if (!user?.id) return;
    let disposed = false;
    let socket: WebSocket | null = null;
    let retryTimer: number | undefined;
    let attempts = 0;
    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(protocol + '//' + window.location.host + '/ws/signaling');
      socket.onopen = () => { attempts = 0; };
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          if (message.type === 'GROUP_INVITATION_RESOLVED' && typeof message.invitationId === 'string') {
            setGroupInvitations((items) => items.filter((item) => item.id !== message.invitationId));
            return;
          }
          if (message.type === 'CONVERSATION_PREFERENCE_UPDATED' && typeof message.conversationId === 'string') {
            if (typeof message.unreadCount === 'number') setUnreadNotificationCount(message.unreadCount);
            if (message.key === 'deleted' && message.value === true && activeConvIdRef.current === message.conversationId) {
              setActiveConvId(null);
              setMessages([]);
              setDecryptedTextMap({});
              setPendingAttachment(null);
            }
            void loadConversationsRef.current(true, true);
            return;
          }
          if (message.type === 'GROUP_MEMBERS_UPDATED' && typeof message.conversationId === 'string') {
            if (message.conversationId === activeConvIdRef.current) setRealtimeMessageVersion((value) => value + 1);
            void loadConversationsRef.current(true, true);
            return;
          }
          if (message.type === 'GROUP_MEMBER_REMOVED' && typeof message.conversationId === 'string') {
            setConversations((items) => items.filter((item) => item.id !== message.conversationId));
            if (activeConvIdRef.current === message.conversationId) {
              setActiveConvId(null);
              setMessages([]);
              setDecryptedTextMap({});
              setPendingAttachment(null);
              setGroupCallType(null);
            }
            return;
          }
          if (message.type === 'GROUP_INVITATION' && typeof message.conversationId === 'string' && typeof message.invitationId === 'string') {
            if (seenRealtimeInvitationIdsRef.current.has(message.invitationId)) return;
            rememberBoundedId(seenRealtimeInvitationIdsRef.current, message.invitationId);
            const invitation = {
              id: message.invitationId,
              conversationId: message.conversationId,
              groupName: String(message.groupName || 'Groupe'),
              inviterName: String(message.inviterName || 'Un administrateur'),
              createdAt: typeof message.createdAt === 'string' ? message.createdAt : new Date().toISOString(),
            };
            setGroupInvitations((items) => items.some((item) => item.id === invitation.id) ? items : [invitation, ...items].slice(0, 50));
            setUnreadNotificationCount((value) => value + 1);
            if (notificationsEnabled && document.visibilityState !== 'visible' &&
                typeof Notification !== 'undefined' && Notification.permission === 'granted' &&
                typeof message.notificationId === 'string' && !notifiedIdsRef.current.has(message.notificationId)) {
              rememberBoundedId(notifiedIdsRef.current, message.notificationId);
              void showMessagingSystemNotification(
                'Invitation à un groupe',
                invitation.inviterName + ' vous invite à rejoindre « ' + invitation.groupName + ' ».',
                message.notificationId,
                '/messagerie?invitation=' + encodeURIComponent(invitation.conversationId),
              );
            }
            return;
          }
          if (message.type === 'GROUP_CALL_INVITE' && typeof message.conversationId === 'string') {
            const notificationId = typeof message.notificationId === 'string' ? message.notificationId : String(message.callId || message.conversationId);
            const createdAt = typeof message.createdAt === 'string' ? message.createdAt : new Date().toISOString();
            if (!dismissedGroupCallIdsRef.current.has(notificationId) && Date.now() - Date.parse(createdAt) < 5 * 60 * 1000) {
              setIncomingGroupCall((current) => current || {
                id: notificationId,
                title: String(message.title || 'Appel de groupe entrant'),
                body: String(message.body || 'Un membre a démarré un appel de groupe.'),
                link: typeof message.link === 'string' ? message.link : '/messagerie?conversation=' + encodeURIComponent(message.conversationId),
                createdAt,
              });
            }
            if (notificationsEnabled && document.visibilityState !== 'visible' &&
                typeof Notification !== 'undefined' && Notification.permission === 'granted' &&
                !notifiedIdsRef.current.has(notificationId) &&
                !dismissedGroupCallIdsRef.current.has(notificationId)) {
              rememberBoundedId(notifiedIdsRef.current, notificationId);
              void showMessagingSystemNotification(
                String(message.title || 'Appel de groupe entrant'),
                String(message.body || 'Un membre a démarré un appel de groupe.'),
                notificationId,
                typeof message.link === 'string' ? message.link : '',
              );
            }
            return;
          }
          if (typeof message.conversationId !== 'string') return;
          if (message.type === 'MESSAGE_READ') {
            if (message.conversationId === activeConvIdRef.current) setRealtimeMessageVersion((value) => value + 1);
            return;
          }
          if (message.type !== 'NEW_MESSAGE') return;
          if (typeof message.messageId === 'string' && seenRealtimeMessageIdsRef.current.has(message.messageId)) return;
          if (typeof message.messageId === 'string') rememberBoundedId(seenRealtimeMessageIdsRef.current, message.messageId);
          if (message.conversationId === activeConvIdRef.current) setRealtimeMessageVersion((value) => value + 1);
          if (message.senderId !== user.id) {
            setUnreadNotificationCount((value) => value + 1);
            if (notificationsEnabled && document.visibilityState !== 'visible' &&
                typeof Notification !== 'undefined' && Notification.permission === 'granted' &&
                typeof message.messageId === 'string' && !notifiedIdsRef.current.has(message.messageId)) {
              rememberBoundedId(notifiedIdsRef.current, message.messageId);
              const notificationId = typeof message.notificationId === 'string' ? message.notificationId : message.messageId;
              rememberBoundedId(notifiedIdsRef.current, notificationId);
              void showMessagingSystemNotification(
                'Nouveau message',
                'Vous avez reçu un nouveau message chiffré.',
                notificationId,
                '/messagerie?conversation=' + encodeURIComponent(message.conversationId),
              );
            }
          }
          void loadConversationsRef.current(true, true);
        } catch { /* Ignore unrelated or malformed signaling events. */ }
      };
      socket.onclose = (event) => {
        if (disposed || event.code === 4001 || event.code === 4003) return;
        const delay = Math.min(30000, 1000 * (2 ** Math.min(attempts, 5)));
        attempts += 1;
        retryTimer = window.setTimeout(connect, delay);
      };
      socket.onerror = () => socket?.close();
    };
    connect();
    return () => {
      disposed = true;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      socket?.close();
    };
  }, [user?.id, notificationsEnabled]);
  useEffect(() => () => {
    mountedRef.current = false;
    if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop();
    recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    const refresh = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadConversations(true, true);
    }, 15000);
    return () => window.clearInterval(refresh);
  }, [user?.id]);

  const activeConv = conversations.find((conversation) => conversation.id === activeConvId);
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const invitationId = url.searchParams.get('invitation');
      if (invitationId) {
        setShowInvitations(true);
        setTab('MESSAGES');
        url.searchParams.delete('invitation');
        window.history.replaceState({}, '', url.pathname + (url.search ? url.search : '') + url.hash);
        return;
      }
      const requestedConversation = url.searchParams.get('conversation');
      const requestedCall = url.searchParams.get('groupCall');
      if (!requestedConversation) return;
      const target = conversations.find((item) => item.id === requestedConversation);
      if (!target) {
        if (requestedHiddenConversationRef.current !== requestedConversation) {
          requestedHiddenConversationRef.current = requestedConversation;
          void loadConversations(true, true, true, requestedConversation);
        }
        return;
      }
      if (requestedCall && !target.isGroup) return;
      requestedHiddenConversationRef.current = null;
      hiddenConversationActiveRef.current = target.deletedAt ? target.id : null;
      setActiveConvId(target.id);
      setTab('MESSAGES');
      // Opening a notification never activates microphone or camera; the user must press Rejoindre.
      url.searchParams.delete('conversation');
      url.searchParams.delete('groupCall');
      url.searchParams.delete('callAt');
      window.history.replaceState({}, '', url.pathname + (url.search ? url.search : '') + url.hash);
    } catch { /* Ignore malformed notification deep links. */ }
  }, [conversations]);
  const peerKeySignature = (activeConv?.members || [])
    .filter((member) => member.id !== user?.id && !!member.publicKeyE2ee)
    .map((member) => member.id + ':' + member.publicKeyE2ee)
    .sort()
    .join('|');
  const peerKeySignatureRef = useRef(peerKeySignature);
  peerKeySignatureRef.current = peerKeySignature;
  const isKeyTrustVerified = !activeConvId || (!!activeConv && peerKeySignature === verifiedPeerKeySignature);
  const activePeer = activeConv?.members?.find((member) => member.id !== user?.id);
  const isGroupAdmin = !!activeConv?.isGroup && (activeConv.createdBy === user?.id || activeConv.members?.some((member) => member.id === user?.id && member.conversationRole === 'ADMIN'));
  useEffect(() => {
    let cancelled = false;
    if (!('serviceWorker' in navigator)) return () => { cancelled = true; };
    void navigator.serviceWorker.register('/messaging-sw.js', { scope: '/' }).then((registration) => {
      if (!cancelled) serviceWorkerRef.current = registration;
    }).catch(() => { /* In-app notifications remain available if service workers are unavailable. */ });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const peers = (activeConv?.members || []).filter((member) => member.id !== user?.id && !!member.publicKeyE2ee);
    const signature = peers.map((member) => member.id + ':' + member.publicKeyE2ee).sort().join('|');
    setUnverifiedPeerKeys([]);
    setVerifiedPeerKeySignature('');
    setDecryptedTextMap({});
    if (!activeConvId || !peers.length) {
      setVerifiedPeerKeySignature(signature);
      setCheckingPeerKeys(false);
      return () => { cancelled = true; };
    }
    setCheckingPeerKeys(true);
    void Promise.all(peers.map(async (member) => {
      try {
        const result = await checkPeerKeyFingerprint(member.id, member.publicKeyE2ee!);
        return result.changed ? {
          id: member.id,
          name: member.fullName,
          publicKey: member.publicKeyE2ee!,
          currentFingerprint: result.currentFingerprint,
          previousFingerprint: result.previousFingerprint,
        } : null;
      } catch (error: any) {
        return {
          id: member.id,
          name: member.fullName,
          publicKey: member.publicKeyE2ee!,
          currentFingerprint: '',
          error: error?.message || 'Clé publique invalide.',
        };
      }
    })).then((results) => {
      if (cancelled) return;
      const pending = results.filter((item): item is NonNullable<typeof item> => item !== null);
      setUnverifiedPeerKeys(pending);
      if (!pending.length) setVerifiedPeerKeySignature(signature);
    }).finally(() => { if (!cancelled) setCheckingPeerKeys(false); });
    return () => { cancelled = true; };
  }, [activeConvId, peerKeySignature, user?.id]);

  const acceptPeerTrust = async (peer: (typeof unverifiedPeerKeys)[number]) => {
    if (peer.error) return;
    const signatureAtStart = peerKeySignatureRef.current;
    try {
      await acceptPeerKeyFingerprint(peer.id, peer.publicKey);
      if (peerKeySignatureRef.current !== signatureAtStart) return;
      const remaining = unverifiedPeerKeys.filter((item) => item.id !== peer.id);
      setUnverifiedPeerKeys(remaining);
      if (!remaining.length) setVerifiedPeerKeySignature(signatureAtStart);
    } catch (error: any) {
      showToast(error.message || 'Impossible d’enregistrer cette empreinte.', 'error');
    }
  };

  useEffect(() => {
    if (!activeConvId || !activeConv) { setMessages([]); setDecryptedTextMap({}); return; }
    let cancelled = false;
    let loadSequence = 0;
    let initialReadSync = false;
    let readSyncPending = false;
    let lastReadTimestamp = Date.parse(activeConv?.lastReadAt || '') || 0;
    async function loadMessages(silent = false) {
      const sequence = ++loadSequence;
      if (!silent) setLoadingMessages(true);
      try {
        const data = await apiFetch<any[]>(`/conversations/${activeConvId}/messages?latest=true&limit=100`);
        if (cancelled || sequence !== loadSequence) return;
        const rows = Array.isArray(data) ? data : [];
        setMessages(rows);
        if (checkingPeerKeys || !isKeyTrustVerified || unverifiedPeerKeys.length) {
          setDecryptedTextMap({});
          return;
        }
        const latestIncomingTimestamp = rows.reduce((latest, message) => {
          if (message.senderId === user?.id) return latest;
          const createdAt = Date.parse(message.createdAt || '');
          return Number.isFinite(createdAt) ? Math.max(latest, createdAt) : latest;
        }, 0);
        if (!readSyncPending && (!initialReadSync || latestIncomingTimestamp > lastReadTimestamp)) {
          initialReadSync = true;
          readSyncPending = true;
          try {
            const receipt = await apiFetch<{ at?: string; unreadCount?: number }>(`/conversations/${activeConvId}/read`, { method: 'POST' });
            if (cancelled || sequence !== loadSequence) return;
            lastReadTimestamp = Date.parse(receipt?.at || '') || Date.now();
            setConversations((items) => items.map((item) => item.id === activeConvId ? { ...item, unreadCount: 0, lastReadAt: receipt?.at || new Date().toISOString() } : item));
            if (typeof receipt?.unreadCount === 'number') setUnreadNotificationCount(receipt.unreadCount);
          } catch {
            initialReadSync = false;
          } finally {
            readSyncPending = false;
          }
        }
        const privateKey = user ? await getPrivateKey(user.id) : null;
        if (!cancelled && privateKey && activeConv) {
          const decoded: Record<string, string> = {};
          for (const message of rows) {
            if (cancelled || sequence !== loadSequence) break;
            if (message.ciphertext && message.iv === 'group-envelope-v1' && activeConv.isGroup) {
              try {
                const envelopes = JSON.parse(message.ciphertext) as Record<string, { ciphertext: string; iv: string }>;
                const envelope = envelopes[user?.id || ''];
                decoded[message.id] = envelope
                  ? await decryptE2EEMessage(envelope.ciphertext, envelope.iv, privateKey, message.senderPublicKey)
                  : '[Message de groupe non disponible pour cet appareil]';
              } catch { decoded[message.id] = '[Message de groupe illisible]'; }
            } else if (message.ciphertext && message.iv) {
              const peerKey = message.senderId === user?.id ? activeConv.peerPublicKey : message.senderPublicKey;
              decoded[message.id] = peerKey
                ? await decryptE2EEMessage(message.ciphertext, message.iv, privateKey, peerKey)
                : '[Clé de chiffrement indisponible]';
            } else decoded[message.id] = message.content || '[Message chiffré]';
          }
          if (!cancelled && sequence === loadSequence) setDecryptedTextMap(decoded);
        }
      } catch (err: any) {
        if (!cancelled && sequence === loadSequence && !silent) showToast(err.message || 'Erreur de chargement des messages.', 'error');
      } finally { if (!cancelled && sequence === loadSequence && !silent) setLoadingMessages(false); }
    }
    void loadMessages();
    const refresh = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !messageSearchRef.current.trim()) void loadMessages(true);
    }, 5000);
    return () => { cancelled = true; window.clearInterval(refresh); };
  }, [activeConvId, activeConv?.peerPublicKey, activeConv?.isGroup, activeConv?.lastReadAt, realtimeMessageVersion, user?.id, isKeyTrustVerified, checkingPeerKeys, unverifiedPeerKeys.length]);

  const searchMessageHistory = async (query = messageSearch) => {
    if (!activeConvId || !activeConv || !user) return;
    if (checkingPeerKeys || !isKeyTrustVerified || unverifiedPeerKeys.length) { showToast('Vérifiez les empreintes des clés avant de rechercher dans les messages.', 'error'); return; }
    setMessageSearchLoading(true);
    try {
      let rows: any[] = [];
      if (query.trim()) {
        let page = 1;
        let totalPages = 1;
        do {
          const result = await apiFetch<{ data: any[]; pagination: { totalPages: number } }>(`/conversations/${activeConvId}/messages?page=${page}&limit=100&paginated=true&latest=true`);
          rows = rows.concat(Array.isArray(result.data) ? result.data : []);
          totalPages = result.pagination?.totalPages || 0;
          page += 1;
          if (page > 201) break;
        } while (page <= totalPages);
      } else {
        rows = await apiFetch<any[]>(`/conversations/${activeConvId}/messages?latest=true&limit=100`);
      }
      const privateKey = await getPrivateKey(user.id);
      const decoded: Record<string, string> = {};
      for (const message of rows) {
        if (!privateKey) { decoded[message.id] = '[Clé privée indisponible]'; continue; }
        if (message.ciphertext && message.iv === 'group-envelope-v1' && activeConv.isGroup) {
          try {
            const envelopes = JSON.parse(message.ciphertext) as Record<string, { ciphertext: string; iv: string }>;
            const envelope = envelopes[user.id];
            decoded[message.id] = envelope ? await decryptE2EEMessage(envelope.ciphertext, envelope.iv, privateKey, message.senderPublicKey) : '[Message de groupe non disponible]';
          } catch { decoded[message.id] = '[Message de groupe illisible]'; }
        } else if (message.ciphertext && message.iv) {
          const peerKey = message.senderId === user.id ? activeConv.peerPublicKey : message.senderPublicKey;
          decoded[message.id] = peerKey ? await decryptE2EEMessage(message.ciphertext, message.iv, privateKey, peerKey) : '[Clé de chiffrement indisponible]';
        } else decoded[message.id] = message.content || '';
      }
      rows.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      if (query.trim()) {
        const needle = query.trim().toLocaleLowerCase();
        const matching = rows.filter(message => (decoded[message.id] || '').toLocaleLowerCase().includes(needle) || String(message.attachmentFileName || '').toLocaleLowerCase().includes(needle));
        const matchingMap: Record<string, string> = {};
        matching.forEach(message => { matchingMap[message.id] = decoded[message.id] || ''; });
        setMessages(matching);
        setDecryptedTextMap(matchingMap);
      } else {
        setMessages(rows);
        setDecryptedTextMap(decoded);
      }
    } catch (err: any) { showToast(err.message || 'Recherche dans l’historique impossible.', 'error'); }
    finally { setMessageSearchLoading(false); }
  };

  useEffect(() => {
    if (stickToLatestRef.current) messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, decryptedTextMap]);

  const filteredConversations = useMemo(() => conversations.filter((conversation) => {
    if (viewFilter === 'ARCHIVED' ? !conversation.archivedAt : !!conversation.archivedAt) return false;
    const name = conversation.peerName || conversation.name || '';
    const matchesSearch = name.toLowerCase().includes(search.toLowerCase());
    const matchesFilter = filter === 'ALL' || (filter === 'GROUP' ? !!conversation.isGroup : !conversation.isGroup);
    return matchesSearch && matchesFilter;
  }).sort((a, b) => Number(!!b.pinnedAt) - Number(!!a.pinnedAt) || new Date(b.lastMessageAt || b.updatedAt || b.createdAt || 0).getTime() - new Date(a.lastMessageAt || a.updatedAt || a.createdAt || 0).getTime()), [conversations, search, filter, viewFilter]);

  const searchUsers = async (query: string, setter: (items: Contact[]) => void) => {
    try {
      const result = await apiFetch<Contact[]>(`/users/search?q=${encodeURIComponent(query)}`);
      setter(Array.isArray(result) ? result : []);
    } catch (err: any) { showToast(err.message || 'Recherche des contacts impossible.', 'error'); }
  };

  useEffect(() => {
    if (!user?.id) return;
    void loadGroupInvitations();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void loadGroupInvitations(); }, 45000);
    return () => window.clearInterval(timer);
  }, [user?.id]);

  useEffect(() => {
    if (tab !== 'CONTACTS') return;
    let cancelled = false;
    apiFetch<Contact[]>('/users/search?q=')
      .then((result) => { if (!cancelled) setContacts(Array.isArray(result) ? result : []); })
      .catch((err: any) => { if (!cancelled) showToast(err.message || 'Impossible de charger les contacts.', 'error'); });
    return () => { cancelled = true; };
  }, [tab]);

  useEffect(() => {
    if (!showNewMessage) return;
    const timer = window.setTimeout(() => {
      setSearchingContacts(true);
      searchUsers(newMessageSearch, setNewMessageContacts).finally(() => setSearchingContacts(false));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [newMessageSearch, showNewMessage]);


  const createGroup = async () => {
    const name = groupName.trim();
    if (name.length < 2 || selectedGroupMembers.length < 2) {
      showToast('Donnez un nom au groupe et sélectionnez au moins deux autres membres.', 'error');
      return;
    }
    setCreatingGroup(true);
    try {
      const conversation = await apiFetch<Conversation>('/conversations/groups', {
        method: 'POST',
        body: JSON.stringify({ name, description: groupDescription.trim(), memberIds: selectedGroupMembers }),
      });
      const members = conversation.members || [];
      const normalized: Conversation = { ...conversation, isGroup: true, name, peerName: name, members: members.map((member) => ({ ...member, conversationRole: member.id === user?.id ? 'ADMIN' : 'MEMBER' })) };
      setConversations((current) => [normalized, ...current.filter((item) => item.id !== normalized.id)]);
      setActiveConvId(normalized.id);
      setShowCreateGroup(false);
      setShowNewMessage(false);
      setGroupName('');
      setGroupDescription('');
      setGroupSearch('');
      setSelectedGroupMembers([]);
      showToast('Groupe créé.', 'success');
      void loadConversations();
    } catch (err: any) {
      showToast(err.message || 'Impossible de créer le groupe.', 'error');
    } finally {
      setCreatingGroup(false);
    }
  };


  const saveGroupProfile = async () => {
    if (!activeConv || !isGroupAdmin) return;
    setSavingGroup(true);
    try {
      const name = editGroupName.trim();
      const description = editGroupDescription.trim();
      const updated = await apiFetch<{ name: string; description: string }>(`/conversations/${activeConv.id}`, {
        method: 'PATCH', body: JSON.stringify({ name, description }),
      });
      setConversations((current) => current.map((item) => item.id === activeConv.id ? { ...item, name: updated.name, peerName: updated.name, description: updated.description } : item));
      setEditingGroup(false);
      showToast('Informations du groupe mises à jour.', 'success');
    } catch (err: any) { showToast(err.message || 'Impossible de modifier le groupe.', 'error'); }
    finally { setSavingGroup(false); }
  };

  const addMembersToGroup = async () => {
    if (!activeConv || !isGroupAdmin || selectedGroupMembers.length === 0) return;
    setAddingGroupMembers(true);
    try {
      const result = await apiFetch<{ added: number; skipped: number }>(`/conversations/${activeConv.id}/members`, {
        method: 'POST', body: JSON.stringify({ memberIds: selectedGroupMembers }),
      });
      setShowAddGroupMembers(false);
      setSelectedGroupMembers([]);
      setGroupSearch('');
      showToast(`${result.added} membre(s) ajouté(s) au groupe.`, 'success');
      await loadConversations();
    } catch (err: any) { showToast(err.message || 'Impossible d’ajouter les membres.', 'error'); }
    finally { setAddingGroupMembers(false); }
  };

  const promoteGroupMember = async (member: Contact) => {
    if (!activeConv || !isGroupAdmin) return;
    const role = member.conversationRole === 'ADMIN' ? 'MEMBER' : 'ADMIN';
    try {
      await apiFetch(`/conversations/${activeConv.id}/members/${member.id}/role`, { method: 'PATCH', body: JSON.stringify({ role }) });
      showToast(role === 'ADMIN' ? `${member.fullName} est maintenant administrateur.` : `${member.fullName} est redevenu membre.`, 'success');
      await loadConversations();
    } catch (err: any) { showToast(err.message || 'Impossible de modifier ce rôle.', 'error'); }
  };

  const transferGroupOwnership = async (member: Contact) => {
    if (!activeConv || activeConv.createdBy !== user?.id || member.id === user?.id) return;
    if (!window.confirm('Transférer la propriété du groupe à ' + member.fullName + ' ? Vous resterez administrateur.')) return;
    try {
      await apiFetch(`/conversations/${activeConv.id}/transfer-ownership`, { method: 'POST', body: JSON.stringify({ targetUserId: member.id }) });
      showToast('Propriété du groupe transférée à ' + member.fullName + '.', 'success');
      await loadConversations();
    } catch (err: any) { showToast(err.message || 'Impossible de transférer la propriété du groupe.', 'error'); }
  };

  const removeGroupMember = async (member: Contact) => {
    if (!activeConv || (!isGroupAdmin && member.id !== user?.id)) return;
    const leaving = member.id === user?.id;
    if (!window.confirm(leaving ? 'Quitter ce groupe ?' : `Retirer ${member.fullName} du groupe ?`)) return;
    try {
      await apiFetch(`/conversations/${activeConv.id}/members/${member.id}`, { method: 'DELETE' });
      if (leaving) {
        setShowConversationInfo(false);
        setActiveConvId(null);
        await loadConversations(false);
      } else {
        showToast('Membre retiré du groupe.', 'success');
        await loadConversations();
      }
    } catch (err: any) { showToast(err.message || 'Impossible de retirer ce membre.', 'error'); }
  };

  const updateConversationPreference = async (conversation: Conversation, key: 'pinned' | 'archived' | 'deleted', value: boolean) => {
    try {
      const preferenceResult = await apiFetch<{ unreadCount?: number }>(`/conversations/${conversation.id}/preferences`, { method: 'PATCH', body: JSON.stringify({ key, value }) });
      if (typeof preferenceResult?.unreadCount === 'number') setUnreadNotificationCount(preferenceResult.unreadCount);
      if (key === 'deleted' && value) {
        setConversations((items) => items.filter((item) => item.id !== conversation.id));
        if (activeConvId === conversation.id) setActiveConvId(null);
      } else {
        const field = key === 'pinned' ? 'pinnedAt' : 'archivedAt';
        setConversations((items) => items.map((item) => item.id === conversation.id ? { ...item, [field]: value ? new Date().toISOString() : null } : item));
      }
      showToast(key === 'pinned' ? (value ? 'Conversation épinglée.' : 'Épinglage retiré.') : key === 'archived' ? (value ? 'Conversation archivée.' : 'Conversation restaurée.') : 'Conversation supprimée.', 'success');
    } catch (err: any) { showToast(err.message || 'Impossible de modifier cette conversation.', 'error'); }
  };

  const loadGroupInvitations = async () => {
    try { const rows = await apiFetch<typeof groupInvitations>('/messaging/invitations'); setGroupInvitations(Array.isArray(rows) ? rows : []); }
    catch { /* Non-blocking invitation refresh. */ }
  };
  const respondToGroupInvitation = async (invitationId: string, decision: 'ACCEPT' | 'DECLINE') => {
    try {
      await apiFetch(`/messaging/invitations/${invitationId}/respond`, { method: 'POST', body: JSON.stringify({ decision }) });
      setGroupInvitations((items) => items.filter((item) => item.id !== invitationId));
      if (decision === 'ACCEPT') { await loadConversations(); showToast('Vous avez rejoint le groupe.', 'success'); }
      else showToast('Invitation refusée.', 'success');
    } catch (err: any) { showToast(err.message || 'Impossible de traiter cette invitation.', 'error'); }
  };
  const sendGroupInvitations = async () => {
    if (!activeConv || !isGroupAdmin || !selectedGroupMembers.length) return;
    setSendingInvitations(true);
    try {
      const result = await apiFetch<{ invited: number; skipped: number }>(`/conversations/${activeConv.id}/invitations`, { method: 'POST', body: JSON.stringify({ memberIds: selectedGroupMembers }) });
      setShowAddGroupMembers(false); setSelectedGroupMembers([]); setGroupSearch('');
      showToast(`${result.invited} invitation(s) envoyée(s).${result.skipped ? ` ${result.skipped} ignorée(s).` : ''}`, 'success');
    } catch (err: any) { showToast(err.message || 'Impossible d’envoyer les invitations.', 'error'); }
    finally { setSendingInvitations(false); }
  };

  const openConversation = async (contact: Contact) => {
    try {
      const conversation = await apiFetch<Conversation>('/conversations', {
        method: 'POST', body: JSON.stringify({ recipientId: contact.id }),
      });
      const peer = conversation.members?.find((member) => member.id !== user?.id) || contact;
      const normalized = { ...conversation, peerId: peer.id, peerName: peer.fullName, peerPublicKey: peer.publicKeyE2ee };
      setConversations((current) => [normalized, ...current.filter((item) => item.id !== normalized.id)]);
      setActiveConvId(normalized.id);
      setTab('MESSAGES');
      setShowNewMessage(false);
      setNewMessageSearch('');
    } catch (err: any) { showToast(err.message || 'Impossible de démarrer cette conversation.', 'error'); }
  };

  const handleAttachmentSelected = async (file?: File) => {
    if (!file || !activeConvId || !activeConv || !user) return;
    if (checkingPeerKeys || !isKeyTrustVerified || unverifiedPeerKeys.length) { showToast('Vérifiez les empreintes des clés avant de joindre un fichier.', 'error'); return; }
    const targetConversationId = activeConvId;
    const targetUserId = user.id;
    if (file.size < 1) { showToast('Le fichier est vide.', 'error'); return; }
    if (pendingAttachment) { showToast('Envoyez ou retirez la pièce jointe actuelle avant d’en ajouter une autre.', 'error'); return; }
    if (uploadingAttachment) return;
    if (file.size > 10 * 1024 * 1024) { showToast('La taille maximale autorisée est de 10 Mo.', 'error'); return; }
    setUploadingAttachment(true);
    try {
      const privateKey = await getPrivateKey(user.id);
      if (!privateKey || !user.publicKeyE2ee) throw new Error('Votre clé privée de chiffrement est indisponible.');
      const mimeByExtension: Record<string, string> = { '.pdf':'application/pdf','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.avif':'image/avif','.heic':'image/heic','.heif':'image/heif','.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation','.doc':'application/msword','.xls':'application/vnd.ms-excel','.ppt':'application/vnd.ms-powerpoint','.odt':'application/vnd.oasis.opendocument.text','.ods':'application/vnd.oasis.opendocument.spreadsheet','.odp':'application/vnd.oasis.opendocument.presentation','.txt':'text/plain','.csv':'text/csv','.mp4':'video/mp4','.mov':'video/quicktime','.webm':file.type.startsWith('video/') ? 'video/webm' : 'audio/webm','.ogg':'audio/ogg','.wav':'audio/wav','.mp3':'audio/mpeg','.m4a':'audio/mp4' };
      const extension = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : '';
      const declaredMime = (file.type || '').split(';')[0].trim().toLowerCase();
      const mimeType = (!declaredMime || declaredMime === 'application/octet-stream' ? mimeByExtension[extension] || declaredMime : declaredMime);
      if (!mimeType) throw new Error('Type de fichier non pris en charge.');
      const raw = new Uint8Array(await file.arrayBuffer());
      const aesKey = await window.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
      const payloadIv = window.crypto.getRandomValues(new Uint8Array(12));
      const encryptedBytes = new Uint8Array(await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv: payloadIv }, aesKey, raw));
      const rawKey = new Uint8Array(await window.crypto.subtle.exportKey('raw', aesKey));
      const toBase64 = (bytes: Uint8Array) => {
        let binary = '';
        for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
        return btoa(binary);
      };
      const keyBase64 = toBase64(rawKey);
      const fileNameIv = window.crypto.getRandomValues(new Uint8Array(12));
      const encryptedFileName = new Uint8Array(await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv: fileNameIv }, aesKey, new TextEncoder().encode(file.name)));
      const recipients = activeConv.isGroup ? (activeConv.members || []) : [{ id: activeConv.peerId || '', publicKeyE2ee: activeConv.peerPublicKey }];
      const allRecipients = [...recipients.filter((member) => member.id && member.publicKeyE2ee), { id: user.id, publicKeyE2ee: user.publicKeyE2ee }];
      if (activeConv.isGroup && (recipients.length < 3 || recipients.some((member) => !member.publicKeyE2ee))) throw new Error('Les clés de chiffrement de tous les membres du groupe ne sont pas disponibles.');
      if (!activeConv.isGroup && !activeConv.peerPublicKey) throw new Error('La clé de chiffrement du destinataire est indisponible.');
      const envelopes: Record<string, { ciphertext: string; iv: string }> = {};
      for (const recipient of allRecipients) if (!envelopes[recipient.id]) envelopes[recipient.id] = await encryptE2EEMessage(keyBase64, privateKey, recipient.publicKeyE2ee!);
      const encryptedContainer = JSON.stringify({ v: 2, mimeType, fileSize: file.size, fileName: { ciphertext: toBase64(encryptedFileName), iv: toBase64(fileNameIv) }, payload: { ciphertext: toBase64(encryptedBytes), iv: toBase64(payloadIv) }, envelopes });
      if (activeConversationIdRef.current !== targetConversationId || user.id !== targetUserId) throw new Error('La conversation ou la session a changé. Le téléversement a été annulé.');
      const result = await apiFetch<{ id: string; fileName: string; mimeType: string; fileSize: number; attachmentUrl: string }>(`/conversations/${activeConvId}/attachments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent('piece-jointe' + extension), 'X-File-Mime': mimeType, 'X-File-Encrypted': 'e2ee-v1' },
        body: new Blob([encryptedContainer], { type: 'application/octet-stream' }),
      });
      if (activeConversationIdRef.current !== targetConversationId || user.id !== targetUserId) {
        await apiFetch(`/messaging/attachments/${result.id}`, { method: 'DELETE' }).catch(() => undefined);
        throw new Error('La conversation a changé. Le fichier téléversé a été annulé.');
      }
      setPendingAttachment({ ...result, fileName: file.name, conversationId: targetConversationId });
      showToast('Fichier chiffré et prêt à être envoyé.', 'success');
    } catch (err: any) { showToast(err.message || 'Impossible de chiffrer ou téléverser ce fichier.', 'error'); }
    finally { setUploadingAttachment(false); }
  };

  const toggleVoiceRecording = async () => {
    if (isRecordingVoice) { mediaRecorderRef.current?.stop(); setIsRecordingVoice(false); return; }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { showToast('Les messages vocaux ne sont pas pris en charge par ce navigateur.', 'error'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordingStreamRef.current = stream; recordingChunksRef.current = []; recordingConversationIdRef.current = activeConvId;
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find((type) => MediaRecorder.isTypeSupported(type)) || '';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (event) => { if (event.data.size) recordingChunksRef.current.push(event.data); };
      recorder.onstop = () => {
        const blob = new Blob(recordingChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const recordedForConversation = recordingConversationIdRef.current;
        recordingConversationIdRef.current = null;
        recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
        recordingStreamRef.current = null; mediaRecorderRef.current = null;
        if (!mountedRef.current) return;
        if (recordedForConversation !== activeConversationIdRef.current) {
          if (blob.size) showToast('Le message vocal n’a pas été ajouté : la conversation a changé pendant l’enregistrement.', 'error');
          return;
        }
        if (blob.size) { const ext = blob.type.includes('ogg') ? 'ogg' : 'webm'; void handleAttachmentSelected(new File([blob], 'message-vocal-' + Date.now() + '.' + ext, { type: blob.type.split(';')[0] || 'audio/webm' })); }
      };
      recorder.start(250); setIsRecordingVoice(true);
    } catch (err: any) { recordingStreamRef.current?.getTracks().forEach((track) => track.stop()); recordingStreamRef.current = null; showToast(err.message || 'Impossible d’accéder au microphone.', 'error'); }
  };

  const cancelPendingAttachment = async () => {
    if (!pendingAttachment) return;
    const attachment = pendingAttachment;
    setPendingAttachment(null);
    try { await apiFetch(`/messaging/attachments/${attachment.id}`, { method: 'DELETE' }); }
    catch (err: any) { showToast(err.message || 'Suppression du fichier en attente impossible.', 'error'); }
  };

  const handleSendMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    if ((!inputText.trim() && !pendingAttachment) || !activeConvId || !user || !activeConv) return;
    if (checkingPeerKeys || !isKeyTrustVerified || unverifiedPeerKeys.length) { showToast('Comparez et confirmez les empreintes des clés des membres avant de poursuivre.', 'error'); return; }
    if (pendingAttachment && pendingAttachment.conversationId !== activeConvId) { showToast('Cette pièce jointe appartient à une autre conversation. Revenez-y pour l’envoyer ou supprimez-la.', 'error'); return; }
    setSending(true);
    try {
      const privateKey = await getPrivateKey(user.id);
      if (!privateKey || !user.publicKeyE2ee) {
        throw new Error('Les clés de chiffrement ne sont pas disponibles. Le message n’a pas été envoyé.');
      }
      const plainText = inputText.trim();
      let payload: { ciphertext: string; iv: string };
      if (activeConv.isGroup) {
        const recipients = activeConv.members || [];
        if (recipients.length < 3 || recipients.some((member) => !member.publicKeyE2ee)) {
          throw new Error('Les clés de chiffrement de tous les membres du groupe ne sont pas disponibles.');
        }
        const envelopes: Record<string, { ciphertext: string; iv: string }> = {};
        for (const member of recipients) {
          envelopes[member.id] = await encryptE2EEMessage(plainText, privateKey, member.publicKeyE2ee!);
        }
        payload = { ciphertext: JSON.stringify(envelopes), iv: 'group-envelope-v1' };
      } else {
        if (!activeConv.peerPublicKey) throw new Error('La clé de chiffrement du destinataire est indisponible.');
        const encrypted = await encryptE2EEMessage(plainText, privateKey, activeConv.peerPublicKey);
        payload = { ciphertext: encrypted.ciphertext, iv: encrypted.iv };
      }
      const result = await apiFetch<any>(`/conversations/${activeConvId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ ...payload, senderPublicKey: user.publicKeyE2ee, ...(pendingAttachment ? { attachmentUrl: pendingAttachment.attachmentUrl } : {}) }),
      });
      setMessages((current) => current.some((message) => message.id === result.id) ? current : [...current, { ...result, attachmentUrl: pendingAttachment?.attachmentUrl, attachmentMimeType: pendingAttachment?.mimeType, attachmentFileName: pendingAttachment?.fileName }]);
      setDecryptedTextMap((current) => ({ ...current, [result.id]: plainText }));
      setInputText('');
      setPendingAttachment(null);
      setConversations((current) => current.map((item) => item.id === activeConvId ? { ...item, lastMessage: plainText } : item));
    } catch (err: any) { showToast(err.message || 'Erreur lors de l’envoi.', 'error'); }
    finally { setSending(false); }
  };

  const startContactCall = (contact: Contact, type: 'AUDIO' | 'VIDEO') => {
    if (checkingPeerKeys || !isKeyTrustVerified) { showToast('Vérifiez les empreintes de chiffrement avant de démarrer un appel.', 'error'); return; }
    void startCall(contact.id, contact.fullName, type).catch((err: any) => showToast(err.message || 'Impossible de démarrer l’appel.', 'error'));
  };

  const tabButton = (value: MessageTab, label: string, Icon: React.ElementType) => (
    <button key={value} onClick={() => { setTab(value); setActiveConvId(null); }} className={`flex min-w-0 flex-1 flex-col items-center gap-1.5 py-2 text-[10px] font-semibold transition ${tab === value ? 'text-[#087A50]' : 'text-[#839088] hover:text-[#315C48]'}`}>
      <span className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${tab === value ? 'bg-[#E2F2E9]' : ''}`}><Icon className="h-[19px] w-[19px]" strokeWidth={1.8}/></span>
      {label}
    </button>
  );

  return (
    <motion.div data-theme={theme} className="messaging-shell fixed inset-0 z-[100] flex h-[100dvh] min-h-0 flex-col overflow-hidden bg-[#F7FAF7] pt-[env(safe-area-inset-top)] shadow-none" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24, ease: "easeOut" }}>
      <style>{`
.messaging-shell{--msg-bg:#F7FAF7;--msg-surface:#fff;--msg-surface-soft:#F8FAF8;--msg-border:#E5ECE6;--msg-text:#263A2E;--msg-muted:#87938B;--msg-accent:#087A50;color:var(--msg-text);color-scheme:light}
.messaging-shell[data-theme="dark"]{--msg-bg:#101512;--msg-surface:#171E19;--msg-surface-soft:#1D2721;--msg-border:#2A382F;--msg-text:#F0F5F1;--msg-muted:#A0AEA5;--msg-accent:#35C985;color-scheme:dark}
.messaging-shell[data-theme="amoled"]{--msg-bg:#000;--msg-surface:#000;--msg-surface-soft:#000;--msg-border:#202820;--msg-text:#F5F7F5;--msg-muted:#9AA69D;--msg-accent:#22D27D;color-scheme:dark}
.messaging-shell[data-theme="dark"] [class~="bg-white"],.messaging-shell[data-theme="amoled"] [class~="bg-white"]{background-color:var(--msg-surface)!important}
.messaging-shell[data-theme="dark"] [class*="bg-[#F"],.messaging-shell[data-theme="amoled"] [class*="bg-[#F"]{background-color:var(--msg-surface-soft)!important}
.messaging-shell[data-theme="dark"] [class*="border-[#E"],.messaging-shell[data-theme="amoled"] [class*="border-[#E"]{border-color:var(--msg-border)!important}
.messaging-shell[data-theme="dark"] [class*="text-[#1"],.messaging-shell[data-theme="dark"] [class*="text-[#2"],.messaging-shell[data-theme="dark"] [class*="text-[#3"],.messaging-shell[data-theme="amoled"] [class*="text-[#1"],.messaging-shell[data-theme="amoled"] [class*="text-[#2"],.messaging-shell[data-theme="amoled"] [class*="text-[#3"]{color:var(--msg-text)!important}
.messaging-shell[data-theme="dark"] [class*="text-[#7"],.messaging-shell[data-theme="dark"] [class*="text-[#8"],.messaging-shell[data-theme="dark"] [class*="text-[#9"],.messaging-shell[data-theme="amoled"] [class*="text-[#7"],.messaging-shell[data-theme="amoled"] [class*="text-[#8"],.messaging-shell[data-theme="amoled"] [class*="text-[#9"]{color:var(--msg-muted)!important}
.messaging-shell[data-theme="dark"] input,.messaging-shell[data-theme="dark"] textarea,.messaging-shell[data-theme="amoled"] input,.messaging-shell[data-theme="amoled"] textarea{color:var(--msg-text)}
.messaging-shell[data-theme="dark"] .bg-white\/10,.messaging-shell[data-theme="amoled"] .bg-white\/10{background-color:#ffffff12!important}
.messaging-shell[data-theme="dark"] .text-white,.messaging-shell[data-theme="amoled"] .text-white{color:#fff!important}
.messaging-shell[data-theme="dark"] .shadow-2xl,.messaging-shell[data-theme="amoled"] .shadow-2xl{box-shadow:0 18px 50px #0009}
.messaging-shell[data-theme="amoled"]{background:#000!important}.messaging-shell[data-theme="dark"]{background:var(--msg-bg)!important}.messaging-shell[data-theme="dark"] main,.messaging-shell[data-theme="dark"] aside,.messaging-shell[data-theme="amoled"] main,.messaging-shell[data-theme="amoled"] aside{background:var(--msg-bg)!important}.messaging-shell[data-theme="dark"] header,.messaging-shell[data-theme="dark"] section,.messaging-shell[data-theme="amoled"] header,.messaging-shell[data-theme="amoled"] section{background:var(--msg-surface)!important}.messaging-shell[data-theme="amoled"]{color:#F5F7F5}
.messaging-shell button:focus-visible,.messaging-shell input:focus-visible,.messaging-shell textarea:focus-visible{outline:2px solid #22B978;outline-offset:2px}
`}</style>
      <header className="flex h-[68px] shrink-0 items-center justify-between border-b border-[#E5ECE6] bg-white px-4 lg:hidden">
        <div className="flex min-w-0 items-center gap-3">
          <button onClick={onExit} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5ECE6] text-[#315C48] transition hover:bg-[#F3F7F4]" aria-label="Retour à School Haïti"><ArrowLeft className="h-5 w-5"/></button>
          <div className="min-w-0">
            <div className="flex items-center gap-2"><span className="text-[9px] font-bold tracking-[0.17em] text-[#16865B]">SCHOOL HAÏTI</span><span className="h-1 w-1 rounded-full bg-[#B8C7BC]"/><span className="truncate text-[9px] font-semibold tracking-[0.12em] text-[#829087]">MESSAGERIE</span></div>
            <h1 className="mt-0.5 truncate text-[15px] font-bold text-[#20382B]">{tab === 'MESSAGES' ? (activeConv ? activeConv.peerName || tr('Conversation', 'Konvèsasyon') : tr('Messages', 'Mesaj')) : tab === 'CONTACTS' ? tr('Contacts', 'Kontak') : tab === 'CALLS' ? tr('Appels', 'Apèl') : tr('Paramètres', 'Paramèt')}</h1>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {tab === 'MESSAGES' && <button onClick={() => setShowNewMessage(true)} className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF4ED] text-[#176B4C]" aria-label="Nouveau message"><SquarePen className="h-[18px] w-[18px]"/></button>}
          <button onClick={() => setTheme((value) => value === 'light' ? 'dark' : value === 'dark' ? 'amoled' : 'light')} className="flex h-10 w-10 items-center justify-center rounded-xl text-[#738279] transition hover:bg-[#F3F7F4]" aria-label="Changer le thème">{theme === 'light' ? <Sun className="h-[18px] w-[18px]"/> : theme === 'dark' ? <Moon className="h-[18px] w-[18px]"/> : <Monitor className="h-[18px] w-[18px]"/>}</button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-[320px] shrink-0 flex-col border-r border-[#E7EDE8] bg-white lg:flex">
          <div className="bg-[#082F22] px-5 pb-5 pt-5 text-white">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/10"><MessageCircle className="h-[18px] w-[18px]"/></div>
                <div><div className="text-sm font-bold tracking-tight">School Haïti</div><div className="text-[9px] font-semibold tracking-[0.22em] text-[#A9C8B8]">MESSAGERIE</div></div>
              </div>
              <div className="flex items-center gap-1"><button onClick={onExit} className="rounded-xl p-2 text-white/75 transition hover:bg-white/10 hover:text-white" aria-label="Retour à School Haïti" title="Retour à School Haïti"><ArrowLeft className="h-5 w-5"/></button><button onClick={() => setShowNewMessage(true)} className="rounded-xl p-2 text-white/80 transition hover:bg-white/10 hover:text-white" aria-label="Nouveau message"><SquarePen className="h-5 w-5"/></button><button onClick={() => { setShowInvitations(true); void loadGroupInvitations(); }} className="relative rounded-xl p-2 text-white/80 transition hover:bg-white/10 hover:text-white" aria-label="Invitations de groupe"><Users className="h-5 w-5"/>{groupInvitations.length > 0 && <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F2D34F] px-1 text-[9px] font-bold text-[#183629]">{groupInvitations.length}</span>}</button></div>
            </div>
            <div className="mt-5 text-[11px] text-[#BBD0C5]">{organization?.name || 'Votre établissement'}</div>
            <h2 className="mt-1 text-[21px] font-semibold tracking-tight">Messages</h2>
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-white/10 bg-white/10 px-3 py-2.5">
              <Search className="h-4 w-4 text-[#BBD0C5]"/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher une conversation" className="w-full bg-transparent text-xs text-white outline-none placeholder:text-[#A9C0B4]"/>
            </div>
          </div>
          <div className="flex gap-1 border-b border-[#EDF1ED] px-3 pt-3">
            {(['INBOX','ARCHIVED'] as const).map((value) => <button key={value} onClick={() => setViewFilter(value)} className={`flex-1 rounded-full px-2 py-2 text-[10px] font-semibold ${viewFilter === value ? 'bg-[#E3F2E9] text-[#176B4C]' : 'text-[#78857D]'}`}>{value === 'INBOX' ? 'Boîte de réception' : 'Archivées'}</button>)}
          </div>
          <div className="flex gap-1 border-b border-[#EDF1ED] px-3 py-3">
            {(['ALL','DIRECT','GROUP'] as const).map((value) => <button key={value} onClick={() => setFilter(value)} className={`flex-1 rounded-full px-2 py-2 text-[10px] font-semibold transition ${filter === value ? 'bg-[#E3F2E9] text-[#176B4C]' : 'text-[#78857D] hover:bg-[#F4F7F4]'}`}>{value === 'ALL' ? 'Tous' : value === 'DIRECT' ? 'Individuels' : 'Groupes'}</button>)}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {loading ? <div className="p-6 text-center text-xs text-[#8A968E]">Chargement des conversations…</div> :
              filteredConversations.length === 0 ? <div className="flex h-full flex-col items-center justify-center px-7 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EAF3ED] text-[#32835F]"><MessageCircle className="h-6 w-6"/></div>
                <p className="mt-4 text-sm font-semibold text-[#24372C]">Votre messagerie commence ici</p>
                <p className="mt-1 text-xs leading-5 text-[#89958D]">Démarrez une conversation avec un membre autorisé de votre établissement.</p>
                <button onClick={() => setShowNewMessage(true)} className="mt-4 rounded-xl bg-[#0A6847] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#075638]"><Plus className="mr-1 inline h-4 w-4"/> Nouveau message</button>
              </div> :
              <div className="divide-y divide-[#F0F3F0]">{filteredConversations.map((conversation, index) => {
                const peer = conversation.members?.find((member) => member.id !== user?.id);
                const selected = activeConvId === conversation.id;
                return <div key={conversation.id} role="button" tabIndex={0} onClick={() => { setActiveConvId(conversation.id); setTab('MESSAGES'); }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setActiveConvId(conversation.id); setTab('MESSAGES'); } }} className={`flex w-full items-center gap-3 px-4 py-3.5 text-left transition cursor-pointer ${selected ? 'bg-[#F0F7F2]' : 'hover:bg-[#F8FAF8]'}`}>
                  <Avatar name={conversation.peerName} url={peer?.avatarUrl} tone={index}/>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2"><span className="truncate text-[12px] font-bold text-[#1D3025]">{conversation.peerName || 'Contact'}</span><span className="flex shrink-0 items-center gap-2">{conversation.unreadCount ? <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#16865B] px-1.5 text-[9px] font-bold text-white">{conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}</span> : null}<span className="text-[9px] text-[#9AA49D]">{formatTime(conversation.lastMessageAt || conversation.updatedAt || conversation.createdAt)}</span></span></span>
                    <span className="mt-1 block truncate text-[10px] text-[#849087]">{conversation.lastMessage || (conversation.lastMessageAt ? (conversation.lastMessageSenderId === user?.id ? 'Vous : message chiffré' : 'Nouveau message chiffré') : (conversation.isGroup ? 'Groupe de discussion' : 'Conversation chiffrée'))}</span>
                  </span>
                  <span className="flex shrink-0 flex-col gap-1">
                    <button type="button" title={conversation.pinnedAt ? 'Désépingler' : 'Épingler'} aria-label={conversation.pinnedAt ? 'Désépingler' : 'Épingler'} onClick={(event) => { event.stopPropagation(); void updateConversationPreference(conversation, 'pinned', !conversation.pinnedAt); }} className="rounded-md p-1.5 text-[#718078] hover:bg-[#EAF3ED]"><span className="text-[11px]">{conversation.pinnedAt ? '★' : '☆'}</span></button>
                    <button type="button" title={viewFilter === 'ARCHIVED' ? 'Restaurer' : 'Archiver'} aria-label={viewFilter === 'ARCHIVED' ? 'Restaurer' : 'Archiver'} onClick={(event) => { event.stopPropagation(); void updateConversationPreference(conversation, 'archived', !conversation.archivedAt); }} className="rounded-md p-1.5 text-[#718078] hover:bg-[#EAF3ED]"><span className="text-[11px]">▣</span></button>
                    <button type="button" title="Supprimer" aria-label="Supprimer" onClick={(event) => { event.stopPropagation(); if (window.confirm('Supprimer cette conversation de votre boîte de réception ?')) void updateConversationPreference(conversation, 'deleted', true); }} className="rounded-md p-1.5 text-[#B35B54] hover:bg-[#FCEEEE]"><span className="text-[11px]">×</span></button>
                  </span>
                </div>;
              })}</div>}{hasMoreConversations && <button onClick={() => void loadMoreConversations()} disabled={loadingMoreConversations || loading} className="w-full border-t border-[#EDF1ED] px-3 py-3 text-[10px] font-semibold text-[#176B4C] disabled:opacity-50">{loadingMoreConversations ? 'Chargement…' : 'Charger plus de conversations'}</button>}</div>
          <div className="grid grid-cols-4 border-t border-[#E9EFEA] px-2 py-2">
            {tabButton('MESSAGES',tr('Messages','Mesaj'),MessageCircle)}{tabButton('CONTACTS',tr('Contacts','Kontak'),Users)}{tabButton('CALLS',tr('Appels','Apèl'),Phone)}{tabButton('SETTINGS',tr('Réglages','Paramèt'),Settings)}
          </div>
        </aside>

        <main className="relative flex min-w-0 flex-1 flex-col bg-[#F7FAF7]">
          {tab === 'MESSAGES' && activeConv ? <>
            <header className="flex items-center justify-between border-b border-[#E7EDE8] bg-white px-4 py-3.5 md:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <button onClick={() => setActiveConvId(null)} className="rounded-lg p-1.5 text-[#547262] hover:bg-[#F0F5F1] lg:hidden" aria-label="Retour"><ArrowLeft className="h-5 w-5"/></button>
                <Avatar name={activeConv.peerName} url={activePeer?.avatarUrl}/>
                <div className="min-w-0"><h3 className="truncate text-sm font-bold text-[#193629]">{activeConv.peerName || 'Conversation'}</h3><div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#16865B]"><LockKeyhole className="h-3 w-3"/>{activeConv.isGroup ? 'Conversation de groupe' : 'Chiffrement de bout en bout'}</div></div>
              </div>
              <div className="flex items-center gap-1.5">
                {!activeConv.isGroup && <><button onClick={() => activeConv.peerId && startContactCall({ id: activeConv.peerId, fullName: activeConv.peerName || 'Contact' } as Contact, 'AUDIO')} className="rounded-xl p-2.5 text-[#28634A] transition hover:bg-[#EAF3ED]" aria-label="Appel audio"><Phone className="h-[18px] w-[18px]"/></button><button onClick={() => activeConv.peerId && startContactCall({ id: activeConv.peerId, fullName: activeConv.peerName || 'Contact' } as Contact, 'VIDEO')} className="rounded-xl p-2.5 text-[#28634A] transition hover:bg-[#EAF3ED]" aria-label="Appel vidéo"><Video className="h-[18px] w-[18px]"/></button></>}{activeConv.isGroup && <><button onClick={() => setGroupCallType('AUDIO')} className="rounded-xl p-2.5 text-[#28634A] transition hover:bg-[#EAF3ED]" aria-label="Appel audio de groupe" title="Appel audio de groupe"><Phone className="h-[18px] w-[18px]"/></button><button onClick={() => setGroupCallType('VIDEO')} className="rounded-xl p-2.5 text-[#28634A] transition hover:bg-[#EAF3ED]" aria-label="Appel vidéo de groupe" title="Appel vidéo de groupe"><Video className="h-[18px] w-[18px]"/></button></>}
                <button onClick={() => { setShowMessageSearch((value) => !value); setMessageSearch(''); }} className="rounded-xl p-2.5 text-[#718078] transition hover:bg-[#F0F5F1]" aria-label="Rechercher dans les messages"><Search className="h-[18px] w-[18px]"/></button>
                <button onClick={() => setShowConversationInfo((value) => !value)} className="rounded-xl p-2.5 text-[#718078] transition hover:bg-[#F0F5F1]" aria-label="Informations"><MoreVertical className="h-[18px] w-[18px]"/></button>
              </div>
            </header>
            {showMessageSearch && <div className="border-b border-[#E7EDE8] bg-white px-4 py-2.5"><div className="flex items-center gap-2 rounded-lg border border-[#E3EAE4] px-3 py-2"><Search className="h-4 w-4 text-[#849087]"/><input autoFocus value={messageSearch} onChange={(event) => setMessageSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void searchMessageHistory(); }} placeholder="Rechercher dans tout l’historique" className="min-w-0 flex-1 bg-transparent text-xs outline-none"/><button onClick={() => void searchMessageHistory()} disabled={messageSearchLoading} aria-label="Lancer la recherche complète" className="rounded-md p-1 text-[#087A50] disabled:opacity-40">{messageSearchLoading ? '…' : 'OK'}</button><button onClick={() => { setMessageSearch(''); setShowMessageSearch(false); void searchMessageHistory(''); }} aria-label="Fermer la recherche" className="text-[#849087]">×</button></div></div>}
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-5 md:px-8" style={wallpaperStyles[wallpaper]} onScroll={(event) => { const node = event.currentTarget; stickToLatestRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 96; }}>
              <div className="mx-auto mb-5 flex items-center gap-2 rounded-full border border-[#E6ECE7] bg-white px-3 py-1.5 text-[9px] font-medium text-[#849087]"><LockKeyhole className="h-3 w-3 text-[#16865B]"/> Les messages sont protégés par chiffrement</div>
              {loadingMessages && <div className="py-5 text-center text-xs text-[#89958D]">Chargement des messages…</div>}
              {!loadingMessages && messages.length === 0 && <div className="m-auto flex max-w-xs flex-col items-center text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-[22px] bg-[#E5F1E9] text-[#267B56]"><MessageCircle className="h-7 w-7"/></div>
                <h3 className="mt-4 text-sm font-bold text-[#263A2E]" >{tr('Aucun message pour le moment','Pa gen mesaj pou kounye a')}</h3>
                <p className="mt-1 text-xs leading-5 text-[#87938B]" >{tr('Envoyez le premier message pour commencer votre échange.','Voye premye mesaj la pou kòmanse pale.')}</p>
              </div>}
              <div className="mt-auto space-y-3">
                {messages.filter((message) => !messageSearch || (decryptedTextMap[message.id] || message.content || '').toLocaleLowerCase().includes(messageSearch.toLocaleLowerCase())).map((message) => {
                  const mine = message.senderId === user?.id;
                  const text = !isKeyTrustVerified ? 'Vérification de la clé requise' : (decryptedTextMap[message.id] ?? message.content ?? (message.attachmentUrl ? '' : (message.ciphertext ? 'Message chiffré' : '')));
                  return <div key={message.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div style={{backgroundColor:mine ? bubbleColors.mine : bubbleColors.other,color:mine ? "#fff" : (theme === "light" ? "#27382E" : "#F0F5F1"),border:mine ? "none" : "1px solid " + bubbleColors.border,borderRadius:bubbleRadius,borderBottomRightRadius:mine ? "6px" : bubbleRadius,borderBottomLeftRadius:mine ? bubbleRadius : "6px"}} className="max-w-[82%] px-4 py-3 shadow-[0_2px_8px_rgba(24,50,35,0.04)] md:max-w-[68%]">
                      {message.attachmentUrl && message.attachmentMimeType && isKeyTrustVerified && <SecureMessagingAttachment attachmentUrl={message.attachmentUrl} mimeType={message.attachmentMimeType} fileName={message.attachmentFileName || 'Pièce jointe'} senderPublicKey={message.senderPublicKey} userId={user!.id}/>}
                       {text && <p className="whitespace-pre-wrap break-words text-[12px] leading-5">{text}</p>}
                      <div className={`mt-1.5 flex items-center justify-end gap-1 text-[9px] ${mine ? 'text-white/65' : 'text-[#9AA49D]'}`}>{formatTime(message.createdAt)}{mine && <span title={message.readReceiptCount > 0 ? 'Lu par ' + message.readReceiptCount + ' membre(s)' : 'Envoyé'} className={`inline-flex items-center gap-1 ${message.readReceiptCount > 0 ? 'text-[#8BE0AD]' : ''}`}><CheckCheck aria-hidden="true" className="h-3 w-3"/>{message.readReceiptCount > 0 && <span>Lu {message.readReceiptCount}</span>}</span>}</div>
                    </div>
                  </div>;
                })}
              </div>
              <div ref={messagesEndRef}/>
            </div>
            <form onSubmit={handleSendMessage} className="relative border-t border-[#E6ECE7] bg-white p-3 md:px-6 md:py-4">
              {pendingAttachment && <div className="mb-2 flex items-center gap-2 rounded-xl border border-[#DDE9E0] bg-[#F2F8F3] px-3 py-2 text-[10px] text-[#365844]"><FileText className="h-4 w-4 shrink-0"/><span className="min-w-0 flex-1 truncate">{pendingAttachment.fileName}</span><button type="button" onClick={() => void cancelPendingAttachment()} className="rounded-md p-1" aria-label="Retirer la pièce jointe"><X className="h-3.5 w-3.5"/></button></div>}
              {showEmojiPicker && <div className="absolute bottom-[78px] right-16 z-20 grid grid-cols-8 gap-1 rounded-2xl border border-[#E1E9E2] bg-white p-2 shadow-xl">{['😀','😂','😊','😍','🥰','😎','🙏','👏','👍','❤️','🎉','🔥','🤝','💯','😢','😮','🤔','✨','🌟','📚','✍️','✅','🙌','💚'].map((emoji) => <button key={emoji} type="button" onClick={() => { setInputText((value) => value + emoji); setShowEmojiPicker(false); }} className="flex h-9 w-9 items-center justify-center rounded-lg text-lg transition hover:bg-[#F0F6F1]" aria-label={'Insérer ' + emoji}>{emoji}</button>)}</div>}
              <div className="flex items-end gap-2 rounded-2xl border border-[#E2EAE3] bg-[#F9FBF9] p-2 focus-within:border-[#78B696]">
                <input ref={attachmentInputRef} type="file" accept="image/png,image/jpeg,image/webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain,text/csv,video/mp4,video/webm,video/quicktime,audio/webm,audio/ogg,audio/wav,audio/mpeg,audio/mp4,.mp4,.mov,.webm,.ogg,.wav,.mp3,.m4a" className="hidden" onChange={(event) => { void handleAttachmentSelected(event.target.files?.[0]); event.currentTarget.value = ''; }}/>
                 <button type="button" disabled={uploadingAttachment || sending} onClick={() => attachmentInputRef.current?.click()} title="Joindre une photo, une vidéo, un document ou un audio" className="rounded-xl p-2 text-[#47765D] transition hover:bg-[#EAF3ED] disabled:opacity-40"><Paperclip className="h-[18px] w-[18px]"/></button>
                <textarea rows={1} value={inputText} onChange={(event) => setInputText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void handleSendMessage(event as any); } }} placeholder={isRecordingVoice ? 'Enregistrement vocal en cours…' : tr('Écrire un message…','Ekri yon mesaj…')} className="max-h-28 min-h-9 flex-1 resize-y bg-transparent px-1 py-2 text-xs text-[#20352A] outline-none placeholder:text-[#A1AAA4]" />
                <button type="button" onClick={() => void toggleVoiceRecording()} disabled={uploadingAttachment || sending} aria-label={isRecordingVoice ? 'Arrêter l’enregistrement vocal' : 'Enregistrer un message vocal'} title={isRecordingVoice ? 'Arrêter l’enregistrement' : 'Message vocal'} className={`rounded-xl p-2 transition ${isRecordingVoice ? 'bg-red-100 text-red-600' : 'text-[#6D8375] hover:bg-[#EAF3ED]'}`}><Mic className="h-[18px] w-[18px]"/></button><button type="button" onClick={() => setShowEmojiPicker((value) => !value)} aria-label="Insérer un emoji" aria-expanded={showEmojiPicker} className="rounded-xl p-2 text-[#6D8375] transition hover:bg-[#EAF3ED]"><Smile className="h-[18px] w-[18px]"/></button>
                <button type="submit" disabled={sending || uploadingAttachment || (!inputText.trim() && !pendingAttachment)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#08764E] text-white transition hover:bg-[#075A3C] disabled:cursor-not-allowed disabled:opacity-40" aria-label="Envoyer"><Send className="h-4 w-4"/></button>
              </div>
              <p className="mt-2 text-center text-[9px] text-[#A0AAA3]">{isRecordingVoice ? 'Touchez le microphone pour terminer et joindre le vocal.' : 'Entrée pour envoyer · Maj + Entrée pour une nouvelle ligne'}</p>
            </form>
          </> : tab === 'MESSAGES' ? <div className="flex min-h-0 flex-1 flex-col">
            <div className="space-y-3 border-b border-[#E7EDE8] bg-white px-4 py-3 lg:hidden">
              <div className="flex items-center gap-2 rounded-xl border border-[#E5ECE6] bg-[#F7FAF7] px-3 py-2.5"><Search className="h-4 w-4 text-[#829087]"/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher une conversation…" className="w-full bg-transparent text-xs text-[#263A2E] outline-none placeholder:text-[#9AA69E]"/></div>
              <div className="flex gap-2">{(['ALL','DIRECT','GROUP'] as const).map((value) => <button key={value} onClick={() => setFilter(value)} className={`rounded-lg px-3 py-2 text-[10px] font-semibold transition ${filter === value ? 'bg-[#E3F2E9] text-[#176B4C]' : 'bg-[#F4F7F4] text-[#78857D]'}`}>{value === 'ALL' ? 'Tous' : value === 'DIRECT' ? 'Individuels' : 'Groupes'}</button>)}</div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto bg-white lg:hidden">
              {filteredConversations.length ? filteredConversations.map((conversation, index) => {
                const peer = conversation.members?.find((member) => member.id !== user?.id);
                return <button key={conversation.id} onClick={() => setActiveConvId(conversation.id)} className="flex w-full items-center gap-3 border-b border-[#F0F3F0] px-4 py-4 text-left">
                  <Avatar name={conversation.peerName} url={peer?.avatarUrl} tone={index}/>
                  <span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className="truncate text-xs font-bold text-[#1D3025]">{conversation.peerName}</span>{conversation.unreadCount ? <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#16865B] px-1.5 text-[9px] font-bold text-white">{conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}</span> : null}</span><span className="mt-1 block truncate text-[10px] text-[#87938B]">{conversation.lastMessage || 'Conversation chiffrée'}</span></span><ChevronRight className="h-4 w-4 text-[#A0AAA3]"/>
                </button>;
              }) : <div className="flex h-full flex-col items-center justify-center px-8 text-center"><div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#E6F2EA] text-[#277B56]"><MessageCircle className="h-7 w-7"/></div><h3 className="mt-4 text-sm font-bold text-[#24372C]">{loading ? 'Chargement…' : 'Aucune conversation'}</h3><p className="mt-1 max-w-xs text-xs leading-5 text-[#87938B]">Échangez avec les membres autorisés de votre établissement.</p><button onClick={() => setShowNewMessage(true)} className="mt-4 rounded-xl bg-[#0A6847] px-4 py-2.5 text-xs font-semibold text-white"><Plus className="mr-1 inline h-4 w-4"/> Nouveau message</button></div>}
              {hasMoreConversations && <button onClick={() => void loadMoreConversations()} disabled={loadingMoreConversations} className="w-full border-t border-[#EDF1ED] px-4 py-4 text-[10px] font-semibold text-[#176B4C] disabled:opacity-50">{loadingMoreConversations ? 'Chargement…' : 'Charger plus de conversations'}</button>}
            </div>
            <div className="hidden flex-1 items-center justify-center lg:flex"><div className="max-w-sm px-8 text-center"><div className="mx-auto flex h-20 w-20 items-center justify-center rounded-[26px] bg-[#E6F2EA] text-[#277B56]"><MessageCircle className="h-9 w-9"/></div><h3 className="mt-5 text-base font-bold text-[#21392B]">Votre espace de communication</h3><p className="mt-2 text-xs leading-6 text-[#87938B]">Sélectionnez une conversation ou démarrez un nouvel échange sécurisé.</p><button onClick={() => setShowNewMessage(true)} className="mt-5 rounded-xl bg-[#0A6847] px-5 py-3 text-xs font-semibold text-white transition hover:bg-[#075638]"><Plus className="mr-1 inline h-4 w-4"/> Nouveau message</button></div></div>
          </div> : tab === 'CONTACTS' ? <section className="flex min-h-0 flex-1 flex-col bg-white">
            <div className="border-b border-[#E8EEE9] px-5 py-5"><h2 className="text-lg font-bold text-[#183629]" >{tr('Contacts','Kontak')}</h2><p className="mt-1 text-xs text-[#87938B]">Membres actifs de votre établissement</p><div className="mt-4 flex items-center gap-2 rounded-xl border border-[#E5ECE6] bg-[#F8FAF8] px-3 py-3"><Search className="h-4 w-4 text-[#829087]"/><input value={contactSearch} onChange={(event) => { setContactSearch(event.target.value); }} placeholder="Rechercher un contact…" className="w-full bg-transparent text-xs outline-none"/></div></div>
            <div className="min-h-0 flex-1 overflow-y-auto">{contacts.filter((contact) => contact.fullName.toLowerCase().includes(contactSearch.toLowerCase())).map((contact, index) => <div key={contact.id} className="flex items-center gap-3 border-b border-[#F0F3F0] px-5 py-3.5"><Avatar name={contact.fullName} url={contact.avatarUrl} tone={index}/><div className="min-w-0 flex-1"><div className="truncate text-xs font-bold text-[#263A2E]">{contact.fullName}</div><div className="mt-1 text-[10px] text-[#8A968E]">{roleLabels[contact.role] || contact.role}</div></div><button onClick={() => void openConversation(contact)} className="rounded-lg bg-[#E7F3EA] px-3 py-2 text-[10px] font-semibold text-[#176B4C]">Message</button><button onClick={() => startContactCall(contact, 'AUDIO')} className="rounded-lg p-2 text-[#47765D] hover:bg-[#F0F6F1]" aria-label="Appeler"><Phone className="h-4 w-4"/></button></div>)}</div>
          </section> : tab === 'CALLS' ? <section className="flex min-h-0 flex-1 flex-col bg-white">
            <div className="border-b border-[#E8EEE9] px-5 py-5"><h2 className="text-lg font-bold text-[#183629]" >{tr('Appels','Apèl')}</h2><p className="mt-1 text-xs text-[#87938B]">Démarrez un appel audio ou vidéo avec un contact ou un groupe.</p></div>
            <div className="min-h-0 flex-1 overflow-y-auto p-5">{conversations.filter((conversation) => !conversation.isGroup && conversation.peerId).map((conversation, index) => <div key={conversation.id} className="flex items-center gap-3 border-b border-[#F0F3F0] py-3"><Avatar name={conversation.peerName} tone={index}/><div className="min-w-0 flex-1"><div className="truncate text-xs font-bold text-[#263A2E]">{conversation.peerName}</div><div className="mt-1 text-[10px] text-[#8A968E]">Appel via School Haïti</div></div><button onClick={() => startCall(conversation.peerId!, conversation.peerName || 'Contact', 'AUDIO')} className="rounded-xl bg-[#E8F3EB] p-2.5 text-[#176B4C]" aria-label="Appel audio"><Phone className="h-4 w-4"/></button><button onClick={() => startCall(conversation.peerId!, conversation.peerName || 'Contact', 'VIDEO')} className="rounded-xl bg-[#E8F3EB] p-2.5 text-[#176B4C]" aria-label="Appel vidéo"><Video className="h-4 w-4"/></button></div>)}
              {conversations.filter((conversation) => conversation.isGroup).length > 0 && <div className="mt-6"><h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#718177]">Appels de groupe</h3>{conversations.filter((conversation) => conversation.isGroup).map((conversation, index) => <div key={conversation.id} className="flex items-center gap-3 border-b border-[#F0F3F0] py-3"><Avatar name={conversation.name || conversation.peerName || 'Groupe'} tone={index}/><div className="min-w-0 flex-1"><div className="truncate text-xs font-bold text-[#263A2E]">{conversation.name || conversation.peerName || 'Groupe'}</div><div className="mt-1 text-[10px] text-[#8A968E]">Jusqu’à 6 participants</div></div><button onClick={() => { setActiveConvId(conversation.id); setTab('MESSAGES'); setGroupCallType('AUDIO'); }} className="rounded-xl bg-[#E8F3EB] p-2.5 text-[#176B4C]" aria-label="Appel audio de groupe"><Phone className="h-4 w-4"/></button><button onClick={() => { setActiveConvId(conversation.id); setTab('MESSAGES'); setGroupCallType('VIDEO'); }} className="rounded-xl bg-[#E8F3EB] p-2.5 text-[#176B4C]" aria-label="Appel vidéo de groupe"><Video className="h-4 w-4"/></button></div>)}</div>}
              {conversations.filter((conversation) => !conversation.isGroup && conversation.peerId).length === 0 && conversations.filter((conversation) => conversation.isGroup).length === 0 && <div className="flex h-full flex-col items-center justify-center text-center"><Phone className="h-8 w-8 text-[#8BAF99]"/><p className="mt-3 text-sm font-semibold text-[#263A2E]">Aucun contact disponible pour appeler</p><p className="mt-1 text-xs text-[#87938B]">Vos conversations individuelles et groupes apparaîtront ici.</p></div>}
            </div>
          </section> : <section className="flex min-h-0 flex-1 flex-col bg-white">
            <div className="border-b border-[#E8EEE9] px-5 py-5"><h2 className="text-lg font-bold text-[#183629]" >{tr('Paramètres','Paramèt')}</h2><p className="mt-1 text-xs text-[#87938B]" >{tr('Préférences de votre messagerie','Preferans mesajri ou')}</p></div>
            <div className="space-y-3 p-5">
              <div className="rounded-2xl border border-[#E8EEE9] p-4">
                <div className="mb-3 flex items-center justify-between"><div><div className="text-xs font-bold text-[#263A2E]" >{tr('Apparence','Aparans')}</div><div className="mt-1 text-[10px] text-[#87938B]" >{tr('Thème de votre messagerie','Tèm mesajri ou')}</div></div><SlidersHorizontal className="h-4 w-4 text-[#16865B]"/></div>
                <div className="grid grid-cols-3 gap-2">
                  <button onClick={() => setTheme('light')} aria-pressed={theme === 'light'} className={`flex flex-col items-center gap-2 rounded-xl border p-3 text-[10px] font-semibold ${theme === 'light' ? 'border-[#16865B] bg-[#EAF3ED] text-[#176B4C]' : 'border-[#E8EEE9] text-[#78857D]'}`}><Sun className="h-5 w-5"/>{tr('Clair','Klè')}</button>
                  <button onClick={() => setTheme('dark')} aria-pressed={theme === 'dark'} className={`flex flex-col items-center gap-2 rounded-xl border p-3 text-[10px] font-semibold ${theme === 'dark' ? 'border-[#16865B] bg-[#EAF3ED] text-[#176B4C]' : 'border-[#E8EEE9] text-[#78857D]'}`}><Moon className="h-5 w-5"/>{tr('Sombre','Fè nwa')}</button>
                  <button onClick={() => setTheme('amoled')} aria-pressed={theme === 'amoled'} className={`flex flex-col items-center gap-2 rounded-xl border p-3 text-[10px] font-semibold ${theme === 'amoled' ? 'border-[#16865B] bg-[#090D0A] text-[#22D27D]' : 'border-[#E8EEE9] text-[#78857D]'}`}><Monitor className="h-5 w-5"/>{tr('Noir pur','Nwa nèt')}</button>
                </div>
              </div>
              <div className="rounded-2xl border border-[#E8EEE9] p-4">
                <div className="mb-3 text-xs font-bold text-[#263A2E]">Fond de discussion</div>
                <div className="grid grid-cols-4 gap-2">
                  {([['plain','Uni'],['sage','Sauge'],['sand','Sable'],['midnight','Nuit']] as const).map(([value,label]) => <button key={value} onClick={() => setWallpaper(value)} aria-pressed={wallpaper === value} className="h-14 rounded-xl border border-[#E8EEE9] text-[10px] font-semibold" style={wallpaperStyles[value]}>{label}</button>)}
                  {wallpaperImage && <button onClick={() => setWallpaper('custom')} aria-pressed={wallpaper === 'custom'} className="h-14 rounded-xl border-2 border-[#16865B] bg-cover bg-center text-[10px] font-bold text-white" style={{backgroundImage:'linear-gradient(#0005,#0005),url(' + wallpaperImage + ')'}}>Mon image</button>}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center rounded-xl border border-[#DCE7DE] bg-[#F8FAF8] px-3 py-2 text-[10px] font-semibold text-[#315C48]">
                    <ImageIcon className="mr-2 h-3.5 w-3.5"/> Choisir une image
                    <input type="file" accept="image/*" className="sr-only" onChange={(event) => { handleWallpaperUpload(event.target.files?.[0]); event.currentTarget.value = ''; }}/>
                  </label>
                  {wallpaperImage && <button onClick={() => { setWallpaperImage(''); setWallpaper('plain'); }} className="rounded-xl border border-[#E8EEE9] px-3 py-2 text-[10px] font-semibold text-[#78857D]">Retirer mon image</button>}
                </div>
              </div>
              <div className="rounded-2xl border border-[#E8EEE9] p-4">
                <div className="mb-3 text-xs font-bold text-[#263A2E]">Bulles de messages</div>
                <div className="mb-3 flex flex-wrap gap-2">
                  {([['emerald','#0B6747','Émeraude'],['ocean','#1766A5','Océan'],['violet','#6846A5','Violet'],['slate','#46545F','Ardoise']] as const).map(([value,color,label]) => <button key={value} onClick={() => setBubblePalette(value)} aria-pressed={bubblePalette === value} className="flex items-center gap-2 rounded-full border border-[#E8EEE9] px-3 py-2 text-[10px] font-semibold"><span className="h-3.5 w-3.5 rounded-full" style={{backgroundColor:color}}/>{label}</button>)}
                </div>
                <div className="mb-3 grid grid-cols-3 gap-2">
                  {([['soft','Douce'],['round','Arrondie'],['square','Carrée']] as const).map(([value,label]) => <button key={value} onClick={() => setBubbleShape(value)} aria-pressed={bubbleShape === value} className="rounded-xl border border-[#E8EEE9] px-2 py-2 text-[10px] font-semibold">{label}</button>)}
                </div>
                <div className="flex flex-col gap-2 rounded-xl p-3" style={wallpaperStyles[wallpaper]}>
                  <div className="flex justify-start"><span className="rounded-xl border px-3 py-2 text-[10px]" style={{backgroundColor:bubbleColors.other,borderColor:bubbleColors.border,borderRadius:bubbleRadius}}>Message reçu</span></div>
                  <div className="flex justify-end"><span className="px-3 py-2 text-[10px] text-white" style={{backgroundColor:bubbleColors.mine,borderRadius:bubbleRadius}}>Votre message</span></div>
                </div>
              </div>
              <div className="rounded-xl border border-[#E8EEE9] p-4">
                <div className="flex items-center justify-between gap-2"><div><div className="text-xs font-bold text-[#263A2E]">Empreinte de votre clé</div><div className="mt-1 text-[10px] text-[#87938B]">À partager pour vérifier votre identité de chiffrement.</div></div><button onClick={() => void copyOwnKeyFingerprint()} disabled={!ownKeyFingerprint} className="rounded-lg border border-[#DDE7E0] px-3 py-2 text-[10px] font-semibold text-[#176B4C] disabled:opacity-40">Copier</button></div>
                <code className="mt-3 block break-all text-[9px] leading-4 text-[#607268]">{ownKeyFingerprint || 'Empreinte indisponible'}</code>
              </div>
              <div className="flex items-center gap-3 rounded-xl border border-[#E8EEE9] p-4"><div className="rounded-xl bg-[#E7F3EA] p-2.5 text-[#267B56]"><LockKeyhole className="h-5 w-5"/></div><div className="min-w-0 flex-1"><div className="text-xs font-bold text-[#263A2E]">Confidentialité</div><div className="mt-1 text-[10px] text-[#87938B]">Protection des conversations par chiffrement</div></div><ShieldCheck className="h-5 w-5 text-[#17865B]"/></div>
              <button onClick={async () => {
                try {
                  if (typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
                    showToast('Les notifications push ne sont pas prises en charge par ce navigateur.', 'error');
                    return;
                  }
                  if (notificationsEnabled) {
                    const registration = serviceWorkerRef.current || await navigator.serviceWorker.getRegistration('/');
                    const subscription = await registration?.pushManager.getSubscription();
                    if (subscription) {
                      await apiFetch('/messaging/push/subscriptions', { method: 'DELETE', body: JSON.stringify({ endpoint: subscription.endpoint }) });
                      await subscription.unsubscribe();
                    }
                    setNotificationsEnabled(false);
                    showToast('Notifications désactivées sur cet appareil.', 'success');
                    return;
                  }
                  const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
                  if (permission !== 'granted') {
                    showToast('Autorisez les notifications dans les réglages du navigateur.', 'error');
                    return;
                  }
                  const config = await apiFetch<{ enabled: boolean; publicKey: string | null }>('/messaging/push/config');
                  if (!config.enabled || !config.publicKey) {
                    showToast('Les notifications push ne sont pas encore configurées sur le serveur.', 'error');
                    return;
                  }
                  const registration = await navigator.serviceWorker.register('/messaging-sw.js', { scope: '/' });
                  serviceWorkerRef.current = await navigator.serviceWorker.ready;
                  const activeRegistration = serviceWorkerRef.current;
                  const applicationServerKey = Uint8Array.from(
                    atob(config.publicKey.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(config.publicKey.length / 4) * 4, '=')),
                    (character) => character.charCodeAt(0),
                  );
                  const subscription = await activeRegistration.pushManager.getSubscription() || await activeRegistration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey,
                  });
                  await apiFetch('/messaging/push/subscriptions', {
                    method: 'POST',
                    body: JSON.stringify(subscription.toJSON()),
                  });
                  setNotificationsEnabled(true);
                  showToast('Notifications push activées sur cet appareil.', 'success');
                } catch (error) {
                  showToast(error instanceof Error ? error.message : 'Impossible de configurer les notifications.', 'error');
                }
              }} className="flex w-full items-center gap-3 rounded-xl border border-[#E8EEE9] p-4 text-left"><div className="rounded-xl bg-[#F5F0DE] p-2.5 text-[#9B7A2B]"><Bell className="h-5 w-5"/></div><div className="min-w-0 flex-1"><div className="text-xs font-bold text-[#263A2E]">Notifications</div><div className="mt-1 text-[10px] text-[#87938B]">{unreadNotificationCount} non lue(s) · {notificationsEnabled ? 'alertes push actives sur cet appareil' : 'activer les alertes push sur cet appareil'}</div></div><span className={`rounded-full px-3 py-1 text-[10px] font-semibold ${notificationsEnabled ? 'bg-[#E3F2E9] text-[#176B4C]' : 'bg-[#F0F1F0] text-[#7F8982]'}`}>{notificationsEnabled ? 'Activées' : 'Désactivées'}</span></button>
              <button onClick={() => setLanguage(language === 'fr' ? 'ht' : 'fr')} className="flex w-full items-center gap-3 rounded-xl border border-[#E8EEE9] p-4 text-left transition hover:bg-[#F7FAF7]"><div className="rounded-xl bg-[#E7EDF8] p-2.5 text-[#536C9A]"><Globe className="h-5 w-5"/></div><div className="min-w-0 flex-1"><div className="text-xs font-bold text-[#263A2E]">{tr('Langue','Lang')}</div><div className="mt-1 text-[10px] text-[#87938B]">{language === 'fr' ? 'Français · Kreyòl ayisyen' : 'Kreyòl ayisyen · Français'}</div></div><span className="rounded-lg bg-[#F0F4F1] px-2.5 py-1 text-[10px] font-bold text-[#315C48]">{language.toUpperCase()}</span></button>
              <div className="flex items-center gap-3 rounded-xl border border-[#E8EEE9] p-4"><div className="rounded-xl bg-[#F0EAF6] p-2.5 text-[#76599A]"><CircleHelp className="h-5 w-5"/></div><div className="min-w-0 flex-1"><div className="text-xs font-bold text-[#263A2E]">Aide et assistance</div><div className="mt-1 text-[10px] text-[#87938B]">Centre d'aide School Haïti</div></div><ChevronRight className="h-4 w-4 text-[#9AA49D]"/></div>
            </div>
          </section>}
          {showConversationInfo && activeConv && <div className="absolute inset-y-0 right-0 z-20 flex w-full max-w-[310px] flex-col border-l border-[#E5ECE6] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E8EEE9] p-4"><span className="text-sm font-bold text-[#20382B]">Informations</span><button onClick={() => setShowConversationInfo(false)} className="rounded-lg p-2 text-[#78877D] hover:bg-[#F1F5F1]"><X className="h-4 w-4"/></button></div>
            <div className="flex flex-col items-center border-b border-[#EDF1ED] p-6"><Avatar name={activeConv.peerName} url={activePeer?.avatarUrl} size="lg"/><h3 className="mt-3 text-sm font-bold text-[#20382B]">{activeConv.peerName}</h3><p className="mt-1 text-[10px] text-[#849087]">{activeConv.isGroup ? 'Groupe' : roleLabels[activePeer?.role || ''] || 'Membre de l’établissement'}</p></div>
            {activeConv.isGroup && <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
              <div className="mb-4 rounded-xl bg-[#F5F8F5] p-3">
                {editingGroup ? <div className="space-y-2">
                  <input value={editGroupName} onChange={(event) => setEditGroupName(event.target.value)} maxLength={80} className="w-full rounded-lg border border-[#DDE7E0] bg-white px-3 py-2 text-xs text-[#263A2E]" placeholder="Nom du groupe"/>
                  <textarea value={editGroupDescription} onChange={(event) => setEditGroupDescription(event.target.value)} maxLength={240} rows={2} className="w-full resize-none rounded-lg border border-[#DDE7E0] bg-white px-3 py-2 text-xs text-[#263A2E]" placeholder="Description"/>
                  <div className="flex gap-2"><button onClick={() => setEditingGroup(false)} className="flex-1 rounded-lg border border-[#DDE7E0] px-3 py-2 text-[10px] font-semibold text-[#607268]">Annuler</button><button disabled={savingGroup || editGroupName.trim().length < 2} onClick={() => void saveGroupProfile()} className="flex-1 rounded-lg bg-[#0A6847] px-3 py-2 text-[10px] font-semibold text-white disabled:opacity-50">{savingGroup ? 'Enregistrement…' : 'Enregistrer'}</button></div>
                </div> : <>
                  <p className="text-[10px] leading-5 text-[#718078]">{activeConv.description || 'Aucune description pour ce groupe.'}</p>
                  {isGroupAdmin && <button onClick={() => { setEditGroupName(activeConv.name || activeConv.peerName || ''); setEditGroupDescription(activeConv.description || ''); setEditingGroup(true); }} className="mt-2 text-[10px] font-semibold text-[#087A50]">Modifier les informations</button>}
                </>}
              </div>
              <div className="mb-3 flex items-center justify-between"><span className="text-[11px] font-bold text-[#263A2E]">Membres du groupe</span><span className="text-[10px] text-[#87938B]">{activeConv.members?.length || 0} membres</span></div>
              {isGroupAdmin && <div className="mb-3 grid grid-cols-2 gap-2"><button onClick={() => { setInvitationMode('ADD'); setSelectedGroupMembers([]); setGroupSearch(''); setShowAddGroupMembers(true); void searchUsers('', setGroupContacts); }} className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#B8D5C2] px-2 py-2.5 text-[10px] font-semibold text-[#087A50]"><Plus className="h-3.5 w-3.5"/> Ajouter</button><button onClick={() => { setInvitationMode('INVITE'); setSelectedGroupMembers([]); setGroupSearch(''); setShowAddGroupMembers(true); void searchUsers('', setGroupContacts); }} className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#B8D5C2] px-2 py-2.5 text-[10px] font-semibold text-[#087A50]"><Users className="h-3.5 w-3.5"/> Inviter</button></div>}
              <div className="space-y-1">{(activeConv.members || []).map((member,index) => <div key={member.id} className="flex items-center gap-2 rounded-xl px-2 py-2">
                <Avatar name={member.fullName} url={member.avatarUrl} size="sm" tone={index}/>
                <div className="min-w-0 flex-1"><div className="truncate text-[11px] font-semibold text-[#263A2E]">{member.fullName}{member.id === user?.id ? ' (Vous)' : ''}</div><div className="mt-0.5 text-[9px] text-[#87938B]">{member.conversationRole === 'ADMIN' ? 'Administrateur du groupe' : (roleLabels[member.role] || member.role)}</div></div>
                {member.id === user?.id && <span className="text-[9px] font-semibold text-[#16865B]">Vous</span>}
                {activeConv.createdBy === user?.id && member.id !== user?.id && <button onClick={() => void transferGroupOwnership(member)} className="rounded-lg p-1.5 text-[#A17B2F]" title="Transférer la propriété du groupe" aria-label={"Transférer la propriété à " + member.fullName}><UserRound className="h-4 w-4"/></button>}
                {isGroupAdmin && member.id !== user?.id && member.id !== activeConv.createdBy && <div className="flex items-center gap-1">
                  <button onClick={() => void promoteGroupMember(member)} className="rounded-lg p-1.5 text-[#087A50]" title={member.conversationRole === 'ADMIN' ? 'Rétrograder en membre' : 'Nommer administrateur'} aria-label={member.conversationRole === 'ADMIN' ? 'Rétrograder en membre' : 'Nommer administrateur'}><ShieldCheck className="h-4 w-4"/></button>
                  <button onClick={() => void removeGroupMember(member)} className="rounded-lg p-1.5 text-[#B35B54]" title="Retirer du groupe" aria-label="Retirer du groupe"><X className="h-4 w-4"/></button>
                </div>}
              </div>)}</div>
              {activeConv.createdBy !== user?.id && <button onClick={() => { const self = activeConv.members?.find((member) => member.id === user?.id); if (self) void removeGroupMember(self); }} className="mt-4 w-full rounded-xl border border-[#E7D6D4] px-3 py-2.5 text-[10px] font-semibold text-[#B35B54]">Quitter le groupe</button>}
            </div>}
            <div className="p-4"><div className="flex items-center gap-3 rounded-xl bg-[#F5F8F5] p-3"><LockKeyhole className="h-4 w-4 text-[#16865B]"/><span className="text-[11px] text-[#53645A]">{activeConv.isGroup ? 'Messages chiffrés séparément pour chaque membre' : 'Conversation protégée par chiffrement de bout en bout'}</span></div></div>
          </div>}
          {groupCallType && activeConv?.isGroup && user && isKeyTrustVerified && <GroupCallPanel conversationId={activeConv.id} groupName={activeConv.name || activeConv.peerName || 'Groupe'} userId={user.id} isAdmin={isGroupAdmin} callType={groupCallType} onClose={() => setGroupCallType(null)}/>}
        </main>
      </div>

      <div className="grid grid-cols-4 border-t border-[#E4EBE5] bg-white px-3 pt-1.5 lg:hidden" style={{ paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))" }}>
        {tabButton('MESSAGES',tr('Messages','Mesaj'),MessageCircle)}{tabButton('CONTACTS',tr('Contacts','Kontak'),Users)}{tabButton('CALLS',tr('Appels','Apèl'),Phone)}{tabButton('SETTINGS',tr('Réglages','Paramèt'),Settings)}
      </div>

      <AnimatePresence>
        {(checkingPeerKeys || unverifiedPeerKeys.length > 0) && <motion.div className="absolute inset-0 z-[115] flex items-center justify-center bg-[#07130D]/75 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#DCE9DF] bg-white p-5 shadow-2xl" initial={{ y: 14, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 10, scale: 0.98 }}>
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#E5F3E9] text-[#176B4C]"><ShieldCheck className="h-5 w-5"/></div>
            <h3 className="text-sm font-bold text-[#1D382A]">Vérification des clés de chiffrement</h3>
            {checkingPeerKeys ? <p className="mt-2 text-xs leading-5 text-[#718177]">Vérification des empreintes des membres de cette conversation…</p> : <>
              <div className="mt-3 rounded-xl border border-[#E5ECE6] bg-[#F8FAF8] p-3"><div className="flex items-center justify-between gap-2"><span className="text-[10px] font-bold text-[#263A2E]">Votre empreinte SHA-256</span><button onClick={() => void copyOwnKeyFingerprint()} disabled={!ownKeyFingerprint} className="rounded-lg border border-[#DDE7E0] px-2.5 py-1.5 text-[9px] font-semibold text-[#176B4C] disabled:opacity-40">Copier</button></div><code className="mt-2 block break-all text-[9px] leading-4 text-[#607268]">{ownKeyFingerprint || 'Empreinte indisponible'}</code></div>
              <p className="mt-2 text-xs leading-5 text-[#718177]">Comparez chaque empreinte complète avec la personne concernée par un autre canal fiable (appel ou rencontre). N’acceptez pas une clé que vous ne pouvez pas vérifier.</p>
              <div className="mt-4 space-y-3">{unverifiedPeerKeys.map((peer) => <div key={peer.id} className="rounded-xl border border-[#E5ECE6] bg-[#F8FAF8] p-3">
                <div className="text-xs font-bold text-[#263A2E]">{peer.name}</div>
                {peer.previousFingerprint && <p className="mt-2 text-[10px] font-semibold text-[#A45A35]">Clé modifiée : vérifiez soigneusement la nouvelle empreinte.</p>}
                {peer.error ? <p className="mt-2 text-[10px] text-[#B34E48]">{peer.error}</p> : <>
                  {peer.previousFingerprint && <><p className="mt-2 text-[9px] text-[#87938B]">Empreinte précédente</p><code className="mt-1 block break-all text-[9px] text-[#68766D]">{peer.previousFingerprint}</code></>}
                  <p className="mt-2 text-[9px] text-[#87938B]">Nouvelle empreinte SHA-256</p>
                  <code className="mt-1 block break-all rounded-lg bg-white p-2 text-[9px] leading-4 text-[#263A2E]">{peer.currentFingerprint}</code>
                  <button onClick={() => void acceptPeerTrust(peer)} disabled={!ownKeyFingerprint} className="mt-3 w-full rounded-xl bg-[#08764E] px-3 py-2.5 text-[10px] font-semibold text-white disabled:opacity-40">J’ai comparé et confirmé cette empreinte</button>
                </>}
              </div>)}</div>
            </>}
          </motion.div>
        </motion.div>}
        {incomingGroupCall && <motion.div className="absolute inset-0 z-[110] flex items-center justify-center bg-[#07130D]/65 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={dismissIncomingGroupCall}>
          <motion.div className="w-full max-w-sm rounded-2xl border border-[#DCE9DF] bg-white p-5 shadow-2xl" initial={{ y: 14, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 10, scale: 0.98 }} onClick={(event) => event.stopPropagation()}>
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#E5F3E9] text-[#176B4C]"><Phone className="h-5 w-5"/></div>
            <h3 className="text-sm font-bold text-[#1D382A]">{incomingGroupCall.title}</h3>
            <p className="mt-2 text-xs leading-5 text-[#718177]">{incomingGroupCall.body}</p>
            <div className="mt-5 grid grid-cols-2 gap-2"><button onClick={dismissIncomingGroupCall} className="rounded-xl border border-[#E1E8E2] px-3 py-2.5 text-xs font-semibold text-[#65736A]">Plus tard</button><button onClick={acceptIncomingGroupCall} className="rounded-xl bg-[#08764E] px-3 py-2.5 text-xs font-semibold text-white">Rejoindre</button></div>
          </motion.div>
        </motion.div>}
        {showInvitations && <motion.div className="absolute inset-0 z-[60] flex items-center justify-center bg-[#092D20]/55 p-3 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShowInvitations(false)}>
          <motion.div className="flex max-h-[min(620px,92%)] w-full max-w-md flex-col overflow-hidden rounded-[22px] bg-white shadow-2xl" initial={{ y: 16, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 12, scale: 0.98 }} onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#E8EEE9] px-5 py-4"><div><h3 className="text-sm font-bold text-[#1D382A]">Invitations de groupe</h3><p className="mt-1 text-[10px] text-[#87938B]">{groupInvitations.length} invitation(s) en attente</p></div><button onClick={() => setShowInvitations(false)} className="rounded-lg p-2 text-[#77867D]"><X className="h-4 w-4"/></button></div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">{groupInvitations.map((invitation) => <div key={invitation.id} className="mb-2 rounded-xl border border-[#E5ECE6] p-3"><div className="text-xs font-bold text-[#263A2E]">{invitation.groupName || 'Groupe'}</div><div className="mt-1 text-[10px] text-[#87938B]">Invité par {invitation.inviterName}</div><div className="mt-3 grid grid-cols-2 gap-2"><button onClick={() => void respondToGroupInvitation(invitation.id, 'DECLINE')} className="rounded-lg border border-[#E2EAE3] px-3 py-2 text-[10px] font-semibold text-[#64736A]">Refuser</button><button onClick={() => void respondToGroupInvitation(invitation.id, 'ACCEPT')} className="rounded-lg bg-[#0A6847] px-3 py-2 text-[10px] font-semibold text-white">Accepter</button></div></div>)}{groupInvitations.length === 0 && <div className="p-8 text-center text-xs text-[#87938B]">Aucune invitation en attente.</div>}</div>
          </motion.div>
        </motion.div>}
        {showNewMessage && <motion.div className="absolute inset-0 z-30 flex items-center justify-center bg-[#092D20]/45 p-3 backdrop-blur-[3px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShowNewMessage(false)}>
          <motion.div className="flex max-h-[min(650px,90%)] w-full max-w-md flex-col overflow-hidden rounded-[22px] bg-white shadow-2xl" initial={{ y: 16, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 12, scale: 0.98 }} onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#E8EEE9] px-5 py-4"><div><h3 className="text-sm font-bold text-[#1D382A]">Nouveau message</h3><p className="mt-1 text-[10px] text-[#87938B]">Choisissez un membre de votre établissement</p></div><button onClick={() => setShowNewMessage(false)} className="rounded-lg p-2 text-[#77867D] hover:bg-[#F1F5F1]"><X className="h-4 w-4"/></button></div>
            <div className="px-4 pt-3"><button onClick={() => { setShowNewMessage(false); setShowCreateGroup(true); void searchUsers('', setGroupContacts); }} className="flex w-full items-center gap-3 rounded-xl border border-[#DDE9E0] bg-[#F4F9F5] p-3 text-left"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#DDEFE3] text-[#087A50]"><Users className="h-5 w-5"/></span><span className="min-w-0 flex-1"><span className="block text-xs font-bold text-[#1D382A]">Créer un groupe</span><span className="mt-1 block text-[10px] text-[#87938B]">Discuter à plusieurs dans votre établissement</span></span><ChevronRight className="h-4 w-4 text-[#87938B]"/></button></div>
            <div className="m-4 flex items-center gap-2 rounded-xl border border-[#E2EAE3] bg-[#F8FAF8] px-3 py-3"><Search className="h-4 w-4 text-[#87958B]"/><input autoFocus value={newMessageSearch} onChange={(event) => setNewMessageSearch(event.target.value)} placeholder="Nom du contact…" className="w-full bg-transparent text-xs outline-none"/></div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">{searchingContacts ? <div className="p-6 text-center text-xs text-[#87938B]">Recherche…</div> : newMessageContacts.map((contact, index) => <button key={contact.id} onClick={() => void openConversation(contact)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-[#F2F7F3]"><Avatar name={contact.fullName} url={contact.avatarUrl} tone={index}/><span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold text-[#24372C]">{contact.fullName}</span><span className="mt-1 block text-[10px] text-[#87938B]">{roleLabels[contact.role] || contact.role}</span></span><ChevronRight className="h-4 w-4 text-[#9AA49D]"/></button>)}
              {!searchingContacts && newMessageContacts.length === 0 && <div className="p-8 text-center text-xs text-[#87938B]">Aucun contact correspondant.</div>}
            </div>
          </motion.div>
        </motion.div>}

        {showCreateGroup && <motion.div className="absolute inset-0 z-40 flex items-center justify-center bg-[#092D20]/55 p-3 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShowCreateGroup(false)}>
          <motion.div className="flex max-h-[min(720px,94%)] w-full max-w-lg flex-col overflow-hidden rounded-[22px] bg-white shadow-2xl" initial={{ y: 18, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 12, scale: 0.98 }} onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#E8EEE9] px-5 py-4"><div><h3 className="text-sm font-bold text-[#1D382A]">Nouveau groupe</h3><p className="mt-1 text-[10px] text-[#87938B]">Créez un espace de discussion</p></div><button onClick={() => setShowCreateGroup(false)} className="rounded-lg p-2 text-[#77867D]"><X className="h-4 w-4"/></button></div>
            <div className="space-y-3 p-4">
              <input value={groupName} onChange={(event) => setGroupName(event.target.value)} maxLength={80} placeholder="Nom du groupe" className="w-full rounded-xl border border-[#E2EAE3] bg-[#F8FAF8] px-3 py-3 text-xs text-[#263A2E] outline-none"/>
              <textarea value={groupDescription} onChange={(event) => setGroupDescription(event.target.value)} maxLength={240} placeholder="Description (facultative)" rows={2} className="w-full resize-none rounded-xl border border-[#E2EAE3] bg-[#F8FAF8] px-3 py-3 text-xs text-[#263A2E] outline-none"/>
              <div className="flex items-center justify-between"><div className="text-xs font-bold text-[#263A2E]">Ajouter des membres</div><span className="text-[10px] text-[#87938B]">{selectedGroupMembers.length} sélectionné(s)</span></div>
              <div className="flex items-center gap-2 rounded-xl border border-[#E2EAE3] bg-[#F8FAF8] px-3 py-2"><Search className="h-4 w-4 text-[#87958B]"/><input value={groupSearch} onChange={(event) => { const value = event.target.value; setGroupSearch(value); void searchUsers(value, setGroupContacts); }} placeholder="Rechercher dans l’établissement…" className="w-full bg-transparent py-1 text-xs text-[#263A2E] outline-none"/></div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
              {groupContacts.filter((contact) => !groupSearch || contact.fullName.toLowerCase().includes(groupSearch.toLowerCase())).map((contact,index) => { const selected = selectedGroupMembers.includes(contact.id); return <button key={contact.id} disabled={!contact.publicKeyE2ee} onClick={() => setSelectedGroupMembers((current) => selected ? current.filter((id) => id !== contact.id) : [...current, contact.id])} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition ${selected ? 'bg-[#EAF5EE]' : 'hover:bg-[#F5F8F5]'}`}><Avatar name={contact.fullName} url={contact.avatarUrl} tone={index}/><span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold text-[#24372C]">{contact.fullName}</span><span className="mt-1 block text-[10px] text-[#87938B]">{roleLabels[contact.role] || contact.role}</span></span><span className={`flex h-5 w-5 items-center justify-center rounded-full border ${selected ? 'border-[#087A50] bg-[#087A50] text-white' : 'border-[#C8D2CA]'}`}>{selected ? <CheckCheck className="h-3 w-3"/> : null}</span></button>; })}
              {groupContacts.length === 0 && <div className="p-6 text-center text-xs text-[#87938B]">Recherchez les membres à ajouter.</div>}
            </div>
            <div className="border-t border-[#E8EEE9] p-4"><button disabled={creatingGroup || groupName.trim().length < 2 || selectedGroupMembers.length < 2} onClick={() => void createGroup()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0A6847] px-4 py-3 text-xs font-semibold text-white disabled:opacity-45">{creatingGroup ? 'Création…' : 'Créer le groupe'}<ChevronRight className="h-4 w-4"/></button><p className="mt-2 text-center text-[10px] text-[#87938B]">Vous serez ajouté automatiquement comme créateur.</p></div>
          </motion.div>
        </motion.div>}


        {showAddGroupMembers && activeConv?.isGroup && <motion.div className="absolute inset-0 z-50 flex items-center justify-center bg-[#092D20]/55 p-3 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShowAddGroupMembers(false)}>
          <motion.div className="flex max-h-[min(680px,94%)] w-full max-w-lg flex-col overflow-hidden rounded-[22px] bg-white shadow-2xl" initial={{ y: 18, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 12, scale: 0.98 }} onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#E8EEE9] px-5 py-4"><div><h3 className="text-sm font-bold text-[#1D382A]">{invitationMode === 'INVITE' ? 'Inviter des membres' : 'Ajouter des membres'}</h3><p className="mt-1 text-[10px] text-[#87938B]">Les nouveaux membres doivent disposer d'une clé de chiffrement.</p></div><button onClick={() => setShowAddGroupMembers(false)} className="rounded-lg p-2 text-[#77867D]"><X className="h-4 w-4"/></button></div>
            <div className="m-4 flex items-center gap-2 rounded-xl border border-[#E2EAE3] bg-[#F8FAF8] px-3 py-3"><Search className="h-4 w-4 text-[#87958B]"/><input value={groupSearch} onChange={(event) => { const value = event.target.value; setGroupSearch(value); void searchUsers(value, setGroupContacts); }} placeholder="Rechercher un membre…" className="w-full bg-transparent text-xs outline-none"/></div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">{groupContacts.filter((contact) => !activeConv.members?.some((member) => member.id === contact.id)).map((contact,index) => { const selected = selectedGroupMembers.includes(contact.id); return <button key={contact.id} disabled={!contact.publicKeyE2ee} onClick={() => setSelectedGroupMembers((current) => selected ? current.filter((id) => id !== contact.id) : [...current, contact.id])} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition ${selected ? 'bg-[#EAF5EE]' : 'hover:bg-[#F5F8F5]'}`}><Avatar name={contact.fullName} url={contact.avatarUrl} tone={index}/><span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold text-[#24372C]">{contact.fullName}</span><span className="mt-1 block text-[10px] text-[#87938B]">{roleLabels[contact.role] || contact.role}</span></span><span className={`flex h-5 w-5 items-center justify-center rounded-full border ${selected ? 'border-[#087A50] bg-[#087A50] text-white' : 'border-[#C8D2CA]'}`}>{selected ? <CheckCheck className="h-3 w-3"/> : null}</span></button>; })}</div>
            <div className="border-t border-[#E8EEE9] p-4"><button disabled={addingGroupMembers || sendingInvitations || selectedGroupMembers.length === 0} onClick={() => void (invitationMode === 'INVITE' ? sendGroupInvitations() : addMembersToGroup())} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0A6847] px-4 py-3 text-xs font-semibold text-white disabled:opacity-45">{addingGroupMembers || sendingInvitations ? 'Traitement…' : invitationMode === 'INVITE' ? `Envoyer ${selectedGroupMembers.length} invitation(s)` : `Ajouter ${selectedGroupMembers.length} membre(s)`}<ChevronRight className="h-4 w-4"/></button></div>
          </motion.div>
        </motion.div>}

      </AnimatePresence>
    </motion.div>
  );
};

export default MessagingCenter;
