import { useCallback, useEffect, useMemo, useState } from 'react';
import { router, usePage } from '@inertiajs/react';
import {
  Award, Calendar, Clock, Download, ExternalLink, FileSpreadsheet,
  Fingerprint, Printer, RefreshCw, Search, Sparkles, Trophy,
  UserCheck, Users, X
} from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '@/components/PageHeader';
import { useApp } from '@/context/AppContext';
import { accountingFetch, exportAccountingCsv, getTodayIso } from '@/lib/accountingApi';

interface WorkShiftItem {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  grace_minutes: number;
  is_default: boolean;
}

interface DepartmentItem {
  id: string;
  name: string;
  code: string;
  status: string;
}

interface EmployeeItem {
  id: string;
  employee_code: string;
  full_name: string;
  department?: string | null;
  position?: string | null;
  biometric_user_id?: string | null;
  basic_salary: number | string;
}

interface EarlyArrivalWinner {
  rank: number;
  summary_id: string;
  employee_id: string;
  employee_code: string;
  full_name: string;
  department: string;
  position: string;
  shift_name: string;
  first_in_at: string;
  first_in_time: string;
  scheduled_start_time: string;
  early_minutes: number;
  early_label: string;
}

interface AttendanceRecordRow {
  id: string;
  employee_id: string;
  employee_code: string;
  full_name: string;
  department: string;
  position: string;
  shift_name: string;
  shift_start_time: string;
  shift_end_time: string;
  attendance_date: string;
  first_in_at: string | null;
  first_in_time: string | null;
  last_out_at: string | null;
  last_out_time: string | null;
  early_minutes: number;
  late_minutes: number;
  worked_minutes: number;
  worked_hours: number;
  overtime_minutes: number;
  overtime_hours: number;
  status: 'present' | 'late' | 'absent' | 'half_day' | 'on_leave';
  note?: string | null;
}

type ReportMode = 'all_report' | 'personal_report';

function toIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDurationMinutes(mins: number): string {
  const total = Math.max(0, Math.round(mins || 0));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export default function HrmAttendancePage() {
  const { url } = usePage<any>();
  const { currentStore, formatCurrency } = useApp();
  const storeId = currentStore?.id;
  const today = getTodayIso();

  const resolveModeFromUrl = useCallback((): ReportMode => {
    const [, queryStr] = url.split('?');
    if (queryStr) {
      const qTab = new URLSearchParams(queryStr).get('tab');
      if (qTab === 'personal_report') return 'personal_report';
    }
    return 'all_report';
  }, [url]);

  const [reportMode, setReportMode] = useState<ReportMode>(() => resolveModeFromUrl());

  useEffect(() => {
    setReportMode(resolveModeFromUrl());
  }, [resolveModeFromUrl]);

  const [shifts, setShifts] = useState<WorkShiftItem[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);

  // All Report State
  const [allDatePreset, setAllDatePreset] = useState<'today' | 'this_week' | 'this_month' | 'custom'>('today');
  const [allFrom, setAllFrom] = useState(today);
  const [allTo, setAllTo] = useState(today);
  const [spotlightDate, setSpotlightDate] = useState(today);
  const [deptFilter, setDeptFilter] = useState('all');
  const [shiftFilter, setShiftFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [allSearch, setAllSearch] = useState('');
  const [allLoading, setAllLoading] = useState(false);
  const [topEarlyArrivals, setTopEarlyArrivals] = useState<EarlyArrivalWinner[]>([]);
  const [allKpis, setAllKpis] = useState({
    total_employees: 0,
    present_count: 0,
    late_count: 0,
    early_arrivals_count: 0,
    absent_count: 0,
    on_leave_count: 0,
    total_worked_minutes: 0,
    total_overtime_minutes: 0,
  });
  const [allRecords, setAllRecords] = useState<AttendanceRecordRow[]>([]);

  // Personal Report State
  const [personalPreset, setPersonalPreset] = useState<'this_month' | 'last_month' | 'this_year' | 'custom'>('this_month');
  const [personalEmployeeId, setPersonalEmployeeId] = useState('');
  const [personalFrom, setPersonalFrom] = useState(() => {
    const now = new Date();
    return toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1));
  });
  const [personalTo, setPersonalTo] = useState(today);
  const [personalLoading, setPersonalLoading] = useState(false);
  const [personalEmployee, setPersonalEmployee] = useState<EmployeeItem | null>(null);
  const [personalKpis, setPersonalKpis] = useState({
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
  const [personalRecords, setPersonalRecords] = useState<AttendanceRecordRow[]>([]);

  // Record Manual / Import Attendance Modal
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualMode, setManualMode] = useState<'single' | 'import'>('single');
  const [manualForm, setManualForm] = useState({
    employee_id: '',
    attendance_date: today,
    check_in_time: '07:45',
    check_out_time: '17:05',
    note: '',
    raw_attlog: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const loadMetadata = useCallback(async () => {
    if (!storeId) return;
    try {
      const res = await accountingFetch<{
        shifts: WorkShiftItem[];
        departments?: DepartmentItem[];
        employees: EmployeeItem[];
      }>(`/api/hrm/overview?store_id=${encodeURIComponent(storeId)}&date=${encodeURIComponent(spotlightDate)}`);
      setShifts(res.shifts || []);
      setDepartments(res.departments || []);
      setEmployees(res.employees || []);
      if (!personalEmployeeId && res.employees?.length > 0) {
        setPersonalEmployeeId(res.employees[0].id);
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to load attendance metadata');
    }
  }, [storeId, spotlightDate, personalEmployeeId]);

  const loadAllReport = useCallback(async () => {
    if (!storeId) return;
    setAllLoading(true);
    try {
      const params = new URLSearchParams({
        store_id: storeId,
        from: allFrom,
        to: allTo,
        spotlight_date: spotlightDate,
      });
      if (deptFilter !== 'all') params.set('department', deptFilter);
      if (shiftFilter !== 'all') params.set('shift_id', shiftFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (allSearch.trim()) params.set('search', allSearch.trim());

      const res = await accountingFetch<{
        top_early_arrivals: EarlyArrivalWinner[];
        kpis: typeof allKpis;
        records: AttendanceRecordRow[];
      }>(`/api/hrm/reports/all?${params.toString()}`);

      setTopEarlyArrivals(res.top_early_arrivals || []);
      if (res.kpis) setAllKpis(res.kpis);
      setAllRecords(res.records || []);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load All Attendance Report');
    } finally {
      setAllLoading(false);
    }
  }, [storeId, allFrom, allTo, spotlightDate, deptFilter, shiftFilter, statusFilter, allSearch]);

  const loadPersonalReport = useCallback(async () => {
    if (!storeId) return;
    setPersonalLoading(true);
    try {
      const params = new URLSearchParams({
        store_id: storeId,
        from: personalFrom,
        to: personalTo,
      });
      if (personalEmployeeId) params.set('employee_id', personalEmployeeId);

      const res = await accountingFetch<{
        employee: EmployeeItem | null;
        kpis: typeof personalKpis;
        records: AttendanceRecordRow[];
      }>(`/api/hrm/reports/personal?${params.toString()}`);

      setPersonalEmployee(res.employee || null);
      if (!personalEmployeeId && res.employee?.id) {
        setPersonalEmployeeId(res.employee.id);
      }
      if (res.kpis) setPersonalKpis(res.kpis);
      setPersonalRecords(res.records || []);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load Personal Attendance Report');
    } finally {
      setPersonalLoading(false);
    }
  }, [storeId, personalEmployeeId, personalFrom, personalTo]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    loadAllReport();
  }, [loadAllReport]);

  useEffect(() => {
    if (reportMode === 'personal_report') {
      loadPersonalReport();
    }
  }, [reportMode, loadPersonalReport]);

  const applyAllDatePreset = (preset: 'today' | 'this_week' | 'this_month' | 'custom') => {
    setAllDatePreset(preset);
    const now = new Date();
    const todayStr = toIsoDate(now);
    if (preset === 'today') {
      setAllFrom(todayStr);
      setAllTo(todayStr);
      setSpotlightDate(todayStr);
    } else if (preset === 'this_week') {
      const dayOfWeek = now.getDay();
      const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const monday = new Date(now);
      monday.setDate(now.getDate() - diffToMonday);
      setAllFrom(toIsoDate(monday));
      setAllTo(todayStr);
      setSpotlightDate(todayStr);
    } else if (preset === 'this_month') {
      setAllFrom(toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1)));
      setAllTo(todayStr);
      setSpotlightDate(todayStr);
    }
  };

  const applyPersonalPreset = (preset: 'this_month' | 'last_month' | 'this_year' | 'custom') => {
    setPersonalPreset(preset);
    const now = new Date();
    const todayStr = toIsoDate(now);
    if (preset === 'this_month') {
      setPersonalFrom(toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1)));
      setPersonalTo(todayStr);
    } else if (preset === 'last_month') {
      setPersonalFrom(toIsoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
      setPersonalTo(toIsoDate(new Date(now.getFullYear(), now.getMonth(), 0)));
    } else if (preset === 'this_year') {
      setPersonalFrom(toIsoDate(new Date(now.getFullYear(), 0, 1)));
      setPersonalTo(todayStr);
    }
  };

  const departmentNames = useMemo(() => {
    const set = new Set<string>();
    departments.forEach((d) => {
      if (d.name) set.add(d.name);
    });
    employees.forEach((e) => {
      if (e.department) set.add(e.department);
    });
    return Array.from(set).sort();
  }, [departments, employees]);

  const openManualModal = () => {
    setManualForm({
      employee_id: employees[0]?.id || '',
      attendance_date: spotlightDate || today,
      check_in_time: '07:45',
      check_out_time: '17:05',
      note: '',
      raw_attlog: '',
    });
    setManualModalOpen(true);
  };

  const handleRecordAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId) return;
    setSubmitting(true);
    try {
      const body =
        manualMode === 'single'
          ? {
              store_id: storeId,
              employee_id: manualForm.employee_id,
              attendance_date: manualForm.attendance_date,
              check_in_time: manualForm.check_in_time,
              check_out_time: manualForm.check_out_time,
              note: manualForm.note,
              source: 'manual',
            }
          : {
              store_id: storeId,
              raw_attlog: manualForm.raw_attlog,
              source: 'import',
            };

      const res = await accountingFetch<{ message: string }>(`/api/hrm/attendance/manual`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      toast.success(res.message || 'Attendance recorded');
      setManualModalOpen(false);
      await Promise.all([loadAllReport(), reportMode === 'personal_report' ? loadPersonalReport() : Promise.resolve()]);
    } catch (err: any) {
      toast.error(err.message || 'Failed to record attendance');
    } finally {
      setSubmitting(false);
    }
  };

  const exportAllReportCsv = () => {
    exportAccountingCsv(
      `attendance-all-report-${allFrom}-to-${allTo}.csv`,
      ['Date', 'Code', 'Employee Name', 'Department', 'Shift', 'Check-In', 'Check-Out', 'Early (m)', 'Late (m)', 'Worked Hours', 'Overtime Hours', 'Status'],
      allRecords.map((r) => [
        r.attendance_date,
        r.employee_code,
        r.full_name,
        r.department,
        r.shift_name,
        r.first_in_time || '—',
        r.last_out_time || '—',
        r.early_minutes,
        r.late_minutes,
        r.worked_hours.toFixed(2),
        r.overtime_hours.toFixed(2),
        r.status,
      ])
    );
  };

  const exportPersonalReportCsv = () => {
    exportAccountingCsv(
      `attendance-personal-${personalEmployee?.employee_code || 'emp'}-${personalFrom}-to-${personalTo}.csv`,
      ['Date', 'Shift', 'Check-In', 'Check-Out', 'Early (m)', 'Late (m)', 'Worked Hours', 'Overtime Hours', 'Status', 'Note'],
      personalRecords.map((r) => [
        r.attendance_date,
        r.shift_name,
        r.first_in_time || '—',
        r.last_out_time || '—',
        r.early_minutes,
        r.late_minutes,
        r.worked_hours.toFixed(2),
        r.overtime_hours.toFixed(2),
        r.status,
        r.note || '',
      ])
    );
  };

  const statusBadge = (st: AttendanceRecordRow['status']) => {
    switch (st) {
      case 'present':
        return <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">Present</span>;
      case 'late':
        return <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-amber-500/15 text-amber-600 border border-amber-500/25">Late</span>;
      case 'on_leave':
        return <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-blue-500/10 text-blue-600 border border-blue-500/20">On Leave</span>;
      default:
        return <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-rose-500/10 text-rose-600 border border-rose-500/20">Absent</span>;
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-background pb-16">
      <PageHeader
        title="Attendance Report"
        rightAction={
          <div className="no-print flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openManualModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs sm:text-sm font-bold shadow-md hover:opacity-95 transition-all"
            >
              <Fingerprint size={16} />
              <span>Record / Import Punch</span>
            </button>
          </div>
        }
      />

      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-8 space-y-6">
        {/* Dual Mode Switcher: All Report vs Personal Report */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 bg-card border border-border p-1.5 rounded-2xl shadow-sm">
            <button
              type="button"
              onClick={() => setReportMode('all_report')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                reportMode === 'all_report'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <FileSpreadsheet size={15} />
              <span>All Report (Organization)</span>
            </button>
            <button
              type="button"
              onClick={() => setReportMode('personal_report')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                reportMode === 'personal_report'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              }`}
            >
              <UserCheck size={15} />
              <span>Personal Report (Individual)</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={reportMode === 'all_report' ? exportAllReportCsv : exportPersonalReportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-card border border-border hover:bg-muted shadow-sm"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-card border border-border hover:bg-muted shadow-sm"
            >
              <Printer size={14} />
              <span>Print</span>
            </button>
          </div>
        </div>

        {/* ============================================================ */}
        {/* VIEW 1: ALL REPORT + DAILY TOP 3 EARLY ARRIVALS              */}
        {/* ============================================================ */}
        {reportMode === 'all_report' && (
          <div className="space-y-6">
            {/* Daily Top 3 Early Arrivals Spotlight (Maalin Walba 3-da Ugu Soo Horreeya) */}
            <div className="bg-gradient-to-br from-emerald-500/10 via-card to-primary/5 border border-emerald-500/25 rounded-3xl p-5 sm:p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 shrink-0">
                    <Trophy size={22} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-base sm:text-lg font-black text-foreground">
                        Daily Top 3 Early Arrivals
                      </h2>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                        Maalin Walba 3-da Ugu Soo Horreeya
                      </span>
                    </div>
                    <p className="text-xs font-medium text-muted-foreground">
                      Earliest on-time or early check-ins ranked for {spotlightDate}
                    </p>
                  </div>
                </div>

                <div className="no-print flex items-center gap-2">
                  <label className="text-xs font-bold text-muted-foreground">Spotlight Date:</label>
                  <input
                    type="date"
                    value={spotlightDate}
                    onChange={(e) => setSpotlightDate(e.target.value)}
                    className="px-3 py-1.5 rounded-xl bg-background border border-border text-xs font-bold"
                  />
                </div>
              </div>

              {topEarlyArrivals.length === 0 ? (
                <div className="bg-card/80 border border-border/70 rounded-2xl p-6 text-center">
                  <Sparkles size={24} className="mx-auto text-muted-foreground/50 mb-2" />
                  <p className="text-sm font-bold text-foreground">No early or on-time check-ins recorded for {spotlightDate}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    As soon as employees punch in on a biometric device or manual log before/at shift start, the top 3 earliest arrivals appear here.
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
                        onClick={() => router.visit(`/hrm/employees/${winner.employee_id}`)}
                        className="bg-card hover:border-primary/40 cursor-pointer border border-border rounded-2xl p-4 shadow-sm flex items-start justify-between gap-3 transition-all"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className={`w-10 h-10 rounded-xl border flex items-center justify-center font-black text-sm shrink-0 ${medalColors}`}>
                            #{winner.rank}
                          </div>
                          <div className="min-w-0">
                            <p className="font-black text-sm text-foreground hover:text-primary truncate">{winner.full_name}</p>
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

            {/* All Report Filters */}
            <div className="no-print bg-card border border-border rounded-2xl p-4 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex bg-muted/50 p-1 rounded-xl">
                  {(['today', 'this_week', 'this_month', 'custom'] as const).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => applyAllDatePreset(preset)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold capitalize transition-all ${
                        allDatePreset === preset
                          ? 'bg-background text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {preset === 'today'
                        ? 'Today'
                        : preset === 'this_week'
                          ? 'This Week'
                          : preset === 'this_month'
                            ? 'This Month'
                            : 'Custom'}
                    </button>
                  ))}
                </div>

                {allDatePreset === 'custom' && (
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={allFrom}
                      onChange={(e) => setAllFrom(e.target.value)}
                      className="px-3 py-1.5 rounded-xl bg-background border border-border text-xs font-bold"
                    />
                    <span className="text-xs text-muted-foreground font-bold">to</span>
                    <input
                      type="date"
                      value={allTo}
                      onChange={(e) => {
                        setAllTo(e.target.value);
                        setSpotlightDate(e.target.value);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-background border border-border text-xs font-bold"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="lg:col-span-2 relative">
                  <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    value={allSearch}
                    onChange={(e) => setAllSearch(e.target.value)}
                    placeholder="Search employee name, code, department..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-background border border-border text-xs sm:text-sm font-medium"
                  />
                </div>
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-background border border-border text-xs sm:text-sm font-bold"
                >
                  <option value="all">All Departments</option>
                  {departmentNames.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
                <select
                  value={shiftFilter}
                  onChange={(e) => setShiftFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-background border border-border text-xs sm:text-sm font-bold"
                >
                  <option value="all">All Shifts</option>
                  {shifts.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.start_time}–{s.end_time})</option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-background border border-border text-xs sm:text-sm font-bold"
                >
                  <option value="all">All Statuses</option>
                  <option value="present">Present (On Time / Early)</option>
                  <option value="late">Late</option>
                  <option value="absent">Absent</option>
                  <option value="on_leave">On Leave</option>
                </select>
              </div>
            </div>

            {/* All Report Summary KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
                <p className="text-[11px] font-bold text-muted-foreground uppercase">Present</p>
                <p className="text-2xl font-black text-emerald-600 mt-1 tabular-nums">{allKpis.present_count}</p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
                <p className="text-[11px] font-bold text-muted-foreground uppercase">Early Arrivals</p>
                <p className="text-2xl font-black text-primary mt-1 tabular-nums">{allKpis.early_arrivals_count}</p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
                <p className="text-[11px] font-bold text-muted-foreground uppercase">Late</p>
                <p className="text-2xl font-black text-amber-600 mt-1 tabular-nums">{allKpis.late_count}</p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
                <p className="text-[11px] font-bold text-muted-foreground uppercase">Absent</p>
                <p className="text-2xl font-black text-rose-600 mt-1 tabular-nums">{allKpis.absent_count}</p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
                <p className="text-[11px] font-bold text-muted-foreground uppercase">On Leave</p>
                <p className="text-2xl font-black text-blue-600 mt-1 tabular-nums">{allKpis.on_leave_count}</p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
                <p className="text-[11px] font-bold text-muted-foreground uppercase">Worked Hours</p>
                <p className="text-2xl font-black text-foreground mt-1 tabular-nums">
                  {formatDurationMinutes(allKpis.total_worked_minutes)}
                </p>
              </div>
            </div>

            {/* All Report Table */}
            <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-border bg-muted/30 flex items-center justify-between">
                <div>
                  <h3 className="text-sm sm:text-base font-black text-foreground">
                    All Employees Attendance Report ({allFrom} to {allTo})
                  </h3>
                  <p className="text-xs text-muted-foreground font-medium">
                    Click any employee name to open their full Employee Profile &amp; Monthly Attendance page.
                  </p>
                </div>
                <span className="text-xs font-bold text-muted-foreground">{allRecords.length} rows</span>
              </div>

              {allLoading ? (
                <div className="p-12 text-center text-sm font-bold text-muted-foreground">Loading attendance report...</div>
              ) : allRecords.length === 0 ? (
                <div className="p-12 text-center">
                  <Users size={32} className="mx-auto text-muted-foreground/40 mb-3" />
                  <p className="font-bold text-foreground">No attendance records match your filter</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/20 text-xs font-bold text-muted-foreground uppercase tracking-wider">
                        <th className="text-left px-5 py-3">Date</th>
                        <th className="text-left px-4 py-3">Employee</th>
                        <th className="text-left px-4 py-3">Shift</th>
                        <th className="text-center px-4 py-3">Check-In</th>
                        <th className="text-center px-4 py-3">Check-Out</th>
                        <th className="text-center px-4 py-3">Early / Late</th>
                        <th className="text-right px-4 py-3">Worked</th>
                        <th className="text-right px-4 py-3">Overtime</th>
                        <th className="text-center px-5 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {allRecords.map((row) => (
                        <tr key={row.id} className="hover:bg-muted/30 transition-colors">
                          <td className="px-5 py-3.5 whitespace-nowrap font-mono text-xs font-bold text-muted-foreground">
                            {row.attendance_date}
                          </td>
                          <td className="px-4 py-3.5">
                            <button
                              type="button"
                              onClick={() => router.visit(`/hrm/employees/${row.employee_id}`)}
                              className="font-bold text-foreground hover:text-primary hover:underline text-left"
                            >
                              {row.full_name}
                            </button>
                            <div className="text-xs text-muted-foreground">
                              <span className="font-mono">{row.employee_code}</span> · {row.department}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-xs font-semibold text-muted-foreground">
                            {row.shift_name}
                            <div className="text-[11px] font-mono">{row.shift_start_time}–{row.shift_end_time}</div>
                          </td>
                          <td className="px-4 py-3.5 text-center font-mono text-xs font-bold text-foreground">
                            {row.first_in_time || '—'}
                          </td>
                          <td className="px-4 py-3.5 text-center font-mono text-xs font-bold text-foreground">
                            {row.last_out_time || '—'}
                          </td>
                          <td className="px-4 py-3.5 text-center">
                            {row.early_minutes > 0 ? (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 text-xs font-black">
                                {row.early_minutes}m early
                              </span>
                            ) : row.late_minutes > 0 ? (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 text-xs font-black">
                                {row.late_minutes}m late
                              </span>
                            ) : row.first_in_at ? (
                              <span className="text-xs font-bold text-muted-foreground">On time</span>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-xs font-bold tabular-nums">
                            {row.worked_minutes > 0 ? formatDurationMinutes(row.worked_minutes) : '—'}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-xs font-bold tabular-nums text-primary">
                            {row.overtime_minutes > 0 ? formatDurationMinutes(row.overtime_minutes) : '—'}
                          </td>
                          <td className="px-5 py-3.5 text-center">{statusBadge(row.status)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW 2: PERSONAL REPORT                                      */}
        {/* ============================================================ */}
        {reportMode === 'personal_report' && (
          <div className="space-y-6">
            <div className="no-print bg-card border border-border rounded-2xl p-4 shadow-sm space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Select Employee</label>
                  <select
                    value={personalEmployeeId}
                    onChange={(e) => setPersonalEmployeeId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                  >
                    {employees.length === 0 && <option value="">No employees registered</option>}
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.employee_code} — {emp.full_name} ({emp.department || 'General'})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex bg-muted/50 p-1 rounded-xl">
                    {(['this_month', 'last_month', 'this_year', 'custom'] as const).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => applyPersonalPreset(preset)}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-bold capitalize transition-all ${
                          personalPreset === preset
                            ? 'bg-background text-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {preset === 'this_month'
                          ? 'This Month'
                          : preset === 'last_month'
                            ? 'Last Month'
                            : preset === 'this_year'
                              ? 'This Year'
                              : 'Custom'}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={personalFrom}
                      onChange={(e) => {
                        setPersonalPreset('custom');
                        setPersonalFrom(e.target.value);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-background border border-border text-xs font-bold"
                    />
                    <span className="text-xs font-bold text-muted-foreground">to</span>
                    <input
                      type="date"
                      value={personalTo}
                      onChange={(e) => {
                        setPersonalPreset('custom');
                        setPersonalTo(e.target.value);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-background border border-border text-xs font-bold"
                    />
                  </div>
                </div>
              </div>
            </div>

            {personalEmployee && (
              <div className="bg-card border border-border rounded-2xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-lg font-black text-foreground">{personalEmployee.full_name}</h2>
                    <span className="px-2.5 py-0.5 rounded-lg bg-muted font-mono text-xs font-bold text-foreground">
                      {personalEmployee.employee_code}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-lg bg-primary/10 text-primary text-xs font-bold">
                      Biometric ID: {personalEmployee.biometric_user_id || personalEmployee.employee_code}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-muted-foreground mt-1">
                    Department: {personalEmployee.department || 'General'} · Role: {personalEmployee.position || 'Staff'} · Basic Salary: {formatCurrency(Number(personalEmployee.basic_salary || 0))}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => router.visit(`/hrm/employees/${personalEmployee.id}`)}
                  className="no-print inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary/10 text-primary text-xs font-black hover:bg-primary/20"
                >
                  <ExternalLink size={14} />
                  <span>Open Full Employee Profile</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
                <p className="text-xs font-bold text-muted-foreground uppercase">Days Present</p>
                <p className="text-2xl font-black text-emerald-600 mt-1 tabular-nums">{personalKpis.days_present}</p>
                <p className="text-[11px] font-medium text-muted-foreground mt-0.5">
                  {personalKpis.on_time_or_early_days} on-time / early
                </p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
                <p className="text-xs font-bold text-muted-foreground uppercase">Early Arrivals</p>
                <p className="text-2xl font-black text-primary mt-1 tabular-nums">{personalKpis.early_arrivals_count}</p>
                <p className="text-[11px] font-medium text-muted-foreground mt-0.5">
                  {personalKpis.total_early_minutes}m total early
                </p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
                <p className="text-xs font-bold text-muted-foreground uppercase">Late Count</p>
                <p className="text-2xl font-black text-amber-600 mt-1 tabular-nums">{personalKpis.late_count}</p>
                <p className="text-[11px] font-medium text-muted-foreground mt-0.5">
                  {personalKpis.total_late_minutes}m total late
                </p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
                <p className="text-xs font-bold text-muted-foreground uppercase">Total Worked Hours</p>
                <p className="text-2xl font-black text-foreground mt-1 tabular-nums">{personalKpis.total_worked_hours}h</p>
                <p className="text-[11px] font-medium text-muted-foreground mt-0.5">
                  {formatDurationMinutes(personalKpis.total_worked_minutes)}
                </p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
                <p className="text-xs font-bold text-muted-foreground uppercase">Overtime Hours</p>
                <p className="text-2xl font-black text-primary mt-1 tabular-nums">{personalKpis.total_overtime_hours}h</p>
                <p className="text-[11px] font-medium text-muted-foreground mt-0.5">
                  {formatDurationMinutes(personalKpis.total_overtime_minutes)}
                </p>
              </div>
            </div>

            <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-border bg-muted/30 flex items-center justify-between">
                <h3 className="text-base font-black text-foreground">Personal Day-by-Day Attendance Log</h3>
                <span className="text-xs font-bold text-muted-foreground">{personalRecords.length} recorded days</span>
              </div>

              {personalLoading ? (
                <div className="p-12 text-center text-sm font-bold text-muted-foreground">Loading personal report...</div>
              ) : personalRecords.length === 0 ? (
                <div className="p-12 text-center text-sm font-bold text-muted-foreground">
                  No attendance entries recorded for this employee in the selected date range.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/20 text-xs font-bold text-muted-foreground uppercase tracking-wider">
                        <th className="text-left px-5 py-3">Date</th>
                        <th className="text-left px-4 py-3">Shift</th>
                        <th className="text-center px-4 py-3">Check-In</th>
                        <th className="text-center px-4 py-3">Check-Out</th>
                        <th className="text-center px-4 py-3">Early / Late</th>
                        <th className="text-right px-4 py-3">Worked Hours</th>
                        <th className="text-right px-4 py-3">Overtime</th>
                        <th className="text-center px-4 py-3">Status</th>
                        <th className="text-left px-5 py-3">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {personalRecords.map((r) => (
                        <tr key={r.id} className="hover:bg-muted/30">
                          <td className="px-5 py-3.5 font-mono text-xs font-bold text-foreground">{r.attendance_date}</td>
                          <td className="px-4 py-3.5 text-xs text-muted-foreground">
                            {r.shift_name} ({r.shift_start_time}–{r.shift_end_time})
                          </td>
                          <td className="px-4 py-3.5 text-center font-mono text-xs font-bold">{r.first_in_time || '—'}</td>
                          <td className="px-4 py-3.5 text-center font-mono text-xs font-bold">{r.last_out_time || '—'}</td>
                          <td className="px-4 py-3.5 text-center">
                            {r.early_minutes > 0 ? (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 text-xs font-black">
                                {r.early_minutes}m early
                              </span>
                            ) : r.late_minutes > 0 ? (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 text-xs font-black">
                                {r.late_minutes}m late
                              </span>
                            ) : r.first_in_at ? (
                              <span className="text-xs font-bold text-muted-foreground">On time</span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-xs font-bold">
                            {r.worked_minutes > 0 ? formatDurationMinutes(r.worked_minutes) : '—'}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-xs font-bold text-primary">
                            {r.overtime_minutes > 0 ? formatDurationMinutes(r.overtime_minutes) : '—'}
                          </td>
                          <td className="px-4 py-3.5 text-center">{statusBadge(r.status)}</td>
                          <td className="px-5 py-3.5 text-xs text-muted-foreground">{r.note || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Record Manual Attendance or Import Biometric Logs Modal */}
      {manualModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between">
              <h2 className="text-lg font-black text-foreground">Record or Import Attendance</h2>
              <button type="button" onClick={() => setManualModalOpen(false)} className="p-1.5 rounded-lg hover:bg-muted">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleRecordAttendance} className="p-6 space-y-4">
              <div className="flex bg-muted/50 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setManualMode('single')}
                  className={`flex-1 py-2 rounded-lg text-xs font-bold ${
                    manualMode === 'single' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground'
                  }`}
                >
                  Manual Employee Check-In / Out
                </button>
                <button
                  type="button"
                  onClick={() => setManualMode('import')}
                  className={`flex-1 py-2 rounded-lg text-xs font-bold ${
                    manualMode === 'import' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground'
                  }`}
                >
                  Biometric ATTLOG / CSV Paste
                </button>
              </div>

              {manualMode === 'single' ? (
                <>
                  <div>
                    <label className="block text-xs font-bold text-muted-foreground mb-1">Employee *</label>
                    <select
                      required
                      value={manualForm.employee_id}
                      onChange={(e) => setManualForm({ ...manualForm, employee_id: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                    >
                      <option value="">Select Employee...</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.employee_code} — {emp.full_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-muted-foreground mb-1">Date *</label>
                      <input
                        type="date"
                        required
                        value={manualForm.attendance_date}
                        onChange={(e) => setManualForm({ ...manualForm, attendance_date: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-muted-foreground mb-1">Check-In Time</label>
                      <input
                        type="time"
                        value={manualForm.check_in_time}
                        onChange={(e) => setManualForm({ ...manualForm, check_in_time: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-xs font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-muted-foreground mb-1">Check-Out Time</label>
                      <input
                        type="time"
                        value={manualForm.check_out_time}
                        onChange={(e) => setManualForm({ ...manualForm, check_out_time: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-xs font-mono font-bold"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-muted-foreground mb-1">Reason / Adjustment Note</label>
                    <input
                      type="text"
                      value={manualForm.note}
                      onChange={(e) => setManualForm({ ...manualForm, note: e.target.value })}
                      placeholder="e.g. Supervisor verified check-in"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">
                    Paste ZKTeco ATTLOG / CSV Lines (Format: <code className="font-mono">BIOMETRIC_ID, YYYY-MM-DD HH:MM:SS, IN/OUT</code>)
                  </label>
                  <textarea
                    rows={5}
                    required
                    value={manualForm.raw_attlog}
                    onChange={(e) => setManualForm({ ...manualForm, raw_attlog: e.target.value })}
                    placeholder={`EMP-001, ${today} 07:38:00, in\nEMP-001, ${today} 17:10:00, out`}
                    className="w-full p-3 rounded-xl bg-background border border-border text-xs font-mono"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setManualModalOpen(false)} className="px-4 py-2.5 rounded-xl border border-border text-sm font-bold">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-md disabled:opacity-50">
                  {submitting ? 'Processing...' : 'Save Attendance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
