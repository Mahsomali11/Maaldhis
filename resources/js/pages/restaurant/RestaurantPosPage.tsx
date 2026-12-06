import { useCallback, useEffect, useMemo, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import { useApp } from '@/context/AppContext';
import { api as apiClient, csrfFetch } from '@/api';
import { enqueueSyncItem } from '@/lib/offline/indexedDb';
import { toast } from 'sonner';
import {
  UtensilsCrossed, ShoppingBag, Truck, Plus, Minus, Trash2,
  Printer, CheckCircle2, Send, Split, Flame
} from 'lucide-react';

interface CartLine {
  key: string;
  menu_item_id: string;
  item_name: string;
  unit_price: number;
  unit_cost: number;
  quantity: number;
  modifiers: Array<{ name: string; price: number }>;
  cooking_notes: string;
}

export default function RestaurantPosPage() {
  const { currentStore, formatCurrency } = useApp();
  const [categories, setCategories] = useState<any[]>([]);
  const [menuItems, setMenuItems] = useState<any[]>([]);
  const [tables, setTables] = useState<any[]>([]);
  const [paymentAccounts, setPaymentAccounts] = useState<any[]>([]);

  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>('dine_in');
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [discount, setDiscount] = useState('0');
  const [tax, setTax] = useState('0');
  const [splitCount, setSplitCount] = useState('1');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentAccountId, setPaymentAccountId] = useState('');
  const [isRush, setIsRush] = useState(false);

  // Store-scoped restaurant cart
  const cartStorageKey = currentStore?.id ? `maaldhis_restaurant_cart_${currentStore.id}` : '';
  const [cart, setCart] = useState<CartLine[]>([]);

  // Modifier modal
  const [modTarget, setModTarget] = useState<any>(null);
  const [chosenMods, setChosenMods] = useState<Array<{ name: string; price: number }>>([]);
  const [cookingNotes, setCookingNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!cartStorageKey) {
      setCart([]);
      return;
    }
    try {
      const saved = localStorage.getItem(cartStorageKey);
      setCart(saved ? JSON.parse(saved) : []);
    } catch {
      setCart([]);
    }
  }, [cartStorageKey]);

  useEffect(() => {
    if (!cartStorageKey) return;
    try {
      localStorage.setItem(cartStorageKey, JSON.stringify(cart));
    } catch {}
  }, [cart, cartStorageKey]);

  const loadPosData = useCallback(async () => {
    if (!currentStore?.id) return;
    const [menuRes, floorRes, accRes] = await Promise.all([
      csrfFetch('/api/restaurant/menu'),
      csrfFetch('/api/restaurant/floor'),
      apiClient.from('payment_accounts').select('id, account_name, account_type, is_active').eq('store_id', currentStore.id).eq('is_active', true),
    ]);
    if (menuRes.ok) {
      const m = await menuRes.json();
      setCategories(m.categories || []);
      setMenuItems(m.items || []);
    }
    if (floorRes.ok) {
      const f = await floorRes.json();
      setTables(f.tables || []);
    }
    if (accRes.data && accRes.data.length > 0) {
      setPaymentAccounts(accRes.data);
      setPaymentAccountId(accRes.data[0].id);
    }
  }, [currentStore?.id]);

  useEffect(() => {
    loadPosData();
  }, [loadPosData]);

  const visibleItems = useMemo(() => {
    if (selectedCat === 'all') return menuItems;
    return menuItems.filter((i) => i.category_id === selectedCat);
  }, [menuItems, selectedCat]);

  const subtotal = useMemo(() => {
    return cart.reduce((s, line) => {
      const modSum = line.modifiers.reduce((ms, m) => ms + Number(m.price || 0), 0);
      return s + (line.unit_price + modSum) * line.quantity;
    }, 0);
  }, [cart]);

  const total = Math.max(0, subtotal - (Number(discount) || 0) + (Number(tax) || 0));
  const perSplit = total / Math.max(1, Number(splitCount) || 1);

  const openAddItem = (item: any) => {
    if (!item.is_available) {
      toast.error(`${item.name} is currently Sold Out.`);
      return;
    }
    if ((item.modifiers || []).length > 0) {
      setModTarget(item);
      setChosenMods([]);
      setCookingNotes('');
    } else {
      addLineToCart(item, [], '');
    }
  };

  const addLineToCart = (item: any, mods: Array<{ name: string; price: number }>, notes: string) => {
    const key = `${item.id}_${mods.map((m) => m.name).join('|')}_${notes}`;
    setCart((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          key,
          menu_item_id: item.id,
          item_name: item.name,
          unit_price: Number(item.price || 0),
          unit_cost: Number(item.cost_price || 0),
          quantity: 1,
          modifiers: mods,
          cooking_notes: notes,
        },
      ];
    });
  };

  const printPreBill = () => {
    if (cart.length === 0) return;
    const win = window.open('', '_blank', 'width=420,height=640');
    if (!win) return;
    const rows = cart
      .map((l) => {
        const modSum = l.modifiers.reduce((s, m) => s + Number(m.price || 0), 0);
        const lt = (l.unit_price + modSum) * l.quantity;
        return `<tr><td>${l.quantity}x ${l.item_name}</td><td style="text-align:right;">$${lt.toFixed(2)}</td></tr>`;
      })
      .join('');
    win.document.write(`
      <html><head><title>Pre-Bill</title><style>body{font-family:monospace;padding:18px;font-size:12px;}table{width:100%;border-collapse:collapse;}td{padding:4px 0;}</style></head>
      <body>
        <h3 style="margin:0;text-align:center;">${currentStore?.store_name || 'Restaurant'}</h3>
        <p style="text-align:center;margin:4px 0 12px;">PRE-BILL (${orderType.toUpperCase()})</p>
        <table>${rows}</table>
        <hr/>
        <p><strong>Total: $${total.toFixed(2)}</strong></p>
        ${Number(splitCount) > 1 ? `<p>Split (${splitCount} ways): $${perSplit.toFixed(2)} each</p>` : ''}
        <p style="text-align:center;margin-top:20px;font-size:10px;">Powered by Maaldhis</p>
      </body></html>
    `);
    win.document.close();
    win.print();
  };

  const submitOrder = async (payNow: boolean) => {
    if (cart.length === 0 || submitting) return;
    if (orderType === 'dine_in' && !selectedTableId && !payNow) {
      toast.error('Select a dining table for Dine-In orders.');
      return;
    }

    const payload = {
      order_type: orderType,
      table_id: orderType === 'dine_in' && selectedTableId ? selectedTableId : null,
      customer_name: customerName.trim() || null,
      customer_phone: customerPhone.trim() || null,
      delivery_address: orderType === 'delivery' ? deliveryAddress.trim() || null : null,
      discount: Number(discount) || 0,
      tax: Number(tax) || 0,
      split_count: Number(splitCount) || 1,
      is_rush: isRush,
      pay_now: payNow,
      payment_method: paymentMethod,
      payment_account_id: paymentAccountId || null,
      paid_amount: payNow ? total : 0,
      items: cart.map((l) => ({
        menu_item_id: l.menu_item_id,
        item_name: l.item_name,
        quantity: l.quantity,
        unit_price: l.unit_price,
        unit_cost: l.unit_cost,
        modifiers: l.modifiers,
        cooking_notes: l.cooking_notes || null,
      })),
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine && currentStore?.id) {
      await enqueueSyncItem(
        currentStore.id,
        'restaurant_order',
        '/api/restaurant/orders',
        'POST',
        payload
      );
      toast.success('Offline: Restaurant order queued for sync.');
      setCart([]);
      return;
    }

    setSubmitting(true);
    try {
      const res = await csrfFetch('/api/restaurant/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err?.error || err?.message || 'Failed to submit order');
        return;
      }
      toast.success(payNow ? 'Order paid & posted to ledger!' : 'Order sent to Kitchen (KOT)!');
      setCart([]);
      setDiscount('0');
      setTax('0');
      setCustomerName('');
      setCustomerPhone('');
      setDeliveryAddress('');
      loadPosData();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader title="Restaurant POS" />

      <div className="p-4 sm:p-6 md:px-8 max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Categories + Menu Grid */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedCat('all')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border ${selectedCat === 'all' ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border'}`}
            >
              All Menu
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCat(c.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border ${selectedCat === c.id ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border'}`}
              >
                {c.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {visibleItems.map((it) => (
              <button
                key={it.id}
                type="button"
                onClick={() => openAddItem(it)}
                className={`p-4 rounded-2xl border text-left transition-all flex flex-col justify-between gap-2 ${
                  it.is_available
                    ? 'bg-card border-border hover:border-primary/50 hover:shadow-sm'
                    : 'bg-muted/40 border-border opacity-60 cursor-not-allowed'
                }`}
              >
                <div>
                  <span className="font-bold text-sm text-foreground block">{it.name}</span>
                  {!it.is_available ? (
                    <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-500 text-[10px] font-bold">
                      SOLD OUT (86)
                    </span>
                  ) : it.remaining_portions !== null && it.remaining_portions !== undefined ? (
                    <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 text-[10px] font-bold">
                      {it.remaining_portions} portions left
                    </span>
                  ) : null}
                </div>
                <span className="font-mono font-black text-sm text-primary">
                  {formatCurrency(Number(it.price || 0))}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Right: Order Ticket & Checkout */}
        <div className="lg:col-span-5 bg-card border border-border rounded-2xl p-5 space-y-4 h-fit">
          {/* Order Type Tabs */}
          <div className="grid grid-cols-3 gap-1.5 bg-muted p-1 rounded-xl text-xs font-bold">
            <button type="button" onClick={() => setOrderType('dine_in')} className={`py-2 rounded-lg flex items-center justify-center gap-1 ${orderType === 'dine_in' ? 'bg-background shadow-sm' : ''}`}>
              <UtensilsCrossed size={13} /> Dine-In
            </button>
            <button type="button" onClick={() => setOrderType('takeaway')} className={`py-2 rounded-lg flex items-center justify-center gap-1 ${orderType === 'takeaway' ? 'bg-background shadow-sm' : ''}`}>
              <ShoppingBag size={13} /> Takeaway
            </button>
            <button type="button" onClick={() => setOrderType('delivery')} className={`py-2 rounded-lg flex items-center justify-center gap-1 ${orderType === 'delivery' ? 'bg-background shadow-sm' : ''}`}>
              <Truck size={13} /> Delivery
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsRush((r) => !r)}
            className={`w-full py-1.5 px-3 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              isRush ? 'bg-rose-600 text-white border-rose-600' : 'bg-muted/40 border-border text-muted-foreground'
            }`}
          >
            <Flame size={13} /> {isRush ? 'RUSH PRIORITY ENABLED' : 'Mark as Rush Order'}
          </button>

          {orderType === 'dine_in' && (
            <select
              value={selectedTableId}
              onChange={(e) => setSelectedTableId(e.target.value)}
              className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm"
            >
              <option value="">Select Table...</option>
              {tables.map((t) => (
                <option key={t.id} value={t.id}>Table {t.table_number} ({t.status})</option>
              ))}
            </select>
          )}

          {orderType !== 'dine_in' && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Customer Name" className="px-3 h-9 rounded-lg border border-input bg-background text-xs" />
                <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="Phone" className="px-3 h-9 rounded-lg border border-input bg-background text-xs" />
              </div>
              {orderType === 'delivery' && (
                <input value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} placeholder="Delivery Address *" className="w-full px-3 h-9 rounded-lg border border-input bg-background text-xs" />
              )}
            </div>
          )}

          {/* Cart Items */}
          <div className="divide-y divide-border max-h-64 overflow-y-auto">
            {cart.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">Tap menu items to build an order.</p>
            ) : (
              cart.map((l) => (
                <div key={l.key} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-foreground truncate">{l.item_name}</div>
                    {l.modifiers.length > 0 && (
                      <div className="text-[11px] text-muted-foreground">+ {l.modifiers.map((m) => m.name).join(', ')}</div>
                    )}
                    {l.cooking_notes && <div className="text-[11px] italic text-amber-500">{l.cooking_notes}</div>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button type="button" onClick={() => setCart((p) => p.map((x) => x.key === l.key ? { ...x, quantity: Math.max(1, x.quantity - 1) } : x))} className="p-1 rounded bg-muted">
                      <Minus size={11} />
                    </button>
                    <span className="font-bold w-5 text-center">{l.quantity}</span>
                    <button type="button" onClick={() => setCart((p) => p.map((x) => x.key === l.key ? { ...x, quantity: x.quantity + 1 } : x))} className="p-1 rounded bg-muted">
                      <Plus size={11} />
                    </button>
                    <button type="button" onClick={() => setCart((p) => p.filter((x) => x.key !== l.key))} className="p-1 text-destructive">
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Totals, Split & Payment */}
          <div className="border-t border-border pt-3 space-y-2.5 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] font-bold text-muted-foreground uppercase">Discount ($)</label>
                <input type="number" min="0" step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} className="w-full px-2 h-8 rounded border border-input bg-background" />
              </div>
              <div>
                <label className="text-[10px] font-bold text-muted-foreground uppercase">Tax ($)</label>
                <input type="number" min="0" step="0.01" value={tax} onChange={(e) => setTax(e.target.value)} className="w-full px-2 h-8 rounded border border-input bg-background" />
              </div>
              <div>
                <label className="text-[10px] font-bold text-muted-foreground uppercase flex items-center gap-1"><Split size={10} /> Split Ways</label>
                <input type="number" min="1" max="20" value={splitCount} onChange={(e) => setSplitCount(e.target.value)} className="w-full px-2 h-8 rounded border border-input bg-background" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="px-2 h-9 rounded-lg border border-input bg-background">
                <option value="cash">Cash</option>
                <option value="mobile_money">Mobile Money</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank Transfer</option>
              </select>
              <select value={paymentAccountId} onChange={(e) => setPaymentAccountId(e.target.value)} className="px-2 h-9 rounded-lg border border-input bg-background">
                <option value="">Default Account</option>
                {paymentAccounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.account_name}</option>
                ))}
              </select>
            </div>

            <div className="flex justify-between items-center text-sm font-black pt-1">
              <span>Total</span>
              <span className="text-lg text-primary">
                {formatCurrency(total)}
                {Number(splitCount) > 1 && <span className="text-xs font-normal text-muted-foreground ml-1">({formatCurrency(perSplit)}/ea)</span>}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <button type="button" onClick={printPreBill} disabled={cart.length === 0} className="py-2.5 rounded-xl border border-border text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50">
                <Printer size={13} /> Pre-Bill
              </button>
              <button type="button" onClick={() => submitOrder(false)} disabled={cart.length === 0 || submitting} className="py-2.5 rounded-xl bg-amber-600 text-white text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50">
                <Send size={13} /> Send KOT
              </button>
              <button type="button" onClick={() => submitOrder(true)} disabled={cart.length === 0 || submitting} className="py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50">
                <CheckCircle2 size={13} /> Pay Now
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modifier & Cooking Notes Modal */}
      {modTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl max-w-sm w-full p-6 space-y-4">
            <h3 className="font-bold text-base">{modTarget.name} — Modifiers &amp; Notes</h3>
            <div className="space-y-2">
              {(modTarget.modifiers || []).map((m: any, idx: number) => {
                const checked = chosenMods.some((c) => c.name === m.name);
                return (
                  <label key={idx} className="flex items-center justify-between p-2.5 rounded-lg border border-border text-xs cursor-pointer">
                    <span className="flex items-center gap-2 font-semibold">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setChosenMods((prev) =>
                            checked ? prev.filter((c) => c.name !== m.name) : [...prev, m]
                          )
                        }
                      />
                      {m.name}
                    </span>
                    <span className="font-mono">+${Number(m.price || 0).toFixed(2)}</span>
                  </label>
                );
              })}
            </div>
            <input
              type="text"
              value={cookingNotes}
              onChange={(e) => setCookingNotes(e.target.value)}
              placeholder="Cooking notes (e.g. No onions, well done)..."
              className="w-full px-3 h-10 rounded-lg border border-input bg-background text-xs"
            />
            <div className="flex gap-2">
              <button type="button" onClick={() => setModTarget(null)} className="flex-1 py-2.5 rounded-lg bg-muted text-xs font-bold">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  addLineToCart(modTarget, chosenMods, cookingNotes.trim());
                  setModTarget(null);
                }}
                className="flex-1 py-2.5 rounded-lg bg-primary text-primary-foreground text-xs font-bold"
              >
                Add to Order
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

