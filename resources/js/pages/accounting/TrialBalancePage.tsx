import { useCallback, useEffect, useState } from 'react';
import { router } from '@inertiajs/react';
import { CheckCircle2, AlertTriangle, Scale } from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '@/components/PageHeader';
import AccountingSubNav from '@/components/accounting/AccountingSubNav';
import { useApp } from '@/context/AppContext';
import { accountingFetch, exportAccountingCsv, getTodayIso } from '@/lib/accountingApi';

interface TrialBalanceRow {
  account_id: string;
  code: string;
  name: string;
  category: string;
  normal_balance: string;
  period_debit: number;
  period_credit: number;
  debit_balance: number;
  credit_balance: number;
}

export default function TrialBalancePage() {
  const { currentStore, formatCurrency } = useApp();
  const storeId = currentStore?.id;

  const [mode, setMode] = useState<'as_of' | 'range'>('as_of');
  const [asOfDate, setAsOfDate] = useState(getTodayIso());
  const [from, setFrom] = useState(getTodayIso().slice(0, 8) + '01');
  const [to, setTo] = useState(getTodayIso());
  const [includeZero, setIncludeZero] = useState(false);

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<TrialBalanceRow[]>([]);
  const [totalDebits, setTotalDebits] = useState(0);
  const [totalCredits, setTotalCredits] = useState(0);
  const [difference, setDifference] = useState(0);
  const [isBalanced, setIsBalanced] = useState(true);

  const loadTrialBalance = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        store_id: storeId,
        include_zero: includeZero ? '1' : '0',
      });
      if (mode === 'as_of') {
        params.set('as_of_date', asOfDate);
      } else {
        if (from) params.set('from', from);
        if (to) params.set('to', to);
      }

      const res = await accountingFetch<{
        accounts: TrialBalanceRow[];
        total_debits: number;
        total_credits: number;
        difference: number;
        is_balanced: boolean;
      }>(`/api/accounting/trial-balance?${params.toString()}`);

      setRows(res.accounts || []);
      setTotalDebits(res.total_debits ?? 0);
      setTotalCredits(res.total_credits ?? 0);
      setDifference(res.difference ?? 0);
      setIsBalanced(Boolean(res.is_balanced));
    } catch (err: any) {
      toast.error(err.message || 'Failed to load Trial Balance');
    } finally {
      setLoading(false);
    }
  }, [storeId, mode, asOfDate, from, to, includeZero]);

  useEffect(() => {
    loadTrialBalance();
  }, [loadTrialBalance]);

  const handleExport = () => {
    exportAccountingCsv(
      `trial-balance-${mode === 'as_of' ? asOfDate : `${from}-to-${to}`}.csv`,
      ['Account Code', 'Account Name', 'Category', 'Debit Balance', 'Credit Balance'],
      [
        ...rows.map((r) => [
          r.code,
          r.name,
          r.category,
          r.debit_balance.toFixed(2),
          r.credit_balance.toFixed(2),
        ]),
        ['TOTAL', '', '', totalDebits.toFixed(2), totalCredits.toFixed(2)],
      ]
    );
  };

  return (
    <div className="min-h-screen pb-16">
      <PageHeader title="Trial Balance" />

      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-8 space-y-6">
        <AccountingSubNav
          onPrint={() => window.print()}
          onExportCsv={handleExport}
          exportDisabled={rows.length === 0}
        />

        {/* Controls */}
        <div className="no-print bg-card border border-border rounded-2xl p-4 shadow-sm flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Report Basis</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as 'as_of' | 'range')}
                className="px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
              >
                <option value="as_of">Cumulative As Of Date</option>
                <option value="range">Activity Date Range</option>
              </select>
            </div>

            {mode === 'as_of' ? (
              <div>
                <label className="block text-[11px] font-bold text-muted-foreground mb-1">As Of Date</label>
                <input
                  type="date"
                  value={asOfDate}
                  onChange={(e) => setAsOfDate(e.target.value)}
                  className="px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-medium"
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-[11px] font-bold text-muted-foreground mb-1">From</label>
                  <input
                    type="date"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-muted-foreground mb-1">To</label>
                  <input
                    type="date"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-medium"
                  />
                </div>
              </>
            )}

            <label className="inline-flex items-center gap-2 px-3 py-2.5 rounded-xl border border-border bg-background text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={includeZero}
                onChange={(e) => setIncludeZero(e.target.checked)}
                className="rounded"
              />
              <span>Show Zero Accounts</span>
            </label>
          </div>

          <div
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-black ${
              isBalanced
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-600'
            }`}
          >
            {isBalanced ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            <span>
              {isBalanced
                ? 'Balanced (Total Debits = Total Credits)'
                : `Out of Balance by ${formatCurrency(Math.abs(difference))}`}
            </span>
          </div>
        </div>

        {/* Report Card */}
        <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-muted/30 flex items-center justify-between">
            <div>
              <h2 className="text-base font-black text-foreground">{currentStore?.store_name || 'Store'} — Trial Balance</h2>
              <p className="text-xs font-medium text-muted-foreground">
                {mode === 'as_of' ? `As of ${asOfDate}` : `Activity from ${from} to ${to}`} · Currency: {currentStore?.currency || 'KSh'}
              </p>
            </div>
            <Scale size={20} className="text-muted-foreground" />
          </div>

          {loading ? (
            <div className="p-12 text-center text-sm font-bold text-muted-foreground">Computing Trial Balance...</div>
          ) : rows.length === 0 ? (
            <div className="p-12 text-center text-sm font-bold text-muted-foreground">No posted balances for this period.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/20 text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    <th className="text-left px-6 py-3">Code</th>
                    <th className="text-left px-4 py-3">Account Name</th>
                    <th className="text-left px-4 py-3">Category</th>
                    <th className="text-right px-4 py-3">Debit Balance</th>
                    <th className="text-right px-6 py-3">Credit Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {rows.map((r) => (
                    <tr key={r.account_id} className="hover:bg-muted/30">
                      <td className="px-6 py-3 font-mono font-black text-foreground">{r.code}</td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => router.visit(`/accounting/ledger?account_id=${r.account_id}`)}
                          className="font-bold text-foreground hover:text-primary hover:underline text-left"
                        >
                          {r.name}
                        </button>
                      </td>
                      <td className="px-4 py-3 capitalize text-xs font-bold text-muted-foreground">{r.category}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-foreground">
                        {r.debit_balance > 0 ? formatCurrency(r.debit_balance) : '—'}
                      </td>
                      <td className="px-6 py-3 text-right font-mono font-bold tabular-nums text-foreground">
                        {r.credit_balance > 0 ? formatCurrency(r.credit_balance) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-muted/30 border-t-2 border-border font-black text-base">
                    <td colSpan={3} className="px-6 py-4 text-foreground">Total Trial Balance</td>
                    <td className="px-4 py-4 text-right font-mono tabular-nums underline decoration-double text-foreground">
                      {formatCurrency(totalDebits)}
                    </td>
                    <td className="px-6 py-4 text-right font-mono tabular-nums underline decoration-double text-foreground">
                      {formatCurrency(totalCredits)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

