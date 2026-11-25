import React, { useState, useEffect, useCallback } from 'react';
import { Head, router } from '@inertiajs/react';
import {
  Calendar, Plus, RefreshCw, Search, X, Check, XCircle, Clock, ExternalLink, FileText
} from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '@/components/PageHeader';
import { useApp } from '@/context/AppContext';
import axios from 'axios';

interface EmployeeSummary {
  id: string;
  employee_code: string;
  full_name: string;
  department: string | null;
  position: string | null;
}

interface LeaveRequest {
  id: string;
  employee_id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected';
  employee?: EmployeeSummary;
}

export default function HrmLeavesPage() {
  const { currentStore } = useApp();
  const storeId = currentStore?.id || '';

  const [loading, setLoading] = useState(true);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [employees, setEmployees] = useState<EmployeeSummary[]>([]);

  // Filters
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  // Modal
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    employee_id: '',
    leave_type: 'Annual Leave',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    reason: '',
    status: 'approved',
  });

  const fetchData = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    try {
      const res = await axios.get(`/api/hrm/overview?store_id=${storeId}`);
      setLeaveRequests(res.data.leave_requests || []);
      setEmployees(res.data.employees || []);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load leave requests.');
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const openModal = () => {
    setForm({
      employee_id: employees[0]?.id || '',
      leave_type: 'Annual Leave',
      start_date: new Date().toISOString().slice(0, 10),
      end_date: new Date().toISOString().slice(0, 10),
      reason: '',
      status: 'approved',
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || !form.employee_id) return;
    setSaving(true);
    try {
      await axios.post('/api/hrm/leaves', {
        store_id: storeId,
        ...form,
      });
      toast.success('Leave request recorded and synced to attendance records.');
      setShowModal(false);
      fetchData();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to submit leave request.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateStatus = async (leaveId: string, status: 'approved' | 'rejected') => {
    try {
      await axios.put(`/api/hrm/leaves/${leaveId}`, {
        store_id: storeId,
        status,
      });
      toast.success(`Leave request ${status}.`);
      fetchData();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to update leave status.');
    }
  };

  const filteredLeaves = leaveRequests.filter(lr => {
    if (statusFilter !== 'all' && lr.status !== statusFilter) return false;
    if (typeFilter !== 'all' && lr.leave_type !== typeFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const empName = (lr.employee?.full_name || '').toLowerCase();
      const empCode = (lr.employee?.employee_code || '').toLowerCase();
      const reason = (lr.reason || '').toLowerCase();
      if (!empName.includes(q) && !empCode.includes(q) && !reason.includes(q)) {
        return false;
      }
    }
    return true;
  });

  const pendingCount = leaveRequests.filter(l => l.status === 'pending').length;
  const approvedCount = leaveRequests.filter(l => l.status === 'approved').length;
  const rejectedCount = leaveRequests.filter(l => l.status === 'rejected').length;

  const computeDays = (start: string, end: string) => {
    const s = new Date(start);
    const e = new Date(end);
    const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    return diff > 0 ? diff : 1;
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-background pb-16">
      <Head title="Leave Requests — HRM" />

      <PageHeader
        title="Leave Requests & Approvals"
        rightAction={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={fetchData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-bold rounded-xl bg-card border border-border text-foreground hover:bg-muted shadow-sm transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={openModal}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-bold rounded-xl bg-primary text-primary-foreground shadow-md hover:opacity-95 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Record Leave Request</span>
            </button>
          </div>
        }
      />

      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-8 space-y-6">
        {/* KPI Cards (status-specific semantic indicators) */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-card rounded-2xl p-4 border border-border shadow-sm">
            <span className="text-xs font-bold text-muted-foreground uppercase">Total Requests</span>
            <p className="text-2xl font-black text-foreground mt-1 tabular-nums">{leaveRequests.length}</p>
          </div>
          <div className="bg-card rounded-2xl p-4 border border-amber-500/25 shadow-sm">
            <span className="text-xs font-bold text-amber-600 uppercase">Pending Review</span>
            <p className="text-2xl font-black text-amber-600 mt-1 tabular-nums">{pendingCount}</p>
          </div>
          <div className="bg-card rounded-2xl p-4 border border-emerald-500/25 shadow-sm">
            <span className="text-xs font-bold text-emerald-600 uppercase">Approved Leaves</span>
            <p className="text-2xl font-black text-emerald-600 mt-1 tabular-nums">{approvedCount}</p>
          </div>
          <div className="bg-card rounded-2xl p-4 border border-rose-500/25 shadow-sm">
            <span className="text-xs font-bold text-rose-600 uppercase">Rejected</span>
            <p className="text-2xl font-black text-rose-600 mt-1 tabular-nums">{rejectedCount}</p>
          </div>
        </div>

        {/* Filters & Table */}
        <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
          <div className="p-4 border-b border-border flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'pending', 'approved', 'rejected'] as const).map(st => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold capitalize transition ${
                    statusFilter === st
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'bg-muted text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {st}
                </button>
              ))}

              <select
                value={typeFilter}
                onChange={e => setTypeFilter(e.target.value)}
                className="ml-2 px-3 py-1.5 text-xs font-bold rounded-xl border border-border bg-background text-foreground"
              >
                <option value="all">All Leave Types</option>
                <option value="Annual Leave">Annual Leave</option>
                <option value="Sick Leave">Sick Leave</option>
                <option value="Emergency Leave">Emergency Leave</option>
                <option value="Unpaid Leave">Unpaid Leave</option>
              </select>
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search employee or reason..."
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-border bg-background text-foreground font-medium"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-muted/20 text-xs uppercase tracking-wider text-muted-foreground border-b border-border font-bold">
                  <th className="py-3 px-5">Employee</th>
                  <th className="py-3 px-4">Leave Type</th>
                  <th className="py-3 px-4">Start Date</th>
                  <th className="py-3 px-4">End Date</th>
                  <th className="py-3 px-4">Duration</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70 text-xs">
                {filteredLeaves.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-muted-foreground font-bold">
                      No leave requests match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredLeaves.map(lr => {
                    const days = computeDays(lr.start_date, lr.end_date);
                    return (
                      <tr key={lr.id} className="hover:bg-muted/30 transition">
                        <td className="py-3.5 px-5">
                          <button
                            type="button"
                            onClick={() => router.visit(`/hrm/employees/${lr.employee_id}`)}
                            className="font-bold text-foreground hover:text-primary inline-flex items-center gap-1 transition"
                          >
                            {lr.employee?.full_name || 'Employee'}
                            <ExternalLink className="w-3 h-3 opacity-60" />
                          </button>
                          <div className="text-[11px] text-muted-foreground">
                            {lr.employee?.employee_code} • {lr.employee?.department || 'General'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-primary" />
                            {lr.leave_type}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-foreground">{lr.start_date}</td>
                        <td className="py-3.5 px-4 font-mono font-bold text-foreground">{lr.end_date}</td>
                        <td className="py-3.5 px-4">
                          <span className="px-2.5 py-1 rounded-lg bg-muted font-bold text-foreground">
                            {days} {days === 1 ? 'day' : 'days'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-muted-foreground max-w-xs truncate">{lr.reason || '—'}</td>
                        <td className="py-3.5 px-4">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            lr.status === 'approved'
                              ? 'bg-emerald-500/10 text-emerald-600'
                              : lr.status === 'rejected'
                              ? 'bg-rose-500/10 text-rose-600'
                              : 'bg-amber-500/15 text-amber-600'
                          }`}>
                            {lr.status === 'pending' && <Clock className="w-3 h-3" />}
                            {lr.status.toUpperCase()}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {lr.status !== 'approved' && (
                              <button
                                type="button"
                                onClick={() => handleUpdateStatus(lr.id, 'approved')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 transition"
                                title="Approve Leave"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Approve
                              </button>
                            )}
                            {lr.status !== 'rejected' && (
                              <button
                                type="button"
                                onClick={() => handleUpdateStatus(lr.id, 'rejected')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 transition"
                                title="Reject Leave"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Reject
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Record Leave Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl max-w-md w-full p-6 border border-border shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-lg font-black text-foreground">Record Leave Request</h3>
              <button type="button" onClick={() => setShowModal(false)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">Employee *</label>
                <select
                  required
                  value={form.employee_id}
                  onChange={e => setForm({ ...form, employee_id: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm font-bold rounded-xl border border-border bg-background text-foreground"
                >
                  <option value="">Select Employee...</option>
                  {employees.map(emp => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} ({emp.employee_code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Leave Type *</label>
                  <select
                    value={form.leave_type}
                    onChange={e => setForm({ ...form, leave_type: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm font-bold rounded-xl border border-border bg-background text-foreground"
                  >
                    <option value="Annual Leave">Annual Leave</option>
                    <option value="Sick Leave">Sick Leave</option>
                    <option value="Emergency Leave">Emergency Leave</option>
                    <option value="Unpaid Leave">Unpaid Leave</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Initial Status</label>
                  <select
                    value={form.status}
                    onChange={e => setForm({ ...form, status: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm font-bold rounded-xl border border-border bg-background text-foreground"
                  >
                    <option value="approved">Approved Immediately</option>
                    <option value="pending">Pending Review</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Start Date *</label>
                  <input
                    type="date"
                    required
                    value={form.start_date}
                    onChange={e => setForm({ ...form, start_date: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-xs font-bold rounded-xl border border-border bg-background text-foreground"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">End Date *</label>
                  <input
                    type="date"
                    required
                    value={form.end_date}
                    onChange={e => setForm({ ...form, end_date: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-xs font-bold rounded-xl border border-border bg-background text-foreground"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">Reason / Notes</label>
                <textarea
                  rows={2}
                  value={form.reason}
                  onChange={e => setForm({ ...form, reason: e.target.value })}
                  placeholder="Medical appointment, family vacation, etc."
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-border bg-background text-foreground"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2.5 text-sm font-bold rounded-xl border border-border text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 text-sm font-bold rounded-xl bg-primary text-primary-foreground shadow-md hover:opacity-95 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Submit Leave'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
