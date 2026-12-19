import { describe, expect, it, vi } from 'vitest';

describe('automated database isolation', () => {
  it('ignores any configured DATABASE_URL and uses an in-memory database in test mode', async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    const previousVitest = process.env.VITEST;
    const previousDatabaseUrl = process.env.DATABASE_URL;

    try {
      process.env.NODE_ENV = 'test';
      process.env.VITEST = 'true';
      // This endpoint is deliberately unreachable. A test process must never attempt
      // to connect to a staging/production URL inherited from the operator shell.
      process.env.DATABASE_URL = 'postgresql://must-not-connect:invalid@127.0.0.1:1/production_must_not_be_touched';
      vi.resetModules();

      const { client } = await import('../../src/db/index.ts');
      const result = await client.query('SELECT 1 AS isolated_test_database');

      expect(result.rows[0].isolated_test_database).toBe(1);
    } finally {
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNodeEnv;
      if (previousVitest === undefined) delete process.env.VITEST;
      else process.env.VITEST = previousVitest;
      if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousDatabaseUrl;
      vi.resetModules();
    }
  });
});
