import { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import { router } from '@inertiajs/react';
import { Search, Plus, Minus, ShoppingCart, ScanBarcode, LayoutGrid, Pencil, Monitor, ArrowLeft, X, Tag, Trash2, FileText, Truck } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { api as apiClient } from '@/api';
import type { PaymentSplit } from '@/types';
import { useBarcodeScanner } from '@/hooks/useBarcodeScanner';
import { toast } from 'sonner';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { printQuoteOrDeliveryDocument } from '@/lib/quote-delivery-print';

const BarcodeScanner = lazy(() => import('@/components/BarcodeScanner'));

interface PaymentAccount {
  id: string;
  account_name: string;
  account_type: string;
  is_active: boolean;
}

const isServiceItem = (item?: { type?: string; is_service?: boolean } | null): boolean =>
  item?.type === 'service' || Boolean(item?.is_service);

function mapAccountTypeToPaymentMethod(accountType?: string | null): string {
  const lower = String(accountType || '').toLowerCase();
  if (lower.includes('mobile') || lower.includes('mpesa')) return 'mpesa';
  if (lower.includes('bank')) return 'bank';
  if (lower.includes('card')) return 'card';
  return 'cash';
}

export default function StartSalePage() {
  const { items, cart, addToCart, removeFromCart, updateCartQuantity, updateCartUnit, clearCart, completeSale, customers, customerDebts, formatCurrency, currentStore, updateCartPrice, categories: allCategories, isLicenseActive, user } = useApp();
  const isGroceryMode = currentStore?.business_type === 'grocery_bulk';
  const canOverrideBelowCost = ['owner', 'admin', 'super_admin'].includes(String(user?.role || '').toLowerCase());
  const [allowBelowCost, setAllowBelowCost] = useState(false);
  const [isSavingQuotation, setIsSavingQuotation] = useState(false);
  const [quoteCounts, setQuoteCounts] = useState({ quotes: 0, deliveries: 0, total: 0 });
  const [activeQuoteId, setActiveQuoteId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [failedImageIds, setFailedImageIds] = useState<Record<string, boolean>>({});
  const [showCheckoutMobile, setShowCheckoutMobile] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [paymentAccountId, setPaymentAccountId] = useState<string | null>(null);
  const [saleType, setSaleType] = useState<'cash' | 'credit' | 'mixed'>('cash');
  const [selectedCustomer, setSelectedCustomer] = useState<string | null>(null);
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentAccounts, setPaymentAccounts] = useState<PaymentAccount[]>([]);
  const [splitRows, setSplitRows] = useState<{ id: string; payment_account_id: string; amount: string }[]>([
    { id: 'split-1', payment_account_id: '', amount: '' },
    { id: 'split-2', payment_account_id: '', amount: '' },
  ]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [editingPrice, setEditingPrice] = useState<string | null>(null);
  const [tempPrice, setTempPrice] = useState('');
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});

  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [activeParentId, setActiveParentId] = useState<string | null>(null);

  const storeCategories = useMemo(
    () => (allCategories ? allCategories.filter(c => c.store_id === currentStore?.id) : []),
    [allCategories, currentStore?.id]
  );

  const navigate = (url: string, options?: any) => router.visit(url, options);

  useEffect(() => {
    if (!currentStore) return;
    let cancelled = false;
    apiClient
      .from('payment_accounts')
      .select('id, account_name, account_type, is_active')
      .eq('store_id', currentStore.id)
      .eq('is_active', true)
      .order('created_at', { ascending: true })
      .then(async ({ data }) => {
        if (cancelled) return;
        if (data && data.length > 0) {
          setPaymentAccounts(data);
          setPaymentAccountId(data[0].id);
          setSplitRows([
            { id: 'split-1', payment_account_id: data[0].id, amount: '' },
            { id: 'split-2', payment_account_id: data[1]?.id || data[0].id, amount: '' },
          ]);
          return;
        }
        // Ensure a default Cash payment account exists so POS sales always post to an account ledger
        const { data: created } = await apiClient
          .from('payment_accounts')
          .insert({
            store_id: currentStore.id,
            account_name: 'Cash',
            account_type: 'Cash',
            is_active: true,
          } as any)
          .select()
          .single();
        if (!cancelled && created?.id) {
          setPaymentAccounts([created as PaymentAccount]);
          setPaymentAccountId(created.id);
          setSplitRows([
            { id: 'split-1', payment_account_id: created.id, amount: '' },
            { id: 'split-2', payment_account_id: created.id, amount: '' },
          ]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [currentStore?.id]);

  useEffect(() => {
    const channel = new BroadcastChannel('pos-cart-channel');
    const handleRequest = (e: MessageEvent) => {
      if (e.data.type === 'REQUEST_STATE') {
        channel.postMessage({ type: 'CART_UPDATE', cart, currency: currentStore?.currency || '$', currentStore });
      }
    };
    channel.addEventListener('message', handleRequest);
    channel.postMessage({ type: 'CART_UPDATE', cart, currency: currentStore?.currency || '$', currentStore });

    return () => {
      channel.removeEventListener('message', handleRequest);
      channel.close();
    };
  }, [cart, currentStore]);

  const storeItems = useMemo(
    () =>
      items.filter(
        i =>
          i.store_id === currentStore?.id &&
          i.is_active &&
          (isServiceItem(i) || Number(i.quantity) > 0)
      ),
    [items, currentStore?.id]
  );

  const cartByItemId = useMemo(() => {
    const map = new Map<string, typeof cart[0]>();
    for (const c of cart) {
      map.set(c.item.id, c);
    }
    return map;
  }, [cart]);

  const categoryHasItems = (categoryId: string, categoryName: string, isSub: boolean = false) => {
    if (isSub) {
      return storeItems.some(i => i.sub_category_id === categoryId);
    }
    return storeItems.some(i => i.category === categoryName);
  };

  const topLevelCategories = useMemo(
    () => storeCategories.filter(c => !c.parent_id && categoryHasItems(c.id, c.name, false)),
    [storeCategories, storeItems]
  );

  const currentLevelCategories = useMemo(
    () =>
      activeParentId
        ? storeCategories.filter(c => c.parent_id === activeParentId && categoryHasItems(c.id, c.name, true))
        : topLevelCategories,
    [activeParentId, storeCategories, topLevelCategories, storeItems]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const parentCat = activeParentId ? storeCategories.find(c => c.id === activeParentId) : null;
    return storeItems.filter(i => {
      if (q) {
        const matchesSearch =
          i.name.toLowerCase().includes(q) ||
          i.barcode?.includes(search.trim()) ||
          i.item_code?.toLowerCase().includes(q);
        if (!matchesSearch) return false;
      }

      if (activeParentId) {
        if (activeCategory === 'All') {
          return i.category === parentCat?.name;
        } else {
          return i.sub_category_id === activeCategory;
        }
      } else {
        if (activeCategory === 'All') return true;
        return i.category === activeCategory;
      }
    });
  }, [storeItems, search, activeParentId, activeCategory, storeCategories]);

  const handleCategoryClick = (cat: any) => {
    if (cat === 'All') {
      setActiveCategory('All');
      setActiveParentId(null);
      return;
    }
    if (cat === 'Back') {
      setActiveCategory('All');
      setActiveParentId(null);
      return;
    }

    if (!activeParentId) {
      const subs = storeCategories.filter(c => c.parent_id === cat.id && categoryHasItems(c.id, c.name, true));
      if (subs.length > 0) {
        setActiveParentId(cat.id);
        setActiveCategory('All');
      } else {
        setActiveCategory(cat.name);
      }
    } else {
      setActiveCategory(cat.id);
    }
  };

  const cartSubtotal = cart.reduce((sum, c) => sum + c.line_total, 0);
  const storeTaxRate = currentStore?.tax_enabled ? (currentStore.tax_rate || 0) : 0;
  const taxAmount = cartSubtotal * (storeTaxRate / 100);
  const cartTotal = cartSubtotal + taxAmount;

  // Split / Partial Payment calculations
  const splitTotalPaid = useMemo(() => {
    return Math.round(
      splitRows.reduce((sum, r) => sum + Math.max(0, parseFloat(r.amount) || 0), 0) * 100
    ) / 100;
  }, [splitRows]);

  const parsedPaid = saleType === 'cash'
    ? cartTotal
    : saleType === 'mixed'
      ? splitTotalPaid
      : (paidAmount === '' ? 0 : Math.max(0, Math.min(cartTotal, parseFloat(paidAmount) || 0)));
  const remainingDebt = Math.max(0, Math.round((cartTotal - parsedPaid) * 100) / 100);
  const needsCustomerForDebt = saleType === 'credit' || (saleType === 'mixed' && remainingDebt > 0.005);

  const handleBarcodeScan = async (barcode: string) => {
    if (!currentStore) return;
    // Fast O(N) in-memory lookup first before any network round-trip
    const localFound = items.find(
      i => i.store_id === currentStore.id && i.is_active && i.barcode === barcode
    );
    if (localFound) {
      if (isServiceItem(localFound) || Number(localFound.quantity) > 0) {
        const preferredUnit = selectedCustomer && customers.find(c => c.id === selectedCustomer)?.customer_type === 'wholesale' ? 'wholesale' : undefined;
        addToCart(localFound, 1, preferredUnit);
        toast.success(`Added ${localFound.name}`);
      } else {
        setSearch(barcode);
        toast.error('Item is out of stock');
      }
      return;
    }

    try {
      const { data: found } = await apiClient
        .from('items')
        .select('*')
        .eq('store_id', currentStore.id)
        .eq('barcode', barcode)
        .eq('is_active', true)
        .maybeSingle();

      if (found) {
        if (isServiceItem(found) || Number(found.quantity) > 0) {
          const preferredUnit = selectedCustomer && customers.find(c => c.id === selectedCustomer)?.customer_type === 'wholesale' ? 'wholesale' : undefined;
          addToCart(found, 1, preferredUnit);
          toast.success(`Added ${found.name}`);
        } else {
          setSearch(barcode);
          toast.error('Item is out of stock');
        }
      } else {
        setSearch(barcode);
        toast.error('Item not found');
      }
    } catch (err) {
      toast.error('Error scanning barcode');
    }
  };

  useBarcodeScanner({ onScan: handleBarcodeScan });

  const handleComplete = async () => {
    if (isSubmitting || isSubmittingRef.current) return;
    if (cart.length === 0) {
      toast.error('Cart is empty');
      return;
    }
    if (!isLicenseActive) {
      toast.error('License expired or suspended. Please renew your subscription.');
      return;
    }
    if (needsCustomerForDebt && !selectedCustomer) {
      toast.error('Please select a customer to attach the remaining debt balance');
      return;
    }

    let splitPayload: PaymentSplit[] | undefined;
    if (saleType === 'mixed') {
      splitPayload = splitRows
        .map((row) => {
          const amt = Math.round(Math.max(0, parseFloat(row.amount) || 0) * 100) / 100;
          const acc = paymentAccounts.find((pa) => pa.id === row.payment_account_id) || paymentAccounts[0];
          return {
            payment_account_id: acc?.id || null,
            account_name: acc?.account_name || 'Cash',
            method: mapAccountTypeToPaymentMethod(acc?.account_type),
            amount: amt,
          };
        })
        .filter((sp) => sp.amount > 0);

      if (splitPayload.length === 0 && remainingDebt <= 0.005) {
        toast.error('Enter at least one payment amount in Split / Mixed checkout');
        return;
      }
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const paid = saleType === 'cash' ? cartTotal : parsedPaid;
      const effectiveType = saleType === 'cash'
        ? 'cash'
        : saleType === 'mixed'
          ? (remainingDebt > 0.005 ? 'mixed' : 'cash')
          : (paid > 0 ? (remainingDebt > 0.005 ? 'mixed' : 'cash') : 'credit');
      const selectedAcc = paymentAccounts.find((pa) => pa.id === paymentAccountId);
      const primaryAccountId = saleType === 'mixed'
        ? (splitPayload?.[0]?.payment_account_id ?? paymentAccountId)
        : paymentAccountId;
      const methodLabel = saleType === 'mixed' && splitPayload && splitPayload.length > 0
        ? splitPayload.map((sp) => sp.account_name).join(' + ')
        : (effectiveType === 'cash' ? mapAccountTypeToPaymentMethod(selectedAcc?.account_type) : undefined);

      const sale = await completeSale(
        effectiveType,
        needsCustomerForDebt ? selectedCustomer : (selectedCustomer || null),
        paid,
        primaryAccountId,
        methodLabel,
        splitPayload,
        { allowBelowCost: canOverrideBelowCost && allowBelowCost }
      );
      if (sale) {
        if (activeQuoteId) {
          const csrf = document.cookie.split('; ').find(r => r.startsWith('XSRF-TOKEN='))?.split('=')[1];
          fetch(`/api/rest/v1/quotations/${encodeURIComponent(activeQuoteId)}/convert`, {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json',
              'Accept': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
              ...(csrf ? { 'X-XSRF-TOKEN': decodeURIComponent(csrf) } : {}),
            },
            body: JSON.stringify({ sale_id: sale.id }),
          }).catch(() => {});
          setActiveQuoteId(null);
        }
        setAllowBelowCost(false);
        toast.success('Sale completed!');
        navigate('/receipt/' + sale.id);
      }
    } catch (err: any) {
      console.error('Sale error:', err);
      toast.error(err.message || 'Failed to complete sale.');
    } finally {
      setIsSubmitting(false);
      setTimeout(() => {
        isSubmittingRef.current = false;
      }, 1000);
    }
  };

  const handleEditPrice = (itemId: string, currentPrice: number) => {
    setEditingPrice(itemId);
    setTempPrice(String(currentPrice));
  };

  const handleSavePrice = (itemId: string) => {
    const newPrice = Number(tempPrice);
    const cartItem = cart.find(c => c.item.id === itemId);
    const factor = cartItem?.unit_type === 'wholesale' ? (Number(cartItem.conversion_factor || cartItem.item.conversion_factor) || 1) : 1;
    const minCost = cartItem ? Number(cartItem.item.cost_price || 0) * factor : 0;

    if (cartItem && newPrice < minCost && !(canOverrideBelowCost && allowBelowCost)) {
      toast.error(`Selling price cannot be less than the unit cost price of ${formatCurrency(minCost)}`);
      return;
    }

    if (newPrice > 0) {
      updateCartPrice(itemId, newPrice);
    }
    setEditingPrice(null);
    setTempPrice('');
  };

  const belowCostItems = useMemo(() => {
    return cart.filter(c => {
      if (isServiceItem(c.item)) return false;
      const factor = c.unit_type === 'wholesale' ? (Number(c.conversion_factor || c.item.conversion_factor) || 1) : 1;
      const unitPrice = Number(c.unit_price ?? c.item.sell_price ?? 0);
      const minCost = Number(c.item.cost_price || 0) * factor;
      return unitPrice + 0.0001 < minCost;
    });
  }, [cart]);

  useEffect(() => {
    setSelectedCustomer(null);
    setActiveQuoteId(null);
    setAllowBelowCost(false);
    setPaidAmount('');
    setSearch('');
  }, [currentStore?.id]);

  useEffect(() => {
    if (!currentStore?.id) return;
    fetch(`/api/rest/v1/quotations?store_id=${encodeURIComponent(currentStore.id)}`, {
      credentials: 'same-origin',
      headers: { 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    })
      .then(r => r.ok ? r.json() : null)
      .then(json => {
        if (json?.counts) {
          setQuoteCounts({
            quotes: Number(json.counts.quotes || 0),
            deliveries: Number(json.counts.deliveries || 0),
            total: Number(json.counts.total || 0),
          });
        }
      })
      .catch(() => {});
  }, [currentStore?.id]);

  useEffect(() => {
    const raw = sessionStorage.getItem('maaldhis_load_quote');
    if (!raw || items.length === 0) return;
    try {
      const q = JSON.parse(raw);
      if (q && q.store_id === currentStore?.id && Array.isArray(q.items)) {
        sessionStorage.removeItem('maaldhis_load_quote');
        clearCart();
        if (q.customer_id) setSelectedCustomer(q.customer_id);
        setActiveQuoteId(q.id || null);
        for (const line of q.items) {
          const found = items.find(i => i.id === line.item_id);
          if (found) {
            const uType = line.unit_type === 'wholesale' ? 'wholesale' : 'retail';
            addToCart(found, Number(line.quantity || 1), uType);
            if (line.unit_price !== undefined && Number(line.unit_price) >= 0) {
              updateCartPrice(found.id, Number(line.unit_price));
            }
          }
        }
        toast.success(`Loaded Quote ${q.quotation_no} into POS cart`);
      }
    } catch {
      sessionStorage.removeItem('maaldhis_load_quote');
    }
  }, [items.length, currentStore?.id]);

  const handleSaveAndPrintDoc = async (docType: 'quote' | 'delivery') => {
    if (!currentStore?.id || cart.length === 0 || isSavingQuotation) return;
    setIsSavingQuotation(true);
    try {
      const cust = selectedCustomer ? customers.find(c => c.id === selectedCustomer) : null;
      const hasWs = cart.some(c => c.unit_type === 'wholesale');
      const hasRt = cart.some(c => !c.unit_type || c.unit_type === 'retail');
      const tier = hasWs && hasRt ? 'mixed' : (hasWs ? 'wholesale' : 'retail');
      const csrf = document.cookie.split('; ').find(r => r.startsWith('XSRF-TOKEN='))?.split('=')[1];
      const payloadItems = cart.map(c => ({
        item_id: c.item.id,
        item_name: c.item.name,
        quantity: c.quantity,
        unit_type: c.unit_type || 'retail',
        unit_name: c.unit_name || c.item.base_unit || 'Piece',
        base_unit: c.item.base_unit || 'Base',
        conversion_factor: c.unit_type === 'wholesale' ? (Number(c.conversion_factor || c.item.conversion_factor) || 1) : 1,
        unit_price: Number(c.unit_price ?? 0),
        line_total: c.line_total,
      }));

      const res = await fetch('/api/rest/v1/quotations', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(csrf ? { 'X-XSRF-TOKEN': decodeURIComponent(csrf) } : {}),
        },
        body: JSON.stringify({
          store_id: currentStore.id,
          doc_type: docType,
          customer_id: selectedCustomer || null,
          customer_name: cust?.name || 'Walk-in Customer',
          pricing_tier: tier,
          subtotal: cartSubtotal,
          discount: 0,
          tax: taxAmount,
          total: cartTotal,
          items: payloadItems,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.quotation) {
        throw new Error(json?.message || json?.error || `Failed to save ${docType}`);
      }

      setQuoteCounts(prev => ({
        quotes: prev.quotes + (docType === 'quote' ? 1 : 0),
        deliveries: prev.deliveries + (docType === 'delivery' ? 1 : 0),
        total: prev.total + 1,
      }));
      toast.success(`${docType === 'delivery' ? 'Delivery Note' : 'Quotation'} ${json.quotation.quotation_no} saved`);

      const ok = printQuoteOrDeliveryDocument({
        title: docType === 'delivery' ? 'Delivery Note' : 'Quotation / Proforma',
        docNumber: json.quotation.quotation_no,
        isDeliveryNote: docType === 'delivery',
        dateStr: json.quotation.created_at,
        storeName: currentStore?.store_name || (currentStore as any)?.name || '',
        storeAddress: currentStore?.location || (currentStore as any)?.address || null,
        storePhone: currentStore?.phone || null,
        customerLabel: cust ? `${cust.name}${cust.phone ? ` (${cust.phone})` : ''}${cust.customer_type === 'wholesale' ? ' [Wholesale]' : ''}` : 'Walk-in Customer',
        lines: payloadItems,
        subtotal: cartSubtotal,
        taxAmount,
        total: cartTotal,
        formatCurrency,
      });
      if (!ok) toast.error('Please allow popups to print the document.');
    } catch (err: any) {
      toast.error(err.message || `Failed to save ${docType}`);
    } finally {
      setIsSavingQuotation(false);
    }
  };

  if (showScanner) {
    return (
      <Suspense fallback={<div className="p-8 text-center text-sm text-muted-foreground">Loading scanner...</div>}>
        <BarcodeScanner onScan={handleBarcodeScan} onClose={() => setShowScanner(false)} />
      </Suspense>
    );
  }

  const checkoutPanelContent = (
    <div className="bg-card h-full max-h-full flex flex-col rounded-2xl shadow-sm border border-border overflow-hidden lg:shadow-xl">
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-border/50 bg-muted/15 flex items-center justify-between shrink-0">
        <h2 className="text-xs sm:text-sm font-bold text-foreground flex items-center gap-1.5 capitalize">
          Current Order
        </h2>
        <span className="bg-primary text-primary-foreground font-bold px-2 py-0.5 rounded-full text-[11px]">
          {Number(cart.reduce((s, c) => s + c.quantity, 0).toFixed(3))} Items
        </span>
      </div>

      {/* Scrollable Selected Products List with constrained max-height */}
      <div className="shrink-0 border-b border-border/40 bg-background/50">
        {cart.length === 0 ? (
          <div className="py-6 px-3 flex flex-col items-center justify-center text-muted-foreground">
            <div className="w-10 h-10 rounded-full bg-muted/50 flex items-center justify-center mb-1.5">
              <ShoppingCart size={18} className="opacity-40" />
            </div>
            <p className="text-xs font-bold text-foreground">Cart is empty</p>
            <p className="text-[10px] font-medium text-muted-foreground text-center mt-0.5 max-w-[180px]">Scan a barcode or tap a product to add it.</p>
          </div>
        ) : (
          <div className="overflow-y-auto max-h-[210px] lg:max-h-[240px] xl:max-h-[270px] p-2 space-y-1.5 scrollbar-thin">
            {cart.map((c) => {
              const activeUnitPrice = Number(c.unit_price ?? c.item.retail_price ?? c.item.sell_price ?? 0);
              const activeUnitName = c.unit_type === 'wholesale' && c.item.wholesale_unit
                ? c.item.wholesale_unit
                : (c.item.base_unit || 'unit');
              const hasWholesaleOption = Boolean(c.item.wholesale_unit) && Number(c.item.conversion_factor || 1) > 0;
              const allowDecimal = isGroceryMode && Boolean(c.item.allow_decimal_qty);
              const factor = c.unit_type === 'wholesale' ? (Number(c.conversion_factor || c.item.conversion_factor) || 1) : 1;
              const deductedBaseQty = Number((c.quantity * factor).toFixed(3));
              const lineCost = isServiceItem(c.item) ? 0 : Number(((Number(c.item.cost_price) || 0) * factor * c.quantity).toFixed(2));
              const lineProfit = Number((c.line_total - lineCost).toFixed(2));
              const marginPct = c.line_total > 0 ? (lineProfit / c.line_total) * 100 : 0;

              return (
              <div key={c.item.id} className="bg-card rounded-lg border border-border/60 p-2 shadow-2xs hover:border-primary/40 transition-all group space-y-1.5">
                <div className="flex justify-between items-start gap-1.5">
                  <div className="flex flex-col min-w-0 flex-1">
                    <span className="font-bold text-foreground text-xs line-clamp-1">{c.item.name}</span>
                    <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                      <span className="text-[10px] font-medium text-muted-foreground">
                        {formatCurrency(activeUnitPrice)}/{activeUnitName}
                      </span>
                      {c.applied_bulk_tier && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[9px] font-bold">
                          Bulk {c.applied_bulk_tier}+
                        </span>
                      )}
                      {!isServiceItem(c.item) && Number(c.item.cost_price || 0) > 0 && (
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                          lineProfit < 0
                            ? 'bg-destructive/15 text-destructive'
                            : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        }`}>
                          {lineProfit >= 0 ? `+${formatCurrency(lineProfit)}` : formatCurrency(lineProfit)} · {marginPct.toFixed(0)}%
                        </span>
                      )}
                      {editingPrice !== c.item.id && (
                        <button onClick={() => handleEditPrice(c.item.id, activeUnitPrice)} className="text-[10px] font-bold text-muted-foreground hover:text-primary transition-colors flex items-center gap-0.5 opacity-60 hover:opacity-100">
                          <Pencil size={9} /> Edit
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {editingPrice === c.item.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          value={tempPrice}
                          onChange={e => setTempPrice(e.target.value)}
                          className="w-16 px-1.5 py-0.5 h-6 rounded border border-input bg-background text-foreground text-xs font-bold text-right focus:outline-none focus:ring-1 focus:ring-primary"
                          onKeyDown={e => e.key === 'Enter' && handleSavePrice(c.item.id)}
                          autoFocus
                        />
                        <button onClick={() => handleSavePrice(c.item.id)} className="w-6 h-6 rounded bg-primary text-primary-foreground flex items-center justify-center text-xs">
                          ✓
                        </button>
                      </div>
                    ) : (
                      <span className="font-black text-primary text-xs">{formatCurrency(c.line_total)}</span>
                    )}
                  </div>
                </div>

                {/* Wholesale vs Retail Unit Selector */}
                {hasWholesaleOption && (
                  <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-border/30">
                    <span className="text-[10px] font-bold text-muted-foreground">Unit:</span>
                    <div className="flex bg-muted/60 rounded-md p-0.5 gap-0.5">
                      <button
                        type="button"
                        onClick={() => updateCartUnit(c.item.id, 'retail')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${
                          (c.unit_type || 'retail') === 'retail'
                            ? 'bg-primary text-primary-foreground shadow-2xs'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        Retail ({c.item.base_unit || 'Piece'})
                      </button>
                      <button
                        type="button"
                        onClick={() => updateCartUnit(c.item.id, 'wholesale')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${
                          c.unit_type === 'wholesale'
                            ? 'bg-primary text-primary-foreground shadow-2xs'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        Wholesale ({c.item.wholesale_unit})
                      </button>
                    </div>
                  </div>
                )}

                {c.unit_type === 'wholesale' && factor > 1 && (
                  <div className="text-[10px] font-semibold text-primary bg-primary/5 px-2 py-0.5 rounded flex justify-between">
                    <span>1 {c.item.wholesale_unit} = {factor} {c.item.base_unit || 'units'}</span>
                    <span>Deducts: {deductedBaseQty} {c.item.base_unit || 'units'}</span>
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-border/40 pt-1 gap-2">
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] font-bold text-muted-foreground capitalize">Qty</span>
                    {allowDecimal && (
                      <div className="flex items-center gap-0.5 ml-1">
                        {[0.125, 0.25, 0.5, 1].map(preset => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              setQtyDrafts(prev => {
                                const next = { ...prev };
                                delete next[c.item.id];
                                return next;
                              });
                              updateCartQuantity(c.item.id, preset);
                            }}
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold border transition-all ${
                              Math.abs(c.quantity - preset) < 0.001
                                ? 'bg-primary/15 text-primary border-primary/40'
                                : 'bg-muted/40 text-muted-foreground border-border/50 hover:text-foreground'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center bg-muted/60 rounded-md p-0.5 gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setQtyDrafts(prev => {
                          const next = { ...prev };
                          delete next[c.item.id];
                          return next;
                        });
                        removeFromCart(c.item.id);
                      }}
                      className="w-5 h-5 rounded flex items-center justify-center text-foreground hover:bg-background transition-all"
                    >
                      <Minus size={10} />
                    </button>
                    {isGroceryMode ? (
                      <input
                        type="number"
                        step={allowDecimal ? "0.001" : "1"}
                        min={allowDecimal ? "0.001" : "1"}
                        value={qtyDrafts[c.item.id] !== undefined ? qtyDrafts[c.item.id] : String(c.quantity)}
                        onChange={e => {
                          const raw = e.target.value;
                          setQtyDrafts(prev => ({ ...prev, [c.item.id]: raw }));
                          const parsed = parseFloat(raw);
                          if (!isNaN(parsed) && parsed > 0) {
                            updateCartQuantity(c.item.id, allowDecimal ? parsed : Math.round(parsed));
                          }
                        }}
                        onBlur={() => {
                          setQtyDrafts(prev => {
                            const next = { ...prev };
                            delete next[c.item.id];
                            return next;
                          });
                        }}
                        className="font-bold text-[11px] w-14 h-5 text-center bg-background rounded border border-border/60 focus:outline-none focus:ring-1 focus:ring-primary"
                      />
                    ) : (
                      <span className="font-bold text-[11px] w-6 text-center">{Math.round(c.quantity)}</span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setQtyDrafts(prev => {
                          const next = { ...prev };
                          delete next[c.item.id];
                          return next;
                        });
                        addToCart(c.item, 1, c.unit_type);
                      }}
                      className="w-5 h-5 rounded flex items-center justify-center text-foreground hover:bg-background transition-all"
                    >
                      <Plus size={10} />
                    </button>
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Payment Selection & Partial Payment Section */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 sm:p-3 space-y-2 scrollbar-thin">
        {cart.length > 0 && (
          <div className="space-y-2">
            {/* Payment Type Tabs */}
            <div className="flex gap-1 bg-muted/40 p-0.5 rounded-lg border border-border/50">
              {(['cash', 'credit', 'mixed'] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => {
                    setSaleType(type);
                    if (type === 'cash') setPaidAmount('');
                    else if (type === 'credit' && paidAmount === '') setPaidAmount('0');
                    else if (type === 'mixed' && splitRows.length < 2) {
                      setSplitRows([
                        { id: `split-${Date.now()}-1`, payment_account_id: paymentAccounts[0]?.id || '', amount: '' },
                        { id: `split-${Date.now()}-2`, payment_account_id: paymentAccounts[1]?.id || paymentAccounts[0]?.id || '', amount: '' },
                      ]);
                    }
                  }}
                  className={`flex-1 py-1 rounded-md text-[11px] font-bold capitalize transition-all ${saleType === type ? 'bg-primary text-primary-foreground shadow-2xs' : 'text-muted-foreground hover:text-foreground'}`}>
                  {type === 'mixed' ? 'Split / Mixed' : type}
                </button>
              ))}
            </div>

            {/* Customer Selector: optional for Cash (for Wholesale/Retail tier pricing), required for Credit */}
            <div className="relative">
              <div className="flex items-center justify-between mb-0.5">
                <label className="text-[10px] font-bold text-foreground">
                  Customer {needsCustomerForDebt ? <span className="text-destructive">*</span> : <span className="text-muted-foreground font-normal">(Optional)</span>}
                </label>
                {selectedCustomer && (() => {
                  const cust = customers.find(c => c.id === selectedCustomer);
                  if (!cust) return null;
                  const isWholesaleCust = cust.customer_type === 'wholesale';
                  return (
                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                      isWholesaleCust ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400' : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    }`}>
                      {isWholesaleCust ? 'Wholesale Tier' : 'Retail Tier'}
                    </span>
                  );
                })()}
              </div>
              <SearchableSelect
                value={selectedCustomer || ''}
                onChange={(val) => {
                  const nextId = val || null;
                  setSelectedCustomer(nextId);
                  if (nextId) {
                    const cust = customers.find(c => c.id === nextId);
                    const targetUnitType: 'retail' | 'wholesale' = cust?.customer_type === 'wholesale' ? 'wholesale' : 'retail';
                    cart.forEach(ci => {
                      if (ci.item.wholesale_unit && Number(ci.item.conversion_factor || 1) > 0) {
                        updateCartUnit(ci.item.id, targetUnitType);
                      }
                    });
                  }
                }}
                options={customers.map((c) => ({
                  value: c.id,
                  label: c.name,
                  subLabel: `${c.customer_type === 'wholesale' ? 'Wholesale' : 'Retail'}${c.phone ? ` • ${c.phone}` : ''}`
                }))}
                placeholder={needsCustomerForDebt ? 'Select customer to attach debt...' : 'Walk-in / Select customer tier...'}
                searchPlaceholder="Search customer by name or phone..."
                triggerClassName="h-8 text-xs rounded-lg py-1 px-2.5 font-medium shadow-2xs"
                required={needsCustomerForDebt}
              />
              {selectedCustomer && (() => {
                const cust = customers.find(c => c.id === selectedCustomer);
                const activeDebts = customerDebts.filter(d => d.store_id === currentStore?.id && d.customer_id === selectedCustomer && Number(d.balance_amount) > 0);
                const currentBal = activeDebts.reduce((s, d) => s + Number(d.balance_amount || 0), 0);
                const overdueCount = activeDebts.filter(d => (Date.now() - new Date(d.created_at).getTime()) > 30 * 86400000).length;
                const creditLimit = Number(cust?.credit_limit || 0);
                const projectedBal = currentBal + (saleType !== 'cash' ? remainingDebt : 0);
                const limitExceeded = creditLimit > 0 && projectedBal > creditLimit;
                if (!limitExceeded && overdueCount === 0) return null;
                return (
                  <div className={`mt-1.5 p-2 rounded-lg border text-[10px] font-semibold ${
                    limitExceeded
                      ? 'bg-destructive/10 border-destructive/30 text-destructive'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400'
                  }`}>
                    {limitExceeded
                      ? `Credit Limit Alert: Projected balance ${formatCurrency(projectedBal)} exceeds limit ${formatCurrency(creditLimit)}.`
                      : `Overdue Debt Alert: ${overdueCount} invoice(s) 30+ days overdue (Bal: ${formatCurrency(currentBal)}).`}
                  </div>
                );
              })()}
            </div>

            {/* Multi-Line Split Payment Engine */}
            {saleType === 'mixed' && (
              <div className="p-2.5 rounded-lg bg-muted/20 border border-border/60 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-foreground uppercase tracking-wider">Split Payment Methods</span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextIdx = splitRows.length;
                      const defaultAcc = paymentAccounts[nextIdx % Math.max(1, paymentAccounts.length)]?.id || paymentAccounts[0]?.id || '';
                      setSplitRows(prev => [
                        ...prev,
                        { id: `split-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, payment_account_id: defaultAcc, amount: '' },
                      ]);
                    }}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-primary hover:underline"
                  >
                    <Plus size={11} /> + Add Payment Method
                  </button>
                </div>

                <div className="space-y-1.5">
                  {splitRows.map((row, idx) => {
                    const otherSum = splitRows.reduce((s, r) => r.id === row.id ? s : s + Math.max(0, parseFloat(r.amount) || 0), 0);
                    const rowRemaining = Math.max(0, Math.round((cartTotal - otherSum) * 100) / 100);
                    return (
                      <div key={row.id} className="flex items-center gap-1.5">
                        <select
                          value={row.payment_account_id}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSplitRows(prev => prev.map(r => r.id === row.id ? { ...r, payment_account_id: val } : r));
                          }}
                          className="w-[42%] h-8 px-2 rounded-lg border border-input bg-background text-[11px] font-semibold text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                          aria-label={`Payment method ${idx + 1}`}
                        >
                          {paymentAccounts.map((pa) => (
                            <option key={pa.id} value={pa.id}>{pa.account_name}</option>
                          ))}
                        </select>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          placeholder="0.00"
                          value={row.amount}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSplitRows(prev => prev.map(r => r.id === row.id ? { ...r, amount: val } : r));
                          }}
                          className="flex-1 min-w-0 h-8 px-2 rounded-lg border border-input bg-background text-xs font-bold text-foreground text-right focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setSplitRows(prev => prev.map(r => r.id === row.id ? { ...r, amount: rowRemaining.toFixed(2) } : r));
                          }}
                          title={`Fill remaining (${formatCurrency(rowRemaining)})`}
                          className="h-8 px-2 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary text-[10px] font-bold shrink-0 transition-colors"
                        >
                          Fill
                        </button>
                        {splitRows.length > 2 && (
                          <button
                            type="button"
                            onClick={() => setSplitRows(prev => prev.filter(r => r.id !== row.id))}
                            title="Remove payment row"
                            className="h-8 w-7 rounded-lg bg-destructive/10 hover:bg-destructive/20 text-destructive flex items-center justify-center shrink-0 transition-colors"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Live Split Summary */}
                <div className="p-2 rounded-md bg-muted/40 border border-border/50 space-y-1 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Order Total:</span>
                    <span className="font-bold text-foreground">{formatCurrency(cartTotal)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Total Paid:</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(splitTotalPaid)}</span>
                  </div>
                  <div className="flex items-center justify-between pt-0.5 border-t border-border/40">
                    <span className={`font-bold ${remainingDebt > 0.005 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      Remaining Balance:
                    </span>
                    <span className={`font-extrabold ${remainingDebt > 0.005 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {formatCurrency(remainingDebt)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Credit Tab Partial Payment Input */}
            {saleType === 'credit' && (
              <div className="p-2 rounded-lg bg-muted/20 border border-border/60 space-y-1.5">
                <div>
                  <div className="flex justify-between items-center mb-0.5">
                    <label className="text-[10px] font-bold text-foreground">
                      Paid Amount (Down Payment)
                    </label>
                    <span className="text-[10px] font-medium text-muted-foreground">
                      Total: {formatCurrency(cartTotal)}
                    </span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                      {currentStore?.currency || '$'}
                    </span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      max={cartTotal}
                      placeholder="0.00"
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(e.target.value)}
                      className="w-full pl-11 pr-2.5 py-1 h-8 rounded-lg border border-input text-xs font-bold bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary text-right shadow-2xs"
                    />
                  </div>
                  <div className="flex gap-1 mt-1">
                    <button
                      type="button"
                      onClick={() => setPaidAmount('0')}
                      className={`flex-1 py-0.5 px-1 rounded text-[10px] font-bold border transition-all ${parsedPaid === 0 ? 'bg-primary text-primary-foreground border-primary shadow-2xs' : 'bg-background hover:bg-muted border-border text-muted-foreground hover:text-foreground'}`}
                    >
                      $0 Down
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaidAmount((cartTotal / 2).toFixed(2))}
                      className={`flex-1 py-0.5 px-1 rounded text-[10px] font-bold border transition-all ${Math.abs(parsedPaid - cartTotal / 2) < 0.05 ? 'bg-primary text-primary-foreground border-primary shadow-2xs' : 'bg-background hover:bg-muted border-border text-muted-foreground hover:text-foreground'}`}
                    >
                      Pay 50%
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaidAmount(cartTotal.toFixed(2))}
                      className={`flex-1 py-0.5 px-1 rounded text-[10px] font-bold border transition-all ${parsedPaid >= cartTotal ? 'bg-primary text-primary-foreground border-primary shadow-2xs' : 'bg-background hover:bg-muted border-border text-muted-foreground hover:text-foreground'}`}
                    >
                      Pay Full
                    </button>
                  </div>
                </div>

                <div className="p-1.5 rounded-md bg-muted/30 border border-border/50 flex items-center justify-between text-[11px]">
                  <div className="flex items-center gap-1">
                    <span className="text-muted-foreground">Paid:</span>
                    <span className="font-bold text-foreground">{formatCurrency(parsedPaid)}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-amber-600 dark:text-amber-400 font-bold">Remaining:</span>
                    <span className="font-extrabold text-amber-600 dark:text-amber-400">{formatCurrency(remainingDebt)}</span>
                  </div>
                </div>
              </div>
            )}

            {(saleType === 'cash' || (saleType === 'credit' && parsedPaid > 0)) && paymentAccounts.length > 0 && (
              <div className="relative">
                <label className="text-[10px] font-bold text-foreground block mb-0.5">
                  {saleType === 'cash' ? 'Payment Method / Account' : 'Deposit Down Payment Into'}
                </label>
                <SearchableSelect
                  value={paymentAccountId || ''}
                  onChange={(val) => setPaymentAccountId(val || null)}
                  options={paymentAccounts.map((pa) => ({
                    value: pa.id,
                    label: pa.account_name,
                    subLabel: pa.account_type
                  }))}
                  placeholder="Select payment account..."
                  searchPlaceholder="Search account..."
                  triggerClassName="h-8 text-xs rounded-lg py-1 px-2.5 font-medium shadow-2xs"
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Sticky Bottom Section: Subtotal, Totals & Action Buttons (ALWAYS pinned, never cut off) */}
      <div className="shrink-0 bg-muted/15 border-t border-border/60 p-2.5 sm:p-3 space-y-2 backdrop-blur-sm">
        <div className="space-y-0.5">
          <div className="flex justify-between items-center text-[11px]">
            <span className="text-muted-foreground font-medium">Subtotal</span>
            <span className="text-foreground font-semibold">{formatCurrency(cartSubtotal)}</span>
          </div>
          {storeTaxRate > 0 && (
            <div className="flex justify-between items-center text-[11px]">
              <span className="text-muted-foreground font-medium">Tax ({storeTaxRate}%)</span>
              <span className="text-foreground font-semibold">{formatCurrency(taxAmount)}</span>
            </div>
          )}
          <div className="flex justify-between items-baseline pt-1 border-t border-border/40">
            <span className="text-foreground font-black text-xs uppercase tracking-wider">Total</span>
            <span className="text-foreground font-black text-lg sm:text-xl tracking-tight">{formatCurrency(cartTotal)}</span>
          </div>
        </div>

        {belowCostItems.length > 0 && (
          <div className="p-2 rounded-lg bg-destructive/10 border border-destructive/30 text-[11px] text-destructive space-y-1">
            <div className="font-bold">
              Cost Guard: {belowCostItems.map(i => i.item.name).join(', ')} below cost price.
            </div>
            {canOverrideBelowCost && (
              <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-semibold text-foreground">
                <input
                  type="checkbox"
                  checked={allowBelowCost}
                  onChange={(e) => setAllowBelowCost(e.target.checked)}
                  className="rounded border-input"
                />
                <span>Owner/Admin override: allow below-cost sale</span>
              </label>
            )}
          </div>
        )}

        <div className="grid grid-cols-3 gap-1.5">
          <button
            onClick={clearCart}
            disabled={cart.length === 0}
            className="py-1.5 rounded-lg bg-background border border-border text-foreground text-xs font-bold hover:bg-muted transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-2xs capitalize">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => handleSaveAndPrintDoc('quote')}
            disabled={cart.length === 0 || isSavingQuotation}
            title="Save & print Quotation (no stock or ledger impact)"
            className="py-1.5 rounded-lg bg-background border border-border text-foreground text-[11px] font-bold hover:bg-muted transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-2xs flex items-center justify-center gap-1">
            <FileText size={12} />
            <span>Quote</span>
          </button>
          <button
            type="button"
            onClick={() => handleSaveAndPrintDoc('delivery')}
            disabled={cart.length === 0 || isSavingQuotation}
            title="Save & print Delivery Note with pack & base quantities"
            className="py-1.5 rounded-lg bg-background border border-border text-foreground text-[11px] font-bold hover:bg-muted transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-2xs flex items-center justify-center gap-1">
            <Truck size={12} />
            <span>Delivery</span>
          </button>
        </div>
        <button
          data-submit-guard="true"
          onClick={handleComplete}
          disabled={isSubmitting || cart.length === 0 || !isLicenseActive}
          className="w-full py-2.5 rounded-xl bg-primary text-primary-foreground font-black text-xs sm:text-sm hover:opacity-90 shadow-md transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none capitalize">
          {isSubmitting ? (
            <>
              <div className="w-3.5 h-3.5 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
              Processing...
            </>
          ) : !isLicenseActive ? (
            'License Expired / Suspended'
          ) : saleType !== 'cash' && remainingDebt > 0.005 && parsedPaid > 0 ? (
            `Charge ${formatCurrency(parsedPaid)} + Debt ${formatCurrency(remainingDebt)}`
          ) : saleType !== 'cash' && remainingDebt > 0.005 ? (
            `Record Credit ${formatCurrency(remainingDebt)}`
          ) : saleType === 'mixed' ? (
            `Complete Split Sale (${formatCurrency(cartTotal)})`
          ) : (
            `Charge ${formatCurrency(cartTotal)}`
          )}
        </button>
      </div>
    </div>
  );


  return (
    <div className="flex-1 flex overflow-hidden bg-[#F8F9FA] dark:bg-background h-screen">
      {/* Mobile Checkout Toggle Overlay */}
      {showCheckoutMobile && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={() => setShowCheckoutMobile(false)} />
          <div className="relative w-full sm:w-[380px] h-full ml-auto bg-background animate-in slide-in-from-right duration-300 p-0 shadow-2xl border-l border-border">
            <div className="absolute -left-12 top-4">
              <button onClick={() => setShowCheckoutMobile(false)} className="w-10 h-10 rounded-full bg-background border border-border flex items-center justify-center text-foreground shadow-lg">
                <X size={20} />
              </button>
            </div>
            {checkoutPanelContent}
          </div>
        </div>
      )}

      {/* Left Area (Products) */}
      <div className="flex-1 flex flex-col min-w-0 p-3 lg:p-4 lg:pr-3 h-full overflow-hidden">

        {/* Top Header & Search */}
        <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 mb-3 sm:mb-4">
          <button
            onClick={() => navigate('/dashboard')}
            className="hidden lg:flex items-center justify-center w-11 h-11 rounded-xl border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground shadow-sm transition-all shrink-0"
            title="Back to Dashboard"
          >
            <ArrowLeft size={18} />
          </button>

          <div className="flex-1 flex gap-2.5">
            <div className="relative flex-1 group">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground group-focus-within:text-primary transition-colors" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && search.trim()) {
                    const q = search.trim().toLowerCase();
                    const exact = storeItems.find(
                      it => it.barcode?.toLowerCase() === q || it.item_code?.toLowerCase() === q
                    );
                    if (exact) {
                      e.preventDefault();
                      const preferredUnit = selectedCustomer && customers.find(c => c.id === selectedCustomer)?.customer_type === 'wholesale' ? 'wholesale' : undefined;
                      addToCart(exact, 1, preferredUnit);
                      setSearch('');
                      toast.success(`Added ${exact.name}`);
                    }
                  }
                }}
                placeholder="Search products or press Enter on barcode/SKU..."
                className="w-full pl-10 pr-3 py-2.5 h-11 rounded-xl border border-border bg-card text-xs sm:text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-sm transition-all"
              />
            </div>
            <button
              onClick={() => setShowScanner(true)}
              className="w-11 h-11 rounded-xl border border-border bg-card flex items-center justify-center shrink-0 hover:bg-primary/5 hover:text-primary hover:border-primary/30 text-muted-foreground shadow-sm transition-all"
              title="Scan Barcode"
            >
              <ScanBarcode size={20} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate('/quotes-deliveries')}
            className="hidden sm:flex items-center justify-center gap-1.5 px-3.5 h-11 rounded-xl border border-border bg-card text-xs font-bold hover:bg-muted text-foreground shadow-sm transition-all shrink-0"
            title="View saved Quotes & Deliveries history"
          >
            <FileText size={15} className="text-primary" />
            <span>Quotes ({quoteCounts.quotes}) · Deliveries ({quoteCounts.deliveries})</span>
          </button>

          <button
            onClick={() => window.open('/customer-display', 'CustomerDisplay', 'width=1024,height=768')}
            className="hidden sm:flex items-center justify-center gap-1.5 px-4 h-11 rounded-xl border border-border bg-card text-xs sm:text-sm font-bold hover:bg-muted text-foreground shadow-sm transition-all shrink-0">
            <Monitor size={16} />
            Display
          </button>
        </div>

        {/* Categories */}
        <div className="flex gap-2 overflow-x-auto pb-2.5 mb-2 scrollbar-hide shrink-0 snap-x">
          {activeParentId ? (
            <>
              <button
                onClick={() => handleCategoryClick('Back')}
                className="px-4 py-2.5 rounded-xl text-[11px] font-bold  capitalize tracking-widest whitespace-nowrap transition-all shadow-sm snap-start bg-card border border-border text-muted-foreground hover:bg-muted hover:text-foreground flex items-center gap-1">
                <ArrowLeft size={14} /> Back
              </button>
              <button
                onClick={() => setActiveCategory('All')}
                className={`px-5 py-2.5 rounded-xl text-[11px] font-bold  capitalize tracking-widest whitespace-nowrap transition-all shadow-sm snap-start ${activeCategory === 'All'
                    ? 'bg-foreground text-background scale-105'
                    : 'bg-card border border-border text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}>
                All in {storeCategories.find(c => c.id === activeParentId)?.name}
              </button>
              {currentLevelCategories.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => handleCategoryClick(cat)}
                  className={`px-5 py-2.5 rounded-xl text-[11px] font-bold  capitalize tracking-widest whitespace-nowrap transition-all shadow-sm snap-start ${activeCategory === cat.id
                      ? 'bg-foreground text-background scale-105'
                      : 'bg-card border border-border text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}>
                  {cat.name}
                </button>
              ))}
            </>
          ) : (
            <>
              <button
                onClick={() => handleCategoryClick('All')}
                className={`px-5 py-2.5 rounded-xl text-[11px] font-bold  capitalize tracking-widest whitespace-nowrap transition-all shadow-sm snap-start ${activeCategory === 'All'
                    ? 'bg-foreground text-background scale-105'
                    : 'bg-card border border-border text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}>
                All
              </button>
              {currentLevelCategories.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => handleCategoryClick(cat)}
                  className={`px-5 py-2.5 rounded-xl text-[11px] font-bold  capitalize tracking-widest whitespace-nowrap transition-all shadow-sm snap-start ${activeCategory === cat.name
                      ? 'bg-foreground text-background scale-105'
                      : 'bg-card border border-border text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}>
                  {cat.name}
                </button>
              ))}
            </>
          )}
        </div>

        {/* Product Grid */}
        <div className="flex-1 overflow-y-auto pb-28 lg:pb-0 pr-1 -mr-1">
          {filtered.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-muted-foreground border-2 border-dashed border-border/50 rounded-3xl m-2">
              <div className="w-24 h-24 rounded-full bg-muted/50 flex items-center justify-center mb-6">
                <LayoutGrid size={32} className="opacity-50 text-foreground" />
              </div>
              <p className="font-black text-foreground text-xl">No products or services found</p>
              <p className="text-sm font-medium mt-2 max-w-sm text-center">Adjust your search query or select a different category to find products or services.</p>
            </div>
          ) : (
            <div className={`grid gap-4 ${cart.length === 0 ? 'grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8' : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5'}`}>
              {filtered.map((item) => {
                const inCart = cartByItemId.get(item.id);
                const serviceItem = isServiceItem(item);
                const rawImg = typeof item.image_path === 'string' ? item.image_path.trim() : '';
                const hasValidImage = rawImg.length > 0 && !failedImageIds[item.id];
                const initials = item.name
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((w) => w[0]?.toUpperCase() || '')
                  .join('') || 'IT';

                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      const preferredUnit = selectedCustomer && customers.find(c => c.id === selectedCustomer)?.customer_type === 'wholesale' ? 'wholesale' : undefined;
                      addToCart(item, 1, preferredUnit);
                    }}
                    className={`group flex flex-col bg-card rounded-3xl p-3 border hover:shadow-xl transition-all text-left relative overflow-hidden h-full ${inCart ? 'border-primary ring-2 ring-primary/20 shadow-md' : 'border-border/50 hover:border-primary/50'}`}
                  >
                    {serviceItem && (
                      <div className="absolute top-4 left-4 px-2 py-0.5 rounded-full bg-indigo-500/90 text-white text-[10px] font-bold tracking-wide z-10 shadow">
                        Service
                      </div>
                    )}
                    {inCart && (
                      <div className="absolute top-4 right-4 min-w-[32px] h-8 px-2 rounded-full bg-primary text-primary-foreground text-xs font-black flex items-center justify-center z-10 shadow-lg animate-in zoom-in duration-200">
                        {inCart.quantity}
                      </div>
                    )}
                    <div className="w-full aspect-square bg-muted/20 rounded-2xl mb-4 flex items-center justify-center overflow-hidden border border-border/30">
                      {hasValidImage ? (
                        <img
                          src={rawImg}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          onError={() => setFailedImageIds((prev) => ({ ...prev, [item.id]: true }))}
                          className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-primary/10 text-primary select-none">
                          <span className="text-xl font-black tracking-tight">{initials}</span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col flex-1 px-1">
                      <h4 className="font-bold text-foreground text-sm line-clamp-2 leading-tight mb-2 group-hover:text-primary transition-colors capitalize">{item.name}</h4>
                      <div className="mt-auto flex flex-col gap-0.5">
                        <span className="text-sm font-black text-foreground">
                          {(item.retail_price ?? item.sell_price) > 0
                            ? `${formatCurrency(item.retail_price ?? item.sell_price)}${item.base_unit ? `/${item.base_unit}` : ''}`
                            : 'Free'}
                        </span>
                        {item.wholesale_unit && item.wholesale_price ? (
                          <span className="text-[10px] font-bold text-primary truncate">
                            {formatCurrency(item.wholesale_price)}/{item.wholesale_unit}
                            {Number(item.conversion_factor || 1) > 1 ? ` (1=${item.conversion_factor} ${item.base_unit || 'u'})` : ''}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Area (Checkout Panel - Desktop & Laptop Normalized) */}
      {cart.length > 0 && (
        <div className="hidden lg:block w-[350px] xl:w-[390px] 2xl:w-[420px] p-3 lg:p-4 pl-0 h-full shrink-0 animate-in fade-in slide-in-from-right-8 duration-300">
          {checkoutPanelContent}
        </div>
      )}

      {/* Mobile Cart Floating Button */}
      {cart.length > 0 && (
        <div className="lg:hidden fixed bottom-6 right-4 left-4 z-40 animate-in slide-in-from-bottom-10 duration-300">
          <button
            onClick={() => setShowCheckoutMobile(true)}
            className="w-full h-16 rounded-2xl bg-foreground text-background font-bold shadow-2xl flex items-center justify-between px-6 hover:opacity-95 transition-all transform active:scale-[0.98]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-background/20 flex items-center justify-center border border-background/20">
                <span className="text-sm font-black">{cart.reduce((s, c) => s + c.quantity, 0)}</span>
              </div>
              <span className="text-base font-bold  capitalize tracking-wider">View Order</span>
            </div>
            <span className="text-xl font-black">{formatCurrency(cartTotal)}</span>
          </button>
        </div>
      )}
    </div>
  );
}
