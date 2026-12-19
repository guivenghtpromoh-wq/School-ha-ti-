import { describe, expect, it } from 'vitest';
import { calculateWeightedAverage } from '../../src/server/academic-calculations.ts';

describe('Official report-card weighted average', () => {
  it('normalizes assessments with different maximum scores before applying weights', () => {
    const average = calculateWeightedAverage(
      [
        { id: 'exam-1', maxScore: 20, weight: 1 },
        { id: 'exam-2', maxScore: 50, weight: 2 },
      ],
      [
        { assessmentId: 'exam-1', score: 16 },
        { assessmentId: 'exam-2', score: 40 },
      ],
    );
    expect(average).toBe(80);
  });

  it('keeps an explicitly entered zero as a valid grade', () => {
    const average = calculateWeightedAverage(
      [{ id: 'exam-1', maxScore: 20, weight: 1 }],
      [{ assessmentId: 'exam-1', score: 0 }],
    );
    expect(average).toBe(0);
  });

  it('rounds the final weighted average to two decimal places', () => {
    const average = calculateWeightedAverage(
      [
        { id: 'exam-1', maxScore: 30, weight: 1 },
        { id: 'exam-2', maxScore: 40, weight: 2 },
      ],
      [
        { assessmentId: 'exam-1', score: 20 },
        { assessmentId: 'exam-2', score: 25 },
      ],
    );
    expect(average).toBe(63.89);
  });

  it('rejects a missing grade instead of silently treating it as zero', () => {
    expect(() => calculateWeightedAverage(
      [{ id: 'exam-1', maxScore: 20, weight: 1 }],
      [],
    )).toThrow(/Missing grade/);
  });

  it('rejects invalid maximum scores, coefficients and out-of-range grades', () => {
    expect(() => calculateWeightedAverage(
      [{ id: 'exam-1', maxScore: 0, weight: 1 }],
      [{ assessmentId: 'exam-1', score: 0 }],
    )).toThrow(/maximum score/);
    expect(() => calculateWeightedAverage(
      [{ id: 'exam-1', maxScore: 20, weight: 0 }],
      [{ assessmentId: 'exam-1', score: 0 }],
    )).toThrow(/weight/);
    expect(() => calculateWeightedAverage(
      [{ id: 'exam-1', maxScore: 20, weight: 1 }],
      [{ assessmentId: 'exam-1', score: 21 }],
    )).toThrow(/Invalid score/);
  });
});
