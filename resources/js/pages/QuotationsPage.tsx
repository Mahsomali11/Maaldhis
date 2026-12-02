import { useEffect, useMemo, useState } from 'react';
import { router } from '@inertiajs/react';
import { useApp } from '@/context/AppContext';
import PageHeader from '@/components/PageHeader';
import { accountingFetch } from '@/lib/accountingApi';
import { printQuoteOrDeliveryDocument } from '@/lib/quote-delivery-print';
import type { Quotation } from '@/types';
import { FileText, Truck, Search, Printer, ShoppingCart, CheckCircle2, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';

export default function QuotationsPage() {
  const { currentStore, formatCurrency } = useApp();
  const [records, setRecords] = useState<Quotation[]>([]);
  const [counts, setCounts] = useState({ quotes: 0, deliveries: 0, converted: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<'all' | 'quote' | 'delivery'>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!currentStore?.id) return;
    let cancelled = false;
    setLoading(true);
    accountingFetch<any>(`/api/rest/v1/quotations?store_id=${encodeURIComponent(currentStore.id)}`)
      .then((res) => {
        if (cancelled) return;
        if (res?.success) {
          setRecords(res.quotations || []);
          if (res.counts) setCounts(res.counts);
        }
      })
      .catch(() => {
        if (!cancelled) toast.error('Failed to load Quotes & Deliveries');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentStore?.id]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      const docType = r.doc_type === 'delivery' ? 'delivery' : 'quote';
      if (filterType !== 'all' && docType !== filterType) return false;
      if (!q) return true;
      return (
        r.quotation_no.toLowerCase().includes(q) ||
        (r.customer_name || '').toLowerCase().includes(q) ||
        (r.items || []).some((it: any) => String(it.item_name || '').toLowerCase().includes(q))
      );
    });
  }, [records, filterType, search]);

  const handleReprint = (doc: Quotation) => {
    const isDelivery = doc.doc_type === 'delivery';
    const ok = printQuoteOrDeliveryDocument({
      title: isDelivery ? 'Delivery Note' : 'Quotation / Proforma',
      docNumber: doc.quotation_no,
      isDeliveryNote: isDelivery,
      dateStr: doc.created_at,
      storeName: currentStore?.store_name || (currentStore as any)?.name || '',
      storeAddress: currentStore?.location || (currentStore as any)?.address || null,
      storePhone: currentStore?.phone || null,
      customerLabel: doc.customer_name || 'Walk-in Customer',
      lines: doc.items || [],
      subtotal: Number(doc.subtotal || 0),
      taxAmount: Number(doc.tax || 0),
      total: Number(doc.total || 0),
      formatCurrency,
    });
    if (!ok) toast.error('Allow popups to print document.');
  };

  const handleConvertToSale = (doc: Quotation) => {
    sessionStorage.setItem('maaldhis_load_quote', JSON.stringify(doc));
    router.visit('/start-sale');
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-background pb-12">
      <PageHeader
        title="Quotes & Deliveries"
        rightAction={
          <button
            type="button"
            onClick={() => router.visit('/start-sale')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:opacity-90 shadow-sm"
          >
            <ArrowLeft size={14} />
            <span>Back to POS</span>
          </button>
        }
      />

      <div className="p-4 sm:p-6 md:px-8 space-y-6 max-w-7xl mx-auto w-full">
        {/* Count Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => setFilterType(filterType === 'quote' ? 'all' : 'quote')}
            className={`text-left p-5 rounded-2xl border bg-card shadow-sm transition-all ${
              filterType === 'quote' ? 'ring-2 ring-primary/30 border-primary' : 'border-border hover:border-primary/40'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase">Quotes Issued</span>
              <FileText size={18} className="text-primary" />
            </div>
            <p className="text-3xl font-black text-foreground mt-2">{counts.quotes}</p>
            <p className="text-[11px] text-muted-foreground mt-1">Proforma quotes (no stock impact)</p>
          </button>

          <button
            type="button"
            onClick={() => setFilterType(filterType === 'delivery' ? 'all' : 'delivery')}
            className={`text-left p-5 rounded-2xl border bg-card shadow-sm transition-all ${
              filterType === 'delivery' ? 'ring-2 ring-primary/30 border-primary' : 'border-border hover:border-primary/40'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase">Deliveries Issued</span>
              <Truck size={18} className="text-indigo-600 dark:text-indigo-400" />
            </div>
            <p className="text-3xl font-black text-foreground mt-2">{counts.deliveries}</p>
            <p className="text-[11px] text-muted-foreground mt-1">Printed &amp; saved delivery notes</p>
          </button>

          <div className="p-5 rounded-2xl border border-border bg-card shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted-foreground uppercase">Converted to Sales</span>
              <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="text-3xl font-black text-emerald-600 dark:text-emerald-400 mt-2">{counts.converted}</p>
            <p className="text-[11px] text-muted-foreground mt-1">Total documents: {counts.total}</p>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="bg-card p-4 rounded-2xl border border-border shadow-sm flex flex-col sm:flex-row gap-3 justify-between items-center">
          <div className="flex items-center gap-1 bg-muted/40 p-1 rounded-xl border border-border/60 w-full sm:w-auto">
            {(['all', 'quote', 'delivery'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterType(t)}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold capitalize transition-all ${
                  filterType === t ? 'bg-primary text-primary-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t === 'all' ? `All (${counts.total})` : t === 'quote' ? `Quotes (${counts.quotes})` : `Deliveries (${counts.deliveries})`}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-80">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ref #, customer, or item..."
              className="w-full pl-10 pr-4 h-10 rounded-xl border border-input bg-background text-xs font-medium"
            />
          </div>
        </div>

        {/* History Table */}
        <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border/50 bg-muted/10">
                <th className="px-5 py-3.5 font-bold text-muted-foreground uppercase">Date</th>
                <th className="px-5 py-3.5 font-bold text-muted-foreground uppercase">Ref #</th>
                <th className="px-5 py-3.5 font-bold text-muted-foreground uppercase">Type</th>
                <th className="px-5 py-3.5 font-bold text-muted-foreground uppercase">Customer</th>
                <th className="px-5 py-3.5 font-bold text-muted-foreground uppercase text-center">Items</th>
                <th className="px-5 py-3.5 font-bold text-muted-foreground uppercase text-right">Total</th>
                <th className="px-5 py-3.5 font-bold text-muted-foreground uppercase text-center">Status</th>
                <th className="px-5 py-3.5 font-bold text-muted-foreground uppercase text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-muted-foreground">Loading Quotes &amp; Deliveries...</td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-muted-foreground">No quotes or deliveries found for this store.</td>
                </tr>
              ) : (
                filtered.map((doc) => {
                  const isDelivery = doc.doc_type === 'delivery';
                  const isConverted = doc.status === 'converted';
                  return (
                    <tr key={doc.id} className="hover:bg-muted/20 transition-colors">
                      <td className="px-5 py-3.5 text-muted-foreground">
                        {new Date(doc.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                      </td>
                      <td className="px-5 py-3.5 font-mono font-bold text-foreground">{doc.quotation_no}</td>
                      <td className="px-5 py-3.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          isDelivery
                            ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                            : 'bg-primary/15 text-primary'
                        }`}>
                          {isDelivery ? 'Delivery' : 'Quote'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 font-semibold text-foreground">{doc.customer_name || 'Walk-in Customer'}</td>
                      <td className="px-5 py-3.5 text-center">{(doc.items || []).length}</td>
                      <td className="px-5 py-3.5 text-right font-bold text-foreground">{formatCurrency(Number(doc.total || 0))}</td>
                      <td className="px-5 py-3.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          isConverted
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-muted text-muted-foreground'
                        }`}>
                          {isConverted ? 'Converted' : isDelivery ? 'Issued' : 'Open'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleReprint(doc)}
                            className="px-2.5 py-1 rounded-lg bg-background border border-border text-foreground hover:bg-muted font-bold inline-flex items-center gap-1"
                          >
                            <Printer size={12} /> Print
                          </button>
                          {!isDelivery && !isConverted && (
                            <button
                              type="button"
                              onClick={() => handleConvertToSale(doc)}
                              className="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground hover:opacity-90 font-bold inline-flex items-center gap-1"
                            >
                              <ShoppingCart size={12} /> Convert to Sale
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

