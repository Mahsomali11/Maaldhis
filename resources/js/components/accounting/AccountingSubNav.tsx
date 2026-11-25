import { router, usePage } from '@inertiajs/react';
import { BookOpen, FileText, Landmark, Layers, Printer, Download, Scale, TrendingUp } from 'lucide-react';
import { useApp } from '@/context/AppContext';

interface AccountingSubNavProps {
  onPrint?: () => void;
  onExportCsv?: () => void;
  exportDisabled?: boolean;
}

const ACCOUNTING_TABS = [
  { label: 'Chart of Accounts', path: '/accounting/coa', icon: Layers },
  { label: 'Journal Entries', path: '/accounting/journals', icon: BookOpen },
  { label: 'General Ledger', path: '/accounting/ledger', icon: FileText },
  { label: 'Trial Balance', path: '/accounting/trial-balance', icon: Scale },
  { label: 'Profit & Loss', path: '/accounting/profit-loss', icon: TrendingUp },
  { label: 'Balance Sheet', path: '/accounting/balance-sheet', icon: Landmark },
];

export default function AccountingSubNav({ onPrint, onExportCsv, exportDisabled }: AccountingSubNavProps) {
  const { url } = usePage();
  const { currentStore } = useApp();
  const pathname = url.split('?')[0];

  return (
    <div className="mb-6 space-y-3 no-print">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-card border border-border p-1.5 rounded-2xl shadow-sm">
          {ACCOUNTING_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = pathname === tab.path;
            return (
              <button
                key={tab.path}
                type="button"
                onClick={() => router.visit(tab.path)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  active
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {(onPrint || onExportCsv) && (
          <div className="flex items-center gap-2">
            {currentStore?.store_name && (
              <span className="hidden md:inline-flex items-center px-2.5 py-1 rounded-lg bg-muted text-xs font-bold text-muted-foreground">
                {currentStore.store_name} ({currentStore.currency || 'KSh'})
              </span>
            )}
            {onExportCsv && (
              <button
                type="button"
                disabled={exportDisabled}
                onClick={onExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-card border border-border text-foreground hover:bg-muted disabled:opacity-50 transition-all shadow-sm"
              >
                <Download size={14} />
                <span>Export CSV</span>
              </button>
            )}
            {onPrint && (
              <button
                type="button"
                onClick={onPrint}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-card border border-border text-foreground hover:bg-muted transition-all shadow-sm"
              >
                <Printer size={14} />
                <span>Print</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

