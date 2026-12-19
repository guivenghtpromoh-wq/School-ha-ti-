import { describe, expect, it } from 'vitest';
import { attendanceSessionSchema, gradesSubmitSchema } from '../../src/server/validation.ts';

describe('Academic record validation', () => {
  it('rejects duplicate student rows in a grade submission', () => {
    const result = gradesSubmitSchema.safeParse({
      gradesList: [
        { studentId: 'student-1', score: 14 },
        { studentId: 'student-1', score: 16 },
      ],
    });
    expect(result.success).toBe(false);
  });

  it('accepts one valid grade row per student', () => {
    const result = gradesSubmitSchema.safeParse({
      gradesList: [
        { studentId: 'student-1', score: 14, comment: 'Bon travail.' },
        { studentId: 'student-2', score: 0 },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('rejects duplicate student rows in an attendance register', () => {
    const result = attendanceSessionSchema.safeParse({
      classId: 'class-1',
      date: '2026-12-18',
      records: [
        { studentId: 'student-1', status: 'PRESENT' },
        { studentId: 'student-1', status: 'ABSENT' },
      ],
    });
    expect(result.success).toBe(false);
  });

  it('accepts only the server attendance status vocabulary and a valid calendar date format', () => {
    const invalidStatus = attendanceSessionSchema.safeParse({
      classId: 'class-1',
      date: '2026-12-18',
      records: [{ studentId: 'student-1', status: 'LATE' }],
    });
    const invalidDate = attendanceSessionSchema.safeParse({
      classId: 'class-1',
      date: '18/12/2026',
      records: [{ studentId: 'student-1', status: 'RETARD' }],
    });
    expect(invalidStatus.success).toBe(false);
    expect(invalidDate.success).toBe(false);
  });
});
