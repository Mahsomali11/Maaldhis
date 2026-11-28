import PageHeader from '@/components/PageHeader';
import { useEffect, useState } from 'react';
import { api as apiClient } from '@/api';
import { adminFetch } from '@/lib/adminApi';
import { Search, Sliders, X, ShieldCheck, Building2, GitBranch } from 'lucide-react';
import { toast } from 'sonner';

export default function AdminUsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [policyUser, setPolicyUser] = useState<any | null>(null);
  const [allowanceType, setAllowanceType] = useState<'default' | 'custom' | 'unlimited'>('default');
  const [maxStoresInput, setMaxStoresInput] = useState('2');
  const [multiStoreMode, setMultiStoreMode] = useState<'branch_only' | 'independent'>('branch_only');
  const [savingPolicy, setSavingPolicy] = useState(false);

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    // Get all profiles with their store associations
    const { data: profiles } = await apiClient.from('profiles').select('*').order('created_at', { ascending: false });
    const { data: stores } = await apiClient.from('stores').select('id, store_name, owner_user_id');
    const { data: staff } = await apiClient.from('staff_accounts').select('*');

    const enriched = (profiles || []).map((p: any) => {
      const ownedStores = (stores || []).filter((s: any) => s.owner_user_id === p.id);
      const staffEntry = (staff || []).find((s: any) => s.email === p.email || s.user_id === p.id);
      return {
        ...p,
        owned_count: ownedStores.length,
        store_name: ownedStores[0]?.store_name || staffEntry?.store_id || '—',
        role: ownedStores.length > 0 ? 'Owner' : staffEntry?.role || 'User',
        is_owner: ownedStores.length > 0,
      };
    });

    setUsers(enriched);
    setLoading(false);
  };

  const openPolicyModal = (u: any) => {
    setPolicyUser(u);
    if (u.is_unlimited_stores) {
      setAllowanceType('unlimited');
      setMaxStoresInput('5');
    } else if (u.max_stores_override && Number(u.max_stores_override) > 1) {
      setAllowanceType('custom');
      setMaxStoresInput(String(u.max_stores_override));
    } else {
      setAllowanceType('default');
      setMaxStoresInput('1');
    }
    setMultiStoreMode(u.multi_store_mode === 'independent' ? 'independent' : 'branch_only');
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policyUser || savingPolicy) return;
    setSavingPolicy(true);
    try {
      const payload = {
        is_unlimited_stores: allowanceType === 'unlimited',
        max_stores_override: allowanceType === 'unlimited' ? null : (allowanceType === 'default' ? 1 : Math.max(1, parseInt(maxStoresInput || '1', 10))),
        multi_store_mode: multiStoreMode,
      };
      await adminFetch(`/api/admin/users/${policyUser.id}/multi-store-policy`, {
        method: 'POST',
        body: payload,
      });
      toast.success(`Updated multi-store policy for ${policyUser.full_name || policyUser.email}`);
      setPolicyUser(null);
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update multi-store policy');
    } finally {
      setSavingPolicy(false);
    }
  };

  const filtered = users.filter((u: any) =>
    u.full_name?.toLowerCase().includes(search.toLowerCase()) ||
    u.email?.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) return <div className="flex items-center justify-center h-64"><div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div className="p-4 sm:p-6 lg:px-8 space-y-6 max-w-7xl mx-auto w-full">
      <PageHeader title="User Management" />
            <div className="relative max-w-sm">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search users..." className="w-full pl-10 pr-4 py-2 rounded-lg bg-card border border-border text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-[hsl(145,63%,42%)]" />
      </div>
      <div className="bg-card rounded-xl border border-border overflow-x-auto">
        <table className="w-full">
          <thead><tr className="border-b border-border">
            {['Name', 'Email', 'Phone', 'Store', 'Role', 'Multi-Store Policy', 'Joined', 'Actions'].map(h => <th key={h} className="text-left py-3 px-4 text-xs font-medium text-muted-foreground  capitalize">{h}</th>)}
          </tr></thead>
          <tbody>
            {filtered.map((u: any) => {
              const limitLabel = u.is_unlimited_stores
                ? 'Unlimited'
                : `${u.max_stores_override && Number(u.max_stores_override) >= 1 ? u.max_stores_override : 1} Store${(u.max_stores_override || 1) > 1 ? 's' : ''}`;
              const modeLabel = u.multi_store_mode === 'independent' ? 'Independent' : 'Branch Only';
              return (
                <tr key={u.id} className="border-b border-border last:border-0 hover:bg-muted/50">
                  <td className="py-3 px-4 text-sm text-foreground">{u.full_name || '—'}</td>
                  <td className="py-3 px-4 text-sm text-muted-foreground">{u.email}</td>
                  <td className="py-3 px-4 text-sm text-muted-foreground">{u.phone || '—'}</td>
                  <td className="py-3 px-4 text-sm text-muted-foreground">{u.store_name}</td>
                  <td className="py-3 px-4"><span className="px-2 py-0.5 rounded-full text-xs bg-blue-500/20 text-blue-400 capitalize">{u.role}</span></td>
                  <td className="py-3 px-4 text-xs">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-semibold text-foreground">{limitLabel} ({u.owned_count || 0} used)</span>
                      <span className="text-muted-foreground">{modeLabel}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-sm text-muted-foreground">{new Date(u.created_at).toLocaleDateString()}</td>
                  <td className="py-3 px-4">
                    <button
                      onClick={() => openPolicyModal(u)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary text-xs font-semibold transition-colors"
                    >
                      <Sliders size={13} /> Multi-Store
                    </button>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-muted-foreground">No users found</td></tr>}
          </tbody>
        </table>
      </div>

      {/* Super Admin Per-User Multi-Store Override Modal */}
      {policyUser && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setPolicyUser(null)}>
          <div className="w-full max-w-lg bg-card rounded-2xl border border-border shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-muted/20">
              <div className="flex items-center gap-2.5">
                <ShieldCheck size={18} className="text-primary" />
                <h3 className="text-base font-bold text-foreground">Per-User Multi-Store Override</h3>
              </div>
              <button onClick={() => setPolicyUser(null)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground">
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSavePolicy} className="p-6 space-y-5">
              <div className="bg-muted/30 border border-border rounded-xl p-3 text-sm">
                <p className="font-bold text-foreground">{policyUser.full_name || policyUser.email}</p>
                <p className="text-xs text-muted-foreground">{policyUser.email} • Currently owns {policyUser.owned_count || 0} store(s)</p>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Store Allowance</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { key: 'default', label: 'Default (1 Store)' },
                    { key: 'custom', label: 'Custom Max' },
                    { key: 'unlimited', label: 'Unlimited' },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setAllowanceType(opt.key as any)}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-all ${
                        allowanceType === opt.key
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background text-foreground border-border hover:bg-muted'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {allowanceType === 'custom' && (
                  <div className="pt-2">
                    <label className="text-xs font-semibold text-foreground block mb-1">Maximum Allowed Stores</label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={maxStoresInput}
                      onChange={e => setMaxStoresInput(e.target.value)}
                      className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm text-foreground"
                      required
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Multi-Store Creation Mode</label>
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setMultiStoreMode('branch_only')}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 ${
                      multiStoreMode === 'branch_only'
                        ? 'bg-primary/10 border-primary'
                        : 'bg-background border-border hover:bg-muted/40'
                    }`}
                  >
                    <GitBranch size={18} className="text-primary shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-bold text-foreground">Branch / Same-Brand Mode</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        New stores must start with the owner&apos;s first store name and are locked to the same business type.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMultiStoreMode('independent')}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 ${
                      multiStoreMode === 'independent'
                        ? 'bg-primary/10 border-primary'
                        : 'bg-background border-border hover:bg-muted/40'
                    }`}
                  >
                    <Building2 size={18} className="text-primary shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-bold text-foreground">Independent Multi-Business Mode</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Owner can create stores with custom names and independent business models (Retail, Pharmacy, Dental, HRM).
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setPolicyUser(null)} className="px-4 py-2 rounded-lg bg-muted text-foreground text-sm font-semibold">
                  Cancel
                </button>
                <button type="submit" disabled={savingPolicy} className="px-5 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-bold disabled:opacity-50">
                  {savingPolicy ? 'Saving...' : 'Save Policy'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
