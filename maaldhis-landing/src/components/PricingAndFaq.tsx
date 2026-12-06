import { useState } from 'react';
import { Check, ChevronDown, ArrowRight, Mail, Phone } from 'lucide-react';
import { APP_CONFIG } from '../config';
import MaaldhisMark from './MaaldhisMark';
import {
  formatFeatureLabel,
  type LandingPageConfig,
  type PublicPlan,
} from '../lib/landingApi';

export default function PricingAndFaq({
  config,
  plans,
  onOpenLegal,
}: {
  config: LandingPageConfig;
  plans: PublicPlan[];
  onOpenLegal?: (doc: 'privacy' | 'terms') => void;
}) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [billingInterval, setBillingInterval] = useState<'monthly' | 'yearly'>('monthly');

  return (
    <>
      {/* Pricing Section (Synced Live From Admin Plans) */}
      <section id="pricing" className="py-20 sm:py-24 bg-ivory border-b border-mist">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 space-y-10">
          <div className="text-center max-w-3xl mx-auto space-y-3">
            <span className="text-xs font-bold uppercase tracking-[0.18em] text-brass">
              Transparent Pricing in $ USD
            </span>
            <h2 className="font-serif text-3xl sm:text-4xl font-bold text-forest tracking-tight">
              Start Free Today. Scale Across Branches Anytime.
            </h2>
            <p className="text-ink/75 text-sm sm:text-base">
              Plans sync automatically from Maaldhis Admin Plans—start your first store, pharmacy,
              or clinic and expand capacity as you grow.
            </p>

            {/* Billing Interval Toggle */}
            <div className="inline-flex items-center bg-white border border-mist p-1 rounded-xl mt-2">
              <button
                type="button"
                onClick={() => setBillingInterval('monthly')}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  billingInterval === 'monthly'
                    ? 'bg-forest text-ivory'
                    : 'text-ink/70 hover:text-forest'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingInterval('yearly')}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  billingInterval === 'yearly'
                    ? 'bg-forest text-ivory'
                    : 'text-ink/70 hover:text-forest'
                }`}
              >
                Yearly
              </button>
            </div>
          </div>

          <div
            className={`grid grid-cols-1 ${
              plans.length === 1 ? 'lg:grid-cols-2 max-w-5xl' : 'md:grid-cols-2 lg:grid-cols-3 max-w-6xl'
            } gap-7 mx-auto items-stretch`}
          >
            {plans.map((plan, idx) => {
              const displayPrice =
                billingInterval === 'yearly' && plan.yearly_price >= 0
                  ? plan.yearly_price
                  : plan.monthly_price;
              const isHighlighted = idx === 0;
              const featureLabels = plan.enabled_features.slice(0, 6).map(formatFeatureLabel);

              return (
                <div
                  key={plan.id}
                  className={`rounded-3xl bg-white p-8 flex flex-col justify-between h-full ${
                    isHighlighted
                      ? 'border-2 border-forest shadow-lg shadow-forest/5'
                      : 'border border-mist'
                  }`}
                >
                  <div className="space-y-5">
                    <div className="flex items-center justify-between">
                      <span className="px-3 py-1 rounded-full bg-ivory border border-mist text-forest text-xs font-bold uppercase tracking-wider">
                        {plan.name}
                      </span>
                      <span className="text-xs font-bold text-brass">
                        {displayPrice === 0 ? 'Active Default' : 'Live Plan'}
                      </span>
                    </div>
                    <div>
                      <div className="flex items-baseline gap-2">
                        <span className="font-serif text-5xl font-bold text-forest tabular-nums">
                          ${displayPrice.toFixed(2)}
                        </span>
                        <span className="text-ink/60 text-sm font-semibold">
                          / {billingInterval === 'yearly' ? 'year' : 'month'}
                        </span>
                      </div>
                      <p className="text-xs text-ink/70 mt-2 tabular-nums">
                        {plan.max_stores} Store{plan.max_stores === 1 ? '' : 's'} ·{' '}
                        {plan.max_users} Users · {plan.max_devices} Device
                        {plan.max_devices === 1 ? '' : 's'}
                      </p>
                    </div>

                    <ul className="space-y-3 pt-4 border-t border-mist text-sm text-ink">
                      {featureLabels.map((feat, i) => (
                        <li key={i} className="flex items-start gap-2.5">
                          <Check size={16} className="text-forest shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-8">
                    <a
                      href={APP_CONFIG.registerUrl}
                      className="w-full py-3.5 rounded-xl bg-forest text-ivory font-semibold text-sm flex items-center justify-center gap-2 hover:bg-ink transition-colors"
                    >
                      <span>{displayPrice === 0 ? config.primary_cta_label : `Choose ${plan.name}`}</span>
                      <ArrowRight size={16} className="text-brass" />
                    </a>
                  </div>
                </div>
              );
            })}

            {/* Multi-Branch Enterprise Growth Card when only 1 active plan is configured */}
            {plans.length === 1 && (
              <div className="rounded-3xl bg-white border border-mist p-8 flex flex-col justify-between h-full">
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <span className="px-3 py-1 rounded-full bg-ivory border border-mist text-forest text-xs font-bold uppercase tracking-wider">
                      Multi-Branch Enterprise
                    </span>
                    <span className="text-xs font-semibold text-ink/60">Custom License</span>
                  </div>
                  <div>
                    <div className="flex items-baseline gap-2">
                      <span className="font-serif text-4xl font-bold text-forest">Custom Scale</span>
                    </div>
                    <p className="text-xs text-ink/70 mt-2">
                      Expandable Stores, Staff Seats, Biometric Devices &amp; Dedicated Governance
                    </p>
                  </div>

                  <ul className="space-y-3 pt-4 border-t border-mist text-sm text-ink/85">
                    {[
                      'Multi-Store Executive Summary across Retail, Pharmacy, Dental & HRM',
                      'Flexible max_stores overrides & multi-branch staff RBAC',
                      'HRM & Universal Biometric Device Attendance Connectors',
                      'Paid, Credit & Warning Extend License Renewals with Statements',
                      'Platform Payment Accounts & Full Audit Trail Governance',
                      '42 Granular Feature Flags configurable per subscription plan',
                    ].map((feat, i) => (
                      <li key={i} className="flex items-start gap-2.5">
                        <Check size={16} className="text-brass shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-8 flex flex-col sm:flex-row gap-3">
                  <a
                    href={APP_CONFIG.registerUrl}
                    className="flex-1 py-3.5 rounded-xl bg-forest text-ivory font-semibold text-sm flex items-center justify-center gap-2 hover:bg-ink transition-colors"
                  >
                    <span>Launch Workspace</span>
                  </a>
                  <a
                    href={APP_CONFIG.loginUrl}
                    className="flex-1 py-3.5 rounded-xl border border-mist bg-ivory/60 text-forest font-semibold text-sm flex items-center justify-center hover:border-brass transition-colors"
                  >
                    <span>Sign In</span>
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="py-20 sm:py-24 bg-white border-b border-mist">
        <div className="max-w-3xl mx-auto px-6 sm:px-8 space-y-10">
          <div className="text-center space-y-2">
            <span className="text-xs font-bold uppercase tracking-[0.18em] text-brass">
              Frequently Asked Questions
            </span>
            <h2 className="font-serif text-3xl font-bold text-forest">Everything You Need to Know</h2>
          </div>

          <div className="space-y-3">
            {config.faqs.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={idx}
                  className="rounded-2xl border border-mist bg-ivory/45 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-5 py-4 flex items-center justify-between text-left gap-4"
                  >
                    <span className="font-serif text-base font-bold text-forest">{item.q}</span>
                    <ChevronDown
                      size={18}
                      className={`text-forest shrink-0 transition-transform ${isOpen ? 'rotate-180 text-brass' : ''}`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-xs sm:text-sm text-ink/80 leading-relaxed border-t border-mist pt-3 bg-white">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final CTA Banner */}
      <section className="py-20 bg-ivory">
        <div className="max-w-5xl mx-auto px-6 sm:px-8">
          <div className="rounded-3xl bg-forest text-ivory border border-forest p-8 sm:p-14 text-center space-y-6 shadow-xl">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border border-brass/50 text-brass text-xs font-semibold uppercase tracking-widest">
              Ready in Seconds
            </div>
            <h2 className="font-serif text-3xl sm:text-4xl font-bold text-ivory tracking-tight">
              Run Every Store, Pharmacy &amp; Clinic With Clarity.
            </h2>
            <p className="text-ivory/80 text-sm sm:text-base max-w-2xl mx-auto leading-relaxed">
              Create your free Maaldhis workspace today—complete with $ USD double-entry accounting,
              offline POS resilience, and strict per-store isolation.
            </p>
            <div className="flex flex-col sm:flex-row justify-center gap-3.5 pt-2">
              <a
                href={APP_CONFIG.registerUrl}
                className="px-7 py-3.5 rounded-xl bg-brass text-ink font-bold text-sm flex items-center justify-center gap-2 hover:bg-ivory transition-colors"
              >
                <span>{config.primary_cta_label}</span>
                <ArrowRight size={16} />
              </a>
              <a
                href={APP_CONFIG.loginUrl}
                className="px-7 py-3.5 rounded-xl border border-ivory/30 text-ivory font-semibold text-sm hover:bg-white/10 flex items-center justify-center transition-colors"
              >
                <span>Sign In to Existing Store</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-mist bg-forest text-ivory py-12">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 flex flex-col md:flex-row items-center justify-between gap-6 text-xs">
          <div className="flex flex-col items-center md:items-start gap-2">
            <MaaldhisMark variant="light" />
            <div className="flex flex-wrap items-center gap-4 text-ivory/75">
              <span>{config.footer_tagline}</span>
              {config.contact_email && (
                <a href={`mailto:${config.contact_email}`} className="inline-flex items-center gap-1 hover:text-brass">
                  <Mail size={12} /> {config.contact_email}
                </a>
              )}
              {config.contact_phone && (
                <span className="inline-flex items-center gap-1">
                  <Phone size={12} /> {config.contact_phone}
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-6 text-ivory/80 font-semibold">
            <a href="#solutions" className="hover:text-brass transition-colors">Solutions</a>
            <a href="#accounting" className="hover:text-brass transition-colors">Accounting</a>
            <a href="#multi-store" className="hover:text-brass transition-colors">Multi-Store</a>
            <a href="#pricing" className="hover:text-brass transition-colors">Pricing</a>
            <a
              href="/privacy-policy"
              onClick={(e) => {
                if (onOpenLegal) {
                  e.preventDefault();
                  onOpenLegal('privacy');
                }
              }}
              className="hover:text-brass transition-colors"
            >
              Privacy Policy
            </a>
            <a
              href="/terms-and-conditions"
              onClick={(e) => {
                if (onOpenLegal) {
                  e.preventDefault();
                  onOpenLegal('terms');
                }
              }}
              className="hover:text-brass transition-colors"
            >
              Terms &amp; Conditions
            </a>
            <a href={APP_CONFIG.loginUrl} className="hover:text-brass transition-colors">Sign In</a>
            <a href={APP_CONFIG.registerUrl} className="text-brass font-bold hover:text-ivory transition-colors">Start Free</a>
          </div>
          <div className="text-ivory/65">© {new Date().getFullYear()} Maaldhis. All rights reserved.</div>
        </div>
      </footer>
    </>
  );
}
