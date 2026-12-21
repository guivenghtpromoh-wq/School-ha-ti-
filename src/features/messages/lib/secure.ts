/**
 * End-to-end encryption helpers for School Haïti Messages.
 *
 * These functions reproduce, unchanged, the cryptographic protocol of the
 * existing messaging client (#112): ECDH P-256 + AES-GCM from `api/client.ts`,
 * one envelope per member for groups (`iv = 'group-envelope-v1'`), and the v2
 * encrypted attachment container (random AES-256 key wrapped per recipient).
 * Only the presentation layer changed; nothing here weakens or alters the format.
 */
import { apiFetch, decryptE2EEMessage, encryptE2EEMessage, getPrivateKey } from '../../../api/client';

export const GROUP_ENVELOPE_IV = 'group-envelope-v1';
export const DECRYPT_FAILED = '[Message chiffré illisible]';
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export interface KeyedMember { id: string; publicKeyE2ee?: string | null }

export interface CipherMessage {
  id: string;
  senderId: string;
  ciphertext: string;
  iv: string;
  senderPublicKey?: string | null;
  content?: string;
}

export type DecryptResult = { ok: true; text: string } | { ok: false; reason: 'noKey' | 'notForDevice' | 'unreadable' };

/** Decrypts one stored message for the current user (direct or group envelope). */
export async function decryptStored(
  m: CipherMessage,
  conv: { isGroup: boolean; peerPublicKey?: string | null },
  myId: string,
  myKey: CryptoKey | null,
): Promise<DecryptResult> {
  if (!myKey) return { ok: false, reason: 'noKey' };
  if (m.ciphertext && m.iv === GROUP_ENVELOPE_IV && conv.isGroup) {
    try {
      const envelopes = JSON.parse(m.ciphertext) as Record<string, { ciphertext: string; iv: string }>;
      const env = envelopes[myId];
      if (!env || !m.senderPublicKey) return { ok: false, reason: 'notForDevice' };
      const text = await decryptE2EEMessage(env.ciphertext, env.iv, myKey, m.senderPublicKey);
      return text === DECRYPT_FAILED ? { ok: false, reason: 'unreadable' } : { ok: true, text };
    } catch {
      return { ok: false, reason: 'unreadable' };
    }
  }
  if (m.ciphertext && m.iv) {
    // Outgoing: counterpart is the peer's key (ECDH is symmetric). Incoming: sender key at send time.
    const counterpart = m.senderId === myId ? conv.peerPublicKey : m.senderPublicKey || conv.peerPublicKey;
    if (!counterpart) return { ok: false, reason: 'noKey' };
    const text = await decryptE2EEMessage(m.ciphertext, m.iv, myKey, counterpart);
    return text === DECRYPT_FAILED ? { ok: false, reason: 'unreadable' } : { ok: true, text };
  }
  return { ok: false, reason: 'unreadable' };
}

export interface StatusEnvelope { recipientId: string; ciphertext: string; iv: string }
export interface StatusRecipient { id: string; publicKeyE2ee?: string | null }

/** Encrypt one personal text status independently for each permitted recipient, including the author. */
export async function encryptPersonalStatus(
  plain: string,
  me: { id: string; publicKeyE2ee?: string | null },
  recipients: StatusRecipient[],
): Promise<{ statusType: 'TEXT'; senderPublicKey: string; envelopes: StatusEnvelope[] }> {
  const text = plain.trim();
  if (!text || text.length > 700) throw new Error('STATUS_TEXT_INVALID');
  if (!me.publicKeyE2ee) throw new Error('MY_KEY_MISSING');
  const myKey = await getPrivateKey(me.id);
  if (!myKey) throw new Error('MY_KEY_MISSING');
  const unique = new Map<string, string>();
  unique.set(me.id, me.publicKeyE2ee);
  for (const recipient of recipients) {
    if (!recipient.id || !recipient.publicKeyE2ee) throw new Error('STATUS_RECIPIENT_KEY_MISSING');
    unique.set(recipient.id, recipient.publicKeyE2ee);
  }
  const envelopes: StatusEnvelope[] = [];
  for (const [recipientId, publicKey] of unique) {
    const encrypted = await encryptE2EEMessage(text, myKey, publicKey);
    envelopes.push({ recipientId, ciphertext: encrypted.ciphertext, iv: encrypted.iv });
  }
  return { statusType: 'TEXT', senderPublicKey: me.publicKeyE2ee, envelopes };
}

/** Decrypt a personal status only on a recipient device using its local private key. */
export async function decryptPersonalStatus(
  status: { ciphertext: string; iv: string; senderPublicKey: string },
  userId: string,
): Promise<DecryptResult> {
  const myKey = await getPrivateKey(userId);
  if (!myKey) return { ok: false, reason: 'noKey' };
  try {
    const text = await decryptE2EEMessage(status.ciphertext, status.iv, myKey, status.senderPublicKey);
    return text === DECRYPT_FAILED ? { ok: false, reason: 'unreadable' } : { ok: true, text };
  } catch { return { ok: false, reason: 'unreadable' }; }
}

/** Encrypts plaintext for a conversation exactly as the existing client does. */
export async function encryptForConversation(
  plain: string,
  conv: { isGroup: boolean; members: KeyedMember[]; peerPublicKey?: string | null },
  myKey: CryptoKey,
): Promise<{ ciphertext: string; iv: string }> {
  if (conv.isGroup) {
    const recipients = conv.members;
    if (recipients.length < 3 || recipients.some((m) => !m.publicKeyE2ee)) throw new Error('GROUP_KEYS_MISSING');
    const envelopes: Record<string, { ciphertext: string; iv: string }> = {};
    for (const member of recipients) envelopes[member.id] = await encryptE2EEMessage(plain, myKey, member.publicKeyE2ee!);
    return { ciphertext: JSON.stringify(envelopes), iv: GROUP_ENVELOPE_IV };
  }
  if (!conv.peerPublicKey) throw new Error('PEER_KEY_MISSING');
  return encryptE2EEMessage(plain, myKey, conv.peerPublicKey);
}

/* ------------------------------------------------------------------ Attachments (container v2) */

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.avif': 'image/avif', '.heic': 'image/heic', '.heif': 'image/heif',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.doc': 'application/msword', '.xls': 'application/vnd.ms-excel', '.ppt': 'application/vnd.ms-powerpoint',
  '.odt': 'application/vnd.oasis.opendocument.text', '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
  '.odp': 'application/vnd.oasis.opendocument.presentation', '.txt': 'text/plain', '.csv': 'text/csv',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4',
};

export function resolveMime(file: File): string {
  const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : '';
  const declared = (file.type || '').split(';')[0].trim().toLowerCase();
  if (declared && declared !== 'application/octet-stream') return declared;
  if (ext === '.webm') return file.type.startsWith('video/') ? 'video/webm' : 'audio/webm';
  return MIME_BY_EXT[ext] || declared;
}

const toBase64 = (bytes: Uint8Array) => {
  let binary = '';
  for (let o = 0; o < bytes.length; o += 0x8000) binary += String.fromCharCode(...bytes.subarray(o, Math.min(o + 0x8000, bytes.length)));
  return btoa(binary);
};
const fromBase64 = (value: string) => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

export interface EncryptedPersonalMediaStatus {
  statusType: 'PHOTO' | 'VIDEO';
  senderPublicKey: string;
  envelopes: StatusEnvelope[];
  container: string;
  mimeType: string;
}

/** Encrypts a photo/video and wraps its AES key for each permitted status recipient. */
export async function encryptPersonalStatusMedia(
  file: File,
  me: { id: string; publicKeyE2ee?: string | null },
  recipients: StatusRecipient[],
): Promise<EncryptedPersonalMediaStatus> {
  if (file.size < 1) throw new Error('FILE_EMPTY');
  if (file.size > MAX_ATTACHMENT_BYTES) throw new Error('FILE_TOO_LARGE');
  const mimeType = resolveMime(file);
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'];
  if (!allowed.includes(mimeType)) throw new Error('STATUS_MEDIA_TYPE');
  if (!me.publicKeyE2ee) throw new Error('MY_KEY_MISSING');
  const myKey = await getPrivateKey(me.id);
  if (!myKey) throw new Error('MY_KEY_MISSING');
  const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : '';
  const raw = new Uint8Array(await file.arrayBuffer());
  const aesKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const payloadIv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: payloadIv }, aesKey, raw));
  const keyBase64 = toBase64(new Uint8Array(await crypto.subtle.exportKey('raw', aesKey)));
  const nameIv = crypto.getRandomValues(new Uint8Array(12));
  const encryptedName = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nameIv }, aesKey, new TextEncoder().encode(file.name)));
  const unique = new Map<string, string>([[me.id, me.publicKeyE2ee]]);
  for (const recipient of recipients) {
    if (!recipient.id || !recipient.publicKeyE2ee) throw new Error('STATUS_RECIPIENT_KEY_MISSING');
    unique.set(recipient.id, recipient.publicKeyE2ee);
  }
  const envelopes: Record<string, { ciphertext: string; iv: string }> = {};
  for (const [recipientId, publicKey] of unique) envelopes[recipientId] = await encryptE2EEMessage(keyBase64, myKey, publicKey);
  const container = JSON.stringify({ v: 2, mimeType, fileSize: file.size,
    fileName: { ciphertext: toBase64(encryptedName), iv: toBase64(nameIv) },
    payload: { ciphertext: toBase64(encrypted), iv: toBase64(payloadIv) }, envelopes });
  return { statusType: mimeType.startsWith('image/') ? 'PHOTO' : 'VIDEO', senderPublicKey: me.publicKeyE2ee,
    envelopes: Object.entries(envelopes).map(([recipientId, envelope]) => ({ recipientId, ...envelope })), container, mimeType };
}

export async function uploadEncryptedPersonalStatusMedia(statusId: string, encrypted: EncryptedPersonalMediaStatus): Promise<void> {
  const ext = encrypted.mimeType === 'image/jpeg' ? '.jpg' : encrypted.mimeType === 'image/png' ? '.png' : encrypted.mimeType === 'image/webp' ? '.webp' : encrypted.mimeType === 'video/mp4' ? '.mp4' : '.webm';
  await apiFetch(`/messaging/statuses/${encodeURIComponent(statusId)}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent('status-media' + ext), 'X-File-Mime': encrypted.mimeType, 'X-File-Encrypted': 'e2ee-v1' },
    body: new Blob([encrypted.container], { type: 'application/octet-stream' }),
  });
}

export interface UploadedAttachment { id: string; attachmentUrl: string; mimeType: string; fileName: string; fileSize: number }

/** Encrypts a file client-side and uploads the opaque container. The server never sees the file or its name. */
export async function uploadEncryptedAttachment(
  file: File,
  conversationId: string,
  conv: { isGroup: boolean; members: KeyedMember[]; peerId?: string | null; peerPublicKey?: string | null },
  me: { id: string; publicKeyE2ee?: string | null },
  isStillTarget: () => boolean,
): Promise<UploadedAttachment> {
  if (file.size < 1) throw new Error('FILE_EMPTY');
  if (file.size > MAX_ATTACHMENT_BYTES) throw new Error('FILE_TOO_LARGE');
  const myKey = await getPrivateKey(me.id);
  if (!myKey || !me.publicKeyE2ee) throw new Error('MY_KEY_MISSING');
  const mimeType = resolveMime(file);
  if (!mimeType) throw new Error('FILE_TYPE');
  const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : '';
  const raw = new Uint8Array(await file.arrayBuffer());
  const aesKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const payloadIv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: payloadIv }, aesKey, raw));
  const keyBase64 = toBase64(new Uint8Array(await crypto.subtle.exportKey('raw', aesKey)));
  const nameIv = crypto.getRandomValues(new Uint8Array(12));
  const encName = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nameIv }, aesKey, new TextEncoder().encode(file.name)));
  const recipients = conv.isGroup ? conv.members : [{ id: conv.peerId || '', publicKeyE2ee: conv.peerPublicKey }];
  if (conv.isGroup && (recipients.length < 3 || recipients.some((m) => !m.publicKeyE2ee))) throw new Error('GROUP_KEYS_MISSING');
  if (!conv.isGroup && !conv.peerPublicKey) throw new Error('PEER_KEY_MISSING');
  const all = [...recipients.filter((m) => m.id && m.publicKeyE2ee), { id: me.id, publicKeyE2ee: me.publicKeyE2ee }];
  const envelopes: Record<string, { ciphertext: string; iv: string }> = {};
  for (const r of all) if (!envelopes[r.id]) envelopes[r.id] = await encryptE2EEMessage(keyBase64, myKey, r.publicKeyE2ee!);
  const container = JSON.stringify({
    v: 2, mimeType, fileSize: file.size,
    fileName: { ciphertext: toBase64(encName), iv: toBase64(nameIv) },
    payload: { ciphertext: toBase64(encrypted), iv: toBase64(payloadIv) },
    envelopes,
  });
  if (!isStillTarget()) throw new Error('TARGET_CHANGED');
  const result = await apiFetch<UploadedAttachment>(`/conversations/${encodeURIComponent(conversationId)}/attachments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent('piece-jointe' + ext), 'X-File-Mime': mimeType, 'X-File-Encrypted': 'e2ee-v1' },
    body: new Blob([container], { type: 'application/octet-stream' }),
  });
  if (!isStillTarget()) {
    await apiFetch(`/messaging/attachments/${encodeURIComponent(result.id)}`, { method: 'DELETE' }).catch(() => undefined);
    throw new Error('TARGET_CHANGED');
  }
  return { ...result, fileName: file.name };
}

export async function deletePendingAttachment(id: string): Promise<void> {
  await apiFetch(`/messaging/attachments/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export interface DecryptedAttachment { blobUrl: string; fileName: string; mimeType: string; size: number }

const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** Downloads and decrypts an attachment container for the current user. Caller must revoke `blobUrl`. */
export async function decryptAttachment(
  attachmentUrl: string, mimeType: string, senderPublicKey: string, userId: string, fallbackName: string,
): Promise<DecryptedAttachment> {
  const response = await fetch(attachmentUrl, { credentials: 'include' });
  if (!response.ok) throw new Error('DOWNLOAD');
  const declared = Number(response.headers.get('Content-Length') || 0);
  if (declared > 15 * 1024 * 1024) throw new Error('TOO_LARGE');
  const text = await response.text();
  if (text.length > 15 * 1024 * 1024) throw new Error('TOO_LARGE');
  const c = JSON.parse(text);
  const env = c?.envelopes?.[userId];
  if (c?.v !== 2 || c?.mimeType !== mimeType || !Number.isSafeInteger(c?.fileSize) || c.fileSize < 1 || c.fileSize > MAX_ATTACHMENT_BYTES
    || typeof env?.ciphertext !== 'string' || !B64.test(env.ciphertext) || typeof env?.iv !== 'string' || !/^[A-Za-z0-9+/]{16}$/.test(env.iv)
    || typeof c?.payload?.ciphertext !== 'string' || !B64.test(c.payload.ciphertext) || typeof c?.payload?.iv !== 'string') throw new Error('ENVELOPE');
  const myKey = await getPrivateKey(userId);
  if (!myKey) throw new Error('NO_KEY');
  const keyBase64 = await decryptE2EEMessage(env.ciphertext, env.iv, myKey, senderPublicKey);
  if (!keyBase64 || keyBase64 === DECRYPT_FAILED) throw new Error('KEY');
  const iv = fromBase64(c.payload.iv);
  const cipher = fromBase64(c.payload.ciphertext);
  if (iv.byteLength !== 12 || cipher.byteLength !== c.fileSize + 16) throw new Error('INCOMPLETE');
  const aesKey = await crypto.subtle.importKey('raw', fromBase64(keyBase64), { name: 'AES-GCM' }, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, cipher);
  let fileName = fallbackName;
  if (c.fileName && typeof c.fileName.ciphertext === 'string' && typeof c.fileName.iv === 'string') {
    const encName = fromBase64(c.fileName.ciphertext);
    const nameIv = fromBase64(c.fileName.iv);
    if (nameIv.byteLength !== 12 || encName.byteLength > 1024) throw new Error('NAME');
    const nameBytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nameIv }, aesKey, encName);
    // eslint-disable-next-line no-control-regex
    const clean = new TextDecoder().decode(nameBytes).split(/[\\/]/).pop()?.replace(/[\u0000-\u001F\u007F]/g, '').slice(0, 180);
    if (clean) fileName = clean;
  }
  return { blobUrl: URL.createObjectURL(new Blob([plain], { type: mimeType })), fileName, mimeType, size: c.fileSize };
}
