import { ShieldCheck, Lock, Activity, Megaphone, KeyRound, Wallet } from 'lucide-react';

const GOVERNANCE_CARDS = [
  {
    icon: Lock,
    title: 'Strict Per-Store Isolation',
    desc: 'Every query, cart (cartsByStore), staff account, and ledger entry is strictly scoped by store_id—never merging stores.',
  },
  {
    icon: ShieldCheck,
    title: 'Granular Role-Based Access',
    desc: 'Dedicated permissions for Owner, Store Admin, Accountant, Cashier, Inventory Manager, and HRM-only staff roles.',
  },
  {
    icon: Activity,
    title: 'Immutable Audit Trails',
    desc: 'Platform-wide Global Audit Logs and per-store activity history track every sensitive action, settlement, and plan change.',
  },
  {
    icon: Megaphone,
    title: 'Scheduled Announcements',
    desc: 'Target maintenance notices or image banners by business model with start/end schedules and duration presets.',
  },
  {
    icon: KeyRound,
    title: 'License & Credit Control',
    desc: 'Paid, Credit, and Warning Extend renewals with full/partial credit settlement and printable per-license statements.',
  },
  {
    icon: Wallet,
    title: 'Platform Payment Accounts',
    desc: 'Record every license collection against named Mobile Money, Merchant, Bank, or Cash accounts in $ USD.',
  },
];

export default function MultiStoreGovernance() {
  return (
    <section id="multi-store" className="py-20 sm:py-24 bg-white border-b border-mist">
      <div className="max-w-7xl mx-auto px-6 sm:px-8 space-y-10">
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <span className="text-xs font-bold uppercase tracking-[0.18em] text-brass">
            Enterprise Multi-Store &amp; Governance
          </span>
          <h2 className="font-serif text-3xl sm:text-4xl font-bold text-forest tracking-tight">
            Built for Multi-Branch Owners &amp; SaaS Governance
          </h2>
          <p className="text-ink/75 text-sm sm:text-base">
            Scale from a single storefront to a multi-industry group without sacrificing data
            isolation, staff accountability, or auditability.
          </p>
        </div>

        <div className="max-w-3xl mx-auto">
          <img
            src="/images/multistore-governance.svg"
            alt="Isolated multi-branch governance architecture"
            className="w-full h-44 sm:h-52 object-cover rounded-2xl border border-mist bg-ivory"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {GOVERNANCE_CARDS.map((card, idx) => {
            const Icon = card.icon;
            return (
              <div
                key={idx}
                className="rounded-2xl bg-ivory/55 border border-mist p-6 hover:border-brass transition-colors space-y-3 h-full"
              >
                <div className="w-11 h-11 rounded-xl bg-forest flex items-center justify-center text-ivory">
                  <Icon size={20} className="text-brass" />
                </div>
                <h3 className="font-serif text-lg font-bold text-forest">{card.title}</h3>
                <p className="text-xs sm:text-sm text-ink/75 leading-relaxed">{card.desc}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
