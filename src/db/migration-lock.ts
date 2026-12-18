import type { Pool, PoolClient } from 'pg';

export const MIGRATION_ADVISORY_LOCK_ID = 734821906;

/**
 * Holds one PostgreSQL session advisory lock while work executes on the same
 * checked-out connection. The connection is always released, including when
 * lock acquisition, migration execution, or lock release fails.
 */
export async function runWithPostgresAdvisoryLock<T>(
  pool: Pick<Pool, 'connect'>,
  work: (connection: PoolClient) => Promise<T>,
  lockId = MIGRATION_ADVISORY_LOCK_ID,
): Promise<T> {
  const connection = await pool.connect();
  let acquired = false;
  let workFailed = false;

  try {
    await connection.query('SELECT pg_advisory_lock($1)', [lockId]);
    acquired = true;
    return await work(connection);
  } catch (error) {
    workFailed = true;
    throw error;
  } finally {
    let unlockError: unknown;
    if (acquired) {
      try {
        await connection.query('SELECT pg_advisory_unlock($1)', [lockId]);
      } catch (error) {
        unlockError = error;
      }
    }

    // Destroy the connection if unlock failed; returning a session that still
    // owns an advisory lock to the pool could block every later migration.
    if (unlockError) {
      connection.release(unlockError as Error);
      if (!workFailed) throw unlockError;
    } else {
      connection.release();
    }
  }
}
