import { useState } from 'react';
import {
  Store,
  Pill,
  Stethoscope,
  Users,
  Building2,
  CheckCircle2,
  AlertTriangle,
  WifiOff,
  FileText,
  Clock,
  ArrowRight,
} from 'lucide-react';
import { APP_CONFIG } from '../config';

type ModelSlug = 'retail' | 'pharmacy' | 'dental' | 'hrm' | 'multistore';

interface ModelSpec {
  slug: ModelSlug;
  title: string;
  shortLabel: string;
  icon: typeof Store;
  image: string;
  imageAlt: string;
  headline: string;
  summary: string;
  bullets: string[];
}

const MODELS: ModelSpec[] = [
  {
    slug: 'retail',
    title: 'Retail & Wholesale POS',
    shortLabel: 'Retail & Wholesale',
    icon: Store,
    image: '/images/retail-pos.svg',
    imageAlt: 'Retail and Wholesale POS register and Z-Report illustration',
    headline: 'Checkout in seconds, convert bulk units effortlessly, and close shifts with a 1-click Z-Report.',
    summary:
      'Built for both fast-moving retail counters (standard_retail) and bulk/wholesale distributors (grocery_bulk) with strict store-scoped carts and offline IndexedDB queuing.',
    bullets: [
      'Atomic POS checkout with Cash, Mobile Money, Bank, Card & Split tenders',
      'Dual-unit wholesale/retail conversion & fractional decimal quantities',
      'Quotations & Delivery Notes with 1-click conversion to completed sales',
      'Store-scoped End-of-Day Shift Close (Z-Report) & weighted average costing',
    ],
  },
  {
    slug: 'pharmacy',
    title: 'Pharmacy & Dispensary',
    shortLabel: 'Pharmacy',
    icon: Pill,
    image: '/images/pharmacy-fefo.svg',
    imageAlt: 'Pharmacy FEFO batch safety and partial dispensing illustration',
    headline: 'Built-in FEFO batch safety, expiry alerts, and partial prescription dispensing.',
    summary:
      'Dedicated pharmacy workspace isolating drug catalogs, multi-unit packaging (base_units), lot tracking, and controlled substance logs from general retail.',
    bullets: [
      'First-Expired, First-Out (FEFO) automatic batch allocation & expiry blocks',
      'Partial Dispensing with dispensed_quantity tracking across prescriptions',
      'Multi-unit box/strip/tablet packaging down to base_units accuracy',
      'Stock reconciliation, write-off logs, batch transfers & pharmacy Z-Report',
    ],
  },
  {
    slug: 'dental',
    title: 'Dental Clinic Management',
    shortLabel: 'Dental Clinic',
    icon: Stethoscope,
    image: '/images/dental-odontogram.svg',
    imageAlt: 'Dental Adult and Pediatric Odontogram and A4 clinical dossier illustration',
    headline: 'Adult & Pediatric Odontograms, multi-visit treatment plans, and international A4 patient dossiers.',
    summary:
      'Complete clinical & billing workflow for dental practices—from chair/operatory scheduling and tooth-by-tooth charting to lab orders, consents, and clinic-branded printouts.',
    bullets: [
      'Interactive Adult (1–32) & Pediatric Odontogram with tooth history notes',
      'Multi-visit treatment plans, recall follow-ups, lab orders & consents',
      'Dedicated Dental Reports: Procedure Revenue, Doctor Production, Balances & Supplies',
      'International A4 Clinical Patient File printout with allergy alerts & clinic stamp',
    ],
  },
  {
    slug: 'hrm',
    title: 'HRM & Biometric Attendance',
    shortLabel: 'HRM & Biometric',
    icon: Users,
    image: '/images/hrm-biometric.svg',
    imageAlt: 'HRM biometric device attendance and shift scheduling illustration',
    headline: 'Connect biometric devices, automate shift grace periods, and track attendance in real time.',
    summary:
      'Dedicated workforce workspace with strict HRM-only staff role isolation, biometric ID mapping, leave approvals, and early-bird attendance analytics.',
    bullets: [
      'Employee directory with biometric device ID mapping & department structure',
      'Work shifts & configurable grace period schedules',
      'Employee leave requests, approvals & smart attendance spotlight reports',
      'Universal biometric device connector & strict HRM-only role boundary',
    ],
  },
  {
    slug: 'multistore',
    title: 'Multi-Store Executive Control',
    shortLabel: 'Multi-Store',
    icon: Building2,
    image: '/images/multistore-governance.svg',
    imageAlt: 'Multi-store isolated branch governance illustration',
    headline: 'Manage 1 branch or 10—each strictly isolated, all visible in one executive summary.',
    summary:
      'Owners can operate Retail, Pharmacy, Dental, and HRM branches under one roof without ever mixing carts, inventory, or ledgers.',
    bullets: [
      'Owner Multi-Store Executive Summary with live per-branch $ USD performance',
      'Safe Store Switch modal with Save + "Are you sure?" confirmation prompt',
      'Automatic restoration of last active store/branch on login after logout',
      'Granular per-store RBAC & immutable store activity audit logs',
    ],
  },
];

export default function IndustrySwitcher() {
  const [selected, setSelected] = useState<ModelSlug>('dental');
  const current = MODELS.find((m) => m.slug === selected) || MODELS[0];

  return (
    <section id="solutions" className="py-20 sm:py-24 bg-white border-b border-mist">
      <div className="max-w-7xl mx-auto px-6 sm:px-8 space-y-10">
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <span className="text-xs font-bold uppercase tracking-[0.18em] text-brass">
            Five Dedicated Business Models
          </span>
          <h2 className="font-serif text-3xl sm:text-4xl font-bold text-forest tracking-tight">
            Tailored Workflows — Never a Generic Compromise
          </h2>
          <p className="text-ink/75 text-sm sm:text-base">
            Select a workspace below to inspect the real operational tools built into Maaldhis.
          </p>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap justify-center gap-2">
          {MODELS.map((m) => {
            const Icon = m.icon;
            const isActive = m.slug === selected;
            return (
              <button
                key={m.slug}
                type="button"
                onClick={() => setSelected(m.slug)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border transition-all ${
                  isActive
                    ? 'bg-forest text-ivory border-forest shadow-sm'
                    : 'bg-ivory/70 text-ink/80 border-mist hover:border-brass hover:text-forest'
                }`}
              >
                <Icon size={15} className={isActive ? 'text-brass' : 'text-forest'} />
                <span>{m.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Content Card */}
        <div className="bg-ivory/60 border border-mist rounded-3xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left Description */}
          <div className="lg:col-span-5 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-mist text-forest text-xs font-bold">
              <current.icon size={14} className="text-brass" />
              <span>{current.title}</span>
            </div>
            <h3 className="font-serif text-2xl sm:text-3xl font-bold text-forest leading-snug">
              {current.headline}
            </h3>
            <p className="text-sm text-ink/80 leading-relaxed">{current.summary}</p>
            <ul className="space-y-3 pt-1">
              {current.bullets.map((b, i) => (
                <li key={i} className="flex items-start gap-2.5 text-sm text-ink">
                  <CheckCircle2 size={17} className="text-forest shrink-0 mt-0.5" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
            <div className="pt-2">
              <a
                href={APP_CONFIG.registerUrl}
                className="inline-flex items-center gap-2 text-sm font-bold text-forest hover:text-ink border-b border-brass pb-0.5"
              >
                <span>Launch a {current.shortLabel} workspace</span>
                <ArrowRight size={15} className="text-brass" />
              </a>
            </div>
          </div>

          {/* Right Brand-Aligned Visual + Sample Interactive Card */}
          <div className="lg:col-span-7 space-y-4">
            <img
              src={current.image}
              alt={current.imageAlt}
              className="w-full h-44 sm:h-48 object-cover rounded-2xl border border-mist bg-ivory"
            />

            <div className="rounded-2xl bg-white border border-mist p-5 sm:p-6 shadow-sm">
              {selected === 'dental' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-mist pb-3">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-brass">
                        Interactive Odontogram · Adult (1–32) &amp; Pediatric
                      </span>
                      <h4 className="font-serif text-base font-bold text-forest mt-0.5">
                        Sample Patient (PT-0001) · Sample Allergy Alert
                      </h4>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-ivory border border-mist text-forest text-[11px] font-semibold flex items-center gap-1">
                      <FileText size={12} className="text-brass" /> A4 Print File
                    </span>
                  </div>
                  <div className="bg-ivory/60 border border-mist rounded-xl p-4 space-y-2.5">
                    <div className="text-[10px] font-bold uppercase text-ink/60 text-center">
                      Upper Arch (18–11 | 21–28)
                    </div>
                    <div className="grid grid-cols-8 gap-1.5">
                      {[18, 17, 16, 15, 14, 13, 12, 11].map((fdi) => (
                        <div
                          key={fdi}
                          className={`rounded-lg py-1.5 text-center border text-[11px] font-semibold tabular-nums ${
                            fdi === 16
                              ? 'bg-forest text-ivory border-forest'
                              : fdi === 14
                                ? 'bg-brass/25 border-brass text-forest'
                                : 'bg-white border-mist text-ink'
                          }`}
                        >
                          {fdi}
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-8 gap-1.5">
                      {[48, 47, 46, 45, 44, 43, 42, 41].map((fdi) => (
                        <div
                          key={fdi}
                          className={`rounded-lg py-1.5 text-center border text-[11px] font-semibold tabular-nums ${
                            fdi === 46
                              ? 'bg-brass/25 border-brass text-forest'
                              : 'bg-white border-mist text-ink'
                          }`}
                        >
                          {fdi}
                        </div>
                      ))}
                    </div>
                    <div className="text-[10px] font-bold uppercase text-ink/60 text-center">
                      Lower Arch (48–41 | 31–38)
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5 text-xs">
                    <div className="rounded-xl bg-ivory/70 p-3 border border-mist">
                      <span className="text-[10px] text-ink/60 uppercase font-bold block">Treatment Plan</span>
                      <span className="font-bold text-forest">Phase 1 of 2 Active</span>
                    </div>
                    <div className="rounded-xl bg-ivory/70 p-3 border border-mist">
                      <span className="text-[10px] text-ink/60 uppercase font-bold block">Lab &amp; Consent</span>
                      <span className="font-bold text-forest">Sample Order · Signed</span>
                    </div>
                    <div className="rounded-xl bg-ivory/70 p-3 border border-mist">
                      <span className="text-[10px] text-ink/60 uppercase font-bold block">Sample Balance</span>
                      <span className="font-bold text-forest tabular-nums">$0.00</span>
                    </div>
                  </div>
                </div>
              )}

              {selected === 'pharmacy' && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between border-b border-mist pb-3">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-brass">
                        FEFO Dispensary Queue &amp; Safety Guard
                      </span>
                      <h4 className="font-serif text-base font-bold text-forest mt-0.5">
                        Earliest Valid Batch Selected Automatically
                      </h4>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-ivory border border-mist text-forest text-[11px] font-semibold">
                      pharmacy-safety.ts
                    </span>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    <div className="rounded-xl bg-ivory/70 border border-forest/30 p-3.5 flex items-center justify-between">
                      <div>
                        <span className="font-bold text-forest block">Sample Batch #LOT-A (FEFO #1)</span>
                        <span className="text-ink/70">Valid Expiry · 100 base_units available</span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded bg-forest text-ivory font-bold text-[10px]">SELECTED</span>
                    </div>
                    <div className="rounded-xl bg-ivory/50 border border-brass/50 p-3.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <AlertTriangle size={15} className="text-brass shrink-0" />
                        <div>
                          <span className="font-bold text-ink block">Sample Batch #LOT-OLD (Expired)</span>
                          <span className="text-ink/70">Blocked from POS dispensing · Ready for Write-Off</span>
                        </div>
                      </div>
                      <span className="px-2.5 py-0.5 rounded bg-mist text-ink font-bold text-[10px]">BLOCKED</span>
                    </div>
                    <div className="rounded-xl bg-white border border-mist p-3.5 flex items-center justify-between">
                      <div>
                        <span className="font-bold text-forest block">Partial Dispensing · Sample Rx #001</span>
                        <span className="text-ink/70">dispensed_quantity: 10 of 30 units</span>
                      </div>
                      <span className="font-bold text-forest tabular-nums">$15.00</span>
                    </div>
                  </div>
                </div>
              )}

              {selected === 'retail' && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between border-b border-mist pb-3">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-brass">
                        Retail &amp; Wholesale Register
                      </span>
                      <h4 className="font-serif text-base font-bold text-forest mt-0.5">
                        Store-Scoped Cart · Z-Report &amp; Offline Sync
                      </h4>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-ivory border border-mist text-forest text-[11px] font-semibold flex items-center gap-1">
                      <WifiOff size={12} className="text-brass" /> IndexedDB Ready
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl bg-ivory/70 border border-mist p-3.5">
                      <span className="text-[10px] text-ink/60 uppercase font-bold block">Quotation → Sale</span>
                      <span className="font-bold text-forest mt-1 block">Sample #QT-001 Converted</span>
                      <span className="text-forest font-bold tabular-nums mt-1 block">$500.00</span>
                    </div>
                    <div className="rounded-xl bg-ivory/70 border border-mist p-3.5">
                      <span className="text-[10px] text-ink/60 uppercase font-bold block">Dual-Unit Bulk</span>
                      <span className="font-bold text-forest mt-1 block">2.5 Cartons (50 units)</span>
                      <span className="text-ink/75 font-semibold mt-1 block">Weighted Avg Cost</span>
                    </div>
                    <div className="col-span-2 rounded-xl bg-white border border-mist p-3.5 flex items-center justify-between">
                      <div>
                        <span className="text-[10px] text-ink/60 uppercase font-bold block">End-of-Day Z-Report</span>
                        <span className="font-bold text-forest tabular-nums">
                          Expected: $1,250.00 · Counted: $1,250.00
                        </span>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-forest text-ivory font-bold text-[10px]">
                        BALANCED
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {selected === 'hrm' && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between border-b border-mist pb-3">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-brass">
                        HRM &amp; Biometric Attendance
                      </span>
                      <h4 className="font-serif text-base font-bold text-forest mt-0.5">
                        Shift Grace Periods &amp; Early Spotlight
                      </h4>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-ivory border border-mist text-forest text-[11px] font-semibold flex items-center gap-1">
                      <Clock size={12} className="text-brass" /> Device Synced
                    </span>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    {[
                      { name: 'Sample Staff A · Morning Shift (08:00)', status: 'On Time (07:52)', badge: 'Early #1' },
                      { name: 'Sample Staff B · Dispensary Shift (08:00)', status: 'Grace Period (08:06)', badge: 'Present' },
                      { name: 'Sample Staff C · Leave Request', status: '3 Days Approved', badge: 'Leave' },
                    ].map((row, idx) => (
                      <div key={idx} className="rounded-xl bg-ivory/70 border border-mist p-3 flex items-center justify-between">
                        <div>
                          <span className="font-bold text-forest block">{row.name}</span>
                          <span className="text-ink/70">{row.status}</span>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-white border border-mist text-forest font-bold text-[11px]">
                          {row.badge}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selected === 'multistore' && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between border-b border-mist pb-3">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-brass">
                        Owner Multi-Store Executive Summary
                      </span>
                      <h4 className="font-serif text-base font-bold text-forest mt-0.5">
                        Safe Store Switch + Session Restoration
                      </h4>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-ivory border border-mist text-forest text-[11px] font-semibold">
                      Strict store_id
                    </span>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    {[
                      { name: 'Sample Store A', type: 'Standard Retail', sales: '$1,250.00' },
                      { name: 'Sample Dental Clinic', type: 'Dental Clinic', sales: '$940.00' },
                      { name: 'Sample Pharmacy', type: 'Pharmacy', sales: '$890.00' },
                    ].map((st, idx) => (
                      <div key={idx} className="rounded-xl bg-ivory/70 border border-mist p-3 flex items-center justify-between">
                        <div>
                          <span className="font-bold text-forest block">{st.name}</span>
                          <span className="text-ink/70">{st.type} · $ USD</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-bold text-forest tabular-nums">{st.sales}</span>
                          <span className="px-2.5 py-1 rounded-lg bg-forest text-ivory font-semibold">Switch</span>
                        </div>
                      </div>
                    ))}
                    <div className="rounded-xl bg-white border border-brass/60 p-3 text-forest text-[11px] font-semibold">
                      Confirmation Prompt: &ldquo;Are you sure you want to switch to Sample Dental Clinic?&rdquo; → Yes · Restored on next login.
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
