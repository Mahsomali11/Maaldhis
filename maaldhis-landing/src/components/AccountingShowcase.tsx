import { BookOpen, Scale, Receipt, ArrowUpRight, CheckCircle2 } from 'lucide-react';

const JOURNAL_SAMPLE = [
  { code: '1010', account: 'Cash on Hand', debit: '$400.00', credit: '—' },
  { code: '1100', account: 'Accounts Receivable', debit: '$200.00', credit: '—' },
  { code: '4000', account: 'Sales Revenue', debit: '—', credit: '$600.00' },
  { code: '5000', account: 'Cost of Goods Sold', debit: '$350.00', credit: '—' },
  { code: '1200', account: 'Merchandise Inventory', debit: '—', credit: '$350.00' },
];

export default function AccountingShowcase() {
  return (
    <section id="accounting" className="py-20 sm:py-24 bg-ivory border-b border-mist">
      <div className="max-w-7xl mx-auto px-6 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
        {/* Left Visual Ledger + Credit Aging */}
        <div className="lg:col-span-6 space-y-4 order-2 lg:order-1">
          <div className="bg-white border border-mist rounded-3xl p-5 sm:p-6 space-y-5 shadow-sm">
            <img
              src="/images/accounting-ledger.svg"
              alt="IFRS and GAAP automated double-entry ledger illustration"
              className="w-full h-36 object-cover rounded-2xl border border-mist bg-ivory"
            />

            <div className="flex items-center justify-between border-b border-mist pb-3">
              <div className="flex items-center gap-2">
                <Scale size={18} className="text-forest" />
                <span className="font-serif text-base font-bold text-forest">
                  Automated Double-Entry Journal (Sample)
                </span>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-ivory border border-mist text-forest text-[11px] font-bold tabular-nums">
                Balanced · $950.00
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase text-ink/60 border-b border-mist">
                  <tr>
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 pr-3">Account</th>
                    <th className="py-2 pr-3 text-right">Debit</th>
                    <th className="py-2 text-right">Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-mist/70">
                  {JOURNAL_SAMPLE.map((row) => (
                    <tr key={row.code}>
                      <td className="py-2.5 pr-3 font-semibold text-brass tabular-nums">{row.code}</td>
                      <td className="py-2.5 pr-3 font-semibold text-ink">{row.account}</td>
                      <td className="py-2.5 pr-3 text-right text-ink tabular-nums">{row.debit}</td>
                      <td className="py-2.5 text-right font-bold text-forest tabular-nums">{row.credit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Credit Aging Summary */}
            <div className="rounded-2xl bg-ivory/70 border border-mist p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-forest flex items-center gap-1.5">
                  <Receipt size={14} className="text-brass" />
                  Sample Credit Aging ($ USD)
                </span>
                <span className="text-[11px] text-ink/65">Partial Payments + Statements</span>
              </div>
              <div className="grid grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-xl bg-white border border-mist p-2.5">
                  <span className="text-[10px] text-ink/60 uppercase font-bold block">0–15 Days</span>
                  <span className="font-bold text-forest tabular-nums">$450.00</span>
                </div>
                <div className="rounded-xl bg-white border border-mist p-2.5">
                  <span className="text-[10px] text-ink/60 uppercase font-bold block">16–30 Days</span>
                  <span className="font-bold text-forest tabular-nums">$200.00</span>
                </div>
                <div className="rounded-xl bg-white border border-mist p-2.5">
                  <span className="text-[10px] text-ink/60 uppercase font-bold block">30+ Days</span>
                  <span className="font-bold text-forest tabular-nums">$0.00</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Copy */}
        <div className="lg:col-span-6 space-y-6 order-1 lg:order-2">
          <span className="text-xs font-bold uppercase tracking-[0.18em] text-brass">
            IFRS / GAAP Financial Control
          </span>
          <h2 className="font-serif text-3xl sm:text-4xl font-bold text-forest tracking-tight leading-tight">
            Every Sale, Purchase, Return &amp; Credit Payment Balances Your Ledger Automatically.
          </h2>
          <p className="text-ink/80 text-sm sm:text-base leading-relaxed">
            Eliminate manual bookkeeping spreadsheets. Maaldhis&apos;s{' '}
            <code className="font-semibold text-forest bg-white border border-mist px-1.5 py-0.5 rounded text-xs">
              AccountingService
            </code>{' '}
            posts real-time accrual double-entry journals for every operational event—keeping
            inventory valuation, receivables, payables, and cash flow reconciled in{' '}
            <strong className="text-forest">$ USD</strong>.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2">
            {[
              { title: 'Chart of Accounts & General Ledger', desc: 'Industry-aware COA (Retail, Pharmacy, Dental)' },
              { title: 'Trial Balance, P&L & Balance Sheet', desc: 'Real-time accrual statements per store_id' },
              { title: 'Customer & Supplier Credit', desc: 'Dropdown + manual entry, partial settlements' },
              { title: 'Cash Flow & Payment Accounts', desc: 'Cash, Mobile Money, Bank & internal transfers' },
            ].map((item, idx) => (
              <div
                key={idx}
                className="rounded-2xl bg-white border border-mist p-4 space-y-1 h-full"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-forest">
                  <CheckCircle2 size={15} className="text-brass shrink-0" />
                  <span>{item.title}</span>
                </div>
                <p className="text-xs text-ink/70 pl-6">{item.desc}</p>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-6 pt-2 text-xs font-semibold text-ink/75">
            <span className="inline-flex items-center gap-1.5 text-forest">
              <BookOpen size={14} className="text-brass" /> Accrual-Basis Double-Entry
            </span>
            <span className="inline-flex items-center gap-1.5 text-forest">
              <ArrowUpRight size={14} className="text-brass" /> Zero Cross-Store Mixing
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
