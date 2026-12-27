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

/** Student signaling is allowed only for a published course and a currently enrolled student in the session's class. */
export function canStudentAccessVirtualClassRoom(
  courseStatus: string,
  courseClassId: string,
  sessionClassId: string,
  studentStatus: string | null | undefined,
  studentClassId: string | null | undefined,
): boolean {
  return courseStatus === 'PUBLISHED' &&
    courseClassId === sessionClassId &&
    ['ENROLLED', 'ACTIVE'].includes(studentStatus || '') &&
    studentClassId === sessionClassId;
}
