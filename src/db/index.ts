import dotenv from 'dotenv';
dotenv.config();

import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';
import fs from 'fs';
import path from 'path';
import { runMigrations, type MigrationClient } from './migrate.ts';

const isProduction = process.env.NODE_ENV === 'production';
const databaseUrl = process.env.DATABASE_URL?.trim();

// Strict Production Requirement: DATABASE_URL is mandatory in production.
// Zero fallback to PGlite in production.
if (isProduction) {
  if (!databaseUrl) {
    throw new Error(
      'FATAL: DATABASE_URL est obligatoire en production (PostgreSQL requis). Le serveur refuse de démarrer sans base de données de production.'
    );
  }
  if (!databaseUrl.startsWith('postgres://') && !databaseUrl.startsWith('postgresql://')) {
    throw new Error(
      'FATAL: DATABASE_URL doit être une URL de connexion PostgreSQL valide (postgres:// ou postgresql://) en production.'
    );
  }
}

let clientInstance: MigrationClient;
let dbInstance: any;

if (databaseUrl && databaseUrl !== '') {
  const requiresSsl = isProduction || databaseUrl.includes('sslmode=require') || databaseUrl.includes('neon.tech');
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    ssl: requiresSsl ? { rejectUnauthorized: false } : undefined,
  });
  clientInstance = {
    query: (sql: string, params?: any[]) => pool.query(sql, params),
    exec: async (sql: string) => {
      await pool.query(sql);
    },
  };
  dbInstance = drizzlePg(pool, { schema });
} else {
  // Test and local development: dedicated PGlite instance
  const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  let pglite: PGlite;
  if (isTest) {
    pglite = new PGlite();
  } else {
    const dataDir = path.resolve(process.cwd(), 'data/pglite_db');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    } else {
      const pidFile = path.resolve(dataDir, 'postmaster.pid');
      if (fs.existsSync(pidFile)) {
        try {
          fs.unlinkSync(pidFile);
        } catch {
          // ignore stale pid cleanup error
        }
      }
    }
    pglite = new PGlite(dataDir);
  }
  clientInstance = {
    query: (sql: string, params?: any[]) => pglite.query(sql, params),
    exec: async (sql: string) => {
      await pglite.exec(sql);
    },
  };
  dbInstance = drizzlePglite(pglite, { schema });
}

export const client = clientInstance;
export const db = dbInstance;

/**
 * PostgreSQL Schema Migration & Initialization
 * Executes versioned migrations from migrations/*.sql deterministically.
 */
export async function initDatabase() {
  const result = await runMigrations(clientInstance);
  console.log(`Base de données PostgreSQL initialisée (${result.total} migrations vérifiées/appliquées).`);
  return result;
}
