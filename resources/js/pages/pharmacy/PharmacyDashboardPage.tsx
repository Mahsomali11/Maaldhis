import { useState, useEffect, useMemo } from 'react';
import { router } from '@inertiajs/react';
import { useApp } from '@/context/AppContext';
import { api } from '@/api';
import {
  Pill, AlertTriangle, Clock, ShoppingCart, Layers, FileText, CheckCircle2,
  TrendingUp, ShieldAlert, ArrowRight, Plus, Ban, Eye, Package, Sparkles, RefreshCw,
  Calendar, Activity, ArrowDownRight, Store, Users, ArrowLeftRight, Wallet, Check, Receipt, Download
} from 'lucide-react';
import {
  PharmacyMedicine, PharmacyBatch, Prescription, PharmacySale,
  calculateDaysUntilExpiry, getExpiryBadge, formatMultiUnitStock
} from '@/lib/pharmacy';
import { downloadCsv } from '@/lib/csv-export';
import TrialExpiryBanner from '@/components/TrialExpiryBanner';
import AnnouncementBanner from '@/components/AnnouncementBanner';
import OwnerMultiStoreSummary from '@/components/OwnerMultiStoreSummary';
import OnboardingCards from '@/components/OnboardingCards';
import { toast } from 'sonner';

export default function PharmacyDashboardPage() {
  const { currentStore, formatCurrency, user, expenses } = useApp();
  const navigate = (url: string) => router.visit(url);
  const userRole = user?.role || 'owner';

  const [medicines, setMedicines] = useState<PharmacyMedicine[]>([]);
  const [batches, setBatches] = useState<PharmacyBatch[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [sales, setSales] = useState<PharmacySale[]>([]);
  const [loading, setLoading] = useState(true);
  const [analyticsTab, setAnalyticsTab] = useState<'top_selling' | 'batch_margins' | 'slow_moving'>('top_selling');
  const [expiryWindow, setExpiryWindow] = useState<'all' | 30 | 60 | 90>('all');
  const [analytics, setAnalytics] = useState<{ top_selling: any[]; batch_margins: any[]; slow_moving: any[] }>({
    top_selling: [],
    batch_margins: [],
    slow_moving: [],
  });

  const loadData = async () => {
    if (!currentStore?.id) return;
    setLoading(true);
    try {
      const [medRes, batchRes, rxRes, salesRes, analyticsRes] = await Promise.all([
        api.from('pharmacy_medicines').select('*').eq('store_id', currentStore.id),
        api.from('pharmacy_batches').select('*').eq('store_id', currentStore.id).order('expiry_date', { ascending: true }),
        api.from('prescriptions').select('*').eq('store_id', currentStore.id).order('created_at', { ascending: false }).limit(50),
        api.from('pharmacy_sales').select('*').eq('store_id', currentStore.id).order('created_at', { ascending: false }).limit(100),
        fetch(`/api/pharmacy/analytics?store_id=${encodeURIComponent(currentStore.id)}`, {
          headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          credentials: 'same-origin',
        }).then(r => (r.ok ? r.json() : null)).catch(() => null),
      ]);

      if (medRes.data) setMedicines(medRes.data);
      if (batchRes.data) setBatches(batchRes.data);
      if (rxRes.data) setPrescriptions(rxRes.data);
      if (salesRes.data) setSales(salesRes.data);
      if (analyticsRes) {
        setAnalytics({
          top_selling: analyticsRes.top_selling || [],
          batch_margins: analyticsRes.batch_margins || [],
          slow_moving: analyticsRes.slow_moving || [],
        });
      }
    } catch (err) {
      console.error('[Pharmacy Dashboard] Failed to load data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [currentStore?.id]);

  // Quarantine batch handler
  const handleQuarantine = async (batch: PharmacyBatch) => {
    const newStatus = batch.status === 'quarantined' ? 'active' : 'quarantined';
    try {
      const { error } = await api.from('pharmacy_batches').update({ status: newStatus }).eq('id', batch.id);
      if (error) throw error;
      toast.success(newStatus === 'quarantined' ? `Batch ${batch.batch_number} quarantined!` : `Batch ${batch.batch_number} restored to active!`);
      setBatches(prev => prev.map(b => b.id === batch.id ? { ...b, status: newStatus } : b));
    } catch (e: any) {
      toast.error('Failed to update batch status: ' + (e.message || 'Error'));
    }
  };

  // Metrics calculation
  const totalMedicines = medicines.length;
  const activeBatches = batches.filter(
    b => b.status === 'active' && b.current_stock_base > 0 && calculateDaysUntilExpiry(b.expiry_date) > 0
  );
  const expiringSoonBatches = activeBatches.filter(b => {
    const days = calculateDaysUntilExpiry(b.expiry_date);
    return days > 0 && days <= 60;
  });
  const urgentExpiringBatches = activeBatches.filter(b => {
    const days = calculateDaysUntilExpiry(b.expiry_date);
    return days > 0 && days <= 30;
  });
  const expiredBatches = batches.filter(b => {
    const days = calculateDaysUntilExpiry(b.expiry_date);
    return b.current_stock_base > 0 && (days <= 0 || b.status === 'expired');
  });
  const quarantinedBatches = batches.filter(b => b.status === 'quarantined');
  const pendingPrescriptions = prescriptions.filter(p => p.status === 'pending');

  const lowStockMedicines = useMemo(() => {
    return medicines
      .filter(m => m.is_active !== false)
      .map(med => {
        const sellableStock = activeBatches
          .filter(b => b.medicine_id === med.id)
          .reduce((sum, b) => sum + (Number(b.current_stock_base) || 0), 0);
        const threshold = Math.max(1, Number(med.reorder_level ?? 10));
        return { medicine: med, sellableStock, threshold };
      })
      .filter(entry => entry.sellableStock <= entry.threshold)
      .sort((a, b) => a.sellableStock - b.sellableStock);
  }, [medicines, activeBatches]);

  const todayStr = new Date().toISOString().split('T')[0];
  const todaySales = sales.filter(s => s.created_at && s.created_at.startsWith(todayStr));
  const todayRevenue = todaySales.reduce((acc, s) => acc + (Number(s.paid_amount) || 0), 0);

  const todayExpenses = useMemo(() => {
    const todayDateStr = new Date().toDateString();
    let sum = 0;
    if (Array.isArray(expenses)) {
      for (const e of expenses) {
        if (
          e.status !== 'reversed' &&
          e.expense_type !== 'Purchase' &&
          e.expense_type !== 'Supplier Payment' &&
          new Date(e.created_at).toDateString() === todayDateStr
        ) {
          sum += Number(e.amount || 0);
        }
      }
    }
    return sum;
  }, [expenses]);

  const currentDate = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <div className="min-h-screen bg-background">
      {/* Standard Bespoke Dashboard Header */}
      <div className="bg-card border-b border-border px-6 md:px-8 py-8">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 text-muted-foreground mb-2">
              <Calendar size={14} />
              <span className="text-xs font-semibold capitalize tracking-wider">{currentDate}</span>
            </div>
            <h1 className="text-3xl font-light text-foreground tracking-tight capitalize">
              Welcome back, <span className="font-semibold">{currentStore?.store_name || 'Pharmacy'}</span>
            </h1>
            <p className="text-sm text-muted-foreground mt-2 max-w-xl leading-relaxed">
              Here is what's happening at your pharmacy today. Review daily dispensing, medicine inventory alerts, FEFO expiry batches, and clinical prescriptions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0 mt-4 md:mt-0">
            <button
              onClick={loadData}
              className="h-10 px-3 rounded-md bg-muted text-foreground text-sm font-medium hover:bg-accent transition-colors flex items-center justify-center gap-2 border border-border"
              title="Refresh Data"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
            {(userRole === 'owner' || userRole === 'admin' || userRole === 'pharmacy_admin' || userRole === 'pharmacy_manager') && (
              <button
                onClick={() => navigate('/store-edit')}
                className="flex-1 md:flex-none h-10 px-4 rounded-md bg-muted text-foreground text-sm font-medium hover:bg-accent transition-colors flex items-center justify-center gap-2 border border-border"
              >
                <Store size={16} />
                <span>Pharmacy Settings</span>
              </button>
            )}
            <button
              onClick={() => navigate('/pharmacy/patients')}
              className="flex-1 md:flex-none h-10 px-4 rounded-md bg-secondary text-secondary-foreground text-sm font-medium hover:bg-secondary/80 transition-colors flex items-center justify-center gap-2 border border-border"
            >
              <Users size={16} />
              <span>Patients</span>
            </button>
            {userRole !== 'cashier' && userRole !== 'billing_clerk' && (
              <button
                onClick={() => navigate('/pharmacy/doctors')}
                className="flex-1 md:flex-none h-10 px-4 rounded-md bg-secondary text-secondary-foreground text-sm font-medium hover:bg-secondary/80 transition-colors flex items-center justify-center gap-2 border border-border"
              >
                <Activity size={16} />
                <span>Doctors</span>
              </button>
            )}
            <button
              onClick={() => navigate('/pharmacy/batches')}
              className="flex-1 md:flex-none h-10 px-4 rounded-md bg-secondary text-secondary-foreground text-sm font-medium hover:bg-secondary/80 transition-colors flex items-center justify-center gap-2 border border-border"
            >
              <Layers size={16} />
              <span>Batches & Expiry</span>
            </button>
            <button
              onClick={() => navigate('/pharmacy/pos')}
              className="flex-1 md:flex-none h-10 px-6 rounded-md bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors shadow-sm flex items-center justify-center gap-2 capitalize"
            >
              <ShoppingCart size={16} />
              <span>Dispense (POS)</span>
            </button>
          </div>
        </div>
      </div>

      <div className="p-6 md:px-8 max-w-7xl mx-auto w-full space-y-8">
        <AnnouncementBanner />
        <TrialExpiryBanner />
        <OwnerMultiStoreSummary />
        <OnboardingCards />

        {/* Urgent Expiry Alert Banner if batches expire in <30 days */}
        {urgentExpiringBatches.length > 0 && (
          <div className="p-4 rounded-md bg-rose-500/10 border border-rose-500/30 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 animate-in fade-in">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-md bg-rose-500/20 text-rose-500 flex items-center justify-center shrink-0">
                <AlertTriangle size={20} className="animate-bounce" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-rose-600 dark:text-rose-400">
                  Expiring Alert: {urgentExpiringBatches.length} {urgentExpiringBatches.length === 1 ? 'Batch' : 'Batches'} Expiring Within 30 Days
                </h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  About to expire:{' '}
                  {urgentExpiringBatches.slice(0, 3).map(b => {
                    const med = medicines.find(m => m.id === b.medicine_id);
                    const days = calculateDaysUntilExpiry(b.expiry_date);
                    return `${med?.brand_name || 'Medicine'} (Batch ${b.batch_number}, ${days}d left)`;
                  }).join(' • ')}
                  {urgentExpiringBatches.length > 3 ? ` (+${urgentExpiringBatches.length - 3} more)` : ''}
                </p>
              </div>
            </div>
            <button
              onClick={() => navigate('/pharmacy/batches')}
              className="px-4 py-2 rounded-md text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 shrink-0 transition-colors shadow-sm"
            >
              Manage Batches
            </button>
          </div>
        )}

        {/* Expired Stock Blocked Banner */}
        {expiredBatches.length > 0 && (
          <div className="p-4 rounded-md bg-destructive/10 border border-destructive/30 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-md bg-destructive/20 text-destructive flex items-center justify-center shrink-0">
                <Ban size={20} />
              </div>
              <div>
                <h4 className="text-sm font-bold text-destructive">
                  Expired Stock Blocked From POS: {expiredBatches.length} {expiredBatches.length === 1 ? 'Batch' : 'Batches'}
                </h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Expired items cannot be sold:{' '}
                  {expiredBatches.slice(0, 3).map(b => {
                    const med = medicines.find(m => m.id === b.medicine_id);
                    return `${med?.brand_name || 'Medicine'} (${b.batch_number}, exp ${b.expiry_date})`;
                  }).join(' • ')}
                </p>
              </div>
            </div>
            <button
              onClick={() => navigate('/pharmacy/batches')}
              className="px-4 py-2 rounded-md text-xs font-semibold bg-destructive text-destructive-foreground hover:opacity-90 shrink-0 transition-colors"
            >
              Review Expired
            </button>
          </div>
        )}

        {/* Low Stock Alert Banner */}
        {lowStockMedicines.length > 0 && (
          <div className="p-4 rounded-md bg-amber-500/10 border border-amber-500/30 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-md bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Package size={20} />
              </div>
              <div>
                <h4 className="text-sm font-bold text-amber-700 dark:text-amber-400">
                  Low Stock Alert: {lowStockMedicines.length} {lowStockMedicines.length === 1 ? 'Medicine' : 'Medicines'} Running Low
                </h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Running low:{' '}
                  {lowStockMedicines.slice(0, 4).map(entry =>
                    `${entry.medicine.brand_name} (${entry.sellableStock} left / min ${entry.threshold})`
                  ).join(' • ')}
                  {lowStockMedicines.length > 4 ? ` (+${lowStockMedicines.length - 4} more)` : ''}
                </p>
              </div>
            </div>
            <button
              onClick={() => navigate('/pharmacy/medicines?filter=low_stock')}
              className="px-4 py-2 rounded-md text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 shrink-0 transition-colors shadow-sm"
            >
              Restock Catalog
            </button>
          </div>
        )}

        {/* Main Two-Column Dashboard Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Main Left Column (8 cols) */}
          <div className="lg:col-span-8 space-y-8">
            
            {/* Today's Dispensary Performance Section */}
            <div>
              <h2 className="text-sm font-bold text-foreground capitalize tracking-wider mb-4 flex items-center gap-2">
                <Activity size={16} className="text-emerald-500" />
                Today's Dispensary Performance
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Hero Revenue Card */}
                <div className="bg-gradient-to-br from-emerald-600 to-teal-700 text-white rounded-md p-6 border border-emerald-500 shadow-sm flex flex-col justify-between relative overflow-hidden sm:col-span-2 md:col-span-1">
                  <div className="absolute right-0 top-0 opacity-10 pointer-events-none translate-x-1/4 -translate-y-1/4">
                    <Pill size={120} />
                  </div>
                  <div>
                    <p className="text-xs font-semibold capitalize tracking-wider text-white/80 mb-2">Dispensary Revenue Today</p>
                    <h3 className="text-4xl font-light tracking-tight">{formatCurrency(todayRevenue)}</h3>
                  </div>
                  <div className="mt-8 flex items-center gap-2 text-sm text-white/90">
                    <span className="flex items-center gap-1 bg-white/20 px-2 py-0.5 rounded text-xs font-medium">
                      <CheckCircle2 size={14} /> {todaySales.length}
                    </span>
                    <span className="text-xs">Completed dispensing sales</span>
                  </div>
                </div>

                {/* Stacked Companion Cards */}
                <div className="grid grid-cols-1 gap-4">
                  {/* Operating Expenses */}
                  <div className="bg-card rounded-md p-5 border border-border shadow-sm flex flex-col justify-between hover:border-emerald-500/50 transition-colors">
                    <div className="flex justify-between items-start mb-2">
                      <p className="text-xs font-bold text-muted-foreground capitalize tracking-wider">Dispensary Expenses</p>
                      <div className="w-8 h-8 rounded bg-secondary flex items-center justify-center shrink-0 border border-border/50 shadow-sm">
                        <ArrowDownRight size={14} className="text-primary" />
                      </div>
                    </div>
                    <div>
                      <h3 className="text-2xl font-semibold text-foreground tracking-tight">{formatCurrency(todayExpenses)}</h3>
                      <p className="text-xs text-muted-foreground mt-1">Recorded today</p>
                    </div>
                  </div>

                  {/* Pending Prescriptions */}
                  <div className="bg-card rounded-md p-5 border border-border shadow-sm flex flex-col justify-between hover:border-purple-500/50 transition-colors">
                    <div className="flex justify-between items-start mb-2">
                      <p className="text-xs font-bold text-muted-foreground capitalize tracking-wider">Prescriptions In Queue</p>
                      <div className="w-8 h-8 rounded bg-purple-500/10 flex items-center justify-center shrink-0 border border-purple-500/20 shadow-sm">
                        <FileText size={14} className="text-purple-500" />
                      </div>
                    </div>
                    <div>
                      <h3 className="text-2xl font-semibold text-foreground tracking-tight">{pendingPrescriptions.length}</h3>
                      <p className="text-xs text-muted-foreground mt-1">Awaiting fulfillment at dispensary</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Navigation Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <button
                onClick={() => navigate('/pharmacy/medicines')}
                className="flex flex-col items-center justify-center gap-2 p-4 bg-muted/30 rounded-md border border-border hover:bg-muted/50 hover:border-emerald-500/50 transition-all group"
              >
                <Pill size={20} className="text-muted-foreground group-hover:text-emerald-500 transition-colors" />
                <span className="text-xs font-semibold text-foreground capitalize tracking-wider">Drug Catalog</span>
              </button>
              <button
                onClick={() => navigate('/pharmacy/batches')}
                className="flex flex-col items-center justify-center gap-2 p-4 bg-muted/30 rounded-md border border-border hover:bg-muted/50 hover:border-emerald-500/50 transition-all group"
              >
                <Layers size={20} className="text-muted-foreground group-hover:text-emerald-500 transition-colors" />
                <span className="text-xs font-semibold text-foreground capitalize tracking-wider">FEFO Batches</span>
              </button>
              <button
                onClick={() => navigate('/pharmacy/prescriptions')}
                className="flex flex-col items-center justify-center gap-2 p-4 bg-muted/30 rounded-md border border-border hover:bg-muted/50 hover:border-emerald-500/50 transition-all group"
              >
                <FileText size={20} className="text-muted-foreground group-hover:text-emerald-500 transition-colors" />
                <span className="text-xs font-semibold text-foreground capitalize tracking-wider">Prescriptions</span>
              </button>
              <button
                onClick={() => navigate('/pharmacy/pos')}
                className="flex flex-col items-center justify-center gap-2 p-4 bg-muted/30 rounded-md border border-border hover:bg-muted/50 hover:border-emerald-500/50 transition-all group"
              >
                <ShoppingCart size={20} className="text-muted-foreground group-hover:text-emerald-500 transition-colors" />
                <span className="text-xs font-semibold text-foreground capitalize tracking-wider">Dispensary POS</span>
              </button>
              <button
                onClick={() => navigate('/store-edit')}
                className="flex flex-col items-center justify-center gap-2 p-4 bg-muted/30 rounded-md border border-border hover:bg-muted/50 hover:border-emerald-500/50 transition-all group"
              >
                <Store size={20} className="text-muted-foreground group-hover:text-emerald-500 transition-colors" />
                <span className="text-xs font-semibold text-foreground capitalize tracking-wider">Settings</span>
              </button>
            </div>

            {/* FEFO Expiry Watchlist (Next 60 Days) */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                    <Clock size={16} className="text-amber-500" />
                    <span>FEFO Expiry Watchlist (Next 60 Days)</span>
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Batches automatically prioritized for dispensing</p>
                </div>
                <button
                  onClick={() => navigate('/pharmacy/batches')}
                  className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
                >
                  <span>View All Batches</span>
                  <ArrowRight size={14} />
                </button>
              </div>

              <div className="bg-card border border-border rounded-md overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-muted/40 text-muted-foreground text-xs uppercase font-semibold border-b border-border">
                      <tr>
                        <th className="py-3 px-4">Batch #</th>
                        <th className="py-3 px-4">Medicine</th>
                        <th className="py-3 px-4">Expiry Date</th>
                        <th className="py-3 px-4">Remaining</th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {expiringSoonBatches.slice(0, 6).map((b) => {
                        const med = medicines.find(m => m.id === b.medicine_id);
                        const badge = getExpiryBadge(b.expiry_date, b.status);
                        return (
                          <tr key={b.id} className="hover:bg-muted/20 transition-colors">
                            <td className="py-3 px-4 font-mono font-medium text-xs text-foreground">
                              {b.batch_number}
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-semibold text-foreground">{med?.brand_name || 'Medicine'}</p>
                              <p className="text-xs text-muted-foreground italic">{med?.generic_name || 'Generic'}</p>
                            </td>
                            <td className="py-3 px-4">
                              <span className={`px-2 py-0.5 rounded text-xs font-medium ${badge.className}`}>
                                {b.expiry_date} ({badge.label})
                              </span>
                            </td>
                            <td className="py-3 px-4 font-semibold text-foreground">
                              {b.current_stock_base} base units
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                onClick={() => handleQuarantine(b)}
                                className="px-2.5 py-1 rounded text-xs font-medium border border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 transition-colors"
                                title="Quarantine batch from dispensing"
                              >
                                Quarantine
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {expiringSoonBatches.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-muted-foreground">
                            <CheckCircle2 size={24} className="mx-auto text-emerald-500 mb-2 opacity-80" />
                            <p className="font-semibold text-sm">No batches expiring in the next 60 days</p>
                            <p className="text-xs mt-0.5">Your inventory expiry is well within safe thresholds.</p>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Recent Dispensing Sales */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                    <Receipt size={16} className="text-emerald-500" />
                    <span>Recent Dispensing Transactions</span>
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Completed prescriptions and counter sales</p>
                </div>
                <button
                  onClick={() => navigate('/pharmacy/pos')}
                  className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
                >
                  <span>Open POS</span>
                  <ArrowRight size={14} />
                </button>
              </div>

              <div className="bg-card border border-border rounded-md overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-muted/40 text-muted-foreground text-xs uppercase font-semibold border-b border-border">
                      <tr>
                        <th className="py-3 px-4">Invoice #</th>
                        <th className="py-3 px-4">Patient / Customer</th>
                        <th className="py-3 px-4">Total Amount</th>
                        <th className="py-3 px-4">Payment</th>
                        <th className="py-3 px-4">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {sales.slice(0, 6).map((s) => (
                        <tr key={s.id} className="hover:bg-muted/20 transition-colors">
                          <td className="py-3 px-4 font-mono font-medium text-xs text-primary">
                            {s.invoice_number || 'INV-' + s.id.slice(0, 6)}
                          </td>
                          <td className="py-3 px-4 font-semibold text-foreground">
                            {s.patient_name || 'Walk-in Customer'}
                          </td>
                          <td className="py-3 px-4 font-semibold text-foreground">
                            {formatCurrency(Number(s.total_amount) || 0)}
                          </td>
                          <td className="py-3 px-4">
                            <span className="capitalize px-2 py-0.5 rounded text-xs font-medium bg-muted text-foreground">
                              {s.payment_method || 'Cash'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs text-muted-foreground">
                            {s.created_at ? new Date(s.created_at).toLocaleDateString() : 'Today'}
                          </td>
                        </tr>
                      ))}
                      {sales.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-muted-foreground">
                            <ShoppingCart size={24} className="mx-auto text-muted-foreground/60 mb-2" />
                            <p className="font-semibold text-sm">No sales recorded yet</p>
                            <p className="text-xs mt-0.5">Use the Dispense POS to record your first sale.</p>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

          </div>

          {/* Right Column (4 cols) */}
          <div className="lg:col-span-4 space-y-8">
            
            {/* Pending Clinical Prescriptions */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                    <FileText size={16} className="text-purple-500" />
                    <span>Prescription Queue</span>
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Pending clinical dispensary orders</p>
                </div>
                <button
                  onClick={() => navigate('/pharmacy/prescriptions')}
                  className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
                >
                  <span>View All</span>
                  <ArrowRight size={14} />
                </button>
              </div>

              <div className="space-y-3">
                {pendingPrescriptions.slice(0, 5).map((p) => (
                  <div
                    key={p.id}
                    className="p-4 rounded-md border border-border bg-card shadow-sm hover:border-purple-500/40 transition-all flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-purple-600 dark:text-purple-400">{p.prescription_number}</span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-600 dark:text-purple-400">
                          Pending
                        </span>
                      </div>
                      <p className="font-semibold text-sm text-foreground truncate mt-1">{p.patient_name || 'Walk-in Patient'}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        Dr. {p.doctor_name || 'Physician'} &bull; {p.diagnosis || 'Prescription Order'}
                      </p>
                    </div>
                    <button
                      onClick={() => navigate(`/pharmacy/pos?rxId=${p.id}`)}
                      className="px-3 py-1.5 rounded-md text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-sm shrink-0"
                    >
                      Dispense
                    </button>
                  </div>
                ))}
                {pendingPrescriptions.length === 0 && (
                  <div className="p-8 rounded-md border border-border bg-card text-center text-muted-foreground">
                    <CheckCircle2 size={24} className="mx-auto text-muted-foreground/60 mb-2" />
                    <p className="font-semibold text-sm">Prescription Queue Clear</p>
                    <p className="text-xs mt-0.5">No pending prescriptions awaiting dispensary fulfillment.</p>
                  </div>
                )}
              </div>
            </div>

            {/* Inventory Health Summary */}
            <div className="space-y-4">
              <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                <Package size={16} className="text-blue-500" />
                <span>Inventory Health</span>
              </h3>

              <div className="bg-card border border-border rounded-md p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-xs font-medium text-muted-foreground">Total Cataloged Medicines</span>
                  <span className="text-sm font-semibold text-foreground">{totalMedicines}</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-xs font-medium text-muted-foreground">Active FEFO Batches</span>
                  <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">{activeBatches.length}</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-xs font-medium text-muted-foreground">Expiring in 60 Days</span>
                  <span className={`text-sm font-semibold ${expiringSoonBatches.length > 0 ? 'text-amber-500' : 'text-foreground'}`}>
                    {expiringSoonBatches.length}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-border">
                  <span className="text-xs font-medium text-muted-foreground">Low Stock Medicines</span>
                  <span className={`text-sm font-semibold ${lowStockMedicines.length > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-foreground'}`}>
                    {lowStockMedicines.length}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-xs font-medium text-muted-foreground">Quarantined Batches</span>
                  <span className={`text-sm font-semibold ${quarantinedBatches.length > 0 ? 'text-rose-500' : 'text-foreground'}`}>
                    {quarantinedBatches.length}
                  </span>
                </div>
              </div>
            </div>

            {/* Dispensary Guidelines Card */}
            <div className="p-5 rounded-md border border-emerald-500/20 bg-emerald-500/5 space-y-3">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-semibold text-sm">
                <Sparkles size={16} />
                <span>FEFO Standards Active</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                First-Expired, First-Out (FEFO) order is actively enforced in the dispensary POS. Sub-unit stock deductions (Box, Strip, Tablet) calculate automatically upon sale confirmation.
              </p>
              <div className="pt-1">
                <button
                  onClick={() => navigate('/pharmacy/medicines')}
                  className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
                >
                  <span>Manage Drug Catalog</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            </div>

          </div>

        </div>

        {/* Top-Selling Drugs, Batch Margin & Slow-Moving Insight */}
        <div className="p-5 rounded-md border border-border bg-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <TrendingUp size={17} className="text-primary" />
                <span>Drug Performance, Batch Margins &amp; Slow-Moving Risk</span>
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Monitor top-selling medicines, per-batch profit margins, and slow-moving stock at risk of expiry.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-muted/40 p-1 rounded-xl border border-border">
                {[
                  { id: 'top_selling', label: `Top Selling (${analytics.top_selling.length})` },
                  { id: 'batch_margins', label: `Batch Margins (${analytics.batch_margins.length})` },
                  { id: 'slow_moving', label: `Slow-Moving / Near-Expiry (${analytics.slow_moving.length})` },
                ].map(t => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setAnalyticsTab(t.id as any)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      analyticsTab === t.id
                        ? 'bg-card text-foreground shadow-sm border border-border'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  const today = new Date().toISOString().split('T')[0];
                  if (analyticsTab === 'top_selling') {
                    downloadCsv(
                      `pharmacy-top-selling-${today}.csv`,
                      ['Medicine', 'Generic', 'Base Units Sold', 'Revenue', 'Est Cost', 'Gross Profit', 'Margin %'],
                      analytics.top_selling.map((r: any) => [r.medicine_name, r.generic_name || '', r.base_units_sold, r.revenue, r.cost, r.profit, `${r.margin_pct}%`])
                    );
                  } else if (analyticsTab === 'batch_margins') {
                    downloadCsv(
                      `pharmacy-batch-margins-${today}.csv`,
                      ['Medicine', 'Batch Number', 'Expiry Date', 'Sold Base Units', 'Revenue', 'Profit', 'Margin %'],
                      analytics.batch_margins.map((r: any) => [r.medicine_name, r.batch_number, r.expiry_date || '', r.base_units_sold, r.revenue, r.profit, `${r.margin_pct}%`])
                    );
                  } else {
                    const filtered = analytics.slow_moving.filter((r: any) => expiryWindow === 'all' || Number(r.days_to_expiry) <= expiryWindow);
                    downloadCsv(
                      `pharmacy-near-expiry-watchlist-${today}.csv`,
                      ['Medicine', 'Batch Number', 'Expiry Date', 'Days To Expiry', 'Stock Base', 'Sold 30d', 'Stock Value', 'Risk'],
                      filtered.map((r: any) => [r.medicine_name, r.batch_number, r.expiry_date, r.days_to_expiry, r.current_stock_base, r.sold_last_30_days, r.stock_value_cost, r.risk_level])
                    );
                  }
                }}
                className="px-3 py-1.5 rounded-xl border border-border bg-card text-foreground text-xs font-bold hover:bg-muted flex items-center gap-1.5"
              >
                <Download size={13} /> Export CSV
              </button>
            </div>
          </div>

          {analyticsTab === 'top_selling' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="py-2 px-3">Medicine</th>
                    <th className="py-2 px-3 text-right">Base Units Sold</th>
                    <th className="py-2 px-3 text-right">Revenue</th>
                    <th className="py-2 px-3 text-right">Est. Cost</th>
                    <th className="py-2 px-3 text-right">Gross Profit</th>
                    <th className="py-2 px-3 text-right">Margin %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {analytics.top_selling.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-muted-foreground">
                        No pharmacy dispensing sales recorded yet.
                      </td>
                    </tr>
                  ) : (
                    analytics.top_selling.map((row: any) => (
                      <tr key={row.medicine_id}>
                        <td className="py-2.5 px-3">
                          <p className="font-bold text-foreground">{row.medicine_name}</p>
                          {row.generic_name && <p className="text-[11px] text-muted-foreground italic">{row.generic_name}</p>}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold">{row.base_units_sold}</td>
                        <td className="py-2.5 px-3 text-right font-bold">{formatCurrency(row.revenue)}</td>
                        <td className="py-2.5 px-3 text-right text-muted-foreground">{formatCurrency(row.cost)}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(row.profit)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold">{row.margin_pct}%</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {analyticsTab === 'batch_margins' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="py-2 px-3">Batch / Medicine</th>
                    <th className="py-2 px-3">Expiry</th>
                    <th className="py-2 px-3 text-right">Sold (Base)</th>
                    <th className="py-2 px-3 text-right">Revenue</th>
                    <th className="py-2 px-3 text-right">Profit</th>
                    <th className="py-2 px-3 text-right">Margin %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {analytics.batch_margins.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-muted-foreground">
                        No batch margin data recorded yet.
                      </td>
                    </tr>
                  ) : (
                    analytics.batch_margins.map((row: any) => (
                      <tr key={row.batch_id}>
                        <td className="py-2.5 px-3">
                          <p className="font-bold text-foreground">{row.medicine_name}</p>
                          <p className="text-[11px] font-mono text-muted-foreground">Lot: {row.batch_number}</p>
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground">{row.expiry_date || '—'}</td>
                        <td className="py-2.5 px-3 text-right font-semibold">{row.base_units_sold}</td>
                        <td className="py-2.5 px-3 text-right font-bold">{formatCurrency(row.revenue)}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(row.profit)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold">{row.margin_pct}%</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {analyticsTab === 'slow_moving' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-[11px] font-bold text-muted-foreground mr-1">Near-Expiry Watchlist:</span>
                {(['all', 30, 60, 90] as const).map(win => (
                  <button
                    key={String(win)}
                    type="button"
                    onClick={() => setExpiryWindow(win)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                      expiryWindow === win
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background text-muted-foreground border-border hover:text-foreground'
                    }`}
                  >
                    {win === 'all' ? 'All Slow / Expiring' : `<= ${win} Days`}
                  </button>
                ))}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      <th className="py-2 px-3">Medicine / Batch</th>
                      <th className="py-2 px-3">Expiry</th>
                      <th className="py-2 px-3 text-right">Stock (Base)</th>
                      <th className="py-2 px-3 text-right">Sold (30d)</th>
                      <th className="py-2 px-3 text-right">Stock Value</th>
                      <th className="py-2 px-3 text-right">Risk</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {(() => {
                      const rows = analytics.slow_moving.filter((r: any) => expiryWindow === 'all' || Number(r.days_to_expiry) <= expiryWindow);
                      if (rows.length === 0) {
                        return (
                          <tr>
                            <td colSpan={6} className="py-6 text-center text-muted-foreground">
                              No slow-moving or near-expiry batches detected in this window.
                            </td>
                          </tr>
                        );
                      }
                      return rows.map((row: any) => (
                        <tr key={row.batch_id}>
                          <td className="py-2.5 px-3">
                            <p className="font-bold text-foreground">{row.medicine_name}</p>
                            <p className="text-[11px] font-mono text-muted-foreground">Lot: {row.batch_number}</p>
                          </td>
                          <td className="py-2.5 px-3">
                            {row.expiry_date} ({row.days_to_expiry}d)
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold">{row.current_stock_base}</td>
                          <td className="py-2.5 px-3 text-right">{row.sold_last_30_days}</td>
                          <td className="py-2.5 px-3 text-right font-bold">{formatCurrency(row.stock_value_cost)}</td>
                          <td className="py-2.5 px-3 text-right">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              row.risk_level === 'critical'
                                ? 'bg-rose-500/15 text-rose-600'
                                : row.risk_level === 'near_expiry'
                                  ? 'bg-amber-500/15 text-amber-600'
                                  : 'bg-muted text-muted-foreground'
                            }`}>
                              {row.risk_level === 'critical' ? 'Critical Expiry' : row.risk_level === 'near_expiry' ? 'Near Expiry' : 'Slow-Moving'}
                            </span>
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
