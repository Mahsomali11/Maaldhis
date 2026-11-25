import { useCallback, useEffect, useState } from 'react';
import { router } from '@inertiajs/react';
import { CheckCircle2, AlertTriangle, Landmark } from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '@/components/PageHeader';
import AccountingSubNav from '@/components/accounting/AccountingSubNav';
import { useApp } from '@/context/AppContext';
import { accountingFetch, exportAccountingCsv, getTodayIso, InventoryReconciliationSummary } from '@/lib/accountingApi';

interface BalanceSheetLine {
  account_id: string;
  code: string;
  name: string;
  sub_type?: string | null;
  balance: number;
}

export default function BalanceSheetPage() {
  const { currentStore, formatCurrency } = useApp();
  const storeId = currentStore?.id;

  const [asOfDate, setAsOfDate] = useState(getTodayIso());
  const [loading, setLoading] = useState(true);
  const [reconcilingInv, setReconcilingInv] = useState(false);
  const [data, setData] = useState({
    assets: [] as BalanceSheetLine[],
    liabilities: [] as BalanceSheetLine[],
    equity_accounts: [] as BalanceSheetLine[],
    current_net_income: 0,
    total_assets: 0,
    total_liabilities: 0,
    total_posted_equity: 0,
    total_equity: 0,
    total_liabilities_and_equity: 0,
    difference: 0,
    is_balanced: true,
    inventory_reconciliation: null as InventoryReconciliationSummary | null,
  });

  const loadBalanceSheet = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ store_id: storeId, as_of_date: asOfDate });
      const res = await accountingFetch<typeof data>(`/api/accounting/balance-sheet?${params.toString()}`);
      setData(res);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load Balance Sheet');
    } finally {
      setLoading(false);
    }
  }, [storeId, asOfDate]);

  useEffect(() => {
    loadBalanceSheet();
  }, [loadBalanceSheet]);

  const handleReconcileInventory = async () => {
    if (!storeId) return;
    setReconcilingInv(true);
    try {
      const res = await accountingFetch<{ message: string }>(`/api/accounting/reconcile-inventory`, {
        method: 'POST',
        body: JSON.stringify({ store_id: storeId }),
      });
      toast.success(res.message || 'Opening inventory reconciled with Stock Report');
      await loadBalanceSheet();
    } catch (err: any) {
      toast.error(err.message || 'Failed to reconcile inventory valuation');
    } finally {
      setReconcilingInv(false);
    }
  };

  const handleExport = () => {
    const csvRows: (string | number)[][] = [];
    data.assets.forEach((a) => csvRows.push(['Asset', a.code, a.name, a.balance.toFixed(2)]));
    csvRows.push(['Total Assets', '', 'Total Assets', data.total_assets.toFixed(2)]);
    data.liabilities.forEach((l) => csvRows.push(['Liability', l.code, l.name, l.balance.toFixed(2)]));
    csvRows.push(['Total Liabilities', '', 'Total Liabilities', data.total_liabilities.toFixed(2)]);
    data.equity_accounts.forEach((e) => csvRows.push(['Equity', e.code, e.name, e.balance.toFixed(2)]));
    csvRows.push(['Equity', 'NET-INC', 'Current / Retained Net Income', data.current_net_income.toFixed(2)]);
    csvRows.push(['Total Equity', '', 'Total Equity', data.total_equity.toFixed(2)]);
    csvRows.push(['Summary', '', 'Total Liabilities & Equity', data.total_liabilities_and_equity.toFixed(2)]);

    exportAccountingCsv(
      `balance-sheet-${asOfDate}.csv`,
      ['Section', 'Code', 'Account', 'Balance'],
      csvRows
    );
  };

  return (
    <div className="min-h-screen pb-16">
      <PageHeader title="Balance Sheet" />

      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-8 space-y-6">
        <AccountingSubNav
          onPrint={() => window.print()}
          onExportCsv={handleExport}
          exportDisabled={loading}
        />

        {/* Controls & Equation Check */}
        <div className="no-print bg-card border border-border rounded-2xl p-4 shadow-sm flex flex-wrap items-end justify-between gap-4">
          <div>
            <label className="block text-[11px] font-bold text-muted-foreground mb-1">As Of Date</label>
            <input
              type="date"
              value={asOfDate}
              onChange={(e) => setAsOfDate(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-medium"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data.inventory_reconciliation && !data.inventory_reconciliation.is_reconciled && (
              <button
                type="button"
                disabled={reconcilingInv}
                onClick={handleReconcileInventory}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-400 text-xs font-black hover:bg-amber-500/25 disabled:opacity-50"
              >
                <AlertTriangle size={15} />
                <span>
                  {reconcilingInv
                    ? 'Syncing...'
                    : `Sync 1200 Inventory with Stock Report (${formatCurrency(data.inventory_reconciliation.physical_stock_valuation)})`}
                </span>
              </button>
            )}
            <div
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-black ${
                data.is_balanced
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-600'
              }`}
            >
              {data.is_balanced ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
              <span>
                {data.is_balanced
                  ? 'Accounting Equation Verified: Assets = Liabilities + Equity'
                  : `Imbalance Detected (${formatCurrency(data.difference)})`}
              </span>
            </div>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Total Assets</p>
            <p className="text-2xl font-black text-foreground mt-1 tabular-nums">{formatCurrency(data.total_assets)}</p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Total Liabilities</p>
            <p className="text-2xl font-black text-foreground mt-1 tabular-nums">{formatCurrency(data.total_liabilities)}</p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Total Equity</p>
            <p className="text-2xl font-black text-foreground mt-1 tabular-nums">{formatCurrency(data.total_equity)}</p>
          </div>
        </div>

        {/* Statement Panels */}
        <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-muted/30 flex items-center justify-between">
            <div>
              <h2 className="text-base font-black text-foreground">{currentStore?.store_name || 'Store'} — Statement of Financial Position</h2>
              <p className="text-xs font-medium text-muted-foreground">As of {asOfDate} · Currency: {currentStore?.currency || 'KSh'}</p>
            </div>
            <Landmark size={20} className="text-muted-foreground" />
          </div>

          {loading ? (
            <div className="p-12 text-center text-sm font-bold text-muted-foreground">Generating Balance Sheet...</div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-border">
              {/* Left Column: ASSETS */}
              <div className="p-6 flex flex-col justify-between space-y-6">
                <div className="space-y-3">
                  <h3 className="text-xs font-black uppercase tracking-wider text-blue-600">Assets</h3>
                  {data.assets.length === 0 ? (
                    <p className="text-xs text-muted-foreground italic">No asset balances recorded as of {asOfDate}</p>
                  ) : (
                    <div className="divide-y divide-border/50 border border-border/60 rounded-xl overflow-hidden text-sm">
                      {data.assets.map((acc) => (
                        <div key={acc.account_id} className="px-4 py-2.5 flex items-center justify-between hover:bg-muted/20">
                          <button
                            type="button"
                            onClick={() => router.visit(`/accounting/ledger?account_id=${acc.account_id}&to=${asOfDate}`)}
                            className="font-semibold text-foreground hover:text-primary hover:underline text-left"
                          >
                            <span className="font-mono text-xs text-muted-foreground mr-2">{acc.code}</span>
                            {acc.name}
                          </button>
                          <span className="font-mono font-bold tabular-nums">{formatCurrency(acc.balance)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="px-5 py-4 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-between font-black text-base">
                  <span>Total Assets</span>
                  <span className="font-mono tabular-nums underline decoration-double">{formatCurrency(data.total_assets)}</span>
                </div>
              </div>

              {/* Right Column: LIABILITIES + EQUITY */}
              <div className="p-6 flex flex-col justify-between space-y-6">
                <div className="space-y-6">
                  {/* Liabilities */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-black uppercase tracking-wider text-amber-600">Liabilities</h3>
                    {data.liabilities.length === 0 ? (
                      <p className="text-xs text-muted-foreground italic">No liability balances recorded</p>
                    ) : (
                      <div className="divide-y divide-border/50 border border-border/60 rounded-xl overflow-hidden text-sm">
                        {data.liabilities.map((acc) => (
                          <div key={acc.account_id} className="px-4 py-2.5 flex items-center justify-between hover:bg-muted/20">
                            <button
                              type="button"
                              onClick={() => router.visit(`/accounting/ledger?account_id=${acc.account_id}&to=${asOfDate}`)}
                              className="font-semibold text-foreground hover:text-primary hover:underline text-left"
                            >
                              <span className="font-mono text-xs text-muted-foreground mr-2">{acc.code}</span>
                              {acc.name}
                            </button>
                            <span className="font-mono font-bold tabular-nums">{formatCurrency(acc.balance)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="px-4 py-2.5 flex items-center justify-between font-black bg-muted/30 rounded-xl text-sm">
                      <span>Total Liabilities</span>
                      <span className="font-mono tabular-nums">{formatCurrency(data.total_liabilities)}</span>
                    </div>
                  </div>

                  {/* Equity */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-black uppercase tracking-wider text-purple-600">Owner&apos;s Equity</h3>
                    <div className="divide-y divide-border/50 border border-border/60 rounded-xl overflow-hidden text-sm">
                      {data.equity_accounts.map((acc) => (
                        <div key={acc.account_id} className="px-4 py-2.5 flex items-center justify-between hover:bg-muted/20">
                          <button
                            type="button"
                            onClick={() => router.visit(`/accounting/ledger?account_id=${acc.account_id}&to=${asOfDate}`)}
                            className="font-semibold text-foreground hover:text-primary hover:underline text-left"
                          >
                            <span className="font-mono text-xs text-muted-foreground mr-2">{acc.code}</span>
                            {acc.name}
                          </button>
                          <span className="font-mono font-bold tabular-nums">{formatCurrency(acc.balance)}</span>
                        </div>
                      ))}
                      <div className="px-4 py-2.5 flex items-center justify-between bg-muted/15">
                        <span className="font-bold text-foreground">Current / Retained Period Net Income</span>
                        <span className="font-mono font-bold tabular-nums">{formatCurrency(data.current_net_income)}</span>
                      </div>
                    </div>
                    <div className="px-4 py-2.5 flex items-center justify-between font-black bg-muted/30 rounded-xl text-sm">
                      <span>Total Equity</span>
                      <span className="font-mono tabular-nums">{formatCurrency(data.total_equity)}</span>
                    </div>
                  </div>
                </div>

                <div className="px-5 py-4 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-between font-black text-base">
                  <span>Total Liabilities &amp; Equity</span>
                  <span className="font-mono tabular-nums underline decoration-double">{formatCurrency(data.total_liabilities_and_equity)}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

