import { useState, useMemo, useEffect } from 'react';
import { useApp } from '@/context/AppContext';
import PageHeader from '@/components/PageHeader';
import { Search, X, ChevronLeft, Receipt, Plus, Users, Building2, CreditCard, User, Landmark, Activity, CheckCircle2, Clock, ShoppingBag, Eye, Printer, Share2, FileText, Check, Loader2 } from 'lucide-react';
import { printReceipt, shareReceipt } from '@/lib/receipt-printer';
import { toast } from 'sonner';
import { api as apiClient } from '@/api';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { buildCustomerStatementRows } from '@/lib/customer-statement';

interface AggregatedDebt {
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  total_balance: number;
  total_original: number;
  debt_count: number;
  max_age_days: number;
  aging_bucket: '0-15' | '16-30' | '30+';
}

function getDebtAgeDays(createdAt?: string): number {
  if (!createdAt) return 0;
  const diff = Date.now() - new Date(createdAt).getTime();
  return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
}

function getAgingBucket(days: number): '0-15' | '16-30' | '30+' {
  if (days <= 15) return '0-15';
  if (days <= 30) return '16-30';
  return '30+';
}

export default function CreditRecordPage() {
  const { customerDebts, customers, sales, saleItems, returns, purchases, suppliers, payments, expenses, recordPayment, currentStore, formatCurrency, user, refreshData } = useApp();
  const [tab, setTab] = useState<'customers' | 'your' | 'customer_history' | 'supplier_history'>('customers');
  const [search, setSearch] = useState('');
  const [agingFilter, setAgingFilter] = useState<'all' | '0-15' | '16-30' | '30+'>('all');
  
  const [dateTab, setDateTab] = useState<'all' | 'today' | 'month' | 'custom'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  
  // Payment state for side panel
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash'); // Legacy

  const [paymentAccountId, setPaymentAccountId] = useState<string | null>(null);
  const [paymentAccounts, setPaymentAccounts] = useState<any[]>([]);

  useEffect(() => {
    if (!currentStore) return;
    apiClient
      .from('payment_accounts')
      .select('id, account_name, account_type, is_active')
      .eq('store_id', currentStore.id)
      .eq('is_active', true)
      .then(({ data }) => {
        if (data && data.length > 0) {
          setPaymentAccounts(data);
          setPaymentAccountId(data[0].id);
        }
      });
  }, [currentStore?.id]);
  
  // Add Credit modal state
  const [showAdd, setShowAdd] = useState(false);
  const [addCreditType, setAddCreditType] = useState<'customer' | 'supplier'>('customer');
  const [addCustomerId, setAddCustomerId] = useState('');
  const [addSupplierId, setAddSupplierId] = useState('');
  const [supplierEntryMode, setSupplierEntryMode] = useState<'select' | 'manual'>('select');
  const [manualSupplierName, setManualSupplierName] = useState('');
  const [manualSupplierPhone, setManualSupplierPhone] = useState('');
  const [addAmount, setAddAmount] = useState('');
  const [addNote, setAddNote] = useState('');
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [isSubmittingCredit, setIsSubmittingCredit] = useState(false);

  const storeCustomers = useMemo(
    () => customers.filter(c => !c.store_id || c.store_id === currentStore?.id),
    [customers, currentStore?.id]
  );

  const storeSuppliers = useMemo(
    () => suppliers.filter(s => !s.store_id || s.store_id === currentStore?.id),
    [suppliers, currentStore?.id]
  );

  const openAddModal = () => {
    const defaultType: 'customer' | 'supplier' =
      tab === 'your' || tab === 'supplier_history' ? 'supplier' : 'customer';
    setAddCreditType(defaultType);
    setAddCustomerId('');
    setAddSupplierId('');
    setSupplierEntryMode(storeSuppliers.length > 0 ? 'select' : 'manual');
    setManualSupplierName('');
    setManualSupplierPhone('');
    setAddAmount('');
    setAddNote('');
    setShowAdd(true);
  };
  
  const [selectedCustomer, setSelectedCustomer] = useState<string | null>(null);

  const filterByDate = (dateString: string) => {
    if (!dateString) return false;
    const d = new Date(dateString);
    const now = new Date();
    if (dateTab === 'today') return d.toDateString() === now.toDateString();
    if (dateTab === 'month') return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    if (dateTab === 'custom') {
      if (fromDate && d < new Date(fromDate)) return false;
      if (toDate) {
        const to = new Date(toDate);
        to.setHours(23, 59, 59, 999);
        if (d > to) return false;
      }
      return true;
    }
    return true; // 'all'
  };

  const storeDebts = customerDebts.filter(d => d.store_id === currentStore?.id && filterByDate(d.created_at));
  const [selectedSupplier, setSelectedSupplier] = useState<string | null>(null);
  const [selectedPurchases, setSelectedPurchases] = useState<string[]>([]);

  const storePurchases = purchases.filter(p => p.store_id === currentStore?.id && p.status === 'Pending' && Number(p.total_amount) > Number(p.paid_amount) && filterByDate(p.created_at));
  
  const aggregatedSupplierDebts = useMemo(() => {
    const map = new Map<string, any>();
    for (const p of storePurchases) {
      const existing = map.get(p.supplier_id);
      const supplier = suppliers.find(s => s.id === p.supplier_id);
      const due = Number(p.total_amount) - Number(p.paid_amount);
      if (existing) {
        existing.total_balance += due;
        existing.debt_count += 1;
      } else {
        map.set(p.supplier_id, {
          supplier_id: p.supplier_id,
          supplier_name: supplier?.name || 'Unknown',
          supplier_phone: supplier?.phone || '',
          total_balance: due,
          debt_count: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [storePurchases, suppliers]);

  const filteredSupplierDebts = aggregatedSupplierDebts.filter(d => {
    const searchLower = search.toLowerCase();
    return d.supplier_name.toLowerCase().includes(searchLower) || (d.supplier_phone && d.supplier_phone.includes(search));
  });
  const totalSupplierOwed = aggregatedSupplierDebts.reduce((s, d) => s + d.total_balance, 0);

  const supplierDetailPurchases = selectedSupplier 
    ? storePurchases.filter(p => p.supplier_id === selectedSupplier)
    : [];
  const selectedSupplierInfo = selectedSupplier
    ? aggregatedSupplierDebts.find(d => d.supplier_id === selectedSupplier)
    : null;

  const handleSupplierPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupplier) return;
    if (!paymentAccountId) {
        toast.error('Please select a payment account');
        return;
    }
    try {
        const res = await apiClient.post('/rest/v1/pay-supplier-debt', {
            store_id: currentStore?.id,
            supplier_id: selectedSupplier,
            amount: Number(payAmount),
            payment_account_id: paymentAccountId,
            reference: 'SUP-' + Date.now(),
            purchase_ids: selectedPurchases.length > 0 ? selectedPurchases : undefined
        });
        if (res.data?.success) {
            toast.success('Supplier payment recorded successfully');
            setPayAmount('');
            setSelectedPurchases([]);
            await refreshData();
        } else {
            toast.error(res.data?.error || 'Failed to record payment');
        }
    } catch (err: any) {
        toast.error(err.response?.data?.error || err.message || 'Error recording payment');
    }
  };

  // Aggregate debts by customer + aging buckets
  const { aggregatedDebts, agingSummary } = useMemo(() => {
    const map = new Map<string, AggregatedDebt>();
    const summary = { b0_15: 0, b16_30: 0, b30Plus: 0 };

    for (const d of storeDebts) {
      if (d.balance_amount <= 0) continue;
      const ageDays = getDebtAgeDays(d.created_at);
      const bucket = getAgingBucket(ageDays);
      if (bucket === '0-15') summary.b0_15 += Number(d.balance_amount);
      else if (bucket === '16-30') summary.b16_30 += Number(d.balance_amount);
      else summary.b30Plus += Number(d.balance_amount);

      const existing = map.get(d.customer_id);
      const customer = customers.find(c => c.id === d.customer_id);
      if (existing) {
        existing.total_balance += d.balance_amount;
        existing.total_original += d.original_amount;
        existing.debt_count += 1;
        if (ageDays > existing.max_age_days) {
          existing.max_age_days = ageDays;
          existing.aging_bucket = bucket;
        }
      } else {
        map.set(d.customer_id, {
          customer_id: d.customer_id,
          customer_name: d.customer_name || customer?.name || 'Unknown',
          customer_phone: customer?.phone || '',
          total_balance: d.balance_amount,
          total_original: d.original_amount,
          debt_count: 1,
          max_age_days: ageDays,
          aging_bucket: bucket,
        });
      }
    }
    return { aggregatedDebts: Array.from(map.values()), agingSummary: summary };
  }, [storeDebts, customers]);

  const filteredDebts = aggregatedDebts.filter(d => {
    if (agingFilter !== 'all' && d.aging_bucket !== agingFilter) return false;
    const searchLower = search.toLowerCase();
    return d.customer_name.toLowerCase().includes(searchLower) ||
      d.customer_phone.includes(search);
  });
  const totalOwed = aggregatedDebts.reduce((s, d) => s + d.total_balance, 0);

  const storeCustomerSettlements = useMemo(() => {
    return payments.filter(p => p.store_id === currentStore?.id && p.payment_type === 'debt_collection' && filterByDate(p.created_at))
                   .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [payments, currentStore?.id, dateTab, fromDate, toDate]);

  const storeSupplierSettlements = useMemo(() => {
    return expenses.filter(e => e.store_id === currentStore?.id && e.expense_type === 'Supplier Payment' && filterByDate(e.created_at))
                   .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [expenses, currentStore?.id, dateTab, fromDate, toDate]);

  const totalCustomerHistoryPaid = useMemo(() => storeCustomerSettlements.reduce((sum, s) => sum + Number(s.amount), 0), [storeCustomerSettlements]);
  const totalSupplierHistoryPaid = useMemo(() => storeSupplierSettlements.reduce((sum, s) => sum + Number(s.amount), 0), [storeSupplierSettlements]);

  // Selected debt target for payment & tab filter
  const [targetDebtId, setTargetDebtId] = useState<string | null>(null);
  const [debtTab, setDebtTab] = useState<'all' | 'open' | 'paid'>('all');

  // Receipt modal state & loading
  const [selectedReceipt, setSelectedReceipt] = useState<any | null>(null);
  const [isLoadingReceipt, setIsLoadingReceipt] = useState(false);

  const handleOpenReceipt = async (identifier: string, debt?: any) => {
    let target = identifier;
    if (!target && debt?.notes) {
      const match = typeof debt.notes === 'string' ? debt.notes.match(/RCP-[0-9A-Za-z-]+/) : null;
      target = match ? match[0] : debt.notes;
    }
    if (!target && debt?.sale_id) {
      target = debt.sale_id;
    }
    if (!target && debt?.id) {
      target = debt.id;
    }

    if (!target) {
      toast.error('Sale receipt reference not found');
      return;
    }

    setIsLoadingReceipt(true);

    try {
      // 1. Try local memory state first
      let sale = sales.find(s => s.id === target || s.receipt_no === target);
      if (!sale && debt?.sale_id) {
        sale = sales.find(s => s.id === debt.sale_id || s.receipt_no === debt.sale_id);
      }

      let items: any[] = [];
      let customer: any = null;
      let paymentMethod = 'Cash';
      let cashierName = user?.full_name || '';

      if (sale) {
        items = (saleItems || []).filter(si => si.sale_id === sale.id);
        customer = sale.customer_id ? customers.find(c => c.id === sale.customer_id) : null;
        const salePayment = payments.find(p => p.sale_id === sale.id && p.payment_type === 'sale');
        const usedAccountId = salePayment?.payment_account_id || sale.payment_account_id;
        paymentMethod = usedAccountId
          ? (paymentAccounts.find(p => p.id === usedAccountId)?.account_name || 'Card/Transfer')
          : (salePayment ? salePayment.method : (sale.sale_type || 'Cash'));
      }

      // 2. Fetch from dedicated Receipt API endpoint if missing or items need loading
      if (!sale || items.length === 0) {
        try {
          const res = await fetch(`/api/rest/v1/receipt-details/${encodeURIComponent(target)}`, {
            headers: {
              'Accept': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            credentials: 'same-origin',
          });

          if (res.ok) {
            const json = await res.json();
            if (json.success && json.sale) {
              sale = json.sale;
              items = json.items || [];
              if (json.customer) customer = json.customer;
              if (json.paymentMethod) paymentMethod = json.paymentMethod;
              if (json.cashierName) cashierName = json.cashierName;
              if (json.debt && !debt) debt = json.debt;
            }
          }
        } catch (fetchErr) {
          console.warn('Dedicated receipt API lookup error:', fetchErr);
        }
      }

      // 3. Fallback to Supabase query builder if needed
      if (!sale) {
        const { data: sById } = await apiClient.from('sales').select('*').eq('id', target).single();
        sale = sById;
        if (!sale) {
          const { data: sByRef } = await apiClient.from('sales').select('*').eq('receipt_no', target).single();
          sale = sByRef;
        }
      }

      if (!sale) {
        toast.error(`Receipt details not found for ${target}`);
        return;
      }

      if (items.length === 0) {
        const { data: dbItems } = await apiClient.from('sale_items').select('*').eq('sale_id', sale.id);
        items = dbItems || [];
      }

      if (!customer && sale.customer_id) {
        customer = customers.find(c => c.id === sale.customer_id) || null;
      }

      setSelectedReceipt({
        sale,
        items,
        customer: customer || null,
        store: currentStore!,
        cashierName,
        formatCurrency,
        paymentMethod,
        debt: debt || null,
      });
    } catch (e: any) {
      console.error('Error opening receipt:', e);
      toast.error('Failed to load receipt details');
    } finally {
      setIsLoadingReceipt(false);
    }
  };

  // Get individual debts for selected customer
  const customerAllDebts = useMemo(() => {
    if (!selectedCustomer) return [];
    return storeDebts
      .filter(d => d.customer_id === selectedCustomer)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [selectedCustomer, storeDebts]);

  const customerDetailDebts = useMemo(() => {
    if (debtTab === 'open') return customerAllDebts.filter(d => Number(d.balance_amount) > 0);
    if (debtTab === 'paid') return customerAllDebts.filter(d => Number(d.balance_amount) <= 0 || d.status === 'paid');
    return customerAllDebts;
  }, [customerAllDebts, debtTab]);

  const selectedCustomerInfo = useMemo(() => {
    if (!selectedCustomer) return null;
    const active = aggregatedDebts.find(d => d.customer_id === selectedCustomer);
    if (active) return active;
    const cust = customers.find(c => c.id === selectedCustomer);
    if (customerAllDebts.length === 0 && !cust) return null;
    return {
      customer_id: selectedCustomer,
      customer_name: cust?.name || customerAllDebts[0]?.customer_name || 'Customer',
      customer_phone: cust?.phone || '',
      total_balance: customerAllDebts.reduce((s, d) => s + Number(d.balance_amount || 0), 0),
      total_original: customerAllDebts.reduce((s, d) => s + Number(d.original_amount || 0), 0),
      debt_count: customerAllDebts.length,
      max_age_days: 0,
      aging_bucket: '0-15' as const,
    };
  }, [selectedCustomer, aggregatedDebts, customers, customerAllDebts]);

  const handlePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingPayment) return;
    if (!selectedCustomer) return;
    const amountNum = Number(payAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      toast.error('Please enter a valid payment amount');
      return;
    }

    // Resolve the exact account name to ensure proper ledger/cash-flow synchronization
    const selectedAccount = paymentAccounts.find(pa => pa.id === paymentAccountId);
    const actualMethod = selectedAccount ? selectedAccount.account_name : payMethod;

    const targetDebt = targetDebtId ? customerAllDebts.find(d => d.id === targetDebtId) : null;

    setIsSubmittingPayment(true);
    try {
      await recordPayment({
        store_id: currentStore?.id || '',
        sale_id: targetDebt?.sale_id || null,
        customer_id: selectedCustomer,
        supplier_id: null,
        payment_type: 'debt_collection',
        direction: 'in',
        method: actualMethod as any,
        payment_account_id: paymentAccountId,
        amount: amountNum,
        reference: 'PAY-' + Date.now(),
        created_by: user?.id || '',
      }, targetDebtId || undefined);

      setPayAmount('');
      setTargetDebtId(null);
      toast.success(targetDebtId ? 'Specific receipt debt settled successfully!' : 'Payment recorded and debt settled successfully');
      await refreshData();
    } catch (err: any) {
      console.error('Payment error:', err);
      toast.error(err.message || 'Failed to record payment');
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const handleAddCredit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingCredit) return;

    if (!addAmount || Number(addAmount) <= 0) {
      toast.error('Please enter a valid amount');
      return;
    }

    if (addCreditType === 'supplier') {
      if (supplierEntryMode === 'select' && !addSupplierId) {
        toast.error('Select a supplier or switch to manual entry');
        return;
      }
      if (supplierEntryMode === 'manual' && !manualSupplierName.trim()) {
        toast.error('Enter a supplier name');
        return;
      }

      setIsSubmittingCredit(true);
      try {
        const res = await apiClient.post('/rest/v1/supplier-credits', {
          store_id: currentStore?.id || '',
          supplier_id: supplierEntryMode === 'select' ? addSupplierId : undefined,
          supplier_name: supplierEntryMode === 'manual' ? manualSupplierName.trim() : undefined,
          supplier_phone: supplierEntryMode === 'manual' ? manualSupplierPhone.trim() : undefined,
          amount: Number(addAmount),
          note: addNote.trim() || undefined,
        });

        if (!res.data?.success) {
          toast.error(res.data?.error || 'Failed to add supplier credit record');
          return;
        }

        toast.success('Supplier credit record added');
        setShowAdd(false);
        setAddSupplierId('');
        setManualSupplierName('');
        setManualSupplierPhone('');
        setAddAmount('');
        setAddNote('');
        await refreshData();
      } catch (err: any) {
        toast.error('Failed to add supplier credit record: ' + (err.response?.data?.error || err.message || String(err)));
      } finally {
        setIsSubmittingCredit(false);
      }
      return;
    }

    if (!addCustomerId) {
      toast.error('Select a customer and enter a valid amount');
      return;
    }
    const customer = storeCustomers.find(c => c.id === addCustomerId);
    setIsSubmittingCredit(true);
    try {
      const { error } = await apiClient.from('customer_debts').insert({
        store_id: currentStore?.id || '',
        customer_id: addCustomerId,
        customer_name: customer?.name || '',
        original_amount: Number(addAmount),
        balance_amount: Number(addAmount),
        status: 'open',
        notes: addNote.trim() || null,
      } as any);
      if (error) {
        toast.error('Failed to add credit record: ' + error.message);
        return;
      }
      toast.success('Credit record added');
      setShowAdd(false);
      setAddCustomerId('');
      setAddAmount('');
      setAddNote('');
      await refreshData();
    } catch (err: any) {
      toast.error('Failed to add credit record: ' + (err.message || String(err)));
    } finally {
      setIsSubmittingCredit(false);
    }
  };

  const ReceiptModal = () => {
    if (isLoadingReceipt) {
      return (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-card rounded-3xl border border-border p-6 shadow-2xl flex items-center gap-3">
            <Loader2 size={22} className="animate-spin text-primary" />
            <span className="text-sm font-bold text-foreground">Loading receipt details...</span>
          </div>
        </div>
      );
    }
    if (!selectedReceipt) return null;
    const sale = selectedReceipt.sale;
    const items = selectedReceipt.items || [];
    const customer = selectedReceipt.customer;
    const debt = selectedReceipt.debt;
    const isDebtSettled = debt ? (Number(debt.balance_amount) <= 0 || debt.status === 'paid') : (Number(sale.outstanding_amount || 0) <= 0);

    return (
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
        <div className="bg-card rounded-3xl border border-border max-w-md w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
          {/* Header */}
          <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-muted/20">
            <div className="flex items-center gap-2">
              <Receipt size={18} className="text-primary" />
              <h3 className="font-bold text-foreground text-sm">POS Sale Receipt #{sale.receipt_no}</h3>
            </div>
            <button 
              onClick={() => setSelectedReceipt(null)}
              className="w-8 h-8 rounded-full bg-muted/60 hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          {/* Receipt Body */}
          <div className="overflow-y-auto p-6 space-y-4">
            {/* Store details */}
            <div className="text-center pb-4 border-b border-dashed border-border/70">
              <h4 className="text-base font-black text-foreground">{currentStore?.store_name}</h4>
              {currentStore?.location && <p className="text-xs text-muted-foreground">{currentStore.location}</p>}
              {currentStore?.phone && <p className="text-xs text-muted-foreground">Tel: {currentStore.phone}</p>}
              <div className="mt-2 text-xs font-mono text-muted-foreground">
                Date: {new Date(sale.sold_at || sale.created_at).toLocaleString()}
              </div>
              {customer && (
                <div className="mt-2 text-xs font-bold text-foreground bg-muted/40 py-1 px-3 rounded-lg inline-block">
                  Customer: {customer.name} {customer.phone ? `(${customer.phone})` : ''}
                </div>
              )}
            </div>

            {/* Line Items */}
            <div className="space-y-2 pb-4 border-b border-dashed border-border/70">
              <div className="flex justify-between text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                <span>Item</span>
                <span>Total</span>
              </div>
              {items.length === 0 ? (
                <p className="text-xs text-muted-foreground italic text-center py-2">No line item details recorded.</p>
              ) : (
                items.map((item: any, idx: number) => {
                  const itemName = item.item_name || item.name || item.product_name || 'Product Item';
                  const itemQty = Number(item.quantity || 1);
                  const itemPrice = Number(item.sell_price || item.unit_price || 0);
                  const itemTotal = Number(item.line_total != null ? item.line_total : (itemQty * itemPrice));
                  return (
                    <div key={item.id || idx} className="flex justify-between items-start text-xs">
                      <div className="flex-1 pr-2">
                        <p className="font-bold text-foreground">{itemName}</p>
                        <p className="text-[10px] text-muted-foreground font-medium">{itemQty} × {formatCurrency(itemPrice)}</p>
                      </div>
                      <span className="font-bold text-foreground">{formatCurrency(itemTotal)}</span>
                    </div>
                  );
                })
              )}
            </div>

            {/* Subtotal, Tax, Total */}
            <div className="space-y-1.5 pb-4 border-b border-dashed border-border/70 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground font-medium">Subtotal</span>
                <span className="font-bold text-foreground">{formatCurrency(sale.subtotal)}</span>
              </div>
              {Number(sale.tax) > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground font-medium">Tax {sale.tax_rate ? `(${sale.tax_rate}%)` : ''}</span>
                  <span className="font-bold text-foreground">{formatCurrency(sale.tax)}</span>
                </div>
              )}
              {Number(sale.discount) > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground font-medium">Discount</span>
                  <span className="font-bold text-destructive">-{formatCurrency(sale.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-black pt-1.5 border-t border-border/50 text-foreground">
                <span>Grand Total</span>
                <span>{formatCurrency(sale.total)}</span>
              </div>
            </div>

            {/* Original Payment Split */}
            <div className="p-3 bg-muted/30 rounded-xl space-y-1.5 text-xs border border-border/50">
              <div className="flex items-center justify-between mb-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Original Payment Split</p>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-muted text-muted-foreground uppercase">{selectedReceipt.paymentMethod}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground font-medium">Paid at Sale:</span>
                <span className="font-bold text-primary">{formatCurrency(sale.paid_amount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground font-medium">Original Credit / Debt:</span>
                <span className="font-bold text-destructive">{formatCurrency(sale.outstanding_amount)}</span>
              </div>

              {debt && (
                <div className="flex justify-between items-center pt-2 border-t border-border/50">
                  <span className="font-bold text-foreground">Current Balance Due:</span>
                  <span className={`font-black ${isDebtSettled ? 'text-success' : 'text-destructive'}`}>
                    {formatCurrency(debt.balance_amount)}
                  </span>
                </div>
              )}

              <div className="flex justify-between items-center pt-1">
                <span className="text-muted-foreground font-medium">Receipt Credit Status:</span>
                {isDebtSettled ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-success bg-success/10 border border-success/20 px-2 py-0.5 rounded-full">
                    <CheckCircle2 size={11} /> Paid in Full / Settled
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-destructive bg-destructive/10 border border-destructive/20 px-2 py-0.5 rounded-full">
                    <Clock size={11} /> Active Debt
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="p-4 bg-muted/20 border-t border-border flex gap-2">
            <button 
              onClick={() => {
                printReceipt(selectedReceipt, '80mm');
                toast.success('Print dialog opened');
              }}
              className="flex-1 py-2.5 rounded-xl bg-primary text-primary-foreground font-bold text-xs flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
            >
              <Printer size={15} /> Quick Print (80mm)
            </button>
            <button 
              onClick={async () => {
                const res = await shareReceipt(selectedReceipt);
                if (res === 'copied') toast.success('Receipt copied to clipboard');
              }}
              className="px-4 py-2.5 rounded-xl bg-muted hover:bg-accent text-foreground font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
              title="Share Receipt"
            >
              <Share2 size={15} /> Share
            </button>
          </div>
        </div>
      </div>
    );
  };

  // --------------------------------------------------------------------------
  // Detail View (Selected Customer)
  // --------------------------------------------------------------------------
  if (selectedCustomer && selectedCustomerInfo) {
    const buildStatementRows = () => {
      const entries: { date: string; ref: string; description: string; debit: number; credit: number }[] = [];
      const custDebts = customerDebts.filter(d => d.store_id === currentStore?.id && d.customer_id === selectedCustomer);
      const custPayments = payments.filter(
        p => p.store_id === currentStore?.id && p.customer_id === selectedCustomer && p.payment_type === 'debt_collection'
      );

      let totalDebitsCents = 0;
      let totalPaymentsCents = 0;
      let totalRemainingCents = 0;
      const saleIdSet = new Set<string>();

      custDebts.forEach(d => {
        if (d.sale_id) saleIdSet.add(d.sale_id);
        const orig = Number(d.original_amount || 0);
        const bal = Number(d.balance_amount || 0);
        totalDebitsCents += Math.round(orig * 100);
        totalRemainingCents += Math.round(bal * 100);
        const linkedSale = d.sale_id ? sales.find(s => s.id === d.sale_id) : null;
        entries.push({
          date: d.created_at,
          ref: linkedSale?.receipt_no || d.id.slice(0, 8),
          description: d.notes || 'Credit Invoice',
          debit: orig,
          credit: 0,
        });
      });

      custPayments.forEach(p => {
        const amt = Number(p.amount || 0);
        totalPaymentsCents += Math.round(amt * 100);
        entries.push({
          date: p.created_at,
          ref: p.reference || p.id.slice(0, 8),
          description: `Payment (${p.method || 'cash'})`,
          debit: 0,
          credit: amt,
        });
      });

      const returnCreditCents = Math.max(0, totalDebitsCents - totalPaymentsCents - totalRemainingCents);
      if (returnCreditCents > 0) {
        const matchingReturn = (returns || []).find(
          r => r.store_id === currentStore?.id && r.sale_id && saleIdSet.has(r.sale_id)
        );
        const linkedSale = matchingReturn?.sale_id ? sales.find(s => s.id === matchingReturn.sale_id) : null;
        entries.push({
          date: matchingReturn?.created_at || custDebts[custDebts.length - 1]?.created_at || new Date().toISOString(),
          ref: matchingReturn ? `RET-${matchingReturn.id.slice(0, 8)}` : 'RET-ADJ',
          description: `Return Credit Adjustment${linkedSale?.receipt_no ? ` (${linkedSale.receipt_no})` : ''}`,
          debit: 0,
          credit: returnCreditCents / 100,
        });
      }

      return buildCustomerStatementRows(entries);
    };

    const handlePrintStatement = () => {
      const rows = buildStatementRows();
      const closingBalance = rows.length > 0 ? rows[rows.length - 1].balance : 0;
      const rowsHtml = rows.map(r => `
        <tr>
          <td style="padding:7px;border-bottom:1px solid #e5e7eb;">${new Date(r.date).toLocaleDateString()}</td>
          <td style="padding:7px;border-bottom:1px solid #e5e7eb;font-family:monospace;">${r.ref}</td>
          <td style="padding:7px;border-bottom:1px solid #e5e7eb;">${r.description}</td>
          <td style="padding:7px;border-bottom:1px solid #e5e7eb;text-align:right;">${r.debit > 0 ? formatCurrency(r.debit) : '—'}</td>
          <td style="padding:7px;border-bottom:1px solid #e5e7eb;text-align:right;">${r.credit > 0 ? formatCurrency(r.credit) : '—'}</td>
          <td style="padding:7px;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:700;">${formatCurrency(r.balance)}</td>
        </tr>`).join('');
      const win = window.open('', '_blank', 'width=900,height=700');
      if (!win) return toast.error('Allow popups to print Customer Statement');
      win.document.open();
      win.document.write(`<!doctype html><html><head><title>Statement - ${selectedCustomerInfo.customer_name}</title></head>
        <body style="font-family:system-ui,sans-serif;padding:32px;max-width:840px;margin:0 auto;color:#111827;">
          <div style="display:flex;justify-content:space-between;border-bottom:2px solid #111827;padding-bottom:12px;margin-bottom:16px;">
            <div><h1 style="margin:0;font-size:20px;">${currentStore?.store_name || (currentStore as any)?.name || 'Store'}</h1><p style="margin:4px 0 0;font-size:12px;color:#4b5563;">Customer Statement of Account</p></div>
            <div style="text-align:right;font-size:12px;"><strong>${selectedCustomerInfo.customer_name}</strong><br>${selectedCustomerInfo.customer_phone || ''}<br>Printed: ${new Date().toLocaleDateString()}</div>
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead><tr style="background:#f3f4f6;text-align:left;"><th style="padding:8px;">Date</th><th style="padding:8px;">Ref #</th><th style="padding:8px;">Description</th><th style="padding:8px;text-align:right;">Debit (+)</th><th style="padding:8px;text-align:right;">Credit (-)</th><th style="padding:8px;text-align:right;">Balance</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <div style="margin-top:16px;text-align:right;font-size:15px;">Current Outstanding Balance: <strong>${formatCurrency(closingBalance)}</strong></div>
          <div style="margin-top:28px;padding-top:10px;border-top:1px solid #e5e7eb;text-align:center;font-size:11px;color:#6b7280;">Powered by Maaldhis</div>
          <script>window.onload=function(){window.print();};</script>
        </body></html>`);
      win.document.close();
    };

    const handleExportStatementCsv = () => {
      const rows = buildStatementRows();
      const esc = (v: any) => {
        const s = String(v ?? '');
        const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
        return `"${safe.replace(/"/g, '""')}"`;
      };
      const csv = [
        ['Date', 'Reference', 'Description', 'Debit', 'Credit', 'Running Balance'].map(esc).join(','),
        ...rows.map(r => [new Date(r.date).toLocaleDateString(), r.ref, r.description, r.debit.toFixed(2), r.credit.toFixed(2), r.balance.toFixed(2)].map(esc).join(',')),
      ].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `statement-${selectedCustomerInfo.customer_name.replace(/[^a-z0-9]/gi, '_')}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    };

    return (
      <div className="min-h-screen bg-[#F8F9FA] dark:bg-background pb-12">
        <PageHeader 
          title={selectedCustomerInfo.customer_name} 
          leftAction={
            <button 
              onClick={() => {
                setSelectedCustomer(null);
                setTargetDebtId(null);
              }} 
              className="flex items-center gap-2 text-sm font-bold text-muted-foreground hover:text-foreground transition-all mr-4 bg-card border border-border shadow-sm px-4 py-2.5 rounded-xl hover:bg-accent"
            >
              <ChevronLeft size={16} /> Back
            </button>
          }
          rightAction={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrintStatement}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-card border border-border text-xs font-bold text-foreground hover:bg-muted shadow-sm"
              >
                <Printer size={14} /> Statement
              </button>
              <button
                type="button"
                onClick={handleExportStatementCsv}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:opacity-90 shadow-sm"
              >
                <FileText size={14} /> Export CSV
              </button>
            </div>
          }
        />
        
        <div className="p-4 sm:p-6 md:px-8 max-w-7xl mx-auto w-full">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            
            {/* Main Area: Outstanding Debts */}
            <div className="lg:col-span-2 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="font-black text-foreground text-xl capitalize">Outstanding Debts</h3>
                <div className="flex items-center gap-1 bg-muted/40 p-1 rounded-xl border border-border/60">
                  <button 
                    onClick={() => setDebtTab('all')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${debtTab === 'all' ? 'bg-primary text-primary-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'}`}
                  >
                    All ({customerAllDebts.length})
                  </button>
                  <button 
                    onClick={() => setDebtTab('open')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${debtTab === 'open' ? 'bg-primary text-primary-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'}`}
                  >
                    Unpaid ({customerAllDebts.filter(d => Number(d.balance_amount) > 0).length})
                  </button>
                  <button 
                    onClick={() => setDebtTab('paid')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${debtTab === 'paid' ? 'bg-primary text-primary-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'}`}
                  >
                    Settled ({customerAllDebts.filter(d => Number(d.balance_amount) <= 0 || d.status === 'paid').length})
                  </button>
                </div>
              </div>
              
              <div className="hidden md:block bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border/50 bg-muted/10">
                      <th className="px-5 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Date & Reference</th>
                      <th className="px-5 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Notes / Notice</th>
                      <th className="px-5 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-right">Original Amount</th>
                      <th className="px-5 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-right">Balance Due</th>
                      <th className="px-5 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-center">Status</th>
                      <th className="px-5 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {customerDetailDebts.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-6 py-16 text-center">
                          <Receipt size={32} className="mx-auto mb-4 text-muted-foreground/30" />
                          <p className="text-muted-foreground font-medium">No credit records found for this filter.</p>
                        </td>
                      </tr>
                    ) : (
                      customerDetailDebts.map(debt => {
                        const sale = debt.sale_id ? sales.find(s => s.id === debt.sale_id) : null;
                        const receiptRef = sale?.receipt_no || (typeof debt.notes === 'string' ? debt.notes.match(/RCP-[0-9A-Za-z-]+/)?.[0] : null) || (typeof debt.notes === 'string' && debt.notes.startsWith('RCP-') ? debt.notes : null);
                        const hasReceipt = Boolean(debt.sale_id || receiptRef);
                        const isSettled = Number(debt.balance_amount) <= 0 || debt.status === 'paid';
                        const isPartial = !isSettled && Number(debt.balance_amount) < Number(debt.original_amount);
                        const isTargeted = targetDebtId === debt.id;

                        return (
                          <tr key={debt.id} className={`hover:bg-muted/30 transition-colors ${isTargeted ? 'bg-primary/5' : ''}`}>
                            <td className="px-5 py-4">
                               <div className="font-medium text-sm text-foreground">
                                 {new Date(debt.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                               </div>
                               <div className="mt-1">
                                 {hasReceipt ? (
                                   <button 
                                     type="button"
                                     onClick={() => handleOpenReceipt(debt.sale_id || receiptRef || '', debt)}
                                     title="Click to view full POS receipt"
                                     className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-primary hover:text-primary/80 hover:underline transition-all group"
                                   >
                                     <Receipt size={13} className="text-primary group-hover:scale-110 transition-transform" />
                                     <span>{receiptRef || sale?.receipt_no || 'View Receipt'}</span>
                                   </button>
                                 ) : (
                                   <div className="flex items-center gap-1.5 text-xs font-mono text-muted-foreground">
                                     <FileText size={13} />
                                     <span>Manual Credit</span>
                                   </div>
                                 )}
                               </div>
                            </td>

                            <td className="px-5 py-4">
                              {debt.sale_id ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-primary/10 text-primary border border-primary/20">
                                  <ShoppingBag size={11} /> POS Sale Credit
                                </span>
                              ) : (
                                <span className="text-xs text-foreground font-medium line-clamp-2 max-w-[200px]" title={debt.notes || 'Manual Credit'}>
                                  {debt.notes ? debt.notes : <span className="text-muted-foreground/60 italic">Manual Credit Entry</span>}
                                </span>
                              )}
                            </td>

                            <td className="px-5 py-4 text-sm font-medium text-right text-muted-foreground">
                              {formatCurrency(debt.original_amount)}
                            </td>

                            <td className={`px-5 py-4 text-sm font-black text-right ${isSettled ? 'text-success' : 'text-destructive'}`}>
                              {formatCurrency(debt.balance_amount)}
                            </td>

                            <td className="px-5 py-4 text-center">
                              {isSettled ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-success bg-success/10 border border-success/20 px-2.5 py-0.5 rounded-full capitalize">
                                  <CheckCircle2 size={11} /> Paid in Full
                                </span>
                              ) : isPartial ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2.5 py-0.5 rounded-full capitalize">
                                  <Activity size={11} /> Partial
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-destructive bg-destructive/10 border border-destructive/20 px-2.5 py-0.5 rounded-full capitalize">
                                  <Clock size={11} /> Unpaid
                                </span>
                              )}
                            </td>

                            <td className="px-5 py-4 text-right">
                              {isSettled ? (
                                <span className="text-xs font-bold text-muted-foreground/60">Settled</span>
                              ) : (
                                <button 
                                  onClick={() => {
                                    setTargetDebtId(debt.id);
                                    setPayAmount(String(debt.balance_amount));
                                  }}
                                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all shadow-2xs ${
                                    isTargeted 
                                      ? 'bg-primary text-primary-foreground ring-2 ring-primary/30' 
                                      : 'bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary'
                                  }`}
                                >
                                  {isTargeted ? 'Targeted' : 'Pay'}
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacking Cards */}
              <div className="md:hidden space-y-4">                  {customerDetailDebts.map(debt => {
                    const sale = debt.sale_id ? sales.find(s => s.id === debt.sale_id) : null;
                    const receiptRef = sale?.receipt_no || (typeof debt.notes === 'string' ? debt.notes.match(/RCP-[0-9A-Za-z-]+/)?.[0] : null) || (typeof debt.notes === 'string' && debt.notes.startsWith('RCP-') ? debt.notes : null);
                    const hasReceipt = Boolean(debt.sale_id || receiptRef);
                    const isSettled = Number(debt.balance_amount) <= 0 || debt.status === 'paid';
                    const isPartial = !isSettled && Number(debt.balance_amount) < Number(debt.original_amount);
                    const isTargeted = targetDebtId === debt.id;

                    return (
                       <div key={debt.id} className={`bg-card rounded-2xl border p-5 shadow-sm space-y-3 ${isTargeted ? 'border-primary ring-2 ring-primary/20' : 'border-border'}`}>
                          <div className="flex justify-between items-start">
                             <div>
                                <h4 className="font-bold text-foreground text-sm capitalize">
                                   {new Date(debt.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                                </h4>
                                <div className="mt-1">
                                   {hasReceipt ? (
                                     <button 
                                       type="button"
                                       onClick={() => handleOpenReceipt(debt.sale_id || receiptRef || '', debt)}
                                       className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-primary hover:underline"
                                     >
                                       <Receipt size={13} />
                                       <span>{receiptRef || sale?.receipt_no || 'View Receipt'}</span>
                                     </button>
                                   ) : (
                                     <div className="flex items-center gap-1.5 text-xs font-mono text-muted-foreground">
                                       <FileText size={13} />
                                       <span>Manual Credit</span>
                                     </div>
                                   )}
                                </div>
                             </div>
                             <div className="text-right">
                                <p className="text-[10px] font-bold text-muted-foreground capitalize tracking-widest mb-0.5">Balance Due</p>
                                <p className={`font-black ${isSettled ? 'text-success' : 'text-destructive'}`}>{formatCurrency(debt.balance_amount)}</p>
                             </div>
                          </div>

                          <div className="pt-2 border-t border-border/50 flex justify-between items-center text-xs">
                             <span className="text-muted-foreground font-medium">Notes / Notice:</span>
                             {debt.sale_id ? (
                               <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-primary/10 text-primary border border-primary/20">
                                 <ShoppingBag size={10} /> POS Sale Credit
                               </span>
                             ) : (
                               <span className="font-medium text-foreground text-right">{debt.notes || 'Manual Credit Entry'}</span>
                             )}
                          </div>

                          <div className="pt-2 border-t border-border/50 flex justify-between items-center text-xs">
                             <span className="text-muted-foreground font-medium">Status:</span>
                             {isSettled ? (
                               <span className="inline-flex items-center gap-1 text-[10px] font-bold text-success bg-success/10 border border-success/20 px-2.5 py-0.5 rounded-full capitalize">
                                 <CheckCircle2 size={11} /> Paid in Full
                               </span>
                             ) : isPartial ? (
                               <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2.5 py-0.5 rounded-full capitalize">
                                 <Activity size={11} /> Partial
                               </span>
                             ) : (
                               <span className="inline-flex items-center gap-1 text-[10px] font-bold text-destructive bg-destructive/10 border border-destructive/20 px-2.5 py-0.5 rounded-full capitalize">
                                 <Clock size={11} /> Unpaid
                               </span>
                             )}
                          </div>

                          <div className="pt-2 border-t border-border/50 flex justify-between items-center text-xs text-muted-foreground">
                             <span>Original Amount:</span>
                             <span className="font-medium text-foreground">{formatCurrency(debt.original_amount)}</span>
                          </div>

                          {!isSettled && (
                            <div className="pt-2">
                               <button 
                                 onClick={() => {
                                   setTargetDebtId(debt.id);
                                   setPayAmount(String(debt.balance_amount));
                                 }}
                                 className="w-full py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm"
                               >
                                 Pay this balance ({formatCurrency(debt.balance_amount)})
                               </button>
                            </div>
                          )}
                       </div>
                    );
                 })}
              </div>

            </div>

            {/* Side Panel: Summary & Payment */}
            <div className="lg:col-span-1">
              <div className="bg-card border border-border rounded-3xl p-6 lg:sticky lg:top-24 shadow-sm flex flex-col gap-6">
                
                {/* Summary */}
                <div className="text-center p-6 bg-destructive/5 rounded-2xl border border-destructive/20 relative overflow-hidden">
                  <div className="absolute top-0 w-full h-1.5 bg-destructive"></div>
                  <p className="text-xs font-bold text-destructive capitalize tracking-widest mb-2">Total Outstanding</p>
                  <p className="text-4xl font-black text-destructive mb-2">
                    {formatCurrency(selectedCustomerInfo.total_balance)}
                  </p>
                  <p className="text-sm font-medium text-destructive/80">{selectedCustomerInfo.customer_phone}</p>
                </div>

                <div className="h-px bg-border w-full"></div>

                {/* Payment Form */}
                <form onSubmit={handlePayment} className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-black text-foreground flex items-center gap-2 capitalize">
                      <CreditCard size={18} className="text-primary" />
                      Record Payment
                    </h4>
                    {targetDebtId && (
                      <button 
                        type="button" 
                        onClick={() => {
                          setTargetDebtId(null);
                          setPayAmount(String(selectedCustomerInfo.total_balance));
                        }}
                        className="text-[11px] font-bold text-primary hover:underline"
                      >
                        Reset to All
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-muted-foreground capitalize tracking-wider mb-1.5">Apply Payment To</label>
                    <SearchableSelect
                      value={targetDebtId || ''}
                      onChange={val => {
                        const debtId = val || null;
                        setTargetDebtId(debtId);
                        if (debtId) {
                          const found = customerAllDebts.find(d => d.id === debtId);
                          if (found) setPayAmount(String(found.balance_amount));
                        } else {
                          setPayAmount(String(selectedCustomerInfo.total_balance));
                        }
                      }}
                      options={[
                        { value: '', label: 'All Open Debts (Auto FIFO)' },
                        ...customerAllDebts.filter(d => Number(d.balance_amount) > 0).map(d => {
                          const sale = d.sale_id ? sales.find(s => s.id === d.sale_id) : null;
                          const label = sale ? `Receipt #${sale.receipt_no}` : (d.notes || 'Manual Credit');
                          return {
                            value: d.id,
                            label: label,
                            subLabel: `Due: ${formatCurrency(d.balance_amount)}`
                          };
                        })
                      ]}
                      placeholder="All Open Debts (Auto FIFO)"
                      searchPlaceholder="Search debt by receipt # or note..."
                      triggerClassName="h-10 text-xs rounded-xl"
                    />
                  </div>
                  
                  <div>
                    <label className="block text-xs font-bold text-muted-foreground capitalize tracking-wider mb-1.5">Amount to pay</label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground font-black text-xs">
                        {currentStore?.currency || '$'}
                      </span>
                      <input 
                        type="number" 
                        step="any"
                        min="0.01"
                        value={payAmount} 
                        onChange={e => setPayAmount(e.target.value)} 
                        placeholder="0.00"
                        className="w-full pl-12 pr-4 py-2 h-10 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all font-bold" 
                        required
                      />
                    </div>
                  </div>

                  {paymentAccounts.length > 0 ? (
                    <div>
                      <label className="block text-xs font-bold text-muted-foreground capitalize tracking-wider mb-1.5">Payment Account</label>
                      <SearchableSelect 
                        value={paymentAccountId || ''} 
                        onChange={setPaymentAccountId}
                        options={paymentAccounts.map(pa => ({
                          value: pa.id,
                          label: `${pa.account_name} (${pa.account_type})`
                        }))}
                        placeholder="Select Account"
                        searchPlaceholder="Search payment account..."
                        triggerClassName="h-10 text-xs rounded-xl"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-bold text-muted-foreground capitalize tracking-wider mb-1.5">Payment Method</label>
                      <select 
                        value={payMethod} 
                        onChange={e => setPayMethod(e.target.value)}
                        className="w-full px-3 py-2 h-10 rounded-xl border border-input bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all appearance-none font-medium"
                      >
                        <option value="cash">Cash</option>
                        <option value="mpesa">M-Pesa</option>
                        <option value="card">Card</option>
                      </select>
                    </div>
                  )}

                  <button 
                    type="submit" 
                    data-submit-guard="true"
                    disabled={isSubmittingPayment || selectedCustomerInfo.total_balance <= 0}
                    className="w-full h-11 mt-2 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 transition-colors shadow-sm flex items-center justify-center gap-2 capitalize disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSubmittingPayment ? (
                      <>
                        <div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                        <span>Processing...</span>
                      </>
                    ) : (
                      <>
                        <Plus size={16} /> Submit Payment
                      </>
                    )}
                  </button>
                </form>

              </div>
            </div>

          </div>
        </div>
        <ReceiptModal />
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // Detail View (Selected Supplier)
  // --------------------------------------------------------------------------
  if (selectedSupplier && selectedSupplierInfo) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] dark:bg-background pb-12">
        <PageHeader 
          title={selectedSupplierInfo.supplier_name} 
          leftAction={
            <button 
              onClick={() => setSelectedSupplier(null)} 
              className="flex items-center gap-2 text-sm font-bold text-muted-foreground hover:text-foreground transition-all mr-4 bg-card border border-border shadow-sm px-4 py-2.5 rounded-xl hover:bg-accent"
            >
              <ChevronLeft size={16} /> Back
            </button>
          }
        />
        
        <div className="p-4 sm:p-6 md:px-8 max-w-7xl mx-auto w-full">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            
            {/* Main Area: Unpaid Purchases */}
            <div className="lg:col-span-2 space-y-6">
              <h3 className="font-black text-foreground text-xl capitalize">Unpaid Purchases</h3>
              
              <div className="hidden md:block bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border/50 bg-muted/10">
                      <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest w-12">
                        <input
                          type="checkbox"
                          className="rounded border-border text-primary focus:ring-primary w-4 h-4 cursor-pointer"
                          checked={supplierDetailPurchases.length > 0 && selectedPurchases.length === supplierDetailPurchases.length}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedPurchases(supplierDetailPurchases.map(p => p.id));
                            } else {
                              setSelectedPurchases([]);
                            }
                          }}
                        />
                      </th>
                      <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest">Date & Reference</th>
                      <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest text-right">Total Amount</th>
                      <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest text-right">Balance Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {supplierDetailPurchases.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-6 py-16 text-center">
                          <Receipt size={32} className="mx-auto mb-4 text-muted-foreground/30" />
                          <p className="text-muted-foreground font-medium">No unpaid purchases.</p>
                        </td>
                      </tr>
                    ) : (
                      supplierDetailPurchases.map(purchase => {
                        return (
                          <tr key={purchase.id} className="hover:bg-muted/30 transition-colors">
                            <td className="px-6 py-4">
                              <input
                                type="checkbox"
                                className="rounded border-border text-primary focus:ring-primary w-4 h-4 cursor-pointer"
                                checked={selectedPurchases.includes(purchase.id)}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedPurchases(prev => [...prev, purchase.id]);
                                  } else {
                                    setSelectedPurchases(prev => prev.filter(id => id !== purchase.id));
                                  }
                                }}
                              />
                            </td>
                            <td className="px-6 py-4">
                               <div className="font-medium text-sm text-foreground">
                                 {new Date(purchase.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                               </div>
                               <div className="flex items-center gap-1.5 text-xs font-mono text-muted-foreground mt-1">
                                  <Receipt size={12} />
                                  {purchase.reference_no}
                               </div>
                            </td>
                            <td className="px-6 py-4 text-sm font-medium text-right text-muted-foreground">
                              {formatCurrency(Number(purchase.total_amount))}
                            </td>
                            <td className="px-6 py-4 text-sm font-bold text-destructive text-right">
                              {formatCurrency(Number(purchase.total_amount) - Number(purchase.paid_amount))}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacking Cards */}
              <div className="md:hidden space-y-4">
                 {supplierDetailPurchases.map(purchase => {
                    return (
                       <div key={purchase.id} className="bg-card rounded-2xl border border-border p-5 shadow-sm">
                          <div className="flex justify-between items-start mb-3">
                             <div className="flex items-start gap-3">
                                <input
                                  type="checkbox"
                                  className="rounded border-border text-primary focus:ring-primary w-4 h-4 mt-1 cursor-pointer"
                                  checked={selectedPurchases.includes(purchase.id)}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedPurchases(prev => [...prev, purchase.id]);
                                    } else {
                                      setSelectedPurchases(prev => prev.filter(id => id !== purchase.id));
                                    }
                                  }}
                                />
                                <div>
                                   <h4 className="font-bold text-foreground text-sm capitalize">
                                      {new Date(purchase.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                                   </h4>
                                   <div className="flex items-center gap-1.5 text-xs font-mono text-muted-foreground mt-1">
                                      <Receipt size={12} />
                                      {purchase.reference_no}
                                   </div>
                                </div>
                             </div>
                             <div className="text-right">
                                <p className="text-[10px] font-bold text-muted-foreground  capitalize tracking-widest mb-0.5">Balance Due</p>
                                <p className="font-black text-destructive">{formatCurrency(Number(purchase.total_amount) - Number(purchase.paid_amount))}</p>
                             </div>
                          </div>
                          <div className="pt-3 border-t border-border/50 flex justify-between items-center text-sm text-muted-foreground">
                             <span>Total Amount</span>
                             <span className="font-medium">{formatCurrency(Number(purchase.total_amount))}</span>
                          </div>
                       </div>
                    );
                 })}
              </div>

            </div>

            {/* Side Panel: Summary & Payment */}
            <div className="lg:col-span-1">
              <div className="bg-card border border-border rounded-3xl p-6 lg:sticky lg:top-24 shadow-sm flex flex-col gap-6">
                
                {/* Summary */}
                <div className="text-center p-6 bg-destructive/5 rounded-2xl border border-destructive/20 relative overflow-hidden">
                  <div className="absolute top-0 w-full h-1.5 bg-destructive"></div>
                  <p className="text-xs font-bold text-destructive  capitalize tracking-widest mb-2">Total Outstanding</p>
                  <p className="text-4xl font-black text-destructive mb-2">
                    {formatCurrency(selectedSupplierInfo.total_balance)}
                  </p>
                  <p className="text-sm font-medium text-destructive/80">{selectedSupplierInfo.supplier_phone}</p>
                </div>

                <div className="h-px bg-border w-full"></div>

                {/* Payment Form */}
                <form onSubmit={handleSupplierPayment} className="space-y-5">
                  <h4 className="font-black text-foreground flex items-center gap-2 capitalize">
                    <CreditCard size={18} className="text-primary" />
                    Record Payment
                  </h4>
                  
                  <div>
                    <label className="block text-xs font-bold text-muted-foreground  capitalize tracking-wider mb-2">Amount to pay</label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground font-black">{currentStore?.currency || '$'}</span>
                      <input 
                        type="number" 
                        value={payAmount} 
                        onChange={e => setPayAmount(e.target.value)} 
                        placeholder="0.00"
                        className="w-full pl-8 pr-4 py-2 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all font-bold" 
                        required
                      />
                    </div>
                  </div>

                  {paymentAccounts.length > 0 ? (
                    <div>
                      <label className="block text-xs font-bold text-muted-foreground  capitalize tracking-wider mb-2">Payment Account</label>
                      <SearchableSelect 
                        value={paymentAccountId || ''} 
                        onChange={setPaymentAccountId}
                        options={paymentAccounts.map(pa => ({
                          value: pa.id,
                          label: `${pa.account_name} (${pa.account_type})`
                        }))}
                        placeholder="Select Account"
                        searchPlaceholder="Search payment account..."
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-bold text-muted-foreground  capitalize tracking-wider mb-2">Payment Method</label>
                      <select 
                        value={payMethod} 
                        onChange={e => setPayMethod(e.target.value)}
                        className="w-full px-4 py-2 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all appearance-none"
                      >
                        <option value="cash">Cash</option>
                        <option value="mpesa">M-Pesa</option>
                        <option value="card">Card</option>
                      </select>
                    </div>
                  )}

                  <button 
                    type="submit" 
                    data-submit-guard="true"
                    disabled={isSubmittingPayment}
                    className="w-full h-11 mt-2 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 transition-colors shadow-sm flex items-center justify-center gap-2 capitalize disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSubmittingPayment ? (
                      <>
                        <div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                        <span>Processing...</span>
                      </>
                    ) : (
                      <>
                        <Plus size={16} /> Submit Payment
                      </>
                    )}
                  </button>
                </form>

              </div>
            </div>

          </div>
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // Main List View
  // --------------------------------------------------------------------------
  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-background pb-12">
      <PageHeader 
        title="Credit Records" 
        rightAction={
          <div className="flex flex-col sm:flex-row items-end sm:items-center gap-4">
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="flex bg-muted/50 p-1 rounded-xl w-full sm:w-auto">
                {['all', 'today', 'month', 'custom'].map((t) => (
                  <button
                    key={t}
                    onClick={() => setDateTab(t as any)}
                    className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-sm font-semibold capitalize transition-all duration-200 ${
                      dateTab === t 
                        ? 'bg-background shadow-sm text-foreground' 
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                    }`}
                  >
                    {t === 'today' ? 'Today' : t === 'month' ? 'This Month' : t === 'all' ? 'All Time' : 'Custom'}
                  </button>
                ))}
              </div>
              
              {dateTab === 'custom' && (
                <div className="flex items-center gap-2">
                  <input 
                    type="date" 
                    value={fromDate}
                    onChange={e => setFromDate(e.target.value)}
                    className="px-3 py-2 bg-card border border-border rounded-lg text-sm focus:ring-2 focus:ring-primary/20 outline-none"
                  />
                  <span className="text-muted-foreground text-sm">to</span>
                  <input 
                    type="date" 
                    value={toDate}
                    onChange={e => setToDate(e.target.value)}
                    className="px-3 py-2 bg-card border border-border rounded-lg text-sm focus:ring-2 focus:ring-primary/20 outline-none"
                  />
                </div>
              )}
            </div>
            
            <button 
              onClick={openAddModal}
              className="flex items-center justify-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-xl text-sm font-bold hover:bg-primary/90 transition-all shadow-sm w-full sm:w-auto"
            >
              <Plus size={18} />
              <span className="hidden sm:inline">Add Credit</span>
            </button>
          </div>
        }
      />
      
      <div className="p-4 sm:p-6 md:px-8 space-y-6 max-w-7xl mx-auto w-full">
        
        {/* Top Summaries */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
           <div className="bg-card rounded-3xl p-8 border border-border shadow-sm flex flex-col justify-center items-center text-center col-span-1 md:col-span-2 relative overflow-hidden">
             <div className="absolute top-0 w-full h-2 bg-destructive"></div>
             <p className="text-sm font-bold text-muted-foreground capitalize tracking-widest mb-3">
               {tab === 'customer_history' ? 'Total Customer History Paid' : tab === 'supplier_history' ? 'Total Supplier History Paid' : tab === 'customers' ? 'Total Customer Debt' : 'Total Supplier Debt'}
             </p>
             <p className="text-5xl md:text-6xl font-black text-destructive tracking-tighter">
               {formatCurrency(tab === 'customer_history' ? totalCustomerHistoryPaid : tab === 'supplier_history' ? totalSupplierHistoryPaid : tab === 'customers' ? totalOwed : totalSupplierOwed)}
             </p>
           </div>
           
           <div className="bg-card rounded-3xl p-6 border border-border shadow-sm flex flex-col justify-center gap-4">
              <div className="flex items-center gap-3">
                 <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                    <Users size={20} />
                 </div>
                 <div>
                    <p className="text-xs font-bold text-muted-foreground capitalize tracking-widest">{tab.startsWith('customer') ? 'Debtors' : 'Creditors'}</p>
                    <p className="text-xl font-black text-foreground">{tab.startsWith('customer') ? aggregatedDebts.length : aggregatedSupplierDebts.length}</p>
                 </div>
              </div>
              <div className="flex items-center gap-3">
                 <div className="w-12 h-12 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-500">
                    <Activity size={20} />
                 </div>
                 <div>
                    <p className="text-xs font-bold text-muted-foreground capitalize tracking-widest">{tab.startsWith('customer') ? 'Active Records' : 'Active Records'}</p>
                    <p className="text-xl font-black text-foreground">{tab.startsWith('customer') ? storeDebts.length : storePurchases.length}</p>
                 </div>
              </div>
           </div>
        </div>


        {/* Controls */}
        <div className="bg-card p-4 rounded-2xl border border-border shadow-sm flex flex-col sm:flex-row gap-4 justify-between items-center">
          <div className="flex bg-muted p-1.5 rounded-xl w-full sm:w-auto overflow-x-auto">
            <button 
              onClick={() => setTab('customers')}
              className={`flex-none px-4 sm:px-6 py-2 rounded-lg text-sm font-bold transition-all flex items-center justify-center gap-2 ${tab === 'customers' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <Users size={16} />
              Customers
            </button>
            <button 
              onClick={() => setTab('your')}
              className={`flex-none px-4 sm:px-6 py-2 rounded-lg text-sm font-bold transition-all flex items-center justify-center gap-2 ${tab === 'your' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <Building2 size={16} />
              Suppliers
            </button>
            <button 
              onClick={() => setTab('customer_history')}
              className={`flex-none px-4 sm:px-6 py-2 rounded-lg text-sm font-bold transition-all flex items-center justify-center gap-2 ${tab === 'customer_history' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <Receipt size={16} />
              Customer History
            </button>
            <button 
              onClick={() => setTab('supplier_history')}
              className={`flex-none px-4 sm:px-6 py-2 rounded-lg text-sm font-bold transition-all flex items-center justify-center gap-2 ${tab === 'supplier_history' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
            >
              <Receipt size={16} />
              Supplier History
            </button>
          </div>

          <div className="relative w-full sm:w-80">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input 
              value={search} 
              onChange={e => setSearch(e.target.value)} 
              placeholder="Search by name or phone..."
              className="w-full pl-11 pr-4 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all shadow-sm" 
            />
          </div>
        </div>

        {/* Content Area */}
        {tab === 'customers' ? (
           <>
             {/* Credit Aging Buckets */}
             <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
               {([
                 { key: '0-15' as const, label: '0–15 Days', amount: agingSummary.b0_15, cls: 'text-emerald-600 dark:text-emerald-400' },
                 { key: '16-30' as const, label: '16–30 Days', amount: agingSummary.b16_30, cls: 'text-amber-600 dark:text-amber-400' },
                 { key: '30+' as const, label: '30+ Days Overdue', amount: agingSummary.b30Plus, cls: 'text-destructive' },
               ]).map(b => (
                 <button
                   key={b.key}
                   type="button"
                   onClick={() => setAgingFilter(agingFilter === b.key ? 'all' : b.key)}
                   className={`text-left p-4 rounded-2xl border bg-card shadow-sm transition-all ${
                     agingFilter === b.key ? 'ring-2 ring-primary/30 border-primary' : 'border-border hover:border-primary/40'
                   }`}
                 >
                   <div className="flex items-center justify-between text-xs font-bold text-muted-foreground">
                     <span>{b.label}</span>
                     {agingFilter === b.key && <span className="text-[10px] text-primary">Filtered</span>}
                   </div>
                   <p className={`text-xl font-black mt-1 ${b.cls}`}>{formatCurrency(b.amount)}</p>
                 </button>
               ))}
             </div>

             {/* Desktop Table */}
             <div className="hidden md:block bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
               <table className="w-full text-left border-collapse">
                 <thead>
                   <tr className="border-b border-border/50 bg-muted/10">
                     <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest">Customer Details</th>
                     <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest text-center">Aging</th>
                     <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest text-center">Records</th>
                     <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground  capitalize tracking-widest text-right">Total Debt</th>
                   </tr>
                 </thead>
                 <tbody className="divide-y divide-border/50">
                   {filteredDebts.length === 0 ? (
                     <tr>
                       <td colSpan={4} className="px-6 py-16 text-center">
                         <Users size={40} className="mx-auto mb-4 text-muted-foreground/30" />
                         <p className="font-bold text-foreground text-lg mb-1">No credit records found</p>
                         <p className="text-muted-foreground text-sm">Create a credit record to track debts.</p>
                       </td>
                     </tr>
                   ) : (
                     filteredDebts.map(debt => (
                       <tr 
                         key={debt.customer_id} 
                         onClick={() => setSelectedCustomer(debt.customer_id)}
                         className="hover:bg-muted/30 transition-colors cursor-pointer group"
                       >
                         <td className="px-6 py-4">
                           <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm shrink-0">
                                 {debt.customer_name.charAt(0).toUpperCase()}
                              </div>
                              <div className="flex flex-col">
                                 <span className="font-bold text-foreground text-sm group-hover:text-primary transition-colors">{debt.customer_name}</span>
                                 {debt.customer_phone && <span className="text-xs text-muted-foreground mt-0.5">{debt.customer_phone}</span>}
                              </div>
                           </div>
                         </td>
                         <td className="px-6 py-4 text-center">
                           <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                             debt.aging_bucket === '30+'
                               ? 'bg-destructive/15 text-destructive'
                               : debt.aging_bucket === '16-30'
                                 ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                 : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                           }`}>
                             {debt.aging_bucket === '30+' ? `30+ Days (${debt.max_age_days}d)` : `${debt.aging_bucket} Days`}
                           </span>
                         </td>
                         <td className="px-6 py-4 text-center">
                           <span className="inline-flex items-center justify-center bg-muted text-foreground rounded-lg px-3 py-1 text-xs font-bold border border-border">
                             {debt.debt_count} records
                           </span>
                         </td>
                         <td className="px-6 py-4 text-right">
                           <span className="font-black text-destructive text-base">{formatCurrency(debt.total_balance)}</span>
                         </td>
                       </tr>
                     ))
                   )}
                 </tbody>
               </table>
             </div>

             {/* Mobile Cards */}
             <div className="md:hidden space-y-4">
               {filteredDebts.map(debt => (
                 <div 
                   key={debt.customer_id}
                   onClick={() => setSelectedCustomer(debt.customer_id)} 
                   className="bg-card rounded-2xl border border-border p-5 shadow-sm cursor-pointer hover:border-primary/50 transition-colors"
                 >
                   <div className="flex justify-between items-start mb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-lg shrink-0">
                           {debt.customer_name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                           <h4 className="font-bold text-foreground text-base leading-tight capitalize">{debt.customer_name}</h4>
                           {debt.customer_phone && <span className="text-xs font-mono text-muted-foreground mt-0.5 inline-block">{debt.customer_phone}</span>}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                         <span className="font-black text-destructive block">{formatCurrency(debt.total_balance)}</span>
                      </div>
                   </div>
                   <div className="pt-3 border-t border-border/50">
                      <span className="inline-flex items-center justify-center bg-muted text-foreground rounded-lg px-2 py-0.5 text-xs font-bold border border-border">
                         {debt.debt_count} open {debt.debt_count === 1 ? 'record' : 'records'}
                      </span>
                   </div>
                 </div>
               ))}
             </div>
           </>
        ) : tab === 'your' ? (
          <>
             <div className="hidden md:block bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
               <table className="w-full text-left border-collapse">
                 <thead>
                   <tr className="border-b border-border/50 bg-muted/10">
                     <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Supplier Details</th>
                     <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-center">Unpaid Purchases</th>
                     <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-right">Total Debt</th>
                   </tr>
                 </thead>
                 <tbody className="divide-y divide-border/50">
                   {filteredSupplierDebts.length === 0 ? (
                     <tr>
                       <td colSpan={3} className="px-6 py-16 text-center">
                         <Building2 size={40} className="mx-auto mb-4 text-muted-foreground/30" />
                         <p className="font-bold text-foreground text-lg mb-1">No supplier debts found</p>
                         <p className="text-muted-foreground text-sm">You don't owe any suppliers.</p>
                       </td>
                     </tr>
                   ) : (
                     filteredSupplierDebts.map(debt => (
                       <tr 
                         key={debt.supplier_id} 
                         onClick={() => setSelectedSupplier(debt.supplier_id)}
                         className="hover:bg-muted/30 transition-colors cursor-pointer group"
                       >
                         <td className="px-6 py-4">
                           <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm shrink-0">
                                 {debt.supplier_name.charAt(0).toUpperCase()}
                              </div>
                              <div className="flex flex-col">
                                 <span className="font-bold text-foreground text-sm group-hover:text-primary transition-colors">{debt.supplier_name}</span>
                                 {debt.supplier_phone && <span className="text-xs text-muted-foreground mt-0.5">{debt.supplier_phone}</span>}
                              </div>
                           </div>
                         </td>
                         <td className="px-6 py-4 text-center">
                           <span className="inline-flex items-center justify-center bg-muted text-foreground rounded-lg px-3 py-1 text-xs font-bold border border-border">
                             {debt.debt_count} purchases
                           </span>
                         </td>
                         <td className="px-6 py-4 text-right">
                           <span className="font-black text-destructive text-base">{formatCurrency(debt.total_balance)}</span>
                         </td>
                       </tr>
                     ))
                   )}
                 </tbody>
               </table>
             </div>

             <div className="md:hidden space-y-4">
               {filteredSupplierDebts.map(debt => (
                 <div 
                   key={debt.supplier_id}
                   onClick={() => setSelectedSupplier(debt.supplier_id)} 
                   className="bg-card rounded-2xl border border-border p-5 shadow-sm cursor-pointer hover:border-primary/50 transition-colors"
                 >
                   <div className="flex justify-between items-start mb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-lg shrink-0">
                           {debt.supplier_name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                           <h4 className="font-bold text-foreground text-base leading-tight capitalize">{debt.supplier_name}</h4>
                           {debt.supplier_phone && <span className="text-xs font-mono text-muted-foreground mt-0.5 inline-block">{debt.supplier_phone}</span>}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                         <span className="font-black text-destructive block">{formatCurrency(debt.total_balance)}</span>
                      </div>
                   </div>
                   <div className="pt-3 border-t border-border/50">
                      <span className="inline-flex items-center justify-center bg-muted text-foreground rounded-lg px-2 py-0.5 text-xs font-bold border border-border">
                         {debt.debt_count} unpaid {debt.debt_count === 1 ? 'purchase' : 'purchases'}
                      </span>
                   </div>
                 </div>
               ))}
             </div>
           </>
        ) : null}
        {tab === 'customer_history' && (
          <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden overflow-x-auto">
            <table className="w-full text-left border-collapse whitespace-nowrap">
              <thead>
                <tr className="border-b border-border/50 bg-muted/10">
                  <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Date</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Customer</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Reference ID</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Account Used</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Staff / User</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-right">Amount Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {storeCustomerSettlements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-16 text-center text-muted-foreground">No customer settlements recorded yet.</td>
                  </tr>
                ) : (
                  storeCustomerSettlements.map(p => {
                    const c = customers.find(c => c.id === p.customer_id);
                    return (
                      <tr key={p.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-6 py-4 text-sm text-muted-foreground">{new Date(p.created_at).toLocaleString()}</td>
                        <td className="px-6 py-4 text-sm font-bold text-foreground">{c?.name || 'Unknown'}</td>
                        <td className="px-6 py-4 text-sm font-mono text-muted-foreground">{p.reference || '-'}</td>
                        <td className="px-6 py-4 text-sm capitalize">{p.method}</td>
                        <td className="px-6 py-4 text-sm">{p.user?.full_name || p.user?.name || 'Unknown'}</td>
                        <td className="px-6 py-4 text-sm font-black text-emerald-600 text-right">{formatCurrency(p.amount)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
        {tab === 'supplier_history' && (
          <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden overflow-x-auto">
            <table className="w-full text-left border-collapse whitespace-nowrap">
              <thead>
                <tr className="border-b border-border/50 bg-muted/10">
                  <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Date</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Supplier</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Reference ID</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Account Used</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Staff / User</th>
                  <th className="px-6 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-right">Amount Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {storeSupplierSettlements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-16 text-center text-muted-foreground">No supplier settlements recorded yet.</td>
                  </tr>
                ) : (
                  storeSupplierSettlements.map(e => {
                    const refMatch = e.note.match(/Ref:\s*([^)]+)/) || e.note.match(/Purchase\s+([A-Z0-9-]+)/);
                    const ref = refMatch ? refMatch[1] : '-';
                    const s = suppliers.find(sup => sup.id === e.supplier_id);
                    return (
                      <tr key={e.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-6 py-4 text-sm text-muted-foreground">{new Date(e.created_at).toLocaleString()}</td>
                        <td className="px-6 py-4 text-sm font-bold text-foreground">{s?.name || 'Unknown'}</td>
                        <td className="px-6 py-4 text-sm font-mono text-muted-foreground">{ref}</td>
                        <td className="px-6 py-4 text-sm capitalize">{e.payment_method || '-'}</td>
                        <td className="px-6 py-4 text-sm">{e.user?.full_name || e.user?.name || e.employee_name || 'Unknown'}</td>
                        <td className="px-6 py-4 text-sm font-black text-emerald-600 text-right">{formatCurrency(e.amount)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>


      {/* Add Credit Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-card rounded-2xl sm:rounded-3xl border border-border shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center px-6 py-5 border-b border-border bg-muted/10">
              <h3 className="text-xl font-bold text-foreground capitalize">Add Credit Record</h3>
              <button 
                onClick={() => setShowAdd(false)}
                className="w-8 h-8 rounded-full bg-background border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
              >
                <X size={16} />
              </button>
            </div>
            
            <div className="p-6 sm:p-8 space-y-5">
              {/* Credit Type Switcher (Customer vs Supplier) */}
              <div className="flex bg-muted p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setAddCreditType('customer')}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${addCreditType === 'customer' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  <Users size={14} />
                  Customer
                </button>
                <button
                  type="button"
                  onClick={() => setAddCreditType('supplier')}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${addCreditType === 'supplier' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  <Building2 size={14} />
                  Supplier
                </button>
              </div>

              {addCreditType === 'customer' && storeCustomers.length === 0 ? (
                <div className="text-center py-8">
                  <User size={40} className="mx-auto mb-4 text-muted-foreground/30" />
                  <p className="font-bold text-foreground mb-2">No customers available</p>
                  <p className="text-muted-foreground text-sm">Add customers first before creating customer credit records.</p>
                </div>
              ) : (
                <form onSubmit={handleAddCredit} className="space-y-5">
                  {addCreditType === 'customer' ? (
                    <div>
                      <label className="block text-xs font-bold text-muted-foreground capitalize tracking-wider mb-2">Customer <span className="text-destructive">*</span></label>
                      <select 
                        value={addCustomerId} 
                        onChange={e => setAddCustomerId(e.target.value)}
                        className="w-full px-4 py-2 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all appearance-none"
                        required
                      >
                        <option value="">Select Customer</option>
                        {storeCustomers.map(c => (
                          <option key={c.id} value={c.id}>{c.name} {c.phone ? `- ${c.phone}` : ''}</option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <label className="block text-xs font-bold text-muted-foreground capitalize tracking-wider">Supplier <span className="text-destructive">*</span></label>
                        <div className="inline-flex bg-muted p-0.5 rounded-lg text-[11px] font-bold">
                          <button
                            type="button"
                            onClick={() => setSupplierEntryMode('select')}
                            className={`px-2.5 py-1 rounded-md transition-all ${supplierEntryMode === 'select' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                          >
                            Select Supplier
                          </button>
                          <button
                            type="button"
                            onClick={() => setSupplierEntryMode('manual')}
                            className={`px-2.5 py-1 rounded-md transition-all ${supplierEntryMode === 'manual' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                          >
                            Enter Manually
                          </button>
                        </div>
                      </div>

                      {supplierEntryMode === 'select' ? (
                        <div>
                          <select
                            value={addSupplierId}
                            onChange={e => setAddSupplierId(e.target.value)}
                            className="w-full px-4 py-2 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all appearance-none"
                            required
                          >
                            <option value="">Select Supplier</option>
                            {storeSuppliers.map(s => (
                              <option key={s.id} value={s.id}>{s.name} {s.phone ? `- ${s.phone}` : ''}</option>
                            ))}
                          </select>
                          {storeSuppliers.length === 0 && (
                            <p className="text-xs text-muted-foreground mt-1.5">
                              No saved suppliers in this store yet. Switch to <button type="button" onClick={() => setSupplierEntryMode('manual')} className="text-primary font-semibold hover:underline">Enter Manually</button>.
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <input
                            type="text"
                            value={manualSupplierName}
                            onChange={e => setManualSupplierName(e.target.value)}
                            placeholder="Enter supplier name..."
                            className="w-full px-4 py-2 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all"
                            required
                          />
                          <input
                            type="text"
                            value={manualSupplierPhone}
                            onChange={e => setManualSupplierPhone(e.target.value)}
                            placeholder="Supplier phone (optional)"
                            className="w-full px-4 py-2 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-muted-foreground  capitalize tracking-wider mb-2">Amount <span className="text-destructive">*</span></label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground font-black">{currentStore?.currency || '$'}</span>
                      <input 
                        type="number" 
                        value={addAmount} 
                        onChange={e => setAddAmount(e.target.value)}
                        placeholder="0.00" 
                        className="w-full pl-8 pr-4 py-2 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all font-bold" 
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-muted-foreground  capitalize tracking-wider mb-2">Note <span className="lowercase font-medium">(optional)</span></label>
                    <input 
                      value={addNote} 
                      onChange={e => setAddNote(e.target.value)}
                      placeholder="Additional details..." 
                      className="w-full px-4 py-2 h-11 rounded-xl border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all" 
                    />
                  </div>

                  <div className="flex gap-3 pt-6 border-t border-border mt-8">
                    <button 
                      type="button"
                      onClick={() => setShowAdd(false)} 
                      className="flex-1 py-3 rounded-xl bg-muted text-foreground text-sm font-bold hover:bg-accent transition-colors"
                    >
                      Cancel
                    </button>
                    <button 
                      type="submit" 
                      disabled={isSubmittingCredit}
                      className="flex-1 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-sm hover:opacity-90 transition-opacity flex items-center justify-center gap-2 capitalize disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isSubmittingCredit ? (
                        <>
                          <div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                          <span>Processing...</span>
                        </>
                      ) : (
                        <>
                          <Plus size={16} /> Add Record
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
      <ReceiptModal />
    </div>
  );
}

