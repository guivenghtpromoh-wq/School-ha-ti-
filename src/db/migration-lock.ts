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

  try {
    await connection.query('SELECT pg_advisory_lock($1)', [lockId]);
    acquired = true;
    return await work(connection);
  } finally {
    try {
      if (acquired) {
        await connection.query('SELECT pg_advisory_unlock($1)', [lockId]);
      }
    } finally {
      connection.release();
    }
  }
}
