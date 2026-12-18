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
const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
// Automated tests must never connect to DATABASE_URL: test fixtures write to the database.
// Always use a fresh in-memory PGlite instance in test mode, even if a developer shell
// happens to contain production or staging database credentials.
const databaseUrl = isTest ? undefined : process.env.DATABASE_URL;

if (isProduction && (!databaseUrl || databaseUrl.trim() === '')) {
  console.error('FATAL: En production, DATABASE_URL est obligatoire et doit être configuré avec une URL PostgreSQL valide.');
  console.error('Refus catégorique de démarrer ou de basculer silencieusement vers une base PGlite locale.');
  throw new Error('FATAL: DATABASE_URL est obligatoire en production. Démarrage refusé.');
}

let clientInstance: any;
let dbInstance: any;
let withPostgresMigrationLock: ((work: (lockedClient: any) => Promise<void>) => Promise<void>) | null = null;

if (databaseUrl) {
  const requiresSsl = isProduction || databaseUrl.includes('sslmode=require') || databaseUrl.includes('neon.tech');
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    ssl: requiresSsl ? { rejectUnauthorized: true } : undefined,
  });
  clientInstance = {
    query: (sql: string, params?: any[]) => pool.query(sql, params),
    exec: async (sql: string) => {
      await pool.query(sql);
    },
  };
  dbInstance = drizzlePg(pool, { schema });

  // Serialize schema initialization across all application instances sharing PostgreSQL.
  // The lock and every migration statement use the same checked-out connection.
  const MIGRATION_ADVISORY_LOCK_ID = 734821906;
  withPostgresMigrationLock = async (work) => {
    const connection = await pool.connect();
    let acquired = false;
    try {
      await connection.query('SELECT pg_advisory_lock($1)', [MIGRATION_ADVISORY_LOCK_ID]);
      acquired = true;
      await work({
        query: (sql: string, params?: any[]) => connection.query(sql, params),
        exec: async (sql: string) => { await connection.query(sql); },
      });
    } finally {
      if (acquired) {
        try {
          await connection.query('SELECT pg_advisory_unlock($1)', [MIGRATION_ADVISORY_LOCK_ID]);
        } finally {
          connection.release();
        }
      } else {
        connection.release();
      }
    }
  };
} else {
  if (isProduction) {
    console.error('FATAL: En production, DATABASE_URL est obligatoire et doit pointer vers un cluster PostgreSQL valide.');
    throw new Error('FATAL: Base de données de production invalide ou absente.');
  }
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
}

export const client = clientInstance;
export const db = dbInstance;

// PostgreSQL Schema Migration & Initialization (Strictly versioned via migrations/*.sql)
export async function initDatabase() {
  const initialize = async (migrationClient: any = client) => {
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
        if (typeof migrationClient.exec === 'function') {
          await migrationClient.exec(sql);
        } else {
          await migrationClient.query(sql);
        }
      },
      async () => {
        const appliedResult = await migrationClient.query('SELECT version FROM schema_migrations;');
        const appliedRows = appliedResult.rows || appliedResult;
        return (appliedRows || []).map((row: any) => row.version);
      }
    );
    console.log('PostgreSQL database schema initialized successfully via versioned migrations.');
  };

  if (withPostgresMigrationLock) {
    await withPostgresMigrationLock(initialize);
  } else {
    // PGlite is process-local in test mode and uses a single embedded database instance.
    await initialize(client);
  }
}
