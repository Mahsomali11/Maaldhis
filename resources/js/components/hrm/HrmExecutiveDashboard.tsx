import { useCallback, useEffect, useState } from 'react';
import { router } from '@inertiajs/react';
import {
  Activity, Award, Calendar, CheckCircle2, Clock, Cpu, FileSpreadsheet,
  Fingerprint, Plus, RefreshCw, Sparkles, Store, Trophy, UserCheck,
  UserPlus, Users, Wifi, WifiOff
} from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/context/AppContext';
import { accountingFetch, getTodayIso } from '@/lib/accountingApi';
import TrialExpiryBanner from '@/components/TrialExpiryBanner';

interface EarlyWinner {
  rank: number;
  summary_id: string;
  employee_id: string;
  employee_code: string;
  full_name: string;
  department: string;
  position: string;
  shift_name: string;
  first_in_time: string;
  early_minutes: number;
  early_label: string;
}

interface BiometricDeviceRow {
  id: string;
  device_name: string;
  serial_number?: string | null;
  brand_or_model?: string | null;
  location?: string | null;
  connection_type: string;
  last_seen_at?: string | null;
  status: 'online' | 'offline' | 'inactive';
}

interface RecentPunchRow {
  id: string;
  punch_time: string;
  punch_type: 'in' | 'out' | 'auto';
  source: string;
  employee?: {
    id: string;
    employee_code: string;
    full_name: string;
    department?: string;
    position?: string;
  } | null;
  device?: {
    id: string;
    device_name: string;
    brand_or_model?: string;
  } | null;
}

export default function HrmExecutiveDashboard() {
  const { currentStore, user } = useApp();
  const storeId = currentStore?.id;
  const userRole = user?.role || 'owner';

  const [selectedDate, setSelectedDate] = useState(getTodayIso());
  const [loading, setLoading] = useState(true);
  const [kpis, setKpis] = useState({
    total_employees: 0,
    present_count: 0,
    late_count: 0,
    early_arrivals_count: 0,
    absent_count: 0,
    on_leave_count: 0,
  });
  const [topEarlyArrivals, setTopEarlyArrivals] = useState<EarlyWinner[]>([]);
  const [devices, setDevices] = useState<BiometricDeviceRow[]>([]);
  const [recentPunches, setRecentPunches] = useState<RecentPunchRow[]>([]);

  const loadDashboard = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    try {
      const res = await accountingFetch<{
        today_kpis?: typeof kpis;
        top_early_arrivals?: EarlyWinner[];
        devices?: BiometricDeviceRow[];
        recent_punches?: RecentPunchRow[];
      }>(`/api/hrm/overview?store_id=${encodeURIComponent(storeId)}&date=${encodeURIComponent(selectedDate)}`);

      if (res.today_kpis) setKpis(res.today_kpis);
      setTopEarlyArrivals(res.top_early_arrivals || []);
      setDevices(res.devices || []);
      setRecentPunches(res.recent_punches || []);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load HRM Executive Dashboard');
    } finally {
      setLoading(false);
    }
  }, [storeId, selectedDate]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const currentDateFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const onlineDevicesCount = devices.filter((d) => d.status === 'online').length;

  return (
    <div className="min-h-screen bg-background pb-16">
      {/* Executive Header */}
      <div className="bg-card border-b border-border px-6 md:px-8 py-8">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 text-muted-foreground mb-2">
              <Calendar size={14} />
              <span className="text-xs font-semibold capitalize tracking-wider">{currentDateFormatted}</span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-primary/10 text-primary border border-primary/25">
                HRM &amp; Biometric Attendance
              </span>
            </div>
            <h1 className="text-3xl font-light text-foreground tracking-tight capitalize">
              Welcome back, <span className="font-semibold">{currentStore?.store_name || 'Organization'}</span>
            </h1>
            <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
              Monitor live biometric check-ins, daily Top 3 Early Arrivals, workforce attendance, shifts, and leave requests across your organization.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {(userRole === 'owner' || userRole === 'admin') && (
              <button
                type="button"
                onClick={() => router.visit('/store-edit')}
                className="h-10 px-4 rounded-xl bg-muted text-foreground text-xs sm:text-sm font-bold hover:bg-accent transition-colors flex items-center gap-2 border border-border"
              >
                <Store size={15} />
                <span>Organization Settings</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => router.visit('/hrm/devices')}
              className="h-10 px-4 rounded-xl bg-card text-foreground text-xs sm:text-sm font-bold hover:bg-muted transition-colors flex items-center gap-2 border border-border shadow-sm"
            >
              <Cpu size={15} className="text-primary" />
              <span>Register Biometric Device</span>
            </button>
            <button
              type="button"
              onClick={() => router.visit('/hrm/employees')}
              className="h-10 px-5 rounded-xl bg-primary text-primary-foreground text-xs sm:text-sm font-bold hover:opacity-95 transition-all shadow-md flex items-center gap-2"
            >
              <UserPlus size={15} />
              <span>Add Employee</span>
            </button>
          </div>
        </div>
      </div>

      <div className="p-6 md:px-8 max-w-7xl mx-auto w-full space-y-8">
        <TrialExpiryBanner />

        {/* Quick Actions Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => router.visit('/hrm/employees')}
            className="bg-card hover:bg-muted/50 border border-border rounded-2xl p-4 text-left transition-all shadow-sm flex items-center justify-between group"
          >
            <div>
              <p className="text-xs font-bold text-muted-foreground">Workforce</p>
              <p className="text-sm font-black text-foreground group-hover:text-primary mt-0.5">Add / Manage Employees</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <UserPlus size={18} />
            </div>
          </button>

          <button
            type="button"
            onClick={() => router.visit('/hrm/devices')}
            className="bg-card hover:bg-muted/50 border border-border rounded-2xl p-4 text-left transition-all shadow-sm flex items-center justify-between group"
          >
            <div>
              <p className="text-xs font-bold text-muted-foreground">Hardware Terminals</p>
              <p className="text-sm font-black text-foreground group-hover:text-primary mt-0.5">Register Biometric Device</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Cpu size={18} />
            </div>
          </button>

          <button
            type="button"
            onClick={() => router.visit('/hrm/attendance?tab=all_report')}
            className="bg-card hover:bg-muted/50 border border-border rounded-2xl p-4 text-left transition-all shadow-sm flex items-center justify-between group"
          >
            <div>
              <p className="text-xs font-bold text-muted-foreground">Organization View</p>
              <p className="text-sm font-black text-foreground group-hover:text-primary mt-0.5">View All Report</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <FileSpreadsheet size={18} />
            </div>
          </button>

          <button
            type="button"
            onClick={() => router.visit('/hrm/attendance?tab=personal_report')}
            className="bg-card hover:bg-muted/50 border border-border rounded-2xl p-4 text-left transition-all shadow-sm flex items-center justify-between group"
          >
            <div>
              <p className="text-xs font-bold text-muted-foreground">Individual Analytics</p>
              <p className="text-sm font-black text-foreground group-hover:text-primary mt-0.5">View Personal Report</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <UserCheck size={18} />
            </div>
          </button>
        </div>

        {/* Today's Attendance Overview KPIs */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-black text-foreground uppercase tracking-wider flex items-center gap-2">
              <Activity size={16} className="text-primary" />
              <span>Attendance Overview ({selectedDate})</span>
            </h2>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-card border border-border text-xs font-bold"
              />
              <button
                type="button"
                onClick={loadDashboard}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-card border border-border text-xs font-bold hover:bg-muted"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            <div className="bg-card border border-border rounded-2xl p-5 shadow-sm">
              <p className="text-xs font-bold text-muted-foreground uppercase">Total Employees</p>
              <p className="text-3xl font-black text-foreground mt-2 tabular-nums">{kpis.total_employees}</p>
              <p className="text-xs text-muted-foreground mt-1">Active workforce</p>
            </div>
            <div className="bg-card border border-emerald-500/25 rounded-2xl p-5 shadow-sm">
              <p className="text-xs font-bold text-emerald-600 uppercase">Present</p>
              <p className="text-3xl font-black text-emerald-600 mt-2 tabular-nums">{kpis.present_count}</p>
              <p className="text-xs text-muted-foreground mt-1">{kpis.early_arrivals_count} arrived early</p>
            </div>
            <div className="bg-card border border-amber-500/25 rounded-2xl p-5 shadow-sm">
              <p className="text-xs font-bold text-amber-600 uppercase">Late</p>
              <p className="text-3xl font-black text-amber-600 mt-2 tabular-nums">{kpis.late_count}</p>
              <p className="text-xs text-muted-foreground mt-1">After shift grace period</p>
            </div>
            <div className="bg-card border border-rose-500/25 rounded-2xl p-5 shadow-sm">
              <p className="text-xs font-bold text-rose-600 uppercase">Absent</p>
              <p className="text-3xl font-black text-rose-600 mt-2 tabular-nums">{kpis.absent_count}</p>
              <p className="text-xs text-muted-foreground mt-1">No check-in yet</p>
            </div>
            <div className="bg-card border border-blue-500/25 rounded-2xl p-5 shadow-sm">
              <p className="text-xs font-bold text-blue-600 uppercase">On Leave</p>
              <p className="text-3xl font-black text-blue-600 mt-2 tabular-nums">{kpis.on_leave_count}</p>
              <p className="text-xs text-muted-foreground mt-1">Approved leave</p>
            </div>
          </div>
        </div>

        {/* Daily Top 3 Early Arrivals Spotlight */}
        <div className="bg-gradient-to-br from-emerald-500/10 via-card to-primary/5 border border-emerald-500/25 rounded-3xl p-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 shrink-0">
                <Trophy size={22} />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base sm:text-lg font-black text-foreground">
                    Daily Top 3 Early Arrivals Spotlight
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                    Maalin Walba 3-da Ugu Soo Horreeya
                  </span>
                </div>
                <p className="text-xs font-medium text-muted-foreground">
                  Top 3 earliest employees who checked in on time or ahead of their shift on {selectedDate}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => router.visit('/hrm/attendance?tab=all_report')}
              className="text-xs font-black text-primary hover:underline"
            >
              Open Full Attendance Report →
            </button>
          </div>

          {topEarlyArrivals.length === 0 ? (
            <div className="bg-card/80 border border-border/70 rounded-2xl p-6 text-center">
              <Sparkles size={24} className="mx-auto text-muted-foreground/50 mb-2" />
              <p className="text-sm font-bold text-foreground">No early or on-time check-ins recorded for {selectedDate}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Punches from connected biometric devices or manual entries will automatically rank the top 3 earliest arrivals here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {topEarlyArrivals.map((winner) => {
                const medalColors =
                  winner.rank === 1
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-600'
                    : winner.rank === 2
                      ? 'border-slate-400/40 bg-slate-500/10 text-slate-600 dark:text-slate-300'
                      : 'border-orange-500/40 bg-orange-500/10 text-orange-600';
                return (
                  <div
                    key={winner.summary_id}
                    onClick={() => winner.employee_id && router.visit(`/hrm/employees/${winner.employee_id}`)}
                    className="bg-card border border-border rounded-2xl p-4 shadow-sm flex items-start justify-between gap-3 cursor-pointer hover:border-emerald-500/40 transition"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className={`w-10 h-10 rounded-xl border flex items-center justify-center font-black text-sm shrink-0 ${medalColors}`}>
                        #{winner.rank}
                      </div>
                      <div className="min-w-0">
                        <p className="font-black text-sm text-foreground truncate">{winner.full_name}</p>
                        <p className="text-xs font-bold text-muted-foreground truncate">
                          {winner.employee_code} · {winner.department} ({winner.position})
                        </p>
                        <div className="flex items-center gap-2 mt-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 text-[11px] font-black">
                            In: {winner.first_in_time}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary text-[11px] font-black">
                            {winner.early_label}
                          </span>
                        </div>
                      </div>
                    </div>
                    <Award size={20} className="text-emerald-500 shrink-0 opacity-75" />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Biometric Devices Sync Status & Live Punches Feed */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Biometric Terminals Status */}
          <div className="lg:col-span-5 bg-card border border-border rounded-2xl shadow-sm overflow-hidden flex flex-col justify-between">
            <div>
              <div className="px-5 py-4 border-b border-border bg-muted/30 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Cpu size={16} className="text-primary" />
                  <h3 className="text-sm font-black text-foreground">Biometric Devices Status</h3>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-500/10 text-emerald-600">
                  {onlineDevicesCount} / {devices.length} Online
                </span>
              </div>

              {devices.length === 0 ? (
                <div className="p-8 text-center">
                  <Cpu size={28} className="mx-auto text-muted-foreground/40 mb-2" />
                  <p className="text-sm font-bold text-foreground">No biometric terminals connected</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Connect ZKTeco, Hikvision, Suprema, or Webhook terminals to stream real-time attendance punches.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {devices.slice(0, 5).map((dev) => (
                    <div key={dev.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-foreground truncate">{dev.device_name}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {dev.brand_or_model || 'Universal'} · {dev.location || 'Main'}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            dev.status === 'online'
                              ? 'bg-emerald-500/10 text-emerald-600'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {dev.status === 'online' ? <Wifi size={11} /> : <WifiOff size={11} />}
                          {dev.status}
                        </span>
                        {dev.last_seen_at && (
                          <p className="text-[10px] text-muted-foreground mt-0.5">
                            {new Date(dev.last_seen_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-border bg-muted/15">
              <button
                type="button"
                onClick={() => router.visit('/hrm/devices')}
                className="w-full py-2 rounded-xl bg-card border border-border text-xs font-bold text-foreground hover:bg-muted transition-colors"
              >
                Manage Biometric Devices &amp; API Keys
              </button>
            </div>
          </div>

          {/* Recent Live Punches Feed */}
          <div className="lg:col-span-7 bg-card border border-border rounded-2xl shadow-sm overflow-hidden flex flex-col justify-between">
            <div>
              <div className="px-5 py-4 border-b border-border bg-muted/30 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Fingerprint size={16} className="text-primary" />
                  <h3 className="text-sm font-black text-foreground">Recent Live Punches Feed</h3>
                </div>
                <span className="text-xs font-bold text-muted-foreground">Latest {recentPunches.length} punches</span>
              </div>

              {recentPunches.length === 0 ? (
                <div className="p-8 text-center">
                  <Clock size={28} className="mx-auto text-muted-foreground/40 mb-2" />
                  <p className="text-sm font-bold text-foreground">No attendance punches recorded yet</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Biometric and manual check-ins will appear here in real time.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-border max-h-[340px] overflow-y-auto">
                  {recentPunches.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => p.employee?.id && router.visit(`/hrm/employees/${p.employee.id}`)}
                      className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-muted/20 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-foreground truncate">
                          {p.employee?.full_name || 'Employee'}{' '}
                          <span className="font-mono text-xs text-muted-foreground">({p.employee?.employee_code})</span>
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {p.employee?.department || 'General'} · Source: {p.device?.device_name || p.source}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                            p.punch_type === 'out'
                              ? 'bg-amber-500/15 text-amber-600'
                              : 'bg-emerald-500/10 text-emerald-600'
                          }`}
                        >
                          {p.punch_type === 'out' ? 'Check-Out' : 'Check-In'}
                        </span>
                        <span className="font-mono text-xs font-bold text-foreground">
                          {new Date(p.punch_time).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-border bg-muted/15 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => router.visit('/hrm/attendance?tab=all_report')}
                className="flex-1 py-2 rounded-xl bg-card border border-border text-xs font-bold text-foreground hover:bg-muted transition-colors"
              >
                View All Attendance Report
              </button>
              <button
                type="button"
                onClick={() => router.visit('/hrm/attendance?tab=personal_report')}
                className="flex-1 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:opacity-95 transition-all"
              >
                View Personal Attendance Report
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

