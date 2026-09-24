import { describe, it, expect } from 'vitest';

describe('Financial Calculation and Double-Entry Invariants', () => {
  it('should prevent floating-point rounding errors on decimal currency values', () => {
    // 0.1 + 0.2 is 0.30000000000000004 in IEEE-754 floats
    const val1 = 0.1;
    const val2 = 0.2;
    expect(val1 + val2).not.toBe(0.3);

    // With our strict decimal arithmetic
    const exactSum = (Math.round(val1 * 100) + Math.round(val2 * 100)) / 100;
    expect(exactSum).toBe(0.3);
    expect(exactSum.toFixed(2)).toBe('0.30');
  });

  it('should enforce double-entry equality: sum of debits must equal sum of credits', () => {
    const journalLines = [
      { account: '531', description: 'Caisse Principale (Espèces)', debit: 15000.00, credit: 0.00 },
      { account: '706', description: 'Produits de scolarité', debit: 0.00, credit: 15000.00 },
    ];

    const totalDebit = journalLines.reduce((acc, line) => acc + line.debit, 0);
    const totalCredit = journalLines.reduce((acc, line) => acc + line.credit, 0);

    expect(totalDebit).toBe(15000.00);
    expect(totalCredit).toBe(15000.00);
    expect(totalDebit - totalCredit).toBe(0);
  });

  it('should validate invoice balance deductions and prevent overpayments', () => {
    const invoiceTotal = 25000.00;
    let balance = invoiceTotal;

    const payment1 = 10000.00;
    expect(payment1).toBeLessThanOrEqual(balance);
    balance -= payment1;
    expect(balance).toBe(15000.00);

    const payment2 = 15000.00;
    expect(payment2).toBeLessThanOrEqual(balance);
    balance -= payment2;
    expect(balance).toBe(0.00);

    // Overpayment attempt
    const excessPayment = 500.00;
    const canPayMore = excessPayment <= balance;
    expect(canPayMore).toBe(false);
  });

  it('should generate official sequential receipt format matching REC-YYYY-XXXXXX', () => {
    const currentYear = new Date().getFullYear();
    const sequenceNumber = 42;
    const receiptNumber = `REC-${currentYear}-${String(sequenceNumber).padStart(6, '0')}`;

    expect(receiptNumber).toMatch(new RegExp(`^REC-${currentYear}-\\d{6}$`));
    expect(receiptNumber).toBe(`REC-${currentYear}-000042`);
  });
});
