import { useCallback, useEffect, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import { Database, RefreshCw, HardDrive, AlertTriangle, CheckCircle2, Store } from 'lucide-react';

interface SystemHealthData {
  database: { ok: boolean; connection: string; error?: string | null };
  queue: { pending_jobs: number; failed_jobs: number };
  storage_folders: Array<{ folder: string; files: number; bytes: number }>;
  stores_by_model: Array<{ business_type: string; total: number }>;
  licenses: {
    expiring_soon: Array<{ id: string; expiry_date: string; store?: { store_name: string; business_type: string } }>;
    expired_count: number;
  };
  php_version: string;
  laravel_version: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function AdminSystemHealthPage() {
  const [health, setHealth] = useState<SystemHealthData | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/system-health', { credentials: 'same-origin' });
      if (res.ok) setHealth(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader
        title="System Health & Storage Diagnostics"
        rightAction={
          <button
            type="button"
            onClick={load}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-xs font-bold hover:bg-muted"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        }
      />

      <div className="p-4 sm:p-6 md:px-8 max-w-7xl mx-auto space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-card border border-border rounded-xl p-5">
            <div className="flex items-center justify-between text-xs font-bold text-muted-foreground uppercase">
              <span>Database</span>
              <Database size={16} className={health?.database.ok ? 'text-emerald-500' : 'text-rose-500'} />
            </div>
            <div className="text-xl font-bold mt-2 flex items-center gap-2">
              {health?.database.ok ? (
                <><CheckCircle2 size={18} className="text-emerald-500" /> Connected</>
              ) : (
                <><AlertTriangle size={18} className="text-rose-500" /> Error</>
              )}
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              Driver: {health?.database.connection || '—'} · PHP {health?.php_version || '—'}
            </div>
          </div>

          <div className="bg-card border border-border rounded-xl p-5">
            <span className="text-xs font-bold text-muted-foreground uppercase">Queue & Failed Jobs</span>
            <div className="text-2xl font-bold mt-2">{health?.queue.pending_jobs ?? 0} Pending</div>
            <div className={`text-xs mt-1 font-semibold ${(health?.queue.failed_jobs ?? 0) > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
              {health?.queue.failed_jobs ?? 0} Failed Jobs
            </div>
          </div>

          <div className="bg-card border border-border rounded-xl p-5">
            <span className="text-xs font-bold text-muted-foreground uppercase">Expiring Licenses (14d)</span>
            <div className="text-2xl font-bold mt-2 text-amber-500">{health?.licenses.expiring_soon.length ?? 0}</div>
            <div className="text-xs text-muted-foreground mt-1">
              Expired Total: {health?.licenses.expired_count ?? 0}
            </div>
          </div>

          <div className="bg-card border border-border rounded-xl p-5">
            <span className="text-xs font-bold text-muted-foreground uppercase">Laravel Runtime</span>
            <div className="text-2xl font-bold mt-2">v{health?.laravel_version || '—'}</div>
            <div className="text-xs text-muted-foreground mt-1">Read-Only Diagnostics</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
            <div className="px-4 py-3 border-b border-border font-bold text-xs uppercase text-muted-foreground flex items-center gap-2">
              <HardDrive size={14} /> Storage Breakdown (public)
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
                <tr>
                  <th className="py-2.5 px-4">Folder</th>
                  <th className="py-2.5 px-4 text-center">Files</th>
                  <th className="py-2.5 px-4 text-right">Size</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(health?.storage_folders || []).length === 0 ? (
                  <tr><td colSpan={3} className="py-8 text-center text-muted-foreground">No storage folders found.</td></tr>
                ) : (
                  health!.storage_folders.map((f) => (
                    <tr key={f.folder}>
                      <td className="py-2.5 px-4 font-mono font-semibold">{f.folder}</td>
                      <td className="py-2.5 px-4 text-center font-mono">{f.files}</td>
                      <td className="py-2.5 px-4 text-right font-bold">{formatBytes(f.bytes)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
            <div className="px-4 py-3 border-b border-border font-bold text-xs uppercase text-muted-foreground flex items-center gap-2">
              <Store size={14} /> Stores by Business Model
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
                <tr>
                  <th className="py-2.5 px-4">Business Model</th>
                  <th className="py-2.5 px-4 text-right">Stores Count</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(health?.stores_by_model || []).map((m, i) => (
                  <tr key={i}>
                    <td className="py-2.5 px-4 font-mono font-semibold">{m.business_type || 'standard_retail'}</td>
                    <td className="py-2.5 px-4 text-right font-bold">{m.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

