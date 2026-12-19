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

    const payrollColumnsResult: any = await db.execute(sql`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'hr_payroll'
        AND column_name IN ('created_by_user_id', 'approved_by_user_id', 'approved_at')
    `);
    const payrollColumns = new Set((payrollColumnsResult.rows || payrollColumnsResult).map((row: any) => row.column_name));
    expect(payrollColumns.has('created_by_user_id')).toBe(true);
    expect(payrollColumns.has('approved_by_user_id')).toBe(true);
    expect(payrollColumns.has('approved_at')).toBe(true);

    const leaveAuditColumnsResult: any = await db.execute(sql`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'hr_leaves'
        AND column_name IN ('created_by_user_id', 'decided_by_user_id', 'decided_at')
    `);
    const leaveAuditColumns = new Set((leaveAuditColumnsResult.rows || leaveAuditColumnsResult).map((row: any) => row.column_name));
    expect(leaveAuditColumns.has('created_by_user_id')).toBe(true);
    expect(leaveAuditColumns.has('decided_by_user_id')).toBe(true);
    expect(leaveAuditColumns.has('decided_at')).toBe(true);

    const leaveIndexResult: any = await db.execute(sql`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = 'public' AND indexname = 'hr_leaves_org_status_created_idx'
    `);
    expect((leaveIndexResult.rows || leaveIndexResult).length).toBe(1);

    const refundTableResult: any = await db.execute(sql`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'payment_refunds'
    `);
    const refundColumns = new Set((refundTableResult.rows || refundTableResult).map((row: any) => row.column_name));
    for (const column of ['refund_number', 'organization_id', 'payment_id', 'invoice_id', 'cash_session_id', 'cashier_id', 'original_journal_entry_id', 'reversal_journal_entry_id', 'amount', 'reason', 'idempotency_key']) {
      expect(refundColumns.has(column), `payment_refunds.${column} exists`).toBe(true);
    }

    const refundIndexesResult: any = await db.execute(sql`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN ('payment_refunds_org_number_unique', 'payment_refunds_org_idempotency_unique', 'payment_refunds_payment_created_idx')
    `);
    const refundIndexes = new Set((refundIndexesResult.rows || refundIndexesResult).map((row: any) => row.indexname));
    expect(refundIndexes.has('payment_refunds_org_number_unique')).toBe(true);
    expect(refundIndexes.has('payment_refunds_org_idempotency_unique')).toBe(true);
    expect(refundIndexes.has('payment_refunds_payment_created_idx')).toBe(true);

    const cashCurrencyResult: any = await db.execute(sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'cash_registers' AND column_name = 'currency'
    `);
    expect((cashCurrencyResult.rows || cashCurrencyResult).length).toBe(1);
    const idempotencyIndexResult: any = await db.execute(sql`
      SELECT indexdef FROM pg_indexes
      WHERE schemaname = 'public' AND indexname = 'payment_refunds_org_idempotency_unique'
    `);
    const idempotencyIndexRows = idempotencyIndexResult.rows || idempotencyIndexResult;
    expect(String(idempotencyIndexRows[0]?.indexdef || '')).toContain('WHERE (idempotency_key IS NOT NULL)');
 
    const riskRuleColumnsResult: any = await db.execute(sql`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'student_risk_rules'
    `);
    const riskRuleColumns = new Set((riskRuleColumnsResult.rows || riskRuleColumnsResult).map((row: any) => row.column_name));
    for (const column of ['organization_id', 'indicator', 'threshold', 'window_days', 'enabled', 'created_by_user_id', 'updated_by_user_id']) {
      expect(riskRuleColumns.has(column), `student_risk_rules.${column} exists`).toBe(true);
    }

    const riskRuleIndexesResult: any = await db.execute(sql`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN ('student_risk_rules_org_indicator_uq', 'student_risk_rules_org_enabled_idx')
    `);
    const riskRuleIndexes = new Map((riskRuleIndexesResult.rows || riskRuleIndexesResult).map((row: any) => [row.indexname, row.indexdef]));
    expect(riskRuleIndexes.has('student_risk_rules_org_indicator_uq')).toBe(true);
    expect(riskRuleIndexes.has('student_risk_rules_org_enabled_idx')).toBe(true);

    const riskRuleConstraintsResult: any = await db.execute(sql`
      SELECT conname FROM pg_constraint
      WHERE conrelid = 'student_risk_rules'::regclass
        AND conname IN ('student_risk_rules_indicator_check', 'student_risk_rules_threshold_check', 'student_risk_rules_window_days_check')
    `);
    const riskRuleConstraints = new Set((riskRuleConstraintsResult.rows || riskRuleConstraintsResult).map((row: any) => row.conname));
    expect(riskRuleConstraints.has('student_risk_rules_indicator_check')).toBe(true);
    expect(riskRuleConstraints.has('student_risk_rules_threshold_check')).toBe(true);
    expect(riskRuleConstraints.has('student_risk_rules_window_days_check')).toBe(true);
 
    for (const table of ['student_support_plans', 'student_support_goals', 'student_support_actions', 'student_support_reviews']) {
      const tableResult: any = await db.execute(sql`
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = ${table}
      `);
      expect((tableResult.rows || tableResult).length, `${table} exists`).toBe(1);
    }

    const supportPlanConstraintsResult: any = await db.execute(sql`
      SELECT conname FROM pg_constraint
      WHERE conrelid = 'student_support_plans'::regclass
        AND conname = 'student_support_plans_status_check'
    `);
    expect((supportPlanConstraintsResult.rows || supportPlanConstraintsResult).length).toBe(1);


  });
});
