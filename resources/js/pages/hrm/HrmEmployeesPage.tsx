import { useCallback, useEffect, useMemo, useState } from 'react';
import { router, usePage } from '@inertiajs/react';
import {
  Edit3, ExternalLink, Fingerprint, Layers, Plus, RefreshCw, Search, Trash2, UploadCloud, UserPlus, Users, X
} from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '@/components/PageHeader';
import { useApp } from '@/context/AppContext';
import { accountingFetch, getTodayIso } from '@/lib/accountingApi';

interface WorkShiftItem {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  grace_minutes: number;
}

interface DepartmentItem {
  id: string;
  name: string;
  code: string;
  status: 'active' | 'inactive';
  employees_count?: number;
}

interface BiometricSyncSummary {
  status: 'synced' | 'pending' | 'failed' | 'none';
  total: number;
  synced: number;
  pending: number;
  failed: number;
}

interface BiometricDeviceOption {
  id: string;
  device_name: string;
  brand_or_model?: string | null;
  location?: string | null;
  status: string;
}

interface EmployeeItem {
  id: string;
  employee_code: string;
  full_name: string;
  phone?: string | null;
  email?: string | null;
  department_id?: string | null;
  department?: string | null;
  position?: string | null;
  shift_id?: string | null;
  shift?: WorkShiftItem | null;
  biometric_user_id?: string | null;
  biometric_sync_summary?: BiometricSyncSummary;
  basic_salary: number | string;
  hire_date?: string | null;
  status: 'active' | 'inactive' | 'on_leave';
}

export default function HrmEmployeesPage() {
  const { url } = usePage<any>();
  const { currentStore, formatCurrency } = useApp();
  const storeId = currentStore?.id;
  const today = getTodayIso();

  const initialDeptParam = useMemo(() => {
    const [, q] = url.split('?');
    return q ? new URLSearchParams(q).get('department') || 'all' : 'all';
  }, [url]);

  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [shifts, setShifts] = useState<WorkShiftItem[]>([]);
  const [devices, setDevices] = useState<BiometricDeviceOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState(initialDeptParam);
  const [shiftFilter, setShiftFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Push to Biometric Modal (when multiple devices exist)
  const [pushModalEmp, setPushModalEmp] = useState<EmployeeItem | null>(null);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('all');
  const [pushingEmpId, setPushingEmpId] = useState<string | null>(null);

  // Add / Edit Employee Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showQuickDept, setShowQuickDept] = useState(false);
  const [quickDeptName, setQuickDeptName] = useState('');

  const [form, setForm] = useState({
    employee_code: '',
    full_name: '',
    phone: '',
    email: '',
    department_id: '',
    department: '',
    position: 'Staff',
    shift_id: '',
    biometric_user_id: '',
    basic_salary: '0',
    hire_date: today,
    status: 'active' as EmployeeItem['status'],
    auto_sync_biometric: true,
  });

  const loadData = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    try {
      const res = await accountingFetch<{
        employees: EmployeeItem[];
        departments: DepartmentItem[];
        shifts: WorkShiftItem[];
        devices?: BiometricDeviceOption[];
      }>(`/api/hrm/overview?store_id=${encodeURIComponent(storeId)}`);
      setEmployees(res.employees || []);
      setDepartments(res.departments || []);
      setShifts(res.shifts || []);
      setDevices((res.devices || []).filter((d) => d.status !== 'inactive'));
    } catch (err: any) {
      toast.error(err.message || 'Failed to load employees');
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((emp) => {
      if (deptFilter !== 'all' && emp.department !== deptFilter && emp.department_id !== deptFilter) return false;
      if (shiftFilter !== 'all' && emp.shift_id !== shiftFilter) return false;
      if (statusFilter !== 'all' && emp.status !== statusFilter) return false;
      if (!q) return true;
      return (
        emp.full_name.toLowerCase().includes(q) ||
        emp.employee_code.toLowerCase().includes(q) ||
        (emp.biometric_user_id || '').toLowerCase().includes(q) ||
        (emp.department || '').toLowerCase().includes(q) ||
        (emp.position || '').toLowerCase().includes(q)
      );
    });
  }, [employees, search, deptFilter, shiftFilter, statusFilter]);

  const openAddModal = () => {
    const defaultDept = departments.find((d) => d.status === 'active') || departments[0];
    setEditingEmployee(null);
    setShowQuickDept(false);
    setQuickDeptName('');
    setForm({
      employee_code: '',
      full_name: '',
      phone: '',
      email: '',
      department_id: defaultDept?.id || '',
      department: defaultDept?.name || 'General',
      position: 'Staff',
      shift_id: shifts[0]?.id || '',
      biometric_user_id: '',
      basic_salary: '0',
      hire_date: today,
      status: 'active',
      auto_sync_biometric: true,
    });
    setModalOpen(true);
  };

  const openEditModal = (emp: EmployeeItem) => {
    setEditingEmployee(emp);
    setShowQuickDept(false);
    setQuickDeptName('');
    setForm({
      employee_code: emp.employee_code,
      full_name: emp.full_name,
      phone: emp.phone || '',
      email: emp.email || '',
      department_id: emp.department_id || departments.find((d) => d.name === emp.department)?.id || '',
      department: emp.department || 'General',
      position: emp.position || 'Staff',
      shift_id: emp.shift_id || shifts[0]?.id || '',
      biometric_user_id: emp.biometric_user_id || '',
      basic_salary: String(emp.basic_salary ?? 0),
      hire_date: emp.hire_date || today,
      status: emp.status,
      auto_sync_biometric: true,
    });
    setModalOpen(true);
  };

  const executePushBiometric = async (emp: EmployeeItem, deviceId: string | null) => {
    if (!storeId) return;
    setPushingEmpId(emp.id);
    try {
      const res = await accountingFetch<{ message: string }>(`/api/hrm/employees/${emp.id}/push-biometric`, {
        method: 'POST',
        body: JSON.stringify({
          store_id: storeId,
          device_id: deviceId === 'all' ? null : deviceId,
        }),
      });
      toast.success(res.message || `Uploaded ${emp.full_name} to biometric device`);
      setPushModalEmp(null);
      await loadData();
    } catch (err: any) {
      toast.error(err.message || 'Biometric upload failed');
    } finally {
      setPushingEmpId(null);
    }
  };

  const handleUploadClick = (emp: EmployeeItem) => {
    if (devices.length === 0) {
      toast.error('No active biometric devices registered. Register one under Biometric Devices first.');
      return;
    }
    if (devices.length === 1) {
      executePushBiometric(emp, devices[0].id);
      return;
    }
    setSelectedDeviceId('all');
    setPushModalEmp(emp);
  };

  const handleQuickCreateDepartment = async () => {
    if (!storeId || !quickDeptName.trim()) return;
    try {
      const res = await accountingFetch<{ department: DepartmentItem; message: string }>(`/api/hrm/departments`, {
        method: 'POST',
        body: JSON.stringify({
          store_id: storeId,
          name: quickDeptName.trim(),
          status: 'active',
        }),
      });
      toast.success(res.message || 'Department created');
      const newDept = res.department;
      setDepartments((prev) => [...prev, newDept]);
      setForm((prev) => ({ ...prev, department_id: newDept.id, department: newDept.name }));
      setQuickDeptName('');
      setShowQuickDept(false);
    } catch (err: any) {
      toast.error(err.message || 'Failed to create department');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || !form.full_name.trim()) return;
    setSubmitting(true);
    try {
      const selectedDept = departments.find((d) => d.id === form.department_id);
      const urlPath = editingEmployee ? `/api/hrm/employees/${editingEmployee.id}` : `/api/hrm/employees`;
      const method = editingEmployee ? 'PATCH' : 'POST';
      const res = await accountingFetch<{ message: string }>(urlPath, {
        method,
        body: JSON.stringify({
          store_id: storeId,
          ...form,
          department: selectedDept?.name || form.department || 'General',
          basic_salary: Number(form.basic_salary) || 0,
        }),
      });
      toast.success(res.message || 'Employee saved');
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save employee');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (emp: EmployeeItem) => {
    if (!storeId) return;
    try {
      await accountingFetch(`/api/hrm/employees/${emp.id}?store_id=${encodeURIComponent(storeId)}`, {
        method: 'DELETE',
      });
      toast.success(`Removed ${emp.full_name}`);
      await loadData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete employee');
    }
  };

  const activeCount = employees.filter((e) => e.status === 'active').length;
  const onLeaveCount = employees.filter((e) => e.status === 'on_leave').length;

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-background pb-16">
      <PageHeader
        title="Employees Directory"
        rightAction={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => router.visit('/hrm/departments')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-card border border-border text-xs sm:text-sm font-bold hover:bg-muted shadow-sm"
            >
              <Layers size={15} />
              <span>Departments</span>
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs sm:text-sm font-bold shadow-md hover:opacity-95 transition-all"
            >
              <UserPlus size={16} />
              <span>Add Employee</span>
            </button>
          </div>
        }
      />

      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-8 space-y-6">
        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground uppercase">Total Employees</p>
            <p className="text-2xl font-black text-foreground mt-1 tabular-nums">{employees.length}</p>
          </div>
          <div className="bg-card border border-emerald-500/25 rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-emerald-600 uppercase">Active Staff</p>
            <p className="text-2xl font-black text-emerald-600 mt-1 tabular-nums">{activeCount}</p>
          </div>
          <div className="bg-card border border-blue-500/25 rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-blue-600 uppercase">On Leave</p>
            <p className="text-2xl font-black text-blue-600 mt-1 tabular-nums">{onLeaveCount}</p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground uppercase">Managed Departments</p>
            <p className="text-2xl font-black text-primary mt-1 tabular-nums">{departments.length}</p>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="bg-card border border-border rounded-2xl p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2 relative">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by employee name, code, biometric ID, role..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-background border border-border text-xs sm:text-sm font-medium"
            />
          </div>
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-background border border-border text-xs sm:text-sm font-bold"
          >
            <option value="all">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.name}>{d.name} ({d.code})</option>
            ))}
          </select>
          <select
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-background border border-border text-xs sm:text-sm font-bold"
          >
            <option value="all">All Work Shifts</option>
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
            <option value="active">Active</option>
            <option value="on_leave">On Leave</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        {/* Employees Table */}
        <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-muted/30 flex items-center justify-between">
            <div>
              <h3 className="text-base font-black text-foreground">Workforce Directory</h3>
              <p className="text-xs text-muted-foreground">
                Click any employee to view their dedicated Profile, Monthly Attendance Calendar, and Leave History.
              </p>
            </div>
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-card border border-border text-xs font-bold hover:bg-muted"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>

          {loading ? (
            <div className="p-12 text-center text-sm font-bold text-muted-foreground">Loading employees...</div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center">
              <Users size={32} className="mx-auto text-muted-foreground/40 mb-3" />
              <p className="font-bold text-foreground">No employees match your filter</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/20 text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    <th className="text-left px-5 py-3">Code</th>
                    <th className="text-left px-4 py-3">Employee Name</th>
                    <th className="text-left px-4 py-3">Department / Position</th>
                    <th className="text-left px-4 py-3">Work Shift</th>
                    <th className="text-center px-4 py-3">Biometric ID</th>
                    <th className="text-right px-4 py-3">Basic Salary</th>
                    <th className="text-center px-4 py-3">Status</th>
                    <th className="text-right px-5 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filtered.map((emp) => (
                    <tr
                      key={emp.id}
                      onClick={() => router.visit(`/hrm/employees/${emp.id}`)}
                      className="hover:bg-muted/30 cursor-pointer transition-colors"
                    >
                      <td className="px-5 py-3.5 font-mono font-black text-xs text-foreground">{emp.employee_code}</td>
                      <td className="px-4 py-3.5">
                        <div className="font-bold text-foreground hover:text-primary">{emp.full_name}</div>
                        {emp.phone && <div className="text-xs text-muted-foreground">{emp.phone}</div>}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <span className="font-bold text-foreground">{emp.department || 'General'}</span>
                        <div className="text-muted-foreground">{emp.position || 'Staff'}</div>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-semibold text-muted-foreground">
                        {emp.shift?.name || 'General Shift'}
                        {emp.shift && <div className="font-mono text-[11px]">{emp.shift.start_time}–{emp.shift.end_time}</div>}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <div className="inline-flex flex-col items-center gap-1">
                          <span className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary font-mono text-xs font-black">
                            {emp.biometric_user_id || emp.employee_code}
                          </span>
                          {(() => {
                            const st = emp.biometric_sync_summary?.status || 'none';
                            if (st === 'synced') {
                              return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600">Synced</span>;
                            }
                            if (st === 'pending') {
                              return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600">Pending</span>;
                            }
                            if (st === 'failed') {
                              return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-600">Failed</span>;
                            }
                            return <span className="text-[10px] text-muted-foreground">Not queued</span>;
                          })()}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-bold tabular-nums">
                        {formatCurrency(Number(emp.basic_salary || 0))}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                            emp.status === 'active'
                              ? 'bg-emerald-500/10 text-emerald-600'
                              : emp.status === 'on_leave'
                                ? 'bg-blue-500/10 text-blue-600'
                                : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {emp.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            title="Upload to Biometric Device"
                            disabled={pushingEmpId === emp.id}
                            onClick={() => handleUploadClick(emp)}
                            className="p-2 rounded-lg text-primary hover:bg-primary/10 disabled:opacity-50"
                          >
                            <UploadCloud size={15} />
                          </button>
                          <button
                            type="button"
                            title="Open Employee Profile & Monthly Attendance"
                            onClick={() => router.visit(`/hrm/employees/${emp.id}`)}
                            className="p-2 rounded-lg text-muted-foreground hover:text-primary hover:bg-muted"
                          >
                            <ExternalLink size={15} />
                          </button>
                          <button
                            type="button"
                            title="Edit Employee"
                            onClick={() => openEditModal(emp)}
                            className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            type="button"
                            title="Delete Employee"
                            onClick={() => handleDelete(emp)}
                            className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Employee Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between">
              <h2 className="text-lg font-black text-foreground">
                {editingEmployee ? `Edit ${editingEmployee.full_name}` : 'Add New Employee'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-muted">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    placeholder="e.g. Amina Warsame"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Employee Code</label>
                  <input
                    type="text"
                    value={form.employee_code}
                    onChange={(e) => setForm({ ...form, employee_code: e.target.value })}
                    placeholder="Auto (e.g. EMP-001)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-mono font-bold"
                  />
                </div>
              </div>

              {/* Managed Department Selector + Quick Create */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-muted-foreground">Department *</label>
                  <button
                    type="button"
                    onClick={() => setShowQuickDept(!showQuickDept)}
                    className="text-xs font-bold text-primary hover:underline"
                  >
                    {showQuickDept ? 'Cancel' : '+ Quick New Department'}
                  </button>
                </div>

                {showQuickDept ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={quickDeptName}
                      onChange={(e) => setQuickDeptName(e.target.value)}
                      placeholder="Enter new department name..."
                      className="flex-1 px-3.5 py-2 rounded-xl bg-background border border-border text-sm font-bold"
                    />
                    <button
                      type="button"
                      onClick={handleQuickCreateDepartment}
                      className="px-3.5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
                    >
                      Add
                    </button>
                  </div>
                ) : (
                  <select
                    value={form.department_id}
                    onChange={(e) => {
                      const dept = departments.find((d) => d.id === e.target.value);
                      setForm({
                        ...form,
                        department_id: e.target.value,
                        department: dept?.name || 'General',
                      });
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Position / Title</label>
                  <input
                    type="text"
                    value={form.position}
                    onChange={(e) => setForm({ ...form, position: e.target.value })}
                    placeholder="e.g. Operations Officer"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Assigned Work Shift</label>
                  <select
                    value={form.shift_id}
                    onChange={(e) => setForm({ ...form, shift_id: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                  >
                    {shifts.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.start_time}–{s.end_time})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Biometric Device User ID / PIN</label>
                  <input
                    type="text"
                    value={form.biometric_user_id}
                    onChange={(e) => setForm({ ...form, biometric_user_id: e.target.value })}
                    placeholder="Auto-assign next numeric ID (e.g. 101)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">
                    Basic Salary ({currentStore?.currency || 'KSh'})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.basic_salary}
                    onChange={(e) => setForm({ ...form, basic_salary: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Phone</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Hire Date</label>
                  <input
                    type="date"
                    value={form.hire_date}
                    onChange={(e) => setForm({ ...form, hire_date: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as EmployeeItem['status'] })}
                    className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                  >
                    <option value="active">Active</option>
                    <option value="on_leave">On Leave</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2.5 pt-1 text-xs font-bold text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.auto_sync_biometric}
                  onChange={(e) => setForm({ ...form, auto_sync_biometric: e.target.checked })}
                  className="rounded border-border text-primary focus:ring-primary"
                />
                <span>Automatically upload to connected biometric devices on save</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2.5 rounded-xl border border-border text-sm font-bold">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-md disabled:opacity-50">
                  {submitting ? 'Saving...' : 'Save Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Upload to Biometric Device Selector Modal */}
      {pushModalEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Fingerprint size={18} className="text-primary" />
                <h2 className="text-base font-black text-foreground">Upload to Biometric Device</h2>
              </div>
              <button type="button" onClick={() => setPushModalEmp(null)} className="p-1.5 rounded-lg hover:bg-muted">
                <X size={18} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs text-muted-foreground">
                Push <strong className="text-foreground">{pushModalEmp.full_name}</strong> (PIN:{' '}
                <code className="font-mono font-bold text-primary">{pushModalEmp.biometric_user_id || pushModalEmp.employee_code}</code>) to connected biometric terminal(s).
              </p>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1.5">Target Biometric Device</label>
                <select
                  value={selectedDeviceId}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                >
                  <option value="all">All Active Devices ({devices.length})</option>
                  {devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.device_name} ({d.brand_or_model || 'Terminal'})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPushModalEmp(null)} className="px-4 py-2.5 rounded-xl border border-border text-sm font-bold">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={pushingEmpId === pushModalEmp.id}
                  onClick={() => executePushBiometric(pushModalEmp, selectedDeviceId)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-md disabled:opacity-50"
                >
                  <UploadCloud size={15} />
                  <span>{pushingEmpId === pushModalEmp.id ? 'Uploading...' : 'Upload Now'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

