import PageHeader from '@/components/PageHeader';
import { useEffect, useState } from 'react';
import { api as apiClient } from '@/api';
import { useAdmin } from '@/context/AdminContext';
import { Search, CheckCircle, Pause, Trash2, Eye, Briefcase } from 'lucide-react';
import { Link } from '@inertiajs/react';
import { toast } from 'sonner';
import { adminFetch } from '@/lib/adminApi';
import { type BusinessModelOption, resolveBusinessModelMeta, useBusinessModels } from '@/hooks/useBusinessModels';

export default function AdminStoresPage() {
  const { isSuperOwner } = useAdmin();
  const { businessModels: activeModels } = useBusinessModels();
  const [adminModels, setAdminModels] = useState<BusinessModelOption[]>([]);
  const [stores, setStores] = useState<any[]>([]);
  const [licenses, setLicenses] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [selectedStore, setSelectedStore] = useState<any>(null);
  const [showDetail, setShowDetail] = useState(false);

  const availableModels = adminModels.length > 0 ? adminModels : activeModels;

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    const [{ data: storeData }, { data: licData }, adminModelRes] = await Promise.all([
      apiClient.from('stores').select('*, profiles!stores_owner_user_id_fkey(email, full_name, phone)').order('created_at', { ascending: false }),
      apiClient.from('licenses').select('*, plans(name)'),
      adminFetch<BusinessModelOption[]>('/api/admin/business-models').catch(() => []),
    ]);
    setStores(Array.isArray(storeData) ? storeData : []);
    setLicenses(Array.isArray(licData) ? licData : []);
    if (Array.isArray(adminModelRes) && adminModelRes.length > 0) {
      setAdminModels(adminModelRes);
    }
    setLoading(false);
  };

  const updateStoreModule = async (store: any, newModule: string) => {
    const matched = availableModels.find((m) => m.slug === newModule);
    const isPharmacy = newModule === 'pharmacy' || Boolean(matched?.has_pharmacy_module);
    const { error } = await apiClient
      .from('stores')
      .update({
        business_type: newModule,
        has_pharmacy_module: isPharmacy
      } as any)
      .eq('id', store.id);

    if (error) {
      toast.error('Failed to update store module');
      return;
    }

    toast.success(`Updated "${store.store_name}" module to ${getModuleBadge(newModule).label}`);
    setStores(prev => prev.map((s: any) => s.id === store.id ? { ...s, business_type: newModule, has_pharmacy_module: isPharmacy } : s));
    if (selectedStore?.id === store.id) {
      setSelectedStore((prev: any) => prev ? { ...prev, business_type: newModule, has_pharmacy_module: isPharmacy } : null);
    }
  };

  // Owner-level license lookup: find license by owner_user_id
  const getLicense = (storeId: string) => {
    const store = stores.find((s: any) => s.id === storeId);
    if (!store) return null;
    // Find license by owner_user_id
    return licenses.find((l: any) => l.owner_user_id === store.owner_user_id) || null;
  };

  const updateLicenseStatus = async (storeId: string, status: string) => {
    const store = stores.find((s: any) => s.id === storeId);
    if (!store) { toast.error('Store not found'); return; }

    const license = getLicense(storeId);
    if (!license) { toast.error('No owner license found'); return; }

    const [{ error: licenseError }, { error: subError }] = await Promise.all([
      apiClient.from('licenses').update({ status } as any).eq('id', license.id),
      apiClient.from('subscriptions').update({ status } as any).eq('owner_user_id', store.owner_user_id),
    ]);

    if (licenseError || subError) {
      toast.error('Failed to update owner license status');
    } else {
      toast.success(`Owner license ${status}`);
      loadData();
    }
  };

  const deleteStore = async (storeId: string) => {
    if (!isSuperOwner) { toast.error('Only Super Owners can delete stores'); return; }
    if (!confirm('Are you sure? This will permanently delete the store and all its data.')) return;
    const { error } = await apiClient.from('stores').delete().eq('id', storeId);
    if (error) toast.error('Failed to delete'); else { toast.success('Store deleted'); loadData(); }
  };

  const filtered = stores.filter((s: any) => {
    const matchesSearch =
      s.store_name.toLowerCase().includes(search.toLowerCase()) ||
      s.profiles?.email?.toLowerCase().includes(search.toLowerCase());
    const storeModule = s.business_type || 'standard_retail';
    const matchesModule = moduleFilter === 'all' || storeModule === moduleFilter;
    return matchesSearch && matchesModule;
  });

  const getModuleBadge = (storeOrType?: any) => {
    const businessType = typeof storeOrType === 'string' ? storeOrType : storeOrType?.business_type;
    const hasPharmacy = typeof storeOrType === 'object' ? Boolean(storeOrType?.has_pharmacy_module) : false;
    const meta = resolveBusinessModelMeta(availableModels, businessType, hasPharmacy);
    return {
      label: meta.name,
      className: `border ${meta.badgeClass}`,
    };
  };

  const getEffectiveLicenseStatus = (license: any): string => {
    if (!license) return 'none';
    const raw = String(license.status || '').toLowerCase();
    if (raw === 'suspended' || raw === 'cancelled' || raw === 'canceled') {
      return raw;
    }
    if (license.expiry_date) {
      const clean = String(license.expiry_date).split('T')[0].split(' ')[0];
      const parts = clean.split('-').map(Number);
      const expiryMs = parts.length === 3 && !parts.some(isNaN)
        ? new Date(parts[0], parts[1] - 1, parts[2]).getTime()
        : new Date(license.expiry_date).getTime();
      if (!isNaN(expiryMs)) {
        const daysLeft = Math.ceil((expiryMs - Date.now()) / (1000 * 60 * 60 * 24));
        return daysLeft >= 0 ? 'active' : 'expired';
      }
    }
    return raw || 'active';
  };

  const getStatusBadge = (license: any) => {
    if (!license) return <span className="px-2 py-0.5 rounded-full text-xs bg-gray-500/20 text-gray-400">No License</span>;
    const effectiveStatus = getEffectiveLicenseStatus(license);
    const colors: Record<string, string> = {
      active: 'bg-green-500/20 text-green-400',
      suspended: 'bg-yellow-500/20 text-yellow-400',
      expired: 'bg-red-500/20 text-red-400',
      cancelled: 'bg-gray-500/20 text-gray-400',
    };
    return <span className={`px-2 py-0.5 rounded-full text-xs ${colors[effectiveStatus] || colors.cancelled}`}>{effectiveStatus}</span>;
  };

  if (loading) return <div className="flex items-center justify-center h-64"><div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div className="p-4 sm:p-6 lg:px-8 space-y-6 max-w-7xl mx-auto w-full">
      <PageHeader title="Stores Management" />
      <div className="flex items-center justify-between">
        <div>
                    <p className="text-muted-foreground text-sm">{stores.length} total stores</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative max-w-sm flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search stores..." className="w-full pl-10 pr-4 py-2 rounded-lg bg-card border border-border text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-[hsl(145,63%,42%)]" />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={moduleFilter}
            onChange={e => setModuleFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-card border border-border text-foreground text-sm focus:outline-none focus:ring-1 focus:ring-[hsl(145,63%,42%)]"
          >
            <option value="all">All Modules ({stores.length})</option>
            {availableModels.map((mod) => (
              <option key={mod.slug} value={mod.slug}>
                {mod.name} ({stores.filter((s: any) => (s.business_type || 'standard_retail') === mod.slug).length})
              </option>
            ))}
          </select>
          <Link
            href="/admin/business-models"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary/15 text-primary text-xs font-semibold hover:bg-primary/25 transition-colors"
          >
            <Briefcase size={14} /> Manage Business Models
          </Link>
        </div>
      </div>

      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border">
                {['Store Name', 'Module / Type', 'Owner', 'Phone', 'Location', 'Plan', 'License', 'Expiry', 'Actions'].map(h => (
                  <th key={h} className="text-left py-3 px-4 text-xs font-medium text-muted-foreground  capitalize">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((store: any) => {
                const lic = getLicense(store.id);
                const modBadge = getModuleBadge(store.business_type);
                return (
                  <tr key={store.id} className="border-b border-border last:border-0 hover:bg-muted/50">
                    <td className="py-3 px-4 text-sm text-foreground font-medium">{store.store_name}</td>
                    <td className="py-3 px-4">
                      <select
                        value={store.business_type || 'standard_retail'}
                        onChange={e => updateStoreModule(store, e.target.value)}
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer focus:outline-none ${modBadge.className}`}
                        title="Change Store Module / Business Type"
                      >
                        {availableModels.map((mod) => (
                          <option key={mod.slug} value={mod.slug} className="bg-card text-foreground">
                            {mod.name}{!mod.is_active ? ' (Inactive)' : ''}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-sm text-muted-foreground">{store.profiles?.email || '—'}</td>
                    <td className="py-3 px-4 text-sm text-muted-foreground">{store.phone || '—'}</td>
                    <td className="py-3 px-4 text-sm text-muted-foreground">{store.location || '—'}</td>
                    <td className="py-3 px-4 text-sm text-muted-foreground">{lic?.plans?.name || '—'}</td>
                    <td className="py-3 px-4">{getStatusBadge(lic)}</td>
                    <td className="py-3 px-4 text-sm text-muted-foreground">{lic?.expiry_date || '—'}</td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1">
                        <button onClick={() => { setSelectedStore(store); setShowDetail(true); }} className="p-1.5 rounded hover:bg-muted/80 text-muted-foreground" title="View"><Eye size={16} /></button>
                        <button onClick={() => updateLicenseStatus(store.id, 'active')} className="p-1.5 rounded hover:bg-green-500/10 text-green-400" title="Activate"><CheckCircle size={16} /></button>
                        <button onClick={() => updateLicenseStatus(store.id, 'suspended')} className="p-1.5 rounded hover:bg-yellow-500/10 text-yellow-400" title="Suspend"><Pause size={16} /></button>
                        {isSuperOwner && (
                          <button onClick={() => deleteStore(store.id)} className="p-1.5 rounded hover:bg-red-500/10 text-red-400" title="Delete"><Trash2 size={16} /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr><td colSpan={8} className="py-8 text-center text-muted-foreground">No stores found</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Store Detail Modal */}
      {showDetail && selectedStore && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={() => setShowDetail(false)}>
          <div className="bg-card rounded-2xl sm:rounded-3xl border border-border max-w-lg w-full p-6 shadow-2xl animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
            <h2 className="text-xl font-bold text-foreground mb-4 capitalize">{selectedStore.store_name}</h2>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Active Module</span>
                <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${getModuleBadge(selectedStore).className}`}>
                  {getModuleBadge(selectedStore).label}
                </span>
              </div>
              <div className="flex justify-between"><span className="text-muted-foreground">Owner</span><span className="text-foreground">{selectedStore.profiles?.full_name || selectedStore.profiles?.email}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Email</span><span className="text-foreground">{selectedStore.profiles?.email}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Phone</span><span className="text-foreground">{selectedStore.phone || '—'}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Location</span><span className="text-foreground">{selectedStore.location || '—'}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Currency</span><span className="text-foreground">{selectedStore.currency}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Store Code</span><span className="text-foreground">{selectedStore.store_code || '—'}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Created</span><span className="text-foreground">{new Date(selectedStore.created_at).toLocaleDateString()}</span></div>
              {(() => { const lic = getLicense(selectedStore.id); return lic ? (
                <>
                  <hr className="border-border" />
                  <div className="flex justify-between"><span className="text-muted-foreground">License Key</span><span className="text-foreground font-mono text-xs">{lic.license_key}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Plan</span><span className="text-foreground">{lic.plans?.name}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">License Status</span>{getStatusBadge(lic)}</div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Expiry</span><span className="text-foreground">{lic.expiry_date}</span></div>
                  <p className="text-xs text-muted-foreground mt-1">This license belongs to the owner account and covers all their stores.</p>
                </>
              ) : null; })()}
            </div>
            <button onClick={() => setShowDetail(false)} className="mt-6 w-full py-2.5 rounded-lg bg-muted text-foreground hover:bg-accent transition-colors">Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
