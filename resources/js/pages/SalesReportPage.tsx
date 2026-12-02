import { useState, useEffect, useMemo, useCallback } from 'react';
import { usePage } from '@inertiajs/react';
import { useApp } from '@/context/AppContext';
import { api as apiClient } from '@/api';
import { extractPharmacyInvoiceNumber } from '@/lib/accounting';
import PageHeader from '@/components/PageHeader';
import { UnifiedReceiptModal } from '@/components/UnifiedReceipt';
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Package,
  Wallet,
  BarChart3,
  CalendarDays,
  Activity,
  Receipt,
  X,
  Printer,
  CheckCircle2,
  Clock,
  ShoppingBag,
  Info,
  Layers,
  ArrowDownToLine,
  FileText
} from 'lucide-react';

interface PaymentAccount {
  id: string;
  account_name: string;
  account_type: string;
  is_active: boolean;
}

export default function SalesReportPage() {
  const { sales, saleItems, pharmacySales, pharmacySaleItems, pharmacyBatches, pharmacyUnits, items: storeItems, customerDebts, customers, expenses, payments, currentStore, formatCurrency, user } = useApp();
  const { props: pageProps } = usePage<any>();
  const activeStoreId = currentStore?.id || pageProps?.activeStore?.id || '';
  const [tab, setTab] = useState<'today' | 'month' | 'all'>('today');
  const [selectedAccountId, setSelectedAccountId] = useState<string | 'all'>('all');
  const [pricingTierFilter, setPricingTierFilter] = useState<'all' | 'retail' | 'wholesale' | 'mixed'>('all');
  const [paymentAccounts, setPaymentAccounts] = useState<PaymentAccount[]>([]);
  const [selectedReceipt, setSelectedReceipt] = useState<any | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(50);
  const [fetchedSales, setFetchedSales] = useState<any[]>([]);
  const [fetchedSaleItems, setFetchedSaleItems] = useState<any[]>([]);
  const [fetchedPharmSales, setFetchedPharmSales] = useState<any[]>([]);
  const [fetchedPharmSaleItems, setFetchedPharmSaleItems] = useState<any[]>([]);
  const [fetchedPayments, setFetchedPayments] = useState<any[]>([]);

  useEffect(() => {
    setVisibleCount(50);
  }, [tab, selectedAccountId, activeStoreId]);

  useEffect(() => {
    if (!activeStoreId) return;
    let cancelled = false;

    Promise.all([
      apiClient
        .from('payment_accounts')
        .select('id, account_name, account_type, is_active')
        .eq('store_id', activeStoreId)
        .eq('is_active', true)
        .order('created_at', { ascending: true }),
      apiClient
        .from('sales')
        .select('*')
        .eq('store_id', activeStoreId)
        .order('created_at', { ascending: false }),
      apiClient
        .from('pharmacy_sales')
        .select('*')
        .eq('store_id', activeStoreId)
        .order('created_at', { ascending: false }),
      apiClient
        .from('payments')
        .select('*')
        .eq('store_id', activeStoreId)
        .order('created_at', { ascending: false }),
    ]).then(async ([accRes, salesRes, pharmSalesRes, payRes]) => {
      if (cancelled) return;
      if (accRes.data) setPaymentAccounts(accRes.data);
      const sList = Array.isArray(salesRes.data) ? salesRes.data : [];
      const psList = Array.isArray(pharmSalesRes.data) ? pharmSalesRes.data : [];
      setFetchedSales(sList);
      setFetchedPharmSales(psList);
      if (Array.isArray(payRes.data)) setFetchedPayments(payRes.data);

      if (sList.length > 0) {
        const { data: siData } = await apiClient.from('sale_items').select('*');
        if (!cancelled && Array.isArray(siData)) setFetchedSaleItems(siData);
      }
      if (psList.length > 0) {
        const { data: psiData } = await apiClient.from('pharmacy_sale_items').select('*');
        if (!cancelled && Array.isArray(psiData)) setFetchedPharmSaleItems(psiData);
      }
    }).catch(() => {});

    return () => { cancelled = true; };
  }, [activeStoreId]);

  const now = new Date();
  const today = now.toDateString();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  // Pre-index lookup maps in O(N) to eliminate O(N*M) nested loops
  const storeItemsById = useMemo(() => {
    const map = new Map<string, typeof storeItems[0]>();
    for (const item of storeItems) map.set(item.id, item);
    return map;
  }, [storeItems]);

  const customersById = useMemo(() => {
    const map = new Map<string, typeof customers[0]>();
    for (const c of customers) map.set(c.id, c);
    return map;
  }, [customers]);

  const pharmacyBatchesById = useMemo(() => {
    const map = new Map<string, any>();
    for (const b of pharmacyBatches || []) map.set(b.id, b);
    return map;
  }, [pharmacyBatches]);

  const pharmacyUnitsByKey = useMemo(() => {
    const map = new Map<string, any>();
    for (const u of pharmacyUnits || []) {
      map.set(`${u.medicine_id}:${String(u.unit_name || '').toLowerCase()}`, u);
    }
    return map;
  }, [pharmacyUnits]);

  const pharmacyBaseCostByMedId = useMemo(() => {
    const map = new Map<string, number>();
    for (const u of pharmacyUnits || []) {
      const unitCost = Number(u.cost_price || 0);
      if (unitCost <= 0) continue;
      const mult = Math.max(1, Number(u.multiplier_to_base || 1));
      const baseCost = unitCost / mult;
      if (u.is_base_unit || !map.has(u.medicine_id)) {
        map.set(u.medicine_id, baseCost);
      }
    }
    return map;
  }, [pharmacyUnits]);

  const paymentsLookup = useMemo(() => {
    const salePaymentBySaleId = new Map<string, typeof payments[0]>();
    const pharmPaymentByRef = new Map<string, typeof payments[0]>();
    const debtCollectionsBySaleId = new Map<string, number>();
    const returnRefundsBySaleId = new Map<string, number>();
    const pharmDebtByInvoice = new Map<string, typeof customerDebts[0]>();

    for (const d of customerDebts) {
      if (d.sale_id) continue;
      const inv = extractPharmacyInvoiceNumber(d.notes);
      if (inv && !pharmDebtByInvoice.has(inv)) {
        pharmDebtByInvoice.set(inv, d);
      }
    }

    for (const p of payments) {
      if (p.payment_type === 'pharmacy_sale' && p.reference) {
        pharmPaymentByRef.set(String(p.reference), p);
        continue;
      }
      if (!p.sale_id) continue;
      const amt = Number(p.amount || 0);
      if (p.payment_type === 'return' || p.direction === 'out' || amt < 0) {
        returnRefundsBySaleId.set(
          p.sale_id,
          (returnRefundsBySaleId.get(p.sale_id) || 0) + Math.abs(amt)
        );
      } else if (p.payment_type === 'sale' && !salePaymentBySaleId.has(p.sale_id)) {
        salePaymentBySaleId.set(p.sale_id, p);
      } else if (p.payment_type === 'debt_collection') {
        debtCollectionsBySaleId.set(
          p.sale_id,
          (debtCollectionsBySaleId.get(p.sale_id) || 0) + amt
        );
      }
    }
    return { salePaymentBySaleId, pharmPaymentByRef, debtCollectionsBySaleId, returnRefundsBySaleId, pharmDebtByInvoice };
  }, [payments, customerDebts]);

  const mergedRetailSales = useMemo(() => {
    const map = new Map<string, any>();
    for (const s of fetchedSales) map.set(s.id, s);
    for (const s of sales) if (!map.has(s.id)) map.set(s.id, s);
    return Array.from(map.values());
  }, [fetchedSales, sales]);

  const mergedPharmSales = useMemo(() => {
    const map = new Map<string, any>();
    for (const ps of fetchedPharmSales) map.set(ps.id, ps);
    for (const ps of pharmacySales || []) if (!map.has(ps.id)) map.set(ps.id, ps);
    return Array.from(map.values());
  }, [fetchedPharmSales, pharmacySales]);

  const mergedSaleItems = useMemo(() => {
    const map = new Map<string, any>();
    for (const si of fetchedSaleItems) map.set(si.id, si);
    for (const si of saleItems) if (!map.has(si.id)) map.set(si.id, si);
    return Array.from(map.values());
  }, [fetchedSaleItems, saleItems]);

  const mergedPharmSaleItems = useMemo(() => {
    const map = new Map<string, any>();
    for (const psi of fetchedPharmSaleItems) map.set(psi.id, psi);
    for (const psi of pharmacySaleItems || []) if (!map.has(psi.id)) map.set(psi.id, psi);
    return Array.from(map.values());
  }, [fetchedPharmSaleItems, pharmacySaleItems]);

  const mergedPayments = useMemo(() => {
    const map = new Map<string, any>();
    for (const p of fetchedPayments) map.set(p.id, p);
    for (const p of payments) if (!map.has(p.id)) map.set(p.id, p);
    return Array.from(map.values());
  }, [fetchedPayments, payments]);

  // Unified Sales stream: Retail/Grocery POS sales + Pharmacy Dispensary sales
  const unifiedSales = useMemo(() => {
    const pharmMapped = mergedPharmSales.map((ps: any) => {
      const matchedPayment = ps.invoice_number ? paymentsLookup.pharmPaymentByRef.get(String(ps.invoice_number)) : undefined;
      const resolvedAccId = ps.payment_account_id || matchedPayment?.payment_account_id || null;
      const net = Number(ps.net_amount ?? ps.total_amount ?? 0);
      const paid = Number(ps.paid_amount ?? 0);
      const bal = Number(ps.balance_amount ?? Math.max(0, net - paid));
      return {
        id: ps.id,
        store_id: ps.store_id,
        receipt_no: ps.invoice_number,
        customer_id: ps.patient_id || null,
        staff_user_id: '',
        sale_type: (bal > 0 ? (paid > 0 ? 'mixed' : 'credit') : (ps.payment_method || 'cash')) as any,
        subtotal: Number(ps.total_amount ?? net),
        discount: Number(ps.discount_amount ?? 0),
        tax: 0,
        total: net,
        paid_amount: paid,
        outstanding_amount: bal,
        status: 'completed' as const,
        payment_account_id: resolvedAccId,
        sold_at: ps.created_at,
        created_at: ps.created_at,
        is_pharmacy_sale: true,
        patient_name: ps.patient_name || 'Walk-in Patient',
      };
    });

    return [...mergedRetailSales, ...pharmMapped].sort(
      (a: any, b: any) => new Date(b.sold_at || b.created_at).getTime() - new Date(a.sold_at || a.created_at).getTime()
    );
  }, [mergedRetailSales, mergedPharmSales, paymentsLookup]);

  const saleItemsBySaleId = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const si of mergedSaleItems) {
      const list = map.get(si.sale_id);
      if (list) list.push(si);
      else map.set(si.sale_id, [si]);
    }
    for (const psi of mergedPharmSaleItems) {
      const batch = psi.batch_id ? pharmacyBatchesById.get(psi.batch_id) : undefined;
      const unit = pharmacyUnitsByKey.get(`${psi.medicine_id}:${String(psi.unit_name || '').toLowerCase()}`);
      const fallbackBaseCost = pharmacyBaseCostByMedId.get(psi.medicine_id) || 0;
      let unitCost = 0;
      if (batch && Number(batch.cost_per_base_unit) > 0) {
        unitCost = Number(batch.cost_per_base_unit) * Number(psi.multiplier_to_base || 1);
      } else if (unit && Number(unit.cost_price) > 0) {
        unitCost = Number(unit.cost_price);
      } else if (fallbackBaseCost > 0) {
        unitCost = fallbackBaseCost * Number(psi.multiplier_to_base || 1);
      }
      const mappedItem = {
        id: psi.id,
        sale_id: psi.pharmacy_sale_id,
        item_id: psi.medicine_id,
        item_name: psi.medicine_name || 'Medicine',
        unit_name: psi.unit_name || null,
        batch_number: psi.batch_number || null,
        expiry_date: psi.expiry_date || null,
        quantity: Number(psi.quantity || 1),
        cost_price: unitCost,
        sell_price: Number(psi.unit_price || 0),
        line_total: Number(psi.total_price ?? (Number(psi.quantity || 1) * Number(psi.unit_price || 0))),
      };
      const list = map.get(psi.pharmacy_sale_id);
      if (list) list.push(mappedItem);
      else map.set(psi.pharmacy_sale_id, [mappedItem]);
    }
    return map;
  }, [mergedSaleItems, mergedPharmSaleItems, pharmacyBatchesById, pharmacyUnitsByKey, pharmacyBaseCostByMedId]);

  const debtBySaleId = useMemo(() => {
    const map = new Map<string, typeof customerDebts[0]>();
    for (const d of customerDebts) {
      if (d.sale_id && !map.has(d.sale_id)) map.set(d.sale_id, d);
    }
    return map;
  }, [customerDebts]);

  const getSalePricingTier = useCallback((sale: any): 'retail' | 'wholesale' | 'mixed' => {
    if (sale.pricing_tier === 'wholesale' || sale.pricing_tier === 'mixed' || sale.pricing_tier === 'retail') {
      return sale.pricing_tier;
    }
    const items = saleItemsBySaleId.get(sale.id) || [];
    const hasWholesale = items.some((si: any) => si.unit_type === 'wholesale');
    const hasRetail = items.some((si: any) => !si.unit_type || si.unit_type === 'retail');
    if (hasWholesale && hasRetail) return 'mixed';
    if (hasWholesale) return 'wholesale';
    return 'retail';
  }, [saleItemsBySaleId]);

  // 1. Filter Sales strictly for the current store, completed (non-voided), and matching the date range
  const baseFilteredSales = useMemo(() => {
    return unifiedSales.filter((s: any) => {
      if (s.store_id !== activeStoreId || s.status === 'voided') return false;
      if (selectedAccountId !== 'all' && s.payment_account_id !== selectedAccountId) return false;
      if (tab === 'all') return true;
      const dateStr = s.sold_at || s.created_at;
      if (!dateStr) return false;
      const d = new Date(dateStr);
      if (tab === 'today') return d.toDateString() === today;
      if (tab === 'month') return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
      return true;
    });
  }, [unifiedSales, activeStoreId, selectedAccountId, tab, today, currentMonth, currentYear]);

  const filteredSales = useMemo(() => {
    if (pricingTierFilter === 'all') return baseFilteredSales;
    return baseFilteredSales.filter((s: any) => getSalePricingTier(s) === pricingTierFilter);
  }, [baseFilteredSales, pricingTierFilter, getSalePricingTier]);

  // Filter Operating Expenses for the same period
  const filteredExpenses = useMemo(() => {
    return expenses.filter(e => {
      if (e.store_id !== currentStore?.id) return false;
      const d = new Date(e.created_at);
      if (tab === 'today') return d.toDateString() === today;
      if (tab === 'month') return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
      return true;
    });
  }, [expenses, currentStore?.id, tab, today, currentMonth, currentYear]);

  // Filter Payments (Cash Flow events) for the same period
  const filteredPayments = useMemo(() => {
    return payments.filter(p => {
      if (p.store_id !== currentStore?.id) return false;
      if (selectedAccountId !== 'all' && p.payment_account_id !== selectedAccountId) return false;
      const d = new Date(p.created_at);
      if (tab === 'today') return d.toDateString() === today;
      if (tab === 'month') return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
      return true;
    });
  }, [payments, currentStore?.id, selectedAccountId, tab, today, currentMonth, currentYear]);

  // Helper: Cash collected strictly at POS checkout for a sale (O(1) lookup)
  const getSaleCheckoutCash = useCallback((sale: any) => {
    if (sale.is_pharmacy_sale) {
      const pharmP = sale.receipt_no ? paymentsLookup.pharmPaymentByRef.get(String(sale.receipt_no)) : undefined;
      if (pharmP) return Number(pharmP.amount || 0);
      const pharmDebt = sale.receipt_no ? paymentsLookup.pharmDebtByInvoice.get(String(sale.receipt_no)) : undefined;
      if (pharmDebt) return Math.max(0, Number(sale.total || 0) - Number(pharmDebt.original_amount || 0));
      return Number(sale.paid_amount || 0);
    }
    const returnRefunds = paymentsLookup.returnRefundsBySaleId.get(sale.id) || 0;
    const saleP = paymentsLookup.salePaymentBySaleId.get(sale.id);
    if (saleP) return Math.max(0, Number(saleP.amount || 0) - returnRefunds);

    const debt = debtBySaleId.get(sale.id);
    if (debt) return Math.max(0, Number(sale.total || 0) - Number(debt.original_amount || 0));

    // Fallback: paid_amount minus any debt collections for this sale
    const debtCollections = paymentsLookup.debtCollectionsBySaleId.get(sale.id) || 0;
    return Math.max(0, Number(sale.paid_amount || 0) - debtCollections);
  }, [paymentsLookup, debtBySaleId]);

  // Helper: Get financial breakdown for any sale (revenue excl tax, COGS, full gross profit) in O(items_in_sale)
  const getSaleFinancials = useCallback((sale: typeof sales[0]) => {
    const sItems = saleItemsBySaleId.get(sale.id) || [];
    let saleCogs = 0;
    let saleProfit = 0;
    let itemsCount = 0;

    for (const si of sItems) {
      const qty = Number(si.quantity || 0);
      itemsCount += qty;
      let cost = Number(si.cost_price || 0);
      if (cost <= 0) {
        const product = storeItemsById.get(si.item_id);
        if (product && Number(product.cost_price) > 0) {
          cost = Number(product.cost_price);
        }
      }
      const sell = Number(si.sell_price || 0);
      saleCogs += cost * qty;
      saleProfit += (sell - cost) * qty;
    }

    if (Number(sale.discount) > 0 && saleProfit > 0) {
      saleProfit = Math.max(0, saleProfit - Number(sale.discount));
    }

    const saleTotal = Number(sale.total) || 1;
    // Revenue excluding tax (IFRS 15 / GAAP): subtotal minus discount
    const saleRevenue = Number(sale.subtotal || 0) - Number(sale.discount || 0);
    const saleTax = Number(sale.tax || 0);

    return {
      itemsCount,
      saleCogs,
      saleRevenue,
      saleTotal,
      saleTax,
      saleProfit,
    };
  }, [saleItemsBySaleId, storeItemsById]);

  // =========================================================================
  // IFRS / GAAP ACCRUAL BASIS FINANCIAL AGGREGATIONS (Single-pass memoized)
  // =========================================================================
  const reportAggregates = useMemo(() => {
    let totalRevenue = 0;
    let totalCogs = 0;
    let totalItemsSold = 0;
    let totalCheckoutCash = 0;
    let totalCreditExtended = 0;
    let totalOutstandingCredit = 0;
    let totalTaxInvoiced = 0;
    const perSaleMetrics = new Map<string, {
      saleRevenue: number;
      saleCogs: number;
      saleProfit: number;
      checkoutCash: number;
    }>();

    for (const sale of filteredSales) {
      const fin = getSaleFinancials(sale);
      const checkoutCash = getSaleCheckoutCash(sale);
      totalRevenue += fin.saleRevenue;
      totalCogs += fin.saleCogs;
      totalItemsSold += fin.itemsCount;
      totalCheckoutCash += checkoutCash;
      totalCreditExtended += Math.max(0, Number(sale.total || 0) - checkoutCash);
      totalOutstandingCredit += Number(sale.outstanding_amount || 0);
      totalTaxInvoiced += Number(sale.tax || 0);
      perSaleMetrics.set(sale.id, {
        saleRevenue: fin.saleRevenue,
        saleCogs: fin.saleCogs,
        saleProfit: fin.saleProfit,
        checkoutCash,
      });
    }

    return {
      totalRevenue,
      totalCogs,
      totalItemsSold,
      totalCheckoutCash,
      totalCreditExtended,
      totalOutstandingCredit,
      totalTaxInvoiced,
      perSaleMetrics,
    };
  }, [filteredSales, getSaleFinancials, getSaleCheckoutCash]);

  const {
    totalRevenue,
    totalCogs,
    totalItemsSold,
    totalCheckoutCash,
    totalCreditExtended,
    totalOutstandingCredit,
    totalTaxInvoiced,
    perSaleMetrics,
  } = reportAggregates;

  // 3. Gross Profit (FULL gross profit recognized on transaction date: Revenue - COGS)
  const grossProfit = totalRevenue - totalCogs;
  const grossMarginPct = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;

  // 4. Operating Expenses (excluding reversed/refunded expenses)
  const totalExpenses = useMemo(() => {
    return filteredExpenses
      .filter(e => e.status !== 'reversed' && e.expense_type !== 'Purchase' && e.expense_type !== 'Supplier Payment')
      .reduce((s, e) => s + Number(e.amount || 0), 0);
  }, [filteredExpenses]);

  // 5. Net Profit: Strictly Gross Profit - Expenses (Net Profit <= Gross Profit when expenses >= 0)
  const totalLoss = 0;
  const netProfit = grossProfit - totalExpenses - totalLoss;

  //    - Debt settlements collected in this period (Cash Inflow, reduces AR, DOES NOT re-add profit)
  const totalDebtCollections = useMemo(() => {
    return filteredPayments
      .filter(p => p.payment_type === 'debt_collection')
      .reduce((s, p) => s + Number(p.amount || 0), 0);
  }, [filteredPayments]);

  // 8. Payment Accounts breakdown
  const salePaymentsByMethod = useMemo(() => {
    return paymentAccounts.map(acc => {
      const total = filteredSales
        .filter(s => s.payment_account_id === acc.id)
        .reduce((s, sale) => s + (perSaleMetrics.get(sale.id)?.checkoutCash ?? getSaleCheckoutCash(sale)), 0);
      return { account: acc, total };
    }).filter(item => item.total > 0 || paymentAccounts.length <= 6);
  }, [paymentAccounts, filteredSales, perSaleMetrics, getSaleCheckoutCash]);

  const creditPaymentsByMethod = useMemo(() => {
    return paymentAccounts.map(acc => {
      const total = filteredPayments
        .filter(p => p.payment_type === 'debt_collection' && p.payment_account_id === acc.id)
        .reduce((s, p) => s + Number(p.amount || 0), 0);
      return { account: acc, total };
    }).filter(item => item.total > 0 || paymentAccounts.length <= 6);
  }, [paymentAccounts, filteredPayments]);

  const tierBreakdown = useMemo(() => {
    const stats = {
      retail: { count: 0, revenue: 0, cogs: 0, profit: 0 },
      wholesale: { count: 0, revenue: 0, cogs: 0, profit: 0 },
      mixed: { count: 0, revenue: 0, cogs: 0, profit: 0 },
    };
    for (const s of baseFilteredSales) {
      const tier = getSalePricingTier(s);
      const f = getSaleFinancials(s);
      stats[tier].count += 1;
      stats[tier].revenue += f.saleRevenue;
      stats[tier].cogs += f.saleCogs;
      stats[tier].profit += f.saleProfit;
    }
    return stats;
  }, [baseFilteredSales, getSalePricingTier, getSaleFinancials]);

  const dateDisplay = tab === 'today' ? now.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) : tab === 'month' ? now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : 'All Time';

  const getAccountIcon = (type: string) => {
    switch (type) {
      case 'Cash': return DollarSign;
      case 'Mobile Money': return Wallet;
      case 'Bank': return BarChart3;
      default: return Wallet;
    }
  };

  const handleOpenReceipt = async (sale: any) => {
    const items = saleItemsBySaleId.get(sale.id) || [];
    const customer = (sale.customer_id && customersById.get(sale.customer_id))
      || (sale.patient_name ? { name: sale.patient_name, phone: '' } : undefined);
    const debt = debtBySaleId.get(sale.id);
    const acc = paymentAccounts.find(pa => pa.id === sale.payment_account_id);
    const initialMethod = acc ? acc.account_name : (sale.sale_type === 'cash' ? 'Cash' : (sale.sale_type || 'Cash'));

    setSelectedReceipt({
      sale,
      items,
      customer,
      debt,
      paymentMethod: initialMethod,
      isLoadingItems: items.length === 0,
    });

    try {
      const res = await fetch(`/api/rest/v1/receipt-details/${encodeURIComponent(sale.id)}`, {
        headers: { 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'same-origin',
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && json?.sale) {
          setSelectedReceipt((prev: any) => {
            if (!prev || prev.sale?.id !== sale.id) return prev;
            return {
              ...prev,
              sale: { ...prev.sale, ...json.sale },
              items: Array.isArray(json.items) && json.items.length > 0 ? json.items : prev.items,
              customer: json.customer || prev.customer,
              paymentMethod: json.paymentMethod || prev.paymentMethod,
              paymentSplits: json.paymentSplits || prev.paymentSplits,
              cashierName: json.cashierName || prev.cashierName,
              isLoadingItems: false,
            };
          });
          return;
        }
      }
    } catch {
      // keep local fallback
    }

    setSelectedReceipt((prev: any) => (prev && prev.sale?.id === sale.id ? { ...prev, isLoadingItems: false } : prev));
  };

  const MetricCard = ({ icon: Icon, label, value, color = 'text-primary', bgColor = 'bg-primary/10', subtitle, badge }: any) => (
    <div className="bg-card rounded-2xl p-6 border border-border shadow-sm flex items-center gap-5 transition-transform hover:-translate-y-1 relative overflow-hidden">
      <div className={`w-14 h-14 rounded-xl ${bgColor} flex items-center justify-center shrink-0`}>
        <Icon size={24} className={color} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <p className="text-sm font-bold text-muted-foreground capitalize tracking-wider truncate">{label}</p>
          {badge && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-muted text-muted-foreground">
              {badge}
            </span>
          )}
        </div>
        <p className={`text-2xl font-black ${color} truncate tracking-tight`}>{value}</p>
        {subtitle && <p className="text-[11px] font-medium text-muted-foreground mt-0.5">{subtitle}</p>}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-background pb-12">
      <PageHeader
        title="Sales Report"
        rightAction={
          <div className="flex items-center gap-4">
            <select
              value={selectedAccountId}
              onChange={e => setSelectedAccountId(e.target.value)}
              className="px-4 py-2 h-10 rounded-xl border border-border bg-card text-sm font-bold shadow-sm focus:outline-none focus:border-primary transition-colors appearance-none"
            >
              <option value="all">All Payment Accounts</option>
              {paymentAccounts.map(pa => (
                <option key={pa.id} value={pa.id}>{pa.account_name}</option>
              ))}
            </select>
            <div className="flex bg-muted/50 p-1.5 rounded-xl border border-border">
              {(['today', 'month', 'all'] as const).map(t => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`px-6 py-2 rounded-lg font-bold text-sm transition-all flex items-center justify-center gap-2 capitalize ${tab === t ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/5'}`}
                >
                  {t === 'month' ? 'This Month' : t === 'all' ? 'All Time' : 'Today'}
                </button>
              ))}
            </div>
          </div>
        }
      />

      <div className="p-4 sm:p-6 md:px-8 space-y-8 max-w-7xl mx-auto w-full">
        {/* Date & Accounting Standard Badge */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-foreground bg-card p-4 rounded-xl border border-border shadow-sm inline-flex">
            <CalendarDays size={20} className="text-primary" />
            <h2 className="text-base font-bold capitalize">{dateDisplay}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-card p-1 rounded-xl border border-border shadow-sm">
              {(['all', 'retail', 'wholesale', 'mixed'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setPricingTierFilter(tier)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold capitalize transition-all ${
                    pricingTierFilter === tier
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tier === 'all' ? 'All Tiers' : tier}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-primary/10 border border-primary/20 text-primary text-xs font-bold">
              <CheckCircle2 size={14} />
              <span>IFRS / GAAP Accrual Basis (Profit Recognized on Sale Date)</span>
            </div>
          </div>
        </div>

        {/* Retail vs Wholesale Channel Breakdown */}
        {baseFilteredSales.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {([
              { key: 'retail' as const, label: 'Retail Sales', accent: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/20' },
              { key: 'wholesale' as const, label: 'Wholesale Sales', accent: 'text-indigo-600 dark:text-indigo-400', bg: 'bg-indigo-500/10 border-indigo-500/20' },
              { key: 'mixed' as const, label: 'Mixed Tier Sales', accent: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-500/10 border-amber-500/20' },
            ]).map((ch) => {
              const s = tierBreakdown[ch.key];
              const margin = s.revenue > 0 ? (s.profit / s.revenue) * 100 : 0;
              return (
                <button
                  key={ch.key}
                  type="button"
                  onClick={() => setPricingTierFilter(pricingTierFilter === ch.key ? 'all' : ch.key)}
                  className={`text-left p-4 rounded-2xl border bg-card shadow-sm transition-all hover:border-primary/40 ${
                    pricingTierFilter === ch.key ? 'ring-2 ring-primary/30 border-primary' : 'border-border'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-muted-foreground">{ch.label}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${ch.bg} ${ch.accent}`}>
                      {s.count} {s.count === 1 ? 'sale' : 'sales'}
                    </span>
                  </div>
                  <p className="text-xl font-black text-foreground">{formatCurrency(s.revenue)}</p>
                  <p className="text-[11px] font-semibold text-muted-foreground mt-0.5">
                    Profit: <span className={ch.accent}>{formatCurrency(s.profit)}</span> ({margin.toFixed(1)}% margin)
                  </p>
                </button>
              );
            })}
          </div>
        )}

        {filteredSales.length === 0 && tab !== 'all' ? (
          <div className="bg-card rounded-2xl border border-border p-16 text-center shadow-sm flex flex-col items-center">
            <div className="w-24 h-24 rounded-full bg-muted/50 flex items-center justify-center mb-6">
              <Activity size={40} className="text-muted-foreground/50" />
            </div>
            <h3 className="text-xl font-bold text-foreground mb-2 capitalize">No transactions</h3>
            <p className="text-muted-foreground">There are no transactions in this period.</p>
          </div>
        ) : (
          <div className="space-y-8">

            {/* Top Level Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Net Profit Big Banner Card */}
              <div className="bg-card rounded-3xl p-8 border border-border shadow-sm flex flex-col justify-center items-center text-center overflow-hidden relative">
                <div className={`absolute top-0 w-full h-2 ${netProfit >= 0 ? 'bg-success' : 'bg-destructive'}`}></div>
                <p className="text-sm font-bold text-muted-foreground capitalize tracking-widest mb-1">Net Profit</p>
                <p className="text-[11px] font-medium text-muted-foreground/80 mb-3">Gross Profit ({formatCurrency(grossProfit)}) - Expenses ({formatCurrency(totalExpenses)})</p>
                <p className={`text-5xl md:text-6xl font-black tracking-tighter ${netProfit >= 0 ? 'text-success' : 'text-destructive'}`}>
                  {formatCurrency(netProfit)}
                </p>
                <div className="flex items-center gap-2 mt-6">
                  <div className={`px-4 py-1.5 rounded-full text-xs font-bold capitalize tracking-wider ${netProfit >= 0 ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive'}`}>
                    {netProfit >= 0 ? 'Profitable' : 'Net Loss'}
                  </div>
                  <div className="px-3 py-1.5 rounded-full text-xs font-bold bg-muted text-muted-foreground">
                    Margin: {grossMarginPct.toFixed(1)}%
                  </div>
                </div>
              </div>

              {/* Accrual Core Metrics Grid */}
              <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-6">
                <MetricCard
                  icon={BarChart3}
                  label="Total Revenue"
                  value={formatCurrency(totalRevenue)}
                  color="text-primary"
                  bgColor="bg-primary/10"
                  subtitle="Invoiced Sales (Cash + Credit, Excl. Tax)"
                  badge="Accrual"
                />
                <MetricCard
                  icon={TrendingDown}
                  label="Cost of Goods (COGS)"
                  value={formatCurrency(totalCogs)}
                  color="text-indigo-600 dark:text-indigo-400"
                  bgColor="bg-indigo-500/10"
                  subtitle="Stored cost basis of items discharged"
                  badge="COGS"
                />
                <MetricCard
                  icon={TrendingUp}
                  label="Gross Profit"
                  value={formatCurrency(grossProfit)}
                  color="text-success"
                  bgColor="bg-success/10"
                  subtitle="Total Revenue - COGS (Full Margin Earned)"
                  badge="On Sale Date"
                />
                <MetricCard
                  icon={DollarSign}
                  label="Operating Expenses"
                  value={formatCurrency(totalExpenses)}
                  color="text-destructive"
                  bgColor="bg-destructive/10"
                  subtitle="Operating overheads & staff costs"
                  badge="Expenses"
                />
              </div>
            </div>

            {/* Cash Flow vs Credit Accounts Receivable Section */}
            <div className="bg-card rounded-3xl p-6 sm:p-8 border border-border shadow-sm space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/50 pb-4">
                <div>
                  <h3 className="font-black text-foreground text-xl capitalize">Cash Flow & Accounts Receivable</h3>
                  <p className="text-sm text-muted-foreground mt-1">
                    Profit is recognized 100% on sale date. Debt collections increase Cash Flow and clear Accounts Receivable without double-counting profit.
                  </p>
                </div>
                <div className="text-xs font-bold px-3 py-1.5 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 self-start sm:self-auto">
                  Separation of Profit vs Collection
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                <MetricCard
                  icon={ArrowDownToLine}
                  label="Cash Inflow (POS)"
                  value={formatCurrency(totalCheckoutCash)}
                  color="text-primary"
                  bgColor="bg-primary/10"
                  subtitle="Down payments & cash sales at checkout"
                />
                <MetricCard
                  icon={Wallet}
                  label="Credit Invoiced (AR)"
                  value={formatCurrency(totalCreditExtended)}
                  color="text-amber-600 dark:text-amber-400"
                  bgColor="bg-amber-500/10"
                  subtitle="Receivables created on credit sales"
                />
                <MetricCard
                  icon={BarChart3}
                  label="Debt Collections"
                  value={formatCurrency(totalDebtCollections)}
                  color="text-blue-500"
                  bgColor="bg-blue-500/10"
                  subtitle="Cash collected on customer accounts"
                />
                <MetricCard
                  icon={Clock}
                  label="Outstanding Balance Due"
                  value={formatCurrency(totalOutstandingCredit)}
                  color="text-destructive"
                  bgColor="bg-destructive/10"
                  subtitle="Unpaid credit remaining from period"
                />
              </div>
            </div>

            {/* Operational & Tax Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              <MetricCard
                icon={Package}
                label="Total Items Sold"
                value={totalItemsSold.toString()}
                color="text-foreground"
                bgColor="bg-muted"
                subtitle="Sum of unit quantities sold"
              />
              <MetricCard
                icon={FileText}
                label="Total Invoices / Sales"
                value={filteredSales.length.toString()}
                color="text-primary"
                bgColor="bg-primary/10"
                subtitle="Completed sales transactions"
              />
              {currentStore?.tax_enabled && (
                <MetricCard
                  icon={DollarSign}
                  label="Tax Invoiced (Liability)"
                  value={formatCurrency(totalTaxInvoiced)}
                  color="text-amber-500"
                  bgColor="bg-amber-500/10"
                  subtitle="Tax liability (excluded from profit)"
                />
              )}
            </div>

            {/* Payment Methods Breakdown */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-8 pt-4">
              <div className="bg-card rounded-3xl p-6 sm:p-8 border border-border shadow-sm">
                <h3 className="font-black text-foreground text-xl mb-6 capitalize">Payment Accounts <span className="text-muted-foreground font-medium text-lg">(POS Cash Sales)</span></h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {salePaymentsByMethod.length > 0 ? (
                    salePaymentsByMethod.map(({ account, total }) => (
                      <MetricCard
                        key={account.id}
                        icon={getAccountIcon(account.account_type)}
                        label={account.account_name}
                        value={formatCurrency(total)}
                        color="text-primary"
                        bgColor="bg-primary/10"
                      />
                    ))
                  ) : (
                    <div className="col-span-2 p-8 border border-dashed border-border rounded-2xl text-center">
                      <p className="text-sm font-bold text-muted-foreground">No payment accounts configured</p>
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-card rounded-3xl p-6 sm:p-8 border border-border shadow-sm">
                <h3 className="font-black text-foreground text-xl mb-6 capitalize">Payment Accounts <span className="text-muted-foreground font-medium text-lg">(Credit Settlements)</span></h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {creditPaymentsByMethod.length > 0 ? (
                    creditPaymentsByMethod.map(({ account, total }) => (
                      <MetricCard
                        key={account.id}
                        icon={getAccountIcon(account.account_type)}
                        label={account.account_name}
                        value={formatCurrency(total)}
                        color="text-blue-500"
                        bgColor="bg-blue-500/10"
                      />
                    ))
                  ) : (
                    <div className="col-span-2 p-8 border border-dashed border-border rounded-2xl text-center">
                      <p className="text-sm font-bold text-muted-foreground">No payment accounts configured</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Filtered Transactions List */}
            <div className="bg-card rounded-3xl border border-border shadow-sm overflow-hidden mt-8">
              <div className="p-6 border-b border-border/50 bg-muted/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-black text-foreground text-xl capitalize">Invoices & Transactions List</h3>
                  <p className="text-sm text-muted-foreground mt-1">Filtered by your selected date and payment account. Click receipt reference to view full POS breakdown.</p>
                </div>
                <div className="text-xs font-bold text-muted-foreground bg-muted/40 px-3 py-1.5 rounded-xl border border-border/50">
                  {filteredSales.length} {filteredSales.length === 1 ? 'Invoice' : 'Invoices'} Recorded
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-muted/30 border-b border-border">
                    <tr>
                      <th className="px-5 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Time</th>
                      <th className="px-5 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Receipt</th>
                      <th className="px-5 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest">Type</th>
                      <th className="px-5 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-right">Revenue (Ex. Tax)</th>
                      <th className="px-5 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-right">COGS</th>
                      <th className="px-5 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-right">Gross Profit</th>
                      <th className="px-5 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-right">Total Invoice</th>
                      <th className="px-5 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-right">Paid at POS</th>
                      <th className="px-5 py-4 text-[11px] font-bold text-muted-foreground capitalize tracking-widest text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {filteredSales.slice(0, visibleCount).map(sale => {
                      const metrics = perSaleMetrics.get(sale.id);
                      const saleRevenue = metrics ? metrics.saleRevenue : 0;
                      const saleCogs = metrics ? metrics.saleCogs : 0;
                      const saleProfit = metrics ? metrics.saleProfit : 0;
                      const checkoutCash = metrics ? metrics.checkoutCash : 0;
                      const isFullyPaid = Number(sale.outstanding_amount || 0) === 0;

                      return (
                        <tr key={sale.id} className="hover:bg-muted/30 transition-colors">
                          <td className="px-5 py-4 text-xs font-medium text-foreground">
                            {new Date(sale.sold_at || sale.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                          </td>
                          <td className="px-5 py-4">
                            <button
                              type="button"
                              onClick={() => handleOpenReceipt(sale)}
                              title="Click to view full POS receipt details"
                              className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-primary hover:text-primary/80 hover:underline transition-all group"
                            >
                              <Receipt size={13} className="text-primary group-hover:scale-110 transition-transform" />
                              <span>{sale.receipt_no}</span>
                            </button>
                          </td>
                          <td className="px-5 py-4">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold capitalize tracking-wider ${sale.sale_type === 'cash'
                                  ? 'bg-success/10 text-success border border-success/20'
                                  : sale.sale_type === 'mixed'
                                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                                    : 'bg-primary/10 text-primary border border-primary/20'
                                }`}>
                                {sale.sale_type}
                              </span>
                              {(() => {
                                const tier = getSalePricingTier(sale);
                                return (
                                  <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                                    tier === 'wholesale'
                                      ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                                      : tier === 'mixed'
                                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                        : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  }`}>
                                    {tier}
                                  </span>
                                );
                              })()}
                            </div>
                          </td>
                          <td className="px-5 py-4 text-right text-xs font-bold text-foreground">
                            {formatCurrency(saleRevenue)}
                          </td>
                          <td className="px-5 py-4 text-right text-xs font-medium text-muted-foreground">
                            {formatCurrency(saleCogs)}
                          </td>
                          <td className="px-5 py-4 text-right text-xs font-black text-success">
                            +{formatCurrency(saleProfit)}
                          </td>
                          <td className="px-5 py-4 text-right text-xs font-bold text-foreground">
                            {formatCurrency(sale.total)}
                          </td>
                          <td className="px-5 py-4 text-right text-xs font-bold text-primary">
                            {formatCurrency(checkoutCash)}
                          </td>
                          <td className="px-5 py-4 text-center">
                            {isFullyPaid ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-success bg-success/10 border border-success/20 px-2 py-0.5 rounded-full capitalize">
                                <CheckCircle2 size={11} /> Settled
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-destructive bg-destructive/10 border border-destructive/20 px-2 py-0.5 rounded-full capitalize">
                                <Clock size={11} /> Due: {formatCurrency(sale.outstanding_amount)}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {filteredSales.length === 0 && (
                      <tr>
                        <td colSpan={9} className="px-6 py-12 text-center text-muted-foreground text-sm font-medium">No sales found matching these filters.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {filteredSales.length > visibleCount && (
                <div className="p-4 border-t border-border/50 bg-muted/10 flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">
                    Showing {visibleCount} of {filteredSales.length} invoices
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisibleCount(prev => prev + 50)}
                    className="px-4 py-2 rounded-xl bg-primary/10 text-primary hover:bg-primary/20 text-xs font-bold transition-colors"
                  >
                    Load More Invoices (+50)
                  </button>
                </div>
              )}
            </div>

          </div>
        )}
      </div>

      {/* Unified POS / Pharmacy Receipt Modal */}
      {selectedReceipt && (
        <UnifiedReceiptModal
          open={Boolean(selectedReceipt)}
          onClose={() => setSelectedReceipt(null)}
          sale={selectedReceipt.sale}
          items={selectedReceipt.items || []}
          customer={selectedReceipt.customer || null}
          store={currentStore}
          cashierName={selectedReceipt.cashierName || user?.full_name || ''}
          formatCurrency={formatCurrency}
          paymentMethod={selectedReceipt.paymentMethod}
          paymentSplits={selectedReceipt.paymentSplits}
          paidAtPos={getSaleCheckoutCash(selectedReceipt.sale)}
          isLoadingItems={Boolean(selectedReceipt.isLoadingItems)}
        />
      )}
    </div>
  );
}
