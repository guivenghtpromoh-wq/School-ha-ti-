/**
 * Centralized Environment Configuration & Validation for SCHOOL HAÏT
 * 
 * Strict Production Guarantees:
 * - In production (NODE_ENV=production): Missing critical variables immediately cause a startup failure.
 * - Zero fallback secrets, zero default passwords, zero mock configurations.
 * - In test environments: Uses explicitly identified test configurations.
 */

export interface ValidatedEnv {
  NODE_ENV: 'production' | 'development' | 'test';
  PORT: number;
  DATABASE_URL: string;
  SESSION_SECRET: string;
  PLATFORM_ADMIN_EMAIL: string;
  STORAGE_PROVIDER: 's3' | 'appwrite' | 'supabase' | 'upstash' | 'local';
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  APP_URL?: string;
  S3_ENDPOINT?: string;
  S3_REGION?: string;
  S3_BUCKET?: string;
  S3_ACCESS_KEY_ID?: string;
  S3_SECRET_ACCESS_KEY?: string;
  TURN_SERVER_URI?: string;
  TURN_USERNAME?: string;
  TURN_CREDENTIAL?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
}

import crypto from 'crypto';
import { isWebPushConfigured } from './messaging-push.ts';

const INSECURE_SECRETS = [
  'secret',
  'development-secret',
  'change-me',
  'random-secret',
  'default-secret',
  'test_session_secret_for_vitest_isolated_runs_32_chars',
];

export function validateEnvironment(): ValidatedEnv {
  const nodeEnv = (process.env.NODE_ENV || 'development') as 'production' | 'development' | 'test';
  const isProduction = nodeEnv === 'production';
  const isTest = nodeEnv === 'test' || Boolean(process.env.VITEST);

  const errors: string[] = [];

  // 1. SESSION_SECRET Validation (Directive 6: SESSION_SECRET obligatoire en production, suppression crypto.randomBytes fallback)
  let sessionSecret = process.env.SESSION_SECRET?.trim() || '';
  if (isProduction) {
    if (!sessionSecret) {
      errors.push('SESSION_SECRET est obligatoire en production.');
    } else if (sessionSecret.length < 32) {
      errors.push('SESSION_SECRET est trop court (minimum 32 caractères requis).');
    } else if (INSECURE_SECRETS.includes(sessionSecret.toLowerCase())) {
      errors.push('SESSION_SECRET non sécurisé ou valeur par défaut détectée en production.');
    }
  } else {
    if (!sessionSecret || sessionSecret.length < 32 || INSECURE_SECRETS.includes(sessionSecret.toLowerCase())) {
      sessionSecret = crypto.randomBytes(32).toString('hex');
      process.env.SESSION_SECRET = sessionSecret;
      console.warn('[SECURITY] SESSION_SECRET généré dynamiquement pour cette instance.');
    }
  }

  // 2. DATABASE_URL Validation
  const dbUrl = process.env.DATABASE_URL?.trim() || '';
  if (isProduction) {
    if (!dbUrl) {
      errors.push('DATABASE_URL est obligatoire en production.');
    } else if (!dbUrl.startsWith('postgres://') && !dbUrl.startsWith('postgresql://')) {
      errors.push('DATABASE_URL doit être une URL de connexion PostgreSQL valide (postgres:// ou postgresql://).');
    }
  } else {
    if (!dbUrl) {
      console.warn('[AI Studio] DATABASE_URL non configuré — utilisation du moteur de base de données embarqué PGlite.');
    } else if (!dbUrl.startsWith('postgres://') && !dbUrl.startsWith('postgresql://')) {
      errors.push('DATABASE_URL doit être une URL de connexion PostgreSQL valide (postgres:// ou postgresql://).');
    }
  }

  // 3. PLATFORM_ADMIN_EMAIL Validation
  let platformAdminEmail = process.env.PLATFORM_ADMIN_EMAIL?.trim() || '';
  if (isProduction && !platformAdminEmail) {
    errors.push('PLATFORM_ADMIN_EMAIL est obligatoire en production.');
  } else if (!platformAdminEmail) {
    platformAdminEmail = 'admin@schoolhait.local';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(platformAdminEmail)) {
    errors.push('PLATFORM_ADMIN_EMAIL doit être une adresse email syntaxiquement valide.');
  }

  // Storage provider selection must match the provider-specific credentials.
  const configuredStorageProvider = process.env.STORAGE_PROVIDER?.trim().toLowerCase();
  const hasS3Credentials = Boolean(
    process.env.S3_ENDPOINT?.trim() &&
    process.env.S3_ACCESS_KEY_ID?.trim() &&
    process.env.S3_SECRET_ACCESS_KEY?.trim()
  );
  const storageProvider = (configuredStorageProvider || (hasS3Credentials ? 's3' : 'local')) as ValidatedEnv['STORAGE_PROVIDER'];
  if (!['s3', 'appwrite', 'supabase', 'upstash', 'local'].includes(storageProvider)) {
    errors.push('STORAGE_PROVIDER doit être s3, appwrite, supabase, upstash ou local.');
  }
  if (isProduction && !isTest) {
    if (!configuredStorageProvider) errors.push('STORAGE_PROVIDER doit être explicitement configuré en production.');
    if (storageProvider === 'local') errors.push('STORAGE_PROVIDER=local est interdit en production.');
    if (storageProvider === 's3') {
      if (!process.env.S3_BUCKET?.trim()) errors.push('S3_BUCKET est obligatoire lorsque STORAGE_PROVIDER=s3.');
      if (!process.env.S3_ENDPOINT?.trim()) errors.push('S3_ENDPOINT est obligatoire lorsque STORAGE_PROVIDER=s3.');
      if (!process.env.S3_ACCESS_KEY_ID?.trim()) errors.push('S3_ACCESS_KEY_ID est obligatoire lorsque STORAGE_PROVIDER=s3.');
      if (!process.env.S3_SECRET_ACCESS_KEY?.trim()) errors.push('S3_SECRET_ACCESS_KEY est obligatoire lorsque STORAGE_PROVIDER=s3.');
    }
    if (storageProvider === 'appwrite' && (!process.env.APPWRITE_PROJECT_ID?.trim() || !process.env.APPWRITE_API_KEY?.trim())) {
      errors.push('APPWRITE_PROJECT_ID et APPWRITE_API_KEY sont obligatoires lorsque STORAGE_PROVIDER=appwrite.');
    }
    if (storageProvider === 'supabase' && (!process.env.SUPABASE_URL?.trim() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim())) {
      errors.push('SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont obligatoires lorsque STORAGE_PROVIDER=supabase.');
    }
    if (storageProvider === 'upstash' && !process.env.UPSTASH_BLOB_TOKEN?.trim()) {
      errors.push('UPSTASH_BLOB_TOKEN est obligatoire lorsque STORAGE_PROVIDER=upstash.');
    }
  }

  // Firebase Authentication is the production identity provider.
  if (isProduction && !isTest) {
    if (!isWebPushConfigured()) errors.push('La configuration Web Push VAPID (clé publique, clé privée correspondante et sujet) est obligatoire en production.');
    if (!process.env.FIREBASE_PROJECT_ID?.trim()) errors.push('FIREBASE_PROJECT_ID est obligatoire en production.');
    if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()) errors.push('FIREBASE_SERVICE_ACCOUNT_JSON est obligatoire en production.');
    if (process.env.FIREBASE_AUTH_ONLY !== 'true') errors.push('FIREBASE_AUTH_ONLY doit être true en production.');
  }

  // 4. Directive 11: Production Mandatory Variables (Startup Failure)
  if (isProduction && !isTest) {
    if (!process.env.APP_URL?.trim()) errors.push('APP_URL est obligatoire en production.');
    if (!process.env.BOOTSTRAP_ENCRYPTION_KEY?.trim()) errors.push('BOOTSTRAP_ENCRYPTION_KEY est obligatoire en production.');
    if (!process.env.TURN_SERVER_URI?.trim()) errors.push('TURN_SERVER_URI est obligatoire en production.');
    if (!process.env.TURN_CREDENTIAL?.trim()) errors.push('TURN_CREDENTIAL (clé API du fournisseur de credentials TURN temporaires) est obligatoire en production.');
    // WebSocket signaling needs Redis Pub/Sub subscriptions. Upstash REST alone
    // can publish key/value commands but cannot keep a native SUBSCRIBE connection.
    const nativeRedisUrl = process.env.REDIS_URL?.trim() || '';
    if (!/^rediss?:\\/\\//.test(nativeRedisUrl)) {
      errors.push('REDIS_URL doit contenir une URL Redis native redis:// ou rediss:// en production pour le Pub/Sub WebSocket ; UPSTASH_REDIS_REST_URL seul ne suffit pas.');
    }
    if (process.env.UPSTASH_REDIS_REST_URL && !process.env.UPSTASH_REDIS_REST_TOKEN?.trim()) {
      errors.push('UPSTASH_REDIS_REST_TOKEN est obligatoire lorsque UPSTASH_REDIS_REST_URL est configuré.');
    }
  }

  // 5. S3 Storage Configuration Validation
  const hasAnyS3Config = Boolean(
    process.env.S3_ENDPOINT ||
    process.env.S3_BUCKET ||
    process.env.S3_ACCESS_KEY_ID ||
    process.env.S3_SECRET_ACCESS_KEY
  );
  if (hasAnyS3Config && !isProduction && storageProvider === 's3') {
    if (!process.env.S3_ENDPOINT?.trim()) errors.push('S3_ENDPOINT est requis lorsque le stockage S3 est activé.');
    if (!process.env.S3_BUCKET?.trim()) errors.push('S3_BUCKET est requis lorsque le stockage S3 est activé.');
    if (!process.env.S3_ACCESS_KEY_ID?.trim()) errors.push('S3_ACCESS_KEY_ID est requis lorsque le stockage S3 est activé.');
    if (!process.env.S3_SECRET_ACCESS_KEY?.trim()) errors.push('S3_SECRET_ACCESS_KEY est requis lorsque le stockage S3 est activé.');
  }

  // If any errors in production, refuse startup immediately
  if (errors.length > 0) {
    const errorBanner = [
      '\n=================================================================',
      '⛔ ÉCHEC DU CONTRÔLE DE SÉCURITÉ DE L’ENVIRONNEMENT (STARTUP FAILURE)',
      '=================================================================',
      ...errors.map((e) => ` ❌ ${e}`),
      '=================================================================\n',
    ].join('\n');

    console.error(errorBanner);
    throw new Error(`Échec de validation des variables d’environnement : ${errors.join(' ; ')}`);
  }

  return {
    NODE_ENV: nodeEnv,
    PORT: parseInt(process.env.PORT || '3000', 10),
    DATABASE_URL: dbUrl,
    SESSION_SECRET: sessionSecret || (isTest ? 'test_session_secret_for_vitest_isolated_runs_32_chars' : ''),
    PLATFORM_ADMIN_EMAIL: platformAdminEmail,
    STORAGE_PROVIDER: storageProvider,
    FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID?.trim(),
    FIREBASE_SERVICE_ACCOUNT_JSON: process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
    APP_URL: process.env.APP_URL?.trim(),
    S3_ENDPOINT: process.env.S3_ENDPOINT?.trim(),
    S3_REGION: process.env.S3_REGION?.trim() || 'us-west-2',
    S3_BUCKET: process.env.S3_BUCKET?.trim(),
    S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID?.trim(),
    S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY?.trim(),
    TURN_SERVER_URI: process.env.TURN_SERVER_URI?.trim(),
    TURN_USERNAME: process.env.TURN_USERNAME?.trim(),
    TURN_CREDENTIAL: process.env.TURN_CREDENTIAL?.trim(),
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL?.trim(),
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN?.trim(),
  };
}
