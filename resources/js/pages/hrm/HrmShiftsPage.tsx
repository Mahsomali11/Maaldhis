import React, { useState, useEffect, useCallback } from 'react';
import { Head, router } from '@inertiajs/react';
import {
  Clock, Plus, Edit2, Trash2, RefreshCw, X, Users, Calendar, ShieldCheck, ExternalLink
} from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '@/components/PageHeader';
import { useApp } from '@/context/AppContext';
import axios from 'axios';

interface WorkShift {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  grace_minutes: number;
  work_days_json: string[] | null;
  is_default: boolean;
  employees_count?: number;
}

interface EmployeeSummary {
  id: string;
  employee_code: string;
  full_name: string;
  department: string | null;
  position: string | null;
  shift_id: string | null;
  status: 'active' | 'inactive' | 'on_leave';
}

const ALL_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function HrmShiftsPage() {
  const { currentStore } = useApp();
  const storeId = currentStore?.id || '';

  const [loading, setLoading] = useState(true);
  const [shifts, setShifts] = useState<WorkShift[]>([]);
  const [employees, setEmployees] = useState<EmployeeSummary[]>([]);

  const [showModal, setShowModal] = useState(false);
  const [editingShift, setEditingShift] = useState<WorkShift | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    start_time: '08:00',
    end_time: '17:00',
    grace_minutes: '15',
    work_days_json: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as string[],
    is_default: false,
  });

  const fetchData = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    try {
      const res = await axios.get(`/api/hrm/overview?store_id=${storeId}`);
      setShifts(res.data.shifts || []);
      setEmployees(res.data.employees || []);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to load work shifts.');
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const openModal = (shift?: WorkShift) => {
    if (shift) {
      setEditingShift(shift);
      setForm({
        name: shift.name,
        start_time: (shift.start_time || '08:00').slice(0, 5),
        end_time: (shift.end_time || '17:00').slice(0, 5),
        grace_minutes: String(shift.grace_minutes ?? 15),
        work_days_json: Array.isArray(shift.work_days_json) && shift.work_days_json.length > 0
          ? shift.work_days_json
          : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        is_default: !!shift.is_default,
      });
    } else {
      setEditingShift(null);
      setForm({
        name: '',
        start_time: '08:00',
        end_time: '17:00',
        grace_minutes: '15',
        work_days_json: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        is_default: shifts.length === 0,
      });
    }
    setShowModal(true);
  };

  const toggleWorkDay = (day: string) => {
    setForm(prev => {
      const exists = prev.work_days_json.includes(day);
      return {
        ...prev,
        work_days_json: exists
          ? prev.work_days_json.filter(d => d !== day)
          : [...prev.work_days_json, day],
      };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId) return;
    setSaving(true);
    try {
      const payload = {
        store_id: storeId,
        name: form.name,
        start_time: form.start_time,
        end_time: form.end_time,
        grace_minutes: Number(form.grace_minutes) || 0,
        work_days_json: form.work_days_json,
        is_default: form.is_default,
      };
      if (editingShift) {
        await axios.put(`/api/hrm/shifts/${editingShift.id}`, payload);
        toast.success('Work shift updated.');
      } else {
        await axios.post('/api/hrm/shifts', payload);
        toast.success('Work shift created.');
      }
      setShowModal(false);
      fetchData();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save work shift.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (shift: WorkShift) => {
    if (!confirm(`Delete shift "${shift.name}"? Assigned employees will have their shift unassigned.`)) return;
    try {
      await axios.delete(`/api/hrm/shifts/${shift.id}?store_id=${storeId}`);
      toast.success('Work shift removed.');
      fetchData();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to delete work shift.');
    }
  };

  const defaultShift = shifts.find(s => s.is_default) || shifts[0];

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-background pb-16">
      <Head title="Shifts & Schedules — HRM" />

      <PageHeader
        title="Shifts & Schedules"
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
              onClick={() => openModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-bold rounded-xl bg-primary text-primary-foreground shadow-md hover:opacity-95 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Add Work Shift</span>
            </button>
          </div>
        }
      />

      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-8 space-y-6">
        {/* KPI Summary */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-card rounded-2xl p-4 border border-border shadow-sm flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider font-bold text-muted-foreground">Configured Shifts</p>
              <p className="text-2xl font-black text-foreground tabular-nums">{shifts.length}</p>
            </div>
          </div>
          <div className="bg-card rounded-2xl p-4 border border-border shadow-sm flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider font-bold text-muted-foreground">Default Shift</p>
              <p className="text-sm font-black text-foreground">
                {defaultShift ? `${defaultShift.name} (${defaultShift.start_time.slice(0, 5)} - ${defaultShift.end_time.slice(0, 5)})` : 'None'}
              </p>
            </div>
          </div>
          <div className="bg-card rounded-2xl p-4 border border-border shadow-sm flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider font-bold text-muted-foreground">Assigned Staff</p>
              <p className="text-2xl font-black text-foreground tabular-nums">
                {employees.filter(e => !!e.shift_id).length} <span className="text-xs font-bold text-muted-foreground">/ {employees.length}</span>
              </p>
            </div>
          </div>
        </div>

        {/* Shift Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {shifts.map(shift => {
            const shiftStaff = employees.filter(e => e.shift_id === shift.id);
            const workDays = Array.isArray(shift.work_days_json) && shift.work_days_json.length > 0
              ? shift.work_days_json
              : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

            return (
              <div
                key={shift.id}
                className="bg-card rounded-2xl p-5 border border-border shadow-sm flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-black text-foreground">{shift.name}</h3>
                        {shift.is_default && (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-primary/10 text-primary">
                            Default Shift
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Grace window: <span className="font-bold text-foreground">{shift.grace_minutes} minutes</span> after start time
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openModal(shift)}
                        className="p-2 rounded-lg text-muted-foreground hover:text-primary hover:bg-muted"
                        title="Edit Shift"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      {!shift.is_default && (
                        <button
                          type="button"
                          onClick={() => handleDelete(shift)}
                          className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10"
                          title="Delete Shift"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Shift Timing Banner */}
                  <div className="mt-4 grid grid-cols-3 gap-2.5 bg-muted/30 p-3 rounded-xl border border-border">
                    <div>
                      <p className="text-[10px] uppercase font-bold text-muted-foreground">Start Time</p>
                      <p className="text-sm font-black font-mono text-foreground">{shift.start_time.slice(0, 5)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase font-bold text-muted-foreground">End Time</p>
                      <p className="text-sm font-black font-mono text-foreground">{shift.end_time.slice(0, 5)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase font-bold text-muted-foreground">Late After</p>
                      <p className="text-sm font-bold font-mono text-amber-600">+{shift.grace_minutes} min</p>
                    </div>
                  </div>

                  {/* Working Days */}
                  <div className="mt-3.5">
                    <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-1.5 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" /> Working Days
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {ALL_DAYS.map(day => {
                        const active = workDays.includes(day);
                        return (
                          <span
                            key={day}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                              active
                                ? 'bg-primary text-primary-foreground shadow-xs'
                                : 'bg-muted text-muted-foreground line-through opacity-60'
                            }`}
                          >
                            {day}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Assigned Staff */}
                <div className="pt-3 border-t border-border">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-muted-foreground">
                      Assigned Employees ({shiftStaff.length})
                    </span>
                  </div>
                  {shiftStaff.length === 0 ? (
                    <p className="text-xs text-muted-foreground italic">No employees assigned to this shift yet.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {shiftStaff.slice(0, 8).map(emp => (
                        <button
                          type="button"
                          key={emp.id}
                          onClick={() => router.visit(`/hrm/employees/${emp.id}`)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-muted hover:bg-primary/10 text-foreground hover:text-primary transition"
                        >
                          <span>{emp.full_name}</span>
                          <ExternalLink className="w-3 h-3 opacity-60" />
                        </button>
                      ))}
                      {shiftStaff.length > 8 && (
                        <span className="px-2 py-1 rounded-lg text-xs font-bold bg-muted text-muted-foreground">
                          +{shiftStaff.length - 8} more
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add/Edit Shift Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl max-w-md w-full p-6 border border-border shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-lg font-black text-foreground">
                {editingShift ? 'Edit Work Shift' : 'Create Work Shift'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">Shift Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  placeholder="Morning Shift (08:00 - 17:00)"
                  className="w-full px-3.5 py-2.5 text-sm font-bold rounded-xl border border-border bg-background text-foreground"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Start Time *</label>
                  <input
                    type="time"
                    required
                    value={form.start_time}
                    onChange={e => setForm({ ...form, start_time: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm font-mono font-bold rounded-xl border border-border bg-background text-foreground"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">End Time *</label>
                  <input
                    type="time"
                    required
                    value={form.end_time}
                    onChange={e => setForm({ ...form, end_time: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm font-mono font-bold rounded-xl border border-border bg-background text-foreground"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Grace Period (Minutes before marked Late)
                </label>
                <input
                  type="number"
                  min={0}
                  max={240}
                  value={form.grace_minutes}
                  onChange={e => setForm({ ...form, grace_minutes: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm font-mono font-bold rounded-xl border border-border bg-background text-foreground"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1.5">Working Days</label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_DAYS.map(day => {
                    const selected = form.work_days_json.includes(day);
                    return (
                      <button
                        type="button"
                        key={day}
                        onClick={() => toggleWorkDay(day)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                          selected
                            ? 'bg-primary text-primary-foreground shadow-xs'
                            : 'bg-muted text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-foreground pt-1">
                <input
                  type="checkbox"
                  checked={form.is_default}
                  onChange={e => setForm({ ...form, is_default: e.target.checked })}
                  className="rounded border-border text-primary focus:ring-primary"
                />
                Set as store default shift for new employees
              </label>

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
                  {saving ? 'Saving...' : editingShift ? 'Update Shift' : 'Create Shift'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
