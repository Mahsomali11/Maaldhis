import { useState, useEffect } from 'react';
import { useApp } from '@/context/AppContext';
import { toast } from 'sonner';
import {
  ClipboardCheck, ShieldAlert, ArrowLeftRight, CalendarCheck,
  Search, Printer, Download, CheckCircle2, AlertTriangle, Trash2
} from 'lucide-react';
import type { PharmacyMedicine, PharmacyBatch } from '@/lib/pharmacy';
import { calculateDaysUntilExpiry } from '@/lib/pharmacy';
import { downloadCsv } from '@/lib/csv-export';

interface PharmacyOperationsPanelProps {
  storeId: string;
  medicines: PharmacyMedicine[];
  batches: PharmacyBatch[];
  formatCurrency: (amount: number) => string;
  onStockChanged: () => void;
  section?: 'reconciliation' | 'controlled' | 'transfers' | 'writeoffs' | 'shift';
}

export default function PharmacyOperationsPanel({
  storeId,
  medicines,
  batches,
  formatCurrency,
  onStockChanged,
  section,
}: PharmacyOperationsPanelProps) {
  const { user } = useApp();
  const canManagePharmacyOps = !['cashier', 'dispensary_tech', 'dispenser', 'billing_clerk', 'staff'].includes(
    String(user?.role || '').toLowerCase()
  );
  const [tab, setTab] = useState<'reconciliation' | 'controlled' | 'transfers' | 'writeoffs' | 'shift'>(section || 'reconciliation');
  const activeTab = section || tab;

  // Write-Off state
  const [woBatchId, setWoBatchId] = useState('');
  const [woQty, setWoQty] = useState('');
  const [woReason, setWoReason] = useState('Expired Disposal');
  const [woNotes, setWoNotes] = useState('');
  const [writeOffs, setWriteOffs] = useState<any[]>([]);
  const [savingWriteOff, setSavingWriteOff] = useState(false);

  // 1. Reconciliation state
  const [reconBatchId, setReconBatchId] = useState('');
  const [countedQty, setCountedQty] = useState('');
  const [reasonCode, setReasonCode] = useState('Count Correction');
  const [reconNotes, setReconNotes] = useState('');
  const [recons, setRecons] = useState<any[]>([]);
  const [savingRecon, setSavingRecon] = useState(false);

  // 2. Controlled logs state
  const [ctrlLogs, setCtrlLogs] = useState<any[]>([]);
  const [ctrlSearch, setCtrlSearch] = useState('');
  const [ctrlDate, setCtrlDate] = useState('');

  // 3. Batch transfer state
  const [transferBatchId, setTransferBatchId] = useState('');
  const [toLocation, setToLocation] = useState('Shelf B / Secondary Dispensary');
  const [transferQty, setTransferQty] = useState('1');
  const [transferNotes, setTransferNotes] = useState('');
  const [transfers, setTransfers] = useState<any[]>([]);
  const [savingTransfer, setSavingTransfer] = useState(false);

  // 4. Shift Close state
  const [shiftDate, setShiftDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [shiftSummary, setShiftSummary] = useState<any | null>(null);
  const [countedCash, setCountedCash] = useState('');
  const [shiftNotes, setShiftNotes] = useState('');
  const [closingShift, setClosingShift] = useState(false);

  const csrf = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';

  const loadTabData = async () => {
    if (!storeId) return;
    try {
      const [recRes, ctrlRes, trRes, shRes, woRes] = await Promise.all([
        fetch(`/api/pharmacy/reconciliations?store_id=${encodeURIComponent(storeId)}`, { credentials: 'same-origin' }).then(r => r.ok ? r.json() : null),
        fetch(`/api/pharmacy/controlled-logs?store_id=${encodeURIComponent(storeId)}&date=${encodeURIComponent(ctrlDate)}&q=${encodeURIComponent(ctrlSearch)}`, { credentials: 'same-origin' }).then(r => r.ok ? r.json() : null),
        fetch(`/api/pharmacy/batch-transfers?store_id=${encodeURIComponent(storeId)}`, { credentials: 'same-origin' }).then(r => r.ok ? r.json() : null),
        fetch(`/api/pharmacy/shift-summary?store_id=${encodeURIComponent(storeId)}&date=${encodeURIComponent(shiftDate)}`, { credentials: 'same-origin' }).then(r => r.ok ? r.json() : null),
        fetch(`/api/pharmacy/write-offs?store_id=${encodeURIComponent(storeId)}`, { credentials: 'same-origin' }).then(r => r.ok ? r.json() : null),
      ]);
      if (recRes?.reconciliations) setRecons(recRes.reconciliations);
      if (ctrlRes?.logs) setCtrlLogs(ctrlRes.logs);
      if (trRes?.transfers) setTransfers(trRes.transfers);
      if (woRes?.write_offs) setWriteOffs(woRes.write_offs);
      if (shRes) {
        setShiftSummary(shRes);
        if (countedCash === '' && shRes.expected_cash !== undefined) {
          setCountedCash(String(shRes.expected_cash));
        }
      }
    } catch {
      // ignore transient network errors
    }
  };

  useEffect(() => {
    loadTabData();
  }, [storeId, shiftDate, ctrlDate]);

  const selectedReconBatch = batches.find(b => b.id === reconBatchId);
  const systemQty = selectedReconBatch ? Number(selectedReconBatch.current_stock_base || 0) : 0;
  const parsedCounted = countedQty === '' ? systemQty : Math.max(0, parseFloat(countedQty) || 0);
  const reconVariance = Number((parsedCounted - systemQty).toFixed(3));

  const activeTransferBatches = batches.filter(
    b => b.status === 'active' && Number(b.current_stock_base) > 0 && calculateDaysUntilExpiry(b.expiry_date) > 0
  );

  const medNameForBatch = (medId: string) => medicines.find(m => m.id === medId)?.brand_name || 'Medicine';

  const handlePostReconciliation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconBatchId) {
      toast.error('Select a medicine batch to reconcile.');
      return;
    }
    setSavingRecon(true);
    try {
      const res = await fetch('/api/pharmacy/reconciliations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(csrf ? { 'X-CSRF-TOKEN': csrf } : {}),
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          store_id: storeId,
          batch_id: reconBatchId,
          counted_qty_base: parsedCounted,
          reason_code: reasonCode,
          notes: reconNotes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.message || json?.error || 'Reconciliation failed');
      toast.success('Physical stock reconciliation posted!');
      setCountedQty('');
      setReconNotes('');
      onStockChanged();
      loadTabData();
    } catch (err: any) {
      toast.error(err?.message || 'Reconciliation error');
    } finally {
      setSavingRecon(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferBatchId) {
      toast.error('Select an active non-expired batch.');
      return;
    }
    setSavingTransfer(true);
    try {
      const res = await fetch('/api/pharmacy/batch-transfers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(csrf ? { 'X-CSRF-TOKEN': csrf } : {}),
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          store_id: storeId,
          from_batch_id: transferBatchId,
          to_location: toLocation,
          quantity_base: parseFloat(transferQty) || 0,
          notes: transferNotes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.message || json?.error || 'Transfer failed');
      toast.success(`Transferred ${json.transfer.quantity_base} base units to ${json.transfer.to_location}`);
      setTransferNotes('');
      onStockChanged();
      loadTabData();
    } catch (err: any) {
      toast.error(err?.message || 'Transfer failed');
    } finally {
      setSavingTransfer(false);
    }
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setClosingShift(true);
    try {
      const res = await fetch('/api/pharmacy/shift-close', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(csrf ? { 'X-CSRF-TOKEN': csrf } : {}),
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          store_id: storeId,
          shift_date: shiftDate,
          counted_cash: parseFloat(countedCash) || 0,
          notes: shiftNotes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.message || json?.error || 'Failed to close shift');
      toast.success(`Shift closed for ${shiftDate} (Variance: ${formatCurrency(json.shift_close.cash_variance)})`);
      setShiftNotes('');
      loadTabData();
    } catch (err: any) {
      toast.error(err?.message || 'Shift close failed');
    } finally {
      setClosingShift(false);
    }
  };

  const handleExportControlledCsv = () => {
    downloadCsv(
      `controlled-medications-log-${new Date().toISOString().split('T')[0]}.csv`,
      ['Date', 'Event', 'Medicine', 'Batch', 'Base Qty', 'Patient', 'Prescriber', 'Staff', 'Notes'],
      ctrlLogs.map(l => [
        l.created_at,
        l.event_type,
        l.medicine_name,
        l.batch_number || '',
        l.quantity_base,
        l.patient_name || '',
        l.prescriber_name || '',
        l.staff_name || '',
        l.notes || '',
      ])
    );
  };

  return (
    <div className="p-5 rounded-md border border-border bg-card space-y-4">
      {!section && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-foreground">Pharmacy Operations, Compliance &amp; Closing</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Physical stock reconciliation, controlled/high-alert register, batch transfers, and end-of-day shift close.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 bg-muted/40 p-1 rounded-xl border border-border">
            {[
              { id: 'reconciliation', label: 'Stock Reconciliation', icon: ClipboardCheck },
              { id: 'controlled', label: 'Controlled / High-Alert Log', icon: ShieldAlert },
              { id: 'transfers', label: 'Batch / Location Transfer', icon: ArrowLeftRight },
              { id: 'writeoffs', label: 'Write-Off Log', icon: Trash2 },
              { id: 'shift', label: 'End-of-Day Shift Close', icon: CalendarCheck },
            ].map(t => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                    activeTab === t.id
                      ? 'bg-card text-foreground shadow-sm border border-border'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon size={13} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!canManagePharmacyOps && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
          <AlertTriangle size={14} className="shrink-0" />
          <span>
            Role restriction: Your role (<strong>{user?.role || 'staff'}</strong>) has view-only access. Pharmacist or Manager permissions are required to post reconciliations, write-offs, or shift closes.
          </span>
        </div>
      )}

      {/* 1. Stock Reconciliation */}
      {activeTab === 'reconciliation' && (
        <div className="space-y-4 text-xs">
          <form onSubmit={handlePostReconciliation} className="grid grid-cols-1 md:grid-cols-5 gap-3 p-4 rounded-2xl bg-muted/20 border border-border items-end">
            <div className="md:col-span-2 space-y-1">
              <label className="font-bold text-muted-foreground">Select Medicine Batch *</label>
              <select
                value={reconBatchId}
                onChange={e => {
                  setReconBatchId(e.target.value);
                  const b = batches.find(x => x.id === e.target.value);
                  setCountedQty(b ? String(b.current_stock_base) : '');
                }}
                className="w-full px-3 h-9 rounded-xl border border-input bg-background font-semibold"
              >
                <option value="">-- Choose Batch --</option>
                {batches.map(b => (
                  <option key={b.id} value={b.id}>
                    {medNameForBatch(b.medicine_id)} • Lot {b.batch_number} (Sys: {b.current_stock_base} base)
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold text-muted-foreground">Counted Base Qty *</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={countedQty}
                onChange={e => setCountedQty(e.target.value)}
                className="w-full px-3 h-9 rounded-xl border border-input bg-background font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-muted-foreground">Reason Code *</label>
              <select
                value={reasonCode}
                onChange={e => setReasonCode(e.target.value)}
                className="w-full px-3 h-9 rounded-xl border border-input bg-background font-semibold"
              >
                <option value="Count Correction">Count Correction</option>
                <option value="Damaged">Damaged</option>
                <option value="Lost/Shrinkage">Lost / Shrinkage</option>
                <option value="Expired Write-off">Expired Write-off</option>
                <option value="Found Stock">Found Stock</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={savingRecon || !reconBatchId}
              className="h-9 px-4 rounded-xl bg-primary text-primary-foreground font-bold disabled:opacity-50"
            >
              {savingRecon ? 'Posting...' : `Post (Var: ${reconVariance >= 0 ? '+' : ''}${reconVariance})`}
            </button>
          </form>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  `pharmacy-stock-reconciliations-${new Date().toISOString().split('T')[0]}.csv`,
                  ['Date', 'Medicine', 'Batch', 'System Qty', 'Counted Qty', 'Variance', 'Reason', 'Reconciled By'],
                  recons.map(r => [r.created_at, r.medicine_name, r.batch_number, r.system_qty_base, r.counted_qty_base, r.variance_base, r.reason_code, r.reconciled_by])
                )
              }
              className="px-3 h-8 rounded-xl border border-border bg-card font-bold flex items-center gap-1.5 hover:bg-muted"
            >
              <Download size={13} /> Export CSV
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[10px] font-bold uppercase text-muted-foreground">
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Medicine / Batch</th>
                  <th className="py-2 px-3 text-right">System</th>
                  <th className="py-2 px-3 text-right">Counted</th>
                  <th className="py-2 px-3 text-right">Variance</th>
                  <th className="py-2 px-3">Reason</th>
                  <th className="py-2 px-3">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {recons.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-muted-foreground">No physical stock reconciliations recorded yet.</td>
                  </tr>
                ) : (
                  recons.map(r => (
                    <tr key={r.id}>
                      <td className="py-2 px-3 text-muted-foreground">{new Date(r.created_at).toLocaleDateString()}</td>
                      <td className="py-2 px-3 font-bold">{r.medicine_name} <span className="font-mono text-muted-foreground">({r.batch_number})</span></td>
                      <td className="py-2 px-3 text-right">{r.system_qty_base}</td>
                      <td className="py-2 px-3 text-right font-bold">{r.counted_qty_base}</td>
                      <td className={`py-2 px-3 text-right font-bold ${Number(r.variance_base) < 0 ? 'text-rose-600' : Number(r.variance_base) > 0 ? 'text-emerald-600' : ''}`}>
                        {Number(r.variance_base) > 0 ? `+${r.variance_base}` : r.variance_base}
                      </td>
                      <td className="py-2 px-3">{r.reason_code}</td>
                      <td className="py-2 px-3 text-muted-foreground">{r.reconciled_by}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. Controlled / High-Alert Log */}
      {activeTab === 'controlled' && (
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-1 min-w-[220px]">
              <div className="relative flex-1 max-w-xs">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={ctrlSearch}
                  onChange={e => setCtrlSearch(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && loadTabData()}
                  placeholder="Filter medicine, patient, prescriber..."
                  className="w-full pl-8 pr-3 h-8 rounded-xl border border-input bg-background"
                />
              </div>
              <input
                type="date"
                value={ctrlDate}
                onChange={e => setCtrlDate(e.target.value)}
                className="px-2.5 h-8 rounded-xl border border-input bg-background"
              />
              <button type="button" onClick={loadTabData} className="px-3 h-8 rounded-xl bg-muted font-bold">
                Filter
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={handleExportControlledCsv} className="px-3 h-8 rounded-xl border border-border bg-card font-bold flex items-center gap-1.5">
                <Download size={13} /> Export CSV
              </button>
              <button type="button" onClick={() => window.print()} className="px-3 h-8 rounded-xl border border-border bg-card font-bold flex items-center gap-1.5">
                <Printer size={13} /> Print Log
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[10px] font-bold uppercase text-muted-foreground">
                  <th className="py-2 px-3">Timestamp</th>
                  <th className="py-2 px-3">Event</th>
                  <th className="py-2 px-3">Medicine / Lot</th>
                  <th className="py-2 px-3 text-right">Qty (Base)</th>
                  <th className="py-2 px-3">Patient</th>
                  <th className="py-2 px-3">Prescriber</th>
                  <th className="py-2 px-3">Staff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {ctrlLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-muted-foreground">
                      No controlled or high-alert medication events recorded yet. Flag drugs in Drug Catalog to track them automatically.
                    </td>
                  </tr>
                ) : (
                  ctrlLogs.map(l => (
                    <tr key={l.id}>
                      <td className="py-2 px-3 text-muted-foreground">{new Date(l.created_at).toLocaleString()}</td>
                      <td className="py-2 px-3 uppercase font-bold text-[10px]">{l.event_type}</td>
                      <td className="py-2 px-3 font-bold">{l.medicine_name} {l.batch_number ? `(${l.batch_number})` : ''}</td>
                      <td className="py-2 px-3 text-right font-bold">{l.quantity_base}</td>
                      <td className="py-2 px-3">{l.patient_name || '—'}</td>
                      <td className="py-2 px-3">{l.prescriber_name || '—'}</td>
                      <td className="py-2 px-3 text-muted-foreground">{l.staff_name || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. Batch / Location Transfer */}
      {activeTab === 'transfers' && (
        <div className="space-y-4 text-xs">
          <form onSubmit={handleTransfer} className="grid grid-cols-1 md:grid-cols-5 gap-3 p-4 rounded-2xl bg-muted/20 border border-border items-end">
            <div className="md:col-span-2 space-y-1">
              <label className="font-bold text-muted-foreground">Source Active Batch *</label>
              <select
                value={transferBatchId}
                onChange={e => setTransferBatchId(e.target.value)}
                className="w-full px-3 h-9 rounded-xl border border-input bg-background font-semibold"
              >
                <option value="">-- Choose Non-Expired Batch --</option>
                {activeTransferBatches.map(b => (
                  <option key={b.id} value={b.id}>
                    {medNameForBatch(b.medicine_id)} • Lot {b.batch_number} ({b.location_bin || 'Main Dispensary'} • {b.current_stock_base} base)
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold text-muted-foreground">Destination Location / Bin *</label>
              <input
                type="text"
                required
                value={toLocation}
                onChange={e => setToLocation(e.target.value)}
                className="w-full px-3 h-9 rounded-xl border border-input bg-background font-semibold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-muted-foreground">Qty (Base Units) *</label>
              <input
                type="number"
                min="0.001"
                step="0.01"
                required
                value={transferQty}
                onChange={e => setTransferQty(e.target.value)}
                className="w-full px-3 h-9 rounded-xl border border-input bg-background font-bold"
              />
            </div>
            <button
              type="submit"
              disabled={savingTransfer || !transferBatchId}
              className="h-9 px-4 rounded-xl bg-primary text-primary-foreground font-bold disabled:opacity-50"
            >
              {savingTransfer ? 'Transferring...' : 'Transfer Stock'}
            </button>
          </form>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  `pharmacy-batch-transfers-${new Date().toISOString().split('T')[0]}.csv`,
                  ['Date', 'Medicine', 'Batch', 'From Location', 'To Location', 'Qty Base', 'Transferred By'],
                  transfers.map(t => [t.created_at, t.medicine_name, t.batch_number, t.from_location, t.to_location, t.quantity_base, t.transferred_by])
                )
              }
              className="px-3 h-8 rounded-xl border border-border bg-card font-bold flex items-center gap-1.5 hover:bg-muted"
            >
              <Download size={13} /> Export CSV
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[10px] font-bold uppercase text-muted-foreground">
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Medicine / Lot</th>
                  <th className="py-2 px-3">From</th>
                  <th className="py-2 px-3">To</th>
                  <th className="py-2 px-3 text-right">Base Qty</th>
                  <th className="py-2 px-3">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {transfers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-muted-foreground">No batch/location transfers recorded yet.</td>
                  </tr>
                ) : (
                  transfers.map(t => (
                    <tr key={t.id}>
                      <td className="py-2 px-3 text-muted-foreground">{new Date(t.created_at).toLocaleDateString()}</td>
                      <td className="py-2 px-3 font-bold">{t.medicine_name} <span className="font-mono text-muted-foreground">({t.batch_number})</span></td>
                      <td className="py-2 px-3">{t.from_location}</td>
                      <td className="py-2 px-3 font-semibold text-primary">{t.to_location}</td>
                      <td className="py-2 px-3 text-right font-bold">{t.quantity_base}</td>
                      <td className="py-2 px-3 text-muted-foreground">{t.transferred_by}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. Quarantined / Expired & Damaged Write-Off Log */}
      {activeTab === 'writeoffs' && (
        <div className="space-y-4 text-xs">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!canManagePharmacyOps) {
                toast.error('Your role does not have permission to write off stock.');
                return;
              }
              if (!woBatchId) {
                toast.error('Select a batch to write off.');
                return;
              }
              setSavingWriteOff(true);
              try {
                const res = await fetch('/api/pharmacy/write-offs', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    ...(csrf ? { 'X-CSRF-TOKEN': csrf } : {}),
                  },
                  credentials: 'same-origin',
                  body: JSON.stringify({
                    store_id: storeId,
                    batch_id: woBatchId,
                    quantity_base: parseFloat(woQty) || 0,
                    reason_code: woReason,
                    notes: woNotes.trim() || null,
                  }),
                });
                const json = await res.json();
                if (!res.ok) throw new Error(json?.message || json?.error || 'Write-off failed');
                toast.success(`Write-off recorded (${formatCurrency(json.write_off.total_value)})`);
                setWoQty('');
                setWoNotes('');
                onStockChanged();
                loadTabData();
              } catch (err: any) {
                toast.error(err?.message || 'Write-off failed');
              } finally {
                setSavingWriteOff(false);
              }
            }}
            className="grid grid-cols-1 md:grid-cols-5 gap-3 p-4 rounded-2xl bg-muted/20 border border-border items-end"
          >
            <div className="md:col-span-2 space-y-1">
              <label className="font-bold text-muted-foreground">Expired / Quarantined / Damaged Batch *</label>
              <select
                value={woBatchId}
                onChange={e => {
                  setWoBatchId(e.target.value);
                  const b = batches.find(x => x.id === e.target.value);
                  setWoQty(b ? String(b.current_stock_base) : '');
                }}
                className="w-full px-3 h-9 rounded-xl border border-input bg-background font-semibold"
              >
                <option value="">-- Choose Batch with Stock --</option>
                {batches
                  .filter(b => Number(b.current_stock_base) > 0)
                  .map(b => (
                    <option key={b.id} value={b.id}>
                      {medNameForBatch(b.medicine_id)} • Lot {b.batch_number} ({b.status.toUpperCase()} • {b.current_stock_base} base)
                    </option>
                  ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold text-muted-foreground">Write-Off Base Qty *</label>
              <input
                type="number"
                min="0.001"
                step="0.01"
                required
                value={woQty}
                onChange={e => setWoQty(e.target.value)}
                className="w-full px-3 h-9 rounded-xl border border-input bg-background font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-muted-foreground">Reason *</label>
              <select
                value={woReason}
                onChange={e => setWoReason(e.target.value)}
                className="w-full px-3 h-9 rounded-xl border border-input bg-background font-semibold"
              >
                <option value="Expired Disposal">Expired Disposal</option>
                <option value="Damaged Stock">Damaged Stock</option>
                <option value="Quarantined Write-Off">Quarantined Write-Off</option>
                <option value="Contaminated / Recalled">Contaminated / Recalled</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={savingWriteOff || !woBatchId || !canManagePharmacyOps}
              className="h-9 px-4 rounded-xl bg-rose-600 text-white font-bold hover:bg-rose-700 disabled:opacity-50"
            >
              {savingWriteOff ? 'Posting...' : 'Write Off Stock'}
            </button>
          </form>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  `pharmacy-write-offs-${new Date().toISOString().split('T')[0]}.csv`,
                  ['Date', 'Medicine', 'Batch', 'Reason', 'Qty Base', 'Loss Value', 'Written Off By'],
                  writeOffs.map(w => [w.created_at, w.medicine_name, w.batch_number, w.reason_code, w.quantity_base, w.total_value, w.written_off_by])
                )
              }
              className="px-3 h-8 rounded-xl border border-border bg-card font-bold flex items-center gap-1.5 hover:bg-muted"
            >
              <Download size={13} /> Export CSV
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[10px] font-bold uppercase text-muted-foreground">
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Medicine / Batch</th>
                  <th className="py-2 px-3">Reason</th>
                  <th className="py-2 px-3 text-right">Qty (Base)</th>
                  <th className="py-2 px-3 text-right">Loss Value</th>
                  <th className="py-2 px-3">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {writeOffs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-muted-foreground">No expired or damaged write-offs recorded yet.</td>
                  </tr>
                ) : (
                  writeOffs.map(w => (
                    <tr key={w.id}>
                      <td className="py-2 px-3 text-muted-foreground">{new Date(w.created_at).toLocaleDateString()}</td>
                      <td className="py-2 px-3 font-bold">{w.medicine_name} <span className="font-mono text-muted-foreground">({w.batch_number})</span></td>
                      <td className="py-2 px-3">{w.reason_code}</td>
                      <td className="py-2 px-3 text-right font-bold text-rose-600">-{w.quantity_base}</td>
                      <td className="py-2 px-3 text-right font-bold text-rose-600">{formatCurrency(w.total_value)}</td>
                      <td className="py-2 px-3 text-muted-foreground">{w.written_off_by}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. End-of-Day / Shift Close */}
      {activeTab === 'shift' && (
        <div className="space-y-4 text-xs">
          <div className="flex items-center gap-3">
            <label className="font-bold text-muted-foreground">Shift Date:</label>
            <input
              type="date"
              value={shiftDate}
              onChange={e => setShiftDate(e.target.value)}
              className="px-3 h-8 rounded-xl border border-input bg-background font-semibold"
            />
          </div>

          {shiftSummary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-muted/20 border border-border">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Receipts / Rx</p>
                <p className="text-base font-black text-foreground mt-0.5">
                  {shiftSummary.total_receipts} / {shiftSummary.prescriptions_dispensed} Rx
                </p>
              </div>
              <div className="p-3 rounded-xl bg-muted/20 border border-border">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Net Sales</p>
                <p className="text-base font-black text-foreground mt-0.5">{formatCurrency(shiftSummary.net_sales)}</p>
              </div>
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                <p className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Cash Collected</p>
                <p className="text-base font-black text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {formatCurrency(shiftSummary.cash_collected)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                <p className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400">Credit / Refunds</p>
                <p className="text-base font-black text-amber-700 dark:text-amber-400 mt-0.5">
                  {formatCurrency(shiftSummary.credit_issued)} / -{formatCurrency(shiftSummary.returns_refunded)}
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleCloseShift} className="grid grid-cols-1 md:grid-cols-4 gap-3 p-4 rounded-2xl bg-muted/20 border border-border items-end">
            <div className="space-y-1">
              <label className="font-bold text-muted-foreground">Expected Cash</label>
              <div className="h-9 px-3 rounded-xl border border-border bg-muted/40 flex items-center font-black text-foreground">
                {formatCurrency(shiftSummary?.expected_cash || 0)}
              </div>
            </div>
            <div className="space-y-1">
              <label className="font-bold text-muted-foreground">Counted Drawer Cash *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={countedCash}
                onChange={e => setCountedCash(e.target.value)}
                className="w-full px-3 h-9 rounded-xl border border-input bg-background font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-muted-foreground">Shift Notes</label>
              <input
                type="text"
                value={shiftNotes}
                onChange={e => setShiftNotes(e.target.value)}
                placeholder="Handover notes..."
                className="w-full px-3 h-9 rounded-xl border border-input bg-background"
              />
            </div>
            <button
              type="submit"
              disabled={closingShift}
              className="h-9 px-4 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 size={14} />
              <span>{closingShift ? 'Closing...' : 'Close Shift'}</span>
            </button>
          </form>

          {shiftSummary?.recent_closes?.length > 0 && (
            <div className="space-y-2">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      `pharmacy-shift-closes-${new Date().toISOString().split('T')[0]}.csv`,
                      ['Shift Date', 'Receipts', 'Net Sales', 'Cash Collected', 'Credit Issued', 'Refunds', 'Expected Cash', 'Counted Cash', 'Variance', 'Closed By'],
                      shiftSummary.recent_closes.map((sc: any) => [
                        sc.shift_date,
                        sc.total_receipts,
                        sc.net_sales,
                        sc.cash_collected,
                        sc.credit_issued,
                        sc.returns_refunded,
                        sc.expected_cash,
                        sc.counted_cash,
                        sc.cash_variance,
                        sc.closed_by,
                      ])
                    )
                  }
                  className="px-3 h-8 rounded-xl border border-border bg-card font-bold flex items-center gap-1.5 hover:bg-muted"
                >
                  <Download size={13} /> Export CSV
                </button>
              </div>
              <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-[10px] font-bold uppercase text-muted-foreground">
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3 text-right">Receipts</th>
                    <th className="py-2 px-3 text-right">Net Sales</th>
                    <th className="py-2 px-3 text-right">Expected Cash</th>
                    <th className="py-2 px-3 text-right">Counted Cash</th>
                    <th className="py-2 px-3 text-right">Variance</th>
                    <th className="py-2 px-3">Closed By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {shiftSummary.recent_closes.map((sc: any) => (
                    <tr key={sc.id}>
                      <td className="py-2 px-3 font-bold">{sc.shift_date}</td>
                      <td className="py-2 px-3 text-right">{sc.total_receipts}</td>
                      <td className="py-2 px-3 text-right font-bold">{formatCurrency(sc.net_sales)}</td>
                      <td className="py-2 px-3 text-right">{formatCurrency(sc.expected_cash)}</td>
                      <td className="py-2 px-3 text-right font-bold">{formatCurrency(sc.counted_cash)}</td>
                      <td className={`py-2 px-3 text-right font-bold ${Number(sc.cash_variance) < 0 ? 'text-rose-600' : Number(sc.cash_variance) > 0 ? 'text-emerald-600' : ''}`}>
                        {formatCurrency(sc.cash_variance)}
                      </td>
                      <td className="py-2 px-3 text-muted-foreground">{sc.closed_by}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

