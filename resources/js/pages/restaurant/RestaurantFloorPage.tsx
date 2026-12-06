import { useCallback, useEffect, useState } from 'react';
import { router } from '@inertiajs/react';
import PageHeader from '@/components/PageHeader';
import { useApp } from '@/context/AppContext';
import { csrfFetch } from '@/api';
import { toast } from 'sonner';
import { Plus, RefreshCw, ArrowRightLeft, UtensilsCrossed, Users } from 'lucide-react';

const TABLE_STATUSES = ['Available', 'Occupied', 'Reserved', 'Cleaning'] as const;

export default function RestaurantFloorPage() {
  const { currentStore, formatCurrency } = useApp();
  const [zones, setZones] = useState<any[]>([]);
  const [tables, setTables] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const [zoneName, setZoneName] = useState('');
  const [tableForm, setTableForm] = useState({ table_number: '', zone_id: '', capacity: '4' });
  const [transferTarget, setTransferTarget] = useState<{ orderId: string; fromTable: string; targetId: string } | null>(null);

  const loadFloor = useCallback(async () => {
    if (!currentStore?.id) return;
    setLoading(true);
    try {
      const res = await csrfFetch('/api/restaurant/floor');
      if (res.ok) {
        const data = await res.json();
        setZones(data.zones || []);
        setTables(data.tables || []);
      }
    } finally {
      setLoading(false);
    }
  }, [currentStore?.id]);

  useEffect(() => {
    loadFloor();
  }, [loadFloor]);

  const addZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zoneName.trim()) return;
    const res = await csrfFetch('/api/restaurant/zones', {
      method: 'POST',
      body: JSON.stringify({ name: zoneName.trim() }),
    });
    if (res.ok) {
      toast.success('Dining zone added');
      setZoneName('');
      loadFloor();
    } else {
      toast.error('Failed to add zone');
    }
  };

  const addTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableForm.table_number.trim()) return;
    const res = await csrfFetch('/api/restaurant/tables', {
      method: 'POST',
      body: JSON.stringify({
        table_number: tableForm.table_number.trim(),
        zone_id: tableForm.zone_id || null,
        capacity: Number(tableForm.capacity) || 4,
      }),
    });
    if (res.ok) {
      toast.success('Table added');
      setTableForm({ table_number: '', zone_id: '', capacity: '4' });
      loadFloor();
    } else {
      toast.error('Failed to add table');
    }
  };

  const changeStatus = async (tableId: string, status: string) => {
    const res = await csrfFetch(`/api/restaurant/tables/${tableId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      toast.success(`Table marked ${status}`);
      loadFloor();
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferTarget?.targetId) return;
    const res = await csrfFetch('/api/restaurant/tables/transfer', {
      method: 'POST',
      body: JSON.stringify({
        order_id: transferTarget.orderId,
        target_table_id: transferTarget.targetId,
      }),
    });
    if (res.ok) {
      toast.success('Table transferred');
      setTransferTarget(null);
      loadFloor();
    } else {
      toast.error('Failed to transfer table');
    }
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader
        title="Floor & Tables"
        rightAction={
          <button
            type="button"
            onClick={loadFloor}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-xs font-bold hover:bg-muted"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        }
      />

      <div className="p-4 sm:p-6 md:px-8 max-w-7xl mx-auto space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form onSubmit={addZone} className="bg-card border border-border rounded-2xl p-4 flex items-center gap-3">
            <input
              type="text"
              value={zoneName}
              onChange={(e) => setZoneName(e.target.value)}
              placeholder="New Zone (e.g. Main Hall, Patio, VIP)"
              className="flex-1 px-3 h-10 rounded-lg border border-input bg-background text-sm"
              required
            />
            <button type="submit" className="px-4 h-10 rounded-lg bg-primary text-primary-foreground text-xs font-bold flex items-center gap-1">
              <Plus size={14} /> Add Zone
            </button>
          </form>

          <form onSubmit={addTable} className="bg-card border border-border rounded-2xl p-4 grid grid-cols-4 gap-2">
            <input
              type="text"
              value={tableForm.table_number}
              onChange={(e) => setTableForm({ ...tableForm, table_number: e.target.value })}
              placeholder="Table # (e.g. T1)"
              className="px-3 h-10 rounded-lg border border-input bg-background text-sm"
              required
            />
            <select
              value={tableForm.zone_id}
              onChange={(e) => setTableForm({ ...tableForm, zone_id: e.target.value })}
              className="px-2 h-10 rounded-lg border border-input bg-background text-xs"
            >
              <option value="">No Zone</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>{z.name}</option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              max={50}
              value={tableForm.capacity}
              onChange={(e) => setTableForm({ ...tableForm, capacity: e.target.value })}
              placeholder="Seats"
              className="px-3 h-10 rounded-lg border border-input bg-background text-sm"
            />
            <button type="submit" className="px-3 h-10 rounded-lg bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center gap-1">
              <Plus size={14} /> Add Table
            </button>
          </form>
        </div>

        {/* Tables Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {tables.map((t) => {
            const statusColor =
              t.status === 'Occupied'
                ? 'border-rose-500/40 bg-rose-500/5'
                : t.status === 'Reserved'
                  ? 'border-amber-500/40 bg-amber-500/5'
                  : t.status === 'Cleaning'
                    ? 'border-blue-500/40 bg-blue-500/5'
                    : 'border-emerald-500/40 bg-emerald-500/5';
            return (
              <div key={t.id} className={`rounded-2xl border p-4 space-y-3 bg-card ${statusColor}`}>
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="font-black text-base text-foreground">Table {t.table_number}</h4>
                    <p className="text-xs text-muted-foreground">
                      {t.zone?.name || 'General Floor'} · <Users size={11} className="inline" /> {t.capacity} seats
                    </p>
                  </div>
                  <select
                    value={t.status}
                    onChange={(e) => changeStatus(t.id, e.target.value)}
                    className="px-2 py-1 rounded-lg border border-border bg-background text-[11px] font-bold"
                  >
                    {TABLE_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                {t.active_order && (
                  <div className="rounded-xl bg-background border border-border p-2.5 text-xs space-y-1">
                    <div className="flex justify-between font-bold">
                      <span className="font-mono">{t.active_order.order_number}</span>
                      <span>{formatCurrency(Number(t.active_order.total || 0))}</span>
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Status: {t.active_order.status} · {(t.active_order.items || []).length} item(s)
                    </div>
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => router.visit(`/restaurant/pos?table_id=${t.id}`)}
                    className="flex-1 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center gap-1"
                  >
                    <UtensilsCrossed size={12} /> {t.active_order ? 'Manage / Pay' : 'Open Order'}
                  </button>
                  {t.active_order && (
                    <button
                      type="button"
                      onClick={() => setTransferTarget({ orderId: t.active_order.id, fromTable: t.table_number, targetId: '' })}
                      className="px-2.5 py-2 rounded-lg border border-border bg-background hover:bg-muted text-xs font-bold"
                      title="Transfer Table"
                    >
                      <ArrowRightLeft size={13} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {tables.length === 0 && !loading && (
            <div className="col-span-full py-12 text-center text-sm text-muted-foreground bg-card border border-border rounded-2xl">
              No dining tables configured yet. Add a zone and tables above to start Dine-In service.
            </div>
          )}
        </div>
      </div>

      {transferTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleTransfer} className="bg-card border border-border rounded-2xl max-w-sm w-full p-6 space-y-4">
            <h3 className="font-bold text-base">Transfer From Table {transferTarget.fromTable}</h3>
            <select
              value={transferTarget.targetId}
              onChange={(e) => setTransferTarget({ ...transferTarget, targetId: e.target.value })}
              className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm"
              required
            >
              <option value="">Select Target Available Table</option>
              {tables
                .filter((tb) => tb.status === 'Available')
                .map((tb) => (
                  <option key={tb.id} value={tb.id}>Table {tb.table_number} ({tb.capacity} seats)</option>
                ))}
            </select>
            <div className="flex gap-2">
              <button type="button" onClick={() => setTransferTarget(null)} className="flex-1 py-2 rounded-lg bg-muted text-xs font-bold">Cancel</button>
              <button type="submit" className="flex-1 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold">Confirm Transfer</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

