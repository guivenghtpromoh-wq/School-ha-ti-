import { describe, expect, it } from 'vitest';
import { assertMigrationBaselineCompatibility } from '../../src/db/migration-safety.ts';

describe('PostgreSQL migration baseline safety', () => {
  it('allows a genuinely empty database to receive the baseline', () => {
    expect(() => assertMigrationBaselineCompatibility(false, [])).not.toThrow();
  });

  it('allows an existing schema only when the baseline is recorded as applied', () => {
    expect(() => assertMigrationBaselineCompatibility(true, ['0012_initial_schema'])).not.toThrow();
  });

  it('fails closed for an existing schema without the recorded baseline', () => {
    expect(() => assertMigrationBaselineCompatibility(true, ['0037_storage_objects']))
      .toThrow(/sans migration baseline 0012_initial_schema/);
  });
});
