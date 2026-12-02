import type { CartItem } from '@/types';

const CARTS_STORAGE_KEY = 'maaldhis_pos_carts_v1';

export function filterCartForStore(cart: CartItem[], storeId?: string | null): CartItem[] {
  if (!storeId) return [];
  return (cart || []).filter(c => !c?.item?.store_id || c.item.store_id === storeId);
}

export function readAllStoreCarts(): Record<string, CartItem[]> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(CARTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function loadStoreCart(storeId?: string | null): CartItem[] {
  if (!storeId) return [];
  const all = readAllStoreCarts();
  return filterCartForStore(Array.isArray(all[storeId]) ? all[storeId] : [], storeId);
}

export function saveStoreCart(storeId: string | undefined | null, cart: CartItem[]): Record<string, CartItem[]> {
  const all = readAllStoreCarts();
  if (!storeId) return all;
  const scoped = filterCartForStore(cart, storeId);
  const next = { ...all, [storeId]: scoped };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(CARTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function clearAllStoreCarts(): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(CARTS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

