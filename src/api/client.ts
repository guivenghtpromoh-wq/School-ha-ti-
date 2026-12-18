// API client & WebCrypto E2EE utilities for SCHOOL HAÏT

function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp('(^|;\\s*)(' + name + ')=([^;]*)'));
  if (!match) return null;
  try { return decodeURIComponent(match[3]); } catch { return match[3]; }
}

export async function apiFetch<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const csrf = getCookie('sh_csrf');
  if (csrf && !headers.has('X-CSRF-Token')) {
    headers.set('X-CSRF-Token', csrf);
  }

  const response = await fetch(`/api${endpoint}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    let errorMessage = 'Une erreur est survenue.';
    if (contentType.includes('application/json')) {
      try {
        const errorJson = await response.json();
        errorMessage = errorJson.error || errorJson.message || errorMessage;
      } catch {
        errorMessage = 'Le serveur a renvoyé une réponse JSON invalide.';
      }
    } else {
      errorMessage = 'Le serveur API a renvoyé une page HTML au lieu de JSON. Le raccordement du backend doit être vérifié.';
    }
    throw new Error(errorMessage);
  }

  if (!contentType.includes('application/json')) {
    throw new Error('Réponse API invalide : le serveur a renvoyé du HTML au lieu de JSON. Vérifiez le service backend et son URL.');
  }

  try {
    return await response.json();
  } catch {
    throw new Error('Le serveur API a renvoyé un JSON illisible.');
  }
}

// ==========================================
// E2EE Keystore & Cryptographic primitives
// ==========================================

const DB_NAME = 'school_hait_e2ee_keystore';
const STORE_PRIVATE_KEYS = 'private_keys';
const STORE_FINGERPRINTS = 'peer_fingerprints';

const memPrivateKeys = new Map<string, CryptoKey>();
const memFingerprints = new Map<string, string>();

function getWebCrypto(): Crypto {
  if (typeof window !== 'undefined' && window.crypto) return window.crypto;
  if (typeof globalThis !== 'undefined' && globalThis.crypto) return globalThis.crypto;
  throw new Error('Web Crypto API is not supported in this runtime.');
}

function bufferToBase64(buf: Uint8Array): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(buf).toString('base64');
  let binary = '';
  for (let i = 0; i < buf.byteLength; i++) {
    binary += String.fromCharCode(buf[i]);
  }
  return btoa(binary);
}

function base64ToBuffer(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
  const binary = atob(b64);
  const buf = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    buf[i] = binary.charCodeAt(i);
  }
  return buf;
}

function getIndexedDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PRIVATE_KEYS)) db.createObjectStore(STORE_PRIVATE_KEYS);
        if (!db.objectStoreNames.contains(STORE_FINGERPRINTS)) db.createObjectStore(STORE_FINGERPRINTS);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function computeFingerprint(jwkOrStr: string | object): Promise<string> {
  let jwk: any;
  try {
    jwk = typeof jwkOrStr === 'string' ? JSON.parse(jwkOrStr) : jwkOrStr;
  } catch {
    throw new Error('La clé publique du contact est invalide.');
  }
  if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' ||
      typeof jwk.x !== 'string' || !jwk.x || typeof jwk.y !== 'string' || !jwk.y) {
    throw new Error('La clé publique du contact n’est pas une clé ECDH P-256 valide.');
  }
  const crypto = getWebCrypto();
  const canonical = `EC:P-256:${jwk.x}:${jwk.y}`;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  const bytes = new Uint8Array(hash);
  // Display the complete 256-bit fingerprint; truncating it to 64 bits weakens manual key comparison.
  return `SHA256:${Array.from(bytes).map(b => b.toString(16).padStart(2, '0').toUpperCase()).join(':')}`;
}

export async function generateE2EEKeyPair(): Promise<{ publicKeyJwk: string; privateKey: CryptoKey; fingerprint: string }> {
  const crypto = getWebCrypto();
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey', 'deriveBits']
  );
  const pubJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const jwkStr = JSON.stringify(pubJwk);
  const fp = await computeFingerprint(jwkStr);
  return { publicKeyJwk: jwkStr, privateKey: pair.privateKey, fingerprint: fp };
}


async function storePrivateKeysAtomically(
  userId: string,
  entries: Array<{ key: CryptoKey; publicKeyJwk: string }>,
  current: { key: CryptoKey; publicKeyJwk: string },
): Promise<void> {
  const db = await getIndexedDB();
  if (!db) throw new Error('Le stockage persistant des clés est indisponible sur cet appareil.');
  const prepared = await Promise.all(entries.map(async (entry) => ({
    id: `${userId}:${await computeFingerprint(entry.publicKeyJwk)}`,
    key: entry.key,
  })));
  const currentId = `${userId}:${await computeFingerprint(current.publicKeyJwk)}`;
  await new Promise<void>((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(STORE_PRIVATE_KEYS, 'readwrite');
      const store = tx.objectStore(STORE_PRIVATE_KEYS);
      for (const entry of prepared) store.put(entry.key, entry.id);
      store.put(current.key, userId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error('Impossible d’enregistrer atomiquement le trousseau E2EE.'));
      tx.onabort = () => reject(new Error('Restauration du trousseau interrompue; aucune clé partielle n’a été validée.'));
    } catch {
      reject(new Error('Impossible d’accéder au stockage sécurisé du navigateur.'));
    }
  });
  for (const entry of prepared) memPrivateKeys.set(entry.id, entry.key);
  memPrivateKeys.set(currentId, current.key);
  memPrivateKeys.set(userId, current.key);
}

export async function removePrivateKeyForPublicKey(userId: string, publicKeyJwk: string): Promise<void> {
  const db = await getIndexedDB();
  if (!db) throw new Error('Le stockage persistant des clés est indisponible sur cet appareil.');
  const id = `${userId}:${await computeFingerprint(publicKeyJwk)}`;
  await new Promise<void>((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_PRIVATE_KEYS, 'readwrite');
      tx.objectStore(STORE_PRIVATE_KEYS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error('Impossible de nettoyer la clé temporaire.'));
      tx.onabort = () => reject(new Error('Nettoyage de la clé temporaire interrompu.'));
    } catch { reject(new Error('Impossible d’accéder au stockage sécurisé du navigateur.')); }
  });
  memPrivateKeys.delete(id);
}

export async function storePrivateKey(userId: string, key: CryptoKey, publicKeyJwk?: string): Promise<void> {
  const db = await getIndexedDB();
  if (!db) {
    throw new Error('Le stockage persistant des clés est indisponible sur cet appareil. Le chiffrement ne sera pas activé.');
  }
  let publicJwk: any;
  try {
    if (publicKeyJwk) publicJwk = JSON.parse(publicKeyJwk);
    else {
      const privateJwk = await getWebCrypto().subtle.exportKey('jwk', key);
      publicJwk = { kty: privateJwk.kty, crv: privateJwk.crv, x: privateJwk.x, y: privateJwk.y };
    }
  } catch {
    throw new Error('Impossible d’identifier la clé publique associée à cette clé privée.');
  }
  const fingerprint = await computeFingerprint(publicJwk);
  const versionedId = `${userId}:${fingerprint}`;
  await new Promise<void>((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_PRIVATE_KEYS, 'readwrite');
      const store = tx.objectStore(STORE_PRIVATE_KEYS);
      store.put(key, versionedId);
      store.put(key, userId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error('Impossible d’enregistrer la clé privée dans le stockage sécurisé du navigateur.'));
      tx.onabort = () => reject(new Error('Enregistrement de la clé privée interrompu.'));
    } catch {
      reject(new Error('Impossible d’accéder au stockage sécurisé du navigateur.'));
    }
  });
  memPrivateKeys.set(userId, key);
  memPrivateKeys.set(versionedId, key);
}

export async function getPrivateKeyForPublicKey(userId: string, publicKeyJwk: string): Promise<CryptoKey | null> {
  const fingerprint = await computeFingerprint(publicKeyJwk);
  const versionedId = `${userId}:${fingerprint}`;
  if (memPrivateKeys.has(versionedId)) return memPrivateKeys.get(versionedId) || null;
  const db = await getIndexedDB();
  if (!db) return null;
  const versioned = await new Promise<CryptoKey | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_PRIVATE_KEYS, 'readonly');
      const req = tx.objectStore(STORE_PRIVATE_KEYS).get(versionedId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
  if (versioned) {
    memPrivateKeys.set(versionedId, versioned);
    return versioned;
  }
  const current = await getPrivateKey(userId);
  if (!current) return null;
  try {
    const jwk = await getWebCrypto().subtle.exportKey('jwk', current);
    const expected = JSON.parse(publicKeyJwk);
    if (jwk.x === expected.x && jwk.y === expected.y) return current;
  } catch {}
  return null;
}

export async function getPrivateKey(userId: string): Promise<CryptoKey | null> {
  if (memPrivateKeys.has(userId)) return memPrivateKeys.get(userId) || null;
  const db = await getIndexedDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PRIVATE_KEYS, 'readonly');
      const req = tx.objectStore(STORE_PRIVATE_KEYS).get(userId);
      req.onsuccess = () => {
        const res = req.result;
        if (res) {
          memPrivateKeys.set(userId, res);
          resolve(res);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function exportE2EERecoveryBackup(userId: string, passphrase: string): Promise<string> {
  if (passphrase.length < 12) throw new Error('La phrase secrète doit contenir au moins 12 caractères.');
  const crypto = getWebCrypto();
  const db = await getIndexedDB();
  if (!db) throw new Error('Le stockage persistant des clés est indisponible sur cet appareil.');
  const records = await new Promise<Array<{ id: IDBValidKey; key: CryptoKey }>>((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_PRIVATE_KEYS, 'readonly');
      const store = tx.objectStore(STORE_PRIVATE_KEYS);
      const keyRequest = store.getAllKeys();
      const valueRequest = store.getAll();
      tx.oncomplete = () => {
        const ids = keyRequest.result || [];
        const values = valueRequest.result || [];
        resolve(ids.map((id, i) => ({ id, key: values[i] })).filter((x) =>
          x.id === userId || (typeof x.id === 'string' && x.id.startsWith(`${userId}:`))
        ));
      };
      tx.onerror = () => reject(new Error('Impossible de lire le trousseau E2EE.'));
      tx.onabort = () => reject(new Error('Lecture du trousseau E2EE interrompue.'));
    } catch { reject(new Error('Impossible d’accéder au trousseau E2EE.')); }
  });
  const unique = new Map<string, { publicKeyJwk: string; privateKey: string; current: boolean }>();
  records.sort((a, b) => Number(a.id === userId) - Number(b.id === userId));
  for (const record of records) {
    if (!record.key || !record.key.extractable) throw new Error('Une clé du trousseau ne peut pas être sauvegardée.');
    const privateJwk = await crypto.subtle.exportKey('jwk', record.key);
    if (!privateJwk.x || !privateJwk.y) throw new Error('Une clé du trousseau est invalide.');
    const publicKeyJwk = JSON.stringify({ kty: 'EC', crv: 'P-256', x: privateJwk.x, y: privateJwk.y });
    const fingerprint = await computeFingerprint(publicKeyJwk);
    const pkcs8 = await crypto.subtle.exportKey('pkcs8', record.key);
    unique.set(fingerprint, {
      publicKeyJwk,
      privateKey: bufferToBase64(new Uint8Array(pkcs8)),
      current: record.id === userId,
    });
  }
  if (!unique.size || ![...unique.values()].some((x) => x.current)) throw new Error('Aucune clé active n’est disponible pour ce compte.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const wrappingKey = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const payload = new TextEncoder().encode(JSON.stringify({ keys: Array.from(unique.values()) }));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrappingKey, payload);
  return JSON.stringify({ version: 2, algorithm: 'PBKDF2-SHA256/AES-256-GCM', salt: bufferToBase64(salt), iv: bufferToBase64(iv), ciphertext: bufferToBase64(new Uint8Array(encrypted)) });
}

export async function restoreE2EERecoveryBackup(userId: string, backupText: string, passphrase: string, expectedPublicKeyJwk: string): Promise<void> {
  const crypto = getWebCrypto();
  const backup = JSON.parse(backupText);
  if (backup?.algorithm !== 'PBKDF2-SHA256/AES-256-GCM' || ![1, 2].includes(backup?.version)) {
    throw new Error('Format de sauvegarde non reconnu.');
  }
  const salt = base64ToBuffer(backup.salt);
  const iv = base64ToBuffer(backup.iv);
  const ciphertext = base64ToBuffer(backup.ciphertext);
  if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 32 || ciphertext.length > 1024 * 1024) {
    throw new Error('Sauvegarde E2EE invalide ou trop volumineuse.');
  }
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const wrappingKey = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: new Uint8Array(salt).buffer as ArrayBuffer, iterations: 310000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const pkcs8 = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(iv).buffer as ArrayBuffer }, wrappingKey, new Uint8Array(ciphertext).buffer as ArrayBuffer);
  const expected = JSON.parse(expectedPublicKeyJwk);

  if (backup.version === 1) {
    const privateKey = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey', 'deriveBits']);
    const privateJwk = await crypto.subtle.exportKey('jwk', privateKey);
    if (!privateJwk.x || !privateJwk.y || privateJwk.x !== expected.x || privateJwk.y !== expected.y) {
      throw new Error('Cette sauvegarde ne correspond pas à la clé publique enregistrée pour ce compte.');
    }
    await storePrivateKeysAtomically(userId, [{ key: privateKey, publicKeyJwk: expectedPublicKeyJwk }], { key: privateKey, publicKeyJwk: expectedPublicKeyJwk });
    return;
  }

  const payload = JSON.parse(new TextDecoder().decode(pkcs8));
  if (!Array.isArray(payload?.keys) || payload.keys.length < 1 || payload.keys.length > 50) {
    throw new Error('Le trousseau de sauvegarde est invalide.');
  }
  const imported: Array<{ key: CryptoKey; publicKeyJwk: string; current: boolean }> = [];
  let currentFound = false;
  for (const item of payload.keys) {
    if (typeof item?.publicKeyJwk !== 'string' || typeof item?.privateKey !== 'string') throw new Error('Entrée de clé invalide dans la sauvegarde.');
    const publicJwk = JSON.parse(item.publicKeyJwk);
    const keyBytes = base64ToBuffer(item.privateKey);
    const privateKey = await crypto.subtle.importKey('pkcs8', new Uint8Array(keyBytes).buffer as ArrayBuffer, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey', 'deriveBits']);
    const privateJwk = await crypto.subtle.exportKey('jwk', privateKey);
    if (publicJwk.kty !== 'EC' || publicJwk.crv !== 'P-256' || privateJwk.x !== publicJwk.x || privateJwk.y !== publicJwk.y) {
      throw new Error('Une clé privée ne correspond pas à sa clé publique dans la sauvegarde.');
    }
    const isCurrent = publicJwk.x === expected.x && publicJwk.y === expected.y;
    currentFound ||= isCurrent;
    imported.push({ key: privateKey, publicKeyJwk: item.publicKeyJwk, current: isCurrent });
  }
  if (!currentFound) throw new Error('La sauvegarde ne contient pas la clé publique actuellement enregistrée pour ce compte.');
  // Une seule transaction IndexedDB : aucune restauration partielle en cas d’échec.
  const current = imported.find((item) => item.current)!;
  await storePrivateKeysAtomically(userId, imported, current);
}
export async function checkPeerKeyFingerprint(peerId: string, peerPublicKeyJwk: string): Promise<{ changed: boolean; currentFingerprint: string; previousFingerprint?: string }> {
  const fp = await computeFingerprint(peerPublicKeyJwk);
  const db = await getIndexedDB();
  let prev = memFingerprints.get(peerId);
  if (!prev && db) {
    prev = await new Promise<string | undefined>((resolve) => {
      try {
        const tx = db.transaction(STORE_FINGERPRINTS, 'readonly');
        const req = tx.objectStore(STORE_FINGERPRINTS).get(peerId);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  }
  if (!prev) {
    // First contact is not trusted silently: require the member to compare and explicitly accept this fingerprint.
    return { changed: true, currentFingerprint: fp };
  }
  if (prev === fp) {
    return { changed: false, currentFingerprint: fp };
  }
  return { changed: true, previousFingerprint: prev, currentFingerprint: fp };
}

export async function acceptPeerKeyFingerprint(peerId: string, peerPublicKeyJwk: string): Promise<string> {
  const fp = await computeFingerprint(peerPublicKeyJwk);
  memFingerprints.set(peerId, fp);
  const db = await getIndexedDB();
  if (db) {
    try {
      const tx = db.transaction(STORE_FINGERPRINTS, 'readwrite');
      tx.objectStore(STORE_FINGERPRINTS).put(fp, peerId);
    } catch {}
  }
  return fp;
}

async function deriveSharedAesKey(privateKey: CryptoKey, peerPublicKeyJwk: string | object): Promise<CryptoKey> {
  const crypto = getWebCrypto();
  const jwk = typeof peerPublicKeyJwk === 'string' ? JSON.parse(peerPublicKeyJwk) : peerPublicKeyJwk;
  const importedPeerKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: importedPeerKey },
    privateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptE2EEMessage(text: string, myPrivateKey: CryptoKey, peerPublicKeyJwk: string): Promise<{ ciphertext: string; iv: string }> {
  const crypto = getWebCrypto();
  const aesKey = await deriveSharedAesKey(myPrivateKey, peerPublicKeyJwk);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(text);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, encoded);
  return {
    ciphertext: bufferToBase64(new Uint8Array(encrypted)),
    iv: bufferToBase64(iv),
  };
}

export async function decryptE2EEMessage(ciphertext: string, iv: string, myPrivateKey: CryptoKey, peerPublicKeyJwk: string): Promise<string> {
  try {
    const crypto = getWebCrypto();
    const aesKey = await deriveSharedAesKey(myPrivateKey, peerPublicKeyJwk);
    const ivBuf = base64ToBuffer(iv);
    const cipherBuf = base64ToBuffer(ciphertext);
    const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ivBuf as unknown as BufferSource }, aesKey, cipherBuf as unknown as BufferSource);
    return new TextDecoder().decode(decrypted);
  } catch (err) {
    console.error('Decryption failed:', err);
    return '[Message chiffré illisible]';
  }
}
