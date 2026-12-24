import { describe, expect, it } from 'vitest';
import { canTransitionVirtualClassSession } from '../../src/server/virtual-class-workflow.ts';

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
