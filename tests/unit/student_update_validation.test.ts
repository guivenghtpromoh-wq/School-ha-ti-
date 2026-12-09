import { describe, expect, it } from 'vitest';
import { studentUpdateSchema } from '../../src/server/validation.ts';

describe('student update validation', () => {
  it('accepts only valid student fields', () => {
    expect(studentUpdateSchema.parse({ firstName: '  Marie  ', gender: 'F', status: 'ENROLLED' })).toEqual({
      firstName: 'Marie',
      gender: 'F',
      status: 'ENROLLED',
    });
  });

  it('rejects an empty update', () => {
    expect(() => studentUpdateSchema.parse({})).toThrow();
  });

  it('rejects invalid gender and status values', () => {
    expect(() => studentUpdateSchema.parse({ gender: 'X' })).toThrow();
    expect(() => studentUpdateSchema.parse({ status: 'DELETED' })).toThrow();
  });

  it('accepts a valid calendar date', () => {
    expect(studentUpdateSchema.parse({ birthDate: '2010-05-21' })).toEqual({ birthDate: '2010-05-21' });
  });

  it('rejects impossible calendar dates', () => {
    expect(() => studentUpdateSchema.parse({ birthDate: '2026-02-30' })).toThrow();
  });

  it('accepts removing a class assignment explicitly', () => {
    expect(studentUpdateSchema.parse({ classId: null })).toEqual({ classId: null });
  });
});
