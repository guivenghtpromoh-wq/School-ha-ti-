import { decryptE2EEMessage, encryptE2EEMessage, getPrivateKey } from '../../api/client';

/**
 * Chiffrement de bout en bout réutilisant les clés School Haïti (ECDH + AES-GCM).
 * Le serveur ne stocke que le texte chiffré: aucun rôle (direction, enseignant, admin) ne peut le lire.
 */
const FAIL_MARK = '[Message chiffré illisible]';
const cache = new Map<string, string | null>();

export async function myKey(userId: string): Promise<CryptoKey | null> {
  try { return await getPrivateKey(userId); } catch { return null; }
}

export interface WireMessage { id: string; mine: boolean; ciphertext: string; iv: string; senderPublicKey: string; recipientPublicKey: string; status: string }

/** Retourne le texte clair, ou null si le message ne peut pas être déchiffré sur cet appareil. */
export async function decryptMessage(m: WireMessage, priv: CryptoKey | null): Promise<string | null> {
  if (m.status === 'DELETED' || !m.ciphertext) return '';
  if (cache.has(m.id)) return cache.get(m.id)!;
  if (!priv) return null;
  const peerKey = m.mine ? m.recipientPublicKey : m.senderPublicKey;
  if (!peerKey) return null;
  const text = await decryptE2EEMessage(m.ciphertext, m.iv, priv, peerKey).catch(() => FAIL_MARK);
  const out = text === FAIL_MARK ? null : text;
  cache.set(m.id, out);
  return out;
}

export async function encryptFor(text: string, priv: CryptoKey, peerPublicKey: string) {
  return encryptE2EEMessage(text, priv, peerPublicKey);
}
