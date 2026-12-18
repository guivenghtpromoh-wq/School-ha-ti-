import { beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { db, initDatabase } from '../../src/db/index.ts';

describe('Finance and HR database integrity constraints', () => {
  beforeAll(async () => {
    await initDatabase();
  });

  it('allows at most one open cash session per register and one payroll row per employee period', async () => {
    const result: any = await db.execute(sql`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN (
          'cash_sessions_one_open_per_register_uq',
          'hr_payroll_org_employee_period_uq'
        )
    `);
    const rows = result.rows || result;
    const indexes = new Map(rows.map((row: any) => [row.indexname, row.indexdef]));

    expect(indexes.has('cash_sessions_one_open_per_register_uq')).toBe(true);
    expect(String(indexes.get('cash_sessions_one_open_per_register_uq'))).toContain("WHERE (status = 'OPEN'::text)");
    expect(indexes.has('hr_payroll_org_employee_period_uq')).toBe(true);
  });
});
