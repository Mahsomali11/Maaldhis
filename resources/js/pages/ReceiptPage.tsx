import { router } from '@inertiajs/react';
import { useApp } from '@/context/AppContext';
import { Check, Printer, Share2, Download, FileText, ArrowLeft, RotateCcw, Plus } from 'lucide-react';
import { useState, useEffect } from 'react';
import { printReceipt, shareReceipt, type ReceiptFormat } from '@/lib/receipt-printer';
import { toast } from 'sonner';
import { api as apiClient } from '@/api';
import { UnifiedReceiptCard } from '@/components/UnifiedReceipt';

export default function ReceiptPage({ saleId }: { saleId?: string }) {
  const { sales, saleItems, pharmacySales, pharmacySaleItems, customers, payments, currentStore, formatCurrency, user } = useApp();
  const navigate = (url: string) => router.visit(url);
  const [showFormatPicker, setShowFormatPicker] = useState(true);
  const [printAction, setPrintAction] = useState<'print' | 'download'>('print');
  const [paymentAccounts, setPaymentAccounts] = useState<any[]>([]);
  const [fetchedSale, setFetchedSale] = useState<any>(null);
  const [fetchedItems, setFetchedItems] = useState<any[]>([]);

  // Fetch payment accounts to correctly map the payment method name
  useEffect(() => {
    if (currentStore?.id) {
      apiClient.from('payment_accounts').select('*').eq('store_id', currentStore.id)
        .then(({ data }) => { if (data) setPaymentAccounts(data); });
    }
  }, [currentStore?.id]);

  const mapPharmacySale = (ps: any) => ({
    id: ps.id,
    store_id: ps.store_id,
    receipt_no: ps.invoice_number,
    customer_id: ps.patient_id || null,
    patient_name: ps.patient_name || 'Walk-in Patient',
    staff_user_id: '',
    sale_type: ((ps.balance_amount || 0) > 0 ? 'credit' : (ps.payment_method || 'cash')) as any,
    subtotal: Number(ps.total_amount ?? ps.net_amount ?? 0),
    discount: Number(ps.discount_amount ?? 0),
    tax: 0,
    total: Number(ps.net_amount ?? ps.total_amount ?? 0),
    paid_amount: Number(ps.paid_amount ?? 0),
    outstanding_amount: Number(ps.balance_amount ?? 0),
    status: 'completed' as const,
    payment_account_id: ps.payment_account_id || null,
    sold_at: ps.created_at,
    is_pharmacy_sale: true,
  });

  useEffect(() => {
    if (!saleId) return;
    const existing = sales.find(s => s.id === saleId);
    const existingPharm = (pharmacySales || []).find(ps => ps.id === saleId);
    if (!existing && !existingPharm) {
      apiClient.from('sales').select('*').eq('id', saleId).single()
        .then(({ data }) => {
          if (data) {
            setFetchedSale(data);
            apiClient.from('sale_items').select('*').eq('sale_id', saleId)
              .then(({ data: sItems }) => { if (sItems) setFetchedItems(sItems); });
          } else {
            apiClient.from('pharmacy_sales').select('*').eq('id', saleId).single()
              .then(({ data: ps }) => {
                if (ps) {
                  setFetchedSale(mapPharmacySale(ps));
                  apiClient.from('pharmacy_sale_items').select('*').eq('pharmacy_sale_id', saleId)
                    .then(({ data: psItems }) => {
                      if (psItems) {
                        setFetchedItems(psItems.map((psi: any) => ({
                          id: psi.id,
                          sale_id: psi.pharmacy_sale_id,
                          item_id: psi.medicine_id,
                          item_name: psi.medicine_name || 'Medicine',
                          unit_name: psi.unit_name || null,
                          batch_number: psi.batch_number || null,
                          expiry_date: psi.expiry_date || null,
                          quantity: Number(psi.quantity || 1),
                          cost_price: 0,
                          sell_price: Number(psi.unit_price || 0),
                          line_total: Number(psi.total_price ?? 0),
                        })));
                      }
                    });
                }
              });
          }
        });
    }
  }, [saleId, sales, pharmacySales]);

  const pharmMatch = (pharmacySales || []).find(ps => ps.id === saleId);
  const sale: any = sales.find(s => s.id === saleId) || (pharmMatch ? mapPharmacySale(pharmMatch) : null) || fetchedSale;
  if (!sale) return <div className="min-h-screen bg-background flex flex-col items-center justify-center text-muted-foreground"><p className="text-lg font-semibold">Loading receipt...</p></div>;

  const retailItems = saleItems.filter(si => si.sale_id === sale.id);
  const pharmItems = (pharmacySaleItems || [])
    .filter(psi => psi.pharmacy_sale_id === sale.id)
    .map(psi => ({
      id: psi.id,
      sale_id: psi.pharmacy_sale_id,
      item_id: psi.medicine_id,
      item_name: psi.medicine_name || 'Medicine',
      unit_name: psi.unit_name || null,
      batch_number: psi.batch_number || null,
      expiry_date: psi.expiry_date || null,
      quantity: Number(psi.quantity || 1),
      cost_price: 0,
      sell_price: Number(psi.unit_price || 0),
      line_total: Number(psi.total_price ?? 0),
    }));
  const items = retailItems.length > 0 ? retailItems : (pharmItems.length > 0 ? pharmItems : fetchedItems);
  const customer = sale.customer_id
    ? (customers.find(c => c.id === sale.customer_id) || (sale.patient_name ? ({ name: sale.patient_name } as any) : null))
    : (sale.patient_name ? ({ name: sale.patient_name } as any) : null);

  const salePayments = payments.filter(p =>
    (p.sale_id === sale.id && p.payment_type === 'sale') ||
    (p.payment_type === 'pharmacy_sale' && p.reference === sale.receipt_no)
  );
  const salePayment = salePayments[0];
  const rawSplits = Array.isArray(sale.payment_splits) && sale.payment_splits.length > 0
    ? sale.payment_splits
    : (salePayments.length > 1
        ? salePayments.map(p => ({
            payment_account_id: p.payment_account_id || null,
            account_name: (p.payment_account_id && paymentAccounts.find(pa => pa.id === p.payment_account_id)?.account_name) || p.method,
            method: p.method,
            amount: Number(p.amount),
          }))
        : []);
  const usedAccountId = sale.payment_account_id || salePayment?.payment_account_id;
  const paymentMethod = rawSplits.length > 1
    ? rawSplits.map((sp: any) => sp.account_name || sp.method).join(' + ')
    : (usedAccountId
        ? (paymentAccounts.find(p => p.id === usedAccountId)?.account_name || 'Card/Transfer')
        : (salePayment ? salePayment.method : sale.sale_type));

  const receiptData = {
    sale,
    items,
    customer: customer || null,
    store: currentStore!,
    cashierName: user?.full_name || '',
    formatCurrency,
    paymentMethod,
    paymentSplits: rawSplits,
  };

  const handlePrint = (format: ReceiptFormat) => {
    printReceipt(receiptData, format);
    setShowFormatPicker(false);
    toast.success('Print dialog opened');
  };

  const handleShare = async () => {
    const result = await shareReceipt(receiptData);
    if (result === 'downloaded') toast.success(`Receipt-${sale.receipt_no}.pdf downloaded — ready to share.`);
  };

  const openFormatPicker = (action: 'print' | 'download') => {
    setPrintAction(action);
    setShowFormatPicker(true);
  };

  const storeLogo = currentStore?.logo_url || '';
  const storeInitials = (currentStore?.store_name || 'S').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const template = currentStore?.receipt_template || 'classic';

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-background py-10 px-4 flex justify-center">
      <div className="w-full max-w-4xl flex flex-col lg:flex-row gap-8 items-center lg:items-start justify-center">
        
        {/* LEFT SIDE: Unified Receipt Preview */}
        <div className="w-full max-w-[380px] bg-card rounded-2xl p-6 shadow-xl border border-border relative overflow-hidden shrink-0">
          <UnifiedReceiptCard
            sale={sale}
            items={items}
            customer={customer || null}
            store={currentStore}
            cashierName={user?.full_name || ''}
            formatCurrency={formatCurrency}
            paymentMethod={paymentMethod}
            paymentSplits={rawSplits}
            showSuccessBadge={true}
            title={sale.is_pharmacy_sale ? 'Dispensation Successful!' : 'Sale Complete'}
          />

          {sale.status === 'returned' && (
            <div className="mt-4 bg-destructive/10 border border-destructive/20 rounded-xl px-4 py-3 text-center">
              <span className="text-destructive font-black capitalize tracking-widest text-sm">REFUNDED</span>
            </div>
          )}

          <div className="mt-6 space-y-1.5">
            <p className="text-center text-xs font-medium text-foreground">{currentStore?.receipt_thank_you_message || 'Thank you for your purchase!'}</p>
            {currentStore?.receipt_footer_text && (
              <p className="text-center text-xs text-muted-foreground">{currentStore.receipt_footer_text}</p>
            )}
            <p className="text-center text-[10px] font-bold capitalize tracking-widest text-muted-foreground/40 mt-4">Powered by Maaldhis</p>
          </div>
        </div>

        {/* RIGHT SIDE: Action Buttons */}
        <div className="w-full max-w-[380px] flex flex-col shrink-0">
          <div className="w-full grid grid-cols-3 gap-3 lg:mt-0 mt-6">
            <button onClick={() => openFormatPicker('print')}
              className="py-4 rounded-2xl bg-info/10 text-info font-bold flex flex-col items-center justify-center gap-1.5 hover:bg-info/20 active:scale-[0.98] transition-all">
              <Printer size={22} />
              <span className="text-[11px]  capitalize tracking-wider">Print</span>
            </button>
            <button onClick={() => openFormatPicker('download')}
              className="py-4 rounded-2xl bg-primary/10 text-primary font-bold flex flex-col items-center justify-center gap-1.5 hover:bg-primary/20 active:scale-[0.98] transition-all">
              <Download size={22} />
              <span className="text-[11px]  capitalize tracking-wider">PDF</span>
            </button>
            <button onClick={handleShare}
              className="py-4 rounded-2xl bg-muted text-foreground font-bold flex flex-col items-center justify-center gap-1.5 hover:bg-accent active:scale-[0.98] transition-all capitalize">
              <Share2 size={22} />
              <span className="text-[11px]  capitalize tracking-wider">Share</span>
            </button>
          </div>

          <div className="w-full mt-4 space-y-3">
            <button onClick={() => navigate('/start-sale')}
              className="w-full py-4 rounded-2xl bg-foreground text-background font-bold text-sm hover:opacity-90 active:scale-[0.98] transition-all shadow-md flex items-center justify-center gap-2">
              <Plus size={18} /> New Sale
            </button>

            <button onClick={() => navigate('/dashboard')}
              className="w-full py-4 rounded-2xl bg-card border border-border text-foreground font-bold text-sm hover:bg-accent active:scale-[0.98] transition-all flex items-center justify-center gap-2 shadow-sm">
              <ArrowLeft size={18} /> Back to Dashboard
            </button>
          </div>

          <button onClick={() => navigate('/receipt-history')}
            className="mt-6 text-sm font-bold text-muted-foreground hover:text-foreground transition-colors flex items-center justify-center gap-2 mx-auto lg:mx-0">
            <RotateCcw size={16} /> View Receipt History
          </button>
        </div>
      </div>

      {/* Format Picker Modal */}
      {showFormatPicker && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={() => setShowFormatPicker(false)}>
          <div className="w-full max-w-[420px] bg-card rounded-2xl sm:rounded-3xl p-6 sm:p-8 space-y-4 shadow-2xl animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-2">
               <h3 className="text-xl font-bold text-foreground capitalize">
                 {printAction === 'print' ? 'Print Format' : 'PDF Format'}
               </h3>
               <button onClick={() => setShowFormatPicker(false)} className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-muted-foreground hover:bg-accent transition-colors">×</button>
            </div>

            <button onClick={() => handlePrint('58mm')}
              className="w-full flex items-center gap-4 p-5 rounded-2xl bg-card border border-border hover:border-primary/50 hover:shadow-md transition-all text-left group">
              <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                <FileText size={24} className="text-primary group-hover:text-primary-foreground transition-colors" />
              </div>
              <div>
                <p className="font-bold text-foreground">58mm Thermal</p>
                <p className="text-xs text-muted-foreground font-medium mt-0.5">Compact receipt for small printers</p>
              </div>
            </button>

            <button onClick={() => handlePrint('80mm')}
              className="w-full flex items-center gap-4 p-5 rounded-2xl bg-card border border-border hover:border-info/50 hover:shadow-md transition-all text-left group">
              <div className="w-12 h-12 rounded-xl bg-info/10 flex items-center justify-center group-hover:bg-info group-hover:text-info-foreground transition-colors">
                <FileText size={24} className="text-info group-hover:text-info-foreground transition-colors" />
              </div>
              <div>
                <p className="font-bold text-foreground">80mm Thermal</p>
                <p className="text-xs text-muted-foreground font-medium mt-0.5">Standard thermal receipt format</p>
              </div>
            </button>

            <button onClick={() => handlePrint('a4')}
              className="w-full flex items-center gap-4 p-5 rounded-2xl bg-card border border-border hover:border-warning/50 hover:shadow-md transition-all text-left group">
              <div className="w-12 h-12 rounded-xl bg-warning/10 flex items-center justify-center group-hover:bg-warning group-hover:text-warning-foreground transition-colors">
                <FileText size={24} className="text-warning group-hover:text-warning-foreground transition-colors" />
              </div>
              <div>
                <p className="font-bold text-foreground">A4 Invoice</p>
                <p className="text-xs text-muted-foreground font-medium mt-0.5">Full-page professional invoice</p>
              </div>
            </button>

          </div>
        </div>
      )}
    </div>
  );
}
