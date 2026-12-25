export const FEE_INSTALLMENT_NAMES = [
  'Premier versement',
  'Deuxième versement',
  'Troisième versement',
] as const;

export function getFeeInstallmentName(number: number): (typeof FEE_INSTALLMENT_NAMES)[number] | null {
  if (!Number.isInteger(number) || number < 1 || number > FEE_INSTALLMENT_NAMES.length) return null;
  return FEE_INSTALLMENT_NAMES[number - 1];
}

export type InvoiceAmountAdjustment = { amount: string; balance: string; status: 'PENDING' | 'PARTIAL' | 'PAID' } | null;

/** Keep already collected money intact when a class fee is adjusted. Fully paid invoices remain historical records. */
export function calculateInvoiceAmountAdjustment(
  currentAmount: number,
  currentBalance: number,
  nextAmount: number,
): InvoiceAmountAdjustment {
  if (![currentAmount, currentBalance, nextAmount].every(Number.isFinite) || currentAmount < 0 || currentBalance < 0 || currentBalance > currentAmount || nextAmount <= 0) {
    throw new Error('Montants financiers invalides.');
  }
  const paid = Math.max(0, currentAmount - currentBalance);
  if (currentBalance === 0) return null;
  if (nextAmount < paid) throw new Error('Le nouveau montant ne peut pas être inférieur au montant déjà encaissé.');
  const balance = Number((nextAmount - paid).toFixed(2));
  return { amount: nextAmount.toFixed(2), balance: balance.toFixed(2), status: balance === 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'PENDING' };
}
