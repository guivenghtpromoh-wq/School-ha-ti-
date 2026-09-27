import fs from 'fs';
import path from 'path';

export interface MigrationResult {
  appliedCount: number;
  totalMigrations: number;
  appliedFiles: string[];
}

export async function runMigrations(
  executeSql: (sql: string) => Promise<any>,
  queryApplied: () => Promise<string[]>
): Promise<MigrationResult> {
  // 1. Ensure schema_migrations table exists
  await executeSql(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
  `);

  // 2. Query applied versions
  const appliedVersions = new Set(await queryApplied());

  // 3. Locate migration files
  const migrationsDir = path.resolve(process.cwd(), 'migrations');
  if (!fs.existsSync(migrationsDir)) {
    console.warn(`[MIGRATION] Directory ${migrationsDir} not found.`);
    return { appliedCount: 0, totalMigrations: 0, appliedFiles: [] };
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const appliedFiles: string[] = [];

  // 4. Apply pending migrations sequentially
  for (const file of files) {
    const version = file.replace(/\.sql$/, '');
    if (appliedVersions.has(version) || appliedVersions.has(file)) {
      continue;
    }

    const filePath = path.join(migrationsDir, file);
    const sqlContent = fs.readFileSync(filePath, 'utf8');

    console.log(`[MIGRATION] Applying ${file}...`);
    await executeSql(sqlContent);

    // Record migration as applied
    const safeVersion = version.replace(/'/g, "''");
    const safeName = file.replace(/'/g, "''");
    await executeSql(`
      INSERT INTO schema_migrations (version, name, applied_at)
      VALUES ('${safeVersion}', '${safeName}', CURRENT_TIMESTAMP)
      ON CONFLICT (version) DO NOTHING;
    `);

    appliedFiles.push(file);
    appliedVersions.add(version);
    console.log(`[MIGRATION] Successfully applied: ${file}`);
  }

  return {
    appliedCount: appliedFiles.length,
    totalMigrations: files.length,
    appliedFiles,
  };
}
