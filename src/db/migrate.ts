import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface MigrationClient {
  query: (sql: string, params?: any[]) => Promise<any>;
  exec: (sql: string) => Promise<any>;
}

/**
 * Deterministic Versioned Migration Runner for PostgreSQL / PGlite
 * Strictly executes migrations/*.sql in chronological order and records them in schema_migrations.
 */
export async function runMigrations(client: MigrationClient, migrationsDir?: string): Promise<{ applied: string[]; total: number }> {
  const dir = migrationsDir || path.resolve(process.cwd(), 'migrations');

  if (!fs.existsSync(dir)) {
    throw new Error(`Dossier de migrations introuvable : ${dir}`);
  }

  // 1. Ensure tracking table exists
  await client.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
  `);

  // 2. Fetch already applied versions
  const appliedResult = await client.query('SELECT version FROM schema_migrations;');
  const appliedRows = appliedResult.rows || appliedResult;
  const appliedSet = new Set<string>(appliedRows.map((r: any) => String(r.version)));

  // 3. Scan and sort all SQL files
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const newlyApplied: string[] = [];

  for (const file of files) {
    const parts = file.split('_');
    const version = parts[0];
    const name = parts.slice(1).join('_').replace(/\.sql$/, '');

    if (!appliedSet.has(version)) {
      const filePath = path.join(dir, file);
      const sqlContent = fs.readFileSync(filePath, 'utf-8');

      // Execute migration
      await client.exec(sqlContent);

      // Record migration
      await client.query(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES ($1, $2, CURRENT_TIMESTAMP) ON CONFLICT (version) DO NOTHING;',
        [version, name]
      );

      appliedSet.add(version);
      newlyApplied.push(file);
      console.log(`[DB_MIGRATION] Migration appliquée avec succès : ${file}`);
    }
  }

  return { applied: newlyApplied, total: appliedSet.size };
}
