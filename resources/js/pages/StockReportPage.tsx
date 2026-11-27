import { useEffect, useState } from 'react';
import { useApp } from '@/context/AppContext';
import PageHeader from '@/components/PageHeader';
import { accountingFetch, getTodayIso } from '@/lib/accountingApi';
import { Calendar, PackageOpen, LayoutGrid, AlertCircle, ArrowDown, ArrowUp, RefreshCw } from 'lucide-react';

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
  const { items, currentStore, formatCurrency } = useApp();
  const todayStr = getTodayIso();
  const [selectedDate, setSelectedDate] = useState(todayStr);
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
      </div>
    </div>
  );
}
