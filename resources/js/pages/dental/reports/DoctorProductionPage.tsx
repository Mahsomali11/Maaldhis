import { useMemo, useState } from 'react';
import { DentalReportShell, useDentalReportsData } from '@/components/dental/DentalReportShell';
import { useApp } from '@/context/AppContext';
import { Search } from 'lucide-react';

export default function DoctorProductionPage() {
  const { formatCurrency } = useApp();
  const { data, loading, reload } = useDentalReportsData();
  const [search, setSearch] = useState('');

  const rows = data?.doctor_production || [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => !q || r.doctor.toLowerCase().includes(q));
  }, [rows, search]);

  const totals = useMemo(() => ({
    treatments: filtered.reduce((s, r) => s + r.treatments, 0),
    production: filtered.reduce((s, r) => s + r.production, 0),
    collected: filtered.reduce((s, r) => s + r.collected, 0),
    outstanding: filtered.reduce((s, r) => s + r.outstanding, 0),
  }), [filtered]);

  return (
    <DentalReportShell
      title="Doctor Production & Collections"
      subtitle="Attending dentist production, completed treatments, collections, and outstanding balances."
      csvFilename={`dental-doctor-production-${new Date().toISOString().split('T')[0]}.csv`}
      csvRows={filtered}
      loading={loading}
      onRefresh={reload}
    >
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-card border border-border rounded-xl p-4">
          <span className="text-xs font-bold text-muted-foreground uppercase">Treatments</span>
          <div className="text-2xl font-bold text-foreground mt-1">{totals.treatments}</div>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <span className="text-xs font-bold text-muted-foreground uppercase">Total Production</span>
          <div className="text-2xl font-bold text-foreground mt-1">{formatCurrency(totals.production)}</div>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <span className="text-xs font-bold text-muted-foreground uppercase">Collected</span>
          <div className="text-2xl font-bold text-emerald-500 mt-1">{formatCurrency(totals.collected)}</div>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <span className="text-xs font-bold text-muted-foreground uppercase">Outstanding</span>
          <div className="text-2xl font-bold text-amber-500 mt-1">{formatCurrency(totals.outstanding)}</div>
        </div>
      </div>

      <div className="relative max-w-md print:hidden">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by doctor name..."
          className="w-full pl-9 pr-3 h-10 rounded-lg border border-input bg-card text-sm"
        />
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
            <tr>
              <th className="py-3 px-4">Attending Doctor</th>
              <th className="py-3 px-4 text-center">Treatments</th>
              <th className="py-3 px-4 text-right">Billed Production</th>
              <th className="py-3 px-4 text-right">Collected</th>
              <th className="py-3 px-4 text-right">Outstanding</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr><td colSpan={5} className="py-10 text-center text-muted-foreground">Loading doctor production...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={5} className="py-10 text-center text-muted-foreground">No doctor production data found.</td></tr>
            ) : (
              filtered.map((r, i) => (
                <tr key={i} className="hover:bg-muted/20">
                  <td className="py-3 px-4 font-semibold text-foreground">{r.doctor}</td>
                  <td className="py-3 px-4 text-center font-mono">{r.treatments}</td>
                  <td className="py-3 px-4 text-right font-bold">{formatCurrency(r.production)}</td>
                  <td className="py-3 px-4 text-right text-emerald-500 font-semibold">{formatCurrency(r.collected)}</td>
                  <td className="py-3 px-4 text-right text-amber-500 font-semibold">{formatCurrency(r.outstanding)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </DentalReportShell>
  );
}

