import { generateKeyPairSync } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { validateEnvironment } from '../../src/server/env.ts';

const ENV_KEYS = [
  'NODE_ENV',
  'VITEST',
  'SESSION_SECRET',
  'DATABASE_URL',
  'PLATFORM_ADMIN_EMAIL',
  'FIREBASE_PROJECT_ID',
  'FIREBASE_SERVICE_ACCOUNT_JSON',
  'FIREBASE_AUTH_ONLY',
  'APP_URL',
  'BOOTSTRAP_ENCRYPTION_KEY',
  'TURN_SERVER_URI',
  'TURN_CREDENTIAL',
  'REDIS_URL',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'STORAGE_PROVIDER',
  'S3_BUCKET',
  'S3_ENDPOINT',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
  'APPWRITE_PROJECT_ID',
  'APPWRITE_API_KEY',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'UPSTASH_BLOB_TOKEN',
  'WEB_PUSH_VAPID_PUBLIC_KEY',
  'WEB_PUSH_VAPID_PRIVATE_KEY',
  'WEB_PUSH_VAPID_SUBJECT',
] as const;

const originalEnvironment = new Map<string, string | undefined>();

function setValidProductionEnvironment(storageProvider: 's3' | 'appwrite' | 'supabase' | 'upstash' | 'local') {
  process.env.NODE_ENV = 'production';
  delete process.env.VITEST;
  process.env.SESSION_SECRET = 'session-secret-for-environment-tests-2026';
  process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:5432/school_haiti_test';
  process.env.PLATFORM_ADMIN_EMAIL = 'admin@example.test';
  process.env.FIREBASE_PROJECT_ID = 'schoolhaiti-test';
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = '{}';
  process.env.FIREBASE_AUTH_ONLY = 'true';
  process.env.APP_URL = 'https://school.example.test';
  process.env.BOOTSTRAP_ENCRYPTION_KEY = 'bootstrap-encryption-test-key-'.repeat(2);
  process.env.TURN_SERVER_URI = 'turn:turn.example.test:3478';
  process.env.TURN_CREDENTIAL = 'turn-provider-test-secret';
  process.env.REDIS_URL = 'redis://127.0.0.1:6379';
  process.env.STORAGE_PROVIDER = storageProvider;
  const vapidPair = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  process.env.WEB_PUSH_VAPID_PUBLIC_KEY = vapidPair.publicKey.subarray(-65).toString('base64url');
  process.env.WEB_PUSH_VAPID_PRIVATE_KEY = vapidPair.privateKey;
  process.env.WEB_PUSH_VAPID_SUBJECT = 'mailto:push@example.test';

  for (const key of [
    'S3_BUCKET', 'S3_ENDPOINT', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY',
    'APPWRITE_PROJECT_ID', 'APPWRITE_API_KEY',
    'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'UPSTASH_BLOB_TOKEN',
  ]) delete process.env[key];
}

describe('production storage provider environment validation', () => {
  afterEach(() => {
    for (const key of ENV_KEYS) {
      const value = originalEnvironment.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    originalEnvironment.clear();
  });

  it('requires Appwrite credentials without requiring unrelated S3 credentials', () => {
    for (const key of ENV_KEYS) originalEnvironment.set(key, process.env[key]);
    setValidProductionEnvironment('appwrite');
    process.env.APPWRITE_PROJECT_ID = 'appwrite-project-test';
    process.env.APPWRITE_API_KEY = 'appwrite-server-test-key';

    const validated = validateEnvironment();

    expect(validated.STORAGE_PROVIDER).toBe('appwrite');
  });

  it('rejects an incomplete S3 configuration when S3 is selected', () => {
    for (const key of ENV_KEYS) originalEnvironment.set(key, process.env[key]);
    setValidProductionEnvironment('s3');

    expect(() => validateEnvironment()).toThrow(/S3_BUCKET/);
  });

  it('rejects local storage in production', () => {
    for (const key of ENV_KEYS) originalEnvironment.set(key, process.env[key]);
    setValidProductionEnvironment('local');

    expect(() => validateEnvironment()).toThrow(/local est interdit en production/);
  });
});
