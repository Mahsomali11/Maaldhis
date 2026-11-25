import { useCallback, useEffect, useState } from 'react';
import { router, usePage } from '@inertiajs/react';
import {
  ArrowLeft, Calendar, ChevronLeft, ChevronRight, Clock, Cpu, Download, Edit3,
  Fingerprint, Layers, Mail, Phone, Printer, UploadCloud, User, X
} from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '@/components/PageHeader';
import { useApp } from '@/context/AppContext';
import { accountingFetch, exportAccountingCsv, getTodayIso } from '@/lib/accountingApi';

interface CalendarDayCell {
  date: string;
  day: number;
  weekday: string;
  status: 'present' | 'late' | 'absent' | 'on_leave' | 'off_day' | 'upcoming' | 'half_day';
  first_in_time: string | null;
  last_out_time: string | null;
  early_minutes: number;
  late_minutes: number;
  worked_minutes: number;
  worked_hours: number;
  overtime_minutes: number;
  overtime_hours: number;
  note?: string | null;
}

function formatDurationMinutes(mins: number): string {
  const total = Math.max(0, Math.round(mins || 0));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export default function HrmEmployeeDetailPage({ employeeId: propEmployeeId }: { employeeId?: string }) {
  const { url, props } = usePage<any>();
  const { currentStore, formatCurrency } = useApp();
  const storeId = currentStore?.id;
  const today = getTodayIso();

  const resolvedEmployeeId =
    propEmployeeId ||
    props?.employeeId ||
    url.split('?')[0].split('/').filter(Boolean).pop() ||
    '';

  const [month, setMonth] = useState(() => today.slice(0, 7)); // YYYY-MM
  const [loading, setLoading] = useState(true);
  const [employee, setEmployee] = useState<any>(null);
  const [kpis, setKpis] = useState({
    days_present: 0,
    on_time_or_early_days: 0,
    early_arrivals_count: 0,
    total_early_minutes: 0,
    late_count: 0,
    total_late_minutes: 0,
    days_absent: 0,
    days_on_leave: 0,
    total_worked_minutes: 0,
    total_worked_hours: 0,
    total_overtime_minutes: 0,
    total_overtime_hours: 0,
  });
  const [calendarDays, setCalendarDays] = useState<CalendarDayCell[]>([]);
  const [dailyRecords, setDailyRecords] = useState<any[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [devices, setDevices] = useState<any[]>([]);
  const [biometricSyncs, setBiometricSyncs] = useState<any[]>([]);
  const [biometricSyncSummary, setBiometricSyncSummary] = useState<any>(null);
  const [pushModalOpen, setPushModalOpen] = useState(false);
  const [selectedDeviceId, setSelectedDeviceId] = useState('all');
  const [pushing, setPushing] = useState(false);

  // Quick Manual Punch Modal
  const [punchOpen, setPunchOpen] = useState(false);
  const [punchDate, setPunchDate] = useState(today);
  const [checkInTime, setCheckInTime] = useState('07:45');
  const [checkOutTime, setCheckOutTime] = useState('17:05');
  const [punchNote, setPunchNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Edit Employee Modal
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    full_name: '',
    employee_code: '',
    department_id: '',
    position: '',
    shift_id: '',
    biometric_user_id: '',
    basic_salary: '0',
    phone: '',
    email: '',
    hire_date: today,
    status: 'active',
  });

  const loadProfile = useCallback(async () => {
    if (!storeId || !resolvedEmployeeId) return;
    setLoading(true);
    try {
      const [detailRes, ovRes] = await Promise.all([
        accountingFetch<any>(
          `/api/hrm/employees/${encodeURIComponent(resolvedEmployeeId)}?store_id=${encodeURIComponent(storeId)}&month=${encodeURIComponent(month)}`
        ),
        accountingFetch<any>(`/api/hrm/overview?store_id=${encodeURIComponent(storeId)}`),
      ]);

      setEmployee(detailRes.employee || null);
      if (detailRes.monthly_kpis) setKpis(detailRes.monthly_kpis);
      setCalendarDays(detailRes.calendar_days || []);
      setDailyRecords(detailRes.daily_records || []);
      setLeaveRequests(detailRes.leave_requests || []);
      setBiometricSyncs(detailRes.biometric_syncs || []);
      setBiometricSyncSummary(detailRes.biometric_sync_summary || null);
      setDepartments(ovRes.departments || []);
      setShifts(ovRes.shifts || []);
      setDevices((ovRes.devices || []).filter((d: any) => d.status !== 'inactive'));
    } catch (err: any) {
      toast.error(err.message || 'Failed to load employee profile');
    } finally {
      setLoading(false);
    }
  }, [storeId, resolvedEmployeeId, month]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const shiftMonth = (delta: number) => {
    const [y, m] = month.split('-').map(Number);
    const dt = new Date(y, m - 1 + delta, 1);
    const nextMonth = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    setMonth(nextMonth);
  };

  const handleRecordPunch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || !employee) return;
    setSubmitting(true);
    try {
      const res = await accountingFetch<{ message: string }>(`/api/hrm/attendance/manual`, {
        method: 'POST',
        body: JSON.stringify({
          store_id: storeId,
          employee_id: employee.id,
          attendance_date: punchDate,
          check_in_time: checkInTime,
          check_out_time: checkOutTime,
          note: punchNote,
          source: 'manual',
        }),
      });
      toast.success(res.message || 'Attendance recorded');
      setPunchOpen(false);
      await loadProfile();
    } catch (err: any) {
      toast.error(err.message || 'Failed to record punch');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = () => {
    if (!employee) return;
    setEditForm({
      full_name: employee.full_name || '',
      employee_code: employee.employee_code || '',
      department_id: employee.department_id || '',
      position: employee.position || '',
      shift_id: employee.shift_id || '',
      biometric_user_id: employee.biometric_user_id || '',
      basic_salary: String(employee.basic_salary ?? 0),
      phone: employee.phone || '',
      email: employee.email || '',
      hire_date: employee.hire_date || today,
      status: employee.status || 'active',
    });
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || !employee) return;
    setSubmitting(true);
    try {
      const res = await accountingFetch<{ message: string }>(`/api/hrm/employees/${employee.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          store_id: storeId,
          ...editForm,
          basic_salary: Number(editForm.basic_salary) || 0,
        }),
      });
      toast.success(res.message || 'Profile updated');
      setEditOpen(false);
      await loadProfile();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update employee');
    } finally {
      setSubmitting(false);
    }
  };

  const executePushBiometric = async (deviceId: string | null) => {
    if (!storeId || !employee) return;
    setPushing(true);
    try {
      const res = await accountingFetch<{ message: string }>(`/api/hrm/employees/${employee.id}/push-biometric`, {
        method: 'POST',
        body: JSON.stringify({
          store_id: storeId,
          device_id: deviceId === 'all' ? null : deviceId,
        }),
      });
      toast.success(res.message || 'Uploaded to biometric device');
      setPushModalOpen(false);
      await loadProfile();
    } catch (err: any) {
      toast.error(err.message || 'Biometric upload failed');
    } finally {
      setPushing(false);
    }
  };

  const handleUploadToBiometric = () => {
    if (devices.length === 0) {
      toast.error('No active biometric devices connected for this store.');
      return;
    }
    if (devices.length === 1) {
      executePushBiometric(devices[0].id);
      return;
    }
    setSelectedDeviceId('all');
    setPushModalOpen(true);
  };

  const handleExportCsv = () => {
    if (!employee) return;
    exportAccountingCsv(
      `employee-attendance-${employee.employee_code}-${month}.csv`,
      ['Date', 'Weekday', 'Status', 'Check-In', 'Check-Out', 'Early (m)', 'Late (m)', 'Worked Hours', 'Overtime Hours', 'Note'],
      calendarDays.map((c) => [
        c.date,
        c.weekday,
        c.status,
        c.first_in_time || '—',
        c.last_out_time || '—',
        c.early_minutes,
        c.late_minutes,
        c.worked_hours.toFixed(2),
        c.overtime_hours.toFixed(2),
        c.note || '',
      ])
    );
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-background pb-16">
      <PageHeader
        title={employee ? `${employee.full_name} (${employee.employee_code})` : 'Employee Profile'}
        showBack={true}
        rightAction={
          <div className="no-print flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={pushing}
              onClick={handleUploadToBiometric}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-sm hover:opacity-95 disabled:opacity-50"
            >
              <UploadCloud size={14} />
              <span>{pushing ? 'Uploading...' : 'Upload to Biometric'}</span>
            </button>
            <button
              type="button"
              onClick={() => setPunchOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-card border border-border text-xs font-bold hover:bg-muted shadow-sm"
            >
              <Fingerprint size={14} className="text-primary" />
              <span>Record Punch</span>
            </button>
            <button
              type="button"
              onClick={openEditModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-card border border-border text-xs font-bold hover:bg-muted shadow-sm"
            >
              <Edit3 size={14} />
              <span>Edit Profile</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-card border border-border text-xs font-bold hover:bg-muted shadow-sm"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-sm"
            >
              <Printer size={14} />
              <span>Print</span>
            </button>
          </div>
        }
      />

      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-8 space-y-6">
        {loading && !employee ? (
          <div className="bg-card border border-border rounded-2xl p-12 text-center text-sm font-bold text-muted-foreground">
            Loading Employee Profile &amp; Monthly Attendance...
          </div>
        ) : !employee ? (
          <div className="bg-card border border-border rounded-2xl p-12 text-center space-y-3">
            <p className="font-bold text-foreground">Employee not found</p>
            <button
              type="button"
              onClick={() => router.visit('/hrm/employees')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
            >
              <ArrowLeft size={14} /> Back to Employees Directory
            </button>
          </div>
        ) : (
          <>
            {/* 1. Comprehensive Employee Profile Card */}
            <div className="bg-card border border-border rounded-3xl p-6 shadow-sm">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="flex items-start gap-4">
                  <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary font-black text-2xl shrink-0">
                    {employee.full_name.charAt(0).toUpperCase()}
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h2 className="text-xl font-black text-foreground">{employee.full_name}</h2>
                      <span className="px-2.5 py-0.5 rounded-lg bg-muted font-mono text-xs font-black text-foreground">
                        {employee.employee_code}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold capitalize ${
                          employee.status === 'active'
                            ? 'bg-emerald-500/10 text-emerald-600'
                            : employee.status === 'on_leave'
                              ? 'bg-blue-500/10 text-blue-600'
                              : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {employee.status.replace('_', ' ')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-medium text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <Layers size={13} className="text-primary" />
                        Department: <strong className="text-foreground">{employee.department || 'General'}</strong> ({employee.position || 'Staff'})
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock size={13} className="text-primary" />
                        Shift: <strong className="text-foreground">{employee.shift?.name || 'General Shift'}</strong> ({employee.shift?.start_time || '08:00'}–{employee.shift?.end_time || '17:00'})
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Fingerprint size={13} className="text-primary" />
                        Biometric ID: <code className="font-mono font-bold text-primary">{employee.biometric_user_id || employee.employee_code}</code>
                        {biometricSyncSummary?.status === 'synced' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600">Synced</span>
                        )}
                        {biometricSyncSummary?.status === 'pending' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600">Pending Sync</span>
                        )}
                        {biometricSyncSummary?.status === 'failed' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-600">Sync Failed</span>
                        )}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground pt-1">
                      {employee.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone size={12} /> {employee.phone}
                        </span>
                      )}
                      {employee.email && (
                        <span className="inline-flex items-center gap-1">
                          <Mail size={12} /> {employee.email}
                        </span>
                      )}
                      {employee.hire_date && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar size={12} /> Hired: {employee.hire_date}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="bg-muted/30 border border-border/70 rounded-2xl px-5 py-3.5 text-right shrink-0">
                  <p className="text-[11px] font-bold text-muted-foreground uppercase">Basic Monthly Salary</p>
                  <p className="text-2xl font-black text-foreground font-mono tabular-nums mt-0.5">
                    {formatCurrency(Number(employee.basic_salary || 0))}
                  </p>
                </div>
              </div>
            </div>

            {/* 2. Monthly Attendance Overview & Month Picker */}
            <div className="bg-card border border-border rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-black text-foreground">Monthly Attendance Report &amp; Calendar</h3>
                <p className="text-xs text-muted-foreground">
                  Inspect monthly attendance KPIs, daily check-in/out calendar, and overtime hours for {month}.
                </p>
              </div>
              <div className="no-print flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="p-2 rounded-xl bg-muted hover:bg-muted/80 text-foreground"
                  title="Previous Month"
                >
                  <ChevronLeft size={16} />
                </button>
                <input
                  type="month"
                  value={month}
                  onChange={(e) => e.target.value && setMonth(e.target.value)}
                  className="px-3.5 py-2 rounded-xl bg-background border border-border text-sm font-black"
                />
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="p-2 rounded-xl bg-muted hover:bg-muted/80 text-foreground"
                  title="Next Month"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>

            {/* Monthly KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="bg-card border border-emerald-500/25 rounded-2xl p-4 shadow-sm">
                <p className="text-[11px] font-bold text-emerald-600 uppercase">Days Present</p>
                <p className="text-2xl font-black text-emerald-600 mt-1 tabular-nums">{kpis.days_present}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">{kpis.on_time_or_early_days} on-time</p>
              </div>
              <div className="bg-card border border-primary/25 rounded-2xl p-4 shadow-sm">
                <p className="text-[11px] font-bold text-primary uppercase">Early Arrivals</p>
                <p className="text-2xl font-black text-primary mt-1 tabular-nums">{kpis.early_arrivals_count}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">{kpis.total_early_minutes}m total early</p>
              </div>
              <div className="bg-card border border-amber-500/25 rounded-2xl p-4 shadow-sm">
                <p className="text-[11px] font-bold text-amber-600 uppercase">Late Days</p>
                <p className="text-2xl font-black text-amber-600 mt-1 tabular-nums">{kpis.late_count}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">{kpis.total_late_minutes}m total late</p>
              </div>
              <div className="bg-card border border-rose-500/25 rounded-2xl p-4 shadow-sm">
                <p className="text-[11px] font-bold text-rose-600 uppercase">Absent Days</p>
                <p className="text-2xl font-black text-rose-600 mt-1 tabular-nums">{kpis.days_absent}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Workdays missed</p>
              </div>
              <div className="bg-card border border-blue-500/25 rounded-2xl p-4 shadow-sm">
                <p className="text-[11px] font-bold text-blue-600 uppercase">Leave Days</p>
                <p className="text-2xl font-black text-blue-600 mt-1 tabular-nums">{kpis.days_on_leave}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Approved leave</p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
                <p className="text-[11px] font-bold text-muted-foreground uppercase">Worked / OT</p>
                <p className="text-2xl font-black text-foreground mt-1 tabular-nums">{kpis.total_worked_hours}h</p>
                <p className="text-[11px] text-primary font-bold mt-0.5">+{kpis.total_overtime_hours}h overtime</p>
              </div>
            </div>

            {/* Visual Monthly Attendance Calendar Grid */}
            <div className="bg-card border border-border rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-black text-foreground uppercase tracking-wider">
                  Monthly Attendance Grid ({month})
                </h4>
                <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5 text-emerald-600">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> Present
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-amber-600">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span> Late
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-rose-600">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span> Absent
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-blue-600">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span> On Leave
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
                {calendarDays.map((cell) => {
                  const styleClass =
                    cell.status === 'present'
                      ? 'border-emerald-500/30 bg-emerald-500/5'
                      : cell.status === 'late'
                        ? 'border-amber-500/35 bg-amber-500/10'
                        : cell.status === 'absent'
                          ? 'border-rose-500/25 bg-rose-500/5'
                          : cell.status === 'on_leave'
                            ? 'border-blue-500/30 bg-blue-500/10'
                            : 'border-border/60 bg-muted/20 opacity-75';

                  return (
                    <div
                      key={cell.date}
                      onClick={() => {
                        setPunchDate(cell.date);
                        setPunchOpen(true);
                      }}
                      className={`p-3 rounded-xl border text-xs cursor-pointer hover:border-primary transition-all flex flex-col justify-between min-h-[86px] ${styleClass}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-black text-sm text-foreground">{cell.day}</span>
                        <span className="text-[10px] font-bold text-muted-foreground uppercase">{cell.weekday}</span>
                      </div>
                      <div className="mt-2">
                        {cell.first_in_time ? (
                          <div className="space-y-0.5">
                            <p className="font-mono font-bold text-[11px] text-foreground">In: {cell.first_in_time}</p>
                            {cell.last_out_time && (
                              <p className="font-mono text-[10px] text-muted-foreground">Out: {cell.last_out_time}</p>
                            )}
                            {cell.early_minutes > 0 && (
                              <span className="inline-block px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-600 text-[10px] font-black">
                                {cell.early_minutes}m early
                              </span>
                            )}
                            {cell.late_minutes > 0 && (
                              <span className="inline-block px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-600 text-[10px] font-black">
                                {cell.late_minutes}m late
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] font-bold capitalize text-muted-foreground">
                            {cell.status.replace('_', ' ')}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Day-by-Day Attendance Table & Leave History */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-border bg-muted/30 flex items-center justify-between">
                  <h4 className="text-sm font-black text-foreground">Recorded Attendance Days ({month})</h4>
                  <span className="text-xs font-bold text-muted-foreground">{dailyRecords.length} entries</span>
                </div>
                {dailyRecords.length === 0 ? (
                  <div className="p-10 text-center text-xs font-bold text-muted-foreground">
                    No check-in punches recorded for {month}.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border bg-muted/20 text-xs font-bold text-muted-foreground uppercase">
                          <th className="text-left px-4 py-3">Date</th>
                          <th className="text-center px-3 py-3">Check-In</th>
                          <th className="text-center px-3 py-3">Check-Out</th>
                          <th className="text-center px-3 py-3">Early / Late</th>
                          <th className="text-right px-3 py-3">Worked</th>
                          <th className="text-right px-4 py-3">Overtime</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {dailyRecords.map((r) => (
                          <tr key={r.id} className="hover:bg-muted/30">
                            <td className="px-4 py-3 font-mono text-xs font-bold">{r.attendance_date}</td>
                            <td className="px-3 py-3 text-center font-mono text-xs font-bold">{r.first_in_time || '—'}</td>
                            <td className="px-3 py-3 text-center font-mono text-xs font-bold">{r.last_out_time || '—'}</td>
                            <td className="px-3 py-3 text-center">
                              {r.early_minutes > 0 ? (
                                <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 text-xs font-black">
                                  {r.early_minutes}m early
                                </span>
                              ) : r.late_minutes > 0 ? (
                                <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 text-xs font-black">
                                  {r.late_minutes}m late
                                </span>
                              ) : (
                                <span className="text-xs font-bold text-muted-foreground">On time</span>
                              )}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-xs font-bold">
                              {r.worked_minutes > 0 ? formatDurationMinutes(r.worked_minutes) : '—'}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs font-bold text-primary">
                              {r.overtime_minutes > 0 ? formatDurationMinutes(r.overtime_minutes) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Employee Leave History */}
              <div className="lg:col-span-4 bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-border bg-muted/30 flex items-center justify-between">
                  <h4 className="text-sm font-black text-foreground">Leave History</h4>
                  <button
                    type="button"
                    onClick={() => router.visit('/hrm/leaves')}
                    className="text-xs font-bold text-primary hover:underline"
                  >
                    Manage Leaves
                  </button>
                </div>
                {leaveRequests.length === 0 ? (
                  <div className="p-10 text-center text-xs font-bold text-muted-foreground">
                    No leave requests on file.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {leaveRequests.map((lv) => (
                      <div key={lv.id} className="p-4 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-black text-foreground">{lv.leave_type}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {lv.start_date} to {lv.end_date} ({lv.days_count}d)
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            lv.status === 'approved'
                              ? 'bg-emerald-500/10 text-emerald-600'
                              : lv.status === 'rejected'
                                ? 'bg-rose-500/10 text-rose-600'
                                : 'bg-amber-500/15 text-amber-600'
                          }`}
                        >
                          {lv.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Biometric Device Provisioning / Sync Status */}
            <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-border bg-muted/30 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Cpu size={15} className="text-primary" />
                  <h4 className="text-sm font-black text-foreground">Biometric Device Provisioning Status</h4>
                </div>
                <button
                  type="button"
                  disabled={pushing}
                  onClick={handleUploadToBiometric}
                  className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-xs hover:opacity-95 disabled:opacity-50"
                >
                  <UploadCloud size={13} />
                  <span>Re-sync to Device</span>
                </button>
              </div>
              {biometricSyncs.length === 0 ? (
                <div className="p-6 text-center text-xs font-bold text-muted-foreground">
                  Not yet queued to any biometric terminal. Click "Upload to Biometric" to queue or push this employee.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {biometricSyncs.map((sync: any) => (
                    <div key={sync.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="font-bold text-foreground">
                          {sync.device?.device_name || 'Biometric Device'}{' '}
                          <span className="text-muted-foreground font-normal">({sync.device?.brand_or_model || 'Terminal'})</span>
                        </p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Action: <span className="uppercase font-bold">{sync.action}</span> · Attempts: {sync.attempts}
                          {sync.response_message ? ` · ${sync.response_message}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            sync.status === 'synced'
                              ? 'bg-emerald-500/10 text-emerald-600'
                              : sync.status === 'failed'
                                ? 'bg-rose-500/10 text-rose-600'
                                : 'bg-amber-500/15 text-amber-600'
                          }`}
                        >
                          {sync.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Upload to Biometric Device Selector Modal */}
      {pushModalOpen && employee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Fingerprint size={18} className="text-primary" />
                <h2 className="text-base font-black text-foreground">Upload to Biometric Device</h2>
              </div>
              <button type="button" onClick={() => setPushModalOpen(false)} className="p-1.5 rounded-lg hover:bg-muted">
                <X size={18} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs text-muted-foreground">
                Push <strong className="text-foreground">{employee.full_name}</strong> (PIN:{' '}
                <code className="font-mono font-bold text-primary">{employee.biometric_user_id || employee.employee_code}</code>) to connected biometric terminal(s).
              </p>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1.5">Target Biometric Device</label>
                <select
                  value={selectedDeviceId}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                >
                  <option value="all">All Active Devices ({devices.length})</option>
                  {devices.map((d: any) => (
                    <option key={d.id} value={d.id}>
                      {d.device_name} ({d.brand_or_model || 'Terminal'})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPushModalOpen(false)} className="px-4 py-2.5 rounded-xl border border-border text-sm font-bold">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={pushing}
                  onClick={() => executePushBiometric(selectedDeviceId)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-md disabled:opacity-50"
                >
                  <UploadCloud size={15} />
                  <span>{pushing ? 'Uploading...' : 'Upload Now'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Record Punch Modal */}
      {punchOpen && employee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between">
              <h2 className="text-lg font-black text-foreground">Record Punch — {employee.full_name}</h2>
              <button type="button" onClick={() => setPunchOpen(false)} className="p-1.5 rounded-lg hover:bg-muted">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleRecordPunch} className="p-6 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={punchDate}
                    onChange={(e) => setPunchDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Check-In</label>
                  <input
                    type="time"
                    value={checkInTime}
                    onChange={(e) => setCheckInTime(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Check-Out</label>
                  <input
                    type="time"
                    value={checkOutTime}
                    onChange={(e) => setCheckOutTime(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-xs font-mono font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">Note / Reason</label>
                <input
                  type="text"
                  value={punchNote}
                  onChange={(e) => setPunchNote(e.target.value)}
                  placeholder="Optional supervisor note"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPunchOpen(false)} className="px-4 py-2.5 rounded-xl border border-border text-sm font-bold">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold">
                  Save Punch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Employee Modal */}
      {editOpen && employee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between">
              <h2 className="text-lg font-black text-foreground">Edit {employee.full_name}</h2>
              <button type="button" onClick={() => setEditOpen(false)} className="p-1.5 rounded-lg hover:bg-muted">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={editForm.full_name}
                    onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Biometric User ID</label>
                  <input
                    type="text"
                    value={editForm.biometric_user_id}
                    onChange={(e) => setEditForm({ ...editForm, biometric_user_id: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-mono font-bold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Department</label>
                  <select
                    value={editForm.department_id}
                    onChange={(e) => setEditForm({ ...editForm, department_id: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                  >
                    {departments.map((d: any) => (
                      <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Work Shift</label>
                  <select
                    value={editForm.shift_id}
                    onChange={(e) => setEditForm({ ...editForm, shift_id: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                  >
                    {shifts.map((s: any) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.start_time}–{s.end_time})</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Position</label>
                  <input
                    type="text"
                    value={editForm.position}
                    onChange={(e) => setEditForm({ ...editForm, position: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Basic Salary</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editForm.basic_salary}
                    onChange={(e) => setEditForm({ ...editForm, basic_salary: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Status</label>
                  <select
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                  >
                    <option value="active">Active</option>
                    <option value="on_leave">On Leave</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditOpen(false)} className="px-4 py-2.5 rounded-xl border border-border text-sm font-bold">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

