import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-background text-foreground py-12 px-4 sm:px-8">
      <Head title="Privacy Policy" />
      <div className="max-w-3xl mx-auto bg-card border border-border rounded-2xl p-6 sm:p-10 shadow-sm space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-border pb-5">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Privacy Policy</h1>
              <p className="text-xs text-muted-foreground">Effective Date: December 6, 2026 · Maaldhis Platform</p>
            </div>
          </div>
          <Link
            href="/signup"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
          >
            <ArrowLeft size={14} /> Back to Sign Up
          </Link>
        </div>

        <div className="space-y-5 text-sm leading-relaxed text-muted-foreground">
          <section className="space-y-2">
            <h2 className="text-base font-bold text-foreground">1. Scope &amp; Account Information</h2>
            <p>
              Maaldhis collects only the information needed to create and operate your business workspace, including
              your name, email address, phone number, store details (store name, location, business model), and
              email OTP verification records.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-foreground">2. Multi-Tenant Store Data Isolation (`store_id`)</h2>
            <p>
              Every business workspace in Maaldhis operates under strict per-store <code className="text-xs bg-muted px-1 py-0.5 rounded">store_id</code> isolation.
              Inventory items, POS sales, quotes, purchases, customer/supplier records, HRM attendance, pharmacy
              dispensing, dental charting, restaurant KOT/menu records, and double-entry accounting ledgers are scoped
              to their assigned store and are never merged across separate stores.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-foreground">3. Billing &amp; Financial Records ($ USD)</h2>
            <p>
              Platform subscription billing, license renewals, and store transaction ledgers are recorded in{' '}
              <strong className="text-foreground">$ USD</strong>. We retain invoice, payment, and journal audit logs
              for financial integrity, tax/accounting reconciliation, and license verification.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-foreground">4. Offline Resilience &amp; Local Storage</h2>
            <p>
              When offline mode is used on an authenticated device, Maaldhis temporarily stores queued transactions and
              store-scoped catalog/cart data in browser storage (IndexedDB / localStorage) so operations can continue
              and synchronize when connectivity returns. Logging out clears active store session cookies and tokens.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-foreground">5. Security, Access &amp; Retention</h2>
            <p>
              Passwords are stored using salted cryptographic hashing, and access to store modules is governed by
              authenticated sessions and role-based permissions. Store owners manage their own staff accounts and can
              request account or store data updates through platform support.
            </p>
          </section>
        </div>

        <div className="pt-4 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
          <span>Questions? Contact your Maaldhis administrator.</span>
          <Link href="/terms-and-conditions" className="text-primary font-semibold hover:underline">
            Read Terms &amp; Conditions →
          </Link>
        </div>
      </div>
    </div>
  );
}

(PrivacyPolicyPage as any).layout = (page: React.ReactNode) => page;

