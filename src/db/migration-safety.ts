export const REQUIRED_BASELINE_MIGRATION = '0012_initial_schema';

/**
 * Existing schemas must never receive the repository baseline automatically.
 * Operators may mark the baseline applied only after a reviewed schema comparison
 * and a backup that has been restored successfully.
 */
export function assertMigrationBaselineCompatibility(
  hasExistingSchema: boolean,
  appliedVersions: readonly string[],
): void {
  if (hasExistingSchema && !appliedVersions.includes(REQUIRED_BASELINE_MIGRATION)) {
    throw new Error(
      'Schéma PostgreSQL existant détecté sans migration baseline 0012_initial_schema. ' +
      'Arrêt volontaire: comparez le schéma réel à src/db/schema.ts et marquez la baseline comme appliquée uniquement après validation et sauvegarde restaurable.'
    );
  }
}
