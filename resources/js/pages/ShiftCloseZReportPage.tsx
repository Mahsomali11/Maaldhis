import { useCallback, useEffect, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import { useApp } from '@/context/AppContext';
import { toast } from 'sonner';
import { CalendarCheck, Printer, RefreshCw, CheckCircle2, X } from 'lucide-react';

interface ShiftSummary {
  store_id: string;
  business_type: string;
  shift_date: string;
  total_transactions: number;
  gross_sales: number;
  discounts: number;
  net_sales: number;
  cash_collected: number;
  mobile_card_collected: number;
  credit_sales: number;
  expenses_total: number;
  refunds_total: number;
  expected_cash: number;
  recent_closes?: ShiftCloseRow[];
}

interface ShiftCloseRow {
  id: string;
  shift_date: string;
  total_transactions: number;
  gross_sales: number;
  discounts: number;
  net_sales: number;
  cash_collected: number;
  mobile_card_collected: number;
  credit_sales: number;
  expenses_total: number;
  refunds_total: number;
  expected_cash: number;
  counted_cash: number;
  variance: number;
  notes?: string | null;
  closed_by_name?: string | null;
  created_at: string;
}

export default function ShiftCloseZReportPage() {
  const { currentStore, formatCurrency } = useApp();
  const [shiftDate, setShiftDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [summary, setSummary] = useState<ShiftSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [countedCash, setCountedCash] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [printZReport, setPrintZReport] = useState<ShiftCloseRow | null>(null);

  const loadSummary = useCallback(async () => {
    if (!currentStore?.id) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/shift-close/summary?store_id=${currentStore.id}&date=${shiftDate}`,
        { credentials: 'same-origin', headers: { Accept: 'application/json' } }
      );
      if (res.ok) {
        const data: ShiftSummary = await res.json();
        setSummary(data);
        setCountedCash(String(data.expected_cash ?? 0));
      }
    } finally {
      setLoading(false);
    }
  }, [currentStore?.id, shiftDate]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStore?.id) return;
    const counted = parseFloat(countedCash);
    if (Number.isNaN(counted) || counted < 0) {
      toast.error('Please enter a valid counted cash amount');
      return;
    }

    setSubmitting(true);
    const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
    try {
      const res = await fetch('/api/shift-close', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(csrfToken ? { 'X-CSRF-TOKEN': csrfToken } : {}),
        },
        body: JSON.stringify({
          store_id: currentStore.id,
          shift_date: shiftDate,
          counted_cash: counted,
          notes: notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data?.error || 'Failed to close shift');
      } else {
        toast.success(`Shift closed for ${shiftDate}`);
        setNotes('');
        setPrintZReport(data as ShiftCloseRow);
        loadSummary();
      }
    } catch {
      toast.error('Network error while closing shift');
    } finally {
      setSubmitting(false);
    }
  };

  const expectedCash = summary?.expected_cash ?? 0;
  const countedNum = parseFloat(countedCash) || 0;
  const liveVariance = Math.round((countedNum - expectedCash) * 100) / 100;

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader
        title="End-of-Day Shift Close (Z-Report)"
        rightAction={
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={shiftDate}
              onChange={(e) => setShiftDate(e.target.value)}
              className="px-3 h-9 rounded-lg border border-input bg-card text-xs font-bold"
            />
            <button
              type="button"
              onClick={loadSummary}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-xs font-bold hover:bg-muted"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        }
      />

      <div className="p-4 sm:p-6 md:px-8 max-w-7xl mx-auto space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
          <div className="bg-card border border-border rounded-xl p-4">
            <span className="text-[11px] font-bold text-muted-foreground uppercase">Transactions</span>
            <div className="text-xl font-bold mt-1">{summary?.total_transactions ?? 0}</div>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <span className="text-[11px] font-bold text-muted-foreground uppercase">Net Sales</span>
            <div className="text-xl font-bold mt-1">{formatCurrency(summary?.net_sales ?? 0)}</div>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <span className="text-[11px] font-bold text-muted-foreground uppercase">Cash Collected</span>
            <div className="text-xl font-bold text-emerald-500 mt-1">{formatCurrency(summary?.cash_collected ?? 0)}</div>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <span className="text-[11px] font-bold text-muted-foreground uppercase">Mobile / Card</span>
            <div className="text-xl font-bold text-cyan-500 mt-1">{formatCurrency(summary?.mobile_card_collected ?? 0)}</div>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <span className="text-[11px] font-bold text-muted-foreground uppercase">Credit Issued</span>
            <div className="text-xl font-bold text-amber-500 mt-1">{formatCurrency(summary?.credit_sales ?? 0)}</div>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <span className="text-[11px] font-bold text-muted-foreground uppercase">Expected Cash</span>
            <div className="text-xl font-bold text-primary mt-1">{formatCurrency(expectedCash)}</div>
          </div>
        </div>

        <div className="bg-card border border-border rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <CalendarCheck size={18} className="text-primary" />
            <h2 className="text-sm font-bold text-foreground">Cash Drawer Reconciliation ({shiftDate})</h2>
          </div>

          <form onSubmit={handleCloseShift} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end text-xs">
            <div>
              <label className="font-bold text-muted-foreground uppercase block mb-1">Counted Drawer Cash *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={countedCash}
                onChange={(e) => setCountedCash(e.target.value)}
                className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm font-bold"
              />
            </div>

            <div>
              <span className="font-bold text-muted-foreground uppercase block mb-1">Calculated Variance</span>
              <div
                className={`h-10 px-3 rounded-lg border flex items-center font-bold text-sm ${
                  Math.abs(liveVariance) < 0.01
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                    : liveVariance > 0
                      ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-500'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-500'
                }`}
              >
                {liveVariance > 0 ? `+${formatCurrency(liveVariance)} (Over)` : liveVariance < 0 ? `${formatCurrency(liveVariance)} (Short)` : `${formatCurrency(0)} (Balanced)`}
              </div>
            </div>

            <div>
              <label className="font-bold text-muted-foreground uppercase block mb-1">Shift Notes</label>
              <input
                type="text"
                placeholder="Optional reconciliation notes..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="h-10 px-5 rounded-lg bg-primary text-primary-foreground font-bold hover:opacity-90 flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <CheckCircle2 size={15} />
              <span>{submitting ? 'Closing...' : 'Close Shift & Z-Report'}</span>
            </button>
          </form>
        </div>

        <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
          <div className="px-5 py-3.5 border-b border-border font-bold text-xs uppercase text-muted-foreground">
            Recent Shift Close History
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
                <tr>
                  <th className="py-3 px-4">Shift Date</th>
                  <th className="py-3 px-4">Closed By</th>
                  <th className="py-3 px-4 text-center">Txns</th>
                  <th className="py-3 px-4 text-right">Net Sales</th>
                  <th className="py-3 px-4 text-right">Expected Cash</th>
                  <th className="py-3 px-4 text-right">Counted Cash</th>
                  <th className="py-3 px-4 text-right">Variance</th>
                  <th className="py-3 px-4 text-right">Z-Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(summary?.recent_closes || []).length === 0 ? (
                  <tr><td colSpan={8} className="py-10 text-center text-muted-foreground">No shift closes recorded yet.</td></tr>
                ) : (
                  summary!.recent_closes!.map((row) => (
                    <tr key={row.id} className="hover:bg-muted/20">
                      <td className="py-3 px-4 font-mono font-bold">{String(row.shift_date).split('T')[0]}</td>
                      <td className="py-3 px-4">{row.closed_by_name || 'Staff'}</td>
                      <td className="py-3 px-4 text-center font-mono">{row.total_transactions}</td>
                      <td className="py-3 px-4 text-right font-bold">{formatCurrency(row.net_sales)}</td>
                      <td className="py-3 px-4 text-right">{formatCurrency(row.expected_cash)}</td>
                      <td className="py-3 px-4 text-right font-semibold">{formatCurrency(row.counted_cash)}</td>
                      <td className={`py-3 px-4 text-right font-bold ${row.variance < 0 ? 'text-rose-500' : row.variance > 0 ? 'text-cyan-500' : 'text-emerald-500'}`}>
                        {formatCurrency(row.variance)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setPrintZReport(row)}
                          className="px-2.5 py-1 rounded bg-muted hover:bg-accent text-foreground font-semibold inline-flex items-center gap-1"
                        >
                          <Printer size={12} /> Print
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Printable Z-Report Modal */}
      {printZReport && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setPrintZReport(null)}>
          <div
            className="bg-white text-black rounded-2xl max-w-md w-full p-7 shadow-2xl space-y-4 print:p-0 print:shadow-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b-2 border-gray-900 pb-3 text-center">
              <h2 className="text-lg font-black uppercase">
                {currentStore?.store_name || (currentStore as any)?.name || 'Store'}
              </h2>
              <p className="text-xs text-gray-600">{currentStore?.location || ''} · {currentStore?.phone || ''}</p>
              <span className="inline-block mt-1 text-xs font-bold uppercase tracking-widest text-cyan-700">
                END-OF-DAY Z-REPORT
              </span>
            </div>

            <div className="text-xs space-y-1.5 border-b border-gray-200 pb-3">
              <div className="flex justify-between"><span className="text-gray-500">Shift Date:</span><strong className="font-mono">{String(printZReport.shift_date).split('T')[0]}</strong></div>
              <div className="flex justify-between"><span className="text-gray-500">Closed By:</span><strong>{printZReport.closed_by_name || 'Staff'}</strong></div>
              <div className="flex justify-between"><span className="text-gray-500">Transactions:</span><strong className="font-mono">{printZReport.total_transactions}</strong></div>
            </div>

            <div className="text-xs space-y-1.5 border-b border-gray-200 pb-3">
              <div className="flex justify-between"><span>Gross Sales:</span><span>{formatCurrency(printZReport.gross_sales)}</span></div>
              <div className="flex justify-between"><span>Discounts:</span><span>-{formatCurrency(printZReport.discounts)}</span></div>
              <div className="flex justify-between font-bold text-sm border-t pt-1"><span>Net Sales:</span><span>{formatCurrency(printZReport.net_sales)}</span></div>
              <div className="flex justify-between text-emerald-700"><span>Cash Collected:</span><span>{formatCurrency(printZReport.cash_collected)}</span></div>
              <div className="flex justify-between text-cyan-700"><span>Mobile / Card Collected:</span><span>{formatCurrency(printZReport.mobile_card_collected)}</span></div>
              <div className="flex justify-between text-amber-700"><span>Credit Issued:</span><span>{formatCurrency(printZReport.credit_sales)}</span></div>
              <div className="flex justify-between text-rose-600"><span>Expenses & Refunds:</span><span>-{formatCurrency(printZReport.expenses_total + printZReport.refunds_total)}</span></div>
            </div>

            <div className="text-xs space-y-1.5">
              <div className="flex justify-between font-bold"><span>Expected Drawer Cash:</span><span>{formatCurrency(printZReport.expected_cash)}</span></div>
              <div className="flex justify-between font-bold"><span>Counted Drawer Cash:</span><span>{formatCurrency(printZReport.counted_cash)}</span></div>
              <div className="flex justify-between font-bold text-sm border-t border-gray-900 pt-1.5">
                <span>Variance:</span>
                <span>{formatCurrency(printZReport.variance)}</span>
              </div>
              {printZReport.notes && (
                <p className="text-[11px] text-gray-600 pt-1">Notes: {printZReport.notes}</p>
              )}
            </div>

            <div className="text-center border-t border-dashed border-gray-300 pt-2 text-[10px] font-semibold text-gray-400">
              Powered by Maaldhis
            </div>

            <div className="flex justify-end gap-2 pt-2 print:hidden">
              <button
                type="button"
                onClick={() => setPrintZReport(null)}
                className="px-3.5 py-2 rounded-lg bg-gray-100 text-gray-700 text-xs font-bold flex items-center gap-1"
              >
                <X size={13} /> Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-lg bg-cyan-600 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Printer size={13} /> Print Z-Report
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

