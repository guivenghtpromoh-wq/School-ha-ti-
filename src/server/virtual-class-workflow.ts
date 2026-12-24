export type VirtualClassSessionStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

const ALLOWED_TRANSITIONS: Record<VirtualClassSessionStatus, VirtualClassSessionStatus[]> = {
  SCHEDULED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

/** Same-state requests are idempotent; terminal states cannot be reopened. */
export function canTransitionVirtualClassSession(
  current: VirtualClassSessionStatus,
  target: VirtualClassSessionStatus,
): boolean {
  return current === target || ALLOWED_TRANSITIONS[current].includes(target);
}
