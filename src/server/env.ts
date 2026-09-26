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
  APP_URL?: string;
  S3_ENDPOINT?: string;
  S3_REGION?: string;
  S3_BUCKET?: string;
  S3_ACCESS_KEY_ID?: string;
  S3_SECRET_ACCESS_KEY?: string;
  TURN_SERVER_URI?: string;
  TURN_USERNAME?: string;
  TURN_CREDENTIAL?: string;
  REDIS_URL?: string;
}

const INSECURE_SECRETS = [
  'secret',
  'development-secret',
  'change-me',
  'random-secret',
  'default-secret',
  'school_hait_resilient_session_secret_fallback_key_32_chars_ok',
  'test_session_secret_for_vitest_isolated_runs_32_chars',
];

export function validateEnvironment(): ValidatedEnv {
  const nodeEnv = (process.env.NODE_ENV || 'development') as 'production' | 'development' | 'test';
  const isProduction = nodeEnv === 'production';
  const isTest = nodeEnv === 'test' || Boolean(process.env.VITEST);

  const errors: string[] = [];

  // 1. SESSION_SECRET Validation
  const sessionSecret = process.env.SESSION_SECRET?.trim() || '';
  if (isProduction) {
    if (!sessionSecret) {
      errors.push('SESSION_SECRET est obligatoire en production.');
    } else if (sessionSecret.length < 32) {
      errors.push(`SESSION_SECRET est trop court (${sessionSecret.length} caractères). Minimum 32 caractères requis en production.`);
    } else if (INSECURE_SECRETS.includes(sessionSecret.toLowerCase())) {
      errors.push('SESSION_SECRET utilise une valeur par défaut ou non sécurisée interdite en production.');
    }
  } else if (!isTest) {
    if (!sessionSecret || sessionSecret.length < 32 || INSECURE_SECRETS.includes(sessionSecret.toLowerCase())) {
      errors.push('SESSION_SECRET doit comporter au moins 32 caractères forts dans votre fichier .env.');
    }
  }

  // 2. DATABASE_URL Validation
  const dbUrl = process.env.DATABASE_URL?.trim() || '';
  if (isProduction) {
    if (!dbUrl) {
      errors.push('DATABASE_URL est obligatoire en production.');
    } else if (!dbUrl.startsWith('postgres://') && !dbUrl.startsWith('postgresql://')) {
      errors.push('DATABASE_URL doit être une URL de connexion PostgreSQL valide (postgres:// ou postgresql://) en production.');
    }
  }

  // 3. PLATFORM_ADMIN_EMAIL Validation
  const platformAdminEmail = process.env.PLATFORM_ADMIN_EMAIL?.trim() || '';
  if (isProduction) {
    if (!platformAdminEmail) {
      errors.push('PLATFORM_ADMIN_EMAIL est obligatoire en production.');
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(platformAdminEmail)) {
      errors.push('PLATFORM_ADMIN_EMAIL doit être une adresse email syntaxiquement valide.');
    }
  }

  // 4. S3 Storage Configuration Validation
  const hasS3Config = Boolean(
    process.env.S3_ENDPOINT ||
    process.env.S3_BUCKET ||
    process.env.S3_ACCESS_KEY_ID ||
    process.env.S3_SECRET_ACCESS_KEY
  );
  if (isProduction && hasS3Config) {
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
    APP_URL: process.env.APP_URL?.trim(),
    S3_ENDPOINT: process.env.S3_ENDPOINT?.trim(),
    S3_REGION: process.env.S3_REGION?.trim() || 'us-west-2',
    S3_BUCKET: process.env.S3_BUCKET?.trim(),
    S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID?.trim(),
    S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY?.trim(),
    TURN_SERVER_URI: process.env.TURN_SERVER_URI?.trim(),
    TURN_USERNAME: process.env.TURN_USERNAME?.trim(),
    TURN_CREDENTIAL: process.env.TURN_CREDENTIAL?.trim(),
    REDIS_URL: process.env.REDIS_URL?.trim(),
  };
}
