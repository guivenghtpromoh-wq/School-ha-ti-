import { describe, expect, it } from 'vitest';
import { studentLifecycleTransitions } from '../../src/server/studentLifecycleRoutes.ts';

describe('student administrative lifecycle state machine', () => {
  it('allows enrollment activation, suspension and return to activity', () => {
    expect(studentLifecycleTransitions.ENROLLED).toContain('ACTIVE');
    expect(studentLifecycleTransitions.ACTIVE).toContain('SUSPENDED');
    expect(studentLifecycleTransitions.SUSPENDED).toContain('ACTIVE');
  });

  it('allows terminal outcomes only from the appropriate states', () => {
    expect(studentLifecycleTransitions.ACTIVE).toEqual(['SUSPENDED','TRANSFERRED','GRADUATED','ARCHIVED']);
    expect(studentLifecycleTransitions.SUSPENDED).toEqual(['ACTIVE','TRANSFERRED','ARCHIVED']);
    expect(studentLifecycleTransitions.GRADUATED).toEqual(['ARCHIVED']);
  });

  it('prevents reactivation after transfer, graduation or archive', () => {
    for (const status of ['TRANSFERRED','GRADUATED','ARCHIVED','WITHDRAWN']) {
      expect(studentLifecycleTransitions[status]).not.toContain('ACTIVE');
    }
  });

  it('prevents skipping the activation step from initial enrollment', () => {
    for (const status of ['SUSPENDED','TRANSFERRED','GRADUATED','ARCHIVED']) {
      expect(studentLifecycleTransitions.ENROLLED).not.toContain(status);
    }
  });
});
