import { APP_CONFIG } from '../config';

export interface LandingFaqItem {
  q: string;
  a: string;
}

export interface LandingPageConfig {
  hero_badge: string;
  hero_headline: string;
  hero_subheadline: string;
  primary_cta_label: string;
  secondary_cta_label: string;
  highlights: string[];
  faqs: LandingFaqItem[];
  contact_email: string;
  contact_phone: string;
  footer_tagline: string;
}

export interface PublicPlan {
  id: string;
  name: string;
  monthly_price: number;
  yearly_price: number;
  duration: string;
  max_stores: number;
  max_users: number;
  max_devices: number;
  storage_limit: number;
  enabled_features: string[];
}

export const DEFAULT_LANDING_CONFIG: LandingPageConfig = {
  hero_badge: 'Five Business Models · Standardized in $ USD',
  hero_headline: 'One Disciplined Platform for Every Store, Pharmacy & Clinic.',
  hero_subheadline:
    'Run Retail & Wholesale POS, FEFO Pharmacy Dispensaries, Dental Clinics, and HRM Biometric Attendance with automated IFRS/GAAP double-entry accounting—strictly isolated per branch.',
  primary_cta_label: 'Get Started Free',
  secondary_cta_label: 'Explore Workspaces',
  highlights: ['Offline IndexedDB', 'IFRS/GAAP Ledger', 'Per-Store Isolation'],
  faqs: [
    {
      q: 'Can I manage Retail, Pharmacy, and Dental branches from one owner account?',
      a: 'Yes. Each branch keeps its own immutable business_type, inventory, patients, carts, and double-entry ledger strictly isolated by store_id, while you switch safely via the Store Switch modal and review all branches in the Owner Multi-Store Executive Summary.',
    },
    {
      q: 'What happens if the internet drops during a busy POS or clinic shift?',
      a: 'Maaldhis caches store data locally in IndexedDB and queues offline operations cleanly, showing live sync status until connectivity returns.',
    },
    {
      q: 'What currency does Maaldhis use?',
      a: 'Maaldhis enforces Dollar ($ / USD) as the sole default currency across all stores, receipts, credit records, dental invoices, and executive summaries—eliminating exchange-rate confusion.',
    },
    {
      q: 'How does the Pharmacy module prevent dispensing expired medicine?',
      a: 'Maaldhis tracks inventory at the batch/lot and base_units level, prioritizes First-Expired, First-Out (FEFO) batches automatically, blocks expired lots, and supports Partial Dispensing with dispensed_quantity tracking.',
    },
    {
      q: 'How is this marketing site connected to the Maaldhis SaaS app?',
      a: 'This landing page deploys independently on its own domain and links Sign In and Start Free directly to your configured Maaldhis SaaS application URL without sharing cookies or sessions.',
    },
  ],
  contact_email: 'support@maaldhis.com',
  contact_phone: '',
  footer_tagline: 'Multi-Industry SaaS ERP & POS ($ USD)',
};

export const FALLBACK_PLANS: PublicPlan[] = [
  {
    id: 'starter-free',
    name: 'free',
    monthly_price: 0,
    yearly_price: 0,
    duration: 'monthly',
    max_stores: 1,
    max_users: 24,
    max_devices: 1,
    storage_limit: 1,
    enabled_features: [
      'pos_sales',
      'inventory',
      'pharmacy_pos',
      'pharmacy_batches',
      'dental_charting',
      'dental_billing',
      'profit_loss',
      'credit_sales',
    ],
  },
];

const FEATURE_LABELS: Record<string, string> = {
  pos_sales: 'Retail & Wholesale POS Register',
  inventory: 'Inventory & Weighted Average Costing',
  purchases: 'Purchases & Supplier Directory',
  credit_sales: 'Customer & Supplier Credit Aging',
  profit_loss: 'IFRS/GAAP Accounting (COA, P&L, Balance Sheet)',
  pharmacy_pos: 'Pharmacy Dispensary & Partial Dispensing',
  pharmacy_batches: 'FEFO Batch & Expiry Safety Tracking',
  dental_charting: 'Adult (1–32) & Pediatric Odontogram',
  dental_billing: 'Dental Billing & A4 Clinical Dossiers',
  multi_store: 'Multi-Store Executive Summary',
  staff_accounts: 'Granular Staff RBAC & Audit Logs',
  hrm_attendance: 'HRM & Biometric Attendance',
};

export function formatFeatureLabel(key: string): string {
  if (FEATURE_LABELS[key]) return FEATURE_LABELS[key];
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export async function fetchLandingData(): Promise<{
  config: LandingPageConfig;
  plans: PublicPlan[];
}> {
  const [cfgResult, plansResult] = await Promise.allSettled([
    fetch(`${APP_CONFIG.appUrl}/api/public/landing-config`, {
      headers: { Accept: 'application/json' },
    }),
    fetch(`${APP_CONFIG.appUrl}/api/public/plans`, {
      headers: { Accept: 'application/json' },
    }),
  ]);

  let config = DEFAULT_LANDING_CONFIG;
  if (cfgResult.status === 'fulfilled' && cfgResult.value.ok) {
    try {
      const data = await cfgResult.value.json();
      if (data?.config) {
        config = { ...DEFAULT_LANDING_CONFIG, ...data.config };
      }
    } catch {
      // use default
    }
  }

  let plans = FALLBACK_PLANS;
  if (plansResult.status === 'fulfilled' && plansResult.value.ok) {
    try {
      const data = await plansResult.value.json();
      if (Array.isArray(data?.plans) && data.plans.length > 0) {
        plans = data.plans;
      }
    } catch {
      // use fallback
    }
  }

  return { config, plans };
}

