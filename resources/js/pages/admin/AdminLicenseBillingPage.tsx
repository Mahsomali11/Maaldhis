import { useCallback, useEffect, useMemo, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import { Download, Printer, RefreshCw, Search, CreditCard } from 'lucide-react';

interface BillingRecord {
  id: string;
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
  duration_label: string;
  new_expiry_date?: string | null;
  notes?: string | null;
  billed_at: string;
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

  const loadBilling = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/licenses/billing', {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        setRecords(Array.isArray(data?.billing_records) ? data.billing_records : []);
        if (Array.isArray(data?.stores)) setStores(data.stores);
      }
    } finally {
      setLoading(false);
    }
  }, []);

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
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Expiry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  <tr><td colSpan={7} className="py-12 text-center text-muted-foreground">Loading license billing...</td></tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-muted-foreground">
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
                      </td>
                      <td className="py-3 px-4 text-right font-bold">${Number(r.amount || 0).toFixed(2)}</td>
                      <td className="py-3 px-4 font-mono text-muted-foreground">{r.new_expiry_date || r.duration_label}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

