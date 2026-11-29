import { useState } from 'react';
import {
  CheckCircle2,
  Printer,
  Share2,
  Download,
  FileText,
  Receipt,
  X,
  Pill,
} from 'lucide-react';
import { printReceipt, shareReceipt, type ReceiptFormat } from '@/lib/receipt-printer';
import { printDispensingLabel } from '@/lib/dispensing-label';
import { toast } from 'sonner';
import type { Store, Customer, PaymentSplit } from '@/types';

export interface UnifiedReceiptItem {
  id?: string;
  item_id?: string;
  item_name?: string;
  medicine_name?: string;
  unit_name?: string | null;
  quantity: number;
  sell_price?: number;
  unit_price?: number;
  cost_price?: number;
  line_total?: number;
  total_price?: number;
  batch_number?: string | null;
  expiry_date?: string | null;
  directions?: string | null;
}

export interface UnifiedReceiptSale {
  id?: string;
  store_id?: string;
  receipt_no?: string;
  invoice_number?: string;
  customer_id?: string | null;
  patient_name?: string | null;
  dispensed_by?: string | null;
  sale_type?: string;
  subtotal?: number;
  total_amount?: number;
  discount?: number;
  discount_amount?: number;
  tax?: number;
  tax_rate?: number;
  total?: number;
  net_amount?: number;
  paid_amount?: number;
  outstanding_amount?: number;
  balance_amount?: number;
  status?: string;
  payment_account_id?: string | null;
  payment_method?: string | null;
  payment_splits?: PaymentSplit[];
  sold_at?: string;
  created_at?: string;
  is_pharmacy_sale?: boolean;
}

export interface UnifiedReceiptProps {
  sale: UnifiedReceiptSale;
  items: UnifiedReceiptItem[];
  customer?: Partial<Customer> | { name: string; phone?: string } | null;
  store?: Partial<Store> | null;
  cashierName?: string;
  formatCurrency: (amount: number) => string;
  paymentMethod?: string;
  paymentSplits?: PaymentSplit[];
  paidAtPos?: number;
  title?: string;
  showSuccessBadge?: boolean;
  isLoadingItems?: boolean;
}

function buildPrinterPayload(props: UnifiedReceiptProps) {
  const { sale, items, customer, store, cashierName, formatCurrency, paymentMethod, paymentSplits } = props;
  const receiptNo = sale.receipt_no || sale.invoice_number || 'RECEIPT';
  const subtotal = Number(sale.subtotal ?? sale.total_amount ?? sale.net_amount ?? sale.total ?? 0);
  const discount = Number(sale.discount ?? sale.discount_amount ?? 0);
  const tax = Number(sale.tax ?? 0);
  const total = Number(sale.total ?? sale.net_amount ?? sale.total_amount ?? 0);
  const paid = Number(sale.paid_amount ?? 0);
  const outstanding = Number(sale.outstanding_amount ?? sale.balance_amount ?? Math.max(0, total - paid));

  return {
    sale: {
      id: sale.id || '',
      store_id: sale.store_id || store?.id || '',
      receipt_no: receiptNo,
      customer_id: sale.customer_id || null,
      staff_user_id: '',
      sale_type: (sale.sale_type || (outstanding > 0 ? 'credit' : 'cash')) as any,
      subtotal,
      discount,
      tax,
      tax_rate: sale.tax_rate,
      total,
      paid_amount: paid,
      outstanding_amount: outstanding,
      status: (sale.status || 'completed') as any,
      payment_account_id: sale.payment_account_id || null,
      sold_at: sale.sold_at || sale.created_at || new Date().toISOString(),
      payment_splits: paymentSplits,
    },
    items: items.map((it, idx) => {
      const qty = Number(it.quantity || 1);
      const unitPrice = Number(it.sell_price ?? it.unit_price ?? 0);
      const lineTotal = Number(it.line_total ?? it.total_price ?? qty * unitPrice);
      const baseName = it.item_name || it.medicine_name || 'Item';
      const hasUnitInName = it.unit_name && baseName.toLowerCase().includes(it.unit_name.toLowerCase());
      const displayName = it.unit_name && !hasUnitInName ? `${baseName} (${it.unit_name})` : baseName;
      return {
        id: it.id || `item-${idx}`,
        sale_id: sale.id || '',
        item_id: it.item_id || '',
        item_name: displayName,
        quantity: qty,
        cost_price: Number(it.cost_price || 0),
        sell_price: unitPrice,
        line_total: lineTotal,
        batch_number: it.batch_number || null,
        expiry_date: it.expiry_date || null,
      };
    }),
    customer: customer ? ({ id: '', store_id: '', name: customer.name || 'Walk-in', phone: customer.phone || '', balance: 0 } as Customer) : null,
    store: (store || { id: '', store_name: 'Store', store_code: '', currency: 'USD', tax_rate: 0 }) as Store,
    cashierName: cashierName || sale.dispensed_by || 'Staff',
    formatCurrency,
    paymentMethod: paymentMethod || sale.payment_method || sale.sale_type || 'Cash',
    paymentSplits: paymentSplits || sale.payment_splits || [],
  };
}

export function UnifiedReceiptCard(props: UnifiedReceiptProps) {
  const {
    sale,
    items,
    customer,
    store,
    cashierName,
    formatCurrency,
    paymentMethod,
    paymentSplits,
    paidAtPos,
    title,
    showSuccessBadge = false,
    isLoadingItems = false,
  } = props;

  const receiptNo = sale.receipt_no || sale.invoice_number || '—';
  const dateVal = sale.sold_at || sale.created_at;
  const formattedDate = dateVal ? new Date(dateVal).toLocaleString() : new Date().toLocaleString();
  const isPharmacy = Boolean(sale.is_pharmacy_sale || String(receiptNo).startsWith('DISP-'));
  const resolvedCashier = cashierName || sale.dispensed_by || '';
  const resolvedCustomerName = customer?.name || sale.patient_name || '';
  const resolvedCustomerPhone = customer && 'phone' in customer ? customer.phone : '';

  const subtotal = Number(sale.subtotal ?? sale.total_amount ?? sale.net_amount ?? sale.total ?? 0);
  const discount = Number(sale.discount ?? sale.discount_amount ?? 0);
  const tax = Number(sale.tax ?? 0);
  const total = Number(sale.total ?? sale.net_amount ?? sale.total_amount ?? 0);
  const paidAmount = Number(sale.paid_amount ?? 0);
  const balanceDue = Number(sale.outstanding_amount ?? sale.balance_amount ?? Math.max(0, total - paidAmount));
  const splits = (paymentSplits && paymentSplits.length > 0 ? paymentSplits : sale.payment_splits) || [];
  const resolvedMethod = paymentMethod || sale.payment_method || sale.sale_type || 'Cash';

  const storeName = store?.store_name || (isPharmacy ? 'Pharmacy Dispensary' : 'Store');
  const storeLogo = store?.logo_url || '';
  const storeInitials = storeName.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'ST';

  return (
    <div className="space-y-4">
      {showSuccessBadge && (
        <div className="text-center space-y-1.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto">
            <CheckCircle2 size={24} />
          </div>
          <h3 className="font-black text-xl text-foreground">
            {title || (isPharmacy ? 'Dispensation Successful!' : 'Sale Complete')}
          </h3>
          <p className="text-xs font-mono text-muted-foreground">Invoice #{receiptNo}</p>
        </div>
      )}

      {/* Store Header */}
      <div className="text-center pb-4 border-b border-dashed border-border/70 space-y-1">
        {storeLogo ? (
          <div className="flex justify-center mb-2">
            <img src={storeLogo} alt={storeName} className="w-14 h-14 object-contain rounded-xl border border-border/50 bg-background p-1" />
          </div>
        ) : (
          <div className="flex justify-center mb-2">
            <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-black text-base">
              {isPharmacy ? <Pill size={20} /> : storeInitials}
            </div>
          </div>
        )}
        <h4 className="text-base font-black text-foreground leading-tight">{storeName}</h4>
        {store?.location && <p className="text-xs text-muted-foreground">{store.location}</p>}
        {store?.phone && <p className="text-xs text-muted-foreground">Tel: {store.phone}</p>}

        <div className="pt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] font-mono text-muted-foreground">
          <span>#{receiptNo}</span>
          <span>&bull;</span>
          <span>{formattedDate}</span>
        </div>

        {resolvedCashier && (
          <p className="text-[11px] text-muted-foreground">
            {isPharmacy ? 'Dispensed By:' : 'Cashier:'}{' '}
            <span className="font-bold text-foreground">{resolvedCashier}</span>
          </p>
        )}

        {resolvedCustomerName && (
          <div className="mt-2 text-xs font-bold text-foreground bg-muted/40 py-1 px-3 rounded-lg inline-block">
            {isPharmacy ? 'Patient:' : 'Customer:'} {resolvedCustomerName}
            {resolvedCustomerPhone ? ` (${resolvedCustomerPhone})` : ''}
          </div>
        )}
      </div>

      {/* Line Items */}
      <div className="space-y-2.5 pb-4 border-b border-dashed border-border/70">
        <div className="flex justify-between text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
          <span>Item</span>
          <span>Total</span>
        </div>

        {isLoadingItems ? (
          <p className="text-xs text-muted-foreground text-center py-3">Loading line items...</p>
        ) : items.length === 0 ? (
          <p className="text-xs text-muted-foreground italic text-center py-2">No line items recorded.</p>
        ) : (
          items.map((item, idx) => {
            const qty = Number(item.quantity || 1);
            const unitPrice = Number(item.sell_price ?? item.unit_price ?? 0);
            const lineTotal = Number(item.line_total ?? item.total_price ?? qty * unitPrice);
            const baseName = item.item_name || item.medicine_name || 'Item';
            const hasUnitInName = item.unit_name && baseName.toLowerCase().includes(item.unit_name.toLowerCase());
            const displayName = item.unit_name && !hasUnitInName ? `${baseName} (${item.unit_name})` : baseName;

            return (
              <div key={item.id || idx} className="flex justify-between items-start text-xs gap-2">
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-foreground leading-snug">{displayName}</p>
                  <p className="text-[10px] text-muted-foreground font-medium">
                    {qty} × {formatCurrency(unitPrice)}
                    {item.batch_number && item.batch_number !== 'N/A' ? ` • Lot: ${item.batch_number}` : ''}
                    {item.expiry_date ? ` (Exp: ${item.expiry_date})` : ''}
                  </p>
                  {isPharmacy && (
                    <button
                      type="button"
                      onClick={() =>
                        printDispensingLabel({
                          storeName,
                          storePhone: store?.phone || undefined,
                          patientName: resolvedCustomerName || 'Walk-in Patient',
                          medicineName: displayName,
                          directions: item.directions || undefined,
                          quantity: qty,
                          unitName: item.unit_name || undefined,
                          batchNumber: item.batch_number,
                          expiryDate: item.expiry_date,
                          dispensedDate: dateVal,
                        })
                      }
                      className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-muted hover:bg-muted/80 text-[10px] font-bold text-foreground border border-border"
                    >
                      <Printer size={10} /> Print Label
                    </button>
                  )}
                </div>
                <span className="font-bold text-foreground shrink-0">{formatCurrency(lineTotal)}</span>
              </div>
            );
          })
        )}
      </div>

      {/* Totals */}
      <div className="space-y-1.5 pb-4 border-b border-dashed border-border/70 text-xs">
        <div className="flex justify-between">
          <span className="text-muted-foreground font-medium">Subtotal</span>
          <span className="font-bold text-foreground">{formatCurrency(subtotal)}</span>
        </div>
        {tax > 0 && (
          <div className="flex justify-between">
            <span className="text-muted-foreground font-medium">
              Tax {sale.tax_rate ? `(${sale.tax_rate}%)` : ''}
            </span>
            <span className="font-bold text-foreground">{formatCurrency(tax)}</span>
          </div>
        )}
        {discount > 0 && (
          <div className="flex justify-between">
            <span className="text-muted-foreground font-medium">Discount</span>
            <span className="font-bold text-destructive">-{formatCurrency(discount)}</span>
          </div>
        )}
        <div className="flex justify-between text-base font-black pt-1.5 border-t border-border/50 text-foreground">
          <span>{isPharmacy ? 'Net Total' : 'Grand Total'}</span>
          <span>{formatCurrency(total)}</span>
        </div>
      </div>

      {/* Payment Breakdown */}
      <div className="p-3 bg-muted/30 rounded-xl space-y-1.5 text-xs border border-border/50">
        <div className="flex items-center justify-between mb-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Payment Details</p>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-muted text-muted-foreground uppercase">
            {resolvedMethod}
          </span>
        </div>

        {splits.length > 0 && (
          <div className="space-y-1 pb-1.5 mb-1.5 border-b border-border/40">
            {splits.map((sp, i) => (
              <div key={i} className="flex justify-between text-[11px]">
                <span className="text-muted-foreground font-medium">
                  {sp.account_name || sp.method}
                </span>
                <span className="font-bold text-foreground">{formatCurrency(Number(sp.amount || 0))}</span>
              </div>
            ))}
          </div>
        )}

        {typeof paidAtPos === 'number' && (
          <div className="flex justify-between">
            <span className="text-muted-foreground font-medium">Paid at POS</span>
            <span className="font-bold text-primary">{formatCurrency(paidAtPos)}</span>
          </div>
        )}

        <div className="flex justify-between">
          <span className="text-muted-foreground font-medium">Total Paid</span>
          <span className="font-bold text-success">{formatCurrency(paidAmount)}</span>
        </div>

        <div className="flex justify-between">
          <span className="text-muted-foreground font-medium">
            {isPharmacy && balanceDue > 0 ? 'Credit Balance (Deyn)' : 'Balance Due'}
          </span>
          <span className={`font-black ${balanceDue <= 0.0001 ? 'text-success' : 'text-destructive'}`}>
            {formatCurrency(balanceDue)}
          </span>
        </div>
      </div>
    </div>
  );
}

export interface UnifiedReceiptModalProps extends UnifiedReceiptProps {
  open: boolean;
  onClose: () => void;
  closeLabel?: string;
  showShare?: boolean;
  showPdf?: boolean;
}

export function UnifiedReceiptModal({
  open,
  onClose,
  closeLabel = 'Close',
  showShare = true,
  showPdf = true,
  ...cardProps
}: UnifiedReceiptModalProps) {
  const [showFormatPicker, setShowFormatPicker] = useState(false);

  if (!open) return null;

  const receiptNo = cardProps.sale.receipt_no || cardProps.sale.invoice_number || 'Receipt';
  const printerPayload = buildPrinterPayload(cardProps);

  const handlePrintFormat = (format: ReceiptFormat) => {
    printReceipt(printerPayload, format);
    setShowFormatPicker(false);
    toast.success('Print dialog opened');
  };

  const handleShare = async () => {
    const result = await shareReceipt(printerPayload);
    if (result === 'downloaded') toast.success(`Receipt-${receiptNo}.pdf downloaded — ready to share.`);
  };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
        <div className="bg-card rounded-3xl border border-border max-w-md w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
          {/* Modal Header */}
          <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-muted/20">
            <div className="flex items-center gap-2">
              <Receipt size={18} className="text-primary" />
              <h3 className="font-bold text-foreground text-sm">Receipt #{receiptNo}</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          {/* Receipt Body */}
          <div className="overflow-y-auto p-6">
            <UnifiedReceiptCard {...cardProps} />
          </div>

          {/* Modal Footer Actions */}
          <div className="p-4 border-t border-border bg-muted/20 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFormatPicker(true)}
              className="flex-1 py-2.5 px-3 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm hover:opacity-90 transition-opacity"
            >
              <Printer size={14} /> Print Receipt
            </button>
            {showPdf && (
              <button
                type="button"
                onClick={() => handlePrintFormat('a4')}
                title="Print / Save A4 PDF"
                className="py-2.5 px-3 rounded-xl border border-border bg-card text-foreground text-xs font-bold hover:bg-muted transition-colors flex items-center gap-1.5"
              >
                <Download size={14} /> PDF
              </button>
            )}
            {showShare && (
              <button
                type="button"
                onClick={handleShare}
                title="Share / Copy Receipt"
                className="py-2.5 px-3 rounded-xl border border-border bg-card text-foreground text-xs font-bold hover:bg-muted transition-colors flex items-center gap-1.5"
              >
                <Share2 size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-border bg-card text-foreground text-xs font-bold hover:bg-muted transition-colors"
            >
              {closeLabel}
            </button>
          </div>
        </div>
      </div>

      {/* Thermal / A4 Format Picker Modal */}
      {showFormatPicker && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-card rounded-3xl w-full max-w-sm shadow-2xl border border-border overflow-hidden">
            <div className="flex justify-between items-center px-6 py-4 border-b border-border bg-muted/10">
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <Printer size={16} className="text-primary" /> Choose Print Format
              </h3>
              <button
                type="button"
                onClick={() => setShowFormatPicker(false)}
                className="w-8 h-8 rounded-full bg-background border border-border flex items-center justify-center text-muted-foreground hover:text-foreground"
              >
                <X size={15} />
              </button>
            </div>
            <div className="p-5 space-y-2.5">
              <button
                type="button"
                onClick={() => handlePrintFormat('58mm')}
                className="w-full flex items-center gap-3 p-3.5 rounded-2xl border border-border hover:border-primary hover:bg-primary/5 transition-all text-left"
              >
                <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center shrink-0">
                  <Printer size={18} className="text-foreground" />
                </div>
                <div>
                  <p className="text-sm font-bold text-foreground">58mm Thermal</p>
                  <p className="text-xs text-muted-foreground">Compact receipt for small printers</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => handlePrintFormat('80mm')}
                className="w-full flex items-center gap-3 p-3.5 rounded-2xl border border-border hover:border-primary hover:bg-primary/5 transition-all text-left"
              >
                <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center shrink-0">
                  <Printer size={18} className="text-foreground" />
                </div>
                <div>
                  <p className="text-sm font-bold text-foreground">80mm Thermal</p>
                  <p className="text-xs text-muted-foreground">Standard POS thermal receipt</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => handlePrintFormat('a4')}
                className="w-full flex items-center gap-3 p-3.5 rounded-2xl border border-border hover:border-primary hover:bg-primary/5 transition-all text-left"
              >
                <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center shrink-0">
                  <FileText size={18} className="text-foreground" />
                </div>
                <div>
                  <p className="text-sm font-bold text-foreground">A4 Full Invoice</p>
                  <p className="text-xs text-muted-foreground">Formal invoice / Save as PDF</p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

