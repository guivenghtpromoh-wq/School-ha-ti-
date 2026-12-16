/**
 * End-to-End Encryption (E2EE) using Web Crypto API (ECDH P-256 + AES-GCM 256-bit).
 *
 * Security notice:
 * - Encryption is performed client-side in the browser execution environment.
 * - Private keys are stored in IndexedDB (as CryptoKey objects where supported) rather than plaintext localStorage.
 * - This implementation relies on software-isolated Web Cryptography and does NOT claim hardware-backed (HSM/SE) storage.
 */

const IDB_NAME = 'school_hait_e2ee_keystore';
const IDB_STORE_KEYS = 'private_keys';
const IDB_STORE_PEERS = 'peer_fingerprints';
const MEMORY_KEY_STORE = new Map<string, CryptoKey>();
const MEMORY_PEER_STORE = new Map<string, string>();

function getCrypto(): Crypto {
  if (typeof window !== 'undefined' && window.crypto) {
    return window.crypto;
  }
  if (typeof globalThis !== 'undefined' && (globalThis as any).crypto) {
    return (globalThis as any).crypto;
  }
  throw new Error('Web Crypto API is not supported in this runtime.');
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// Open IndexedDB database safely
function openKeystoreDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_KEYS)) {
          db.createObjectStore(IDB_STORE_KEYS);
        }
        if (!db.objectStoreNames.contains(IDB_STORE_PEERS)) {
          db.createObjectStore(IDB_STORE_PEERS);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Compute standardized cryptographic fingerprint of an ECDH public key (SHA-256 over canonical EC JWK coordinates)
 */
export async function computeKeyFingerprint(publicKeyJwk: string): Promise<string> {
  let jwk: any;
  try {
    jwk = typeof publicKeyJwk === 'string' ? JSON.parse(publicKeyJwk) : publicKeyJwk;
  } catch {
    throw new Error('Clé publique E2EE invalide.');
  }
  if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' ||
      typeof jwk.x !== 'string' || !jwk.x || typeof jwk.y !== 'string' || !jwk.y) {
    throw new Error('La clé publique doit être une clé ECDH P-256 valide.');
  }
  const crypto = getCrypto();
  const canonical = `EC:P-256:${jwk.x}:${jwk.y}`;
  const hashBuffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  const hashBytes = new Uint8Array(hashBuffer);
  const hex = Array.from(hashBytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(':');
  return `SHA256:${hex}`;
}

/**
 * Generate a new ECDH P-256 Keypair
 */
export async function generateE2EEKeyPair(): Promise<{
  publicKeyJwk: string;
  privateKey: CryptoKey;
  fingerprint: string;
}> {
  const crypto = getCrypto();
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'ECDH',
      namedCurve: 'P-256',
    },
    true, // extractable during initial export, then saved safely in IndexedDB
    ['deriveKey', 'deriveBits']
  );

  const jwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const jwkString = JSON.stringify(jwk);
  const fingerprint = await computeKeyFingerprint(jwkString);

  return {
    publicKeyJwk: jwkString,
    privateKey: keyPair.privateKey,
    fingerprint,
  };
}

/**
 * Save private key securely in IndexedDB (with in-memory fallback for test environments)
 */
export async function savePrivateKey(userId: string, privateKey: CryptoKey): Promise<void> {
  MEMORY_KEY_STORE.set(userId, privateKey);

  const db = await openKeystoreDB();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_KEYS, 'readwrite');
      const store = tx.objectStore(IDB_STORE_KEYS);
      store.put(privateKey, userId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Load private key from IndexedDB or memory
 */
export async function loadPrivateKey(userId: string): Promise<CryptoKey | null> {
  if (MEMORY_KEY_STORE.has(userId)) {
    return MEMORY_KEY_STORE.get(userId) || null;
  }

  const db = await openKeystoreDB();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_KEYS, 'readonly');
      const store = tx.objectStore(IDB_STORE_KEYS);
      const req = store.get(userId);
      req.onsuccess = () => {
        const key = req.result as CryptoKey | undefined;
        if (key) {
          MEMORY_KEY_STORE.set(userId, key);
          resolve(key);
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

/**
 * Detect whether a peer's public key fingerprint has changed (MITM warning)
 */
export async function detectPeerKeyChange(peerUserId: string, peerPublicKeyJwk: string): Promise<{ changed: boolean; previousFingerprint?: string; currentFingerprint: string }> {
  const currentFingerprint = await computeKeyFingerprint(peerPublicKeyJwk);
  const db = await openKeystoreDB();

  let stored: string | undefined = MEMORY_PEER_STORE.get(peerUserId);

  if (!stored && db) {
    stored = await new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE_PEERS, 'readonly');
        const req = tx.objectStore(IDB_STORE_PEERS).get(peerUserId);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  }

  if (!stored) {
    // Record initial known fingerprint
    MEMORY_PEER_STORE.set(peerUserId, currentFingerprint);
    if (db) {
      try {
        const tx = db.transaction(IDB_STORE_PEERS, 'readwrite');
        tx.objectStore(IDB_STORE_PEERS).put(currentFingerprint, peerUserId);
      } catch {}
    }
    return { changed: false, currentFingerprint };
  }

  if (stored !== currentFingerprint) {
    return {
      changed: true,
      previousFingerprint: stored,
      currentFingerprint,
    };
  }

  return { changed: false, currentFingerprint };
}

/**
 * Update and trust a new peer public key fingerprint
 */
export async function trustPeerKey(peerUserId: string, newPublicKeyJwk: string): Promise<string> {
  const currentFingerprint = await computeKeyFingerprint(newPublicKeyJwk);
  MEMORY_PEER_STORE.set(peerUserId, currentFingerprint);
  const db = await openKeystoreDB();
  if (db) {
    try {
      const tx = db.transaction(IDB_STORE_PEERS, 'readwrite');
      tx.objectStore(IDB_STORE_PEERS).put(currentFingerprint, peerUserId);
    } catch {}
  }
  return currentFingerprint;
}

/**
 * Derive AES-GCM 256-bit symmetric key from Local Private Key + Peer Public Key
 */
export async function deriveSharedKey(myPrivateKey: CryptoKey, theirPublicKeyJwk: string): Promise<CryptoKey> {
  const crypto = getCrypto();
  const jwk = typeof theirPublicKeyJwk === 'string' ? JSON.parse(theirPublicKeyJwk) : theirPublicKeyJwk;
  const theirPublicKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    {
      name: 'ECDH',
      namedCurve: 'P-256',
    },
    false,
    []
  );

  return await crypto.subtle.deriveKey(
    {
      name: 'ECDH',
      public: theirPublicKey,
    },
    myPrivateKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypt plaintext using ECDH + AES-GCM
 */
export async function encryptMessage(
  plaintext: string,
  myPrivateKey: CryptoKey,
  theirPublicKeyJwk: string
): Promise<{ ciphertext: string; iv: string }> {
  const crypto = getCrypto();
  const sharedKey = await deriveSharedKey(myPrivateKey, theirPublicKeyJwk);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const encodedText = new TextEncoder().encode(plaintext);

  const encryptedBuffer = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
    },
    sharedKey,
    encodedText
  );

  return {
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer)),
    iv: bytesToBase64(iv),
  };
}

/**
 * Decrypt ciphertext using ECDH + AES-GCM
 */
export async function decryptMessage(
  ciphertextB64: string,
  ivB64: string,
  myPrivateKey: CryptoKey,
  theirPublicKeyJwk: string
): Promise<string> {
  try {
    const crypto = getCrypto();
    const sharedKey = await deriveSharedKey(myPrivateKey, theirPublicKeyJwk);
    const iv = base64ToBytes(ivB64);
    const encryptedBytes = base64ToBytes(ciphertextB64);

    const decryptedBuffer = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv as BufferSource,
      },
      sharedKey,
      encryptedBytes as BufferSource
    );

    return new TextDecoder().decode(decryptedBuffer);
  } catch (err) {
    console.error('Decryption failed:', err);
    return '[Message chiffré illisible]';
  }
}
