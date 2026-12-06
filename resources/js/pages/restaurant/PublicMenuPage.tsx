import React, { useMemo, useState } from 'react';
import { Head } from '@inertiajs/react';
import {
  Search, UtensilsCrossed, ShoppingBag, Plus, Minus, X, Sparkles, MapPin, Phone, AlertCircle,
} from 'lucide-react';

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(amount || 0));

interface PublicStoreInfo {
  id: string;
  store_name: string;
  public_menu_slug: string;
  currency: string;
  phone?: string | null;
  address?: string | null;
}

interface PublicCategory {
  id: string;
  name: string;
  sort_order: number;
}

interface ModifierOption {
  name: string;
  price: number;
}

interface PublicMenuItem {
  id: string;
  category_id: string | null;
  name: string;
  price: number;
  image_url?: string | null;
  is_combo: boolean;
  modifiers?: ModifierOption[];
  is_available: boolean;
  remaining_portions?: number | null;
  description?: string | null;
}

interface SelectionEntry {
  key: string;
  item: PublicMenuItem;
  qty: number;
  modifiers: ModifierOption[];
}

interface PublicMenuPageProps {
  notFound: boolean;
  store: PublicStoreInfo | null;
  categories: PublicCategory[];
  items: PublicMenuItem[];
  tableLabel?: string | null;
}

export default function PublicMenuPage({
  notFound,
  store,
  categories,
  items,
  tableLabel,
}: PublicMenuPageProps) {
  const [search, setSearch] = useState('');
  const [activeCat, setActiveCat] = useState<string>('all');
  const [selection, setSelection] = useState<SelectionEntry[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modPickerItem, setModPickerItem] = useState<PublicMenuItem | null>(null);
  const [pickedMods, setPickedMods] = useState<ModifierOption[]>([]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (activeCat !== 'all' && item.category_id !== activeCat) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q)
      );
    });
  }, [items, activeCat, search]);

  const addSelection = (item: PublicMenuItem, mods: ModifierOption[] = []) => {
    if (!item.is_available || (item.remaining_portions !== null && item.remaining_portions !== undefined && item.remaining_portions <= 0)) {
      return;
    }
    const modKey = mods.map((m) => m.name).sort().join('|');
    const key = `${item.id}::${modKey}`;
    setSelection((prev) => {
      const existing = prev.find((s) => s.key === key);
      if (existing) {
        return prev.map((s) => (s.key === key ? { ...s, qty: s.qty + 1 } : s));
      }
      return [...prev, { key, item, qty: 1, modifiers: mods }];
    });
  };

  const updateQty = (key: string, delta: number) => {
    setSelection((prev) =>
      prev
        .map((s) => (s.key === key ? { ...s, qty: s.qty + delta } : s))
        .filter((s) => s.qty > 0)
    );
  };

  const totalItems = selection.reduce((sum, s) => sum + s.qty, 0);
  const selectionTotal = selection.reduce((sum, s) => {
    const modSum = s.modifiers.reduce((mSum, m) => mSum + Number(m.price || 0), 0);
    return sum + (Number(s.item.price) + modSum) * s.qty;
  }, 0);

  if (notFound || !store) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
        <Head title="Menu Unavailable" />
        <div className="max-w-md w-full rounded-2xl bg-white border border-stone-200 p-8 text-center shadow-sm">
          <div className="mx-auto h-12 w-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold text-stone-900">Digital Menu Unavailable</h1>
          <p className="mt-2 text-sm text-stone-600">
            This restaurant menu link is either disabled or does not exist. Please ask your server for assistance.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50 pb-28">
      <Head title={`${store.store_name} — Digital Menu`} />

      {/* Store Header */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-stone-200">
        <div className="max-w-3xl mx-auto px-4 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <div className="h-9 w-9 rounded-xl bg-emerald-900 text-amber-200 flex items-center justify-center">
                  <UtensilsCrossed className="h-4 w-4" />
                </div>
                <div>
                  <h1 className="text-lg font-bold text-stone-900 leading-tight">{store.store_name}</h1>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500 mt-0.5">
                    {store.address && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" /> {store.address}
                      </span>
                    )}
                    {store.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3 w-3" /> {store.phone}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
            {tableLabel && (
              <span className="shrink-0 inline-flex items-center rounded-full bg-emerald-900 px-3 py-1 text-xs font-semibold text-white">
                Table {tableLabel}
              </span>
            )}
          </div>

          {/* Search */}
          <div className="relative mt-3">
            <Search className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search dishes, drinks, or ingredients..."
              className="w-full rounded-xl border border-stone-200 bg-stone-50 pl-9 pr-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          {/* Category Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pt-3 pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveCat('all')}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                activeCat === 'all'
                  ? 'bg-emerald-900 text-white'
                  : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
              }`}
            >
              All ({items.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCat(cat.id)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  activeCat === cat.id
                    ? 'bg-emerald-900 text-white'
                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Menu Grid */}
      <main className="max-w-3xl mx-auto px-4 py-5">
        {filteredItems.length === 0 ? (
          <div className="rounded-2xl bg-white border border-stone-200 p-10 text-center text-sm text-stone-500">
            No menu items match your filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {filteredItems.map((item) => {
              const soldOut =
                !item.is_available ||
                (item.remaining_portions !== null &&
                  item.remaining_portions !== undefined &&
                  item.remaining_portions <= 0);
              const limited =
                !soldOut &&
                item.remaining_portions !== null &&
                item.remaining_portions !== undefined &&
                item.remaining_portions <= 10;
              const mods = Array.isArray(item.modifiers) ? item.modifiers : [];

              return (
                <div
                  key={item.id}
                  className={`rounded-2xl bg-white border border-stone-200 p-3.5 flex gap-3 shadow-sm transition ${
                    soldOut ? 'opacity-65' : 'hover:border-emerald-300'
                  }`}
                >
                  {item.image_url ? (
                    <img
                      src={item.image_url}
                      alt={item.name}
                      className="h-20 w-20 rounded-xl object-cover shrink-0 bg-stone-100"
                    />
                  ) : (
                    <div className="h-20 w-20 rounded-xl bg-stone-100 text-stone-400 flex items-center justify-center shrink-0">
                      <UtensilsCrossed className="h-6 w-6" />
                    </div>
                  )}

                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-stone-900 leading-snug">{item.name}</h3>
                        <span className="shrink-0 text-sm font-bold text-emerald-900">
                          {formatCurrency(item.price)}
                        </span>
                      </div>
                      {item.description && (
                        <p className="text-xs text-stone-500 line-clamp-2 mt-1">{item.description}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        {soldOut ? (
                          <span className="inline-flex items-center rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                            Sold Out (86)
                          </span>
                        ) : limited ? (
                          <span className="inline-flex items-center rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            Only {item.remaining_portions} left
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                            Available
                          </span>
                        )}
                        {item.is_combo && (
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                            <Sparkles className="h-2.5 w-2.5" /> Combo
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 flex justify-end">
                      <button
                        type="button"
                        disabled={soldOut}
                        onClick={() => {
                          if (mods.length > 0) {
                            setPickedMods([]);
                            setModPickerItem(item);
                          } else {
                            addSelection(item, []);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:bg-stone-200 disabled:text-stone-400"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {mods.length > 0 ? 'Customize' : 'Add'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Floating Table Selection Bar */}
      {totalItems > 0 && (
        <div className="fixed bottom-4 left-0 right-0 z-30 px-4">
          <div className="max-w-3xl mx-auto">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="w-full rounded-2xl bg-emerald-950 text-white px-5 py-3.5 shadow-xl flex items-center justify-between hover:bg-emerald-900 transition"
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-amber-300 text-emerald-950 font-bold text-xs">
                  {totalItems}
                </span>
                <div className="text-left">
                  <div className="text-sm font-bold">My Table Selection</div>
                  <div className="text-[11px] text-emerald-200">
                    {tableLabel ? `Table ${tableLabel} • ` : ''}Show to your server to place order
                  </div>
                </div>
              </div>
              <span className="text-base font-bold">{formatCurrency(selectionTotal)}</span>
            </button>
          </div>
        </div>
      )}

      {/* Modifier Picker Modal */}
      {modPickerItem && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b">
              <div>
                <h3 className="text-base font-bold text-stone-900">{modPickerItem.name}</h3>
                <p className="text-xs text-stone-500">Base price: {formatCurrency(modPickerItem.price)}</p>
              </div>
              <button type="button" onClick={() => setModPickerItem(null)} className="p-1.5 rounded-lg hover:bg-stone-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="py-4 space-y-2 max-h-64 overflow-y-auto">
              {(modPickerItem.modifiers || []).map((mod, idx) => {
                const checked = pickedMods.some((m) => m.name === mod.name);
                return (
                  <label
                    key={`${mod.name}-${idx}`}
                    className="flex items-center justify-between rounded-xl border border-stone-200 px-3 py-2.5 cursor-pointer hover:bg-stone-50"
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setPickedMods((prev) =>
                            checked ? prev.filter((m) => m.name !== mod.name) : [...prev, mod]
                          );
                        }}
                        className="rounded border-stone-300 text-emerald-900"
                      />
                      <span className="text-sm font-medium text-stone-800">{mod.name}</span>
                    </div>
                    <span className="text-xs font-semibold text-emerald-800">
                      +{formatCurrency(mod.price || 0)}
                    </span>
                  </label>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                addSelection(modPickerItem, pickedMods);
                setModPickerItem(null);
              }}
              className="w-full rounded-xl bg-emerald-900 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"
            >
              Add to Selection
            </button>
          </div>
        </div>
      )}

      {/* My Table Selection Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-5 w-5 text-emerald-900" />
                <h3 className="text-base font-bold text-stone-900">
                  My Table Selection {tableLabel ? `(Table ${tableLabel})` : ''}
                </h3>
              </div>
              <button type="button" onClick={() => setDrawerOpen(false)} className="p-1.5 rounded-lg hover:bg-stone-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="py-4 space-y-3 max-h-80 overflow-y-auto">
              {selection.map((s) => {
                const modSum = s.modifiers.reduce((m, x) => m + Number(x.price || 0), 0);
                const lineTotal = (Number(s.item.price) + modSum) * s.qty;
                return (
                  <div key={s.key} className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 p-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-stone-900">{s.item.name}</div>
                      {s.modifiers.length > 0 && (
                        <div className="text-[11px] text-stone-500">
                          + {s.modifiers.map((m) => m.name).join(', ')}
                        </div>
                      )}
                      <div className="text-xs font-bold text-emerald-900 mt-0.5">{formatCurrency(lineTotal)}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateQty(s.key, -1)}
                        className="h-7 w-7 rounded-lg border border-stone-200 flex items-center justify-center hover:bg-stone-100"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="text-sm font-bold w-5 text-center">{s.qty}</span>
                      <button
                        type="button"
                        onClick={() => updateQty(s.key, 1)}
                        className="h-7 w-7 rounded-lg border border-stone-200 flex items-center justify-center hover:bg-stone-100"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="pt-3 border-t flex items-center justify-between">
              <span className="text-sm font-medium text-stone-600">Estimated Total</span>
              <span className="text-lg font-bold text-emerald-950">{formatCurrency(selectionTotal)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

(PublicMenuPage as any).layout = (page: React.ReactNode) => page;
