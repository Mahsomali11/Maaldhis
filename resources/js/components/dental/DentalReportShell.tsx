import React, { useEffect, useState, useCallback } from 'react';
import { router } from '@inertiajs/react';
import PageHeader from '@/components/PageHeader';
import { useApp } from '@/context/AppContext';
import { Printer, Download, Stethoscope, RefreshCw } from 'lucide-react';

export interface DentalReportSummary {
  procedure_breakdown: Array<{ procedure: string; category: string; count: number; revenue: number; collected: number }>;
  doctor_production: Array<{ doctor: string; treatments: number; production: number; collected: number; outstanding: number }>;
  patient_balances: Array<{ patient_id: string | null; patient_name: string; invoices: number; total_billed: number; paid: number; balance: number }>;
  supplies_usage: Array<{ name: string; qty_used: number; revenue: number }>;
  dental_items: Array<{ id: string; name: string; code?: string; category?: string; stock_quantity: number; reorder_level: number; retail_price: number }>;
  low_stock_items: Array<{ id: string; name: string; code?: string; stock_quantity: number; reorder_level: number }>;
  lab_orders_count: number;
  pending_lab_orders: number;
}

export function useDentalReportsData() {
  const { currentStore } = useApp();
  const [data, setData] = useState<DentalReportSummary | null>(null);
  const [loading, setLoading] = useState(false);

  const isDentalClinic =
    currentStore?.business_type === 'dental_clinic' || currentStore?.business_type === 'dental';

  const load = useCallback(async () => {
    if (!currentStore?.id || !isDentalClinic) {
      setData(null);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/dental/reports/summary?store_id=${currentStore.id}`, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        setData(await res.json());
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [currentStore?.id, isDentalClinic]);

  useEffect(() => {
    load();
  }, [load]);

  return { data, loading, reload: load, isDentalClinic, currentStore };
}

export function exportRowsToCsv(filename: string, rows: Record<string, any>[]) {
  if (!rows || rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const csv = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => JSON.stringify(r[h] ?? '')).join(',')),
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface ShellProps {
  title: string;
  subtitle: string;
  csvFilename: string;
  csvRows: Record<string, any>[];
  loading: boolean;
  onRefresh: () => void;
  children: React.ReactNode;
}

export const DentalReportShell: React.FC<ShellProps> = ({
  title,
  subtitle,
  csvFilename,
  csvRows,
  loading,
  onRefresh,
  children,
}) => {
  const { currentStore } = useApp();
  const isDentalClinic =
    currentStore?.business_type === 'dental_clinic' || currentStore?.business_type === 'dental';

  if (currentStore && !isDentalClinic) {
    return (
      <div className="min-h-screen bg-background pb-20">
        <PageHeader title={title} />
        <div className="p-6 max-w-xl mx-auto mt-12 bg-card border border-border rounded-2xl shadow-sm text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-cyan-500/10 text-cyan-500 flex items-center justify-center">
            <Stethoscope size={32} />
          </div>
          <h2 className="text-xl font-bold text-foreground">Dental Clinic Module Required</h2>
          <p className="text-sm text-muted-foreground">
            Dental reports are strictly scoped to Dental Clinic stores.
          </p>
          <button
            onClick={() => router.visit('/dashboard')}
            className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-bold text-sm hover:opacity-90"
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader
        title={title}
        rightAction={
          <div className="flex items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={onRefresh}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-xs font-bold text-foreground hover:bg-muted"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              disabled={csvRows.length === 0}
              onClick={() => exportRowsToCsv(csvFilename, csvRows)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-xs font-bold text-foreground hover:bg-muted disabled:opacity-50"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-600 text-white text-xs font-bold hover:bg-cyan-700 shadow-sm"
            >
              <Printer size={14} />
              <span>Print</span>
            </button>
          </div>
        }
      />

      <div className="p-4 sm:p-6 md:px-8 max-w-7xl mx-auto space-y-6">
        {/* Printable Clinic Header */}
        <div className="hidden print:flex items-start justify-between border-b-2 border-gray-900 pb-4 mb-4">
          <div>
            <h1 className="text-xl font-black uppercase text-gray-900">
              {currentStore?.store_name || (currentStore as any)?.name || 'Dental Clinic'}
            </h1>
            <p className="text-xs text-gray-600">{currentStore?.location || ''} · {currentStore?.phone || ''}</p>
          </div>
          <div className="text-right">
            <span className="text-xs font-bold uppercase text-cyan-700 block">{title}</span>
            <span className="text-xs text-gray-500">{new Date().toISOString().split('T')[0]}</span>
          </div>
        </div>

        <p className="text-xs text-muted-foreground print:hidden">{subtitle}</p>

        {children}

        <div className="hidden print:block text-center border-t border-dashed border-gray-300 pt-3 text-[10px] font-semibold text-gray-500">
          Powered by Maaldhis
        </div>
      </div>
    </div>
  );
};

