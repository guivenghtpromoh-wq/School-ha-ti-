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
const databaseUrl = process.env.DATABASE_URL;

if (isProduction && (!databaseUrl || databaseUrl.trim() === '')) {
  console.error('FATAL: En production, DATABASE_URL est obligatoire et doit être configuré avec une URL PostgreSQL valide.');
  console.error('Refus catégorique de démarrer ou de basculer silencieusement vers une base PGlite locale.');
  throw new Error('FATAL: DATABASE_URL est obligatoire en production. Démarrage refusé.');
}

let clientInstance: any;
let dbInstance: any;

if (databaseUrl) {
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
}

export const client = clientInstance;
export const db = dbInstance;

// PostgreSQL Schema Migration & Initialization (Strictly versioned via migrations/*.sql)
export async function initDatabase() {
  await runMigrations(
    async (sql: string) => {
      await client.exec(sql);
    },
    async () => {
      try {
        const res = await client.query('SELECT version FROM schema_migrations;');
        const rows = res.rows || res;
        return (rows || []).map((r: any) => r.version);
      } catch {
        return [];
      }
    }
  );
  console.log('PostgreSQL database schema initialized successfully via versioned migrations.');
}
