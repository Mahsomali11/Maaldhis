import { useEffect, useState } from 'react';
import { router } from '@inertiajs/react';
import { useApp } from '@/context/AppContext';
import { isPharmacyStore } from '@/components/DesktopSidebar';
import { toast } from 'sonner';
import { Store as StoreIcon, ArrowRightLeft, Loader2 } from 'lucide-react';

interface StoreSummaryRow {
  store_id: string;
  store_name: string;
  business_type: string;
  currency: string;
  license_status: string;
  sales_total: number;
  collections_total: number;
  receivables_total: number;
}

export default function OwnerMultiStoreSummary() {
  const { user, stores, currentStore, setCurrentStore } = useApp();
  const [rows, setRows] = useState<StoreSummaryRow[]>([]);
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  const isOwner = user?.role === 'owner' && stores.length > 1;

  useEffect(() => {
    if (!isOwner) {
      setRows([]);
      return;
    }
    fetch('/api/owner/stores-summary', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setRows(data);
      })
      .catch(() => {});
  }, [isOwner]);

  if (!isOwner || rows.length < 2) return null;

  const handleSwitchStore = async (row: StoreSummaryRow) => {
    const targetStore = stores.find((s) => s.id === row.store_id);
    if (!targetStore) {
      toast.error('Unable to switch: store not found in your workspace.');
      return;
    }

    setSwitchingId(row.store_id);
    try {
      await setCurrentStore(targetStore);
      const isDental =
        targetStore.business_type === 'dental_clinic' || targetStore.business_type === 'dental';
      const targetIsPharmacy = isPharmacyStore(targetStore);
      const targetRoute = targetIsPharmacy
        ? '/pharmacy/dashboard'
        : isDental
          ? '/dental/dashboard'
          : targetStore.business_type === 'restaurant'
            ? '/restaurant/dashboard'
            : targetStore.business_type === 'hrm'
              ? '/hrm-dashboard'
              : '/dashboard';

      toast.success(`Switched to ${targetStore.store_name}`);
      router.visit(targetRoute);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to switch store');
      setSwitchingId(null);
    }
  };

  return (
    <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden mb-6 print:hidden">
      <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <StoreIcon size={16} className="text-primary" />
          <h3 className="text-sm font-bold text-foreground">Owner Multi-Store Executive Summary</h3>
        </div>
        <span className="text-[11px] text-muted-foreground">Strict per-store isolation · Read-only comparison</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
            <tr>
              <th className="py-2.5 px-4">Store</th>
              <th className="py-2.5 px-4">Model</th>
              <th className="py-2.5 px-4">Status</th>
              <th className="py-2.5 px-4 text-right">Total Sales / Billed</th>
              <th className="py-2.5 px-4 text-right">Collections</th>
              <th className="py-2.5 px-4 text-right">Receivables</th>
              <th className="py-2.5 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => {
              const isActive = currentStore?.id === r.store_id;
              const isSwitching = switchingId === r.store_id;
              return (
                <tr key={r.store_id} className={isActive ? 'bg-primary/5' : 'hover:bg-muted/20'}>
                  <td className="py-2.5 px-4 font-bold text-foreground">
                    {r.store_name}
                    {isActive && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-primary/15 text-primary text-[10px]">Active</span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-muted-foreground">{r.business_type}</td>
                  <td className="py-2.5 px-4 capitalize">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 font-bold text-[10px]">
                      {r.license_status}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right font-bold">
                    {r.currency} {r.sales_total.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4 text-right text-emerald-500 font-semibold">
                    {r.currency} {r.collections_total.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4 text-right text-amber-500 font-semibold">
                    {r.currency} {r.receivables_total.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    {!isActive && (
                      <button
                        type="button"
                        disabled={Boolean(switchingId)}
                        onClick={() => handleSwitchStore(r)}
                        className="px-2.5 py-1 rounded bg-muted hover:bg-accent text-foreground font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        {isSwitching ? (
                          <><Loader2 size={11} className="animate-spin" /> Switching...</>
                        ) : (
                          <><ArrowRightLeft size={11} /> Switch</>
                        )}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
