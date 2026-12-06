import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, FileText } from 'lucide-react';

export default function TermsConditionsPage() {
  return (
    <div className="min-h-screen bg-background text-foreground py-12 px-4 sm:px-8">
      <Head title="Terms and Conditions" />
      <div className="max-w-3xl mx-auto bg-card border border-border rounded-2xl p-6 sm:p-10 shadow-sm space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-border pb-5">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <FileText size={20} />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Terms and Conditions</h1>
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
            <h2 className="text-base font-bold text-foreground">1. Acceptance of Terms</h2>
            <p>
              By creating a Maaldhis account or accessing any store workspace, you agree to these Terms and Conditions
              and our Privacy Policy. If you register on behalf of a business, you confirm you are authorized to bind
              that business.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-foreground">2. Account &amp; Store Responsibilities</h2>
            <p>
              You are responsible for maintaining the confidentiality of your login credentials, verifying your email
              address, and managing staff roles and permissions within your assigned <code className="text-xs bg-muted px-1 py-0.5 rounded">store_id</code> workspaces.
              Store owners are responsible for the accuracy of inventory, pricing, tax, clinical, and financial entries
              recorded by their staff.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-foreground">3. Subscriptions, Trials &amp; $ USD Billing</h2>
            <p>
              New workspaces may start with a 14-day trial or select a paid subscription plan priced in{' '}
              <strong className="text-foreground">$ USD</strong>. Active store access, device limits, and module
              availability depend on an active, valid license. Expired or suspended licenses restrict operational access
              until renewed.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-foreground">4. Accounting &amp; Industry Module Compliance</h2>
            <p>
              Maaldhis provides tools for Retail, Wholesale, Pharmacy (FEFO/batch tracking), Dental Clinic charting,
              HRM attendance, Restaurant KOT/POS, and IFRS/GAAP double-entry accounting. You remain responsible for
              complying with local tax, healthcare, pharmacy, labor, and food-safety regulations applicable to your
              business.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-foreground">5. Acceptable Use &amp; Service Availability</h2>
            <p>
              You agree not to attempt unauthorized cross-store access, bypass license or role guards, or disrupt
              platform services. While Maaldhis includes offline queueing for supported POS workflows, you are
              responsible for syncing queued offline transactions once connectivity is restored.
            </p>
          </section>
        </div>

        <div className="pt-4 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
          <span>Maaldhis Business Management Platform</span>
          <Link href="/privacy-policy" className="text-primary font-semibold hover:underline">
            Read Privacy Policy →
          </Link>
        </div>
      </div>
    </div>
  );
}

(TermsConditionsPage as any).layout = (page: React.ReactNode) => page;

