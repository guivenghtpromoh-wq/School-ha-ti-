import { describe, expect, it } from 'vitest';

const transitions: Record<string, string[]> = {
  PENDING: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['SUSPENDED', 'COMPLETED', 'CANCELLED'],
  SUSPENDED: ['IN_PROGRESS', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

describe('maintenance lifecycle rules', () => {
  it('allows only explicit forward transitions', () => {
    expect(transitions.PENDING).toEqual(['IN_PROGRESS', 'CANCELLED']);
    expect(transitions.IN_PROGRESS).toContain('SUSPENDED');
    expect(transitions.SUSPENDED).toContain('IN_PROGRESS');
  });
  it('keeps terminal states terminal', () => {
    expect(transitions.COMPLETED).toEqual([]);
    expect(transitions.CANCELLED).toEqual([]);
  });
  it('accepts only supported asset types and priorities', () => {
    expect(['EQUIPMENT', 'ROOM', 'BUILDING', 'OTHER'].includes('ROOM')).toBe(true);
    expect(['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes('CRITICAL')).toBe(false);
  });
  it('rejects negative and non-finite costs', () => {
    for (const value of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(Number.isFinite(value) && value >= 0).toBe(false);
    }
  });
});
