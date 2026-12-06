import { useCallback, useEffect, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import PublicMenuQrModal from '@/components/restaurant/PublicMenuQrModal';
import { useApp } from '@/context/AppContext';
import { csrfFetch } from '@/api';
import { toast } from 'sonner';
import { Plus, Trash2, CheckCircle2, XCircle, RefreshCw, QrCode, RotateCcw } from 'lucide-react';

export default function RestaurantMenuPage() {
  const { currentStore, formatCurrency } = useApp();
  const [categories, setCategories] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  const [catName, setCatName] = useState('');
  const [form, setForm] = useState({
    name: '',
    category_id: '',
    price: '',
    cost_price: '',
    image_url: '',
    daily_portion_limit: '',
    is_combo: false,
    modifiersText: '',
    description: '',
  });

  const loadMenu = useCallback(async () => {
    if (!currentStore?.id) return;
    setLoading(true);
    try {
      const res = await csrfFetch('/api/restaurant/menu');
      if (res.ok) {
        const data = await res.json();
        setCategories(data.categories || []);
        setItems(data.items || []);
      }
    } finally {
      setLoading(false);
    }
  }, [currentStore?.id]);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const res = await csrfFetch('/api/restaurant/menu/categories', {
      method: 'POST',
      body: JSON.stringify({ name: catName.trim() }),
    });
    if (res.ok) {
      toast.success('Menu category added');
      setCatName('');
      loadMenu();
    }
  };

  const addItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.price) return;
    const modifiers = form.modifiersText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((part) => {
        const [mName, mPrice] = part.split(':').map((x) => x.trim());
        return { name: mName, price: Number(mPrice || 0) };
      });

    const res = await csrfFetch('/api/restaurant/menu/items', {
      method: 'POST',
      body: JSON.stringify({
        name: form.name.trim(),
        category_id: form.category_id || null,
        price: Number(form.price),
        cost_price: Number(form.cost_price || 0),
        image_url: form.image_url.trim() || null,
        daily_portion_limit: form.daily_portion_limit !== '' ? Number(form.daily_portion_limit) : null,
        is_combo: form.is_combo,
        modifiers,
        description: form.description.trim() || null,
      }),
    });
    if (res.ok) {
      toast.success('Menu item saved');
      setForm({ name: '', category_id: '', price: '', cost_price: '', image_url: '', daily_portion_limit: '', is_combo: false, modifiersText: '', description: '' });
      loadMenu();
    } else {
      toast.error('Failed to save menu item');
    }
  };

  const resetPortions = async (id: string) => {
    const res = await csrfFetch(`/api/restaurant/menu/items/${id}/portions`, {
      method: 'POST',
      body: JSON.stringify({ reset_to_daily_limit: true }),
    });
    if (res.ok) {
      toast.success('Daily portions reset');
      loadMenu();
    }
  };

  const toggleAvail = async (id: string) => {
    const res = await csrfFetch(`/api/restaurant/menu/items/${id}/availability`, { method: 'PATCH' });
    if (res.ok) loadMenu();
  };

  const removeItem = async (id: string) => {
    const res = await csrfFetch(`/api/restaurant/menu/items/${id}`, { method: 'DELETE' });
    if (res.ok) {
      toast.success('Menu item deleted');
      loadMenu();
    }
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader
        title="Menu, Modifiers & Combos"
        rightAction={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold"
            >
              <QrCode size={14} /> Public Menu &amp; QR
            </button>
            <button type="button" onClick={loadMenu} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-xs font-bold">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>
        }
      />

      <div className="p-4 sm:p-6 md:px-8 max-w-7xl mx-auto space-y-6">
        <form onSubmit={addCategory} className="bg-card border border-border rounded-2xl p-4 flex items-center gap-3 max-w-md">
          <input
            type="text"
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            placeholder="New Category (e.g. Grills, Drinks, Combos)"
            className="flex-1 px-3 h-10 rounded-lg border border-input bg-background text-sm"
            required
          />
          <button type="submit" className="px-4 h-10 rounded-lg bg-primary text-primary-foreground text-xs font-bold">
            + Category
          </button>
        </form>

        <form onSubmit={addItem} className="bg-card border border-border rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <input
            type="text"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Dish / Drink / Combo Name *"
            className="px-3 h-10 rounded-lg border border-input bg-background text-sm"
            required
          />
          <select
            value={form.category_id}
            onChange={(e) => setForm({ ...form, category_id: e.target.value })}
            className="px-3 h-10 rounded-lg border border-input bg-background text-sm"
          >
            <option value="">Uncategorized</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              step="0.01"
              min="0"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              placeholder="Price ($) *"
              className="px-3 h-10 rounded-lg border border-input bg-background text-sm font-bold"
              required
            />
            <input
              type="number"
              step="0.01"
              min="0"
              value={form.cost_price}
              onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
              placeholder="Cost ($)"
              className="px-3 h-10 rounded-lg border border-input bg-background text-sm"
            />
          </div>
          <input
            type="text"
            value={form.modifiersText}
            onChange={(e) => setForm({ ...form, modifiersText: e.target.value })}
            placeholder="Modifiers (e.g. Extra Cheese:1.50, Spicy Sauce:0.50)"
            className="px-3 h-10 rounded-lg border border-input bg-background sm:col-span-2"
          />
          <label className="flex items-center gap-2 font-bold px-2">
            <input
              type="checkbox"
              checked={form.is_combo}
              onChange={(e) => setForm({ ...form, is_combo: e.target.checked })}
            />
            <span>Combo Meal</span>
          </label>
          <input
            type="text"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Short description / allergens..."
            className="px-3 h-10 rounded-lg border border-input bg-background sm:col-span-2"
          />
          <input
            type="text"
            value={form.image_url}
            onChange={(e) => setForm({ ...form, image_url: e.target.value })}
            placeholder="Photo URL (optional)"
            className="px-3 h-10 rounded-lg border border-input bg-background"
          />
          <input
            type="number"
            min="0"
            value={form.daily_portion_limit}
            onChange={(e) => setForm({ ...form, daily_portion_limit: e.target.value })}
            placeholder="Daily portion cap (blank = unlimited)"
            className="px-3 h-10 rounded-lg border border-input bg-background"
          />
          <button type="submit" className="h-10 rounded-lg bg-primary text-primary-foreground font-bold flex items-center justify-center gap-1.5">
            <Plus size={14} /> Add Menu Item
          </button>
        </form>

        <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
              <tr>
                <th className="py-3 px-4">Item</th>
                <th className="py-3 px-4">Modifiers</th>
                <th className="py-3 px-4 text-right">Price</th>
                <th className="py-3 px-4 text-right">Cost</th>
                <th className="py-3 px-4">Availability</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((it) => (
                <tr key={it.id} className="hover:bg-muted/20">
                  <td className="py-3 px-4">
                    <div className="font-bold text-foreground">
                      {it.name} {it.is_combo && <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 text-[10px]">COMBO</span>}
                    </div>
                    {it.description && <div className="text-muted-foreground">{it.description}</div>}
                  </td>
                  <td className="py-3 px-4">
                    {(it.modifiers || []).length === 0 ? '—' : (it.modifiers || []).map((m: any) => `${m.name} (+$${Number(m.price || 0).toFixed(2)})`).join(', ')}
                  </td>
                  <td className="py-3 px-4 text-right font-bold">{formatCurrency(Number(it.price || 0))}</td>
                  <td className="py-3 px-4 text-right text-muted-foreground">{formatCurrency(Number(it.cost_price || 0))}</td>
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleAvail(it.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold ${
                          it.is_available ? 'bg-emerald-500/15 text-emerald-500' : 'bg-rose-500/15 text-rose-500'
                        }`}
                      >
                        {it.is_available ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                        {it.is_available ? 'Available' : 'Sold Out (86)'}
                      </button>
                      {it.daily_portion_limit !== null && it.daily_portion_limit !== undefined && (
                        <>
                          <span className="text-[10px] font-mono text-muted-foreground">
                            {it.remaining_portions ?? 0}/{it.daily_portion_limit} left
                          </span>
                          <button
                            type="button"
                            onClick={() => resetPortions(it.id)}
                            title="Reset daily portions"
                            className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                          >
                            <RotateCcw size={12} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button type="button" onClick={() => removeItem(it.id)} className="p-1.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive">
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr><td colSpan={6} className="py-10 text-center text-muted-foreground">No menu items yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <PublicMenuQrModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        storeName={currentStore?.store_name}
      />
    </div>
  );
}

