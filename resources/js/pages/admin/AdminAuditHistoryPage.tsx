import { useCallback, useEffect, useMemo, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import { Download, Printer, RefreshCw, Search, History } from 'lucide-react';

interface AuditHistoryRow {
  id: string;
  source: string;
  store_id?: string | null;
  store_name: string;
  actor_name: string;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  details?: Record<string, any> | null;
  ip_address?: string | null;
  created_at: string;
}

export default function AdminAuditHistoryPage() {
  const [logs, setLogs] = useState<AuditHistoryRow[]>([]);
  const [stores, setStores] = useState<Array<{ id: string; store_name: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [storeFilter, setStoreFilter] = useState('');
  const [actorFilter, setActorFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (storeFilter) params.set('store_id', storeFilter);
      if (actorFilter.trim()) params.set('actor', actorFilter.trim());
      if (actionFilter !== 'all') params.set('action', actionFilter);
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);

      const res = await fetch(`/api/admin/audit-logs?${params.toString()}`, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        setLogs(Array.isArray(data?.logs) ? data.logs : []);
        if (Array.isArray(data?.stores)) setStores(data.stores);
      }
    } finally {
      setLoading(false);
    }
  }, [storeFilter, actorFilter, actionFilter, fromDate, toDate]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const actions = useMemo(() => Array.from(new Set(logs.map((l) => l.action))).sort(), [logs]);

  const exportCsv = () => {
    if (logs.length === 0) return;
    const headers = ['created_at', 'source', 'store_name', 'actor_name', 'action', 'entity_type', 'entity_id', 'ip_address', 'details'];
    const csv = [
      headers.join(','),
      ...logs.map((r) =>
        headers.map((h) => JSON.stringify(h === 'details' ? JSON.stringify(r.details || {}) : (r as any)[h] ?? '')).join(',')
      ),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-history-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader
        title="Audit History"
        rightAction={
          <div className="flex items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={loadHistory}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-xs font-bold hover:bg-muted"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              disabled={logs.length === 0}
              onClick={exportCsv}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-xs font-bold hover:bg-muted disabled:opacity-50"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:opacity-90"
            >
              <Printer size={14} />
              <span>Print</span>
            </button>
          </div>
        }
      />

      <div className="p-4 sm:p-6 md:px-8 max-w-7xl mx-auto space-y-6">
        <div className="bg-card border border-border rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 print:hidden">
          <select
            value={storeFilter}
            onChange={(e) => setStoreFilter(e.target.value)}
            className="px-3 h-10 rounded-lg border border-input bg-background text-sm"
          >
            <option value="">All Stores & Platform</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>{s.store_name}</option>
            ))}
          </select>

          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={actorFilter}
              onChange={(e) => setActorFilter(e.target.value)}
              placeholder="Filter by actor..."
              className="w-full pl-8 pr-3 h-10 rounded-lg border border-input bg-background text-sm"
            />
          </div>

          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="px-3 h-10 rounded-lg border border-input bg-background text-sm"
          >
            <option value="all">All Actions</option>
            {actions.map((a) => (
              <option key={a} value={a}>{a.replace(/_/g, ' ')}</option>
            ))}
          </select>

          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-3 h-10 rounded-lg border border-input bg-background text-sm"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-3 h-10 rounded-lg border border-input bg-background text-sm"
          />
        </div>

        <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
                <tr>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Target Store / Entity</th>
                  <th className="py-3 px-4">Before / After & Metadata</th>
                  <th className="py-3 px-4 text-right">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  <tr><td colSpan={6} className="py-12 text-center text-muted-foreground">Loading audit history...</td></tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-muted-foreground">
                      <History size={28} className="mx-auto mb-2 opacity-40" />
                      No audit history records found.
                    </td>
                  </tr>
                ) : (
                  logs.map((row) => (
                    <tr key={row.id} className="hover:bg-muted/20">
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        {String(row.created_at).replace('T', ' ').substring(0, 19)}
                      </td>
                      <td className="py-3 px-4 font-semibold">{row.actor_name}</td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-bold uppercase text-[10px]">
                          {row.action.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-foreground">{row.store_name}</div>
                        <div className="font-mono text-[10px] text-muted-foreground">{row.entity_type}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] max-w-md break-words text-muted-foreground">
                        {row.details ? JSON.stringify(row.details) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-muted-foreground">{row.ip_address || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

