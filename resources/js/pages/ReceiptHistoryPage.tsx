import { useState, useEffect, useMemo } from 'react';
import { router, usePage } from '@inertiajs/react';
import { useApp } from '@/context/AppContext';
import PageHeader from '@/components/PageHeader';
import { UnifiedReceiptModal } from '@/components/UnifiedReceipt';
import { Printer, Eye, Share2, Download, FileText, Search, Receipt, X, CheckCircle2, RotateCcw, Box, ArrowUpRight, TrendingUp } from 'lucide-react';
import { printReceipt, shareReceipt, type ReceiptFormat } from '@/lib/receipt-printer';
import { toast } from 'sonner';
import { api as apiClient } from '@/api';

export default function ReceiptHistoryPage() {
  const { sales, saleItems, pharmacySales, pharmacySaleItems, currentStore, formatCurrency, customers, payments, user } = useApp();
  const { props: pageProps } = usePage<any>();
  const activeStoreId = currentStore?.id || pageProps?.activeStore?.id || '';
  const navigate = (url: string, options?: any) => router.visit(url, options);
  const [dateTab, setDateTab] = useState<'all' | 'today' | 'month' | 'custom'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [showFormatPicker, setShowFormatPicker] = useState(false);
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(null);
  const [viewingReceipt, setViewingReceipt] = useState<any | null>(null);
  const [paymentAccounts, setPaymentAccounts] = useState<any[]>([]);
  const [fetchedSales, setFetchedSales] = useState<any[]>([]);
  const [fetchedSaleItems, setFetchedSaleItems] = useState<any[]>([]);
  const [fetchedPharmSales, setFetchedPharmSales] = useState<any[]>([]);
  const [fetchedPharmSaleItems, setFetchedPharmSaleItems] = useState<any[]>([]);
  const [fetchedPayments, setFetchedPayments] = useState<any[]>([]);

  useEffect(() => {
    if (!activeStoreId) return;
    let cancelled = false;

    Promise.all([
      apiClient.from('payment_accounts').select('*').eq('store_id', activeStoreId),
      apiClient.from('sales').select('*').eq('store_id', activeStoreId).order('created_at', { ascending: false }),
      apiClient.from('pharmacy_sales').select('*').eq('store_id', activeStoreId).order('created_at', { ascending: false }),
      apiClient.from('payments').select('*').eq('store_id', activeStoreId).order('created_at', { ascending: false }),
    ]).then(async ([accRes, salesRes, pharmSalesRes, payRes]) => {
      if (cancelled) return;
      if (accRes.data) setPaymentAccounts(accRes.data);
      const sList = Array.isArray(salesRes.data) ? salesRes.data : [];
      const psList = Array.isArray(pharmSalesRes.data) ? pharmSalesRes.data : [];
      setFetchedSales(sList);
      setFetchedPharmSales(psList);
      if (Array.isArray(payRes.data)) setFetchedPayments(payRes.data);

      if (sList.length > 0) {
        const { data: siData } = await apiClient.from('sale_items').select('*');
        if (!cancelled && Array.isArray(siData)) setFetchedSaleItems(siData);
      }
      if (psList.length > 0) {
        const { data: psiData } = await apiClient.from('pharmacy_sale_items').select('*');
        if (!cancelled && Array.isArray(psiData)) setFetchedPharmSaleItems(psiData);
      }
    }).catch(() => {});

    return () => { cancelled = true; };
  }, [activeStoreId]);

  const filterByDate = (dateString?: string | null) => {
    if (dateTab === 'all') return true;
    if (!dateString) return false;
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return false;
    const now = new Date();
    if (dateTab === 'today') return d.toDateString() === now.toDateString();
    if (dateTab === 'month') return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    if (dateTab === 'custom') {
      if (fromDate) {
        const [fy, fm, fd] = fromDate.split('-').map(Number);
        const fromLocal = new Date(fy, fm - 1, fd, 0, 0, 0, 0);
        if (d < fromLocal) return false;
      }
      if (toDate) {
        const [ty, tm, td] = toDate.split('-').map(Number);
        const toLocal = new Date(ty, tm - 1, td, 23, 59, 59, 999);
        if (d > toLocal) return false;
      }
      return true;
    }
    return true;
  };

  const mergedRetailSales = useMemo(() => {
    const map = new Map<string, any>();
    for (const s of fetchedSales) map.set(s.id, s);
    for (const s of sales) if (!map.has(s.id)) map.set(s.id, s);
    return Array.from(map.values());
  }, [fetchedSales, sales]);

  const mergedPharmSales = useMemo(() => {
    const map = new Map<string, any>();
    for (const ps of fetchedPharmSales) map.set(ps.id, ps);
    for (const ps of pharmacySales || []) if (!map.has(ps.id)) map.set(ps.id, ps);
    return Array.from(map.values());
  }, [fetchedPharmSales, pharmacySales]);

  const mergedPayments = useMemo(() => {
    const map = new Map<string, any>();
    for (const p of fetchedPayments) map.set(p.id, p);
    for (const p of payments) if (!map.has(p.id)) map.set(p.id, p);
    return Array.from(map.values());
  }, [fetchedPayments, payments]);

  const mergedSaleItems = useMemo(() => {
    const map = new Map<string, any>();
    for (const si of fetchedSaleItems) map.set(si.id, si);
    for (const si of saleItems) if (!map.has(si.id)) map.set(si.id, si);
    return Array.from(map.values());
  }, [fetchedSaleItems, saleItems]);

  const mergedPharmSaleItems = useMemo(() => {
    const map = new Map<string, any>();
    for (const psi of fetchedPharmSaleItems) map.set(psi.id, psi);
    for (const psi of pharmacySaleItems || []) if (!map.has(psi.id)) map.set(psi.id, psi);
    return Array.from(map.values());
  }, [fetchedPharmSaleItems, pharmacySaleItems]);

  const unifiedSales = [
    ...mergedRetailSales,
    ...mergedPharmSales.map((ps: any) => ({
      id: ps.id,
      store_id: ps.store_id,
      receipt_no: ps.invoice_number,
      customer_id: ps.patient_id || null,
      patient_name: ps.patient_name || 'Walk-in Patient',
      staff_user_id: '',
      sale_type: ((ps.balance_amount || 0) > 0 ? 'credit' : (ps.payment_method || 'cash')) as any,
      subtotal: Number(ps.total_amount ?? ps.net_amount ?? 0),
      discount: Number(ps.discount_amount ?? 0),
      tax: 0,
      total: Number(ps.net_amount ?? ps.total_amount ?? 0),
      paid_amount: Number(ps.paid_amount ?? 0),
      outstanding_amount: Number(ps.balance_amount ?? 0),
      status: 'completed' as const,
      payment_account_id: ps.payment_account_id || null,
      sold_at: ps.created_at,
      created_at: ps.created_at,
      is_pharmacy_sale: true,
    })),
  ];

  const unifiedSaleItems = [
    ...mergedSaleItems,
    ...mergedPharmSaleItems.map((psi: any) => ({
      id: psi.id,
      sale_id: psi.pharmacy_sale_id,
      item_id: psi.medicine_id,
      item_name: psi.medicine_name || 'Medicine',
      unit_name: psi.unit_name || null,
      batch_number: psi.batch_number || null,
      expiry_date: psi.expiry_date || null,
      quantity: Number(psi.quantity || 1),
      cost_price: 0,
      sell_price: Number(psi.unit_price || 0),
      line_total: Number(psi.total_price ?? 0),
    })),
  ];

  const resolveSplitsAndMethod = (sale: any) => {
    const salePayments = mergedPayments.filter(p =>
      (p.sale_id === sale.id && p.payment_type === 'sale') ||
      (p.payment_type === 'pharmacy_sale' && p.reference === sale.receipt_no)
    );
    const salePayment = salePayments[0];
    const paymentSplits = Array.isArray(sale.payment_splits) && sale.payment_splits.length > 0
      ? sale.payment_splits
      : (salePayments.length > 1
          ? salePayments.map(p => ({
              payment_account_id: p.payment_account_id || null,
              account_name: (p.payment_account_id && paymentAccounts.find(pa => pa.id === p.payment_account_id)?.account_name) || p.method,
              method: p.method,
              amount: Number(p.amount),
            }))
          : []);
    const usedAccountId = sale.payment_account_id || salePayment?.payment_account_id;
    const paymentMethod = paymentSplits.length > 1
      ? paymentSplits.map((sp: any) => sp.account_name || sp.method).join(' + ')
      : (usedAccountId
          ? (paymentAccounts.find(p => p.id === usedAccountId)?.account_name || 'Card/Transfer')
          : (salePayment ? salePayment.method : sale.sale_type));
    return { paymentMethod, paymentSplits };
  };

  const getRowMeta = (sale: any) => {
    const items = unifiedSaleItems.filter(si => si.sale_id === sale.id);
    const customerName = sale.customer_id
      ? (customers.find(c => c.id === sale.customer_id)?.name || sale.patient_name)
      : sale.patient_name;
    const { paymentMethod, paymentSplits } = resolveSplitsAndMethod(sale);
    return { items, customerName, paymentMethod, paymentSplits };
  };

  const dayReceipts = unifiedSales
    .filter(s => {
      if (s.store_id !== activeStoreId) return false;
      if (!filterByDate(s.sold_at || s.created_at)) return false;
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      const { customerName, paymentMethod } = getRowMeta(s);
      return (
        String(s.receipt_no || '').toLowerCase().includes(q) ||
        String(customerName || 'walk-in').toLowerCase().includes(q) ||
        String(paymentMethod || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => new Date(b.sold_at || b.created_at).getTime() - new Date(a.sold_at || a.created_at).getTime());

  const revenueTitle =
    dateTab === 'today'
      ? "Today's Total Revenue"
      : dateTab === 'month'
        ? "This Month's Revenue"
        : dateTab === 'custom'
          ? 'Filtered Period Revenue'
          : 'Total Revenue';

  const summaryTitle =
    dateTab === 'today'
      ? `Summary for ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
      : dateTab === 'month'
        ? `Summary for ${new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`
        : dateTab === 'custom'
          ? `Summary (${fromDate || 'Start'} to ${toDate || 'Today'})`
          : 'Summary (All Time)';

  const getReceiptData = (saleId: string) => {
    const sale = unifiedSales.find(s => s.id === saleId) as any;
    const storeObj = currentStore || pageProps?.activeStore;
    if (!sale || !storeObj) return null;
    const items = unifiedSaleItems.filter(si => si.sale_id === sale.id);
    const customer = sale.customer_id
      ? customers.find(c => c.id === sale.customer_id) || (sale.patient_name ? ({ name: sale.patient_name } as any) : null)
      : (sale.patient_name ? ({ name: sale.patient_name } as any) : null);
    const { paymentMethod, paymentSplits } = resolveSplitsAndMethod(sale);
      
    return { sale, items, customer, store: storeObj, cashierName: user?.full_name || '', formatCurrency, paymentMethod, paymentSplits };
  };

  const handlePrint = (saleId: string, format: ReceiptFormat) => {
    const data = getReceiptData(saleId);
    if (!data) return;
    printReceipt(data, format);
    setShowFormatPicker(false);
    setSelectedSaleId(null);
    toast.success('Print dialog opened');
  };

  const handleQuickPrint = (saleId: string) => {
    const data = getReceiptData(saleId);
    if (!data) return;
    printReceipt(data, '80mm');
    toast.success('Print dialog opened');
  };

  const handleShare = async (saleId: string) => {
    const data = getReceiptData(saleId);
    if (!data) return;
    const result = await shareReceipt(data);
    if (result === 'downloaded') toast.success(`Receipt-${data.sale.receipt_no}.pdf downloaded — ready to share.`);
  };

  const openFormatPicker = (saleId: string) => {
    setSelectedSaleId(saleId);
    setShowFormatPicker(true);
  };

  const handleViewReceipt = async (sale: any) => {
    const data = getReceiptData(sale.id);
    const localItems = data?.items || [];
    setViewingReceipt({
      sale,
      items: localItems,
      customer: data?.customer || null,
      paymentMethod: data?.paymentMethod || sale.sale_type || 'Cash',
      paymentSplits: data?.paymentSplits || [],
      cashierName: user?.full_name || '',
      isLoadingItems: localItems.length === 0,
    });

    try {
      const res = await fetch(`/api/rest/v1/receipt-details/${encodeURIComponent(sale.id)}`, {
        headers: { 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'same-origin',
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && json?.sale) {
          setViewingReceipt((prev: any) => {
            if (!prev || prev.sale?.id !== sale.id) return prev;
            return {
              ...prev,
              sale: { ...prev.sale, ...json.sale },
              items: Array.isArray(json.items) && json.items.length > 0 ? json.items : prev.items,
              customer: json.customer || prev.customer,
              paymentMethod: json.paymentMethod || prev.paymentMethod,
              paymentSplits: json.paymentSplits || prev.paymentSplits,
              cashierName: json.cashierName || prev.cashierName,
              isLoadingItems: false,
            };
          });
          return;
        }
      }
    } catch {
      // keep local fallback
    }

    setViewingReceipt((prev: any) => (prev && prev.sale?.id === sale.id ? { ...prev, isLoadingItems: false } : prev));
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-background pb-12">
      <PageHeader 
        title="Receipt History" 
        rightAction={
          <div className="flex flex-col sm:flex-row items-end sm:items-center gap-4">
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="flex bg-muted/50 p-1 rounded-xl w-full sm:w-auto">
                {(['all', 'today', 'month', 'custom'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setDateTab(t)}
                    className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-sm font-semibold capitalize transition-all duration-200 ${
                      dateTab === t 
                        ? 'bg-background shadow-sm text-foreground' 
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                    }`}
                  >
                    {t === 'today' ? 'Today' : t === 'month' ? 'This Month' : t === 'all' ? 'All Time' : 'Custom'}
                  </button>
                ))}
              </div>

              {dateTab === 'custom' && (
                <div className="flex items-center gap-2">
                  <input 
                    type="date" 
                    value={fromDate}
                    onChange={e => setFromDate(e.target.value)}
                    className="px-3 py-2 bg-card border border-border rounded-lg text-sm focus:ring-2 focus:ring-primary/20 outline-none"
                  />
                  <span className="text-muted-foreground text-sm">to</span>
                  <input 
                    type="date" 
                    value={toDate}
                    onChange={e => setToDate(e.target.value)}
                    className="px-3 py-2 bg-card border border-border rounded-lg text-sm focus:ring-2 focus:ring-primary/20 outline-none"
                  />
                </div>
              )}
            </div>
          </div>
        }
      />
      
      <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto w-full">
        {/* Search Bar */}
        <div className="relative max-w-md">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by receipt #, customer, or payment method..."
            className="w-full pl-11 pr-10 py-3 bg-card border border-border rounded-2xl text-sm font-medium text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 shadow-sm"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {dayReceipts.length === 0 ? (
          <div className="bg-card rounded-3xl border border-border p-16 text-center shadow-sm">
            <div className="w-20 h-20 bg-muted/50 rounded-full flex items-center justify-center mx-auto mb-6">
               <Receipt size={36} className="text-muted-foreground/50" />
            </div>
            <h3 className="text-xl font-black text-foreground mb-2 capitalize">No receipts found</h3>
            <p className="text-sm font-medium text-muted-foreground">
              {dateTab === 'today'
                ? `There are no recorded sales for today (${new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}).`
                : dateTab === 'month'
                  ? `There are no recorded sales for ${new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}.`
                  : dateTab === 'custom'
                    ? 'There are no recorded sales within the selected custom date range.'
                    : 'There are no recorded sales matching your filter.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-4 gap-6 xl:gap-8">
            
            {/* Main Content Area */}
            <div className="xl:col-span-3 space-y-6">
              <div className="hidden md:block bg-card rounded-3xl border border-border shadow-sm overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border/50 bg-muted/10">
                      <th className="px-6 py-5 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest">Receipt #</th>
                      <th className="px-6 py-5 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest">Customer</th>
                      <th className="px-6 py-5 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest text-center">Payment</th>
                      <th className="px-6 py-5 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest text-center">Status</th>
                      <th className="px-6 py-5 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest text-right">Total</th>
                      <th className="px-6 py-5 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {dayReceipts.map(sale => {
                      const { items, customerName, paymentMethod } = getRowMeta(sale);

                      return (
                        <tr key={sale.id} className="hover:bg-muted/30 transition-colors group">
                          <td className="px-6 py-5">
                            <div className="flex flex-col">
                               <span className="font-bold text-sm text-foreground group-hover:text-primary transition-colors">{sale.receipt_no}</span>
                               <span className="text-xs font-medium text-muted-foreground mt-0.5">
                                 {items.length} items • {new Date(sale.sold_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} • {new Date(sale.sold_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                               </span>
                            </div>
                          </td>
                          <td className="px-6 py-5 text-sm font-bold text-foreground">
                            {customerName || <span className="text-muted-foreground font-medium italic">Walk-in Customer</span>}
                          </td>
                          <td className="px-6 py-5 text-center">
                            <span className={`inline-flex items-center gap-1 text-[10px]  font-bold capitalize tracking-widest px-2.5 py-1 rounded-lg border ${
                              !sale.payment_account_id && sale.sale_type === 'cash' ? 'bg-primary/10 text-primary border-primary/20' :
                              sale.sale_type === 'credit' ? 'bg-warning/10 text-warning border-warning/20' :
                              'bg-blue-500/10 text-blue-500 border-blue-500/20'
                            }`}>
                              {paymentMethod}
                            </span>
                          </td>
                          <td className="px-6 py-5 text-center">
                            {sale.status === 'completed' ? (
                               <span className="inline-flex items-center gap-1 text-[10px]  font-bold capitalize tracking-widest px-2.5 py-1 rounded-lg border bg-success/10 text-success border-success/20">
                                  <CheckCircle2 size={10} /> Completed
                               </span>
                            ) : (
                               <span className="inline-flex items-center gap-1 text-[10px]  font-bold capitalize tracking-widest px-2.5 py-1 rounded-lg border bg-destructive/10 text-destructive border-destructive/20">
                                  <RotateCcw size={10} /> Returned
                               </span>
                            )}
                          </td>
                          <td className="px-6 py-5 text-sm font-black text-foreground text-right">
                            {formatCurrency(sale.total)}
                          </td>
                          <td className="px-6 py-5 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button onClick={() => handleViewReceipt(sale)} title="View Receipt Details"
                                className="w-10 h-10 flex items-center justify-center rounded-xl bg-muted text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors">
                                <Eye size={16} />
                              </button>
                              <button onClick={() => handleQuickPrint(sale.id)} title="Quick Print (80mm)"
                                className="w-10 h-10 flex items-center justify-center rounded-xl bg-muted text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors">
                                <Printer size={16} />
                              </button>
                              <button onClick={() => openFormatPicker(sale.id)} title="Print Options"
                                className="w-10 h-10 flex items-center justify-center rounded-xl bg-muted text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors">
                                <FileText size={16} />
                              </button>
                              <button onClick={() => handleShare(sale.id)} title="Share Receipt"
                                className="w-10 h-10 flex items-center justify-center rounded-xl bg-muted text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors">
                                <Share2 size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden space-y-4">
                 {dayReceipts.map(sale => {
                    const { items, customerName, paymentMethod } = getRowMeta(sale);

                    return (
                       <div key={sale.id} className="bg-card rounded-2xl border border-border p-5 shadow-sm">
                          <div className="flex justify-between items-start mb-4">
                             <div>
                                <span className="font-bold text-foreground text-sm block mb-1">{sale.receipt_no}</span>
                                <span className="text-xs font-medium text-muted-foreground">
                                  {items.length} items • {new Date(sale.sold_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} • {new Date(sale.sold_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                             </div>
                             <span className="font-black text-foreground">{formatCurrency(sale.total)}</span>
                          </div>
                          
                          <div className="bg-muted/20 border border-border/50 rounded-xl p-4 space-y-3 mb-4">
                             <div className="flex justify-between items-center">
                                <span className="text-[10px] font-bold text-muted-foreground  capitalize tracking-widest">Customer</span>
                                <span className="text-xs font-bold text-foreground">{customerName || 'Walk-in'}</span>
                             </div>
                             <div className="flex justify-between items-center pt-2 border-t border-border/50">
                                <span className="text-[10px] font-bold text-muted-foreground  capitalize tracking-widest">Payment</span>
                                <span className={`text-[10px]  font-bold capitalize tracking-widest px-2.5 py-1 rounded-lg border ${
                                  !sale.payment_account_id && sale.sale_type === 'cash' ? 'bg-primary/10 text-primary border-primary/20' : 
                                  sale.sale_type === 'credit' ? 'bg-warning/10 text-warning border-warning/20' : 
                                  'bg-blue-500/10 text-blue-500 border-blue-500/20'
                                }`}>
                                   {paymentMethod}
                                </span>
                             </div>
                             <div className="flex justify-between items-center pt-2 border-t border-border/50">
                                <span className="text-[10px] font-bold text-muted-foreground  capitalize tracking-widest">Status</span>
                                <span className={`text-[10px]  font-bold capitalize tracking-widest px-2.5 py-1 rounded-lg border ${sale.status === 'completed' ? 'bg-success/10 text-success border-success/20' : 'bg-destructive/10 text-destructive border-destructive/20'}`}>
                                   {sale.status}
                                </span>
                             </div>
                          </div>

                          <div className="flex gap-2">
                             <button onClick={() => handleViewReceipt(sale)} className="flex-1 py-2.5 rounded-xl bg-muted text-foreground hover:bg-accent text-xs font-bold flex items-center justify-center gap-1.5 transition-colors">
                                <Eye size={14} /> View
                             </button>
                             <button onClick={() => openFormatPicker(sale.id)} className="flex-1 py-2.5 rounded-xl bg-muted text-foreground hover:bg-accent text-xs font-bold flex items-center justify-center gap-1.5 transition-colors">
                                <FileText size={14} /> Options
                             </button>
                             <button onClick={() => handleShare(sale.id)} className="w-10 h-10 shrink-0 rounded-xl bg-muted text-foreground hover:bg-accent flex items-center justify-center transition-colors">
                                <Share2 size={14} />
                             </button>
                          </div>
                       </div>
                    );
                 })}
              </div>
            </div>

            {/* Side Panel: Summary */}
            <div className="xl:col-span-1">
              <div className="bg-card border border-border rounded-3xl p-6 sm:p-8 xl:sticky xl:top-6 shadow-sm space-y-8">
                
                <div className="text-center p-6 bg-primary/5 rounded-2xl border border-primary/10 relative overflow-hidden">
                  <div className="absolute top-0 right-0 p-4 opacity-5 pointer-events-none">
                     <TrendingUp size={64} />
                  </div>
                  <p className="text-[11px] font-bold text-primary  capitalize tracking-widest mb-2 relative z-10">{revenueTitle}</p>
                  <p className="text-3xl font-black text-foreground relative z-10">
                    {formatCurrency(dayReceipts.filter(s => s.status !== 'returned').reduce((sum, s) => sum + s.total, 0))}
                  </p>
                </div>

                <div>
                  <h4 className="font-bold text-foreground mb-4 text-[11px]  capitalize tracking-widest flex items-center gap-2">
                     <Box size={14} className="text-muted-foreground" />
                     {summaryTitle}
                  </h4>
                  <div className="space-y-4">
                    <div className="flex justify-between items-center p-3 rounded-xl hover:bg-muted/30 transition-colors">
                      <span className="text-sm font-medium text-muted-foreground">Total Receipts</span>
                      <span className="font-black text-foreground">{dayReceipts.length}</span>
                    </div>
                    <div className="flex justify-between items-center p-3 rounded-xl bg-success/5 border border-success/10">
                      <span className="text-sm font-medium text-success/80 flex items-center gap-1.5"><CheckCircle2 size={14}/> Completed</span>
                      <span className="font-black text-success">{dayReceipts.filter(s => s.status === 'completed').length}</span>
                    </div>
                    <div className="flex justify-between items-center p-3 rounded-xl bg-destructive/5 border border-destructive/10">
                      <span className="text-sm font-medium text-destructive/80 flex items-center gap-1.5"><RotateCcw size={14}/> Returned</span>
                      <span className="font-black text-destructive">{dayReceipts.filter(s => s.status === 'returned').length}</span>
                    </div>
                  </div>
                </div>

              </div>
            </div>

          </div>
        )}
      </div>

      {/* Format Picker Modal */}
      {showFormatPicker && selectedSaleId && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-card rounded-2xl sm:rounded-3xl shadow-2xl border border-border overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center px-6 py-5 border-b border-border bg-muted/10">
              <h3 className="text-lg font-bold text-foreground flex items-center gap-2 capitalize">
                 <Printer size={18} className="text-primary" /> Print Options
              </h3>
              <button 
                onClick={() => { setShowFormatPicker(false); setSelectedSaleId(null); }}
                className="w-8 h-8 rounded-full bg-background border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
              >
                <X size={16} />
              </button>
            </div>
            
            <div className="p-6 sm:p-8 space-y-4">
              <button 
                onClick={() => handlePrint(selectedSaleId, '58mm')}
                className="w-full flex items-center gap-4 p-4 rounded-2xl border border-border hover:border-primary focus:border-primary focus:ring-4 focus:ring-primary/10 hover:bg-primary/5 transition-all text-left group bg-background shadow-sm"
              >
                <div className="w-12 h-12 rounded-xl bg-muted group-hover:bg-primary/10 flex items-center justify-center shrink-0 transition-colors">
                  <Printer size={20} className="text-muted-foreground group-hover:text-primary transition-colors" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-bold text-foreground group-hover:text-primary transition-colors">58mm Thermal</p>
                  <p className="text-xs font-medium text-muted-foreground mt-0.5">Compact receipt for small printers</p>
                </div>
                <ArrowUpRight size={16} className="text-muted-foreground opacity-0 group-hover:opacity-100 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 transition-all" />
              </button>

              <button 
                onClick={() => handlePrint(selectedSaleId, '80mm')}
                className="w-full flex items-center gap-4 p-4 rounded-2xl border border-border hover:border-primary focus:border-primary focus:ring-4 focus:ring-primary/10 hover:bg-primary/5 transition-all text-left group bg-background shadow-sm"
              >
                <div className="w-12 h-12 rounded-xl bg-muted group-hover:bg-primary/10 flex items-center justify-center shrink-0 transition-colors">
                  <Printer size={20} className="text-muted-foreground group-hover:text-primary transition-colors" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-bold text-foreground group-hover:text-primary transition-colors">80mm Thermal</p>
                  <p className="text-xs font-medium text-muted-foreground mt-0.5">Standard thermal receipt format</p>
                </div>
                <ArrowUpRight size={16} className="text-muted-foreground opacity-0 group-hover:opacity-100 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 transition-all" />
              </button>

              <button 
                onClick={() => handlePrint(selectedSaleId, 'a4')}
                className="w-full flex items-center gap-4 p-4 rounded-2xl border border-border hover:border-primary focus:border-primary focus:ring-4 focus:ring-primary/10 hover:bg-primary/5 transition-all text-left group bg-background shadow-sm"
              >
                <div className="w-12 h-12 rounded-xl bg-muted group-hover:bg-primary/10 flex items-center justify-center shrink-0 transition-colors">
                  <Download size={20} className="text-muted-foreground group-hover:text-primary transition-colors" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-bold text-foreground group-hover:text-primary transition-colors">A4 Invoice / PDF</p>
                  <p className="text-xs font-medium text-muted-foreground mt-0.5">Full-page invoice for standard printers</p>
                </div>
                <ArrowUpRight size={16} className="text-muted-foreground opacity-0 group-hover:opacity-100 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 transition-all" />
              </button>
            </div>
            
            <div className="p-4 sm:p-6 pt-0">
              <button 
                onClick={() => { setShowFormatPicker(false); setSelectedSaleId(null); }}
                className="w-full py-4 rounded-xl bg-muted text-foreground text-sm font-bold hover:bg-accent transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {viewingReceipt && (
        <UnifiedReceiptModal
          open={Boolean(viewingReceipt)}
          onClose={() => setViewingReceipt(null)}
          sale={viewingReceipt.sale}
          items={viewingReceipt.items || []}
          customer={viewingReceipt.customer || null}
          store={currentStore || pageProps?.activeStore}
          cashierName={viewingReceipt.cashierName || user?.full_name || ''}
          formatCurrency={formatCurrency}
          paymentMethod={viewingReceipt.paymentMethod}
          paymentSplits={viewingReceipt.paymentSplits}
          isLoadingItems={Boolean(viewingReceipt.isLoadingItems)}
        />
      )}
    </div>
  );
}
