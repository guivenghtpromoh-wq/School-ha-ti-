/**
 * End-to-End Encryption (E2EE) using Web Crypto API (ECDH P-256 + AES-GCM 256-bit)
 * Compatible with modern browsers and Node.js test runtimes.
 * Private keys are generated and maintained client-side, never sent in cleartext to the server.
 */

const KEY_STORAGE_PREFIX = 'sh_e2ee_priv_key_';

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

// Generate ECDH P-256 Keypair
export async function generateE2EEKeyPair(): Promise<{
  publicKeyJwk: string;
  privateKey: CryptoKey;
}> {
  const crypto = getCrypto();
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'ECDH',
      namedCurve: 'P-256',
    },
    true, // extractable for local client-side storage
    ['deriveKey', 'deriveBits']
  );

  const jwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const jwkString = JSON.stringify(jwk);

  return {
    publicKeyJwk: jwkString,
    privateKey: keyPair.privateKey,
  };
}

// Store private key in localStorage
export async function savePrivateKey(userId: string, privateKey: CryptoKey): Promise<void> {
  if (typeof localStorage === 'undefined') return;
  const crypto = getCrypto();
  const jwk = await crypto.subtle.exportKey('jwk', privateKey);
  localStorage.setItem(KEY_STORAGE_PREFIX + userId, JSON.stringify(jwk));
}

// Load private key
export async function loadPrivateKey(userId: string): Promise<CryptoKey | null> {
  if (typeof localStorage === 'undefined') return null;
  const raw = localStorage.getItem(KEY_STORAGE_PREFIX + userId);
  if (!raw) return null;
  try {
    const crypto = getCrypto();
    const jwk = JSON.parse(raw);
    return await crypto.subtle.importKey(
      'jwk',
      jwk,
      {
        name: 'ECDH',
        namedCurve: 'P-256',
      },
      true,
      ['deriveKey', 'deriveBits']
    );
  } catch (err) {
    console.error('Failed to import private key', err);
    return null;
  }
}

// Derive AES-GCM key from My Private Key + Peer Public Key
export async function deriveSharedKey(myPrivateKey: CryptoKey, theirPublicKeyJwk: string): Promise<CryptoKey> {
  const crypto = getCrypto();
  const jwk = JSON.parse(theirPublicKeyJwk);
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

// Encrypt plaintext with ECDH + AES-GCM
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

// Decrypt ciphertext with ECDH + AES-GCM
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
