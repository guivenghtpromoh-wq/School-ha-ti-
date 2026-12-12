import { describe, expect, it } from 'vitest';
import { canAccessReportCard } from '../../src/domain/installmentAccess';

describe('report card installment gate', () => {
  it('keeps the report card locked when one cent remains', () => {
    expect(canAccessReportCard([{ amount: '50.00', balance: '0.01', status: 'PARTIAL', requiredForReportCard: true }])).toBe(false);
  });

  it('keeps the report card locked when one dollar remains', () => {
    expect(canAccessReportCard([{ amount: '50.00', balance: '1.00', status: 'PARTIAL', requiredForReportCard: true }])).toBe(false);
  });

  it('unlocks only when all required installments are fully paid', () => {
    expect(canAccessReportCard([
      { amount: '50.00', balance: '0.00', status: 'PAID', requiredForReportCard: true },
      { amount: '75.00', balance: '0.00', status: 'PAID', requiredForReportCard: true },
    ])).toBe(true);
  });

  it('ignores installments explicitly not required for report-card access', () => {
    expect(canAccessReportCard([
      { amount: '50.00', balance: '0.00', status: 'PAID', requiredForReportCard: true },
      { amount: '25.00', balance: '25.00', status: 'PENDING', requiredForReportCard: false },
    ])).toBe(true);
  });

  it('fails closed when there are no required installments', () => {
    expect(canAccessReportCard([])).toBe(false);
  });
});
