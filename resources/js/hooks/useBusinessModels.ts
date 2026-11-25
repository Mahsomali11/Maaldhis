import { useCallback, useEffect, useMemo, useState } from 'react';

export interface BusinessModelOption {
  id?: string;
  slug: string;
  name: string;
  description?: string | null;
  badge_color: string;
  default_landing_route: string;
  has_pharmacy_module: boolean;
  is_active: boolean;
  is_system?: boolean;
  sort_order: number;
  stores_count?: number;
}

export const DEFAULT_BUSINESS_MODELS: BusinessModelOption[] = [
  {
    slug: 'standard_retail',
    name: 'Standard Retail',
    description: 'General POS, integer item quantities & standard inventory',
    badge_color: 'emerald',
    default_landing_route: '/dashboard',
    has_pharmacy_module: false,
    is_active: true,
    is_system: true,
    sort_order: 10,
  },
  {
    slug: 'grocery_bulk',
    name: 'Grocery / Bulk Retail',
    description: 'Fractional decimal quantities & wholesale/retail dual-unit conversion',
    badge_color: 'amber',
    default_landing_route: '/dashboard',
    has_pharmacy_module: false,
    is_active: true,
    is_system: true,
    sort_order: 20,
  },
  {
    slug: 'dental_clinic',
    name: 'Dental Clinic',
    description: 'Patients, appointments, odontogram charting & treatment billing',
    badge_color: 'cyan',
    default_landing_route: '/dental/dashboard',
    has_pharmacy_module: false,
    is_active: true,
    is_system: true,
    sort_order: 30,
  },
  {
    slug: 'pharmacy',
    name: 'Pharmacy & Dispensary',
    description: 'Brand/generic drug catalog, multi-unit packaging, FEFO batches & prescriptions',
    badge_color: 'teal',
    default_landing_route: '/pharmacy/dashboard',
    has_pharmacy_module: true,
    is_active: true,
    is_system: true,
    sort_order: 40,
  },
  {
    slug: 'hrm',
    name: 'HRM & Biometric Attendance',
    description: 'Workforce directory, universal biometric devices, shifts, leaves & smart attendance analytics',
    badge_color: 'indigo',
    default_landing_route: '/dashboard',
    has_pharmacy_module: false,
    is_active: true,
    is_system: true,
    sort_order: 50,
  },
];

const BUSINESS_MODELS_EVENT = 'business-models-updated';

const BADGE_CLASS_MAP: Record<string, string> = {
  emerald: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/20',
  amber: 'bg-amber-500/15 text-amber-500 border-amber-500/20',
  cyan: 'bg-cyan-500/15 text-cyan-500 border-cyan-500/20',
  teal: 'bg-teal-500/15 text-teal-500 border-teal-500/20',
  indigo: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/20',
  purple: 'bg-purple-500/15 text-purple-400 border-purple-500/20',
  rose: 'bg-rose-500/15 text-rose-400 border-rose-500/20',
  blue: 'bg-blue-500/15 text-blue-400 border-blue-500/20',
};

function readInitialBusinessModelsFromDom(): BusinessModelOption[] {
  if (typeof document === 'undefined') return DEFAULT_BUSINESS_MODELS;

  try {
    let pageData: any = null;
    const appEl = document.getElementById('app');
    if (appEl?.dataset?.page) {
      pageData = JSON.parse(appEl.dataset.page);
    } else {
      const scriptEl = document.querySelector('script[data-page="app"]');
      if (scriptEl?.textContent) {
        pageData = JSON.parse(scriptEl.textContent);
      }
    }

    const raw = pageData?.props?.businessModels;
    if (Array.isArray(raw) && raw.length > 0) {
      return raw;
    }
  } catch {
    // Fallback cleanly to built-in defaults
  }

  return DEFAULT_BUSINESS_MODELS;
}

let cachedBusinessModels: BusinessModelOption[] = readInitialBusinessModelsFromDom();
let hasFetchedModels = false;
let fetchModelsPromise: Promise<BusinessModelOption[]> | null = null;

export function getBusinessModelBadgeClasses(color?: string | null): string {
  const key = String(color || 'emerald').toLowerCase();
  return BADGE_CLASS_MAP[key] || BADGE_CLASS_MAP.emerald;
}

export function resolveBusinessModelMeta(
  models: BusinessModelOption[],
  slug?: string | null,
  hasPharmacyModule?: boolean
): { name: string; description: string; badgeClass: string; color: string } {
  const normalized = hasPharmacyModule && (!slug || slug === 'standard_retail')
    ? 'pharmacy'
    : String(slug || 'standard_retail').toLowerCase();

  const list = models.length > 0 ? models : DEFAULT_BUSINESS_MODELS;
  const matched = list.find((m) => m.slug === normalized)
    || DEFAULT_BUSINESS_MODELS.find((m) => m.slug === normalized);

  if (matched) {
    return {
      name: matched.name,
      description: matched.description || matched.name,
      badgeClass: getBusinessModelBadgeClasses(matched.badge_color),
      color: matched.badge_color || 'emerald',
    };
  }

  // Fallback for any custom/deactivated slug rendered on historical store rows
  const pretty = normalized
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ') || 'Standard Retail';

  return {
    name: pretty,
    description: pretty,
    badgeClass: BADGE_CLASS_MAP.indigo,
    color: 'indigo',
  };
}

export function notifyBusinessModelsUpdated(nextActiveModels?: BusinessModelOption[]) {
  if (Array.isArray(nextActiveModels) && nextActiveModels.length > 0) {
    cachedBusinessModels = nextActiveModels.filter((m) => m.is_active !== false);
    hasFetchedModels = true;
  } else {
    hasFetchedModels = false;
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(BUSINESS_MODELS_EVENT, {
      detail: nextActiveModels ? [...cachedBusinessModels] : undefined,
    }));
  }
}

async function fetchActiveBusinessModelsFromApi(force = false): Promise<BusinessModelOption[]> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return cachedBusinessModels;
  }
  if (hasFetchedModels && !force) {
    return cachedBusinessModels;
  }
  if (fetchModelsPromise && !force) {
    return fetchModelsPromise;
  }

  fetchModelsPromise = (async () => {
    try {
      const res = await fetch('/api/business-models', {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          cachedBusinessModels = data;
          hasFetchedModels = true;
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(BUSINESS_MODELS_EVENT, { detail: [...cachedBusinessModels] }));
          }
        }
      }
    } catch {
      // Keep existing cached models offline or during transient failures
    } finally {
      fetchModelsPromise = null;
    }
    return cachedBusinessModels;
  })();

  return fetchModelsPromise;
}

export function useBusinessModels() {
  const [businessModels, setBusinessModels] = useState<BusinessModelOption[]>(() => cachedBusinessModels);
  const [loading, setLoading] = useState<boolean>(!hasFetchedModels && cachedBusinessModels.length === 0);

  const refreshBusinessModels = useCallback(async () => {
    setLoading(true);
    const latest = await fetchActiveBusinessModelsFromApi(true);
    setBusinessModels([...latest]);
    setLoading(false);
    return latest;
  }, []);

  useEffect(() => {
    fetchActiveBusinessModelsFromApi(true).then((latest) => {
      setBusinessModels([...latest]);
      setLoading(false);
    });

    const handleUpdated = (e: Event) => {
      const custom = e as CustomEvent<BusinessModelOption[] | undefined>;
      if (Array.isArray(custom.detail) && custom.detail.length > 0) {
        setBusinessModels([...custom.detail]);
      } else {
        fetchActiveBusinessModelsFromApi(true).then((latest) => setBusinessModels([...latest]));
      }
    };

    window.addEventListener(BUSINESS_MODELS_EVENT, handleUpdated);
    return () => window.removeEventListener(BUSINESS_MODELS_EVENT, handleUpdated);
  }, []);

  const getModel = useCallback(
    (slug?: string | null) => businessModels.find((m) => m.slug === slug),
    [businessModels]
  );

  const getModelMeta = useCallback(
    (slug?: string | null, hasPharmacyModule?: boolean) =>
      resolveBusinessModelMeta(businessModels, slug, hasPharmacyModule),
    [businessModels]
  );

  return useMemo(() => ({
    businessModels,
    loading,
    refreshBusinessModels,
    getModel,
    getModelMeta,
  }), [businessModels, loading, refreshBusinessModels, getModel, getModelMeta]);
}

