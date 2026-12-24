import { beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { db, initDatabase } from '../../src/db/index.ts';

describe('Academic database integrity constraints', () => {
  beforeAll(async () => {
    await initDatabase();
  });

  it('installs uniqueness constraints for grades, attendance and report cards', async () => {
    const result: any = await db.execute(sql`
      SELECT indexname
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN (
          'grades_assessment_student_uq',
          'attendance_records_session_student_uq',
          'attendance_sessions_org_class_date_subject_slot_uq',
          'report_cards_org_student_term_uq'
        )
    `);
    const rows = result.rows || result;
    const names = rows.map((row: any) => row.indexname);
    expect(names).toEqual(expect.arrayContaining([
      'grades_assessment_student_uq',
      'attendance_records_session_student_uq',
      'attendance_sessions_org_class_date_subject_slot_uq',
      'report_cards_org_student_term_uq',
    ]));
  });
});
