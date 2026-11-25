import type { CustomerDebt, Expense, Payment, PharmacySale, Sale } from '@/types';

export interface PaymentAccountSummary {
  id: string;
  account_name: string;
  account_type: string;
  is_active?: boolean;
}

export type LedgerCategory =
  | 'sale'
  | 'collection'
  | 'clinical'
  | 'expense'
  | 'expense_refund'
  | 'return'
  | 'transfer';

export interface AccountLedgerTransaction {
  id: string;
  accountId: string | null;
  date: Date;
  type: string;
  ledgerCategory: LedgerCategory;
  reference: string;
  description: string;
  amount: number;
  isOutflow: boolean;
}

export interface AccountMetrics {
  totalInflow: number;
  totalOutflow: number;
  netBalance: number;
}

export function mapAccountToPaymentMethod(
  account?: { account_type?: string | null; account_name?: string | null } | null
): 'cash' | 'mpesa' | 'card' | 'bank' {
  const type = String(account?.account_type || '').toLowerCase();
  const name = String(account?.account_name || '').toLowerCase();
  if (
    type.includes('mobile') ||
    name.includes('mpesa') ||
    name.includes('m-pesa') ||
    name.includes('evc') ||
    name.includes('zaad') ||
    name.includes('edahab') ||
    name.includes('mobile')
  ) {
    return 'mpesa';
  }
  if (type.includes('card') || name.includes('card')) return 'card';
  if (type.includes('bank') || name.includes('bank')) return 'bank';
  return 'cash';
}

export function isPurchaseSettlementExpense(
  expense?: { expense_type?: string | null } | null
): boolean {
  return (
    expense?.expense_type === 'Purchase' ||
    expense?.expense_type === 'Supplier Payment'
  );
}

export function extractPharmacyInvoiceNumber(notes?: string | null): string | null {
  if (!notes) return null;
  const match = String(notes).match(/#?(DISP-[A-Za-z0-9-]+)/i);
  return match ? match[1] : null;
}

function resolveAccountIdByName(
  methodName: string | null | undefined,
  accounts: PaymentAccountSummary[],
  fallbackToCashAccount = false
): string | null {
  const clean = String(methodName || '').trim().toLowerCase();
  if (clean) {
    const byName = accounts.find(
      (a) => String(a.account_name || '').trim().toLowerCase() === clean
    );
    if (byName) return byName.id;
  }
  if (fallbackToCashAccount) {
    const cashAcc = accounts.find((a) => a.account_type === 'Cash');
    if (cashAcc) return cashAcc.id;
  }
  return null;
}

export interface BuildTransactionsInput {
  storeId?: string | null;
  accounts: PaymentAccountSummary[];
  payments: Payment[];
  sales: Sale[];
  pharmacySales?: PharmacySale[];
  expenses: Expense[];
  customerDebts?: CustomerDebt[];
  dateFilter?: (date: Date) => boolean;
}

/**
 * Builds canonical cash/account transactions using `payments` as the single source of truth
 * for sales, collections, refunds, transfers, and expense refunds, while safely falling back
 * for legacy rows created before canonical payment rows existed.
 */
export function buildStoreAccountTransactions({
  storeId,
  accounts,
  payments,
  sales,
  pharmacySales = [],
  expenses,
  customerDebts = [],
  dateFilter,
}: BuildTransactionsInput): AccountLedgerTransaction[] {
  const scopedPayments = storeId
    ? (payments || []).filter((p) => p.store_id === storeId)
    : (payments || []);
  const scopedSales = storeId
    ? (sales || []).filter((s) => s.store_id === storeId)
    : (sales || []);
  const scopedPharmSales = storeId
    ? (pharmacySales || []).filter((ps) => ps.store_id === storeId)
    : (pharmacySales || []);
  const scopedExpenses = storeId
    ? (expenses || []).filter((e) => e.store_id === storeId)
    : (expenses || []);
  const scopedDebts = storeId
    ? (customerDebts || []).filter((d) => d.store_id === storeId)
    : (customerDebts || []);

  // Build deduplication sets across full store history before applying date filtering
  const saleIdsWithSalePayment = new Set<string>();
  const debtCollectionsBySaleId = new Map<string, number>();
  const returnedAmountBySaleId = new Map<string, number>();
  const syncedPharmRefs = new Set<string>();
  const syncedExpRefundRefs = new Set<string>();

  for (const p of scopedPayments) {
    const rawAmt = Number(p.amount) || 0;
    const absAmt = Math.abs(rawAmt);
    const isReturnPayment =
      p.payment_type === 'return' ||
      p.payment_type === 'sale_refund' ||
      (p.payment_type === 'sale' && (p.direction === 'out' || rawAmt < 0));

    if (p.sale_id) {
      if (p.payment_type === 'sale' && !isReturnPayment && absAmt > 0) {
        saleIdsWithSalePayment.add(p.sale_id);
      } else if (p.payment_type === 'debt_collection' && p.direction !== 'out') {
        debtCollectionsBySaleId.set(
          p.sale_id,
          (debtCollectionsBySaleId.get(p.sale_id) || 0) + absAmt
        );
      } else if (isReturnPayment) {
        returnedAmountBySaleId.set(
          p.sale_id,
          (returnedAmountBySaleId.get(p.sale_id) || 0) + absAmt
        );
      }
    }

    if (p.payment_type === 'pharmacy_sale' && p.reference) {
      syncedPharmRefs.add(String(p.reference));
    }
    if (p.payment_type === 'expense_refund' && p.reference) {
      syncedExpRefundRefs.add(String(p.reference));
    }
  }

  const debtSettledByPharmInvoice = new Map<string, number>();
  for (const d of scopedDebts) {
    if (!d.sale_id) {
      const inv = extractPharmacyInvoiceNumber(d.notes);
      if (inv) {
        const settled = Math.max(
          0,
          (Number(d.original_amount) || 0) - (Number(d.balance_amount) || 0)
        );
        debtSettledByPharmInvoice.set(
          inv,
          (debtSettledByPharmInvoice.get(inv) || 0) + settled
        );
      }
    }
  }

  const transactions: AccountLedgerTransaction[] = [];

  // 1. Canonical Payment Records
  for (const p of scopedPayments) {
    const rawAmt = Number(p.amount) || 0;
    const amt = Math.abs(rawAmt);
    if (amt <= 0) continue;

    const accountId =
      p.payment_account_id || resolveAccountIdByName(p.method, accounts, false);

    let type = 'Debt Collection';
    let description = p.reference ? `Debt Payment: ${p.reference}` : 'Debt payment from Customer';
    let ledgerCategory: LedgerCategory = 'collection';
    let isOutflow = p.direction === 'out';

    if (p.payment_type === 'transfer') {
      type = 'Transfer';
      ledgerCategory = 'transfer';
      description = isOutflow ? 'Transfer Out' : 'Transfer In';
    } else if (
      p.payment_type === 'return' ||
      p.payment_type === 'sale_refund' ||
      (p.payment_type === 'sale' && (p.direction === 'out' || rawAmt < 0))
    ) {
      type = 'Sales Return';
      ledgerCategory = 'return';
      isOutflow = true;
      description = p.reference ? `Return Refund: ${p.reference}` : 'Sales Return Refund';
    } else if (p.payment_type === 'expense_refund') {
      type = 'Expense Refund';
      ledgerCategory = 'expense_refund';
      isOutflow = false;
      description = 'Refund credited from reversed expense';
    } else if (
      p.payment_type === 'dental_invoice' ||
      p.payment_type === 'dental' ||
      (p.reference && String(p.reference).startsWith('DEN-'))
    ) {
      type = 'Dental Treatment';
      ledgerCategory = 'clinical';
      isOutflow = p.direction === 'out';
      description = p.reference ? `Dental Invoice: ${p.reference}` : 'Dental Treatment Payment';
    } else if (
      p.payment_type === 'pharmacy_sale' ||
      (p.reference && String(p.reference).startsWith('DISP-'))
    ) {
      type = 'Dispensary Sale';
      ledgerCategory = 'clinical';
      isOutflow = p.direction === 'out';
      description = p.reference ? `Dispensary Invoice: ${p.reference}` : 'Pharmacy Dispensary Payment';
    } else if (p.payment_type === 'sale') {
      type = 'Sale';
      ledgerCategory = 'sale';
      isOutflow = false;
      description = p.reference ? `Sale Receipt: ${p.reference}` : 'Direct Sale Payment';
    }

    transactions.push({
      id: p.id,
      accountId,
      date: new Date(p.created_at),
      type,
      ledgerCategory,
      reference: p.reference || '-',
      description,
      amount: amt,
      isOutflow,
    });
  }

  // 2. Legacy POS sales created without a `payment_type === 'sale'` row in `payments`
  for (const s of scopedSales) {
    if (s.status === 'voided' || !s.payment_account_id) continue;
    if (saleIdsWithSalePayment.has(s.id)) continue;

    const returnedAmt = returnedAmountBySaleId.get(s.id) || 0;
    const debtColAmt = debtCollectionsBySaleId.get(s.id) || 0;
    const checkoutCash = Math.max(
      0,
      Number(s.paid_amount || 0) + returnedAmt - debtColAmt
    );
    if (checkoutCash <= 0) continue;

    transactions.push({
      id: `sale_${s.id}`,
      accountId: s.payment_account_id,
      date: new Date(s.sold_at || (s as any).created_at),
      type: 'Sale',
      ledgerCategory: 'sale',
      reference: s.receipt_no,
      description: `Sale to ${s.customer_id ? 'Customer' : 'Walk-in'}`,
      amount: checkoutCash,
      isOutflow: false,
    });
  }

  // 3. Legacy pharmacy sales created without a `payment_type === 'pharmacy_sale'` row in `payments`
  for (const ps of scopedPharmSales) {
    if (ps.invoice_number && syncedPharmRefs.has(ps.invoice_number)) continue;
    const settledDebt = ps.invoice_number
      ? debtSettledByPharmInvoice.get(ps.invoice_number) || 0
      : 0;
    const checkoutCash = Math.max(0, (Number(ps.paid_amount) || 0) - settledDebt);
    if (checkoutCash <= 0) continue;

    const accountId =
      ps.payment_account_id ||
      accounts.find((a) => a.account_type === 'Cash')?.id ||
      null;

    transactions.push({
      id: `pharm_${ps.id}`,
      accountId,
      date: new Date(ps.created_at),
      type: 'Dispensary Sale',
      ledgerCategory: 'clinical',
      reference: ps.invoice_number,
      description: `Dispensary Invoice: ${ps.invoice_number}${ps.patient_name ? ` (${ps.patient_name})` : ''}`,
      amount: checkoutCash,
      isOutflow: false,
    });
  }

  // 4. Expenses & legacy reversed expense refunds (when EXPREV-<id> is not already in payments)
  for (const e of scopedExpenses) {
    const accountId =
      e.payment_account_id ||
      resolveAccountIdByName(e.payment_method, accounts, false);

    transactions.push({
      id: e.id,
      accountId,
      date: new Date(e.created_at),
      type: 'Expense',
      ledgerCategory: 'expense',
      reference: '-',
      description:
        e.expense_type +
        (e.status === 'reversed' ? ' (Reversed)' : '') +
        (e.note ? ` - ${e.note}` : ''),
      amount: Number(e.amount) || 0,
      isOutflow: true,
    });

    if (e.status === 'reversed' && !syncedExpRefundRefs.has(`EXPREV-${e.id}`)) {
      const refundAmt = Number(e.refund_amount || e.amount) || 0;
      if (refundAmt > 0) {
        transactions.push({
          id: `${e.id}_refund`,
          accountId,
          date: new Date(e.refunded_at || e.created_at),
          type: 'Expense Refund',
          ledgerCategory: 'expense_refund',
          reference: 'REV',
          description: `Refund: ${e.expense_type}${e.refund_reason ? ` (${e.refund_reason})` : ''}`,
          amount: refundAmt,
          isOutflow: false,
        });
      }
    }
  }

  return dateFilter ? transactions.filter((t) => dateFilter(t.date)) : transactions;
}

export function calculateMetricsByAccount(
  transactions: AccountLedgerTransaction[],
  accounts: PaymentAccountSummary[]
): Map<string, AccountMetrics> {
  const map = new Map<string, AccountMetrics>();
  for (const acc of accounts) {
    map.set(acc.id, { totalInflow: 0, totalOutflow: 0, netBalance: 0 });
  }
  for (const t of transactions) {
    if (!t.accountId) continue;
    const entry = map.get(t.accountId) || {
      totalInflow: 0,
      totalOutflow: 0,
      netBalance: 0,
    };
    if (t.isOutflow) {
      entry.totalOutflow += t.amount;
    } else {
      entry.totalInflow += t.amount;
    }
    entry.netBalance = entry.totalInflow - entry.totalOutflow;
    map.set(t.accountId, entry);
  }
  return map;
}

