import { useCallback, useEffect, useState } from 'react';
import { router } from '@inertiajs/react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '@/components/PageHeader';
import AccountingSubNav from '@/components/accounting/AccountingSubNav';
import { useApp } from '@/context/AppContext';
import {
  accountingFetch, exportAccountingCsv, getDefaultMonthRange, getPeriodPresets
} from '@/lib/accountingApi';

interface StatementLine {
  account_id: string;
  code: string;
  name: string;
  amount: number;
  normal_balance?: string;
}

export default function ProfitLossPage() {
  const { currentStore, formatCurrency } = useApp();
  const storeId = currentStore?.id;
  const presets = getPeriodPresets();
  const defaultRange = getDefaultMonthRange();

  const [from, setFrom] = useState(defaultRange.from);
  const [to, setTo] = useState(defaultRange.to);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    revenue_accounts: [] as StatementLine[],
    cogs_accounts: [] as StatementLine[],
    expense_accounts: [] as StatementLine[],
    gross_revenue: 0,
    contra_revenue: 0,
    net_revenue: 0,
    total_cogs: 0,
    gross_profit: 0,
    total_expenses: 0,
    net_income: 0,
  });

  const loadReport = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ store_id: storeId, from, to });
      const res = await accountingFetch<typeof data>(`/api/accounting/profit-loss?${params.toString()}`);
      setData(res);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load Profit & Loss statement');
    } finally {
      setLoading(false);
    }
  }, [storeId, from, to]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const grossMargin = data.net_revenue > 0 ? ((data.gross_profit / data.net_revenue) * 100).toFixed(1) : '0.0';
  const netMargin = data.net_revenue > 0 ? ((data.net_income / data.net_revenue) * 100).toFixed(1) : '0.0';

  const handleExport = () => {
    const csvRows: (string | number)[][] = [];
    data.revenue_accounts.forEach((a) => csvRows.push(['Revenue', a.code, a.name, a.amount.toFixed(2)]));
    csvRows.push(['Summary', '', 'Net Revenue', data.net_revenue.toFixed(2)]);
    data.cogs_accounts.forEach((a) => csvRows.push(['COGS', a.code, a.name, a.amount.toFixed(2)]));
    csvRows.push(['Summary', '', 'Gross Profit', data.gross_profit.toFixed(2)]);
    data.expense_accounts.forEach((a) => csvRows.push(['Operating Expense', a.code, a.name, a.amount.toFixed(2)]));
    csvRows.push(['Summary', '', 'Total Operating Expenses', data.total_expenses.toFixed(2)]);
    csvRows.push(['Summary', '', 'Net Income / Loss', data.net_income.toFixed(2)]);

    exportAccountingCsv(
      `profit-loss-${from}-to-${to}.csv`,
      ['Section', 'Code', 'Account', 'Amount'],
      csvRows
    );
  };

  return (
    <div className="min-h-screen pb-16">
      <PageHeader title="Profit & Loss Statement" />

      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-8 space-y-6">
        <AccountingSubNav
          onPrint={() => window.print()}
          onExportCsv={handleExport}
          exportDisabled={loading}
        />

        {/* Period Controls */}
        <div className="no-print bg-card border border-border rounded-2xl p-4 shadow-sm flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => { setFrom(p.from); setTo(p.to); }}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
                  from === p.from && to === p.to
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background text-muted-foreground border-border hover:text-foreground'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">From</label>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="px-3.5 py-2 rounded-xl bg-background border border-border text-sm font-medium"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">To</label>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="px-3.5 py-2 rounded-xl bg-background border border-border text-sm font-medium"
              />
            </div>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Net Revenue</p>
            <p className="text-2xl font-black text-foreground mt-1 tabular-nums">{formatCurrency(data.net_revenue)}</p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Gross Profit</p>
            <p className="text-2xl font-black text-foreground mt-1 tabular-nums">{formatCurrency(data.gross_profit)}</p>
            <p className="text-[11px] font-bold text-muted-foreground mt-0.5">{grossMargin}% margin</p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Operating Expenses</p>
            <p className="text-2xl font-black text-foreground mt-1 tabular-nums">{formatCurrency(data.total_expenses)}</p>
          </div>
          <div className={`bg-card border rounded-2xl p-4 shadow-sm ${
            data.net_income >= 0 ? 'border-emerald-500/30' : 'border-rose-500/30'
          }`}>
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Net Income</p>
              {data.net_income >= 0 ? <TrendingUp size={16} className="text-emerald-600" /> : <TrendingDown size={16} className="text-rose-600" />}
            </div>
            <p className={`text-2xl font-black mt-1 tabular-nums ${
              data.net_income >= 0 ? 'text-emerald-600' : 'text-rose-600'
            }`}>
              {formatCurrency(data.net_income)}
            </p>
            <p className="text-[11px] font-bold text-muted-foreground mt-0.5">{netMargin}% net margin</p>
          </div>
        </div>

        {/* Classic Income Statement */}
        <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-muted/30">
            <h2 className="text-base font-black text-foreground">{currentStore?.store_name || 'Store'} — Income Statement (P&amp;L)</h2>
            <p className="text-xs font-medium text-muted-foreground">Period {from} to {to} · Currency: {currentStore?.currency || 'KSh'}</p>
          </div>

          {loading ? (
            <div className="p-12 text-center text-sm font-bold text-muted-foreground">Calculating Profit &amp; Loss...</div>
          ) : (
            <div className="p-6 space-y-6 text-sm">
              {/* Revenue */}
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-emerald-600">Operating Revenue</h3>
                {data.revenue_accounts.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic pl-2">No revenue posted in this period</p>
                ) : (
                  <div className="divide-y divide-border/50 border border-border/60 rounded-xl overflow-hidden">
                    {data.revenue_accounts.map((acc) => (
                      <div key={acc.account_id} className="px-4 py-2.5 flex items-center justify-between hover:bg-muted/20">
                        <button
                          type="button"
                          onClick={() => router.visit(`/accounting/ledger?account_id=${acc.account_id}&from=${from}&to=${to}`)}
                          className="font-semibold text-foreground hover:text-primary hover:underline text-left"
                        >
                          <span className="font-mono text-xs text-muted-foreground mr-2">{acc.code}</span>
                          {acc.name}
                        </button>
                        <span className={`font-mono font-bold tabular-nums ${acc.amount < 0 ? 'text-rose-600' : 'text-foreground'}`}>
                          {formatCurrency(acc.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="px-4 py-2.5 flex items-center justify-between font-black bg-muted/30 rounded-xl">
                  <span>Net Revenue</span>
                  <span className="font-mono tabular-nums">{formatCurrency(data.net_revenue)}</span>
                </div>
              </div>

              {/* COGS */}
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-orange-600">Cost of Goods Sold (COGS)</h3>
                {data.cogs_accounts.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic pl-2">No COGS posted in this period</p>
                ) : (
                  <div className="divide-y divide-border/50 border border-border/60 rounded-xl overflow-hidden">
                    {data.cogs_accounts.map((acc) => (
                      <div key={acc.account_id} className="px-4 py-2.5 flex items-center justify-between hover:bg-muted/20">
                        <button
                          type="button"
                          onClick={() => router.visit(`/accounting/ledger?account_id=${acc.account_id}&from=${from}&to=${to}`)}
                          className="font-semibold text-foreground hover:text-primary hover:underline text-left"
                        >
                          <span className="font-mono text-xs text-muted-foreground mr-2">{acc.code}</span>
                          {acc.name}
                        </button>
                        <span className="font-mono font-bold tabular-nums">{formatCurrency(acc.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="px-4 py-3 flex items-center justify-between font-black bg-primary/5 border border-primary/20 rounded-xl text-base">
                  <span>Gross Profit</span>
                  <span className="font-mono tabular-nums">{formatCurrency(data.gross_profit)}</span>
                </div>
              </div>

              {/* Operating Expenses */}
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-rose-600">Operating Expenses</h3>
                {data.expense_accounts.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic pl-2">No operating expenses posted in this period</p>
                ) : (
                  <div className="divide-y divide-border/50 border border-border/60 rounded-xl overflow-hidden">
                    {data.expense_accounts.map((acc) => (
                      <div key={acc.account_id} className="px-4 py-2.5 flex items-center justify-between hover:bg-muted/20">
                        <button
                          type="button"
                          onClick={() => router.visit(`/accounting/ledger?account_id=${acc.account_id}&from=${from}&to=${to}`)}
                          className="font-semibold text-foreground hover:text-primary hover:underline text-left"
                        >
                          <span className="font-mono text-xs text-muted-foreground mr-2">{acc.code}</span>
                          {acc.name}
                        </button>
                        <span className="font-mono font-bold tabular-nums">{formatCurrency(acc.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="px-4 py-2.5 flex items-center justify-between font-black bg-muted/30 rounded-xl">
                  <span>Total Operating Expenses</span>
                  <span className="font-mono tabular-nums">{formatCurrency(data.total_expenses)}</span>
                </div>
              </div>

              {/* Bottom Line Net Income */}
              <div className={`px-5 py-4 rounded-2xl border-2 flex items-center justify-between text-lg font-black ${
                data.net_income >= 0
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-400'
              }`}>
                <span>Net Income / (Loss)</span>
                <span className="font-mono tabular-nums underline decoration-double">
                  {formatCurrency(data.net_income)}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

