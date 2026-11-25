import { useCallback, useEffect, useMemo, useState } from 'react';
import { router } from '@inertiajs/react';
import {
  Plus, Search, Layers, ExternalLink, Trash2, Power, Lock, RefreshCw, X, CheckCircle2, AlertTriangle
} from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '@/components/PageHeader';
import AccountingSubNav from '@/components/accounting/AccountingSubNav';
import { useApp } from '@/context/AppContext';
import { accountingFetch, CoaAccount, exportAccountingCsv, InventoryReconciliationSummary } from '@/lib/accountingApi';

const CATEGORY_ORDER: CoaAccount['category'][] = [
  'asset',
  'liability',
  'equity',
  'revenue',
  'cogs',
  'expense',
];

const CATEGORY_LABELS: Record<CoaAccount['category'], string> = {
  asset: 'Assets',
  liability: 'Liabilities',
  equity: 'Equity',
  revenue: 'Revenue',
  cogs: 'Cost of Goods Sold',
  expense: 'Expenses',
};

const CATEGORY_COLORS: Record<CoaAccount['category'], string> = {
  asset: 'bg-blue-500/10 text-blue-600 border-blue-500/20',
  liability: 'bg-amber-500/10 text-amber-600 border-amber-500/20',
  equity: 'bg-purple-500/10 text-purple-600 border-purple-500/20',
  revenue: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20',
  cogs: 'bg-orange-500/10 text-orange-600 border-orange-500/20',
  expense: 'bg-rose-500/10 text-rose-600 border-rose-500/20',
};

export default function ChartOfAccountsPage() {
  const { currentStore, formatCurrency } = useApp();
  const storeId = currentStore?.id;

  const [accounts, setAccounts] = useState<CoaAccount[]>([]);
  const [categoryTotals, setCategoryTotals] = useState<Record<string, number>>({});
  const [invRecon, setInvRecon] = useState<InventoryReconciliationSummary | null>(null);
  const [reconcilingInv, setReconcilingInv] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Add account modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<CoaAccount['category']>('expense');
  const [subType, setSubType] = useState('');
  const [normalBalance, setNormalBalance] = useState<'debit' | 'credit'>('debit');

  const loadAccounts = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    try {
      const res = await accountingFetch<{
        accounts: CoaAccount[];
        category_totals: Record<string, number>;
        inventory_reconciliation?: InventoryReconciliationSummary | null;
      }>(`/api/accounting/coa?store_id=${encodeURIComponent(storeId)}`);
      setAccounts(res.accounts || []);
      setCategoryTotals(res.category_totals || {});
      setInvRecon(res.inventory_reconciliation || null);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load Chart of Accounts');
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const handleReconcileInventory = async () => {
    if (!storeId) return;
    setReconcilingInv(true);
    try {
      const res = await accountingFetch<{ message: string }>(`/api/accounting/reconcile-inventory`, {
        method: 'POST',
        body: JSON.stringify({ store_id: storeId }),
      });
      toast.success(res.message || 'Inventory valuation reconciled');
      await loadAccounts();
    } catch (err: any) {
      toast.error(err.message || 'Failed to reconcile inventory valuation');
    } finally {
      setReconcilingInv(false);
    }
  };

  const handleCategoryChange = (cat: CoaAccount['category']) => {
    setCategory(cat);
    setNormalBalance(['liability', 'equity', 'revenue'].includes(cat) ? 'credit' : 'debit');
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || !code.trim() || !name.trim()) return;
    setSubmitting(true);
    try {
      await accountingFetch(`/api/accounting/coa`, {
        method: 'POST',
        body: JSON.stringify({
          store_id: storeId,
          code: code.trim(),
          name: name.trim(),
          category,
          sub_type: subType.trim() || category,
          normal_balance: normalBalance,
        }),
      });
      toast.success(`Account ${code.trim()} created`);
      setModalOpen(false);
      setCode('');
      setName('');
      setSubType('');
      await loadAccounts();
    } catch (err: any) {
      toast.error(err.message || 'Failed to create account');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (acc: CoaAccount) => {
    if (!storeId) return;
    try {
      await accountingFetch(`/api/accounting/coa/${acc.id}?store_id=${encodeURIComponent(storeId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ store_id: storeId, is_active: !acc.is_active }),
      });
      toast.success(`${acc.code} ${acc.name} ${acc.is_active ? 'deactivated' : 'activated'}`);
      await loadAccounts();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update account status');
    }
  };

  const handleDelete = async (acc: CoaAccount) => {
    if (!storeId) return;
    try {
      await accountingFetch(`/api/accounting/coa/${acc.id}?store_id=${encodeURIComponent(storeId)}`, {
        method: 'DELETE',
      });
      toast.success(`Deleted ${acc.code} ${acc.name}`);
      await loadAccounts();
    } catch (err: any) {
      toast.error(err.message || 'Cannot delete account');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (selectedCategory !== 'all' && acc.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        acc.code.toLowerCase().includes(q) ||
        acc.name.toLowerCase().includes(q) ||
        (acc.sub_type || '').toLowerCase().includes(q)
      );
    });
  }, [accounts, search, selectedCategory]);

  const grouped = useMemo(() => {
    return CATEGORY_ORDER.map((cat) => ({
      category: cat,
      label: CATEGORY_LABELS[cat],
      rows: filtered.filter((a) => a.category === cat),
    })).filter((g) => g.rows.length > 0);
  }, [filtered]);

  const handleExport = () => {
    exportAccountingCsv(
      `chart-of-accounts-${currentStore?.store_code || 'store'}.csv`,
      ['Code', 'Account Name', 'Category', 'Sub Type', 'Normal Balance', 'Debits', 'Credits', 'Net Balance', 'Status'],
      filtered.map((a) => [
        a.code,
        a.name,
        a.category,
        a.sub_type || '',
        a.normal_balance,
        a.total_debit.toFixed(2),
        a.total_credit.toFixed(2),
        a.net_balance.toFixed(2),
        a.is_active ? 'Active' : 'Inactive',
      ])
    );
  };

  return (
    <div className="min-h-screen pb-16">
      <PageHeader
        title="Chart of Accounts"
        rightAction={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="no-print inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-md hover:opacity-95 transition-all"
          >
            <Plus size={16} />
            <span>Add Account</span>
          </button>
        }
      />

      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-8 space-y-6">
        <AccountingSubNav
          onPrint={() => window.print()}
          onExportCsv={handleExport}
          exportDisabled={filtered.length === 0}
        />

        {/* Category Summary Strip */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {CATEGORY_ORDER.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(selectedCategory === cat ? 'all' : cat)}
              className={`text-left p-4 rounded-2xl border transition-all bg-card shadow-sm ${
                selectedCategory === cat ? 'border-primary ring-2 ring-primary/20' : 'border-border hover:border-primary/40'
              }`}
            >
              <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                {CATEGORY_LABELS[cat]}
              </p>
              <p className="text-lg font-black text-foreground mt-1 tabular-nums">
                {formatCurrency(categoryTotals[cat] ?? 0)}
              </p>
            </button>
          ))}
        </div>

        {/* 1200 Inventory Valuation vs Stock Report Reconciliation Banner */}
        {invRecon && (invRecon.active_products_count > 0 || Math.abs(invRecon.gl_inventory_balance) > 0.005) && (
          <div
            className={`no-print p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
              invRecon.is_reconciled
                ? 'bg-emerald-500/5 border-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400'
            }`}
          >
            <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm font-bold">
              {invRecon.is_reconciled ? <CheckCircle2 size={18} className="shrink-0" /> : <AlertTriangle size={18} className="shrink-0" />}
              <div>
                <span>
                  {invRecon.inventory_account_code} {invRecon.inventory_account_name}:{' '}
                  <strong className="font-mono">{formatCurrency(invRecon.gl_inventory_balance)}</strong>
                  {' · '}Stock Report Valuation ({invRecon.active_products_count} active products):{' '}
                  <strong className="font-mono">{formatCurrency(invRecon.physical_stock_valuation)}</strong>
                </span>
                {!invRecon.is_reconciled && (
                  <p className="text-xs font-medium opacity-90 mt-0.5">
                    Unrecorded opening/imported inventory variance of {formatCurrency(invRecon.discrepancy)} detected between Ledger 1200 and physical Stock Report.
                  </p>
                )}
              </div>
            </div>

            {!invRecon.is_reconciled && (
              <button
                type="button"
                disabled={reconcilingInv}
                onClick={handleReconcileInventory}
                className="px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-black shadow-sm hover:opacity-95 disabled:opacity-50"
              >
                {reconcilingInv ? 'Syncing...' : 'Sync Opening Inventory'}
              </button>
            )}
          </div>
        )}

        {/* Search & Filters */}
        <div className="no-print flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between bg-card border border-border rounded-2xl p-4 shadow-sm">
          <div className="relative flex-1 max-w-md">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by code, account name, or subtype..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-background border border-border text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
            >
              <option value="all">All Categories</option>
              {CATEGORY_ORDER.map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={loadAccounts}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-muted text-sm font-bold hover:bg-muted/80"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Grouped Accounts Tables */}
        {loading ? (
          <div className="bg-card border border-border rounded-2xl p-12 text-center text-sm font-bold text-muted-foreground">
            Loading Chart of Accounts...
          </div>
        ) : grouped.length === 0 ? (
          <div className="bg-card border border-border rounded-2xl p-12 text-center">
            <Layers size={32} className="mx-auto text-muted-foreground/50 mb-3" />
            <p className="font-bold text-foreground">No accounts match your filter</p>
          </div>
        ) : (
          <div className="space-y-6">
            {grouped.map((group) => (
              <div key={group.category} className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
                <div className="px-5 py-3.5 bg-muted/40 border-b border-border flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className={`px-2.5 py-1 rounded-lg text-xs font-black uppercase border ${CATEGORY_COLORS[group.category]}`}>
                      {group.label}
                    </span>
                    <span className="text-xs font-bold text-muted-foreground">{group.rows.length} accounts</span>
                  </div>
                  <span className="text-sm font-black text-foreground tabular-nums">
                    {formatCurrency(categoryTotals[group.category] ?? 0)}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-xs font-bold text-muted-foreground uppercase tracking-wider bg-muted/20">
                        <th className="text-left px-5 py-3">Code</th>
                        <th className="text-left px-4 py-3">Account Name</th>
                        <th className="text-left px-4 py-3">Normal</th>
                        <th className="text-right px-4 py-3">Debits</th>
                        <th className="text-right px-4 py-3">Credits</th>
                        <th className="text-right px-4 py-3">Net Balance</th>
                        <th className="text-center px-4 py-3">Status</th>
                        <th className="text-right px-5 py-3 no-print">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {group.rows.map((acc) => (
                        <tr key={acc.id} className={`hover:bg-muted/30 transition-colors ${!acc.is_active ? 'opacity-55' : ''}`}>
                          <td className="px-5 py-3 font-mono font-black text-foreground">{acc.code}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={() => router.visit(`/accounting/ledger?account_id=${acc.id}`)}
                                className="font-bold text-foreground hover:text-primary hover:underline text-left"
                              >
                                {acc.name}
                              </button>
                              {acc.is_system && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-muted text-[10px] font-bold text-muted-foreground">
                                  <Lock size={10} /> System
                                </span>
                              )}
                            </div>
                            {acc.sub_type && (
                              <span className="text-[11px] font-medium text-muted-foreground">{acc.sub_type.replace(/_/g, ' ')}</span>
                            )}
                          </td>
                          <td className="px-4 py-3 capitalize font-semibold text-muted-foreground">{acc.normal_balance}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-muted-foreground">
                            {formatCurrency(acc.total_debit)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-muted-foreground">
                            {formatCurrency(acc.total_credit)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-black tabular-nums text-foreground">
                            {formatCurrency(acc.net_balance)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                acc.is_active
                                  ? 'bg-emerald-500/10 text-emerald-600'
                                  : 'bg-muted text-muted-foreground'
                              }`}
                            >
                              {acc.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-right no-print">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                title="View General Ledger"
                                onClick={() => router.visit(`/accounting/ledger?account_id=${acc.id}`)}
                                className="p-2 rounded-lg text-muted-foreground hover:text-primary hover:bg-muted"
                              >
                                <ExternalLink size={15} />
                              </button>
                              <button
                                type="button"
                                title={acc.is_active ? 'Deactivate Account' : 'Activate Account'}
                                onClick={() => handleToggleActive(acc)}
                                className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
                              >
                                <Power size={15} />
                              </button>
                              {!acc.is_system && acc.lines_count === 0 && (
                                <button
                                  type="button"
                                  title="Delete Custom Account"
                                  onClick={() => handleDelete(acc)}
                                  className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10"
                                >
                                  <Trash2 size={15} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Custom Account Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between">
              <h2 className="text-lg font-black text-foreground">Create Ledger Account</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateAccount} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Account Code *</label>
                  <input
                    type="text"
                    required
                    maxLength={20}
                    placeholder="e.g. 5210"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Category *</label>
                  <select
                    value={category}
                    onChange={(e) => handleCategoryChange(e.target.value as CoaAccount['category'])}
                    className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                  >
                    {CATEGORY_ORDER.map((cat) => (
                      <option key={cat} value={cat}>{CATEGORY_LABELS[cat]}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">Account Name *</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder="e.g. Marketing & Advertising"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Sub Type</label>
                  <input
                    type="text"
                    maxLength={60}
                    placeholder="operating_expense"
                    value={subType}
                    onChange={(e) => setSubType(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Normal Balance</label>
                  <select
                    value={normalBalance}
                    onChange={(e) => setNormalBalance(e.target.value as 'debit' | 'credit')}
                    className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                  >
                    <option value="debit">Debit</option>
                    <option value="credit">Credit</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-border text-sm font-bold hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-md hover:opacity-95 disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

