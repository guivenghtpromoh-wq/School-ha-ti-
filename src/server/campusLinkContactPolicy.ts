/**
 * CampusLink's conservative one-to-one contact boundary.
 * Student accounts (ELEVE) can start private contact only with other students.
 * Non-student school roles can start private contact only with non-student roles.
 * Unknown roles fail closed. This is a role boundary, not an age-verification system.
 */
export function canCampusLinkDirectContact(firstRole: string | null | undefined, secondRole: string | null | undefined): boolean {
  if (!firstRole || !secondRole) return false;
  return (firstRole === 'ELEVE') === (secondRole === 'ELEVE');
}
