import { describe, expect, it } from 'vitest';
import { runWithPostgresAdvisoryLock } from '../../src/db/migration-lock.ts';

function createFakePool(options?: { failUnlock?: boolean }) {
  const calls: string[] = [];
  const released: Array<unknown> = [];
  const connection = {
    query: async (sql: string) => {
      if (sql.includes('pg_advisory_lock')) calls.push('lock');
      else if (sql.includes('pg_advisory_unlock')) {
        calls.push('unlock');
        if (options?.failUnlock) throw new Error('unlock failed');
      } else calls.push('work-query');
      return { rows: [] };
    },
    release: (error?: Error) => {
      calls.push('release');
      released.push(error);
    },
  };
  return {
    calls,
    released,
    connection,
    pool: { connect: async () => connection } as any,
  };
}

describe('PostgreSQL migration advisory lock lifecycle', () => {
  it('holds the lock on the same connection through the migration work', async () => {
    const fake = createFakePool();

    const result = await runWithPostgresAdvisoryLock(fake.pool, async (connection) => {
      expect(connection).toBe(fake.connection);
      fake.calls.push('migration-work');
      return 'complete';
    });

    expect(result).toBe('complete');
    expect(fake.calls).toEqual(['lock', 'migration-work', 'unlock', 'release']);
    expect(fake.released).toEqual([undefined]);
  });

  it('releases the lock and connection when migration work fails', async () => {
    const fake = createFakePool();

    await expect(runWithPostgresAdvisoryLock(fake.pool, async () => {
      fake.calls.push('migration-work');
      throw new Error('migration failed');
    })).rejects.toThrow('migration failed');

    expect(fake.calls).toEqual(['lock', 'migration-work', 'unlock', 'release']);
    expect(fake.released).toEqual([undefined]);
  });

  it('discards the connection if the advisory lock cannot be released', async () => {
    const fake = createFakePool({ failUnlock: true });

    await expect(runWithPostgresAdvisoryLock(fake.pool, async () => 'complete')).rejects.toThrow('unlock failed');

    expect(fake.calls).toEqual(['lock', 'unlock', 'release']);
    expect(fake.released[0]).toBeInstanceOf(Error);
  });
});
