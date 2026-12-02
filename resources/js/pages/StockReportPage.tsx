import { useEffect, useState } from 'react';
import { useApp } from '@/context/AppContext';
import PageHeader from '@/components/PageHeader';
import { accountingFetch, getTodayIso } from '@/lib/accountingApi';
import { Calendar, PackageOpen, LayoutGrid, AlertCircle, ArrowDown, ArrowUp, RefreshCw, ClipboardCheck, TrendingDown } from 'lucide-react';
import { toast } from 'sonner';

interface StockReportItem {
  id: string;
  name: string;
  item_code?: string | null;
  quantity: number;
  cost_price: number;
  sell_price: number;
  low_stock_threshold?: number;
}

export default function StockReportPage() {
  const { items, currentStore, formatCurrency, loadStoreData } = useApp();
  const todayStr = getTodayIso();
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [reportTab, setReportTab] = useState<'valuation' | 'dead_stock' | 'reconciliation' | 'restock'>('valuation');
  const [deadDays, setDeadDays] = useState<30 | 60 | 90>(30);
  const [valuationData, setValuationData] = useState<{ summary: any; items: any[] } | null>(null);
  const [reconciliations, setReconciliations] = useState<any[]>([]);
  const [reconItemId, setReconItemId] = useState('');
  const [reconCounted, setReconCounted] = useState('');
  const [reconReason, setReconReason] = useState('Count Correction');
  const [reconNotes, setReconNotes] = useState('');
  const [isSavingRecon, setIsSavingRecon] = useState(false);
  const [loading, setLoading] = useState(false);
  const [historicalReport, setHistoricalReport] = useState<{
    date: string;
    is_historical: boolean;
    movements_reversed_count: number;
    total_inventory_cost: number;
    total_inventory_value: number;
    total_potential_profit: number;
    items: StockReportItem[];
  } | null>(null);

  const isHistoricalDate = selectedDate < todayStr;

  useEffect(() => {
    if (!currentStore?.id || !isHistoricalDate) {
      setHistoricalReport(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    accountingFetch<any>(
      `/api/stock-report?store_id=${encodeURIComponent(currentStore.id)}&date=${encodeURIComponent(selectedDate)}`
    )
      .then((res) => {
        if (!cancelled) {
          setHistoricalReport(res);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHistoricalReport(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentStore?.id, selectedDate, isHistoricalDate]);

  useEffect(() => {
    if (!currentStore?.id) return;
    if (reportTab === 'dead_stock' || reportTab === 'valuation') {
      accountingFetch<any>(`/api/rest/v1/inventory-valuation?store_id=${encodeURIComponent(currentStore.id)}`)
        .then(res => { if (res?.success) setValuationData({ summary: res.summary, items: res.items || [] }); })
        .catch(() => {});
    }
    if (reportTab === 'reconciliation') {
      accountingFetch<any>(`/api/rest/v1/item-reconciliations?store_id=${encodeURIComponent(currentStore.id)}`)
        .then(res => { if (res?.success) setReconciliations(res.reconciliations || []); })
        .catch(() => {});
    }
  }, [currentStore?.id, reportTab]);

  const handleSaveReconciliation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStore?.id || !reconItemId || reconCounted === '' || isSavingRecon) return;
    setIsSavingRecon(true);
    try {
      const csrf = document.cookie.split('; ').find(r => r.startsWith('XSRF-TOKEN='))?.split('=')[1];
      const res = await fetch('/api/rest/v1/item-reconciliations', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(csrf ? { 'X-XSRF-TOKEN': decodeURIComponent(csrf) } : {}),
        },
        body: JSON.stringify({
          store_id: currentStore.id,
          item_id: reconItemId,
          counted_quantity: Number(reconCounted),
          reason: reconReason,
          notes: reconNotes.trim() || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.reconciliation) {
        throw new Error(json?.error || json?.message || 'Failed to save reconciliation');
      }
      toast.success('Stock reconciliation saved & inventory adjusted');
      setReconciliations(prev => [json.reconciliation, ...prev]);
      setReconCounted('');
      setReconNotes('');
      await loadStoreData?.(currentStore.id);
    } catch (err: any) {
      toast.error(err.message || 'Failed to save reconciliation');
    } finally {
      setIsSavingRecon(false);
    }
  };

  // Live today's calculation remains completely unchanged
  const liveStoreItems = items.filter(i => i.store_id === currentStore?.id && i.type === 'product' && i.is_active);
  const liveTotalCost = liveStoreItems.reduce((s, i) => s + i.quantity * i.cost_price, 0);
  const liveTotalValue = liveStoreItems.reduce((s, i) => s + i.quantity * i.sell_price, 0);

  const displayItems: StockReportItem[] =
    isHistoricalDate && historicalReport ? historicalReport.items : liveStoreItems;
  const totalInventoryCost =
    isHistoricalDate && historicalReport ? historicalReport.total_inventory_cost : liveTotalCost;
  const totalInventoryValue =
    isHistoricalDate && historicalReport ? historicalReport.total_inventory_value : liveTotalValue;
  const totalPotentialProfit = totalInventoryValue - totalInventoryCost;

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-background pb-12">
      <PageHeader 
        title="Stock Report" 
        rightAction={
          <div className="flex items-center gap-2 bg-card border border-border rounded-xl px-4 py-2 shadow-sm focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary transition-all">
            <Calendar size={18} className="text-primary" />
            <input 
              type="date" 
              max={todayStr}
              value={selectedDate} 
              onChange={e => e.target.value && setSelectedDate(e.target.value)}
              className="bg-transparent border-none text-sm font-bold text-foreground focus:outline-none focus:ring-0 w-32 cursor-pointer" 
            />
          </div>
        }
      />
      
      <div className="p-4 sm:p-6 md:px-8 space-y-8 max-w-7xl mx-auto w-full">
        
        {/* Top Summaries */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-card rounded-3xl p-8 border border-border shadow-sm flex flex-col justify-center items-center text-center col-span-1 md:col-span-2 relative overflow-hidden">
             <div className="absolute top-0 w-full h-2 bg-primary"></div>
             <p className="text-sm font-bold text-muted-foreground capitalize tracking-widest mb-3">
               {isHistoricalDate ? `Inventory Cost As Of ${selectedDate}` : 'Total Inventory Cost'}
             </p>
             <p className="text-5xl md:text-6xl font-black text-primary tracking-tighter">
               {loading ? '...' : formatCurrency(totalInventoryCost)}
             </p>
             <div className="mt-6 px-4 py-1.5 rounded-full bg-primary/10 text-primary text-xs font-bold capitalize tracking-wider flex items-center gap-2">
               {loading ? <RefreshCw size={14} className="animate-spin" /> : <PackageOpen size={14} />}
               {displayItems.length} Products in Stock
             </div>
          </div>
          
          <div className="flex flex-col gap-6">
             <div className="bg-card rounded-2xl p-6 border border-border shadow-sm flex-1 flex flex-col justify-center">
               <div className="flex items-center gap-3 mb-2">
                 <div className="w-8 h-8 rounded-lg bg-info/10 flex items-center justify-center text-info">
                   <ArrowUp size={16} />
                 </div>
                 <p className="text-xs font-bold text-muted-foreground capitalize tracking-wider">Retail Value</p>
               </div>
               <p className="text-2xl font-black text-foreground">{loading ? '...' : formatCurrency(totalInventoryValue)}</p>
             </div>
             <div className="bg-card rounded-2xl p-6 border border-border shadow-sm flex-1 flex flex-col justify-center">
               <div className="flex items-center gap-3 mb-2">
                 <div className="w-8 h-8 rounded-lg bg-success/10 flex items-center justify-center text-success">
                   <ArrowDown size={16} />
                 </div>
                 <p className="text-xs font-bold text-muted-foreground capitalize tracking-wider">Potential Profit</p>
               </div>
               <p className="text-2xl font-black text-success">{loading ? '...' : formatCurrency(totalPotentialProfit)}</p>
             </div>
          </div>
        </div>

        {/* Status Banner */}
        <div className="bg-primary/5 border border-primary/20 rounded-2xl p-4 flex items-start gap-3">
          <AlertCircle size={18} className="text-primary shrink-0 mt-0.5" />
          <p className="text-sm text-foreground/80 font-medium">
            {isHistoricalDate
              ? `Historical Stock Valuation as of end of day ${selectedDate} (reconstructed from sales, returns, purchases, and stock transfers after ${selectedDate}).`
              : `This report reflects your live inventory valuation as of today (${todayStr}). Select a past date above to inspect historical stock levels.`}
          </p>
        </div>

        {/* Data */}
        {loading ? (
          <div className="bg-card rounded-3xl border border-border p-16 text-center shadow-sm">
            <RefreshCw size={28} className="mx-auto text-primary animate-spin mb-3" />
            <p className="text-sm font-bold text-muted-foreground">Reconstructing stock valuation as of {selectedDate}...</p>
          </div>
        ) : displayItems.length === 0 ? (
           <div className="bg-card rounded-3xl border border-border p-16 text-center shadow-sm flex flex-col items-center">
             <div className="w-24 h-24 rounded-full bg-muted/50 flex items-center justify-center mb-6">
               <LayoutGrid size={40} className="text-muted-foreground/50" />
             </div>
             <h3 className="text-xl font-bold text-foreground mb-2 capitalize">No products found</h3>
             <p className="text-muted-foreground">
               {isHistoricalDate
                 ? `No active products were in inventory as of ${selectedDate}.`
                 : 'Your store has no active products in inventory.'}
             </p>
           </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border/50 bg-muted/10">
                    <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Item Details</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-right">Quantity</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-right">Unit Cost</th>
                    <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-right">Total Cost Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {displayItems.map((item) => (
                    <tr key={item.id} className="hover:bg-muted/30 transition-colors group">
                      <td className="px-6 py-4">
                        <div className="flex flex-col">
                           <span className="font-bold text-foreground text-sm">{item.name}</span>
                           <span className="text-xs font-mono text-muted-foreground mt-0.5">{item.item_code || '—'}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-sm font-bold ${item.quantity <= (item.low_stock_threshold || 5) ? 'bg-destructive/10 text-destructive' : 'bg-muted text-foreground'}`}>
                          {item.quantity}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm font-medium text-muted-foreground text-right">
                        {formatCurrency(item.cost_price)}
                      </td>
                      <td className="px-6 py-4 text-sm font-bold text-foreground text-right">
                        {formatCurrency(item.quantity * item.cost_price)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacking Cards */}
            <div className="md:hidden space-y-4">
              {displayItems.map((item) => (
                <div key={item.id} className="bg-card rounded-2xl border border-border p-5 shadow-sm flex flex-col gap-4">
                   <div className="flex justify-between items-start">
                     <div>
                        <h4 className="font-bold text-foreground text-base leading-tight capitalize">{item.name}</h4>
                        <span className="text-xs font-mono text-muted-foreground mt-1 inline-block">{item.item_code || '—'}</span>
                     </div>
                     <span className={`inline-flex items-center px-3 py-1 rounded-lg text-sm font-bold ${item.quantity <= (item.low_stock_threshold || 5) ? 'bg-destructive/10 text-destructive' : 'bg-muted text-foreground'}`}>
                        {item.quantity} in stock
                     </span>
                   </div>
                   <div className="pt-4 border-t border-border/50 grid grid-cols-2 gap-4">
                      <div>
                         <p className="text-[10px] font-bold text-muted-foreground capitalize tracking-widest mb-1">Unit Cost</p>
                         <p className="font-medium text-sm text-foreground">{formatCurrency(item.cost_price)}</p>
                      </div>
                      <div className="text-right">
                         <p className="text-[10px] font-bold text-muted-foreground capitalize tracking-widest mb-1">Total Value</p>
                         <p className="font-bold text-sm text-primary">{formatCurrency(item.quantity * item.cost_price)}</p>
                      </div>
                   </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Section Switcher: Valuation / Dead-Stock / Physical Stock Reconciliation */}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          {([
            { id: 'valuation' as const, label: 'Valuation & As-Of', icon: LayoutGrid },
            { id: 'dead_stock' as const, label: 'Slow-Moving / Dead-Stock', icon: TrendingDown },
            { id: 'restock' as const, label: 'Restock Suggestions', icon: ArrowUp },
            { id: 'reconciliation' as const, label: 'Physical Stock Reconciliation', icon: ClipboardCheck },
          ]).map(t => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setReportTab(t.id)}
                className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all ${
                  reportTab === t.id
                    ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                    : 'bg-card text-muted-foreground border-border hover:text-foreground'
                }`}
              >
                <Icon size={14} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {reportTab === 'restock' && (() => {
          const restockItems = liveStoreItems
            .filter(i => Number(i.quantity) <= Math.max(1, Number(i.low_stock_threshold || 5)) * 1.5)
            .map(i => {
              const threshold = Math.max(1, Number(i.low_stock_threshold || 5));
              const targetQty = Math.ceil(threshold * 2);
              const suggestedBase = Math.max(1, Number((targetQty - Number(i.quantity)).toFixed(3)));
              const factor = i.wholesale_unit && Number(i.conversion_factor || 1) > 1 ? Number(i.conversion_factor) : 1;
              const suggestedPacks = factor > 1 ? Math.ceil(suggestedBase / factor) : null;
              const estCost = Number((suggestedBase * Number(i.cost_price || 0)).toFixed(2));
              const urgency = Number(i.quantity) <= 0 ? 0 : Number(i.quantity) <= threshold ? 1 : 2;
              return { item: i, threshold, suggestedBase, suggestedPacks, estCost, urgency };
            })
            .sort((a, b) => a.urgency - b.urgency || a.item.quantity - b.item.quantity);

          return (
            <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-border/50 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-foreground">Suggested Restock List ({restockItems.length})</h3>
                  <p className="text-xs text-muted-foreground">Items at or approaching reorder threshold for the active store.</p>
                </div>
                <span className="text-xs font-bold text-primary">
                  Est. Restock Total: {formatCurrency(restockItems.reduce((s, r) => s + r.estCost, 0))}
                </span>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border/50 bg-muted/10">
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase">Item</th>
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase text-right">Current</th>
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase text-right">Reorder Level</th>
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase text-right">Suggested Order</th>
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase text-right">Est. Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {restockItems.map(({ item, threshold, suggestedBase, suggestedPacks, estCost, urgency }) => (
                    <tr key={item.id} className="hover:bg-muted/20">
                      <td className="px-5 py-3">
                        <span className="font-bold text-foreground">{item.name}</span>
                        <span className={`ml-2 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                          urgency === 0 ? 'bg-destructive/15 text-destructive' : urgency === 1 ? 'bg-amber-500/15 text-amber-600' : 'bg-primary/10 text-primary'
                        }`}>
                          {urgency === 0 ? 'Out of Stock' : urgency === 1 ? 'Low Stock' : 'Approaching'}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right font-semibold">{item.quantity} {item.base_unit || 'Piece'}</td>
                      <td className="px-5 py-3 text-right text-muted-foreground">{threshold}</td>
                      <td className="px-5 py-3 text-right font-bold text-primary">
                        {suggestedBase} {item.base_unit || 'Piece'}
                        {suggestedPacks ? ` (${suggestedPacks} ${item.wholesale_unit})` : ''}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold">{formatCurrency(estCost)}</td>
                    </tr>
                  ))}
                  {restockItems.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">All products are well-stocked above reorder thresholds.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          );
        })()}

        {reportTab === 'dead_stock' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-4 rounded-2xl border border-border shadow-sm">
              <div>
                <h3 className="text-sm font-black text-foreground">Wholesale &amp; Retail Valuation + Dead-Stock Watch</h3>
                <p className="text-xs text-muted-foreground">
                  Wholesale Value: <strong className="text-foreground">{formatCurrency(valuationData?.summary?.total_wholesale_value ?? totalInventoryValue)}</strong> · Retail Value: <strong className="text-foreground">{formatCurrency(valuationData?.summary?.total_retail_value ?? totalInventoryValue)}</strong> · Projected Profit: <strong className="text-emerald-600">{formatCurrency(valuationData?.summary?.projected_profit ?? totalPotentialProfit)}</strong>
                </p>
              </div>
              <div className="flex items-center gap-1 bg-muted/40 p-1 rounded-xl border border-border/60">
                {([30, 60, 90] as const).map(d => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDeadDays(d)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                      deadDays === d ? 'bg-primary text-primary-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {d}+ Days No Sales
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border/50 bg-muted/10">
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase">Item</th>
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase text-right">Stock (Base)</th>
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase text-right">Cost Value</th>
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase text-right">Retail Value</th>
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase text-right">Days No Sale</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {(valuationData?.items || []).filter(r => r.quantity > 0 && r.days_without_sale >= deadDays).map((r: any) => (
                    <tr key={r.id} className="hover:bg-muted/20">
                      <td className="px-5 py-3 font-bold text-foreground">{r.name}</td>
                      <td className="px-5 py-3 text-right">{r.quantity} {r.base_unit}</td>
                      <td className="px-5 py-3 text-right">{formatCurrency(r.cost_value)}</td>
                      <td className="px-5 py-3 text-right font-semibold">{formatCurrency(r.retail_value)}</td>
                      <td className="px-5 py-3 text-right">
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 font-bold">
                          {r.never_sold ? `Never sold (${r.days_without_sale}d)` : `${r.days_without_sale}d`}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {(valuationData?.items || []).filter(r => r.quantity > 0 && r.days_without_sale >= deadDays).length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">No dead-stock items with {deadDays}+ days without sales.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {reportTab === 'reconciliation' && (
          <div className="space-y-6">
            <form onSubmit={handleSaveReconciliation} className="bg-card p-5 rounded-2xl border border-border shadow-sm grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-muted-foreground uppercase mb-1">Item (Base Units)</label>
                <select
                  value={reconItemId}
                  onChange={e => {
                    setReconItemId(e.target.value);
                    const found = liveStoreItems.find(x => x.id === e.target.value);
                    if (found) setReconCounted(String(found.quantity));
                  }}
                  required
                  className="w-full h-10 px-3 rounded-xl border border-input bg-background text-xs font-semibold"
                >
                  <option value="">Select product...</option>
                  {liveStoreItems.map(it => (
                    <option key={it.id} value={it.id}>{it.name} (System: {it.quantity} {it.base_unit || 'Piece'})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-muted-foreground uppercase mb-1">Counted Qty</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={reconCounted}
                  onChange={e => setReconCounted(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-input bg-background text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-muted-foreground uppercase mb-1">Reason</label>
                <select
                  value={reconReason}
                  onChange={e => setReconReason(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-input bg-background text-xs font-semibold"
                >
                  <option value="Count Correction">Count Correction</option>
                  <option value="Damaged">Damaged</option>
                  <option value="Lost / Shrinkage">Lost / Shrinkage</option>
                  <option value="Expired">Expired</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={isSavingRecon}
                className="h-10 px-4 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:opacity-90 disabled:opacity-50"
              >
                {isSavingRecon ? 'Saving...' : 'Post Adjustment'}
              </button>
              <div className="sm:col-span-5">
                <input
                  value={reconNotes}
                  onChange={e => setReconNotes(e.target.value)}
                  placeholder="Optional audit notes..."
                  className="w-full h-9 px-3 rounded-xl border border-input bg-background text-xs"
                />
              </div>
            </form>

            <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border/50 bg-muted/10">
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase">Date</th>
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase">Item</th>
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase text-right">System</th>
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase text-right">Counted</th>
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase text-right">Variance</th>
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase text-right">Value Impact</th>
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase">Reason</th>
                    <th className="px-5 py-3 font-bold text-muted-foreground uppercase">By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {reconciliations.map((r: any) => (
                    <tr key={r.id} className="hover:bg-muted/20">
                      <td className="px-5 py-3 text-muted-foreground">{new Date(r.created_at).toLocaleDateString()}</td>
                      <td className="px-5 py-3 font-bold text-foreground">{r.item_name}</td>
                      <td className="px-5 py-3 text-right">{r.system_quantity}</td>
                      <td className="px-5 py-3 text-right font-semibold">{r.counted_quantity}</td>
                      <td className={`px-5 py-3 text-right font-bold ${Number(r.variance) < 0 ? 'text-destructive' : Number(r.variance) > 0 ? 'text-emerald-600' : 'text-muted-foreground'}`}>
                        {Number(r.variance) > 0 ? `+${r.variance}` : r.variance}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold">{formatCurrency(Number(r.value_delta || 0))}</td>
                      <td className="px-5 py-3">{r.reason}</td>
                      <td className="px-5 py-3 text-muted-foreground">{r.adjusted_by || 'Staff'}</td>
                    </tr>
                  ))}
                  {reconciliations.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-5 py-10 text-center text-muted-foreground">No stock reconciliations recorded yet.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
