import { describe, expect, it } from 'vitest';
import { calculateInvoiceAmountAdjustment, FEE_INSTALLMENT_NAMES, getFeeInstallmentName } from '../../src/domain/feeInstallments';

describe('class fee installment labels', () => {
  it('exposes exactly the three official installment names in order', () => {
    expect(FEE_INSTALLMENT_NAMES).toEqual([
      'Premier versement',
      'Deuxième versement',
      'Troisième versement',
    ]);
  });

  it('maps only installment numbers one through three', () => {
    expect([1, 2, 3].map(getFeeInstallmentName)).toEqual([...FEE_INSTALLMENT_NAMES]);
    expect(getFeeInstallmentName(0)).toBeNull();
    expect(getFeeInstallmentName(4)).toBeNull();
    expect(getFeeInstallmentName(1.5)).toBeNull();
  });
});

describe('class installment amount adjustments', () => {
  it('recalculates an unpaid invoice when the configured amount changes', () => {
    expect(calculateInvoiceAmountAdjustment(100, 100, 125)).toEqual({ amount: '125.00', balance: '125.00', status: 'PENDING' });
  });

  it('preserves collected money on a partially paid invoice', () => {
    expect(calculateInvoiceAmountAdjustment(100, 60, 120)).toEqual({ amount: '120.00', balance: '80.00', status: 'PARTIAL' });
  });

  it('does not rewrite fully paid invoices', () => {
    expect(calculateInvoiceAmountAdjustment(100, 0, 120)).toBeNull();
  });

  it('rejects a new amount lower than money already collected', () => {
    expect(() => calculateInvoiceAmountAdjustment(100, 40, 50)).toThrow('inférieur au montant déjà encaissé');
  });
});
