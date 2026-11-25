import { useCallback, useEffect, useState } from 'react';
import { FileText } from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '@/components/PageHeader';
import AccountingSubNav from '@/components/accounting/AccountingSubNav';
import { useApp } from '@/context/AppContext';
import {
  accountingFetch, exportAccountingCsv, getPeriodPresets
} from '@/lib/accountingApi';

interface LedgerAccountOption {
  id: string;
  code: string;
  name: string;
  category: string;
  normal_balance: 'debit' | 'credit';
}

interface LedgerLine {
  id: string;
  entry_number: string;
  entry_date: string;
  reference_type: string;
  memo: string;
  description: string;
  status: string;
  is_manual: boolean;
  debit: number;
  credit: number;
  running_balance: number;
}

export default function GeneralLedgerPage() {
  const { currentStore, formatCurrency } = useApp();
  const storeId = currentStore?.id;
  const presets = getPeriodPresets();

  const initialAccountId = typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('account_id') || ''
    : '';

  const [accountId, setAccountId] = useState(initialAccountId);
  const [from, setFrom] = useState(presets[2].from); // This Year by default
  const [to, setTo] = useState(presets[2].to);
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<LedgerAccountOption[]>([]);
  const [selectedAccount, setSelectedAccount] = useState<LedgerAccountOption | null>(null);
  const [openingBalance, setOpeningBalance] = useState(0);
  const [periodDebit, setPeriodDebit] = useState(0);
  const [periodCredit, setPeriodCredit] = useState(0);
  const [closingBalance, setClosingBalance] = useState(0);
  const [lines, setLines] = useState<LedgerLine[]>([]);

  const loadLedger = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ store_id: storeId });
      if (accountId) params.set('account_id', accountId);
      if (from) params.set('from', from);
      if (to) params.set('to', to);

      const res = await accountingFetch<{
        account: LedgerAccountOption | null;
        accounts: LedgerAccountOption[];
        opening_balance: number;
        period_debit: number;
        period_credit: number;
        closing_balance: number;
        lines: LedgerLine[];
      }>(`/api/accounting/ledger?${params.toString()}`);

      setAccounts(res.accounts || []);
      setSelectedAccount(res.account || null);
      if (!accountId && res.account?.id) {
        setAccountId(res.account.id);
      }
      setOpeningBalance(res.opening_balance ?? 0);
      setPeriodDebit(res.period_debit ?? 0);
      setPeriodCredit(res.period_credit ?? 0);
      setClosingBalance(res.closing_balance ?? 0);
      setLines(res.lines || []);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load General Ledger');
    } finally {
      setLoading(false);
    }
  }, [storeId, accountId, from, to]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  const handleExport = () => {
    exportAccountingCsv(
      `general-ledger-${selectedAccount?.code || 'account'}-${from || 'start'}-to-${to || 'end'}.csv`,
      ['Date', 'Entry #', 'Source', 'Description', 'Status', 'Debit', 'Credit', 'Running Balance'],
      lines.map((l) => [
        l.entry_date,
        l.entry_number,
        l.is_manual ? 'manual' : l.reference_type,
        l.description,
        l.status,
        l.debit.toFixed(2),
        l.credit.toFixed(2),
        l.running_balance.toFixed(2),
      ])
    );
  };

  return (
    <div className="min-h-screen pb-16">
      <PageHeader title="General Ledger" />

      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-8 space-y-6">
        <AccountingSubNav
          onPrint={() => window.print()}
          onExportCsv={handleExport}
          exportDisabled={lines.length === 0}
        />

        {/* Controls */}
        <div className="no-print bg-card border border-border rounded-2xl p-4 shadow-sm space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">Ledger Account</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.code} — {acc.name} ({acc.category})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">From Date</label>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-medium"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground mb-1">To Date</label>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-medium"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => { setFrom(p.from); setTo(p.to); }}
                className={`px-3 py-1 rounded-lg text-xs font-bold border transition-colors ${
                  from === p.from && to === p.to
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background text-muted-foreground border-border hover:text-foreground'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Opening Balance</p>
            <p className="text-xl font-black text-foreground mt-1 tabular-nums">{formatCurrency(openingBalance)}</p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Period Debits</p>
            <p className="text-xl font-black text-foreground mt-1 tabular-nums">{formatCurrency(periodDebit)}</p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Period Credits</p>
            <p className="text-xl font-black text-foreground mt-1 tabular-nums">{formatCurrency(periodCredit)}</p>
          </div>
          <div className="bg-card border border-primary/30 rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-primary uppercase tracking-wider">Closing Balance</p>
            <p className="text-xl font-black text-foreground mt-1 tabular-nums">{formatCurrency(closingBalance)}</p>
          </div>
        </div>

        {/* Statement Table */}
        <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-border flex flex-wrap items-center justify-between gap-2 bg-muted/30">
            <div>
              <h2 className="font-black text-foreground text-base">
                {selectedAccount ? `${selectedAccount.code} — ${selectedAccount.name}` : 'Account Statement'}
              </h2>
              <p className="text-xs text-muted-foreground font-medium">
                {currentStore?.store_name} · Normal Balance: {selectedAccount?.normal_balance?.toUpperCase() || '—'} · Period {from || 'Beginning'} to {to || 'Today'}
              </p>
            </div>
          </div>

          {loading ? (
            <div className="p-12 text-center text-sm font-bold text-muted-foreground">Loading statement...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/20 text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    <th className="text-left px-5 py-3">Date</th>
                    <th className="text-left px-4 py-3">Entry #</th>
                    <th className="text-left px-4 py-3">Description</th>
                    <th className="text-right px-4 py-3">Debit</th>
                    <th className="text-right px-4 py-3">Credit</th>
                    <th className="text-right px-5 py-3">Running Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  <tr className="bg-muted/15 font-bold">
                    <td className="px-5 py-3 text-muted-foreground">{from || '—'}</td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">OPENING</td>
                    <td className="px-4 py-3 text-muted-foreground">Opening Balance Brought Forward</td>
                    <td className="px-4 py-3 text-right">—</td>
                    <td className="px-4 py-3 text-right">—</td>
                    <td className="px-5 py-3 text-right font-mono font-black tabular-nums">{formatCurrency(openingBalance)}</td>
                  </tr>

                  {lines.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-muted-foreground font-semibold">
                        <FileText size={24} className="mx-auto mb-2 opacity-40" />
                        No posted activity in the selected period.
                      </td>
                    </tr>
                  ) : (
                    lines.map((line) => (
                      <tr key={line.id} className={`hover:bg-muted/30 ${line.status === 'voided' ? 'bg-rose-500/5' : ''}`}>
                        <td className="px-5 py-3 whitespace-nowrap text-muted-foreground font-medium">{line.entry_date}</td>
                        <td className="px-4 py-3 whitespace-nowrap font-mono font-bold text-foreground">
                          {line.entry_number}
                          {line.status === 'voided' && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 text-[10px] font-black uppercase">
                              Voided
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-foreground">{line.description}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {line.debit > 0 ? formatCurrency(line.debit) : '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {line.credit > 0 ? formatCurrency(line.credit) : '—'}
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-black tabular-nums text-foreground">
                          {formatCurrency(line.running_balance)}
                        </td>
                      </tr>
                    ))
                  )}

                  <tr className="bg-muted/30 border-t-2 border-border font-black">
                    <td colSpan={3} className="px-5 py-3.5 text-foreground">Closing Period Totals & Balance</td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums">{formatCurrency(periodDebit)}</td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums">{formatCurrency(periodCredit)}</td>
                    <td className="px-5 py-3.5 text-right font-mono tabular-nums text-primary">{formatCurrency(closingBalance)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

