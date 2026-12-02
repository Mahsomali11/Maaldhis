import { useMemo, useState } from 'react';
import { DentalReportShell, useDentalReportsData } from '@/components/dental/DentalReportShell';
import { useApp } from '@/context/AppContext';
import { Search } from 'lucide-react';

export default function ProcedureRevenuePage() {
  const { formatCurrency } = useApp();
  const { data, loading, reload } = useDentalReportsData();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const rows = data?.procedure_breakdown || [];
  const categories = useMemo(
    () => Array.from(new Set(rows.map((r) => r.category).filter(Boolean))).sort(),
    [rows]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      const matchesCat = categoryFilter === 'all' || r.category === categoryFilter;
      const matchesQ =
        !q || r.procedure.toLowerCase().includes(q) || r.category.toLowerCase().includes(q);
      return matchesCat && matchesQ;
    });
  }, [rows, search, categoryFilter]);

  const totals = useMemo(() => {
    const count = filtered.reduce((s, r) => s + r.count, 0);
    const revenue = filtered.reduce((s, r) => s + r.revenue, 0);
    const collected = filtered.reduce((s, r) => s + r.collected, 0);
    return { count, revenue, collected };
  }, [filtered]);

  return (
    <DentalReportShell
      title="Procedure Revenue Breakdown"
      subtitle="Store-scoped revenue and collections grouped by clinical procedure and category."
      csvFilename={`dental-procedure-revenue-${new Date().toISOString().split('T')[0]}.csv`}
      csvRows={filtered}
      loading={loading}
      onRefresh={reload}
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-card border border-border rounded-xl p-4">
          <span className="text-xs font-bold text-muted-foreground uppercase">Procedures Billed</span>
          <div className="text-2xl font-bold text-foreground mt-1">{totals.count}</div>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <span className="text-xs font-bold text-muted-foreground uppercase">Total Billed Revenue</span>
          <div className="text-2xl font-bold text-foreground mt-1">{formatCurrency(totals.revenue)}</div>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <span className="text-xs font-bold text-muted-foreground uppercase">Total Collected</span>
          <div className="text-2xl font-bold text-emerald-500 mt-1">{formatCurrency(totals.collected)}</div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 print:hidden">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by procedure or category..."
            className="w-full pl-9 pr-3 h-10 rounded-lg border border-input bg-card text-sm"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 h-10 rounded-lg border border-input bg-card text-sm font-medium"
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
            <tr>
              <th className="py-3 px-4">Procedure</th>
              <th className="py-3 px-4">Category</th>
              <th className="py-3 px-4 text-center">Count</th>
              <th className="py-3 px-4 text-right">Billed Revenue</th>
              <th className="py-3 px-4 text-right">Collected</th>
              <th className="py-3 px-4 text-right">Collection %</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr><td colSpan={6} className="py-10 text-center text-muted-foreground">Loading procedure revenue...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={6} className="py-10 text-center text-muted-foreground">No matching procedure records found.</td></tr>
            ) : (
              filtered.map((r, i) => {
                const pct = r.revenue > 0 ? Math.round((r.collected / r.revenue) * 100) : 0;
                return (
                  <tr key={i} className="hover:bg-muted/20">
                    <td className="py-3 px-4 font-semibold text-foreground">{r.procedure}</td>
                    <td className="py-3 px-4 text-muted-foreground">{r.category}</td>
                    <td className="py-3 px-4 text-center font-mono">{r.count}</td>
                    <td className="py-3 px-4 text-right font-bold">{formatCurrency(r.revenue)}</td>
                    <td className="py-3 px-4 text-right text-emerald-500 font-semibold">{formatCurrency(r.collected)}</td>
                    <td className="py-3 px-4 text-right font-mono">{pct}%</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </DentalReportShell>
  );
}

