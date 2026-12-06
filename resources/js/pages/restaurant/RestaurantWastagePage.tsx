import { useCallback, useEffect, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import { useApp } from '@/context/AppContext';
import { csrfFetch } from '@/api';
import { toast } from 'sonner';
import { Plus, RefreshCw } from 'lucide-react';

export default function RestaurantWastagePage() {
  const { currentStore, formatCurrency } = useApp();
  const [logs, setLogs] = useState<any[]>([]);
  const [invItems, setInvItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const [form, setForm] = useState({
    item_id: '',
    item_name: '',
    quantity: '',
    unit_cost: '',
    reason: 'Spoilage',
    notes: '',
  });

  const loadWastage = useCallback(async () => {
    if (!currentStore?.id) return;
    setLoading(true);
    try {
      const res = await csrfFetch('/api/restaurant/wastage');
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs || []);
        setInvItems(data.inventory_items || []);
      }
    } finally {
      setLoading(false);
    }
  }, [currentStore?.id]);

  useEffect(() => {
    loadWastage();
  }, [loadWastage]);

  const handleSelectItem = (id: string) => {
    const found = invItems.find((i) => i.id === id);
    if (found) {
      setForm((prev) => ({
        ...prev,
        item_id: id,
        item_name: found.name,
        unit_cost: String(found.cost_price || 0),
      }));
    } else {
      setForm((prev) => ({ ...prev, item_id: '' }));
    }
  };

  const submitWastage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.item_name.trim() || !form.quantity) return;
    const res = await csrfFetch('/api/restaurant/wastage', {
      method: 'POST',
      body: JSON.stringify({
        item_id: form.item_id || null,
        item_name: form.item_name.trim(),
        quantity: Number(form.quantity),
        unit_cost: Number(form.unit_cost || 0),
        reason: form.reason,
        notes: form.notes.trim() || null,
      }),
    });
    if (res.ok) {
      toast.success('Wastage logged & posted to accounting');
      setForm({ item_id: '', item_name: '', quantity: '', unit_cost: '', reason: 'Spoilage', notes: '' });
      loadWastage();
    } else {
      toast.error('Failed to log wastage');
    }
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader
        title="Food & Ingredient Wastage Log"
        rightAction={
          <button type="button" onClick={loadWastage} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-xs font-bold">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      <div className="p-4 sm:p-6 md:px-8 max-w-7xl mx-auto space-y-6">
        <form onSubmit={submitWastage} className="bg-card border border-border rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <select value={form.item_id} onChange={(e) => handleSelectItem(e.target.value)} className="px-3 h-10 rounded-lg border border-input bg-background text-sm">
            <option value="">Manual Dish / Ingredient</option>
            {invItems.map((i) => (
              <option key={i.id} value={i.id}>{i.name} (Stock: {i.quantity})</option>
            ))}
          </select>
          <input
            type="text"
            required
            value={form.item_name}
            onChange={(e) => setForm({ ...form, item_name: e.target.value })}
            placeholder="Item / Dish Name *"
            className="px-3 h-10 rounded-lg border border-input bg-background text-sm"
          />
          <select value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="px-3 h-10 rounded-lg border border-input bg-background text-sm">
            <option value="Spoilage">Spoilage</option>
            <option value="Expired">Expired</option>
            <option value="Kitchen Error">Kitchen Error</option>
            <option value="Breakage">Breakage</option>
            <option value="Other">Other</option>
          </select>
          <input
            type="number"
            step="0.01"
            min="0.01"
            required
            value={form.quantity}
            onChange={(e) => setForm({ ...form, quantity: e.target.value })}
            placeholder="Quantity *"
            className="px-3 h-10 rounded-lg border border-input bg-background text-sm"
          />
          <input
            type="number"
            step="0.01"
            min="0"
            required
            value={form.unit_cost}
            onChange={(e) => setForm({ ...form, unit_cost: e.target.value })}
            placeholder="Unit Cost ($) *"
            className="px-3 h-10 rounded-lg border border-input bg-background text-sm"
          />
          <button type="submit" className="h-10 rounded-lg bg-rose-600 text-white font-bold flex items-center justify-center gap-1.5 hover:bg-rose-500">
            <Plus size={14} /> Record Wastage
          </button>
        </form>

        <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Item</th>
                <th className="py-3 px-4">Reason</th>
                <th className="py-3 px-4 text-right">Qty</th>
                <th className="py-3 px-4 text-right">Total Loss</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-3 px-4 font-mono">{String(l.logged_at || l.created_at).replace('T', ' ').substring(0, 16)}</td>
                  <td className="py-3 px-4 font-bold">{l.item_name}</td>
                  <td className="py-3 px-4">{l.reason}</td>
                  <td className="py-3 px-4 text-right font-mono">{l.quantity}</td>
                  <td className="py-3 px-4 text-right font-bold text-rose-500">{formatCurrency(Number(l.total_loss || 0))}</td>
                </tr>
              ))}
              {logs.length === 0 && (
                <tr><td colSpan={5} className="py-10 text-center text-muted-foreground">No wastage logged yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

