import { useCallback, useEffect, useState } from 'react';
import { router } from '@inertiajs/react';
import PageHeader from '@/components/PageHeader';
import { useApp } from '@/context/AppContext';
import { csrfFetch } from '@/api';
import {
  UtensilsCrossed, Store, ClipboardCheck, BookOpen, Trash2, Lock,
  DollarSign, RefreshCw, ArrowRight, Flame
} from 'lucide-react';

export default function RestaurantDashboardPage() {
  const { currentStore, formatCurrency } = useApp();
  const [stats, setStats] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!currentStore?.id) return;
    setLoading(true);
    try {
      const [dashRes, anaRes] = await Promise.all([
        csrfFetch('/api/restaurant/dashboard'),
        csrfFetch('/api/restaurant/analytics?days=30'),
      ]);
      if (dashRes.ok) setStats(await dashRes.json());
      if (anaRes.ok) setAnalytics(await anaRes.json());
    } finally {
      setLoading(false);
    }
  }, [currentStore?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const quickLinks = [
    { label: 'Floor & Tables', desc: 'Zones, table status & transfers', path: '/restaurant/floor', icon: Store },
    { label: 'Restaurant POS', desc: 'Dine-In, Takeaway & Delivery', path: '/restaurant/pos', icon: UtensilsCrossed },
    { label: 'Kitchen (KOT)', desc: 'Pending → Preparing → Ready', path: '/restaurant/kitchen', icon: ClipboardCheck },
    { label: 'Menu & Combos', desc: 'Items, modifiers & availability', path: '/restaurant/menu', icon: BookOpen },
    { label: 'Wastage Log', desc: 'Spoilage & kitchen write-offs', path: '/restaurant/wastage', icon: Trash2 },
    { label: 'Shift Close', desc: 'End-of-day Z-Report', path: '/restaurant/shift-close', icon: Lock },
  ];

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader
        title={`${currentStore?.store_name || 'Restaurant'} — Dashboard`}
        rightAction={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={load}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-xs font-bold hover:bg-muted"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => router.visit('/restaurant/pos')}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:opacity-90"
            >
              <UtensilsCrossed size={14} />
              <span>New Order</span>
            </button>
          </div>
        }
      />

      <div className="p-4 sm:p-6 md:px-8 max-w-7xl mx-auto space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-card border border-border rounded-2xl p-4">
            <span className="text-xs font-bold text-muted-foreground uppercase flex items-center gap-1.5">
              <DollarSign size={13} className="text-emerald-500" /> Today Paid Sales
            </span>
            <div className="text-2xl font-black text-foreground mt-1">
              {formatCurrency(Number(stats?.today_revenue || 0))}
            </div>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4">
            <span className="text-xs font-bold text-muted-foreground uppercase">Open Orders</span>
            <div className="text-2xl font-black text-primary mt-1">{stats?.open_orders_count ?? 0}</div>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4">
            <span className="text-xs font-bold text-muted-foreground uppercase flex items-center gap-1.5">
              <Flame size={13} className="text-amber-500" /> Kitchen Queue
            </span>
            <div className="text-2xl font-black text-amber-500 mt-1">{stats?.kitchen_pending_count ?? 0}</div>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4">
            <span className="text-xs font-bold text-muted-foreground uppercase">Tables Occupied</span>
            <div className="text-2xl font-black text-foreground mt-1">
              {stats?.tables_occupied ?? 0} / {stats?.tables_total ?? 0}
            </div>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4">
            <span className="text-xs font-bold text-muted-foreground uppercase">Today Wastage</span>
            <div className="text-2xl font-black text-rose-500 mt-1">
              {formatCurrency(Number(stats?.today_wastage_loss || 0))}
            </div>
          </div>
        </div>

        {/* Quick Workspace Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {quickLinks.map((q) => {
            const Icon = q.icon;
            return (
              <button
                key={q.path}
                type="button"
                onClick={() => router.visit(q.path)}
                className="bg-card border border-border rounded-2xl p-5 text-left hover:border-primary/40 hover:shadow-md transition-all flex items-center justify-between gap-4 group"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <Icon size={20} />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-foreground">{q.label}</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">{q.desc}</p>
                  </div>
                </div>
                <ArrowRight size={16} className="text-muted-foreground group-hover:text-primary transition-colors" />
              </button>
            );
          })}
        </div>

        {/* Menu Performance & Food Wastage Insights (Last 30 Days) */}
        {analytics && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-foreground">Top Selling Dishes (30d)</h3>
                <span className="text-[11px] font-semibold text-emerald-600">Top {analytics.top_items?.length || 0}</span>
              </div>
              <div className="space-y-2 text-xs">
                {(analytics.top_items || []).length === 0 ? (
                  <p className="text-muted-foreground py-4 text-center">No settled sales yet.</p>
                ) : (
                  (analytics.top_items || []).slice(0, 5).map((it: any, idx: number) => (
                    <div key={idx} className="flex items-center justify-between border-b border-border/60 pb-1.5">
                      <div>
                        <span className="font-bold">{it.item_name}</span>
                        <span className="block text-[11px] text-muted-foreground">{it.qty_sold} sold</span>
                      </div>
                      <span className="font-mono font-bold text-emerald-600">{formatCurrency(Number(it.revenue || 0))}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-foreground">Slow-Moving Menu Items (30d)</h3>
                <span className="text-[11px] font-semibold text-amber-600">
                  {analytics.sold_out_items?.length || 0} Sold Out (86)
                </span>
              </div>
              <div className="space-y-2 text-xs">
                {(analytics.slow_items || []).length === 0 ? (
                  <p className="text-muted-foreground py-4 text-center">No menu items yet.</p>
                ) : (
                  (analytics.slow_items || []).slice(0, 5).map((it: any, idx: number) => (
                    <div key={idx} className="flex items-center justify-between border-b border-border/60 pb-1.5">
                      <span className="font-medium truncate">{it.item_name}</span>
                      <span className="font-mono text-muted-foreground">{it.qty_sold} sold</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-foreground">Food &amp; Stock Wastage (30d)</h3>
                <span className="font-mono text-xs font-bold text-rose-500">
                  {formatCurrency(Number(analytics.wastage_total_loss || 0))}
                </span>
              </div>
              <div className="space-y-2 text-xs">
                {(analytics.wastage_by_reason || []).length === 0 ? (
                  <p className="text-muted-foreground py-4 text-center">Zero wastage logged in last 30 days.</p>
                ) : (
                  (analytics.wastage_by_reason || []).map((w: any, idx: number) => (
                    <div key={idx} className="flex items-center justify-between border-b border-border/60 pb-1.5">
                      <div>
                        <span className="font-bold">{w.reason}</span>
                        <span className="block text-[11px] text-muted-foreground">{w.count} incident(s)</span>
                      </div>
                      <span className="font-mono font-bold text-rose-500">{formatCurrency(Number(w.total_loss || 0))}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Open Orders Snapshot */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
          <div className="px-5 py-4 border-b border-border flex items-center justify-between">
            <h3 className="font-bold text-sm text-foreground">Active Dine-In, Takeaway &amp; Delivery Orders</h3>
            <button
              type="button"
              onClick={() => router.visit('/restaurant/kitchen')}
              className="text-xs font-bold text-primary hover:underline"
            >
              Open Kitchen KOT →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
                <tr>
                  <th className="py-3 px-4">Order #</th>
                  <th className="py-3 px-4">Mode / Table</th>
                  <th className="py-3 px-4">Items</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(stats?.open_orders || []).length === 0 ? (
                  <tr><td colSpan={5} className="py-10 text-center text-muted-foreground">No active open orders right now.</td></tr>
                ) : (
                  (stats?.open_orders || []).map((o: any) => (
                    <tr key={o.id} className="hover:bg-muted/20">
                      <td className="py-3 px-4 font-mono font-bold">{o.order_number}</td>
                      <td className="py-3 px-4 capitalize">
                        {o.order_type.replace('_', ' ')} {o.table_label ? `· Table ${o.table_label}` : ''}
                      </td>
                      <td className="py-3 px-4">{(o.items || []).length} item(s)</td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500/15 text-amber-500">
                          {o.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-bold">{formatCurrency(Number(o.total || 0))}</td>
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

