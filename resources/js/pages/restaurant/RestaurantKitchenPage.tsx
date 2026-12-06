import { useCallback, useEffect, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import { useApp } from '@/context/AppContext';
import { api as apiClient, csrfFetch } from '@/api';
import { toast } from 'sonner';
import {
  RefreshCw, CheckCircle2, XCircle, Printer, DollarSign,
  Flame, Clock, Bell, Split, X,
} from 'lucide-react';

const NEXT_STATUS: Record<string, string> = {
  Pending: 'Preparing',
  Preparing: 'Ready',
  Ready: 'Served',
};

function formatElapsed(startIso: string | null | undefined, nowMs: number) {
  if (!startIso) return { label: '0m', minutes: 0 };
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(startIso).getTime()) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return {
    label: mins > 0 ? `${mins}m ${secs}s` : `${secs}s`,
    minutes: mins,
  };
}

export default function RestaurantKitchenPage() {
  const { currentStore, formatCurrency } = useApp();
  const [orders, setOrders] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [paymentAccounts, setPaymentAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [voidTarget, setVoidTarget] = useState<any>(null);
  const [voidReason, setVoidReason] = useState('');

  // Split Bill & Tab Checkout Modal state
  const [settleTarget, setSettleTarget] = useState<any>(null);
  const [splitMode, setSplitMode] = useState<'full' | 'equal' | 'by_item' | 'custom'>('full');
  const [equalWays, setEqualWays] = useState(2);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [customAmount, setCustomAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Cash');
  const [payAccountId, setPayAccountId] = useState('');
  const [tabCustomerId, setTabCustomerId] = useState('');
  const [sendSmsReceipt, setSendSmsReceipt] = useState(false);
  const [settling, setSettling] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  const loadOrders = useCallback(async () => {
    if (!currentStore?.id) return;
    setLoading(true);
    try {
      const [ordRes, custRes, accRes] = await Promise.all([
        csrfFetch('/api/restaurant/orders'),
        apiClient.from('customers').select('id, name, phone').eq('store_id', currentStore.id).order('name'),
        apiClient.from('payment_accounts').select('id, account_name, account_type').eq('store_id', currentStore.id).eq('is_active', true),
      ]);
      if (ordRes.ok) {
        const data = await ordRes.json();
        setOrders(data.orders || []);
      }
      if (custRes.data) setCustomers(custRes.data);
      if (accRes.data && accRes.data.length > 0) {
        setPaymentAccounts(accRes.data);
        setPayAccountId((prev) => prev || accRes.data[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [currentStore?.id]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const advanceStatus = async (orderId: string, nextStatus: string) => {
    const res = await csrfFetch(`/api/restaurant/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      toast.success(`Order moved to ${nextStatus}`);
      loadOrders();
    }
  };

  const toggleRush = async (orderId: string) => {
    const res = await csrfFetch(`/api/restaurant/orders/${orderId}/toggle-rush`, {
      method: 'POST',
    });
    if (res.ok) {
      loadOrders();
    }
  };

  const notifyReady = async (order: any) => {
    const res = await csrfFetch(`/api/restaurant/orders/${order.id}/notify-ready`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    if (res.ok) {
      const data = await res.json();
      toast.success(
        data.notification?.status === 'sent'
          ? 'Ready SMS sent to customer'
          : 'Ready notification logged & queued'
      );
      loadOrders();
    }
  };

  const openSettleModal = (order: any) => {
    setSettleTarget(order);
    setSplitMode('full');
    setEqualWays(Math.max(2, Number(order.split_count || 2)));
    setSelectedItemIds([]);
    setCustomAmount('');
    setPayMethod('Cash');
    setTabCustomerId(order.customer_id || '');
    setSendSmsReceipt(false);
  };

  const settledSoFar = (order: any) =>
    (order.payments || []).reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0);

  const remainingForOrder = (order: any) =>
    Math.max(0, Number((Number(order.total || 0) - settledSoFar(order)).toFixed(2)));

  const computePayAmount = () => {
    if (!settleTarget) return 0;
    const rem = remainingForOrder(settleTarget);
    if (splitMode === 'full') return rem;
    if (splitMode === 'equal') return Math.min(rem, Number((Number(settleTarget.total || 0) / Math.max(1, equalWays)).toFixed(2)));
    if (splitMode === 'by_item') {
      const sum = (settleTarget.items || [])
        .filter((it: any) => selectedItemIds.includes(it.id) && !it.is_paid)
        .reduce((s: number, it: any) => s + Number(it.line_total || 0), 0);
      return Math.min(rem, Number(sum.toFixed(2)));
    }
    return Math.min(rem, Math.max(0, Number(customAmount || 0)));
  };

  const submitCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    const amount = computePayAmount();
    if (amount <= 0) {
      toast.error('Payment amount must be greater than $0.00');
      return;
    }
    if (payMethod === 'Credit' && !tabCustomerId) {
      toast.error('Please select a customer for Tab / Credit settlement');
      return;
    }

    setSettling(true);
    try {
      const splitLabel =
        splitMode === 'equal'
          ? `Equal Split (1/${equalWays})`
          : splitMode === 'by_item'
          ? `Item Split (${selectedItemIds.length} items)`
          : splitMode === 'custom'
          ? 'Partial Split'
          : payMethod === 'Credit'
          ? 'Customer Tab'
          : 'Full Payment';

      const res = await csrfFetch(`/api/restaurant/orders/${settleTarget.id}/checkout`, {
        method: 'POST',
        body: JSON.stringify({
          payment_method: payMethod,
          payment_account_id: payMethod === 'Credit' ? null : payAccountId || null,
          customer_id: tabCustomerId || null,
          amount,
          split_mode: splitMode,
          split_label: splitLabel,
          split_count: splitMode === 'equal' ? equalWays : settleTarget.split_count,
          item_ids: splitMode === 'by_item' ? selectedItemIds : undefined,
          send_receipt_sms: sendSmsReceipt,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Checkout failed');
        return;
      }
      toast.success(
        data.fully_paid
          ? `Order ${settleTarget.order_number} settled & posted to accounting`
          : `Split payment ${formatCurrency(amount)} recorded (${data.payment?.receipt_number})`
      );
      if (data.fully_paid) {
        setSettleTarget(null);
      } else {
        setSettleTarget(data.order);
        setSelectedItemIds([]);
        setCustomAmount('');
      }
      loadOrders();
    } finally {
      setSettling(false);
    }
  };

  const printSplitReceipt = (order: any, payment: any) => {
    const win = window.open('', '_blank', 'width=360,height=480');
    if (!win) return;
    win.document.write(`
      <html><head><title>Receipt ${payment.receipt_number || order.order_number}</title>
      <style>body{font-family:monospace;padding:16px;font-size:12px;}</style></head>
      <body>
        <h3>${currentStore?.store_name || 'Restaurant'}</h3>
        <p>Receipt: ${payment.receipt_number || order.order_number}<br/>
        Order: ${order.order_number} ${order.table_label ? `· Table ${order.table_label}` : ''}<br/>
        Split: ${payment.split_label || 'Payment'}<br/>
        Method: ${payment.payment_method}<br/>
        Amount: $${Number(payment.amount || 0).toFixed(2)}</p>
        <p style="font-size:10px;margin-top:20px;">Thank you for dining with us!</p>
      </body></html>
    `);
    win.document.close();
    win.print();
  };

  const submitVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget || !voidReason.trim()) return;
    const res = await csrfFetch(`/api/restaurant/orders/${voidTarget.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'Voided', void_reason: voidReason.trim() }),
    });
    if (res.ok) {
      toast.success('Order voided & audited');
      setVoidTarget(null);
      setVoidReason('');
      loadOrders();
    } else {
      toast.error('Void reason is required');
    }
  };

  const printKot = (order: any) => {
    const win = window.open('', '_blank', 'width=380,height=520');
    if (!win) return;
    const rows = (order.items || [])
      .map(
        (it: any) =>
          `<li><strong>${it.quantity}x ${it.item_name}</strong>${
            it.cooking_notes ? `<br/><em>Note: ${it.cooking_notes}</em>` : ''
          }</li>`
      )
      .join('');
    win.document.write(`
      <html><head><title>KOT ${order.order_number}</title><style>body{font-family:monospace;padding:16px;font-size:12px;}</style></head>
      <body>
        <h3>KITCHEN TICKET: ${order.order_number} ${order.is_rush ? '[RUSH]' : ''}</h3>
        <p>Mode: ${order.order_type.toUpperCase()} ${order.table_label ? `· Table ${order.table_label}` : ''}</p>
        <ul>${rows}</ul>
        <p style="font-size:10px;margin-top:20px;">Powered by Maaldhis</p>
      </body></html>
    `);
    win.document.close();
    win.print();
  };

  const activeOrders = orders.filter((o) => ['Pending', 'Preparing', 'Ready', 'Served'].includes(o.status));

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader
        title="Kitchen Display (KOT) & Split Billing"
        rightAction={
          <button type="button" onClick={loadOrders} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-xs font-bold">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      <div className="p-4 sm:p-6 md:px-8 max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {activeOrders.map((o) => {
          const next = NEXT_STATUS[o.status];
          const elapsed = formatElapsed(o.prep_started_at || o.created_at, nowMs);
          const urgencyCls =
            elapsed.minutes >= 20
              ? 'bg-rose-500/15 text-rose-500 border-rose-500/30'
              : elapsed.minutes >= 10
              ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
              : 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30';
          const rem = remainingForOrder(o);

          return (
            <div
              key={o.id}
              className={`bg-card border rounded-2xl p-5 space-y-3 flex flex-col justify-between ${
                o.is_rush ? 'border-rose-500 ring-1 ring-rose-500/40' : 'border-border'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-black text-sm">{o.order_number}</span>
                    {o.is_rush && (
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white">
                        <Flame size={10} /> RUSH
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${urgencyCls}`}>
                      <Clock size={10} /> {elapsed.label}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500/15 text-amber-500">
                      {o.status}
                    </span>
                  </div>
                </div>
                <div className="text-xs text-muted-foreground capitalize flex items-center justify-between">
                  <span>
                    {o.order_type.replace('_', ' ')} {o.table_label ? `· Table ${o.table_label}` : ''} · {formatCurrency(Number(o.total || 0))}
                  </span>
                  {settledSoFar(o) > 0 && (
                    <span className="text-[11px] font-semibold text-emerald-600">
                      Due: {formatCurrency(rem)}
                    </span>
                  )}
                </div>
                <ul className="space-y-1.5 pt-2 border-t border-border text-xs">
                  {(o.items || []).map((it: any) => (
                    <li key={it.id} className={`flex justify-between gap-2 ${it.is_paid ? 'opacity-50 line-through' : ''}`}>
                      <div>
                        <span className="font-bold">{it.quantity}x {it.item_name}</span>
                        {it.seat_number > 1 && <span className="ml-1 text-[10px] text-muted-foreground">(Seat {it.seat_number})</span>}
                        {it.cooking_notes && <span className="block text-[11px] text-amber-500 italic">{it.cooking_notes}</span>}
                      </div>
                      <span className="font-mono">{formatCurrency(Number(it.line_total || 0))}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => toggleRush(o.id)}
                  title="Toggle Rush Priority"
                  className={`px-2.5 py-2 rounded-lg border text-xs font-bold flex items-center gap-1 ${
                    o.is_rush ? 'bg-rose-500/15 border-rose-500/40 text-rose-500' : 'border-border'
                  }`}
                >
                  <Flame size={12} />
                </button>
                <button type="button" onClick={() => printKot(o)} className="px-2.5 py-2 rounded-lg border border-border text-xs font-bold flex items-center gap-1">
                  <Printer size={12} /> KOT
                </button>
                {(o.status === 'Ready' || o.status === 'Served') && (
                  <button
                    type="button"
                    onClick={() => notifyReady(o)}
                    className={`px-2.5 py-2 rounded-lg border text-xs font-bold flex items-center gap-1 ${
                      o.ready_notified_at ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600' : 'border-border'
                    }`}
                  >
                    <Bell size={12} /> {o.ready_notified_at ? 'Notified' : 'Notify'}
                  </button>
                )}
                {next && (
                  <button
                    type="button"
                    onClick={() => advanceStatus(o.id, next)}
                    className="flex-1 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center gap-1"
                  >
                    <CheckCircle2 size={12} /> Mark {next}
                  </button>
                )}
                {['Ready', 'Served'].includes(o.status) && (
                  <button
                    type="button"
                    onClick={() => openSettleModal(o)}
                    className="flex-1 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1"
                  >
                    <Split size={12} /> Pay / Split
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setVoidTarget(o)}
                  className="px-2.5 py-2 rounded-lg bg-destructive/10 text-destructive text-xs font-bold flex items-center gap-1"
                >
                  <XCircle size={12} /> Void
                </button>
              </div>
            </div>
          );
        })}

        {activeOrders.length === 0 && !loading && (
          <div className="col-span-full py-12 text-center text-sm text-muted-foreground bg-card border border-border rounded-2xl">
            No pending kitchen tickets right now.
          </div>
        )}
      </div>

      {/* Split Bill & Tab Checkout Modal */}
      {settleTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">Settle &amp; Split {settleTarget.order_number}</h3>
                <p className="text-xs text-muted-foreground">
                  Total: {formatCurrency(Number(settleTarget.total || 0))} · Remaining: {formatCurrency(remainingForOrder(settleTarget))}
                </p>
              </div>
              <button type="button" onClick={() => setSettleTarget(null)} className="p-1.5 rounded-lg hover:bg-muted">
                <X size={16} />
              </button>
            </div>

            {/* Split Mode Tabs */}
            <div className="grid grid-cols-4 gap-1.5 bg-muted/50 p-1 rounded-xl text-xs font-bold">
              {(['full', 'equal', 'by_item', 'custom'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSplitMode(m)}
                  className={`py-2 rounded-lg capitalize ${splitMode === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}
                >
                  {m.replace('_', ' ')}
                </button>
              ))}
            </div>

            <form onSubmit={submitCheckout} className="space-y-3 text-xs">
              {splitMode === 'equal' && (
                <div>
                  <label className="block font-semibold mb-1">Split Equally Between (Guests)</label>
                  <input
                    type="number"
                    min={2}
                    max={20}
                    value={equalWays}
                    onChange={(e) => setEqualWays(Math.max(2, Number(e.target.value || 2)))}
                    className="w-full px-3 h-9 rounded-lg border border-input bg-background"
                  />
                </div>
              )}

              {splitMode === 'by_item' && (
                <div className="space-y-1.5 max-h-40 overflow-y-auto border rounded-xl p-2.5">
                  {(settleTarget.items || []).filter((it: any) => !it.is_paid).map((it: any) => {
                    const checked = selectedItemIds.includes(it.id);
                    return (
                      <label key={it.id} className="flex items-center justify-between py-1 px-2 rounded hover:bg-muted/40 cursor-pointer">
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedItemIds((prev) =>
                                checked ? prev.filter((x) => x !== it.id) : [...prev, it.id]
                              )
                            }
                          />
                          <span>{it.quantity}x {it.item_name}</span>
                        </span>
                        <span className="font-mono font-bold">{formatCurrency(Number(it.line_total || 0))}</span>
                      </label>
                    );
                  })}
                </div>
              )}

              {splitMode === 'custom' && (
                <div>
                  <label className="block font-semibold mb-1">Custom Split Amount ($ USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={customAmount}
                    onChange={(e) => setCustomAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 h-9 rounded-lg border border-input bg-background"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold mb-1">Payment Method</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="w-full px-3 h-9 rounded-lg border border-input bg-background"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Card">Card</option>
                    <option value="EVC Plus">EVC Plus / Mobile</option>
                    <option value="Credit">Customer Tab (Credit)</option>
                  </select>
                </div>

                {payMethod === 'Credit' ? (
                  <div>
                    <label className="block font-semibold mb-1">Customer Account *</label>
                    <select
                      value={tabCustomerId}
                      onChange={(e) => setTabCustomerId(e.target.value)}
                      className="w-full px-3 h-9 rounded-lg border border-input bg-background"
                      required
                    >
                      <option value="">Select Customer...</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block font-semibold mb-1">Deposit Account</label>
                    <select
                      value={payAccountId}
                      onChange={(e) => setPayAccountId(e.target.value)}
                      className="w-full px-3 h-9 rounded-lg border border-input bg-background"
                    >
                      {paymentAccounts.map((a) => (
                        <option key={a.id} value={a.id}>{a.account_name}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={sendSmsReceipt}
                  onChange={(e) => setSendSmsReceipt(e.target.checked)}
                />
                <span>Send SMS receipt when order completes</span>
              </label>

              <button
                type="submit"
                disabled={settling}
                className="w-full py-2.5 rounded-xl bg-emerald-600 text-white font-bold flex items-center justify-center gap-1.5 hover:bg-emerald-700"
              >
                <DollarSign size={14} /> Charge {formatCurrency(computePayAmount())}
              </button>
            </form>

            {(settleTarget.payments || []).length > 0 && (
              <div className="pt-3 border-t space-y-1.5">
                <div className="text-[11px] font-bold uppercase text-muted-foreground">Recorded Split Payments</div>
                {(settleTarget.payments || []).map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between text-xs rounded-lg border px-3 py-2">
                    <div>
                      <span className="font-mono font-bold">{p.receipt_number}</span> · {p.split_label} ({p.payment_method})
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{formatCurrency(Number(p.amount || 0))}</span>
                      <button type="button" onClick={() => printSplitReceipt(settleTarget, p)} className="p-1 rounded hover:bg-muted">
                        <Printer size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={submitVoid} className="bg-card border border-border rounded-2xl max-w-sm w-full p-6 space-y-4">
            <h3 className="font-bold text-base">Void Order {voidTarget.order_number}</h3>
            <input
              type="text"
              required
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Audited void / cancellation reason *"
              className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm"
            />
            <div className="flex gap-2">
              <button type="button" onClick={() => setVoidTarget(null)} className="flex-1 py-2 rounded-lg bg-muted text-xs font-bold">Cancel</button>
              <button type="submit" className="flex-1 py-2 rounded-lg bg-destructive text-white text-xs font-bold">Confirm Void</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
