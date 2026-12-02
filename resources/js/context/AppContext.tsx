import React, { createContext, useContext, useState, useCallback, useEffect, ReactNode, useRef } from 'react';
import { router } from '@inertiajs/react';
import { toast } from 'sonner';
import { filterCartForStore, loadStoreCart, saveStoreCart, clearAllStoreCarts } from '@/lib/pos-cart-isolation';
import { api as apiClient, csrfFetch, isAuthGuestPath } from '@/api';
import { normalizeEmail } from '@/lib/validation';
import { extractPharmacyInvoiceNumber } from '@/lib/accounting';
import type { User as SupabaseUser, Session } from '@/api';
import type { Store, Item, DentalItem, Customer, Supplier, Expense, Sale, SaleItem, CustomerDebt, CashSession, CashMovement, Payment, PaymentSplit, Return, StockTransfer, CartItem, StaffAccount, Category, Purchase, PurchaseItem } from '@/types';
import type { PharmacyMedicine, PharmacyUnit, PharmacyBatch, PharmacySale, PharmacySaleItem } from '@/lib/pharmacy';
import { getDeviceId } from '@/lib/device';
import { proactivelyCacheStore } from '@/lib/offline/syncManager';
import { cacheRecord, enqueueSyncItem } from '@/lib/offline/indexedDb';

export function getCsrfToken(): string {
  if (typeof document === 'undefined') return '';
  const name = 'XSRF-TOKEN=';
  const parts = document.cookie ? document.cookie.split(';') : [];
  for (let i = 0; i < parts.length; i++) {
    const trimmed = parts[i].trim();
    if (trimmed.startsWith(name)) {
      const raw = trimmed.substring(name.length);
      try {
        return decodeURIComponent(raw);
      } catch (_) {
        return raw;
      }
    }
  }
  return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
}

export interface AccountTransfer {
  id: string;
  store_id: string;
  from_account_id: string;
  to_account_id: string;
  amount: number;
  reference: string;
  notes: string;
  employee_user_id: string;
  employee_name: string;
  created_at: string;
}

interface Profile {
  id: string;
  email: string;
  full_name: string;
  phone: string;
}

interface LicenseInfo {
  status: string;
  expiry_date?: string;
  plan_name?: string;
  max_users?: number;
  max_devices?: number;
  max_stores?: number;
  days_remaining?: number;
  features?: Record<string, boolean>;
}

interface StoreFeatures {
  [key: string]: boolean;
}

interface AppState {
  session: Session | null;
  profile: Profile | null;
  currentStore: Store | null;
  stores: Store[];
  isAuthenticated: boolean;
  loading: boolean;
  items: Item[];
  customers: Customer[];
  suppliers: Supplier[];
  expenses: Expense[];
  sales: Sale[];
  saleItems: SaleItem[];
  customerDebts: CustomerDebt[];
  cashSessions: CashSession[];
  cashMovements: CashMovement[];
  payments: Payment[];
  returns: Return[];
  stockTransfers: StockTransfer[];
  cart: CartItem[];
  cartsByStore: Record<string, CartItem[]>;
  staffAccounts: StaffAccount[];
  licenseStatus: LicenseInfo | null;
  storeFeatures: StoreFeatures;
  categories: Category[];
  purchases: Purchase[];
  purchaseItems: PurchaseItem[];
  accountTransfers: AccountTransfer[];
  pharmacyMedicines: PharmacyMedicine[];
  pharmacyUnits: PharmacyUnit[];
  pharmacyBatches: PharmacyBatch[];
  pharmacySales: PharmacySale[];
  pharmacySaleItems: PharmacySaleItem[];
  dentalItems: DentalItem[];
}

interface AppContextType extends Omit<AppState, 'session'> {
  storeFeatures: StoreFeatures;
  user: {
    id: string;
    email: string;
    full_name: string;
    phone: string;
    created_at: string;
    role?: string;
    assigned_store_id?: string | null;
  } | null;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  signup: (email: string, password: string, name: string, phone: string) => Promise<{ success: boolean; error?: string }>;
  resetPassword: (email: string) => Promise<boolean>;
  setCurrentStore: (store: Store) => void;
  addItem: (item: Omit<Item, 'id' | 'created_at'>) => Promise<void>;
  addItemsBulk: (items: Omit<Item, 'id' | 'created_at'>[]) => Promise<void>;
  updateItem: (id: string, updates: Partial<Item>) => Promise<void>;
  deleteItem: (id: string) => Promise<void>;
  addCustomer: (customer: Omit<Customer, 'id' | 'created_at'>) => Promise<void>;
  updateCustomer: (id: string, updates: Partial<Customer>) => Promise<void>;
  addSupplier: (supplier: Omit<Supplier, 'id' | 'created_at'>) => Promise<void>;
  addExpense: (expense: Omit<Expense, 'id' | 'created_at'>) => Promise<void>;
  refundExpense: (id: string, reason: string, refundAmount?: number, paymentAccountId?: string) => Promise<boolean>;
  updateExpense: (id: string, updates: Partial<Expense>) => Promise<boolean>;
  deleteExpense: (id: string) => Promise<boolean>;
  addToCart: (item: Item, qty: number, unitType?: 'retail' | 'wholesale') => void;
  removeFromCart: (itemId: string) => void;
  updateCartQuantity: (itemId: string, newQty: number) => void;
  updateCartUnit: (itemId: string, unitType: 'retail' | 'wholesale') => void;
  updateCartPrice: (itemId: string, newPrice: number) => void;
  clearCart: () => void;
  completeSale: (saleType: 'cash' | 'credit' | 'mixed', customerId: string | null, paidAmount: number, paymentAccountId: string | null, paymentMethod?: string, paymentSplits?: PaymentSplit[], options?: { allowBelowCost?: boolean; idempotencyKey?: string }) => Promise<Sale | null>;
  recordPayment: (payment: Omit<Payment, 'id' | 'created_at'>, specificDebtId?: string) => Promise<void>;
  recordReturn: (saleId: string, items: { item_id: string; sale_item_id: string; quantity: number; amount: number }[], refundMethod: string, paymentAccountId?: string) => Promise<void>;
  addStore: (store: Omit<Store, 'id' | 'created_at'>) => Promise<Store | null>;
  deleteStore: (id: string) => Promise<boolean>;
  updateStore: (id: string, updates: Partial<Store>) => Promise<void>;
  addCashMovement: (movement: Omit<CashMovement, 'id' | 'created_at'>) => Promise<void>;
  addStaffAccount: (staff: Omit<StaffAccount, 'id' | 'created_at'> & { password?: string }) => Promise<void>;
  deleteStaffAccount: (id: string) => Promise<void>;
  updateStaffAccount: (id: string, updates: Partial<StaffAccount> & { password?: string }) => Promise<void>;
  updateProfile: (updates: { full_name?: string; phone?: string }) => Promise<boolean>;
  changePassword: (newPassword: string) => Promise<boolean>;
  recordTransfer: (transfer: Omit<AccountTransfer, 'id' | 'created_at' | 'employee_user_id' | 'employee_name' | 'reference'>) => Promise<void>;
  refreshData: () => Promise<void>;
  isLicenseActive: boolean;
  currency: string;
  formatCurrency: (amount: number | string) => string;
  addCategory: (category: Omit<Category, 'id' | 'created_at'>) => Promise<Category | null>;
  updateCategory: (id: string, updates: Partial<Category>) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  recordPurchase: (purchase: any) => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const isServiceItem = (item?: Partial<Item> | null): boolean =>
  item?.type === 'service' || Boolean(item?.is_service);

export const normalizeStore = (st: any): Store => {
  if (!st) return st;
  const isDental = st.business_type === 'dental_clinic';
  const isPharmacy = st.business_type === 'pharmacy' || (!isDental && (Boolean(st.has_pharmacy_module) || /pharmacy|dispensary/i.test(st.store_name || '')));
  if (isPharmacy && st.business_type !== 'pharmacy') {
    return { ...st, business_type: 'pharmacy', has_pharmacy_module: true };
  }
  return st;
};

function readInitialInertiaPageData(): any {
  if (typeof document === 'undefined') return null;
  try {
    const appEl = document.getElementById('app');
    const attrData = appEl?.getAttribute('data-page');
    if (attrData) {
      return JSON.parse(attrData);
    }
    const scriptEl = document.querySelector('script[data-page="app"]');
    if (scriptEl?.textContent) {
      return JSON.parse(scriptEl.textContent);
    }
  } catch (_) {}
  return null;
}

function getInitialInertiaContext(): {
  session: Session | null;
  profile: Profile | null;
  stores: Store[];
  currentStore: Store | null;
  isAuthenticated: boolean;
  hasInitialStores: boolean;
} {
  if (typeof document === 'undefined') {
    return { session: null, profile: null, stores: [], currentStore: null, isAuthenticated: false, hasInitialStores: false };
  }
  try {
    if (isAuthGuestPath()) {
      return { session: null, profile: null, stores: [], currentStore: null, isAuthenticated: false, hasInitialStores: false };
    }
    const parsed = readInitialInertiaPageData();
    if (!parsed) {
      return { session: null, profile: null, stores: [], currentStore: null, isAuthenticated: false, hasInitialStores: false };
    }
    const user = parsed?.props?.auth?.user;
    if (!user || !user.id) {
      const isOfflineMode = typeof navigator !== 'undefined' && !navigator.onLine;
      const isOfflineFallback = Boolean(parsed?.props?.isOfflineFallback);
      if ((isOfflineMode || isOfflineFallback) && typeof localStorage !== 'undefined') {
        try {
          const cachedUserStr = localStorage.getItem('cached_auth_user');
          const cachedStoresStr = localStorage.getItem('cached_stores');
          if (cachedUserStr) {
            const cachedUser = JSON.parse(cachedUserStr);
            const rawCachedStores = cachedStoresStr ? JSON.parse(cachedStoresStr) : [];
            const cachedStores = rawCachedStores.map(normalizeStore);
            const savedStoreId = localStorage.getItem('currentStoreId');
            const currentStore = cachedStores.find((s: any) => s.id === savedStoreId) || cachedStores[0] || null;
            return {
              session: { access_token: 'session', user: cachedUser },
              profile: {
                id: cachedUser.id,
                email: cachedUser.email || '',
                full_name: cachedUser.full_name || cachedUser.name || '',
                phone: cachedUser.phone || '',
              },
              stores: cachedStores,
              currentStore,
              isAuthenticated: true,
              hasInitialStores: cachedStores.length > 0,
            };
          }
        } catch (_) {}
      }
      return { session: null, profile: null, stores: [], currentStore: null, isAuthenticated: false, hasInitialStores: false };
    }
    const session: Session = { access_token: 'session', user };
    const profile: Profile = {
      id: user.id,
      email: user.email || '',
      full_name: user.full_name || user.name || '',
      phone: user.phone || '',
    };
    const rawStores = parsed?.props?.initialStores;
    const hasInitialStores = Array.isArray(rawStores);
    const stores: Store[] = hasInitialStores ? (rawStores as any[]).map(normalizeStore) : [];
    const serverActiveStoreId = parsed?.props?.activeStore?.id || null;
    const savedStoreId = typeof localStorage !== 'undefined' ? localStorage.getItem('currentStoreId') : null;
    const lastUserStoreId = typeof localStorage !== 'undefined' ? localStorage.getItem(`lastActiveStoreId:${user.id}`) : null;
    const preferredStoreId = (user.role !== 'owner' && user.assigned_store_id)
      ? user.assigned_store_id
      : (savedStoreId || serverActiveStoreId || lastUserStoreId);
    const currentStore = stores.find(s => s.id === preferredStoreId) || stores.find(s => s.id === savedStoreId) || stores[0] || null;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('cached_auth_user', JSON.stringify(user));
        if (hasInitialStores) {
          localStorage.setItem('cached_stores', JSON.stringify(stores));
        }
        if (currentStore) {
          localStorage.setItem('currentStoreId', currentStore.id);
          try {
            document.cookie = `active_store_id=${currentStore.id}; path=/; max-age=31536000; SameSite=Lax`;
          } catch (_) {}
        }
      } catch (_) {}
    }
    return {
      session,
      profile,
      stores,
      currentStore,
      isAuthenticated: true,
      hasInitialStores,
    };
  } catch (e) {
    return { session: null, profile: null, stores: [], currentStore: null, isAuthenticated: false, hasInitialStores: false };
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  // Action mutexes to prevent concurrent double submissions
  const isCompletingSaleRef = useRef(false);
  const isRecordingPaymentRef = useRef(false);
  const isRecordingPurchaseRef = useRef(false);
  const isRecordingTransferRef = useRef(false);
  const isRecordingReturnRef = useRef(false);
  const isAddingExpenseRef = useRef(false);
  const activeStoreLoadRef = useRef<string | null>(null);
  const currentProfileIdRef = useRef<string | null>(null);
  const storesCountRef = useRef<number>(0);

  const [state, setState] = useState<AppState>(() => {
    const init = getInitialInertiaContext();
    const initialCart = init.currentStore ? loadStoreCart(init.currentStore.id) : [];
    return {
      session: init.session,
      profile: init.profile,
      currentStore: init.currentStore,
      stores: init.stores,
      isAuthenticated: init.isAuthenticated,
      loading: !(init.isAuthenticated && init.hasInitialStores),
      items: [],
      customers: [],
      suppliers: [],
      expenses: [],
      sales: [],
      saleItems: [],
      customerDebts: [],
      cashSessions: [],
      cashMovements: [],
      payments: [],
      returns: [],
      stockTransfers: [],
      cart: initialCart,
      cartsByStore: init.currentStore ? { [init.currentStore.id]: initialCart } : {},
      staffAccounts: [],
      licenseStatus: null,
      storeFeatures: {},
      categories: [],
      purchases: [],
      purchaseItems: [],
      accountTransfers: [],
      pharmacyMedicines: [],
      pharmacyUnits: [],
      pharmacyBatches: [],
      pharmacySales: [],
      pharmacySaleItems: [],
      dentalItems: [],
    };
  });

  const currency = '$';
  const formatCurrency = useCallback((amount: number | string) => {
    const num = typeof amount === 'string' ? parseFloat(amount) : amount;
    const validNum = isNaN(num) ? 0 : num;
    return `${currency} ${validNum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }, [currency]);

  // Derived: is the license active and not expired?
  // Requirement 2: A license MUST be strictly 'active' whenever expiry_date >= now() (days_left >= 0) and status != 'suspended'.
  const isLicenseActive = (() => {
    const ls = state.licenseStatus as any;
    if (!ls) return true; // No license loaded yet = allow
    if (typeof ls === 'string') {
      return ls !== 'suspended' && ls !== 'canceled' && ls !== 'cancelled' && ls !== 'expired';
    }
    const rawStatus = String(ls.status || '').toLowerCase();
    if (rawStatus === 'none' || rawStatus === 'expired' || rawStatus === 'inactive') return false;
    if (rawStatus === 'suspended' || rawStatus === 'canceled' || rawStatus === 'cancelled') {
      return false;
    }

    if (ls.expiry_date) {
      const clean = String(ls.expiry_date).split('T')[0].split(' ')[0];
      const parts = clean.split('-').map(Number);
      const expiryMs = parts.length === 3 && !parts.some(isNaN)
        ? new Date(parts[0], parts[1] - 1, parts[2]).getTime()
        : new Date(ls.expiry_date).getTime();
      if (!isNaN(expiryMs)) {
        const daysLeft = Math.ceil((expiryMs - Date.now()) / (1000 * 60 * 60 * 24));
        return daysLeft >= 0;
      }
    }

    if (ls.days_remaining !== undefined) {
      return ls.days_remaining >= 0;
    }

    return rawStatus === 'active';
  })();

  // Load all data for a store
  const loadStoreData = useCallback(async (storeId: string) => {
    activeStoreLoadRef.current = storeId;
    try {
      const { data } = await apiClient.rpc('get_store_data', { _store_id: storeId });

      // Drop stale responses if the user already switched to another store
      if (activeStoreLoadRef.current && activeStoreLoadRef.current !== storeId) {
        return;
      }

      if (data) {
        let normalizedLicense: LicenseInfo | null = null;
        if (data.licenseStatus) {
          if (typeof data.licenseStatus === 'string') {
            normalizedLicense = { status: data.licenseStatus };
          } else {
            const rawLic = { ...(data.licenseStatus as any) };
            const rawStatus = String(rawLic.status || '').toLowerCase();
            if (rawLic.expiry_date) {
              const clean = String(rawLic.expiry_date).split('T')[0].split(' ')[0];
              const parts = clean.split('-').map(Number);
              const expiryMs = parts.length === 3 && !parts.some(isNaN)
                ? new Date(parts[0], parts[1] - 1, parts[2]).getTime()
                : new Date(rawLic.expiry_date).getTime();
              if (!isNaN(expiryMs)) {
                const daysLeft = Math.ceil((expiryMs - Date.now()) / (1000 * 60 * 60 * 24));
                rawLic.days_remaining = daysLeft === 0 ? 0 : daysLeft;
                rawLic.expiry_date = clean;
                if (rawStatus !== 'suspended' && rawStatus !== 'cancelled' && rawStatus !== 'canceled' && rawStatus !== 'none') {
                  rawLic.status = daysLeft >= 0 ? 'active' : 'expired';
                }
              }
            }
            normalizedLicense = rawLic as LicenseInfo;
          }
        }

        setState(prev => ({
          ...prev,
          items: (data.items || []) as unknown as Item[],
          customers: (data.customers || []) as unknown as Customer[],
          suppliers: (data.suppliers || []) as unknown as Supplier[],
          expenses: (data.expenses || []) as unknown as Expense[],
          sales: (data.sales || []) as unknown as Sale[],
          saleItems: (data.saleItems || []) as unknown as SaleItem[],
          customerDebts: (data.customerDebts || []) as unknown as CustomerDebt[],
          payments: (data.payments || []) as unknown as Payment[],
          returns: (data.returns || []) as unknown as Return[],
          staffAccounts: (data.staffAccounts || []) as unknown as StaffAccount[],
          stockTransfers: (data.stockTransfers || []) as unknown as StockTransfer[],
          categories: (data.categories || []) as unknown as Category[],
          purchases: (data.purchases || []) as unknown as Purchase[],
          purchaseItems: (data.purchaseItems || []) as unknown as PurchaseItem[],
          accountTransfers: (data.accountTransfers || []) as unknown as AccountTransfer[],
          pharmacyMedicines: (data.pharmacyMedicines || []) as unknown as PharmacyMedicine[],
          pharmacyUnits: (data.pharmacyUnits || []) as unknown as PharmacyUnit[],
          pharmacyBatches: (data.pharmacyBatches || []) as unknown as PharmacyBatch[],
          pharmacySales: (data.pharmacySales || []) as unknown as PharmacySale[],
          pharmacySaleItems: (data.pharmacySaleItems || []) as unknown as PharmacySaleItem[],
          dentalItems: (data.dentalItems || []) as unknown as DentalItem[],
          licenseStatus: normalizedLicense ?? prev.licenseStatus,
          storeFeatures: data.storeFeatures ? (data.storeFeatures as unknown as StoreFeatures) : prev.storeFeatures,
        }));

        if (typeof navigator !== 'undefined' && navigator.onLine) {
          proactivelyCacheStore(storeId).catch(() => {});
        }
      }
    } catch (e) {
      console.error('Failed to load store data:', e);
    }
  }, []);

  // Listen for network reconnection to refresh store state and proactive cache
  useEffect(() => {
    const handleNetChange = (e: any) => {
      const isOnline = e.detail?.isOnline ?? navigator.onLine;
      if (isOnline && state.currentStore?.id) {
        loadStoreData(state.currentStore.id);
        proactivelyCacheStore(state.currentStore.id).catch(() => {});
      }
    };
    window.addEventListener('network-status-changed', handleNetChange);
    return () => window.removeEventListener('network-status-changed', handleNetChange);
  }, [state.currentStore?.id, loadStoreData]);


  const loadUserData = useCallback(async (userId: string, session: Session, preloadedStores?: Store[]) => {
    try {
      // Use the user data directly from the session instead of querying the backend and retrying
      const user = session.user as any;
      const profile = {
        id: user.id,
        email: user.email,
        full_name: user.full_name || user.name || '',
        name: user.name || '',
      };

      const role = user.role || 'owner';
      const assignedStoreId = user.assigned_store_id;

      let storeList: Store[] = [];
      if (preloadedStores && preloadedStores.length > 0) {
        storeList = preloadedStores.map(normalizeStore);
      } else {
        let storesResponse;
        if (role === 'owner') {
          storesResponse = await apiClient.from('stores').select('*').eq('owner_user_id', userId);
        } else if (assignedStoreId) {
          storesResponse = await apiClient.from('stores').select('*').eq('id', assignedStoreId);
        } else {
          storesResponse = { data: [] };
        }
        storeList = ((storesResponse.data || []) as unknown as any[]).map(normalizeStore);
      }

      if (typeof localStorage !== 'undefined' && storeList.length > 0) {
        try {
          localStorage.setItem('cached_stores', JSON.stringify(storeList));
        } catch (_) {}
      }

      const savedStoreId = localStorage.getItem('currentStoreId');
      const serverActiveStoreId = readInitialInertiaPageData()?.props?.activeStore?.id || null;
      const lastUserStoreId = localStorage.getItem(`lastActiveStoreId:${userId}`);
      const preferredStoreId = (role !== 'owner' && assignedStoreId) ? assignedStoreId : (savedStoreId || serverActiveStoreId || lastUserStoreId);
      const currentStore = storeList.find(s => s.id === preferredStoreId) || storeList.find(s => s.id === savedStoreId) || storeList[0] || null;
      if (currentStore) {
        localStorage.setItem('currentStoreId', currentStore.id);
        try {
          document.cookie = `active_store_id=${currentStore.id}; path=/; max-age=31536000; SameSite=Lax`;
        } catch (_) {}
      }

      setState(prev => {
        const nextCart = currentStore ? loadStoreCart(currentStore.id) : [];
        return {
          ...prev,
          session,
          profile: profile as unknown as Profile,
          stores: storeList,
          currentStore,
          cart: nextCart,
          cartsByStore: currentStore ? { ...prev.cartsByStore, [currentStore.id]: nextCart } : prev.cartsByStore,
          isAuthenticated: true,
          loading: false,
        };
      });

      if (currentStore) {
        loadStoreData(currentStore.id);
      }
    } catch (err) {
      console.error('Error loading user data:', err);
      setState(prev => ({ ...prev, loading: false, isAuthenticated: true, session }));
    }
  }, [loadStoreData]);

  useEffect(() => {
    currentProfileIdRef.current = state.profile?.id ?? null;
    storesCountRef.current = state.stores.length;
  }, [state.profile?.id, state.stores.length]);

  // Auth state & Inertia page-prop synchronization listener
  useEffect(() => {
    const unlistenNavigate = router.on('navigate', (event) => {
      const page = event.detail?.page as any;
      const pageUrl = String(page?.url || window.location.pathname || '/').split('?')[0];
      if (pageUrl.startsWith('/admin') || isAuthGuestPath(pageUrl)) {
        return;
      }

      const pageAuthUser = page?.props?.auth?.user;
      if (pageAuthUser?.id) {
        const preloaded = Array.isArray(page?.props?.initialStores)
          ? (page.props.initialStores as any[]).map(normalizeStore)
          : [];
        const activeStoreId = page?.props?.activeStore?.id;
        if (activeStoreId && !localStorage.getItem('currentStoreId')) {
          localStorage.setItem('currentStoreId', String(activeStoreId));
        }

        const authChanged = currentProfileIdRef.current !== String(pageAuthUser.id);
        const storesMissing = storesCountRef.current === 0 && preloaded.length > 0;
        if (authChanged || storesMissing) {
          const nextSession: Session = { access_token: 'session', user: pageAuthUser };
          loadUserData(String(pageAuthUser.id), nextSession, preloaded.length > 0 ? preloaded : undefined);
        }
      }
    });

    const isAdminRoute = window.location.pathname.startsWith('/admin');
    if (isAdminRoute) {
      setState(prev => ({ ...prev, loading: false }));
      return () => unlistenNavigate();
    }

    const { data: { subscription } } = apiClient.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        setTimeout(() => {
          loadUserData(session.user.id, session);
        }, 0);
      } else {
        setState(prev => ({
          ...prev,
          session: null,
          profile: null,
          currentStore: null,
          stores: [],
          isAuthenticated: false,
          loading: false,
          items: [], customers: [], suppliers: [], expenses: [],
          sales: [], saleItems: [], customerDebts: [], payments: [],
          returns: [], stockTransfers: [], staffAccounts: [],
          licenseStatus: null,
          storeFeatures: {},
          categories: [],
          purchases: [],
          purchaseItems: [],
          pharmacyMedicines: [],
          pharmacyUnits: [],
          pharmacyBatches: [],
          pharmacySales: [],
          pharmacySaleItems: [],
          dentalItems: [],
        }));
      }
    });

    const init = getInitialInertiaContext();
    if (isAuthGuestPath()) {
      setState(prev => ({ ...prev, loading: false, isAuthenticated: false }));
    } else if (init.session && init.hasInitialStores) {
      if (init.currentStore) {
        loadStoreData(init.currentStore.id);
      }
    } else {
      apiClient.auth.getSession().then(({ data: { session } }) => {
        if (!session) {
          setState(prev => ({ ...prev, loading: false }));
        } else {
          loadUserData(session.user.id, session, init.stores);
        }
      });
    }

    return () => {
      unlistenNavigate();
      subscription.unsubscribe();
    };
  }, [loadUserData, loadStoreData]);

  const refreshData = useCallback(async () => {
    if (state.currentStore) {
      await loadStoreData(state.currentStore.id);
    }
  }, [state.currentStore, loadStoreData]);

  const login = useCallback(async (email: string, password: string) => {
    const { error } = await apiClient.auth.signInWithPassword({ email, password });
    return !error;
  }, []);

  const logout = useCallback(async () => {
    try {
      const userId = state.session?.user?.id;
      if (userId && typeof navigator !== 'undefined' && navigator.onLine) {
        const deviceId = getDeviceId();
        await apiClient
          .from('device_sessions')
          .update({ status: 'logged_out' } as any)
          .eq('user_id', userId)
          .eq('device_id', deviceId);
      }
    } catch (_) {
      // Never block sign-out if device session update fails
    }
    if (typeof localStorage !== 'undefined') {
      try {
        const uid = state.session?.user?.id;
        if (uid && state.currentStore?.id) {
          localStorage.setItem(`lastActiveStoreId:${uid}`, state.currentStore.id);
        }
        localStorage.removeItem('currentStoreId');
        localStorage.removeItem('cached_stores');
        localStorage.removeItem('cached_auth_user');
        clearAllStoreCarts();
      } catch (_) {}
    }
    if (typeof document !== 'undefined') {
      try {
        document.cookie = 'active_store_id=; path=/; max-age=0; SameSite=Lax';
      } catch (_) {}
    }
    await apiClient.auth.signOut();
  }, [state.session]);

  const signup = useCallback(async (email: string, password: string, name: string, phone: string) => {
    const { error } = await apiClient.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: name, phone },
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) return { success: false, error: error.message };
    return { success: true };
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const { error } = await apiClient.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    return !error;
  }, []);

  const setCurrentStore = useCallback(async (store: Store) => {
    const normalized = normalizeStore(store);
    localStorage.setItem('currentStoreId', normalized.id);
    const uid = state.session?.user?.id;
    if (uid) {
      try {
        localStorage.setItem(`lastActiveStoreId:${uid}`, normalized.id);
      } catch (_) {}
    }
    try {
      document.cookie = `active_store_id=${normalized.id}; path=/; max-age=31536000; SameSite=Lax`;
    } catch (_) {}
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      csrfFetch('/api/user/active-store', {
        method: 'POST',
        body: JSON.stringify({ store_id: normalized.id }),
      }).catch(() => {});
    }
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
      try {
        navigator.serviceWorker.controller.postMessage({
          type: 'SYNC_APP_STATE',
          activeStoreId: normalized.id,
        });
      } catch (_) {}
    }
    setState(prev => {
      const prevStoreId = prev.currentStore?.id;
      const savedMap = prevStoreId
        ? saveStoreCart(prevStoreId, prev.cart)
        : prev.cartsByStore;
      const nextCart = filterCartForStore(
        savedMap[normalized.id] ?? loadStoreCart(normalized.id),
        normalized.id
      );
      return {
        ...prev,
        currentStore: normalized,
        cart: nextCart,
        cartsByStore: { ...savedMap, [normalized.id]: nextCart },
        licenseStatus: null,
        storeFeatures: {},
      };
    });
    loadStoreData(normalized.id);
  }, [loadStoreData, state.session?.user?.id]);

  const addItem = useCallback(async (item: Omit<Item, 'id' | 'created_at'>) => {
    const { data, error } = await apiClient.from('items').insert(item as any).select().single();
    if (error) throw new Error(error.message || 'Failed to add item');
    if (data) {
      setState(prev => ({ ...prev, items: [...prev.items, data as unknown as Item] }));
    }
  }, []);

  const addItemsBulk = useCallback(async (newItems: Omit<Item, 'id' | 'created_at'>[]) => {
    const { data, error } = await apiClient.from('items').insert(newItems as any).select();
    if (error) throw new Error(error.message || 'Failed to add items bulk');
    if (data && Array.isArray(data)) {
      setState(prev => {
        const incomingById = new Map<string, Item>();
        for (const row of data as unknown as Item[]) {
          if (row?.id) incomingById.set(row.id, row);
        }
        const merged = prev.items.map(existing => incomingById.get(existing.id) || existing);
        const existingIds = new Set(prev.items.map(i => i.id));
        for (const row of data as unknown as Item[]) {
          if (row?.id && !existingIds.has(row.id)) {
            merged.push(row);
            existingIds.add(row.id);
          }
        }
        return { ...prev, items: merged };
      });
    }
    if (state.currentStore?.id && typeof navigator !== 'undefined' && navigator.onLine) {
      await loadStoreData(state.currentStore.id);
    }
  }, [state.currentStore?.id, loadStoreData]);


  const updateItem = useCallback(async (id: string, updates: Partial<Item>) => {
    const { error } = await apiClient.from('items').update(updates as any).eq('id', id);
    if (!error) {
      setState(prev => ({
        ...prev,
        items: prev.items.map(i => i.id === id ? { ...i, ...updates } : i),
      }));
    }
  }, []);

  const deleteItem = useCallback(async (id: string) => {
    const { error } = await apiClient.from('items').delete().eq('id', id);
    if (!error) {
      setState(prev => ({ ...prev, items: prev.items.filter(i => i.id !== id) }));
    }
  }, []);

  const addCategory = useCallback(async (category: Omit<Category, 'id' | 'created_at'>): Promise<Category | null> => {
    const { data, error } = await apiClient.from('categories').insert(category as any).select().single();
    if (!error && data) {
      const created = data as unknown as Category;
      setState(prev => ({ ...prev, categories: [...prev.categories, created] }));
      return created;
    }
    return null;
  }, []);

  const updateCategory = useCallback(async (id: string, updates: Partial<Category>) => {
    const { error } = await apiClient.from('categories').update(updates as any).eq('id', id);
    if (!error) {
      setState(prev => ({
        ...prev,
        categories: prev.categories.map(c => c.id === id ? { ...c, ...updates } : c),
      }));
    }
  }, []);

  const deleteCategory = useCallback(async (id: string) => {
    const { error } = await apiClient.from('categories').delete().eq('id', id);
    if (!error) {
      setState(prev => ({ ...prev, categories: prev.categories.filter(c => c.id !== id) }));
    }
  }, []);

  const addCustomer = useCallback(async (customer: Omit<Customer, 'id' | 'created_at'>) => {
    const { data, error } = await apiClient.from('customers').insert(customer as any).select().single();
    if (!error && data) {
      setState(prev => ({ ...prev, customers: [...prev.customers, data as unknown as Customer] }));
    }
  }, []);

  const updateCustomer = useCallback(async (id: string, updates: Partial<Customer>) => {
    const { error } = await apiClient.from('customers').update(updates as any).eq('id', id);
    if (!error) {
      setState(prev => ({
        ...prev,
        customers: prev.customers.map(c => c.id === id ? { ...c, ...updates } : c),
      }));
    }
  }, []);

  const addSupplier = useCallback(async (supplier: Omit<Supplier, 'id' | 'created_at'>) => {
    const { data, error } = await apiClient.from('suppliers').insert(supplier as any).select().single();
    if (!error && data) {
      setState(prev => ({ ...prev, suppliers: [...prev.suppliers, data as unknown as Supplier] }));
    }
  }, []);

  const deleteSupplier = useCallback(async (id: string) => {
    const { error } = await apiClient.from('suppliers').delete().eq('id', id);
    if (!error) {
      setState(prev => ({ ...prev, suppliers: prev.suppliers.filter(s => s.id !== id) }));
    }
  }, []);

  const addExpense = useCallback(async (expense: Omit<Expense, 'id' | 'created_at'>) => {
    if (isAddingExpenseRef.current) return;
    isAddingExpenseRef.current = true;
    try {
      const { data, error } = await apiClient.from('expenses').insert(expense as any).select().single();
      if (!error && data) {
        setState(prev => ({ ...prev, expenses: [data as unknown as Expense, ...prev.expenses] }));
      }
    } finally {
      setTimeout(() => { isAddingExpenseRef.current = false; }, 1000);
    }
  }, []);

  const refundExpense = useCallback(async (id: string, reason: string, refundAmount?: number, paymentAccountId?: string) => {
    try {
      const csrf = getCsrfToken();
      const res = await fetch('/api/rest/v1/refund-expense', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(csrf ? { 'X-XSRF-TOKEN': csrf } : {}),
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          expenseId: id,
          reason,
          refundAmount,
          paymentAccountId,
        }),
      });

      if (!res.ok) {
        if (res.status === 403) {
          const err = await res.json().catch(() => ({}));
          toast.error(err.message || err.error || 'Forbidden: Only Store Owners and Admins have permission to refund or reverse expenses.');
          return false;
        }
        // Fallback: Try updating via apiClient directly if custom endpoint failed
        const { data: fallbackData, error: fallbackError } = await apiClient
          .from('expenses')
          .update({
            status: 'reversed',
            refund_reason: reason,
            refund_amount: refundAmount,
            refunded_at: new Date().toISOString()
          } as any)
          .eq('id', id)
          .select()
          .single();

        if (fallbackError) {
          const err = await res.json().catch(() => ({}));
          toast.error(err.message || err.error || fallbackError.message || 'Failed to refund expense');
          return false;
        }

        setState(prev => ({
          ...prev,
          expenses: prev.expenses.map(e => e.id === id ? { ...e, ...(fallbackData as any), status: 'reversed' } : e),
        }));
        toast.success('Expense reversed and refunded successfully');
        if (state.currentStore?.id) {
          loadStoreData(state.currentStore.id).catch(console.warn);
        }
        return true;
      }

      const resData = await res.json().catch(() => ({}));
      const updatedExpense = resData.expense;

      setState(prev => ({
        ...prev,
        expenses: prev.expenses.map(e => e.id === id ? { ...e, ...updatedExpense, status: 'reversed' } : e),
      }));
      toast.success('Expense reversed and refunded successfully');

      if (state.currentStore?.id) {
        loadStoreData(state.currentStore.id).catch(console.warn);
      }
      return true;
    } catch (err: any) {
      toast.error(err?.message || 'Error processing expense refund');
      return false;
    } finally {
      window.dispatchEvent(new CustomEvent('action-complete'));
    }
  }, [state.currentStore, loadStoreData]);

  const updateExpense = useCallback(async (id: string, updates: Partial<Expense>) => {
    try {
      const csrf = getCsrfToken();
      const res = await fetch(`/api/rest/v1/expenses/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(csrf ? { 'X-XSRF-TOKEN': csrf } : {}),
        },
        credentials: 'same-origin',
        body: JSON.stringify(updates),
      });

      if (!res.ok) {
        if (res.status === 403) {
          const err = await res.json().catch(() => ({}));
          toast.error(err.message || err.error || 'Forbidden: Only Store Owners and Admins have permission to edit expenses.');
          return false;
        }
        // Fallback: Try updating via apiClient directly
        const { data: fallbackData, error: fallbackError } = await apiClient
          .from('expenses')
          .update(updates as any)
          .eq('id', id)
          .select()
          .single();

        if (fallbackError) {
          const err = await res.json().catch(() => ({}));
          toast.error(err.message || err.error || fallbackError.message || 'Failed to update expense');
          return false;
        }

        setState(prev => ({
          ...prev,
          expenses: prev.expenses.map(e => e.id === id ? { ...e, ...updates, ...(fallbackData as any || {}) } : e),
        }));
        toast.success('Expense updated successfully');
        if (state.currentStore?.id) {
          loadStoreData(state.currentStore.id).catch(console.warn);
        }
        return true;
      }

      const resData = await res.json().catch(() => ({}));
      const updatedExpense = resData.expense || { ...updates, id };

      setState(prev => ({
        ...prev,
        expenses: prev.expenses.map(e => e.id === id ? { ...e, ...updatedExpense } : e),
      }));
      toast.success('Expense updated successfully');

      if (state.currentStore?.id) {
        loadStoreData(state.currentStore.id).catch(console.warn);
      }
      return true;
    } catch (err: any) {
      toast.error(err?.message || 'Error updating expense');
      return false;
    } finally {
      window.dispatchEvent(new CustomEvent('action-complete'));
    }
  }, [state.currentStore, loadStoreData]);

  const deleteExpense = useCallback(async (id: string) => {
    try {
      const csrf = getCsrfToken();
      const res = await fetch(`/api/rest/v1/expenses/${id}`, {
        method: 'DELETE',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(csrf ? { 'X-XSRF-TOKEN': csrf } : {}),
        },
        credentials: 'same-origin',
      });

      if (!res.ok) {
        if (res.status === 403) {
          const err = await res.json().catch(() => ({}));
          toast.error(err.message || err.error || 'Forbidden: Only Store Owners and Admins have permission to delete expenses.');
          return false;
        }
        // Fallback: Try deleting via apiClient directly
        const { error: fallbackError } = await apiClient
          .from('expenses')
          .delete()
          .eq('id', id);

        if (fallbackError) {
          const err = await res.json().catch(() => ({}));
          toast.error(err.message || err.error || fallbackError.message || 'Failed to delete expense');
          return false;
        }
      }

      setState(prev => ({
        ...prev,
        expenses: prev.expenses.filter(e => e.id !== id),
      }));
      toast.success('Expense deleted successfully');

      if (state.currentStore?.id) {
        loadStoreData(state.currentStore.id).catch(console.warn);
      }
      return true;
    } catch (err: any) {
      toast.error(err?.message || 'Error deleting expense');
      return false;
    } finally {
      window.dispatchEvent(new CustomEvent('action-complete'));
    }
  }, [state.currentStore, loadStoreData]);

  const resolveTieredUnitPrice = (
    item: Item,
    qty: number,
    unitType: 'retail' | 'wholesale',
    factor: number
  ): { unitPrice: number; appliedBulkTier: number | null } => {
    const basePrice = unitType === 'wholesale' && item.wholesale_unit
      ? (item.wholesale_price !== null && item.wholesale_price !== undefined && Number(item.wholesale_price) > 0
          ? Number(item.wholesale_price)
          : Number(((Number(item.retail_price ?? item.sell_price) || 0) * factor).toFixed(2)))
      : Number(item.retail_price ?? item.sell_price ?? 0);

    const tiers = Array.isArray(item.bulk_pricing_tiers) ? item.bulk_pricing_tiers : [];
    const matching = tiers
      .filter(t => (t.unit_type || 'retail') === unitType && Number(t.min_qty) > 0 && qty >= Number(t.min_qty))
      .sort((a, b) => Number(b.min_qty) - Number(a.min_qty));

    if (matching.length > 0) {
      return {
        unitPrice: Number(matching[0].price),
        appliedBulkTier: Number(matching[0].min_qty),
      };
    }
    return { unitPrice: basePrice, appliedBulkTier: null };
  };

  // Cart operations (strictly isolated per store_id)
  const addToCart = useCallback((item: Item, qty: number, unitType?: 'retail' | 'wholesale') => {
    setState(prev => {
      const storeId = prev.currentStore?.id;
      if (storeId && item.store_id && item.store_id !== storeId) {
        toast.error('Cannot add an item from a different store to the current order.');
        return prev;
      }
      const scopedCart = storeId ? filterCartForStore(prev.cart, storeId) : prev.cart;
      const isGroceryMode = prev.currentStore?.business_type === 'grocery_bulk';
      const allowDecimals = isGroceryMode && Boolean(item.allow_decimal_qty);
      const existing = scopedCart.find(c => c.item.id === item.id);
      const canWholesale = Boolean(item.wholesale_unit) && Number(item.conversion_factor || 1) > 0;
      const activeUnitType: 'retail' | 'wholesale' = canWholesale
        ? (unitType || existing?.unit_type || 'retail')
        : 'retail';

      const factor = activeUnitType === 'wholesale' && item.wholesale_unit && Number(item.conversion_factor) > 0
        ? Number(item.conversion_factor)
        : 1;
      const unitName = activeUnitType === 'wholesale' && item.wholesale_unit
        ? item.wholesale_unit
        : (item.base_unit || 'Piece');

      const currentQty = existing ? Number(existing.quantity) : 0;
      const rawNextQty = currentQty + Number(qty);
      const nextQty = allowDecimals
        ? Number(Math.max(0.001, rawNextQty).toFixed(3))
        : Math.max(1, Math.round(rawNextQty));
      const baseQtyNeeded = Number((nextQty * factor).toFixed(3));

      if (!isServiceItem(item) && baseQtyNeeded > Number(item.quantity)) {
        toast.error(`Insufficient stock: requires ${baseQtyNeeded} ${item.base_unit || 'units'}, only ${item.quantity} ${item.base_unit || 'units'} available.`);
        return prev;
      }

      const unitChanged = Boolean(existing && unitType && unitType !== existing.unit_type);
      const { unitPrice: tieredPrice, appliedBulkTier } = resolveTieredUnitPrice(item, nextQty, activeUnitType, factor);
      const activeUnitPrice = existing?.manual_price && !unitChanged
        ? Number(existing.unit_price)
        : tieredPrice;
      const lineTotal = Number((nextQty * activeUnitPrice).toFixed(2));

      if (existing) {
        const nextCart = scopedCart.map(c => c.item.id === item.id
          ? {
              ...c,
              quantity: nextQty,
              unit_type: activeUnitType,
              unit_name: unitName,
              unit_price: activeUnitPrice,
              conversion_factor: factor,
              base_quantity: baseQtyNeeded,
              applied_bulk_tier: existing.manual_price && !unitChanged ? null : appliedBulkTier,
              manual_price: unitChanged ? false : existing.manual_price,
              line_total: lineTotal,
            }
          : c
        );
        return {
          ...prev,
          cart: nextCart,
          cartsByStore: saveStoreCart(storeId, nextCart),
        };
      }
      const nextCart = [
        ...scopedCart,
        {
          item,
          quantity: nextQty,
          unit_type: activeUnitType,
          unit_name: unitName,
          unit_price: activeUnitPrice,
          conversion_factor: factor,
          base_quantity: baseQtyNeeded,
          applied_bulk_tier: appliedBulkTier,
          manual_price: false,
          line_total: lineTotal,
        },
      ];
      return {
        ...prev,
        cart: nextCart,
        cartsByStore: saveStoreCart(storeId, nextCart),
      };
    });
  }, []);

  const removeFromCart = useCallback((itemId: string) => {
    setState(prev => {
      const existing = prev.cart.find(c => c.item.id === itemId);
      if (!existing) return prev;
      const step = prev.currentStore?.business_type === 'grocery_bulk' && existing.item.allow_decimal_qty
        ? (existing.quantity <= 1 && existing.quantity > 0.25 ? 0.25 : 1)
        : 1;
      const nextQty = Number((existing.quantity - step).toFixed(3));
      if (nextQty > 0) {
        const factor = existing.unit_type === 'wholesale' ? (Number(existing.conversion_factor || existing.item.conversion_factor) || 1) : 1;
        const unitPrice = Number(existing.unit_price ?? existing.item.sell_price ?? 0);
        const nextCart = prev.cart.map(c => c.item.id === itemId
          ? {
              ...c,
              quantity: nextQty,
              base_quantity: Number((nextQty * factor).toFixed(3)),
              line_total: Number((nextQty * unitPrice).toFixed(2)),
            }
          : c
        );
        return {
          ...prev,
          cart: nextCart,
          cartsByStore: saveStoreCart(prev.currentStore?.id, nextCart),
        };
      }
      const nextCart = prev.cart.filter(c => c.item.id !== itemId);
      return { ...prev, cart: nextCart, cartsByStore: saveStoreCart(prev.currentStore?.id, nextCart) };
    });
  }, []);

  const updateCartQuantity = useCallback((itemId: string, newQty: number) => {
    setState(prev => {
      const existing = prev.cart.find(c => c.item.id === itemId);
      if (!existing) return prev;
      if (isNaN(newQty) || newQty <= 0) {
        const nextCart = prev.cart.filter(c => c.item.id !== itemId);
        return { ...prev, cart: nextCart, cartsByStore: saveStoreCart(prev.currentStore?.id, nextCart) };
      }
      const isGroceryMode = prev.currentStore?.business_type === 'grocery_bulk';
      const allowDecimals = isGroceryMode && Boolean(existing.item.allow_decimal_qty);
      const normalizedQty = allowDecimals
        ? Number(Math.max(0.001, newQty).toFixed(3))
        : Math.max(1, Math.round(newQty));
      const factor = existing.unit_type === 'wholesale' ? (Number(existing.conversion_factor || existing.item.conversion_factor) || 1) : 1;
      const baseQtyNeeded = Number((normalizedQty * factor).toFixed(3));

      if (!isServiceItem(existing.item) && baseQtyNeeded > Number(existing.item.quantity)) {
        toast.error(`Insufficient stock: requires ${baseQtyNeeded} ${existing.item.base_unit || 'units'}, only ${existing.item.quantity} ${existing.item.base_unit || 'units'} available.`);
        return prev;
      }

      const { unitPrice: tieredPrice, appliedBulkTier } = resolveTieredUnitPrice(
        existing.item,
        normalizedQty,
        existing.unit_type === 'wholesale' ? 'wholesale' : 'retail',
        factor
      );
      const unitPrice = existing.manual_price ? Number(existing.unit_price ?? existing.item.sell_price ?? 0) : tieredPrice;
      const nextCart = prev.cart.map(c => c.item.id === itemId
        ? {
            ...c,
            quantity: normalizedQty,
            unit_price: unitPrice,
            applied_bulk_tier: existing.manual_price ? null : appliedBulkTier,
            base_quantity: baseQtyNeeded,
            line_total: Number((normalizedQty * unitPrice).toFixed(2)),
          }
        : c
      );
      return {
        ...prev,
        cart: nextCart,
        cartsByStore: saveStoreCart(prev.currentStore?.id, nextCart),
      };
    });
  }, []);

  const updateCartUnit = useCallback((itemId: string, unitType: 'retail' | 'wholesale') => {
    setState(prev => {
      const existing = prev.cart.find(c => c.item.id === itemId);
      if (!existing) return prev;
      const item = existing.item;
      const factor = unitType === 'wholesale' && item.wholesale_unit && Number(item.conversion_factor) > 0
        ? Number(item.conversion_factor)
        : 1;
      const unitName = unitType === 'wholesale' && item.wholesale_unit
        ? item.wholesale_unit
        : (item.base_unit || 'Piece');
      const { unitPrice, appliedBulkTier } = resolveTieredUnitPrice(item, existing.quantity, unitType, factor);

      const baseQtyNeeded = Number((existing.quantity * factor).toFixed(3));
      if (!isServiceItem(item) && baseQtyNeeded > Number(item.quantity)) {
        toast.error(`Insufficient stock for ${existing.quantity} ${unitName}: requires ${baseQtyNeeded} ${item.base_unit || 'units'}, only ${item.quantity} ${item.base_unit || 'units'} available.`);
        return prev;
      }

      const nextCart = prev.cart.map(c => c.item.id === itemId
        ? {
            ...c,
            unit_type: unitType,
            unit_name: unitName,
            unit_price: unitPrice,
            conversion_factor: factor,
            base_quantity: baseQtyNeeded,
            applied_bulk_tier: appliedBulkTier,
            manual_price: false,
            line_total: Number((c.quantity * unitPrice).toFixed(2)),
          }
        : c
      );
      return {
        ...prev,
        cart: nextCart,
        cartsByStore: saveStoreCart(prev.currentStore?.id, nextCart),
      };
    });
  }, []);

  const clearCart = useCallback(() => {
    setState(prev => ({
      ...prev,
      cart: [],
      cartsByStore: saveStoreCart(prev.currentStore?.id, []),
    }));
  }, []);

  const updateCartPrice = useCallback((itemId: string, newPrice: number) => {
    setState(prev => {
      const nextCart = prev.cart.map(c => c.item.id === itemId
        ? { ...c, unit_price: newPrice, manual_price: true, applied_bulk_tier: null, item: { ...c.item, sell_price: newPrice }, line_total: Number((c.quantity * newPrice).toFixed(2)) }
        : c
      );
      return {
        ...prev,
        cart: nextCart,
        cartsByStore: saveStoreCart(prev.currentStore?.id, nextCart),
      };
    });
  }, []);

  const completeSale = useCallback(async (saleType: 'cash' | 'credit' | 'mixed', customerId: string | null, paidAmount: number, paymentAccountId: string | null, paymentMethod?: string, paymentSplits?: PaymentSplit[], options?: { allowBelowCost?: boolean; idempotencyKey?: string }) => {
    if (isCompletingSaleRef.current) {
      console.warn("Sale completion already in progress, blocking duplicate execution");
      return null;
    }
    isCompletingSaleRef.current = true;

    try {
      const subtotal = state.cart.reduce((sum, c) => sum + c.line_total, 0);
      if (subtotal === 0) return null;

      // Backend constraint: Prevent checkout if any item's selling price is less than its cost price unless explicitly overridden
      if (!options?.allowBelowCost) {
        const invalidItem = state.cart.find(c => {
          const factor = c.unit_type === 'wholesale' ? (Number(c.conversion_factor || c.item.conversion_factor) || 1) : 1;
          const effectiveUnitPrice = Number(c.unit_price ?? c.item.sell_price ?? 0);
          const effectiveCostPrice = Number(c.item.cost_price || 0) * factor;
          return effectiveUnitPrice < effectiveCostPrice;
        });
        if (invalidItem) {
          throw new Error(`Transaction rejected: Selling price for ${invalidItem.item.name} is less than its cost price.`);
        }
      }

      const storeTaxRate = state.currentStore?.tax_enabled ? (state.currentStore.tax_rate || 0) : 0;
      const tax = subtotal * (storeTaxRate / 100);
      const total = subtotal + tax;

      const outstanding = Math.max(0, Math.round((total - paidAmount) * 100) / 100);
      const receiptNo = `RCP-${Date.now()}`;

      let userId = state.session?.user?.id || state.profile?.id || '';
      if (!userId) {
        try {
          const { data: userData } = await apiClient.auth.getUser();
          if (userData?.user?.id) {
            userId = userData.user.id;
          }
        } catch (e) { }
      }
      if (!userId) {
        throw new Error("User session not found. Please log in again to complete this sale.");
      }

      const storeId = state.currentStore?.id || '';
      if (!storeId) {
        throw new Error("No active store selected.");
      }

      const scopedCart = filterCartForStore(state.cart, storeId);
      if (scopedCart.length !== state.cart.length) {
        throw new Error("Cross-store items detected in cart. Cart has been isolated to the active store—please review and retry.");
      }

      const payloadItems = scopedCart.map(c => {
        const unitType: 'retail' | 'wholesale' = c.unit_type === 'wholesale' && c.item.wholesale_unit ? 'wholesale' : 'retail';
        return {
          item_id: c.item.id,
          quantity: Number(Number(c.quantity).toFixed(3)) || 1,
          unit_type: unitType,
          unit_name: c.unit_name || (unitType === 'wholesale' ? c.item.wholesale_unit : (c.item.base_unit || 'Piece')),
          unit_price: Number(c.unit_price ?? c.item.sell_price ?? 0),
        };
      });

      const hasWholesaleLine = payloadItems.some(i => i.unit_type === 'wholesale');
      const hasRetailLine = payloadItems.some(i => i.unit_type === 'retail');
      const pricingTier: 'retail' | 'wholesale' | 'mixed' =
        hasWholesaleLine && hasRetailLine ? 'mixed' : (hasWholesaleLine ? 'wholesale' : 'retail');

      const idemKey = options?.idempotencyKey || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
      const checkoutPayload = {
        store_id: storeId,
        receipt_no: receiptNo,
        idempotency_key: idemKey,
        allow_below_cost: Boolean(options?.allowBelowCost),
        customer_id: customerId || null,
        sale_type: saleType,
        pricing_tier: pricingTier,
        subtotal,
        discount: 0,
        tax,
        tax_rate: storeTaxRate,
        total,
        paid_amount: paidAmount,
        outstanding_amount: outstanding,
        payment_account_id: paymentAccountId || null,
        payment_method: paymentMethod || (saleType === 'cash' ? 'cash' : (outstanding > 0 ? 'partial_cash' : 'split_payment')),
        payment_splits: paymentSplits && paymentSplits.length > 0 ? paymentSplits : null,
        items: payloadItems,
      };

      const commitLocalOfflineSale = async (): Promise<Sale> => {
        const offlineSaleId = `offline_sale_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const nowIso = new Date().toISOString();
        const offlineSale: Sale = {
          id: offlineSaleId,
          store_id: storeId,
          receipt_no: receiptNo,
          customer_id: customerId || null,
          staff_user_id: userId,
          sale_type: saleType,
          pricing_tier: pricingTier,
          subtotal,
          discount: 0,
          tax,
          tax_rate: storeTaxRate,
          total,
          paid_amount: paidAmount,
          outstanding_amount: outstanding,
          status: 'completed',
          payment_account_id: paymentAccountId || null,
          payment_splits: paymentSplits && paymentSplits.length > 0 ? paymentSplits : null,
          sold_at: nowIso,
        };
        await enqueueSyncItem({
          store_id: storeId,
          table: 'sales',
          action: 'custom_post',
          url: '/api/rest/v1/complete-sale',
          method: 'POST',
          payload: checkoutPayload,
        });
        setState(prev => ({
          ...prev,
          cart: [],
          cartsByStore: saveStoreCart(storeId, []),
          sales: [offlineSale, ...prev.sales],
          items: prev.items.map(it => {
            const cartItem = scopedCart.find(ci => ci.item.id === it.id);
            if (cartItem && !isServiceItem(it)) {
              const factor = cartItem.unit_type === 'wholesale' ? (Number(cartItem.conversion_factor || cartItem.item.conversion_factor) || 1) : 1;
              const deductedBaseQty = Number((Number(cartItem.quantity) * factor).toFixed(3));
              return { ...it, quantity: Math.max(0, Number((Number(it.quantity) - deductedBaseQty).toFixed(3))) };
            }
            return it;
          }),
        }));
        toast.info('Offline mode: Sale queued and will sync automatically when online.');
        return offlineSale;
      };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return await commitLocalOfflineSale();
      }

      let res: Response;
      try {
        res = await fetch('/api/rest/v1/complete-sale', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            'X-Idempotency-Key': idemKey,
            'X-XSRF-TOKEN': getCsrfToken(),
          },
          body: JSON.stringify(checkoutPayload),
        });
      } catch (networkErr) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          return await commitLocalOfflineSale();
        }
        throw networkErr;
      }

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.sale) {
        throw new Error(json?.message || json?.error || 'Failed to complete sale.');
      }

      const sale = json.sale as Sale;
      const insertedSaleItems = Array.isArray(json.sale_items) ? (json.sale_items as SaleItem[]) : [];
      const insertedPayments = Array.isArray(json.payments) ? (json.payments as Payment[]) : [];
      const debtRecord = (json.debt || null) as CustomerDebt | null;

      setState(prev => ({
        ...prev,
        cart: [],
        cartsByStore: saveStoreCart(storeId, []),
        sales: [sale, ...prev.sales.filter(s => s.id !== sale.id)],
        saleItems: [...insertedSaleItems, ...prev.saleItems],
        payments: insertedPayments.length > 0 ? [...insertedPayments, ...prev.payments] : prev.payments,
        customerDebts: debtRecord ? [debtRecord, ...prev.customerDebts] : prev.customerDebts,
        items: prev.items.map(it => {
          const cartItem = state.cart.find(ci => ci.item.id === it.id);
          if (cartItem && !isServiceItem(it)) {
            const factor = cartItem.unit_type === 'wholesale' ? (Number(cartItem.conversion_factor || cartItem.item.conversion_factor) || 1) : 1;
            const deductedBaseQty = Number((Number(cartItem.quantity) * factor).toFixed(3));
            return { ...it, quantity: Math.max(0, Number((Number(it.quantity) - deductedBaseQty).toFixed(3))) };
          }
          return it;
        })
      }));

      // Non-blocking background sync so checkout modal renders immediately
      loadStoreData(storeId).catch(e => console.warn("Background sync warning:", e));

      return sale;
    } finally {
      setTimeout(() => { isCompletingSaleRef.current = false; }, 1000);
    }
  }, [state.cart, state.currentStore, state.session, state.profile, state.customers, loadStoreData]);

  const recordPayment = useCallback(async (payment: Omit<Payment, 'id' | 'created_at'>, specificDebtId?: string) => {
    if (isRecordingPaymentRef.current) {
      console.warn("Payment recording already in progress, blocking duplicate execution");
      return;
    }
    isRecordingPaymentRef.current = true;

    try {
      const { error } = await apiClient.from('payments').insert(payment as any);
      if (error) {
        console.error("Payment insert failed:", error);
        alert("Error recording payment: " + (error.message || String(error)));
        return;
      }

      if (payment.customer_id && payment.direction === 'in') {
        let debtsToProcess: any[] = [];
        if (specificDebtId) {
          const { data: specificDebt } = await apiClient
            .from('customer_debts')
            .select('*')
            .eq('id', specificDebtId)
            .single();
          if (specificDebt) {
            debtsToProcess = [specificDebt];
          }
        }

        if (debtsToProcess.length === 0) {
          const { data: debts } = await apiClient
            .from('customer_debts')
            .select('*')
            .eq('store_id', payment.store_id)
            .eq('customer_id', payment.customer_id)
            .neq('status', 'paid')
            .order('created_at', { ascending: true });
          debtsToProcess = debts || [];
        }

        let remaining = Number(payment.amount);
        for (const debt of debtsToProcess) {
          if (remaining <= 0) break;
          const currentBal = Number(debt.balance_amount || 0);
          const deduction = Math.min(remaining, currentBal);
          const newBalance = Math.max(0, Math.round((currentBal - deduction) * 100) / 100);

          await apiClient.from('customer_debts').update({
            balance_amount: newBalance,
            status: newBalance === 0 ? 'paid' : 'partial',
          } as any).eq('id', debt.id);

          if (debt.sale_id) {
            const { data: currentSale } = await apiClient
              .from('sales')
              .select('*')
              .eq('id', debt.sale_id)
              .single();

            if (currentSale) {
              const currentOut = Number(currentSale.outstanding_amount || 0);
              const currentPaid = Number(currentSale.paid_amount || 0);
              const newOutstanding = Math.max(0, Math.round((currentOut - deduction) * 100) / 100);
              const newPaid = Math.round((currentPaid + deduction) * 100) / 100;

              await apiClient.from('sales').update({
                outstanding_amount: newOutstanding,
                paid_amount: newPaid,
              } as any).eq('id', debt.sale_id);
            }
          } else {
            const invoiceNo = extractPharmacyInvoiceNumber(debt.notes);
            if (invoiceNo && debt.store_id) {
              const { data: pharmSale } = await apiClient
                .from('pharmacy_sales')
                .select('*')
                .eq('store_id', debt.store_id)
                .eq('invoice_number', invoiceNo)
                .single();

              if (pharmSale) {
                const netAmount = Number(pharmSale.net_amount || 0);
                const currentPaid = Number(pharmSale.paid_amount || 0);
                const currentBalance =
                  pharmSale.balance_amount !== undefined && pharmSale.balance_amount !== null
                    ? Number(pharmSale.balance_amount)
                    : Math.max(0, netAmount - currentPaid);
                const rawPaid = Math.round((currentPaid + deduction) * 100) / 100;
                const newPaid = netAmount > 0 ? Math.min(netAmount, rawPaid) : rawPaid;
                const newBalance = Math.max(0, Math.round((currentBalance - deduction) * 100) / 100);
                const newPaymentStatus = newBalance <= 0.01 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';

                await apiClient.from('pharmacy_sales').update({
                  paid_amount: newPaid,
                  balance_amount: newBalance,
                  payment_status: newPaymentStatus,
                } as any).eq('id', pharmSale.id);
              }
            }
          }

          remaining -= deduction;
        }
      }
      if (state.currentStore) await loadStoreData(state.currentStore.id);
    } finally {
      setTimeout(() => { isRecordingPaymentRef.current = false; }, 1000);
    }
  }, [state.currentStore, loadStoreData]);

  const getCsrfToken = () => {
    const name = 'XSRF-TOKEN=';
    const decodedCookie = decodeURIComponent(document.cookie);
    const ca = decodedCookie.split(';');
    for (let i = 0; i < ca.length; i++) {
      let c = ca[i];
      while (c.charAt(0) == ' ') { c = c.substring(1); }
      if (c.indexOf(name) == 0) return c.substring(name.length, c.length);
    }
    return '';
  };

  const recordTransfer = useCallback(async (transfer: Omit<AccountTransfer, 'id' | 'created_at' | 'employee_user_id' | 'employee_name' | 'reference'>) => {
    if (isRecordingTransferRef.current) {
      console.warn("Transfer recording already in progress, blocking duplicate execution");
      return;
    }
    isRecordingTransferRef.current = true;

    const storeId = state.currentStore?.id || '';
    const isBrowserOffline = typeof navigator !== 'undefined' && !navigator.onLine;

    if (isBrowserOffline) {
      try {
        const localId = `transfer_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const localRecord = {
          id: localId,
          store_id: storeId,
          ...transfer,
          created_at: new Date().toISOString(),
        };
        await cacheRecord('account_transfers', localRecord);
        await enqueueSyncItem({
          store_id: storeId,
          table: 'account_transfers',
          action: 'custom_post',
          url: '/api/rest/v1/process-transfer',
          method: 'POST',
          payload: { store_id: storeId, ...transfer },
        });
        await loadStoreData(storeId);
      } catch (e) {
        console.warn('Offline transfer save:', e);
      } finally {
        setTimeout(() => { isRecordingTransferRef.current = false; }, 1000);
      }
      return;
    }

    try {
      const res = await fetch('/api/rest/v1/process-transfer', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-XSRF-TOKEN': getCsrfToken()
        },
        body: JSON.stringify({
          store_id: storeId,
          ...transfer
        })
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || err.error || 'Failed to process transfer');
      }

      await loadStoreData(storeId);
    } catch (e: any) {
      const localId = `transfer_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const localRecord = {
        id: localId,
        store_id: storeId,
        ...transfer,
        created_at: new Date().toISOString(),
      };
      await cacheRecord('account_transfers', localRecord);
      await enqueueSyncItem({
        store_id: storeId,
        table: 'account_transfers',
        action: 'custom_post',
        url: '/api/rest/v1/process-transfer',
        method: 'POST',
        payload: { store_id: storeId, ...transfer },
      });
      await loadStoreData(storeId);
    } finally {
      setTimeout(() => { isRecordingTransferRef.current = false; }, 1000);
    }
  }, [state.currentStore, loadStoreData]);

  const recordReturn = useCallback(async (saleId: string, items: { item_id: string; sale_item_id: string; quantity: number; amount: number }[], refundMethod: string, paymentAccountId?: string) => {
    if (isRecordingReturnRef.current) {
      console.warn("Return recording already in progress, blocking duplicate execution");
      return;
    }
    isRecordingReturnRef.current = true;

    const storeId = state.currentStore?.id || '';
    const isBrowserOffline = typeof navigator !== 'undefined' && !navigator.onLine;

    if (isBrowserOffline) {
      try {
        const localId = `return_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const localRecord = {
          id: localId,
          store_id: storeId,
          sale_id: saleId,
          items,
          refund_method: refundMethod,
          created_at: new Date().toISOString(),
        };
        await cacheRecord('returns', localRecord);
        await enqueueSyncItem({
          store_id: storeId,
          table: 'returns',
          action: 'custom_post',
          url: '/api/rest/v1/process-return',
          method: 'POST',
          payload: { saleId, items, refundMethod, paymentAccountId, storeId },
        });
        if (state.currentStore) await loadStoreData(state.currentStore.id);
      } catch (e) {
        console.warn('Offline return save:', e);
      } finally {
        setTimeout(() => { isRecordingReturnRef.current = false; }, 1000);
      }
      return;
    }

    const idempotencyKey = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `ret_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    try {
      const res = await fetch('/api/rest/v1/process-return', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-Idempotency-Key': idempotencyKey,
          'X-XSRF-TOKEN': getCsrfToken()
        },
        body: JSON.stringify({
          saleId,
          items,
          refundMethod,
          paymentAccountId,
          storeId
        })
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || 'Failed to process return');
      }
    } catch (e: any) {
      const localId = `return_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const localRecord = {
        id: localId,
        store_id: storeId,
        sale_id: saleId,
        items,
        refund_method: refundMethod,
        created_at: new Date().toISOString(),
      };
      await cacheRecord('returns', localRecord);
      await enqueueSyncItem({
        store_id: storeId,
        table: 'returns',
        action: 'custom_post',
        url: '/api/rest/v1/process-return',
        method: 'POST',
        payload: { saleId, items, refundMethod, paymentAccountId, storeId },
      });
    } finally {
      isRecordingReturnRef.current = false;
    }

    if (state.currentStore) await loadStoreData(state.currentStore.id);
  }, [state.currentStore, loadStoreData]);

  const recordPurchase = useCallback(async (purchaseData: any) => {
    if (isRecordingPurchaseRef.current) {
      console.warn("Purchase recording already in progress, blocking duplicate execution");
      return;
    }
    isRecordingPurchaseRef.current = true;

    const isBrowserOffline = typeof navigator !== 'undefined' && !navigator.onLine;

    if (isBrowserOffline) {
      try {
        const localId = `purchase_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const localRecord = {
          id: localId,
          ...purchaseData,
          created_at: new Date().toISOString(),
        };
        await cacheRecord('purchases', localRecord);
        await enqueueSyncItem({
          store_id: purchaseData.store_id || state.currentStore?.id,
          table: 'purchases',
          action: 'custom_post',
          url: '/api/rest/v1/process-purchase',
          method: 'POST',
          payload: purchaseData,
        });
        if (state.currentStore) await loadStoreData(state.currentStore.id);
      } catch (e) {
        console.warn('Offline purchase save:', e);
      } finally {
        setTimeout(() => { isRecordingPurchaseRef.current = false; }, 1000);
      }
      return;
    }

    try {
      const res = await fetch('/api/rest/v1/process-purchase', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-XSRF-TOKEN': getCsrfToken()
        },
        body: JSON.stringify(purchaseData)
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || err.error || 'Failed to process purchase');
      }

      if (state.currentStore) await loadStoreData(state.currentStore.id);
    } catch (e: any) {
      const localId = `purchase_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const localRecord = {
        id: localId,
        ...purchaseData,
        created_at: new Date().toISOString(),
      };
      await cacheRecord('purchases', localRecord);
      await enqueueSyncItem({
        store_id: purchaseData.store_id || state.currentStore?.id,
        table: 'purchases',
        action: 'custom_post',
        url: '/api/rest/v1/process-purchase',
        method: 'POST',
        payload: purchaseData,
      });
      if (state.currentStore) await loadStoreData(state.currentStore.id);
    } finally {
      setTimeout(() => { isRecordingPurchaseRef.current = false; }, 1000);
    }
  }, [state.currentStore, loadStoreData]);

  const addStore = useCallback(async (store: Omit<Store, 'id' | 'created_at'>): Promise<Store | null> => {
    const userId = state.session?.user?.id;
    if (!userId) {
      console.error('addStore: No authenticated user');
      return null;
    }

    // Server-side check
    const { data: check } = await apiClient.rpc('check_store_creation_allowed', { _user_id: userId });
    const checkResult = check as any;
    if (checkResult && !checkResult.allowed) {
      throw new Error(checkResult.reason);
    }

    const storeWithOwner = { ...store, owner_user_id: userId };

    const { data, error } = await apiClient.from('stores').insert(storeWithOwner as any).select().single();
    if (error) {
      console.error('addStore error:', error);
      return null;
    }
    if (data) {
      const newStore = data as unknown as Store;
      const normalizedStore = normalizeStore(newStore);

      // Owner-level license linking for additional stores
      if (state.stores.length > 0) {
        const { data: inheritResult, error: inheritError } = await apiClient.rpc('inherit_owner_license', {
          _new_store_id: normalizedStore.id,
          _owner_id: userId,
        });

        if (inheritError) {
          console.error('License inheritance error:', inheritError);
          await apiClient.from('stores').delete().eq('id', normalizedStore.id);
          throw new Error('Failed to link new store to owner license. Store creation cancelled.');
        }

        const inheritPayload = inheritResult as { inherited?: boolean; reason?: string } | null;
        if (!inheritPayload?.inherited) {
          await apiClient.from('stores').delete().eq('id', normalizedStore.id);
          throw new Error(inheritPayload?.reason || 'Owner has no valid license context for additional stores.');
        }
      }

      localStorage.setItem('currentStoreId', normalizedStore.id);
      try {
        document.cookie = `active_store_id=${normalizedStore.id}; path=/; max-age=31536000; SameSite=Lax`;
      } catch (_) {}

      // Refresh license status for the new store
      let licenseStatus = state.licenseStatus;
      let storeFeatures = state.storeFeatures;
      try {
        const [{ data: licData }, { data: featData }] = await Promise.all([
          apiClient.rpc('check_store_license', { _store_id: normalizedStore.id }),
          apiClient.rpc('get_store_features', { _store_id: normalizedStore.id }),
        ]);
        if (licData && typeof licData === 'object') {
          licenseStatus = licData as unknown as LicenseInfo;
        }
        if (featData && typeof featData === 'object') {
          storeFeatures = featData as unknown as StoreFeatures;
        }
      } catch (e) {
        console.error('License refresh after store creation failed:', e);
      }

      setState(prev => {
        const nextStores = [...prev.stores, normalizedStore];
        try {
          localStorage.setItem('cached_stores', JSON.stringify(nextStores));
        } catch (_) {}
        return {
          ...prev,
          stores: nextStores,
          currentStore: normalizedStore,
          licenseStatus,
          storeFeatures,
        };
      });
      return normalizedStore;
    }
    return null;
  }, [state.session, state.stores]);

  const deleteStore = useCallback(async (id: string): Promise<boolean> => {
    const userId = state.session?.user?.id;
    if (!userId) return false;

    const storeToDelete = state.stores.find(s => s.id === id);
    if (!storeToDelete || storeToDelete.owner_user_id !== userId) {
      console.error('Cannot delete: not the owner');
      return false;
    }

    // Delete stock_transfer_items for transfers involving this store
    const { data: transfers } = await apiClient
      .from('stock_transfers')
      .select('id')
      .or(`source_store_id.eq.${id},destination_store_id.eq.${id}`);

    if (transfers && transfers.length > 0) {
      const transferIds = transfers.map(t => t.id);
      await apiClient.from('stock_transfer_items').delete().in('stock_transfer_id', transferIds);
      await apiClient.from('stock_transfers').delete().or(`source_store_id.eq.${id},destination_store_id.eq.${id}`);
    }

    const { data: salesData } = await apiClient.from('sales').select('id').eq('store_id', id);
    if (salesData && salesData.length > 0) {
      const saleIds = salesData.map(s => s.id);
      await apiClient.from('sale_items').delete().in('sale_id', saleIds);

      const { data: returnsData } = await apiClient.from('returns').select('id').eq('store_id', id);
      if (returnsData && returnsData.length > 0) {
        await apiClient.from('return_items').delete().in('return_id', returnsData.map(r => r.id));
      }
    }

    const directTables = [
      'cash_movements', 'customer_debts', 'payments', 'returns', 'sales',
      'expenses', 'items', 'customers', 'suppliers', 'staff_accounts',
      'payment_accounts', 'cash_sessions', 'licenses', 'subscriptions',
      'payment_integrations', 'support_tickets', 'payment_sessions',
      'license_extensions', 'license_extension_logs', 'platform_payments'
    ];

    for (const table of directTables) {
      await (apiClient.from(table as any).delete() as any).eq('store_id', id);
    }

    const { error } = await apiClient.from('stores').delete().eq('id', id);
    if (error) {
      console.error('deleteStore error:', error);
      return false;
    }

    setState(prev => {
      const newStores = prev.stores.filter(s => s.id !== id);
      const newCurrentStore = prev.currentStore?.id === id ? (newStores[0] || null) : prev.currentStore;
      if (newCurrentStore) {
        localStorage.setItem('currentStoreId', newCurrentStore.id);
      } else {
        localStorage.removeItem('currentStoreId');
      }
      return { ...prev, stores: newStores, currentStore: newCurrentStore };
    });
    return true;
  }, [state.session, state.stores]);

  const updateStore = useCallback(async (id: string, updates: Partial<Store>) => {
    const { error } = await apiClient.from('stores').update(updates as any).eq('id', id);
    if (!error) {
      setState(prev => {
        const nextStores = prev.stores.map(s => s.id === id ? { ...s, ...updates } : s);
        const nextCurrentStore = prev.currentStore?.id === id ? { ...prev.currentStore, ...updates } : prev.currentStore;
        if (typeof localStorage !== 'undefined') {
          try {
            localStorage.setItem('cached_stores', JSON.stringify(nextStores));
          } catch (_) {}
        }
        return {
          ...prev,
          stores: nextStores,
          currentStore: nextCurrentStore,
        };
      });
    }
  }, []);

  const addCashMovement = useCallback(async (movement: Omit<CashMovement, 'id' | 'created_at'>) => {
    await apiClient.from('cash_movements').insert(movement as any);
    if (state.currentStore) await loadStoreData(state.currentStore.id);
  }, [state.currentStore, loadStoreData]);

  const addStaffAccount = useCallback(async (staff: Omit<StaffAccount, 'id' | 'created_at'> & { password?: string }) => {
    const normalizedStaff = {
      ...staff,
      email: normalizeEmail(staff.email || ''),
    };
    const isBrowserOffline = typeof navigator !== 'undefined' && !navigator.onLine;

    if (isBrowserOffline) {
      const storeId = normalizedStaff.store_id || state.currentStore?.id || '';
      const localId = `staff_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const newStaff: StaffAccount = {
        id: localId,
        store_id: storeId,
        name: normalizedStaff.name,
        email: normalizedStaff.email,
        phone: normalizedStaff.phone || '',
        role: normalizedStaff.role || 'cashier',
        is_active: normalizedStaff.is_active ?? true,
        created_at: new Date().toISOString(),
      };

      await cacheRecord('staff_accounts', newStaff);
      await enqueueSyncItem({
        store_id: storeId,
        table: 'staff_accounts',
        action: 'custom_post',
        url: '/api/auth/v1/create-staff',
        method: 'POST',
        payload: normalizedStaff,
      });

      setState(prev => ({ ...prev, staffAccounts: [...prev.staffAccounts, newStaff] }));
      return;
    }

    // Check user limit server-side before adding
    if (normalizedStaff.store_id) {
      const { data: userCheck } = await apiClient.rpc('check_user_limit', { _store_id: normalizedStaff.store_id });
      const result = userCheck as any;
      if (result && !result.allowed) {
        throw new Error(result.reason);
      }
    }

    try {
      const res = await fetch('/api/auth/v1/create-staff', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-XSRF-TOKEN': getCsrfToken()
        },
        body: JSON.stringify(normalizedStaff)
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const firstValidationErr = err?.errors && typeof err.errors === 'object'
          ? Object.values(err.errors).flat().find(Boolean)
          : null;
        const serverErr: any = new Error(String(firstValidationErr || err.message || err.error || 'Failed to create staff account'));
        serverErr.isServerError = true;
        throw serverErr;
      }
      const { staff: newStaff } = await res.json();
      setState(prev => ({ ...prev, staffAccounts: [...prev.staffAccounts, newStaff as StaffAccount] }));
    } catch (networkErr: any) {
      // Never swallow 4xx/5xx HTTP validation/permission errors as offline queue items
      if (networkErr?.isServerError) {
        throw networkErr;
      }
      const storeId = normalizedStaff.store_id || state.currentStore?.id || '';
      const localId = `staff_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const newStaff: StaffAccount = {
        id: localId,
        store_id: storeId,
        name: normalizedStaff.name,
        email: normalizedStaff.email,
        phone: normalizedStaff.phone || '',
        role: normalizedStaff.role || 'cashier',
        is_active: normalizedStaff.is_active ?? true,
        created_at: new Date().toISOString(),
      };

      await cacheRecord('staff_accounts', newStaff);
      await enqueueSyncItem({
        store_id: storeId,
        table: 'staff_accounts',
        action: 'custom_post',
        url: '/api/auth/v1/create-staff',
        method: 'POST',
        payload: normalizedStaff,
      });

      setState(prev => ({ ...prev, staffAccounts: [...prev.staffAccounts, newStaff] }));
    }
  }, [state.currentStore?.id]);

  const updateProfile = useCallback(async (updates: { full_name?: string; phone?: string }) => {
    const userId = state.session?.user?.id;
    if (!userId) return false;
    const { error } = await apiClient.from('profiles').update(updates as any).eq('id', userId);
    if (!error) {
      setState(prev => ({
        ...prev,
        profile: prev.profile ? { ...prev.profile, ...updates } : prev.profile,
      }));
      return true;
    }
    return false;
  }, [state.session]);

  const changePassword = useCallback(async (newPassword: string) => {
    const { error } = await apiClient.auth.updateUser({ password: newPassword });
    return !error;
  }, []);

  const deleteStaffAccount = useCallback(async (id: string) => {
    const target = state.staffAccounts.find(s => s.id === id);
    const currentId = String(state.profile?.id || '').trim();
    const currentEmail = String(state.profile?.email || '').trim().toLowerCase();
    if (
      target &&
      ((currentId && (String(target.user_id || '').trim() === currentId || String(target.id || '').trim() === currentId)) ||
        (currentEmail && String(target.email || '').trim().toLowerCase() === currentEmail))
    ) {
      throw new Error('Forbidden: You cannot delete your own staff account.');
    }

    const { error } = await apiClient.from('staff_accounts').delete().eq('id', id);
    if (error) {
      throw new Error(error.message || 'Forbidden: You cannot delete your own staff account.');
    }
    setState(prev => ({ ...prev, staffAccounts: prev.staffAccounts.filter(s => s.id !== id) }));
  }, [state.staffAccounts, state.profile]);

  const updateStaffAccount = useCallback(async (id: string, updates: Partial<StaffAccount> & { password?: string }) => {
    const target = state.staffAccounts.find(s => s.id === id);
    const currentId = String(state.profile?.id || '').trim();
    const currentEmail = String(state.profile?.email || '').trim().toLowerCase();
    if (
      target &&
      ((currentId && (String(target.user_id || '').trim() === currentId || String(target.id || '').trim() === currentId)) ||
        (currentEmail && String(target.email || '').trim().toLowerCase() === currentEmail))
    ) {
      throw new Error('Forbidden: You cannot modify your own staff account or role.');
    }

    const { password, ...staffUpdates } = updates;
    const { error } = await apiClient.from('staff_accounts').update(staffUpdates as any).eq('id', id);
    if (error) {
      throw new Error(error.message || 'Forbidden: You cannot modify your own staff account or role.');
    }
    if (password) {
      await fetch('/api/auth/v1/update-staff-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-XSRF-TOKEN': getCsrfToken()
        },
        body: JSON.stringify({ staff_id: id, password })
      });
    }
    setState(prev => ({
      ...prev,
      staffAccounts: prev.staffAccounts.map(s => s.id === id ? { ...s, ...staffUpdates } : s),
    }));
  }, [state.staffAccounts, state.profile]);

  const user = state.profile ? {
    id: state.profile.id,
    email: state.profile.email,
    full_name: state.profile.full_name,
    phone: state.profile.phone,
    created_at: '',
    role: (state.session?.user as any)?.role || (state.stores.some(s => s.owner_user_id === state.profile?.id) ? 'owner' : 'staff'),
    assigned_store_id: (state.session?.user as any)?.assigned_store_id,
  } : null;

  if (state.loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          <p className="text-muted-foreground text-sm">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <AppContext.Provider value={{
      profile: state.profile,
      currentStore: state.currentStore,
      stores: state.stores,
      isAuthenticated: state.isAuthenticated,
      loading: state.loading,
      items: state.items,
      customers: state.customers,
      suppliers: state.suppliers,
      expenses: state.expenses,
      sales: state.sales,
      saleItems: state.saleItems,
      customerDebts: state.customerDebts,
      cashSessions: state.cashSessions,
      cashMovements: state.cashMovements,
      payments: state.payments,
      returns: state.returns,
      stockTransfers: state.stockTransfers,
      cart: state.cart,
      staffAccounts: state.staffAccounts,
      licenseStatus: state.licenseStatus,
      storeFeatures: state.storeFeatures,
      categories: state.categories,
      purchases: state.purchases,
      purchaseItems: state.purchaseItems,
      dentalItems: state.dentalItems,
      accountTransfers: state.accountTransfers,
      user,
      login, logout, signup, resetPassword, setCurrentStore,
      addItem, addItemsBulk, updateItem, deleteItem,
      addCustomer, updateCustomer, addSupplier, deleteSupplier,
      addExpense, refundExpense, updateExpense, deleteExpense,
      addToCart, removeFromCart, updateCartQuantity, updateCartUnit, updateCartPrice, clearCart,
      completeSale, recordPayment, recordReturn,
      addStore, deleteStore, updateStore, addCashMovement,
      addStaffAccount, deleteStaffAccount, updateStaffAccount,
      updateProfile, changePassword, recordTransfer,
      refreshData,
      isLicenseActive,
      currency, formatCurrency,
      addCategory, updateCategory, deleteCategory, recordPurchase,
    }}>
      {state.currentStore?.primary_color && (() => {
        const hexToHslTokens = (hex: string, fallback: { h: number; s: number; l: number; isDark: boolean }) => {
          const clean = String(hex || '').trim().replace('#', '');
          const full = clean.length === 3
            ? clean.split('').map(c => c + c).join('')
            : clean;
          if (!/^[0-9a-fA-F]{6}$/.test(full)) return fallback;
          const r = parseInt(full.slice(0, 2), 16) / 255;
          const g = parseInt(full.slice(2, 4), 16) / 255;
          const b = parseInt(full.slice(4, 6), 16) / 255;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          let h = 0;
          let s = 0;
          const l = (max + min) / 2;
          if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            switch (max) {
              case r: h = (g - b) / d + (g < b ? 6 : 0); break;
              case g: h = (b - r) / d + 2; break;
              case b: h = (r - g) / d + 4; break;
            }
            h /= 6;
          }
          const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          return {
            h: Math.round(h * 360),
            s: Math.round(s * 100),
            l: Math.round(l * 100),
            isDark: luminance < 0.55,
          };
        };

        const rawPrimary = state.currentStore.primary_color;
        const rawSecondary = state.currentStore.secondary_color || rawPrimary;
        const pHsl = hexToHslTokens(rawPrimary, { h: 240, s: 6, l: 10, isDark: true });
        const sHsl = hexToHslTokens(rawSecondary, { h: 240, s: 5, l: 96, isDark: false });

        const primaryFgHex = pHsl.isDark ? '#ffffff' : '#09090b';
        const primaryFgHsl = pHsl.isDark ? '0 0% 98%' : '240 10% 3.9%';
        const secondaryFgHex = sHsl.isDark ? '#ffffff' : '#09090b';
        const secondaryFgHsl = sHsl.isDark ? '0 0% 98%' : '240 10% 3.9%';

        return (
          <style dangerouslySetInnerHTML={{
            __html: `
            :root, .dark {
              --color-primary: ${rawPrimary};
              --color-secondary: ${rawSecondary};
              --color-primary-foreground: ${primaryFgHex};
              --color-secondary-foreground: ${secondaryFgHex};
              --primary: ${pHsl.h} ${pHsl.s}% ${pHsl.l}%;
              --primary-foreground: ${primaryFgHsl};
              --ring: ${pHsl.h} ${pHsl.s}% ${pHsl.l}%;
              --sidebar-primary: ${pHsl.h} ${pHsl.s}% ${pHsl.l}%;
              --sidebar-primary-foreground: ${primaryFgHsl};
              --secondary: ${sHsl.h} ${sHsl.s}% ${sHsl.l}%;
              --secondary-foreground: ${secondaryFgHsl};
            }
            
            /* Utility classes to enforce dynamic theme mapping */
            .bg-primary { background-color: var(--color-primary) !important; }
            .text-primary { color: var(--color-primary) !important; }
            .border-primary { border-color: var(--color-primary) !important; }
            .ring-primary { --tw-ring-color: var(--color-primary) !important; }
            
            .bg-primary-foreground { background-color: var(--color-primary-foreground) !important; }
            .text-primary-foreground { color: var(--color-primary-foreground) !important; }
            
            .bg-secondary { background-color: var(--color-secondary) !important; }
            .text-secondary { color: var(--color-secondary) !important; }
            .border-secondary { border-color: var(--color-secondary) !important; }
            
            .bg-secondary-foreground { background-color: var(--color-secondary-foreground) !important; }
            .text-secondary-foreground { color: var(--color-secondary-foreground) !important; }
          `}} />
        );
      })()}
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider');
  return context;
}
