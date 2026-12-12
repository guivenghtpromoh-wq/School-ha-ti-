export type CurrencyCode = 'USD' | 'HTG';

export interface InstallmentBalance {
  amount: string | number;
  balance: string | number;
  status: string;
  requiredForReportCard: boolean;
}

/**
 * A report card is available only when every active installment marked as
 * required has a zero balance and a server-confirmed PAID status.
 * Compare decimal amounts in integer cents to avoid floating-point drift.
 */
export function canAccessReportCard(installments: InstallmentBalance[]): boolean {
  const required = installments.filter((item) => item.requiredForReportCard);
  return required.length > 0 && required.every((item) => {
    const amount = Math.round(Number(item.amount) * 100);
    const balance = Math.round(Number(item.balance) * 100);
    return Number.isFinite(amount) && amount > 0 && balance === 0 && item.status === 'PAID';
  });
}
