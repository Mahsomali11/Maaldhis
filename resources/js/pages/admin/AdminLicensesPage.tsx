import PageHeader from '@/components/PageHeader';
import { useEffect, useState, useCallback, useMemo } from 'react';
import { api as apiClient } from '@/api';
import { useAdmin } from '@/context/AdminContext';
import { toast } from 'sonner';
import {
  Plus, Search, RefreshCw, Users, Store, Trash2, History, FileText,
  CreditCard, AlertTriangle, CheckCircle2, Clock, TrendingUp, Calendar, X, DollarSign
} from 'lucide-react';
import { format, addDays, addMonths, addYears, differenceInDays } from 'date-fns';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { adminFetch } from '@/lib/adminApi';
import { resolveBusinessModelMeta, useBusinessModels } from '@/hooks/useBusinessModels';
import LicenseStatementModal from '@/components/admin/LicenseStatementModal';

type BillingStatus = 'paid' | 'credit' | 'warning_extend';

interface LicenseAuditSummary {
  payments_count: number;
  extensions_count: number;
  upgrades_count: number;
  paid_extensions_count: number;
  credit_extensions_count: number;
  warning_extensions_count: number;
  total_paid_amount: number;
  last_billing_status?: BillingStatus | null;
  last_event_at?: string | null;
}

interface LicenseAuditEvent {
  id: string;
  source: string;
  event_type: 'extension' | 'upgrade' | 'payment' | string;
  action: string;
  title: string;
  billing_status?: BillingStatus | null;
  amount?: number | null;
  old_plan_name?: string | null;
  new_plan_name?: string | null;
  old_expiry_date?: string | null;
  new_expiry_date?: string | null;
  duration_label?: string | null;
  notes?: string | null;
  reference_number?: string | null;
  store_name?: string | null;
  actor_name?: string | null;
  status?: string;
  created_at: string;
}

const BILLING_STATUS_OPTIONS: Array<{
  value: BillingStatus;
  label: string;
  description: string;
  badgeClass: string;
  cardActiveClass: string;
}> = [
  {
    value: 'paid',
    label: 'Paid',
    description: 'Payment received & recorded',
    badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    cardActiveClass: 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/40',
  },
  {
    value: 'credit',
    label: 'Credit',
    description: 'Unpaid / recorded as credit debt',
    badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    cardActiveClass: 'border-amber-500 bg-amber-500/10 ring-1 ring-amber-500/40',
  },
  {
    value: 'warning_extend',
    label: 'Warning Extend',
    description: 'Grace extension without payment yet',
    badgeClass: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
    cardActiveClass: 'border-rose-500 bg-rose-500/10 ring-1 ring-rose-500/40',
  },
];

function renderBillingBadge(status?: string | null) {
  if (!status) return null;
  const opt = BILLING_STATUS_OPTIONS.find((o) => o.value === status);
  if (!opt) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-muted text-muted-foreground border-border">
        {status.replace('_', ' ')}
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${opt.badgeClass}`}>
      {opt.label}
    </span>
  );
}

export default function AdminLicensesPage() {
  const { admin, isSuperOwner } = useAdmin();
  const { businessModels } = useBusinessModels();
  const [licenses, setLicenses] = useState<any[]>([]);
  const [allStores, setAllStores] = useState<any[]>([]);
  const [profiles, setProfiles] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [auditSummaries, setAuditSummaries] = useState<Record<string, LicenseAuditSummary>>({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [showExtend, setShowExtend] = useState<any>(null);
  const [showChangePlan, setShowChangePlan] = useState<any>(null);
  const [showDetail, setShowDetail] = useState<any>(null);
  const [showHistory, setShowHistory] = useState<any>(null);
  const [statementLicenseId, setStatementLicenseId] = useState<string | null>(null);
  const [historyData, setHistoryData] = useState<{ summary: LicenseAuditSummary; events: LicenseAuditEvent[] } | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'extension' | 'payment' | 'upgrade'>('all');
  const [form, setForm] = useState({ owner_user_id: '', plan_id: '', duration: '30' });

  // Extend modal state
  const [extendMode, setExtendMode] = useState<'duration' | 'exact'>('duration');
  const [extendDays, setExtendDays] = useState('0');
  const [extendMonths, setExtendMonths] = useState('0');
  const [extendYears, setExtendYears] = useState('0');
  const [extendExactDate, setExtendExactDate] = useState('');
  const [extendStartFrom, setExtendStartFrom] = useState<'expiry' | 'today' | 'custom'>('expiry');
  const [extendCustomStart, setExtendCustomStart] = useState('');
  const [extendBillingStatus, setExtendBillingStatus] = useState<'' | BillingStatus>('');
  const [extendAmount, setExtendAmount] = useState('');
  const [extendNotes, setExtendNotes] = useState('');
  const [extendSubmitting, setExtendSubmitting] = useState(false);

  // Change plan modal state
  const [changePlanId, setChangePlanId] = useState('');
  const [changePlanExpiryMode, setChangePlanExpiryMode] = useState<'default' | 'custom_duration' | 'custom_date'>('default');
  const [changePlanDays, setChangePlanDays] = useState('0');
  const [changePlanMonths, setChangePlanMonths] = useState('1');
  const [changePlanYears, setChangePlanYears] = useState('0');
  const [changePlanExactDate, setChangePlanExactDate] = useState('');
  const [changePlanBillingStatus, setChangePlanBillingStatus] = useState<'' | BillingStatus>('');
  const [changePlanAmount, setChangePlanAmount] = useState('');
  const [changePlanNotes, setChangePlanNotes] = useState('');
  const [changePlanSubmitting, setChangePlanSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    const [{ data: lic }, { data: st }, { data: pl }, { data: prof }, summaryPayload] = await Promise.all([
      apiClient.from('licenses').select('*, plans(name)').order('created_at', { ascending: false }),
      apiClient.from('stores').select('id, store_name, owner_user_id, business_type, has_pharmacy_module'),
      apiClient.from('plans').select('*').eq('is_active', true),
      apiClient.from('profiles').select('id, email, full_name'),
      adminFetch<{ summaries: Record<string, LicenseAuditSummary> }>('/api/admin/licenses/audit-summaries').catch(() => ({ summaries: {} })),
    ]);
    setLicenses(Array.isArray(lic) ? lic : []);
    setAllStores(Array.isArray(st) ? st : []);
    setPlans(Array.isArray(pl) ? pl : []);
    setProfiles(Array.isArray(prof) ? prof : []);
    setAuditSummaries(summaryPayload?.summaries && typeof summaryPayload.summaries === 'object' ? summaryPayload.summaries : {});
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const generateKey = () => `ZHP-${Math.random().toString(36).substring(2, 6).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

  const formatDateStr = (val?: string | null): string => {
    if (!val) return '';
    return String(val).split('T')[0].split(' ')[0];
  };

  // Requirement 2: Days Left calculation: ceil((expiry_date - now()) in days)
  const getDaysLeft = useCallback((expiryDate?: string | null): number => {
    if (!expiryDate) return 999;
    const clean = formatDateStr(expiryDate);
    const parts = clean.split('-').map(Number);
    const expiryMs = parts.length === 3 && !parts.some(isNaN)
      ? new Date(parts[0], parts[1] - 1, parts[2]).getTime()
      : new Date(expiryDate).getTime();
    if (isNaN(expiryMs)) return 999;
    const diffDays = Math.ceil((expiryMs - Date.now()) / (1000 * 60 * 60 * 24));
    return diffDays === 0 ? 0 : diffDays;
  }, []);

  // Requirement 2: A license MUST be strictly 'active' whenever expiry_date >= now() (days_left >= 0) and status != 'suspended'
  const getEffectiveStatus = useCallback((lic: any): string => {
    if (!lic) return 'expired';
    const raw = String(lic.status || '').toLowerCase();
    if (raw === 'suspended' || raw === 'cancelled' || raw === 'canceled') {
      return raw;
    }
    return getDaysLeft(lic.expiry_date) >= 0 ? 'active' : 'expired';
  }, [getDaysLeft]);

  // Helper: get owner profile for a license
  const getOwnerProfile = (lic: any) => {
    return profiles.find((p: any) => p.id === lic.owner_user_id);
  };

  // Helper: get stores owned by a license's owner
  const getOwnerStores = (lic: any) => {
    return allStores.filter((s: any) => s.owner_user_id === lic.owner_user_id);
  };

  // Helper: get unique owners who don't have a license yet
  const ownersWithoutLicense = useMemo(() => {
    const licensedOwnerIds = new Set(licenses.map((l: any) => l.owner_user_id));
    // Only show owners who actually have stores
    const ownerIdsWithStores = new Set(allStores.map((s: any) => s.owner_user_id));
    return profiles.filter((p: any) => !licensedOwnerIds.has(p.id) && ownerIdsWithStores.has(p.id));
  }, [licenses, profiles, allStores]);

  // All owners (for create license, including those with stores)
  const allOwners = useMemo(() => {
    const ownerIdsWithStores = new Set(allStores.map((s: any) => s.owner_user_id));
    return profiles.filter((p: any) => ownerIdsWithStores.has(p.id));
  }, [profiles, allStores]);

  const createLicense = async () => {
    if (!form.owner_user_id || !form.plan_id) {
      toast.error('Owner and plan are required');
      return;
    }

    const plan = plans.find((p: any) => p.id === form.plan_id);
    const durationDays = parseInt(form.duration, 10) || 30;
    const startDate = new Date().toISOString().split('T')[0];
    const expiry = new Date();
    expiry.setDate(expiry.getDate() + durationDays);
    const expiryDate = expiry.toISOString().split('T')[0];

    // Check if owner already has a license
    const existingLicense = licenses.find((l: any) => l.owner_user_id === form.owner_user_id);

    const licensePatch = {
      plan_id: form.plan_id,
      start_date: startDate,
      expiry_date: expiryDate,
      status: 'active',
      max_users: plan?.max_users || 2,
      max_devices: plan?.max_devices || 1,
      features_enabled: plan?.features || {},
    };

    if (existingLicense) {
      // Update existing owner license
      const { error } = await apiClient.from('licenses').update(licensePatch as any).eq('id', existingLicense.id);
      if (error) {
        toast.error('Failed to update owner license');
        return;
      }
      // Also update subscription
      await apiClient.from('subscriptions').update({
        plan_id: form.plan_id,
        start_date: startDate,
        end_date: expiryDate,
        status: 'active',
      } as any).eq('owner_user_id', form.owner_user_id);

      toast.success('Owner license updated');
    } else {
      // Create new owner license
      const { error: licErr } = await apiClient.from('licenses').insert({
        owner_user_id: form.owner_user_id,
        license_key: generateKey(),
        ...licensePatch,
      } as any);

      if (licErr) {
        toast.error('Failed to create license');
        return;
      }

      // Create subscription too
      await apiClient.from('subscriptions').insert({
        owner_user_id: form.owner_user_id,
        plan_id: form.plan_id,
        start_date: startDate,
        end_date: expiryDate,
        billing_cycle: 'monthly',
        status: 'active',
      } as any);

      toast.success('Owner license created');
    }

    setShowCreate(false);
    loadData();
  };

  const updateStatus = async (id: string, status: string) => {
    const targetLicense = licenses.find((l: any) => l.id === id);
    if (!targetLicense) {
      toast.error('License not found');
      return;
    }

    const [{ error: licenseError }, { error: subError }] = await Promise.all([
      apiClient.from('licenses').update({ status } as any).eq('id', id),
      apiClient.from('subscriptions').update({ status } as any).eq('owner_user_id', targetLicense.owner_user_id),
    ]);

    if (licenseError || subError) {
      toast.error('Failed');
    } else {
      toast.success(`Owner license ${status}`);
      loadData();
    }
  };

  const deleteLicense = async (lic: any) => {
    if (!isSuperOwner) {
      toast.error('Only Super Admins can delete licenses');
      return;
    }
    if (!confirm('Are you sure you want to permanently delete this license?')) return;

    const { error } = await apiClient.from('licenses').delete().eq('id', lic.id);
    if (error) {
      toast.error((error as any)?.message || 'Failed to delete license');
    } else {
      await apiClient.from('subscriptions').delete().eq('owner_user_id', lic.owner_user_id);
      toast.success('License deleted successfully');
      loadData();
    }
  };

  // === EXTEND LICENSE (IMMEDIATE) ===
  const computeExtendPreview = useMemo(() => {
    if (!showExtend) return null;
    const currentExpiry = formatDateStr(showExtend.expiry_date);
    const isCurrentlyExpired = getDaysLeft(currentExpiry) < 0;

    if (extendMode === 'exact') {
      if (!extendExactDate) return null;
      const baseDate = isCurrentlyExpired ? new Date() : new Date(currentExpiry);
      const diffDays = Math.ceil((new Date(extendExactDate).getTime() - baseDate.getTime()) / (1000 * 60 * 60 * 24));
      return {
        currentExpiry,
        newExpiry: extendExactDate,
        durationLabel: `${diffDays} days from ${isCurrentlyExpired ? 'today' : 'current expiry'}`,
        startFrom: isCurrentlyExpired ? 'today' : 'current expiry',
      };
    }

    // Requirement 1: If current_expiry < now() (already expired), automatically set extension base start date to TODAY (now())
    const effectiveStartFrom = (isCurrentlyExpired && extendStartFrom === 'expiry') ? 'today' : extendStartFrom;

    let startDate: Date;
    if (effectiveStartFrom === 'today') startDate = new Date();
    else if (effectiveStartFrom === 'custom' && extendCustomStart) startDate = new Date(extendCustomStart);
    else startDate = new Date(currentExpiry);

    let result = startDate;
    const d = parseInt(extendDays) || 0;
    const m = parseInt(extendMonths) || 0;
    const y = parseInt(extendYears) || 0;
    if (d === 0 && m === 0 && y === 0) return null;

    if (y > 0) result = addYears(result, y);
    if (m > 0) result = addMonths(result, m);
    if (d > 0) result = addDays(result, d);

    const parts: string[] = [];
    if (y > 0) parts.push(`${y} year${y > 1 ? 's' : ''}`);
    if (m > 0) parts.push(`${m} month${m > 1 ? 's' : ''}`);
    if (d > 0) parts.push(`${d} day${d > 1 ? 's' : ''}`);

    return {
      currentExpiry,
      newExpiry: format(result, 'yyyy-MM-dd'),
      durationLabel: parts.join(', '),
      startFrom: effectiveStartFrom === 'today' ? 'today' : effectiveStartFrom === 'custom' ? extendCustomStart : 'current expiry',
    };
  }, [showExtend, extendMode, extendDays, extendMonths, extendYears, extendExactDate, extendStartFrom, extendCustomStart, getDaysLeft]);

  const openHistoryModal = async (lic: any) => {
    setShowHistory(lic);
    setHistoryFilter('all');
    setHistoryData(null);
    setHistoryLoading(true);
    try {
      const payload = await adminFetch<{ summary: LicenseAuditSummary; events: LicenseAuditEvent[] }>(
        `/api/admin/licenses/${lic.id}/history`
      );
      setHistoryData(payload);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load license history');
    } finally {
      setHistoryLoading(false);
    }
  };

  const extendLicense = async () => {
    if (!showExtend || !admin || !computeExtendPreview) return;
    if (!extendBillingStatus) {
      toast.error('Please select a billing status: Paid, Credit, or Warning Extend.');
      return;
    }

    const { currentExpiry, newExpiry, durationLabel } = computeExtendPreview;
    const isCurrentlyExpired = getDaysLeft(currentExpiry) < 0;
    const minValidDate = isCurrentlyExpired ? format(new Date(), 'yyyy-MM-dd') : currentExpiry;

    if (new Date(newExpiry) <= new Date(minValidDate) && extendMode === 'exact') {
      toast.error(isCurrentlyExpired ? 'New expiry date must be after today' : 'New expiry date must be after current expiry date');
      return;
    }

    setExtendSubmitting(true);
    try {
      const result = await adminFetch<{ license: any; history: { summary: LicenseAuditSummary; events: LicenseAuditEvent[] } }>(
        `/api/admin/licenses/${showExtend.id}/extend`,
        {
          method: 'POST',
          body: {
            new_expiry_date: newExpiry,
            billing_status: extendBillingStatus,
            amount: extendAmount.trim() !== '' ? parseFloat(extendAmount) : null,
            duration_label: durationLabel || null,
            notes: extendNotes.trim() || null,
          },
        }
      );

      const statusLabel = BILLING_STATUS_OPTIONS.find((o) => o.value === extendBillingStatus)?.label || extendBillingStatus;
      toast.success(`License extended to ${newExpiry} (${statusLabel})`);
      if (showHistory && showHistory.id === showExtend.id && result?.history) {
        setHistoryData(result.history);
        setShowHistory(result.license || showHistory);
      }
      setShowExtend(null);
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to extend license');
    } finally {
      setExtendSubmitting(false);
    }
  };

  // === CHANGE PLAN ===
  const computeChangePlanPreview = useMemo(() => {
    if (!showChangePlan || !changePlanId) return null;
    const newPlan = plans.find((p: any) => p.id === changePlanId);
    if (!newPlan) return null;

    let newExpiry: string;
    if (changePlanExpiryMode === 'custom_date') {
      newExpiry = changePlanExactDate || formatDateStr(showChangePlan.expiry_date);
    } else if (changePlanExpiryMode === 'custom_duration') {
      let result = new Date();
      const d = parseInt(changePlanDays) || 0;
      const m = parseInt(changePlanMonths) || 0;
      const y = parseInt(changePlanYears) || 0;
      if (y > 0) result = addYears(result, y);
      if (m > 0) result = addMonths(result, m);
      if (d > 0) result = addDays(result, d);
      newExpiry = format(result, 'yyyy-MM-dd');
    } else {
      newExpiry = format(addDays(new Date(), 30), 'yyyy-MM-dd');
    }

    const ownerProfile = getOwnerProfile(showChangePlan);

    return {
      currentPlan: showChangePlan.plans?.name || '—',
      newPlan: newPlan.name,
      currentExpiry: formatDateStr(showChangePlan.expiry_date),
      newExpiry,
      owner: ownerProfile?.full_name || ownerProfile?.email || '—',
    };
  }, [showChangePlan, changePlanId, changePlanExpiryMode, changePlanDays, changePlanMonths, changePlanYears, changePlanExactDate, plans, profiles]);

  const changePlan = async () => {
    if (!showChangePlan || !changePlanId || !admin || !computeChangePlanPreview) return;
    const newPlan = plans.find((p: any) => p.id === changePlanId);
    if (!newPlan) return;

    setChangePlanSubmitting(true);
    try {
      const result = await adminFetch<{ license: any; history: { summary: LicenseAuditSummary; events: LicenseAuditEvent[] } }>(
        `/api/admin/licenses/${showChangePlan.id}/change-plan`,
        {
          method: 'POST',
          body: {
            plan_id: changePlanId,
            new_expiry_date: computeChangePlanPreview.newExpiry,
            billing_status: changePlanBillingStatus || null,
            amount: changePlanAmount.trim() !== '' ? parseFloat(changePlanAmount) : null,
            notes: changePlanNotes.trim() || null,
          },
        }
      );

      toast.success(`Plan changed to ${newPlan.name}`);
      if (showHistory && showHistory.id === showChangePlan.id && result?.history) {
        setHistoryData(result.history);
        setShowHistory(result.license || showHistory);
      }
      setShowChangePlan(null);
      await loadData();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to change owner plan');
    } finally {
      setChangePlanSubmitting(false);
    }
  };

  const filtered = licenses.filter((l: any) => {
    const owner = getOwnerProfile(l);
    const searchLower = search.toLowerCase();
    return (
      l.license_key?.toLowerCase().includes(searchLower) ||
      owner?.email?.toLowerCase().includes(searchLower) ||
      owner?.full_name?.toLowerCase().includes(searchLower)
    );
  });

  const statusColors: Record<string, string> = {
    active: 'bg-green-500/20 text-green-400',
    suspended: 'bg-yellow-500/20 text-yellow-400',
    expired: 'bg-red-500/20 text-red-400',
    cancelled: 'bg-gray-500/20 text-gray-400',
  };

  const inputClass = "w-full px-3 py-2 rounded-lg bg-background border border-input text-foreground text-sm focus:outline-none focus:ring-1 focus:ring-[hsl(145,63%,42%)]";
  const labelClass = "text-sm text-muted-foreground mb-1 block";
  const radioClass = "flex items-center gap-2 cursor-pointer text-sm";

  const openExtendModal = (lic: any) => {
    const isExpired = getDaysLeft(lic.expiry_date) < 0;
    setShowExtend(lic);
    setExtendMode('duration');
    setExtendDays('30');
    setExtendMonths('0');
    setExtendYears('0');
    setExtendExactDate('');
    // Requirement 1: If current_expiry < now() (already expired), automatically default Start From to TODAY
    setExtendStartFrom(isExpired ? 'today' : 'expiry');
    setExtendCustomStart('');
    setExtendBillingStatus('');
    setExtendAmount('');
    setExtendNotes('');
  };

  const openChangePlanModal = (lic: any) => {
    setShowChangePlan(lic);
    setChangePlanId(lic.plan_id || '');
    setChangePlanExpiryMode('default');
    setChangePlanDays('0');
    setChangePlanMonths('1');
    setChangePlanYears('0');
    setChangePlanExactDate('');
    setChangePlanBillingStatus('');
    setChangePlanAmount('');
    setChangePlanNotes('');
  };

  if (loading) return <div className="flex items-center justify-center h-64">
      <PageHeader title="Licenses & Plans" /><div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" /></div>;

  return (
    <div className="p-4 sm:p-6 lg:px-8 space-y-6 max-w-7xl mx-auto w-full">
      <div className="flex items-center justify-between">
                <button onClick={() => setShowCreate(true)} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-foreground text-sm font-medium hover:opacity-90">
          <Plus size={16} /> Create License
        </button>
      </div>

      <div className="relative max-w-sm">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by owner name or email..." className="w-full pl-10 pr-4 py-2 rounded-lg bg-card border border-border text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-[hsl(145,63%,42%)]" />
      </div>

      <div className="bg-card rounded-xl border border-border overflow-hidden overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-border">
              {['License Key', 'Owner', 'Email', 'Plan', 'Module', 'Start', 'Expiry', 'Days Left', 'Stores', 'Audit Summary', 'Status', 'Actions'].map(h => (
                <th key={h} className="text-left py-3 px-4 text-xs font-medium text-muted-foreground  capitalize">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((lic: any) => {
              const daysLeft = getDaysLeft(lic.expiry_date);
              const effectiveStatus = getEffectiveStatus(lic);
              const owner = getOwnerProfile(lic);
              const ownerStores = getOwnerStores(lic);
              const primaryStore = ownerStores[0];
              const primaryMeta = resolveBusinessModelMeta(businessModels, primaryStore?.business_type, primaryStore?.has_pharmacy_module);
              const summary = auditSummaries[lic.id];
              return (
                <tr key={lic.id} className="border-b border-border last:border-0 hover:bg-muted/50">
                  <td className="py-3 px-4 text-sm text-foreground font-mono">{lic.license_key}</td>
                  <td className="py-3 px-4 text-sm text-foreground">{owner?.full_name || '—'}</td>
                  <td className="py-3 px-4 text-sm text-muted-foreground">{owner?.email || '—'}</td>
                  <td className="py-3 px-4 text-sm text-muted-foreground">{lic.plans?.name || '—'}</td>
                  <td className="py-3 px-4">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${primaryMeta.badgeClass}`}>
                      {primaryMeta.name}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-sm text-muted-foreground">{formatDateStr(lic.start_date)}</td>
                  <td className="py-3 px-4 text-sm text-muted-foreground">{formatDateStr(lic.expiry_date)}</td>
                  <td className="py-3 px-4 text-sm">
                    <span className={daysLeft < 0 ? 'text-red-400' : daysLeft <= 7 ? 'text-yellow-400' : 'text-green-400'}>
                      {daysLeft < 0 ? 'Expired' : `${daysLeft}d`}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <button
                      onClick={() => setShowDetail(lic)}
                      className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <Store size={14} />
                      <span>{ownerStores.length}</span>
                    </button>
                  </td>
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => openHistoryModal(lic)}
                      className="flex flex-wrap items-center gap-1 text-[11px] hover:opacity-80 transition-opacity text-left"
                      title="View payments, extensions & upgrade history"
                    >
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-medium">
                        Pay: {summary?.payments_count ?? 0}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-400 font-medium">
                        Ext: {summary?.extensions_count ?? 0}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-400 font-medium">
                        Upg: {summary?.upgrades_count ?? 0}
                      </span>
                      {summary?.last_billing_status && renderBillingBadge(summary.last_billing_status)}
                    </button>
                  </td>
                  <td className="py-3 px-4"><span className={`px-2 py-0.5 rounded-full text-xs ${statusColors[effectiveStatus] || statusColors.cancelled}`}>{effectiveStatus}</span></td>
                  <td className="py-3 px-4">
                    <div className="flex gap-1 flex-wrap">
                      {effectiveStatus !== 'active' && <button onClick={() => updateStatus(lic.id, 'active')} className="text-xs px-2 py-1 rounded bg-green-500/10 text-green-400 hover:bg-green-500/20">Activate</button>}
                      {effectiveStatus === 'active' && <button onClick={() => updateStatus(lic.id, 'suspended')} className="text-xs px-2 py-1 rounded bg-yellow-500/10 text-yellow-400 hover:bg-yellow-500/20">Suspend</button>}
                      <button onClick={() => openChangePlanModal(lic)} className="text-xs px-2 py-1 rounded bg-purple-500/10 text-purple-400 hover:bg-purple-500/20 flex items-center gap-1">
                        <RefreshCw size={10} /> Plan
                      </button>
                      <button onClick={() => openExtendModal(lic)} className="text-xs px-2 py-1 rounded bg-blue-500/10 text-blue-400 hover:bg-blue-500/20">Extend</button>
                      <button onClick={() => openHistoryModal(lic)} className="text-xs px-2 py-1 rounded bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 flex items-center gap-1">
                        <History size={11} /> History
                      </button>
                      <button onClick={() => setStatementLicenseId(lic.id)} className="text-xs px-2 py-1 rounded bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 flex items-center gap-1">
                        <FileText size={11} /> Statement
                      </button>
                      <button onClick={() => updateStatus(lic.id, 'cancelled')} className="text-xs px-2 py-1 rounded bg-red-500/10 text-red-400 hover:bg-red-500/20">Cancel</button>
                      {isSuperOwner && (
                        <button
                          onClick={() => deleteLicense(lic)}
                          className="text-xs px-2 py-1 rounded bg-red-500/15 text-red-400 hover:bg-red-500/25 flex items-center gap-1"
                          title="Delete License (Super Admin only)"
                        >
                          <Trash2 size={11} /> Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && <tr><td colSpan={12} className="py-8 text-center text-muted-foreground">No licenses found</td></tr>}
          </tbody>
        </table>
      </div>

      {/* Owner Stores Detail Modal */}
      {showDetail && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={() => setShowDetail(null)}>
          <div className="bg-card rounded-2xl sm:rounded-3xl border border-border max-w-md w-full p-6 shadow-2xl animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
            <h2 className="text-xl font-bold text-foreground mb-2 capitalize">Owner License Details</h2>
            {(() => {
              const owner = getOwnerProfile(showDetail);
              const ownerStores = getOwnerStores(showDetail);
              return (
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Owner</span><span className="text-foreground">{owner?.full_name || '—'}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Email</span><span className="text-foreground">{owner?.email || '—'}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">License Key</span><span className="text-foreground font-mono text-xs">{showDetail.license_key}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Plan</span><span className="text-foreground">{showDetail.plans?.name || '—'}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Status</span><span className={`px-2 py-0.5 rounded-full text-xs ${statusColors[getEffectiveStatus(showDetail)] || statusColors.cancelled}`}>{getEffectiveStatus(showDetail)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Expiry</span><span className="text-foreground">{formatDateStr(showDetail.expiry_date)}</span></div>
                  <hr className="border-border" />
                  <div>
                    <p className="text-muted-foreground mb-2 flex items-center gap-1"><Store size={14} /> Linked Stores ({ownerStores.length})</p>
                    {ownerStores.length === 0 ? (
                      <p className="text-muted-foreground text-xs">No stores yet</p>
                    ) : (
                      <div className="space-y-1">
                        {ownerStores.map((s: any) => {
                          const storeMeta = resolveBusinessModelMeta(businessModels, s.business_type, s.has_pharmacy_module);
                          return (
                            <div key={s.id} className="flex items-center justify-between gap-2 bg-[hsl(220,15%,18%)] rounded-lg px-3 py-2">
                              <div className="flex items-center gap-2">
                                <Store size={12} className="text-primary" />
                                <span className="text-foreground text-xs">{s.store_name}</span>
                              </div>
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${storeMeta.badgeClass}`}>
                                {storeMeta.name}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
            <div className="flex gap-3 mt-6">
              <button
                type="button"
                onClick={() => {
                  const target = showDetail;
                  setShowDetail(null);
                  openHistoryModal(target);
                }}
                className="flex-1 py-2.5 rounded-lg bg-amber-500/15 text-amber-400 hover:bg-amber-500/25 font-medium transition-colors flex items-center justify-center gap-1.5"
              >
                <History size={15} /> Audit History
              </button>
              <button onClick={() => setShowDetail(null)} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground hover:bg-accent transition-colors">Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Create License Modal — Owner-based */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={() => setShowCreate(false)}>
          <div className="bg-card rounded-2xl sm:rounded-3xl border border-border max-w-md w-full p-6 shadow-2xl animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
            <h2 className="text-xl font-bold text-foreground mb-4 capitalize">Create Owner License</h2>
            <div className="space-y-4">
              <div>
                <label className={labelClass}>Owner Account</label>
                <SearchableSelect 
                  value={form.owner_user_id} 
                  onChange={val => setForm({ ...form, owner_user_id: val })}
                  options={allOwners.map((p: any) => {
                    const hasLicense = licenses.some((l: any) => l.owner_user_id === p.id);
                    return {
                      value: p.id,
                      label: `${p.full_name || p.email} (${p.email})`,
                      subLabel: hasLicense ? 'Has active license' : undefined
                    };
                  })}
                  placeholder="Select owner..."
                  searchPlaceholder="Search owner by name or email..."
                  required
                />
                {form.owner_user_id && (() => {
                  const ownerStores = allStores.filter((s: any) => s.owner_user_id === form.owner_user_id);
                  return (
                    <p className="text-xs text-muted-foreground mt-1">
                      This owner has {ownerStores.length} store{ownerStores.length !== 1 ? 's' : ''}: {ownerStores.map((s: any) => s.store_name).join(', ') || 'none'}
                    </p>
                  );
                })()}
              </div>
              <div>
                <label className={labelClass}>Plan</label>
                <SearchableSelect 
                  value={form.plan_id} 
                  onChange={val => setForm({ ...form, plan_id: val })}
                  options={plans.map((p: any) => ({
                    value: p.id,
                    label: p.name,
                    subLabel: `$${p.monthly_price}/mo`
                  }))}
                  placeholder="Select plan..."
                  searchPlaceholder="Search plan..."
                  required
                />
              </div>
              <div>
                <label className={labelClass}>Duration (days)</label>
                <input type="number" value={form.duration} onChange={e => setForm({ ...form, duration: e.target.value })} className={inputClass} />
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setShowCreate(false)} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground hover:bg-accent">Cancel</button>
              <button onClick={createLicense} disabled={!form.owner_user_id || !form.plan_id} className="flex-1 py-2.5 rounded-lg bg-primary text-primary-foreground text-foreground hover:opacity-90 disabled:opacity-50 capitalize">
                {licenses.some((l: any) => l.owner_user_id === form.owner_user_id) ? 'Update License' : 'Create License'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Extend License Modal */}
      {showExtend && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={() => setShowExtend(null)}>
          <div className="bg-card rounded-2xl sm:rounded-3xl border border-border max-w-md w-full p-6 max-h-[90vh] overflow-y-auto shadow-2xl animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
            <h2 className="text-xl font-bold text-foreground mb-2 capitalize">Extend Owner License</h2>
            <p className="text-sm text-muted-foreground mb-1">Owner: <span className="text-foreground">{getOwnerProfile(showExtend)?.full_name || getOwnerProfile(showExtend)?.email || '—'}</span></p>
            <p className="text-sm text-muted-foreground mb-1">Stores: <span className="text-foreground">{getOwnerStores(showExtend).length}</span></p>
            <p className="text-sm text-muted-foreground mb-4">Current expiry: <span className="text-foreground">{formatDateStr(showExtend.expiry_date)}</span></p>

            <div className="space-y-3 mb-4">
              <label className={labelClass}>Extension Method</label>
              <div className="flex gap-3">
                <label className={radioClass}>
                  <input type="radio" name="extendMode" checked={extendMode === 'duration'} onChange={() => setExtendMode('duration')} className="accent-[hsl(145,63%,42%)]" />
                  <span className="text-[hsl(220,10%,70%)]">By Duration</span>
                </label>
                <label className={radioClass}>
                  <input type="radio" name="extendMode" checked={extendMode === 'exact'} onChange={() => setExtendMode('exact')} className="accent-[hsl(145,63%,42%)]" />
                  <span className="text-[hsl(220,10%,70%)]">Exact Date</span>
                </label>
              </div>
            </div>

            {extendMode === 'duration' ? (
              <>
                <div className="space-y-2 mb-4">
                  <label className={labelClass}>Start From</label>
                  <div className="flex flex-wrap gap-2">
                    {(['expiry', 'today', 'custom'] as const).map(opt => {
                      const isExpiredLicense = getDaysLeft(showExtend.expiry_date) < 0;
                      const isExpiryDisabled = isExpiredLicense && opt === 'expiry';
                      const effectiveChecked = isExpiredLicense && extendStartFrom === 'expiry'
                        ? opt === 'today'
                        : extendStartFrom === opt;
                      return (
                        <label key={opt} className={`${radioClass} ${isExpiryDisabled ? 'opacity-50 cursor-not-allowed' : ''}`}>
                          <input
                            type="radio"
                            name="startFrom"
                            disabled={isExpiryDisabled}
                            checked={effectiveChecked}
                            onChange={() => !isExpiryDisabled && setExtendStartFrom(opt)}
                            className="accent-[hsl(145,63%,42%)]"
                          />
                          <span className="text-[hsl(220,10%,70%)] capitalize">
                            {opt === 'expiry' ? (isExpiredLicense ? 'Current Expiry (Expired)' : 'Current Expiry') : opt === 'today' ? 'Today' : 'Custom Date'}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {extendStartFrom === 'custom' && (
                    <input type="date" value={extendCustomStart} onChange={e => setExtendCustomStart(e.target.value)} className={inputClass} />
                  )}
                </div>
                <div className="grid grid-cols-3 gap-3 mb-4">
                  <div><label className={labelClass}>Days</label><input type="number" min="0" value={extendDays} onChange={e => setExtendDays(e.target.value)} className={inputClass} /></div>
                  <div><label className={labelClass}>Months</label><input type="number" min="0" value={extendMonths} onChange={e => setExtendMonths(e.target.value)} className={inputClass} /></div>
                  <div><label className={labelClass}>Years</label><input type="number" min="0" value={extendYears} onChange={e => setExtendYears(e.target.value)} className={inputClass} /></div>
                </div>
                <div className="flex flex-wrap gap-2 mb-4">
                  {[
                    { label: '1 day', d: '1', m: '0', y: '0' },
                    { label: '7 days', d: '7', m: '0', y: '0' },
                    { label: '30 days', d: '30', m: '0', y: '0' },
                    { label: '3 months', d: '0', m: '3', y: '0' },
                    { label: '6 months', d: '0', m: '6', y: '0' },
                    { label: '1 year', d: '0', m: '0', y: '1' },
                  ].map(p => (
                    <button key={p.label} onClick={() => { setExtendDays(p.d); setExtendMonths(p.m); setExtendYears(p.y); }}
                      className="px-3 py-1.5 rounded-lg text-xs bg-muted text-muted-foreground hover:bg-accent transition-colors">{p.label}</button>
                  ))}
                </div>
              </>
            ) : (
              <div className="mb-4">
                <label className={labelClass}>New Expiry Date</label>
                <input
                  type="date"
                  value={extendExactDate}
                  onChange={e => setExtendExactDate(e.target.value)}
                  className={inputClass}
                  min={getDaysLeft(showExtend.expiry_date) < 0 ? format(new Date(), 'yyyy-MM-dd') : formatDateStr(showExtend.expiry_date)}
                />
              </div>
            )}

            {/* Required Billing Classification */}
            <div className="space-y-2 mb-4 pt-3 border-t border-border">
              <label className={labelClass}>
                Billing Status <span className="text-red-400">*</span>
              </label>
              <div className="grid grid-cols-3 gap-2">
                {BILLING_STATUS_OPTIONS.map((opt) => {
                  const isSelected = extendBillingStatus === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setExtendBillingStatus(opt.value)}
                      className={`p-2.5 rounded-xl border text-left transition-all ${
                        isSelected
                          ? opt.cardActiveClass
                          : 'border-border bg-background/60 hover:bg-muted/60'
                      }`}
                    >
                      <div className="text-xs font-bold text-foreground">{opt.label}</div>
                      <div className="text-[10px] text-muted-foreground leading-tight mt-0.5">{opt.description}</div>
                    </button>
                  );
                })}
              </div>
              {!extendBillingStatus && (
                <p className="text-[11px] text-amber-400">
                  Select Paid, Credit, or Warning Extend before extending this license.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
              <div>
                <label className={labelClass}>Amount ($ optional)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={extendAmount}
                  onChange={e => setExtendAmount(e.target.value)}
                  placeholder="0.00"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Audit Note (optional)</label>
                <input
                  type="text"
                  value={extendNotes}
                  onChange={e => setExtendNotes(e.target.value)}
                  placeholder="Receipt ref, promise date..."
                  className={inputClass}
                />
              </div>
            </div>

            {computeExtendPreview && (
              <div className="bg-blue-500/10 border border-blue-500/20 rounded-lg p-4 mb-4">
                <h4 className="text-xs font-semibold text-blue-400 mb-2  capitalize">Preview</h4>
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Current Expiry</span><span className="text-foreground">{computeExtendPreview.currentExpiry}</span></div>
                  {computeExtendPreview.startFrom && <div className="flex justify-between"><span className="text-muted-foreground">Start From</span><span className="text-foreground">{computeExtendPreview.startFrom}</span></div>}
                  <div className="flex justify-between"><span className="text-muted-foreground">Extension</span><span className="text-foreground">{computeExtendPreview.durationLabel}</span></div>
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground">Billing Classification</span>
                    <span>{extendBillingStatus ? renderBillingBadge(extendBillingStatus) : <span className="text-xs text-amber-400">Required</span>}</span>
                  </div>
                  {extendAmount && (
                    <div className="flex justify-between"><span className="text-muted-foreground">Amount</span><span className="text-foreground">${Number(extendAmount).toFixed(2)}</span></div>
                  )}
                  <div className="flex justify-between border-t border-blue-500/20 pt-1 mt-1"><span className="text-blue-400 font-medium">New Expiry</span><span className="text-foreground font-bold">{computeExtendPreview.newExpiry}</span></div>
                </div>
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={() => setShowExtend(null)} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground">Cancel</button>
              <button
                onClick={extendLicense}
                disabled={!computeExtendPreview || !extendBillingStatus || extendSubmitting}
                className="flex-1 py-2.5 rounded-lg bg-primary text-primary-foreground text-foreground hover:opacity-90 disabled:opacity-50 capitalize"
              >
                {extendSubmitting ? 'Extending...' : 'Extend License'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Plan Modal */}
      {showChangePlan && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={() => setShowChangePlan(null)}>
          <div className="bg-card rounded-2xl sm:rounded-3xl border border-border max-w-md w-full p-6 max-h-[90vh] overflow-y-auto shadow-2xl animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
            <h2 className="text-xl font-bold text-foreground mb-2 capitalize">Change Owner Plan</h2>
            <p className="text-sm text-muted-foreground mb-1">Owner: <span className="text-foreground">{getOwnerProfile(showChangePlan)?.full_name || getOwnerProfile(showChangePlan)?.email || '—'}</span></p>
            <p className="text-sm text-muted-foreground mb-1">Current Plan: <span className="text-foreground">{showChangePlan.plans?.name || '—'}</span></p>
            <p className="text-sm text-muted-foreground mb-4">Current Expiry: <span className="text-foreground">{showChangePlan.expiry_date}</span></p>

            <div className="mb-4">
              <label className={labelClass}>New Plan</label>
              <SearchableSelect 
                value={changePlanId} 
                onChange={setChangePlanId}
                options={plans.map((p: any) => ({
                  value: p.id,
                  label: `${p.name} ($${p.monthly_price}/mo)`,
                  subLabel: `${p.max_users} users, ${p.max_stores} stores`
                }))}
                placeholder="Select plan..."
                searchPlaceholder="Search plan..."
              />
            </div>

            <div className="space-y-3 mb-4">
              <label className={labelClass}>Expiry Date Setting</label>
              <div className="space-y-2">
                {([
                  { value: 'default', label: 'Default (30 days from today)' },
                  { value: 'custom_duration', label: 'Custom duration from today' },
                  { value: 'custom_date', label: 'Set exact expiry date' },
                ] as const).map(opt => (
                  <label key={opt.value} className={radioClass}>
                    <input type="radio" name="changePlanExpiry" checked={changePlanExpiryMode === opt.value} onChange={() => setChangePlanExpiryMode(opt.value)} className="accent-[hsl(145,63%,42%)]" />
                    <span className="text-[hsl(220,10%,70%)]">{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {changePlanExpiryMode === 'custom_duration' && (
              <div className="grid grid-cols-3 gap-3 mb-4">
                <div><label className={labelClass}>Days</label><input type="number" min="0" value={changePlanDays} onChange={e => setChangePlanDays(e.target.value)} className={inputClass} /></div>
                <div><label className={labelClass}>Months</label><input type="number" min="0" value={changePlanMonths} onChange={e => setChangePlanMonths(e.target.value)} className={inputClass} /></div>
                <div><label className={labelClass}>Years</label><input type="number" min="0" value={changePlanYears} onChange={e => setChangePlanYears(e.target.value)} className={inputClass} /></div>
              </div>
            )}

            {changePlanExpiryMode === 'custom_date' && (
              <div className="mb-4">
                <label className={labelClass}>Expiry Date</label>
                <input type="date" value={changePlanExactDate} onChange={e => setChangePlanExactDate(e.target.value)} className={inputClass} min={format(new Date(), 'yyyy-MM-dd')} />
              </div>
            )}

            <div className="space-y-2 mb-4 pt-3 border-t border-border">
              <label className={labelClass}>Billing Status (optional for plan change)</label>
              <div className="grid grid-cols-3 gap-2">
                {BILLING_STATUS_OPTIONS.map((opt) => {
                  const isSelected = changePlanBillingStatus === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setChangePlanBillingStatus(isSelected ? '' : opt.value)}
                      className={`p-2 rounded-xl border text-left transition-all ${
                        isSelected ? opt.cardActiveClass : 'border-border bg-background/60 hover:bg-muted/60'
                      }`}
                    >
                      <div className="text-xs font-bold text-foreground">{opt.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
              <div>
                <label className={labelClass}>Amount ($ optional)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={changePlanAmount}
                  onChange={e => setChangePlanAmount(e.target.value)}
                  placeholder="0.00"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Note (optional)</label>
                <input
                  type="text"
                  value={changePlanNotes}
                  onChange={e => setChangePlanNotes(e.target.value)}
                  placeholder="Upgrade notes..."
                  className={inputClass}
                />
              </div>
            </div>

            {computeChangePlanPreview && changePlanId !== showChangePlan.plan_id && (
              <div className="bg-purple-500/10 border border-purple-500/20 rounded-lg p-4 mb-4">
                <h4 className="text-xs font-semibold text-purple-400 mb-2  capitalize">Preview</h4>
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between"><span className="text-muted-foreground">Owner</span><span className="text-foreground">{computeChangePlanPreview.owner}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Current Plan</span><span className="text-foreground">{computeChangePlanPreview.currentPlan}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">New Plan</span><span className="text-purple-300 font-medium">{computeChangePlanPreview.newPlan}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Current Expiry</span><span className="text-foreground">{computeChangePlanPreview.currentExpiry}</span></div>
                  <div className="flex justify-between border-t border-purple-500/20 pt-1 mt-1"><span className="text-purple-400 font-medium">New Expiry</span><span className="text-foreground font-bold">{computeChangePlanPreview.newExpiry}</span></div>
                </div>
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={() => setShowChangePlan(null)} className="flex-1 py-2.5 rounded-lg bg-muted text-foreground">Cancel</button>
              <button onClick={changePlan} disabled={!changePlanId || changePlanId === showChangePlan.plan_id || changePlanSubmitting} className="flex-1 py-2.5 rounded-lg bg-primary text-primary-foreground text-foreground hover:opacity-90 disabled:opacity-50 capitalize">
                {changePlanSubmitting ? 'Updating...' : 'Change Plan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* License Audit & Chronological History Modal (Active & Expired Licenses) */}
      {showHistory && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={() => setShowHistory(null)}>
          <div className="bg-card rounded-2xl sm:rounded-3xl border border-border max-w-3xl w-full p-6 max-h-[90vh] flex flex-col shadow-2xl animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-border">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <History size={18} className="text-amber-400" />
                  <h2 className="text-xl font-bold text-foreground">License Billing & Audit History</h2>
                  <span className={`px-2 py-0.5 rounded-full text-xs ${statusColors[getEffectiveStatus(showHistory)] || statusColors.cancelled}`}>
                    {getEffectiveStatus(showHistory)}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Owner: <span className="text-foreground font-medium">{getOwnerProfile(showHistory)?.full_name || getOwnerProfile(showHistory)?.email || '—'}</span>
                  {' · '}Key: <span className="font-mono text-foreground">{showHistory.license_key}</span>
                  {' · '}Expiry: <span className="text-foreground">{formatDateStr(showHistory.expiry_date) || '—'}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHistory(null)}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                <X size={18} />
              </button>
            </div>

            {historyLoading ? (
              <div className="flex items-center justify-center py-16">
                <div className="w-7 h-7 border-4 border-primary border-t-transparent rounded-full animate-spin" />
              </div>
            ) : (
              <div className="overflow-y-auto space-y-5 py-4 pr-1 flex-1">
                {/* Summary KPI Counters */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Payments Made</span>
                      <CreditCard size={14} className="text-emerald-400" />
                    </div>
                    <p className="text-xl font-bold text-emerald-400 mt-1">{historyData?.summary?.payments_count ?? 0}</p>
                    <p className="text-[11px] text-muted-foreground">
                      ${Number(historyData?.summary?.total_paid_amount ?? 0).toFixed(2)} total recorded
                    </p>
                  </div>

                  <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-3">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Extensions</span>
                      <Calendar size={14} className="text-blue-400" />
                    </div>
                    <p className="text-xl font-bold text-blue-400 mt-1">{historyData?.summary?.extensions_count ?? 0}</p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      {historyData?.summary?.paid_extensions_count ?? 0} Paid · {historyData?.summary?.credit_extensions_count ?? 0} Credit · {historyData?.summary?.warning_extensions_count ?? 0} Warn
                    </p>
                  </div>

                  <div className="rounded-xl border border-purple-500/20 bg-purple-500/5 p-3">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Upgrades</span>
                      <TrendingUp size={14} className="text-purple-400" />
                    </div>
                    <p className="text-xl font-bold text-purple-400 mt-1">{historyData?.summary?.upgrades_count ?? 0}</p>
                    <p className="text-[11px] text-muted-foreground">Plan transitions</p>
                  </div>

                  <div className="rounded-xl border border-border bg-muted/30 p-3">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Last Extension Status</span>
                      <Clock size={14} className="text-muted-foreground" />
                    </div>
                    <div className="mt-2">
                      {historyData?.summary?.last_billing_status
                        ? renderBillingBadge(historyData.summary.last_billing_status)
                        : <span className="text-sm text-muted-foreground">—</span>}
                    </div>
                  </div>
                </div>

                {/* Filter Tabs */}
                <div className="flex items-center gap-2 flex-wrap">
                  {([
                    { id: 'all', label: `All (${historyData?.events?.length ?? 0})` },
                    { id: 'extension', label: 'Extensions' },
                    { id: 'payment', label: 'Payments' },
                    { id: 'upgrade', label: 'Upgrades' },
                  ] as const).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setHistoryFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        historyFilter === tab.id
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Chronological Timeline */}
                {(() => {
                  const events = (historyData?.events || []).filter((ev) => {
                    if (historyFilter === 'all') return true;
                    if (historyFilter === 'payment') {
                      return ev.event_type === 'payment' || ev.billing_status === 'paid';
                    }
                    return ev.event_type === historyFilter;
                  });

                  if (events.length === 0) {
                    return (
                      <div className="text-center py-10 rounded-xl border border-dashed border-border text-sm text-muted-foreground">
                        No audit events recorded for this filter yet.
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-3">
                      {events.map((ev) => (
                        <div key={ev.id} className="rounded-xl border border-border bg-background/60 p-4 space-y-2">
                          <div className="flex items-start justify-between gap-3 flex-wrap">
                            <div className="flex items-center gap-2 flex-wrap">
                              {ev.event_type === 'upgrade' ? (
                                <TrendingUp size={15} className="text-purple-400 shrink-0" />
                              ) : ev.event_type === 'payment' ? (
                                <DollarSign size={15} className="text-emerald-400 shrink-0" />
                              ) : ev.billing_status === 'warning_extend' ? (
                                <AlertTriangle size={15} className="text-rose-400 shrink-0" />
                              ) : ev.billing_status === 'credit' ? (
                                <Clock size={15} className="text-amber-400 shrink-0" />
                              ) : (
                                <CheckCircle2 size={15} className="text-blue-400 shrink-0" />
                              )}
                              <span className="text-sm font-semibold text-foreground">{ev.title}</span>
                              {ev.billing_status && renderBillingBadge(ev.billing_status)}
                              {ev.status && ev.event_type === 'payment' && (
                                <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${statusColors[ev.status] || 'bg-muted text-muted-foreground'}`}>
                                  {ev.status}
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-muted-foreground">
                              {ev.created_at ? new Date(ev.created_at).toLocaleString() : '—'}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground">
                            {ev.old_expiry_date && ev.new_expiry_date && (
                              <div>
                                Expiry: <span className="text-foreground font-mono">{ev.old_expiry_date}</span> →{' '}
                                <span className="text-foreground font-mono font-semibold">{ev.new_expiry_date}</span>
                                {ev.duration_label ? ` (${ev.duration_label})` : ''}
                              </div>
                            )}
                            {ev.old_plan_name && ev.new_plan_name && (
                              <div>
                                Plan: <span className="text-foreground">{ev.old_plan_name}</span> →{' '}
                                <span className="text-purple-300 font-semibold">{ev.new_plan_name}</span>
                              </div>
                            )}
                            {ev.amount !== null && ev.amount !== undefined && (
                              <div>
                                Amount: <span className="text-foreground font-semibold">${Number(ev.amount).toFixed(2)}</span>
                              </div>
                            )}
                            {ev.actor_name && (
                              <div>
                                Recorded by: <span className="text-foreground">{ev.actor_name}</span>
                              </div>
                            )}
                            {ev.store_name && (
                              <div>
                                Store: <span className="text-foreground">{ev.store_name}</span>
                              </div>
                            )}
                            {ev.reference_number && (
                              <div>
                                Ref: <span className="font-mono text-foreground">{ev.reference_number}</span>
                              </div>
                            )}
                          </div>

                          {ev.notes && (
                            <p className="text-xs text-foreground/90 bg-muted/50 rounded-lg px-3 py-2">
                              {ev.notes}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            )}

            <div className="flex gap-3 pt-4 border-t border-border">
              <button
                type="button"
                onClick={() => openExtendModal(showHistory)}
                className="flex-1 py-2.5 rounded-lg bg-blue-500/15 text-blue-400 hover:bg-blue-500/25 font-semibold text-sm transition-colors"
              >
                + Extend This License
              </button>
              <button
                type="button"
                onClick={() => setStatementLicenseId(showHistory.id)}
                className="flex-1 py-2.5 rounded-lg bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 font-semibold text-sm transition-colors flex items-center justify-center gap-1.5"
              >
                <FileText size={14} /> View Statement
              </button>
              <button
                type="button"
                onClick={() => setShowHistory(null)}
                className="flex-1 py-2.5 rounded-lg bg-muted text-foreground hover:bg-accent text-sm transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <LicenseStatementModal
        licenseId={statementLicenseId}
        onClose={() => setStatementLicenseId(null)}
      />
    </div>
  );
}
