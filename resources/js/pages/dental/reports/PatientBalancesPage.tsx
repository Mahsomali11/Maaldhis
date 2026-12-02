import { useMemo, useState } from 'react';
import { router } from '@inertiajs/react';
import { DentalReportShell, useDentalReportsData } from '@/components/dental/DentalReportShell';
import { useApp } from '@/context/AppContext';
import { Search, FileText, CreditCard } from 'lucide-react';

export default function PatientBalancesPage() {
  const { formatCurrency } = useApp();
  const { data, loading, reload } = useDentalReportsData();
  const [search, setSearch] = useState('');

  const rows = data?.patient_balances || [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => !q || r.patient_name.toLowerCase().includes(q));
  }, [rows, search]);

  const totals = useMemo(() => ({
    patients: filtered.length,
    invoices: filtered.reduce((s, r) => s + r.invoices, 0),
    balance: filtered.reduce((s, r) => s + r.balance, 0),
  }), [filtered]);

  return (
    <DentalReportShell
      title="Patient Outstanding Balances"
      subtitle="Patients with unpaid or partially paid treatment balances, with quick access to account statements and collection."
      csvFilename={`dental-patient-balances-${new Date().toISOString().split('T')[0]}.csv`}
      csvRows={filtered}
      loading={loading}
      onRefresh={reload}
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-card border border-border rounded-xl p-4">
          <span className="text-xs font-bold text-muted-foreground uppercase">Patients with Balance</span>
          <div className="text-2xl font-bold text-foreground mt-1">{totals.patients}</div>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <span className="text-xs font-bold text-muted-foreground uppercase">Open Invoices</span>
          <div className="text-2xl font-bold text-foreground mt-1">{totals.invoices}</div>
        </div>
        <div className="bg-card border border-border rounded-xl p-4">
          <span className="text-xs font-bold text-muted-foreground uppercase">Total Balance Due</span>
          <div className="text-2xl font-bold text-rose-500 mt-1">{formatCurrency(totals.balance)}</div>
        </div>
      </div>

      <div className="relative max-w-md print:hidden">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search patient name..."
          className="w-full pl-9 pr-3 h-10 rounded-lg border border-input bg-card text-sm"
        />
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
            <tr>
              <th className="py-3 px-4">Patient</th>
              <th className="py-3 px-4 text-center">Open Invoices</th>
              <th className="py-3 px-4 text-right">Total Billed</th>
              <th className="py-3 px-4 text-right">Paid</th>
              <th className="py-3 px-4 text-right">Balance Due</th>
              <th className="py-3 px-4 text-right print:hidden">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr><td colSpan={6} className="py-10 text-center text-muted-foreground">Loading patient balances...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={6} className="py-10 text-center text-muted-foreground">No outstanding patient balances.</td></tr>
            ) : (
              filtered.map((r, i) => (
                <tr key={i} className="hover:bg-muted/20">
                  <td className="py-3 px-4 font-semibold text-foreground">{r.patient_name}</td>
                  <td className="py-3 px-4 text-center font-mono">{r.invoices}</td>
                  <td className="py-3 px-4 text-right">{formatCurrency(r.total_billed)}</td>
                  <td className="py-3 px-4 text-right text-emerald-500 font-semibold">{formatCurrency(r.paid)}</td>
                  <td className="py-3 px-4 text-right font-bold text-rose-500">{formatCurrency(r.balance)}</td>
                  <td className="py-3 px-4 text-right print:hidden">
                    <div className="inline-flex items-center gap-2">
                      {r.patient_id && (
                        <button
                          type="button"
                          onClick={() => router.visit(`/dental/patients/${r.patient_id}`)}
                          className="px-2.5 py-1 rounded bg-muted hover:bg-accent text-foreground font-semibold inline-flex items-center gap-1"
                        >
                          <FileText size={12} /> Statement
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => router.visit(r.patient_id ? `/dental-billing?patient_id=${r.patient_id}` : '/dental-billing')}
                        className="px-2.5 py-1 rounded bg-cyan-600 text-white hover:bg-cyan-700 font-semibold inline-flex items-center gap-1"
                      >
                        <CreditCard size={12} /> Collect
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </DentalReportShell>
  );
}

