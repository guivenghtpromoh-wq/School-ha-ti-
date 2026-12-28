import { describe, expect, it } from 'vitest';
import { canStudentAccessVirtualClassRoom, canTransitionVirtualClassSession } from '../../src/server/virtual-class-workflow.ts';

describe('virtual classroom session lifecycle', () => {
  it('allows starting or cancelling a scheduled session', () => {
    expect(canTransitionVirtualClassSession('SCHEDULED', 'IN_PROGRESS')).toBe(true);
    expect(canTransitionVirtualClassSession('SCHEDULED', 'CANCELLED')).toBe(true);
  });

  it('allows completing or cancelling a live session', () => {
    expect(canTransitionVirtualClassSession('IN_PROGRESS', 'COMPLETED')).toBe(true);
    expect(canTransitionVirtualClassSession('IN_PROGRESS', 'CANCELLED')).toBe(true);
  });

  it('keeps terminal sessions closed and treats repeated status updates as idempotent', () => {
    expect(canTransitionVirtualClassSession('COMPLETED', 'IN_PROGRESS')).toBe(false);
    expect(canTransitionVirtualClassSession('CANCELLED', 'IN_PROGRESS')).toBe(false);
    expect(canTransitionVirtualClassSession('COMPLETED', 'COMPLETED')).toBe(true);
    expect(canTransitionVirtualClassSession('CANCELLED', 'CANCELLED')).toBe(true);
  });

  it('rejects skipping the live state', () => {
    expect(canTransitionVirtualClassSession('SCHEDULED', 'COMPLETED')).toBe(false);
  });
});

describe('virtual classroom student room authorization', () => {
  it('allows only enrolled students in the matching class of a published course', () => {
    expect(canStudentAccessVirtualClassRoom('PUBLISHED', 'class-a', 'class-a', 'ENROLLED', 'class-a')).toBe(true);
    expect(canStudentAccessVirtualClassRoom('PUBLISHED', 'class-a', 'class-a', 'ACTIVE', 'class-a')).toBe(true);
  });

  it('denies students when the course is not published', () => {
    expect(canStudentAccessVirtualClassRoom('DRAFT', 'class-a', 'class-a', 'ENROLLED', 'class-a')).toBe(false);
    expect(canStudentAccessVirtualClassRoom('ARCHIVED', 'class-a', 'class-a', 'ENROLLED', 'class-a')).toBe(false);
  });

  it('denies withdrawn students and mismatched course or session classes', () => {
    expect(canStudentAccessVirtualClassRoom('PUBLISHED', 'class-a', 'class-a', 'WITHDRAWN', 'class-a')).toBe(false);
    expect(canStudentAccessVirtualClassRoom('PUBLISHED', 'class-a', 'class-a', 'ENROLLED', 'class-b')).toBe(false);
    expect(canStudentAccessVirtualClassRoom('PUBLISHED', 'class-b', 'class-a', 'ENROLLED', 'class-a')).toBe(false);
  });
});
