import { useState, useEffect } from 'react';
import { api } from '@/api';
import { toast } from 'sonner';
import { RotateCcw, Search, X, AlertTriangle, CheckCircle2, ArrowLeftRight } from 'lucide-react';
import type { PharmacyMedicine, PharmacyUnit, PharmacyBatch } from '@/lib/pharmacy';
import { calculateDaysUntilExpiry } from '@/lib/pharmacy';

interface PharmacyReturnModalProps {
  open: boolean;
  onClose: () => void;
  storeId: string;
  medicines: PharmacyMedicine[];
  units: PharmacyUnit[];
  batches: PharmacyBatch[];
  paymentAccounts: any[];
  formatCurrency: (amount: number) => string;
  onSuccess: () => void;
}

export default function PharmacyReturnModal({
  open,
  onClose,
  storeId,
  medicines,
  units,
  batches,
  paymentAccounts,
  formatCurrency,
  onSuccess,
}: PharmacyReturnModalProps) {
  const [recentSales, setRecentSales] = useState<any[]>([]);
  const [invoiceQuery, setInvoiceQuery] = useState('');
  const [selectedSale, setSelectedSale] = useState<any | null>(null);
  const [saleItems, setSaleItems] = useState<any[]>([]);
  const [returnQtyByItem, setReturnQtyByItem] = useState<Record<string, number>>({});
  const [conditionByItem, setConditionByItem] = useState<Record<string, 'unopened' | 'damaged_expired'>>({});
  const [actionType, setActionType] = useState<'refund' | 'credit' | 'exchange'>('refund');
  const [paymentAccountId, setPaymentAccountId] = useState('');
  const [exchangeMedId, setExchangeMedId] = useState('');
  const [exchangeQty, setExchangeQty] = useState(1);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !storeId) return;
    api
      .from('pharmacy_sales')
      .select('*')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data }) => {
        if (Array.isArray(data)) setRecentSales(data);
      });
    if (paymentAccounts.length > 0 && !paymentAccountId) {
      setPaymentAccountId(paymentAccounts[0].id);
    }
  }, [open, storeId]);

  if (!open) return null;

  const handleSelectSale = async (sale: any) => {
    setSelectedSale(sale);
    const { data } = await api
      .from('pharmacy_sale_items')
      .select('*')
      .eq('pharmacy_sale_id', sale.id);
    const itemsList = Array.isArray(data) ? data : [];
    setSaleItems(itemsList);
    const initQty: Record<string, number> = {};
    const initCond: Record<string, 'unopened' | 'damaged_expired'> = {};
    for (const it of itemsList) {
      initQty[it.id] = 0;
      const isExp = it.expiry_date && calculateDaysUntilExpiry(it.expiry_date) <= 0;
      initCond[it.id] = isExp ? 'damaged_expired' : 'unopened';
    }
    setReturnQtyByItem(initQty);
    setConditionByItem(initCond);
  };

  const handleLookupInvoice = async () => {
    const q = invoiceQuery.trim();
    if (!q) return;
    const localMatch = recentSales.find(
      s => String(s.invoice_number || '').toLowerCase() === q.toLowerCase()
    );
    if (localMatch) {
      await handleSelectSale(localMatch);
      return;
    }
    const { data } = await api
      .from('pharmacy_sales')
      .select('*')
      .eq('store_id', storeId)
      .eq('invoice_number', q)
      .single();
    if (data) {
      await handleSelectSale(data);
    } else {
      toast.error(`Invoice ${q} not found in this store.`);
    }
  };

  const selectedItems = saleItems.filter(it => (returnQtyByItem[it.id] || 0) > 0);
  const totalRefund = selectedItems.reduce(
    (sum, it) => sum + Number(returnQtyByItem[it.id] || 0) * Number(it.unit_price || 0),
    0
  );

  const exMed = medicines.find(m => m.id === exchangeMedId);
  const exUnits = exMed ? units.filter(u => u.medicine_id === exMed.id) : [];
  const exUnit = exUnits.find(u => u.is_default_selling) || exUnits[0];
  const exBatch = exMed
    ? batches
        .filter(b => b.medicine_id === exMed.id && b.status === 'active' && Number(b.current_stock_base) > 0 && calculateDaysUntilExpiry(b.expiry_date) > 0)
        .sort((a, b) => String(a.expiry_date).localeCompare(String(b.expiry_date)))[0]
    : undefined;

  const handleSubmit = async () => {
    if (!selectedSale || selectedItems.length === 0) {
      toast.error('Select at least one item and return quantity.');
      return;
    }
    if (actionType === 'exchange' && (!exMed || !exBatch)) {
      toast.error('Select an active, non-expired replacement medicine with available stock for exchange.');
      return;
    }

    setSubmitting(true);
    try {
      const acc = paymentAccounts.find(a => a.id === paymentAccountId);
      const csrf = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
      const payload: any = {
        store_id: storeId,
        pharmacy_sale_id: selectedSale.id,
        action_type: actionType,
        refund_method: acc ? acc.account_type?.toLowerCase() : 'cash',
        payment_account_id: paymentAccountId || null,
        notes: notes.trim() || null,
        items: selectedItems.map(it => ({
          pharmacy_sale_item_id: it.id,
          quantity: Number(returnQtyByItem[it.id]),
          condition: conditionByItem[it.id] || 'unopened',
        })),
      };

      if (actionType === 'exchange' && exMed && exBatch) {
        payload.exchange_items = [
          {
            medicine_id: exMed.id,
            batch_id: exBatch.id,
            medicine_name: exMed.brand_name,
            unit_name: exUnit?.unit_name || 'Unit',
            quantity: exchangeQty,
            multiplier_to_base: Number(exUnit?.multiplier_to_base || 1),
            unit_price: Number(exUnit?.price || 0),
          },
        ];
      }

      const res = await fetch('/api/pharmacy/returns', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(csrf ? { 'X-CSRF-TOKEN': csrf } : {}),
        },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.message || json?.error || 'Failed to process return');
      }

      const quarantinedCount = (json.items || []).filter((i: any) => i.stock_disposition === 'quarantined').length;
      toast.success(
        quarantinedCount > 0
          ? `Return processed (${formatCurrency(json.total_refund_amount)}). Expired/damaged items were quarantined (not restored to sellable stock).`
          : `Pharmacy ${actionType} processed for ${selectedSale.invoice_number} (${formatCurrency(json.total_refund_amount)}).`
      );
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Return failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-card border border-border rounded-3xl max-w-2xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <RotateCcw size={18} className="text-primary" />
            <h3 className="text-base font-black text-foreground">Pharmacy Return, Refund &amp; Exchange</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-full hover:bg-muted text-muted-foreground">
            <X size={16} />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-4 text-xs">
          {/* Lookup / Recent Invoices */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={invoiceQuery}
                onChange={e => setInvoiceQuery(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleLookupInvoice()}
                placeholder="Enter #DISP-... invoice number"
                className="w-full pl-9 pr-3 h-9 rounded-xl border border-input bg-background text-xs font-medium"
              />
            </div>
            <button
              type="button"
              onClick={handleLookupInvoice}
              className="px-4 h-9 rounded-xl bg-primary text-primary-foreground font-bold"
            >
              Find Invoice
            </button>
          </div>

          {!selectedSale && recentSales.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Recent Dispensing Invoices</p>
              <div className="max-h-44 overflow-y-auto divide-y divide-border border border-border rounded-2xl">
                {recentSales.map(s => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSelectSale(s)}
                    className="w-full px-4 py-2.5 text-left hover:bg-muted/40 flex items-center justify-between"
                  >
                    <div>
                      <span className="font-mono font-bold text-foreground">{s.invoice_number}</span>
                      <span className="text-muted-foreground ml-2">{s.patient_name || 'Walk-in'}</span>
                    </div>
                    <span className="font-bold text-foreground">{formatCurrency(Number(s.net_amount || 0))}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedSale && (
            <div className="space-y-4">
              <div className="p-3 rounded-2xl bg-muted/30 border border-border flex items-center justify-between">
                <div>
                  <p className="font-mono font-bold text-foreground text-sm">{selectedSale.invoice_number}</p>
                  <p className="text-muted-foreground">{selectedSale.patient_name || 'Walk-in Patient'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSale(null);
                    setSaleItems([]);
                  }}
                  className="text-primary font-bold hover:underline"
                >
                  Change Invoice
                </button>
              </div>

              {/* Line items */}
              <div className="divide-y divide-border border border-border rounded-2xl overflow-hidden">
                {saleItems.map(it => {
                  const isExp = it.expiry_date && calculateDaysUntilExpiry(it.expiry_date) <= 0;
                  return (
                    <div key={it.id} className="p-3.5 bg-card flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-foreground text-sm">{it.medicine_name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          Sold: {it.quantity} {it.unit_name} @ {formatCurrency(Number(it.unit_price || 0))}
                          {it.batch_number && it.batch_number !== 'N/A' ? ` • Lot: ${it.batch_number}` : ''}
                          {it.expiry_date ? ` (Exp: ${it.expiry_date})` : ''}
                        </p>
                        {isExp && (
                          <p className="text-[10px] font-bold text-rose-600 flex items-center gap-1 mt-0.5">
                            <AlertTriangle size={11} /> Expired batch — will be quarantined (never restored to sellable stock).
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          value={conditionByItem[it.id] || 'unopened'}
                          onChange={e => setConditionByItem(prev => ({ ...prev, [it.id]: e.target.value as any }))}
                          className="px-2 h-8 rounded-lg border border-input bg-background text-[11px] font-semibold"
                        >
                          <option value="unopened">Unopened / Valid</option>
                          <option value="damaged_expired">Damaged / Expired</option>
                        </select>
                        <input
                          type="number"
                          min={0}
                          max={Number(it.quantity)}
                          step="1"
                          value={returnQtyByItem[it.id] ?? 0}
                          onChange={e =>
                            setReturnQtyByItem(prev => ({
                              ...prev,
                              [it.id]: Math.max(0, Math.min(Number(it.quantity), parseFloat(e.target.value) || 0)),
                            }))
                          }
                          className="w-16 h-8 text-center rounded-lg border border-input bg-background font-bold"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Action Type */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'refund', label: 'Cash/Account Refund' },
                  { id: 'credit', label: 'Store Credit' },
                  { id: 'exchange', label: 'Exchange Medicine' },
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setActionType(opt.id as any)}
                    className={`py-2 px-3 rounded-xl border font-bold text-xs transition-colors ${
                      actionType === opt.id
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background text-foreground border-border hover:bg-muted'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {actionType === 'exchange' && (
                <div className="p-3.5 rounded-2xl bg-muted/20 border border-border space-y-2">
                  <p className="font-bold text-foreground flex items-center gap-1.5">
                    <ArrowLeftRight size={13} className="text-primary" /> Replacement Medicine (FEFO Active Stock)
                  </p>
                  <div className="flex gap-2">
                    <select
                      value={exchangeMedId}
                      onChange={e => setExchangeMedId(e.target.value)}
                      className="flex-1 px-3 h-9 rounded-xl border border-input bg-background font-semibold"
                    >
                      <option value="">-- Select replacement medicine --</option>
                      {medicines.map(m => (
                        <option key={m.id} value={m.id}>
                          {m.brand_name} ({m.generic_name})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={exchangeQty}
                      onChange={e => setExchangeQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="w-20 h-9 text-center rounded-xl border border-input bg-background font-bold"
                    />
                  </div>
                  {exMed && (
                    <p className="text-[11px] text-muted-foreground">
                      {exBatch
                        ? `FEFO Batch ${exBatch.batch_number} (Exp: ${exBatch.expiry_date}) • Unit price: ${formatCurrency(Number(exUnit?.price || 0))}`
                        : 'No active non-expired batch available for this medicine.'}
                    </p>
                  )}
                </div>
              )}

              {paymentAccounts.length > 0 && actionType !== 'credit' && (
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-muted-foreground">Account:</span>
                  <select
                    value={paymentAccountId}
                    onChange={e => setPaymentAccountId(e.target.value)}
                    className="flex-1 px-3 h-9 rounded-xl border border-input bg-background font-semibold"
                  >
                    {paymentAccounts.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.account_name} ({a.account_type})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <input
                type="text"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Return reason / notes (optional)"
                className="w-full px-3 h-9 rounded-xl border border-input bg-background"
              />
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-border bg-muted/20 flex items-center justify-between">
          <div className="text-xs">
            <span className="text-muted-foreground">Return Value: </span>
            <span className="font-black text-foreground text-sm">{formatCurrency(totalRefund)}</span>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-muted font-bold text-xs">
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || !selectedSale || selectedItems.length === 0}
              onClick={handleSubmit}
              className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-bold text-xs disabled:opacity-50 flex items-center gap-1.5"
            >
              <CheckCircle2 size={14} />
              <span>{submitting ? 'Processing...' : 'Confirm Return'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

