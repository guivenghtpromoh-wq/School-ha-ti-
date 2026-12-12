import dotenv from 'dotenv';
dotenv.config();

import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';
import fs from 'fs';
import path from 'path';
import { runMigrations } from './migrate.ts';

const isProduction = process.env.NODE_ENV === 'production';
const appDatabaseUrl = process.env.DATABASE_URL_APP || process.env.DATABASE_URL;
const migrationDatabaseUrl = process.env.DATABASE_URL || appDatabaseUrl;
const hasDedicatedAppDatabaseUrl = Boolean(process.env.DATABASE_URL_APP);

if (isProduction && (!appDatabaseUrl || appDatabaseUrl.trim() === '')) {
  console.error('FATAL: Une URL PostgreSQL applicative est obligatoire en production.');
  throw new Error('FATAL: DATABASE_URL_APP ou DATABASE_URL est obligatoire. Démarrage refusé.');
}
if (isProduction && hasDedicatedAppDatabaseUrl && (!process.env.DATABASE_URL || process.env.DATABASE_URL.trim() === '')) {
  console.error('FATAL: DATABASE_URL doit rester configurée pour les migrations privilégiées.');
  throw new Error('FATAL: DATABASE_URL est obligatoire lorsque DATABASE_URL_APP est configurée.');
}

let clientInstance: any;
let dbInstance: any;
let migrationClientInstance: any;

if (appDatabaseUrl) {
  const appRequiresSsl = isProduction || appDatabaseUrl.includes('sslmode=require') || appDatabaseUrl.includes('neon.tech');
  const appPool = new pg.Pool({
    connectionString: appDatabaseUrl,
    ssl: appRequiresSsl ? { rejectUnauthorized: true } : undefined,
  });
  clientInstance = {
    query: (sql: string, params?: any[]) => appPool.query(sql, params),
    exec: async (sql: string) => {
      await appPool.query(sql);
    },
  };
  dbInstance = drizzlePg(appPool, { schema });

  if (migrationDatabaseUrl === appDatabaseUrl) {
    migrationClientInstance = clientInstance;
  } else {
    const migrationRequiresSsl = isProduction || migrationDatabaseUrl!.includes('sslmode=require') || migrationDatabaseUrl!.includes('neon.tech');
    const migrationPool = new pg.Pool({
      connectionString: migrationDatabaseUrl,
      ssl: migrationRequiresSsl ? { rejectUnauthorized: true } : undefined,
    });
    migrationClientInstance = {
      query: (sql: string, params?: any[]) => migrationPool.query(sql, params),
      exec: async (sql: string) => {
        await migrationPool.query(sql);
      },
    };
  }
} else {
  if (isProduction) {
    console.error('FATAL: En production, DATABASE_URL est obligatoire et doit pointer vers un cluster PostgreSQL valide.');
    throw new Error('FATAL: Base de données de production invalide ou absente.');
  }
  const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  let pglite: PGlite;
  if (isTest) {
    pglite = new PGlite();
  } else {
    const dataDir = path.resolve(process.cwd(), 'data/pglite_db');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    pglite = new PGlite(dataDir);
  }
  clientInstance = pglite;
  dbInstance = drizzlePglite(pglite, { schema });
  migrationClientInstance = clientInstance;
}

export const client = clientInstance;
export const db = dbInstance;

// PostgreSQL Schema Migration & Initialization (Strictly versioned via migrations/*.sql)
export async function initDatabase() {
  // Migrations use the privileged DATABASE_URL; application queries use DATABASE_URL_APP.
  // When no separate app URL is configured (local/test compatibility), both share one client.
  const migrationClient = migrationClientInstance || client;

  // A full baseline migration is safe only for an empty database. Existing deployments
  // may have been provisioned outside this repository; never replay a baseline over them.
  const existingSchemaResult = await migrationClient.query(
    "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name <> 'schema_migrations') AS has_existing_schema;"
  );
  const existingSchemaRows = existingSchemaResult.rows || existingSchemaResult;
  const hasExistingSchema = Boolean(existingSchemaRows?.[0]?.has_existing_schema);

  let appliedVersions: string[] = [];
  try {
    const appliedResult = await migrationClient.query('SELECT version FROM schema_migrations;');
    const appliedRows = appliedResult.rows || appliedResult;
    appliedVersions = (appliedRows || []).map((row: any) => row.version);
  } catch {
    appliedVersions = [];
  }

  if (hasExistingSchema && !appliedVersions.includes('0012_initial_schema')) {
    throw new Error(
      'Schéma PostgreSQL existant détecté sans migration baseline 0012_initial_schema. ' +
      'Arrêt volontaire: comparez le schéma réel à src/db/schema.ts et marquez la baseline comme appliquée uniquement après validation et sauvegarde restaurable.'
    );
  }

  await runMigrations(
    async (sql: string) => {
      await migrationClient.exec(sql);
    },
    async () => appliedVersions
  );
  console.log('PostgreSQL database schema initialized successfully via versioned migrations.');
}
