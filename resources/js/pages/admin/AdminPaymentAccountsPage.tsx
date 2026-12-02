import { useCallback, useEffect, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import { csrfFetch } from '@/api';
import { toast } from 'sonner';
import {
  Wallet, Plus, Edit2, Power, Trash2, RefreshCw,
  CheckCircle2, XCircle, Building2, Smartphone, Banknote, CreditCard
} from 'lucide-react';

export interface PlatformPaymentAccount {
  id: string;
  account_name: string;
  account_type: 'mobile_money' | 'merchant' | 'bank' | 'cash' | 'card' | 'other';
  provider_name?: string | null;
  account_number?: string | null;
  currency: string;
  is_active: boolean;
  notes?: string | null;
  payments_count?: number;
  total_received?: number;
  created_at?: string;
}

const ACCOUNT_TYPES = [
  { value: 'mobile_money', label: 'Mobile Money' },
  { value: 'merchant', label: 'Merchant / Paybill' },
  { value: 'bank', label: 'Bank Account' },
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card / Gateway' },
  { value: 'other', label: 'Other' },
] as const;

export default function AdminPaymentAccountsPage() {
  const [accounts, setAccounts] = useState<PlatformPaymentAccount[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [form, setForm] = useState({
    account_name: '',
    account_type: 'mobile_money' as PlatformPaymentAccount['account_type'],
    provider_name: '',
    account_number: '',
    notes: '',
    is_active: true,
  });

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/payment-accounts', {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        setAccounts(Array.isArray(data?.accounts) ? data.accounts : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const resetForm = () => {
    setEditingId(null);
    setForm({
      account_name: '',
      account_type: 'mobile_money',
      provider_name: '',
      account_number: '',
      notes: '',
      is_active: true,
    });
  };

  const startEdit = (acc: PlatformPaymentAccount) => {
    setEditingId(acc.id);
    setForm({
      account_name: acc.account_name,
      account_type: acc.account_type || 'mobile_money',
      provider_name: acc.provider_name || '',
      account_number: acc.account_number || '',
      notes: acc.notes || '',
      is_active: acc.is_active,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.account_name.trim()) {
      toast.error('Account name is required.');
      return;
    }

    setSaving(true);
    try {
      const url = editingId ? `/api/admin/payment-accounts/${editingId}` : '/api/admin/payment-accounts';
      const method = editingId ? 'PUT' : 'POST';
      const res = await csrfFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          account_name: form.account_name.trim(),
          account_type: form.account_type,
          provider_name: form.provider_name.trim() || null,
          account_number: form.account_number.trim() || null,
          notes: form.notes.trim() || null,
          is_active: form.is_active,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.message || 'Failed to save payment account.');
        return;
      }
      toast.success(editingId ? 'Payment account updated.' : 'Payment account created.');
      resetForm();
      await loadAccounts();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save payment account.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (acc: PlatformPaymentAccount) => {
    try {
      const res = await csrfFetch(`/api/admin/payment-accounts/${acc.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ is_active: !acc.is_active }),
      });
      if (!res.ok) {
        toast.error('Failed to update account status.');
        return;
      }
      toast.success(!acc.is_active ? 'Account activated.' : 'Account deactivated.');
      await loadAccounts();
    } catch {
      toast.error('Failed to update account status.');
    }
  };

  const handleDelete = async (acc: PlatformPaymentAccount) => {
    try {
      const res = await csrfFetch(`/api/admin/payment-accounts/${acc.id}`, {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.message || 'Failed to remove payment account.');
        return;
      }
      toast.success(data?.message || 'Payment account deleted.');
      if (editingId === acc.id) resetForm();
      await loadAccounts();
    } catch {
      toast.error('Failed to remove payment account.');
    }
  };

  const renderTypeIcon = (type: string) => {
    if (type === 'bank') return <Building2 size={15} className="text-blue-500" />;
    if (type === 'cash') return <Banknote size={15} className="text-emerald-500" />;
    if (type === 'card') return <CreditCard size={15} className="text-purple-500" />;
    return <Smartphone size={15} className="text-amber-500" />;
  };

  const totalCollected = accounts.reduce((s, a) => s + Number(a.total_received || 0), 0);
  const activeCount = accounts.filter((a) => a.is_active).length;

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader
        title="Platform Payment Accounts"
        rightAction={
          <button
            type="button"
            onClick={loadAccounts}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-card border border-border text-xs font-bold hover:bg-muted"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        }
      />

      <div className="p-4 sm:p-6 md:px-8 max-w-7xl mx-auto space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-card border border-border rounded-xl p-4">
            <span className="text-xs font-bold text-muted-foreground uppercase">Total Accounts</span>
            <div className="text-2xl font-bold mt-1">{accounts.length}</div>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <span className="text-xs font-bold text-muted-foreground uppercase">Active Accounts</span>
            <div className="text-2xl font-bold text-emerald-500 mt-1">{activeCount}</div>
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <span className="text-xs font-bold text-muted-foreground uppercase">Total License Collections (USD)</span>
            <div className="text-2xl font-bold text-primary mt-1">${totalCollected.toFixed(2)}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Form */}
          <form onSubmit={handleSubmit} className="bg-card border border-border rounded-xl p-5 space-y-4 h-fit">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Wallet size={18} className="text-primary" />
                <span>{editingId ? 'Edit Payment Account' : 'Add Payment Account'}</span>
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs text-muted-foreground hover:text-foreground font-semibold"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5">
                Account Name <span className="text-destructive">*</span>
              </label>
              <input
                type="text"
                value={form.account_name}
                onChange={(e) => setForm({ ...form, account_name: e.target.value })}
                placeholder="e.g., EVC Plus Merchant / Premier Bank USD"
                className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5">Type</label>
                <select
                  value={form.account_type}
                  onChange={(e) => setForm({ ...form, account_type: e.target.value as PlatformPaymentAccount['account_type'] })}
                  className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm"
                >
                  {ACCOUNT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5">Currency</label>
                <input
                  type="text"
                  value="USD ($)"
                  disabled
                  className="w-full px-3 h-10 rounded-lg border border-input bg-muted/50 text-sm font-bold text-muted-foreground"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5">Provider / Bank Name</label>
              <input
                type="text"
                value={form.provider_name}
                onChange={(e) => setForm({ ...form, provider_name: e.target.value })}
                placeholder="e.g., Hormuud, M-Pesa, Salaam Bank"
                className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5">Account / Till / Phone Number</label>
              <input
                type="text"
                value={form.account_number}
                onChange={(e) => setForm({ ...form, account_number: e.target.value })}
                placeholder="e.g., 123456 or +252..."
                className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5">Notes</label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Optional settlement instructions..."
                className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                className="rounded border-input"
              />
              <span>Active (available for license settlements)</span>
            </label>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-bold hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <Plus size={16} />
              <span>{saving ? 'Saving...' : editingId ? 'Update Account' : 'Create Account'}</span>
            </button>
          </form>

          {/* Accounts Table */}
          <div className="lg:col-span-2 bg-card border border-border rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
                  <tr>
                    <th className="py-3 px-4">Account</th>
                    <th className="py-3 px-4">Provider / Number</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Collected</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {loading ? (
                    <tr><td colSpan={5} className="py-12 text-center text-muted-foreground">Loading payment accounts...</td></tr>
                  ) : accounts.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-muted-foreground">
                        <Wallet size={28} className="mx-auto mb-2 opacity-40" />
                        No platform payment accounts configured yet. Add one to start recording license settlements.
                      </td>
                    </tr>
                  ) : (
                    accounts.map((acc) => (
                      <tr key={acc.id} className="hover:bg-muted/20">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2 font-bold text-foreground">
                            {renderTypeIcon(acc.account_type)}
                            <span>{acc.account_name}</span>
                          </div>
                          <div className="text-[11px] text-muted-foreground capitalize mt-0.5">
                            {acc.account_type.replace('_', ' ')} · {acc.currency || '$'}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground">{acc.provider_name || '—'}</div>
                          <div className="font-mono text-[11px] text-muted-foreground">{acc.account_number || '—'}</div>
                        </td>
                        <td className="py-3 px-4">
                          {acc.is_active ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-500">
                              <CheckCircle2 size={11} /> Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-muted text-muted-foreground">
                              <XCircle size={11} /> Inactive
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold">
                          <div>${Number(acc.total_received || 0).toFixed(2)}</div>
                          <div className="text-[10px] text-muted-foreground font-normal">
                            {acc.payments_count || 0} payment{(acc.payments_count || 0) === 1 ? '' : 's'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEdit(acc)}
                              title="Edit Account"
                              className="p-1.5 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleActive(acc)}
                              title={acc.is_active ? 'Deactivate' : 'Activate'}
                              className="p-1.5 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground"
                            >
                              <Power size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(acc)}
                              title="Delete / Deactivate"
                              className="p-1.5 rounded-lg border border-border hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

