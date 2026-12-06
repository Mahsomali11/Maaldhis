import { useState } from 'react';
import {
  ArrowRight,
  WifiOff,
  Scale,
  ShieldCheck,
  Store,
  Pill,
  Stethoscope,
  CheckCircle2,
} from 'lucide-react';
import { APP_CONFIG } from '../config';
import type { LandingPageConfig } from '../lib/landingApi';

type HeroPreviewKey = 'retail' | 'pharmacy' | 'dental' | 'owner';

const PREVIEW_TABS: Array<{
  key: HeroPreviewKey;
  label: string;
  icon: typeof Store;
  badge: string;
  metricLabel: string;
  metricValue: string;
  subLabel: string;
  items: Array<{ title: string; meta: string; amount: string }>;
}> = [
  {
    key: 'retail',
    label: 'Retail POS',
    icon: Store,
    badge: 'Sample Store A · Retail & Wholesale · $ USD',
    metricLabel: 'Sample Daily Net Sales',
    metricValue: '$1,250.00',
    subLabel: 'Z-Report Balanced · Offline Sync Ready',
    items: [
      { title: 'Atomic POS Checkout (Sample #RCP-001)', meta: 'Cash + Mobile Split · Cart Isolated', amount: '$180.00' },
      { title: 'Wholesale Quote Converted (Sample #QT-012)', meta: 'Dual-Unit Pack → Delivery Note', amount: '$640.00' },
      { title: 'Supplier Credit Settled', meta: 'Auto-Posted Dr AP / Cr Bank', amount: '$430.00' },
    ],
  },
  {
    key: 'pharmacy',
    label: 'Pharmacy',
    icon: Pill,
    badge: 'Sample Pharmacy · FEFO Dispensary · $ USD',
    metricLabel: 'Sample Dispensed Rx Total',
    metricValue: '$890.00',
    subLabel: 'FEFO Enforced · Base Units Active',
    items: [
      { title: 'Sample Medication (FEFO Batch #LOT-01)', meta: 'Earliest Valid Expiry · Partial Dispensing', amount: '$24.00' },
      { title: 'Controlled Log Entry Verified', meta: 'Prescriber & Sample Patient Linked', amount: '$36.00' },
      { title: 'Batch Stock Reconciliation', meta: 'Physical vs GL Inventory Matched', amount: '$4,200.00' },
    ],
  },
  {
    key: 'dental',
    label: 'Dental Clinic',
    icon: Stethoscope,
    badge: 'Sample Clinic · Odontogram & Billing · $ USD',
    metricLabel: 'Sample Clinical Production',
    metricValue: '$940.00',
    subLabel: 'Adult 1–32 & Pediatric Charts · A4 Dossier',
    items: [
      { title: 'Tooth #16 (Sample Procedure)', meta: 'Phase 2/3 Treatment Plan · Chair 1', amount: '$320.00' },
      { title: 'Sample Crown Lab Order (#LAB-004)', meta: 'Shade A2 · Consent Signed', amount: '$260.00' },
      { title: 'Next Recall Scheduled', meta: '6-Month Follow-Up Reminder', amount: 'Active' },
    ],
  },
  {
    key: 'owner',
    label: 'Multi-Store',
    icon: ShieldCheck,
    badge: 'Sample Executive Portfolio · $ USD',
    metricLabel: 'Sample Combined Overview',
    metricValue: '$3,080.00',
    subLabel: '3 Isolated Branches · 0 Cross-Store Leakage',
    items: [
      { title: 'Sample Store A (Standard Retail)', meta: 'Branch #1 · Isolated · $ USD', amount: '$1,250.00' },
      { title: 'Sample Pharmacy (Dispensary)', meta: 'Branch #2 · FEFO Active · $ USD', amount: '$890.00' },
      { title: 'Sample Dental Clinic (Clinical)', meta: 'Branch #3 · Charting Active · $ USD', amount: '$940.00' },
    ],
  },
];

const HIGHLIGHT_ICONS = [WifiOff, Scale, ShieldCheck];

export default function Hero({ config }: { config: LandingPageConfig }) {
  const [activeKey, setActiveKey] = useState<HeroPreviewKey>('retail');
  const active = PREVIEW_TABS.find((t) => t.key === activeKey) || PREVIEW_TABS[0];

  return (
    <section className="relative bg-ivory pt-14 pb-20 sm:pt-20 sm:pb-24 border-b border-mist">
      <div className="max-w-7xl mx-auto px-6 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
        {/* Left Editorial Copy */}
        <div className="lg:col-span-6 space-y-6 animate-fade-up">
          <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white border border-mist text-forest text-xs font-semibold tracking-wide">
            <span className="w-2 h-2 rounded-full bg-brass" />
            <span>{config.hero_badge}</span>
          </div>

          <h1 className="font-serif text-4xl sm:text-5xl lg:text-[3.25rem] font-bold tracking-tight text-forest leading-[1.12]">
            {config.hero_headline}
          </h1>

          <div className="w-16 h-0.5 bg-brass" />

          <p className="text-base sm:text-lg text-ink/80 leading-relaxed max-w-xl">
            {config.hero_subheadline}
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 pt-1">
            <a
              href={APP_CONFIG.registerUrl}
              className="px-7 py-3.5 rounded-xl bg-forest text-ivory font-semibold text-sm sm:text-base shadow-sm hover:bg-ink flex items-center justify-center gap-2 transition-colors"
            >
              <span>{config.primary_cta_label}</span>
              <ArrowRight size={17} className="text-brass" />
            </a>
            <a
              href="#solutions"
              className="px-7 py-3.5 rounded-xl border border-mist bg-white text-forest font-semibold text-sm sm:text-base hover:border-brass flex items-center justify-center gap-2 transition-colors"
            >
              <span>{config.secondary_cta_label}</span>
            </a>
          </div>

          {/* Trust Badges */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3">
            {config.highlights.slice(0, 3).map((label, idx) => {
              const Icon = HIGHLIGHT_ICONS[idx % HIGHLIGHT_ICONS.length];
              return (
                <div
                  key={idx}
                  className="flex items-center gap-2.5 text-xs font-semibold text-ink bg-white border border-mist rounded-xl px-3.5 py-3"
                >
                  <Icon size={15} className="text-forest shrink-0" />
                  <span className="truncate">{label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Interactive Live Preview + Editorial Illustration */}
        <div className="lg:col-span-6">
          <div className="bg-white border border-mist rounded-3xl p-5 sm:p-6 shadow-xl shadow-forest/5 space-y-4">
            <img
              src="/images/hero-workspace.svg"
              alt="Maaldhis isolated multi-industry workspace overview"
              className="w-full h-40 sm:h-44 object-cover rounded-2xl border border-mist"
            />

            {/* Switcher Tabs */}
            <div className="flex flex-wrap gap-1.5 bg-ivory p-1.5 rounded-2xl border border-mist">
              {PREVIEW_TABS.map((t) => {
                const Icon = t.icon;
                const isActive = t.key === activeKey;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveKey(t.key)}
                    className={`flex-1 min-w-[92px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                      isActive
                        ? 'bg-forest text-ivory shadow-sm'
                        : 'text-ink/70 hover:text-forest hover:bg-white/80'
                    }`}
                  >
                    <Icon size={14} className={isActive ? 'text-brass' : ''} />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Active Workspace Sample Preview */}
            <div className="rounded-2xl bg-ivory/60 border border-mist p-4 sm:p-5 space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-block text-[10px] font-bold uppercase tracking-widest text-forest bg-white border border-mist px-2.5 py-1 rounded-full">
                    {active.badge}
                  </span>
                  <p className="text-xs text-ink/65 mt-2.5">{active.metricLabel}</p>
                  <p className="font-serif text-3xl font-bold text-forest tracking-tight tabular-nums mt-0.5">
                    {active.metricValue}
                  </p>
                </div>
                <div className="text-right">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-forest bg-white border border-mist px-2.5 py-1 rounded-full">
                    <CheckCircle2 size={12} className="text-brass" /> Sample Preview
                  </span>
                  <p className="text-[11px] text-ink/65 mt-2">{active.subLabel}</p>
                </div>
              </div>

              <div className="space-y-2 pt-2.5 border-t border-mist">
                {active.items.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-3 rounded-xl bg-white border border-mist px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-ink truncate">{item.title}</p>
                      <p className="text-[11px] text-ink/65 truncate mt-0.5">{item.meta}</p>
                    </div>
                    <span className="text-xs font-bold text-forest tabular-nums shrink-0">
                      {item.amount}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-ink/65 px-1">
              <span>Illustrative sample data · Strict store_id isolation</span>
              <span className="font-semibold text-forest">Powered by Maaldhis</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
