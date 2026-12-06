import { ArrowLeft, ShieldCheck, FileText } from 'lucide-react';

export type LegalDocType = 'privacy' | 'terms';

interface LegalDocumentViewProps {
  docType: LegalDocType;
  onSelectDoc: (doc: LegalDocType) => void;
  onBackHome: () => void;
}

export default function LegalDocumentView({
  docType,
  onSelectDoc,
  onBackHome,
}: LegalDocumentViewProps) {
  const isPrivacy = docType === 'privacy';

  return (
    <section className="py-14 sm:py-20 bg-ivory min-h-[75vh]">
      <div className="max-w-3xl mx-auto px-6 sm:px-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-forest hover:text-brass transition-colors"
          >
            <ArrowLeft size={15} /> Back to Maaldhis Home
          </button>

          <div className="inline-flex rounded-xl border border-mist bg-white p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => onSelectDoc('privacy')}
              className={`px-3.5 py-1.5 rounded-lg transition-colors ${
                isPrivacy ? 'bg-forest text-ivory' : 'text-forest hover:bg-ivory'
              }`}
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => onSelectDoc('terms')}
              className={`px-3.5 py-1.5 rounded-lg transition-colors ${
                !isPrivacy ? 'bg-forest text-ivory' : 'text-forest hover:bg-ivory'
              }`}
            >
              Terms &amp; Conditions
            </button>
          </div>
        </div>

        <article className="rounded-3xl bg-white border border-mist p-7 sm:p-11 shadow-sm space-y-6">
          <div className="flex items-center gap-3.5 border-b border-mist pb-5">
            <div className="h-11 w-11 rounded-2xl bg-forest text-brass flex items-center justify-center shrink-0">
              {isPrivacy ? <ShieldCheck size={22} /> : <FileText size={22} />}
            </div>
            <div>
              <h1 className="font-serif text-2xl sm:text-3xl font-bold text-forest">
                {isPrivacy ? 'Privacy Policy' : 'Terms and Conditions'}
              </h1>
              <p className="text-xs text-ink/65 mt-0.5">
                Effective Date: December 6, 2026 · Maaldhis Business Management Platform
              </p>
            </div>
          </div>

          {isPrivacy ? (
            <div className="space-y-5 text-sm leading-relaxed text-ink/85">
              <div className="space-y-1.5">
                <h2 className="font-serif text-lg font-bold text-forest">1. Scope &amp; Account Information</h2>
                <p>
                  Maaldhis collects only the information needed to create and operate your business workspace,
                  including your name, email address, phone number, store details (store name, location, business
                  model), and email OTP verification records.
                </p>
              </div>
              <div className="space-y-1.5">
                <h2 className="font-serif text-lg font-bold text-forest">2. Multi-Tenant Store Data Isolation (`store_id`)</h2>
                <p>
                  Every workspace in Maaldhis operates under strict per-store <code className="text-xs bg-ivory px-1.5 py-0.5 rounded border border-mist">store_id</code> isolation.
                  Inventory items, POS sales, quotes, purchases, customer/supplier records, HRM attendance, pharmacy
                  dispensing, dental charting, restaurant KOT/menu records, and double-entry accounting ledgers are
                  scoped to their assigned store and are never merged across separate stores.
                </p>
              </div>
              <div className="space-y-1.5">
                <h2 className="font-serif text-lg font-bold text-forest">3. Billing &amp; Financial Records ($ USD)</h2>
                <p>
                  Platform subscription billing, license renewals, and store transaction ledgers are recorded in{' '}
                  <strong className="text-forest">$ USD</strong>. We retain invoice, payment, and journal audit logs
                  for financial integrity, accounting reconciliation, and license verification.
                </p>
              </div>
              <div className="space-y-1.5">
                <h2 className="font-serif text-lg font-bold text-forest">4. Offline Resilience &amp; Local Storage</h2>
                <p>
                  When offline mode is used on an authenticated device, Maaldhis temporarily stores queued
                  transactions and store-scoped catalog/cart data in browser storage (IndexedDB / localStorage) so
                  operations can continue and synchronize when connectivity returns. Logging out clears active store
                  session cookies and tokens.
                </p>
              </div>
              <div className="space-y-1.5">
                <h2 className="font-serif text-lg font-bold text-forest">5. Security, Access &amp; Retention</h2>
                <p>
                  Passwords are stored using salted cryptographic hashing, and access to store modules is governed by
                  authenticated sessions and role-based permissions. Store owners manage their own staff accounts and
                  can request account or store data updates through platform support.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-5 text-sm leading-relaxed text-ink/85">
              <div className="space-y-1.5">
                <h2 className="font-serif text-lg font-bold text-forest">1. Acceptance of Terms</h2>
                <p>
                  By creating a Maaldhis account or accessing any store workspace, you agree to these Terms and
                  Conditions and our Privacy Policy. If you register on behalf of a business, you confirm you are
                  authorized to bind that business.
                </p>
              </div>
              <div className="space-y-1.5">
                <h2 className="font-serif text-lg font-bold text-forest">2. Account &amp; Store Responsibilities</h2>
                <p>
                  You are responsible for maintaining the confidentiality of your login credentials, verifying your
                  email address, and managing staff roles and permissions within your assigned{' '}
                  <code className="text-xs bg-ivory px-1.5 py-0.5 rounded border border-mist">store_id</code> workspaces.
                  Store owners are responsible for the accuracy of inventory, pricing, tax, clinical, and financial
                  entries recorded by their staff.
                </p>
              </div>
              <div className="space-y-1.5">
                <h2 className="font-serif text-lg font-bold text-forest">3. Subscriptions, Trials &amp; $ USD Billing</h2>
                <p>
                  New workspaces may start with a 14-day trial or select a paid subscription plan priced in{' '}
                  <strong className="text-forest">$ USD</strong>. Active store access, device limits, and module
                  availability depend on an active, valid license. Expired or suspended licenses restrict operational
                  access until renewed.
                </p>
              </div>
              <div className="space-y-1.5">
                <h2 className="font-serif text-lg font-bold text-forest">4. Accounting &amp; Industry Module Compliance</h2>
                <p>
                  Maaldhis provides tools for Retail, Wholesale, Pharmacy (FEFO/batch tracking), Dental Clinic charting,
                  HRM attendance, Restaurant KOT/POS, and IFRS/GAAP double-entry accounting. You remain responsible
                  for complying with local tax, healthcare, pharmacy, labor, and food-safety regulations applicable to
                  your business.
                </p>
              </div>
              <div className="space-y-1.5">
                <h2 className="font-serif text-lg font-bold text-forest">5. Acceptable Use &amp; Service Availability</h2>
                <p>
                  You agree not to attempt unauthorized cross-store access, bypass license or role guards, or disrupt
                  platform services. While Maaldhis includes offline queueing for supported POS workflows, you are
                  responsible for syncing queued offline transactions once connectivity is restored.
                </p>
              </div>
            </div>
          )}
        </article>
      </div>
    </section>
  );
}

