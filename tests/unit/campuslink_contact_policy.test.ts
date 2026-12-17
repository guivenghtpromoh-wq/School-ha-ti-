import { describe, expect, it } from 'vitest';
import { canCampusLinkDirectContact } from '../../src/server/campusLinkContactPolicy.ts';

describe('CampusLink private contact role boundary', () => {
  it('allows student-to-student private contact', () => {
    expect(canCampusLinkDirectContact('ELEVE', 'ELEVE')).toBe(true);
  });

  it('allows non-student school members to contact other non-student members', () => {
    expect(canCampusLinkDirectContact('PROFESSEUR', 'PARENT')).toBe(true);
    expect(canCampusLinkDirectContact('DIRECTION', 'PROFESSEUR')).toBe(true);
  });

  it('blocks direct private contact across the student/adult boundary', () => {
    expect(canCampusLinkDirectContact('ELEVE', 'PROFESSEUR')).toBe(false);
    expect(canCampusLinkDirectContact('PARENT', 'ELEVE')).toBe(false);
  });

  it('fails closed for missing roles', () => {
    expect(canCampusLinkDirectContact(null, 'ELEVE')).toBe(false);
    expect(canCampusLinkDirectContact('PROFESSEUR', undefined)).toBe(false);
  });
});
