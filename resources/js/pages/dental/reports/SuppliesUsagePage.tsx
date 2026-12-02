import { useMemo, useState } from 'react';
import { DentalReportShell, useDentalReportsData } from '@/components/dental/DentalReportShell';
import { useApp } from '@/context/AppContext';
import { Search, AlertTriangle } from 'lucide-react';

export default function SuppliesUsagePage() {
  const { formatCurrency } = useApp();
  const { data, loading, reload } = useDentalReportsData();
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const usageRows = data?.supplies_usage || [];
  const stockItems = data?.dental_items || [];
  const lowStockCount = data?.low_stock_items?.length || 0;

  const filteredUsage = useMemo(() => {
    const q = search.trim().toLowerCase();
    return usageRows.filter((r) => !q || r.name.toLowerCase().includes(q));
  }, [usageRows, search]);

  const filteredStock = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockItems.filter((item) => {
      const matchesQ =
        !q ||
        item.name.toLowerCase().includes(q) ||
        (item.code || '').toLowerCase().includes(q) ||
        (item.category || '').toLowerCase().includes(q);
      const isLow = Number(item.stock_quantity) <= Number(item.reorder_level);
      return matchesQ && (!lowStockOnly || isLow);
    });
  }, [stockItems, search, lowStockOnly]);

  const totalQtyUsed = filteredUsage.reduce((s, r) => s + r.qty_used, 0);
  const totalUsageVal = filteredUsage.reduce((s, r) => s + r.revenue, 0);

  return (
    <DentalReportShell
      title="Dental Supplies Usage & Stock Alerts"
      subtitle="Consumables billed during treatments alongside current dental inventory stock and reorder alerts."
      csvFilename={`dental-supplies-usage-${new Date().toISOString().split('T')[0]}.csv`}
      csvRows={filteredStock.map((i) => ({
        name: i.name,
        code: i.code || '',
        category: i.category || '',
        stock_quantity: i.stock_quantity,
        reorder_level: i.reorder_level,
        retail_price: i.retail_price,
      }))}
      loading={loading}
      onRefresh={reload}
    >
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-card border border-border rounded-xl p-4">
          <span className="text-xs font-bold text-muted-foreground uppercase">Catalog Consumables</span>
          <div className="text-2xl font-bold text-foreground mt-1">{stockItems.length}</div>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <span className="text-xs font-bold text-muted-foreground uppercase">Qty Consumed</span>
          <div className="text-2xl font-bold text-foreground mt-1">{totalQtyUsed}</div>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <span className="text-xs font-bold text-muted-foreground uppercase">Billed Supply Value</span>
          <div className="text-2xl font-bold text-emerald-500 mt-1">{formatCurrency(totalUsageVal)}</div>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <span className="text-xs font-bold text-muted-foreground uppercase">Low Stock Alerts</span>
          <div className="text-2xl font-bold text-amber-500 mt-1">{lowStockCount}</div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 print:hidden">
        <div className="relative flex-1 max-w-md">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter supplies by name, code, or category..."
            className="w-full pl-9 pr-3 h-10 rounded-lg border border-input bg-card text-sm"
          />
        </div>
        <label className="flex items-center gap-2 text-xs font-semibold text-foreground cursor-pointer">
          <input
            type="checkbox"
            checked={lowStockOnly}
            onChange={(e) => setLowStockOnly(e.target.checked)}
            className="rounded border-input"
          />
          <span>Show Low Stock / Reorder Alerts Only</span>
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
          <div className="px-4 py-3 border-b border-border font-bold text-xs uppercase text-muted-foreground">
            Consumables Usage (Billed in Treatments)
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
              <tr>
                <th className="py-2.5 px-4">Supply Item</th>
                <th className="py-2.5 px-4 text-center">Qty Used</th>
                <th className="py-2.5 px-4 text-right">Billed Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr><td colSpan={3} className="py-8 text-center text-muted-foreground">Loading...</td></tr>
              ) : filteredUsage.length === 0 ? (
                <tr><td colSpan={3} className="py-8 text-center text-muted-foreground">No supplies billed yet.</td></tr>
              ) : (
                filteredUsage.map((r, i) => (
                  <tr key={i} className="hover:bg-muted/20">
                    <td className="py-2.5 px-4 font-semibold">{r.name}</td>
                    <td className="py-2.5 px-4 text-center font-mono">{r.qty_used}</td>
                    <td className="py-2.5 px-4 text-right font-bold">{formatCurrency(r.revenue)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
          <div className="px-4 py-3 border-b border-border font-bold text-xs uppercase text-muted-foreground">
            Current Stock & Reorder Status
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
              <tr>
                <th className="py-2.5 px-4">Item</th>
                <th className="py-2.5 px-4 text-center">In Stock</th>
                <th className="py-2.5 px-4 text-center">Reorder At</th>
                <th className="py-2.5 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr><td colSpan={4} className="py-8 text-center text-muted-foreground">Loading...</td></tr>
              ) : filteredStock.length === 0 ? (
                <tr><td colSpan={4} className="py-8 text-center text-muted-foreground">No dental items found.</td></tr>
              ) : (
                filteredStock.map((item) => {
                  const isLow = Number(item.stock_quantity) <= Number(item.reorder_level);
                  return (
                    <tr key={item.id} className="hover:bg-muted/20">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-foreground">{item.name}</div>
                        <div className="text-[10px] font-mono text-muted-foreground">{item.code || '—'}</div>
                      </td>
                      <td className="py-2.5 px-4 text-center font-mono font-bold">{item.stock_quantity}</td>
                      <td className="py-2.5 px-4 text-center font-mono text-muted-foreground">{item.reorder_level}</td>
                      <td className="py-2.5 px-4 text-right">
                        {isLow ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 font-bold text-[10px]">
                            <AlertTriangle size={11} /> Reorder
                          </span>
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 font-bold text-[10px]">
                            OK
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </DentalReportShell>
  );
}

