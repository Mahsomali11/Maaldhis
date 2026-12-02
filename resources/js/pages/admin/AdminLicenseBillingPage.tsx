import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import PageHeader from '@/components/PageHeader';
import LicenseStatementModal from '@/components/admin/LicenseStatementModal';
import { csrfFetch } from '@/api';
import { toast } from 'sonner';
import { Download, Printer, RefreshCw, Search, CreditCard, CheckCircle2, FileText, Wallet, X } from 'lucide-react';

interface BillingRecord {
  id: string;
  log_id?: string | null;
  source: string;
  reference: string;
  license_id?: string | null;
  license_key: string;
  store_id?: string | null;
  store_name: string;
  owner_name: string;
  plan_name: string;
  billing_status: string;
  action_type: string;
  amount: number;
  paid_amount?: number;
  remaining_balance?: number;
  platform_payment_account_id?: string | null;
  payment_account_name?: string | null;
  payment_reference?: string | null;
  settled_at?: string | null;
  duration_label: string;
  new_expiry_date?: string | null;
  notes?: string | null;
  billed_at: string;
}

interface PaymentAccountOption {
  id: string;
  account_name: string;
  account_type: string;
  provider_name?: string | null;
  is_active: boolean;
}

export default function AdminLicenseBillingPage() {
  const [records, setRecords] = useState<BillingRecord[]>([]);
  const [stores, setStores] = useState<Array<{ id: string; store_name: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [storeFilter, setStoreFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [paymentAccounts, setPaymentAccounts] = useState<PaymentAccountOption[]>([]);
  const [settleTarget, setSettleTarget] = useState<BillingRecord | null>(null);
  const [settleAccountId, setSettleAccountId] = useState('');
  const [settleAmount, setSettleAmount] = useState('');
  const [settleDate, setSettleDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [settleRef, setSettleRef] = useState('');
  const [settleNote, setSettleNote] = useState('');
  const [settling, setSettling] = useState(false);

  const [statementLicenseId, setStatementLicenseId] = useState<string | null>(null);

  const loadBilling = useCallback(async () => {
    setLoading(true);
    try {
      const [billRes, accRes] = await Promise.all([
        fetch('/api/admin/licenses/billing', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
        }),
        fetch('/api/admin/payment-accounts', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
        }),
      ]);
      if (billRes.ok) {
        const data = await billRes.json();
        setRecords(Array.isArray(data?.billing_records) ? data.billing_records : []);
        if (Array.isArray(data?.stores)) setStores(data.stores);
      }
      if (accRes.ok) {
        const accData = await accRes.json();
        const active = (Array.isArray(accData?.accounts) ? accData.accounts : []).filter((a: PaymentAccountOption) => a.is_active);
        setPaymentAccounts(active);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const openSettleModal = (rec: BillingRecord) => {
    const remaining = rec.remaining_balance ?? Math.max(0, Number(rec.amount || 0) - Number(rec.paid_amount || 0));
    setSettleTarget(rec);
    setSettleAccountId(paymentAccounts[0]?.id || '');
    setSettleAmount(remaining > 0 ? remaining.toFixed(2) : '');
    setSettleDate(new Date().toISOString().split('T')[0]);
    setSettleRef('');
    setSettleNote('');
  };

  const handleSettleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget?.log_id) return;
    if (!settleAccountId) {
      toast.error('Please select a receiving Platform Payment Account.');
      return;
    }
    setSettling(true);
    try {
      const res = await csrfFetch(`/api/admin/licenses/billing/${settleTarget.log_id}/settle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          platform_payment_account_id: settleAccountId,
          amount: settleAmount !== '' ? Number(settleAmount) : undefined,
          payment_date: settleDate || undefined,
          payment_reference: settleRef.trim() || undefined,
          notes: settleNote.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.message || 'Failed to settle credit license.');
        return;
      }
      toast.success(data?.fully_settled ? 'Credit license marked as PAID.' : 'Partial payment recorded.');
      setSettleTarget(null);
      await loadBilling();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to settle credit license.');
    } finally {
      setSettling(false);
    }
  };

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (storeFilter && r.store_id !== storeFilter) return false;
      if (statusFilter !== 'all' && r.billing_status !== statusFilter) return false;
      const dateStr = String(r.billed_at || '').split('T')[0].split(' ')[0];
      if (fromDate && dateStr < fromDate) return false;
      if (toDate && dateStr > toDate) return false;
      if (!q) return true;
      return (
        r.store_name.toLowerCase().includes(q) ||
        r.owner_name.toLowerCase().includes(q) ||
        r.license_key.toLowerCase().includes(q) ||
        r.reference.toLowerCase().includes(q) ||
        r.plan_name.toLowerCase().includes(q)
      );
    });
  }, [records, search, storeFilter, statusFilter, fromDate, toDate]);

  const totals = useMemo(() => {
    let totalAmount = 0;
    let paidCount = 0;
    let creditCount = 0;
    let warnCount = 0;
    filtered.forEach((r) => {
      totalAmount += Number(r.amount || 0);
      if (r.billing_status === 'paid') paidCount++;
      else if (r.billing_status === 'credit') creditCount++;
      else if (r.billing_status === 'warning_extend') warnCount++;
    });
    return { totalAmount, paidCount, creditCount, warnCount };
  }, [filtered]);

  const exportCsv = () => {
    if (filtered.length === 0) return;
    const headers = ['billed_at', 'reference', 'store_name', 'owner_name', 'plan_name', 'license_key', 'billing_status', 'amount', 'duration_label', 'new_expiry_date', 'notes'];
    const csv = [
      headers.join(','),
      ...filtered.map((r) => headers.map((h) => JSON.stringify((r as any)[h] ?? '')).join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `license-billing-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader
        title="License Billing & Renewals"
        rightAction={
          <div className="flex items-center gap-2 print:hidden">
            <Link
              href="/admin/payment-accounts"
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-xs font-bold hover:bg-muted"
            >
              <Wallet size={14} />
              <span>Payment Accounts</span>
            </Link>
            <button
              type="button"
              onClick={loadBilling}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-xs font-bold hover:bg-muted"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={exportCsv}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-xs font-bold hover:bg-muted disabled:opacity-50"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:opacity-90"
            >
              <Printer size={14} />
              <span>Print</span>
            </button>
          </div>
        }
      />

      <div className="p-4 sm:p-6 md:px-8 max-w-7xl mx-auto space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="bg-card border border-border rounded-xl p-4">
            <span className="text-xs font-bold text-muted-foreground uppercase">Total Billed</span>
            <div className="text-2xl font-bold mt-1">${totals.totalAmount.toFixed(2)}</div>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <span className="text-xs font-bold text-muted-foreground uppercase">Paid Renewals</span>
            <div className="text-2xl font-bold text-emerald-500 mt-1">{totals.paidCount}</div>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <span className="text-xs font-bold text-muted-foreground uppercase">Credit Extensions</span>
            <div className="text-2xl font-bold text-amber-500 mt-1">{totals.creditCount}</div>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <span className="text-xs font-bold text-muted-foreground uppercase">Warning Extensions</span>
            <div className="text-2xl font-bold text-rose-500 mt-1">{totals.warnCount}</div>
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 print:hidden">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search store, owner, ref, key..."
              className="w-full pl-8 pr-3 h-10 rounded-lg border border-input bg-background text-sm"
            />
          </div>
          <select
            value={storeFilter}
            onChange={(e) => setStoreFilter(e.target.value)}
            className="px-3 h-10 rounded-lg border border-input bg-background text-sm"
          >
            <option value="">All Stores</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>{s.store_name}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 h-10 rounded-lg border border-input bg-background text-sm"
          >
            <option value="all">All Billing Statuses</option>
            <option value="paid">Paid</option>
            <option value="credit">Credit</option>
            <option value="warning_extend">Warning Extend</option>
          </select>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-3 h-10 rounded-lg border border-input bg-background text-sm"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-3 h-10 rounded-lg border border-input bg-background text-sm"
          />
        </div>

        <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
                <tr>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Store & Owner</th>
                  <th className="py-3 px-4">Plan & Key</th>
                  <th className="py-3 px-4">Status &amp; Account</th>
                  <th className="py-3 px-4 text-right">Billed / Paid</th>
                  <th className="py-3 px-4">Expiry</th>
                  <th className="py-3 px-4 text-right print:hidden">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  <tr><td colSpan={8} className="py-12 text-center text-muted-foreground">Loading license billing...</td></tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-muted-foreground">
                      <CreditCard size={28} className="mx-auto mb-2 opacity-40" />
                      No license billing records match your filters.
                    </td>
                  </tr>
                ) : (
                  filtered.map((r) => (
                    <tr key={r.id} className="hover:bg-muted/20">
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        {String(r.billed_at).replace('T', ' ').substring(0, 16)}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold">{r.reference}</td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-foreground">{r.store_name}</div>
                        <div className="text-muted-foreground">{r.owner_name}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold">{r.plan_name}</div>
                        <div className="font-mono text-[10px] text-muted-foreground">{r.license_key}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          r.billing_status === 'paid'
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : r.billing_status === 'credit'
                              ? 'bg-amber-500/15 text-amber-500'
                              : 'bg-rose-500/15 text-rose-500'
                        }`}>
                          {r.billing_status.replace(/_/g, ' ')}
                        </span>
                        {r.payment_account_name && (
                          <div className="text-[11px] text-muted-foreground mt-1">
                            via <span className="font-semibold text-foreground">{r.payment_account_name}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="font-bold">${Number(r.amount || 0).toFixed(2)}</div>
                        {r.billing_status === 'credit' && (
                          <div className="text-[10px] text-amber-500 font-semibold">
                            Paid ${Number(r.paid_amount || 0).toFixed(2)} · Bal ${Number(r.remaining_balance ?? Math.max(0, Number(r.amount || 0) - Number(r.paid_amount || 0))).toFixed(2)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-muted-foreground">{r.new_expiry_date || r.duration_label}</td>
                      <td className="py-3 px-4 text-right print:hidden">
                        <div className="inline-flex items-center gap-1.5">
                          {r.billing_status === 'credit' && r.log_id && (
                            <button
                              type="button"
                              onClick={() => openSettleModal(r)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25 font-bold text-[11px]"
                            >
                              <CheckCircle2 size={12} />
                              <span>Mark Paid</span>
                            </button>
                          )}
                          {r.license_id && (
                            <button
                              type="button"
                              onClick={() => setStatementLicenseId(r.license_id || null)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted font-bold text-[11px]"
                            >
                              <FileText size={12} />
                              <span>Statement</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Settle Credit License Modal */}
      {settleTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-card border border-border rounded-2xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-muted/20">
              <div>
                <h3 className="text-base font-bold text-foreground">Settle Credit License</h3>
                <p className="text-xs text-muted-foreground">
                  {settleTarget.store_name} · <span className="font-mono">{settleTarget.reference}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSettleSubmit} className="p-6 space-y-4">
              <div className="bg-muted/30 border border-border rounded-xl p-3 text-xs flex justify-between">
                <div>
                  <span className="text-muted-foreground block">Billed</span>
                  <span className="font-bold">${Number(settleTarget.amount || 0).toFixed(2)}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Already Paid</span>
                  <span className="font-bold text-emerald-500">${Number(settleTarget.paid_amount || 0).toFixed(2)}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Remaining</span>
                  <span className="font-bold text-amber-500">
                    ${Number(settleTarget.remaining_balance ?? Math.max(0, Number(settleTarget.amount || 0) - Number(settleTarget.paid_amount || 0))).toFixed(2)}
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-muted-foreground uppercase">
                    Receiving Payment Account <span className="text-destructive">*</span>
                  </label>
                  <Link href="/admin/payment-accounts" className="text-[11px] text-primary font-semibold hover:underline">
                    Manage Accounts
                  </Link>
                </div>
                <select
                  value={settleAccountId}
                  onChange={(e) => setSettleAccountId(e.target.value)}
                  className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm"
                  required
                >
                  <option value="">Select Payment Account</option>
                  {paymentAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.account_name} ({a.account_type.replace('_', ' ')})
                    </option>
                  ))}
                </select>
                {paymentAccounts.length === 0 && (
                  <p className="text-xs text-amber-500 mt-1">
                    No active payment accounts found. Create one in Payment Accounts first.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5">Amount (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={settleAmount}
                    onChange={(e) => setSettleAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5">Payment Date</label>
                  <input
                    type="date"
                    value={settleDate}
                    onChange={(e) => setSettleDate(e.target.value)}
                    className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5">Payment Reference</label>
                <input
                  type="text"
                  value={settleRef}
                  onChange={(e) => setSettleRef(e.target.value)}
                  placeholder="e.g., MPESA-XYZ123 or Bank Ref"
                  className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5">Note (optional)</label>
                <input
                  type="text"
                  value={settleNote}
                  onChange={(e) => setSettleNote(e.target.value)}
                  placeholder="Settlement note..."
                  className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSettleTarget(null)}
                  className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-bold hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={settling || !settleAccountId}
                  className="flex-1 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-500 disabled:opacity-50"
                >
                  {settling ? 'Recording...' : 'Record Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <LicenseStatementModal
        licenseId={statementLicenseId}
        onClose={() => setStatementLicenseId(null)}
      />
    </div>
  );
}

