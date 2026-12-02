export interface StatementInputEntry {
  date: string;
  ref: string;
  description: string;
  debit: number;
  credit: number;
}

export interface StatementRow extends StatementInputEntry {
  balance: number;
}

function toCents(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

/**
 * Compute chronological Customer Statement rows using exact integer-cent arithmetic
 * so debits and equal payments cancel to exact 0.00 without floating-point drift.
 */
export function buildCustomerStatementRows(entries: StatementInputEntry[]): StatementRow[] {
  const sorted = [...entries].sort((a, b) => {
    const tA = new Date(a.date).getTime() || 0;
    const tB = new Date(b.date).getTime() || 0;
    if (tA !== tB) return tA - tB;
    // Tie-breaker: Debits (invoices/charges) precede Credits (payments) at identical timestamps
    const aIsDebit = toCents(a.debit) > 0 && toCents(a.credit) === 0 ? 0 : 1;
    const bIsDebit = toCents(b.debit) > 0 && toCents(b.credit) === 0 ? 0 : 1;
    return aIsDebit - bIsDebit;
  });

  let runningCents = 0;
  return sorted.map((e) => {
    const debitCents = Math.max(0, toCents(e.debit));
    const creditCents = Math.max(0, toCents(e.credit));
    runningCents += debitCents - creditCents;
    const balance = runningCents === 0 ? 0 : runningCents / 100;
    return {
      ...e,
      debit: debitCents / 100,
      credit: creditCents / 100,
      balance,
    };
  });
}

