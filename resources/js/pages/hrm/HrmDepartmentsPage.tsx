import { useCallback, useEffect, useMemo, useState } from 'react';
import { router } from '@inertiajs/react';
import {
  Edit3, ExternalLink, Layers, Plus, Power, Search, Trash2, Users, X
} from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '@/components/PageHeader';
import { useApp } from '@/context/AppContext';
import { accountingFetch } from '@/lib/accountingApi';

interface DepartmentItem {
  id: string;
  name: string;
  code: string;
  manager_employee_id?: string | null;
  manager?: {
    id: string;
    employee_code: string;
    full_name: string;
    position?: string;
  } | null;
  description?: string | null;
  status: 'active' | 'inactive';
  employees_count?: number;
}

export default function HrmDepartmentsPage() {
  const { currentStore } = useApp();
  const storeId = currentStore?.id;

  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<DepartmentItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: '',
    code: '',
    manager_employee_id: '',
    description: '',
    status: 'active' as 'active' | 'inactive',
  });

  const loadData = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    try {
      const res = await accountingFetch<{
        departments: DepartmentItem[];
        employees: any[];
      }>(`/api/hrm/overview?store_id=${encodeURIComponent(storeId)}`);
      setDepartments(res.departments || []);
      setEmployees(res.employees || []);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load departments');
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return departments;
    return departments.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q) ||
        (d.description || '').toLowerCase().includes(q)
    );
  }, [departments, search]);

  const openCreateModal = () => {
    setEditingDept(null);
    setForm({
      name: '',
      code: '',
      manager_employee_id: '',
      description: '',
      status: 'active',
    });
    setModalOpen(true);
  };

  const openEditModal = (dept: DepartmentItem) => {
    setEditingDept(dept);
    setForm({
      name: dept.name,
      code: dept.code,
      manager_employee_id: dept.manager_employee_id || '',
      description: dept.description || '',
      status: dept.status,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || !form.name.trim()) return;
    setSubmitting(true);
    try {
      const url = editingDept ? `/api/hrm/departments/${editingDept.id}` : `/api/hrm/departments`;
      const method = editingDept ? 'PATCH' : 'POST';
      const res = await accountingFetch<{ message: string }>(url, {
        method,
        body: JSON.stringify({
          store_id: storeId,
          ...form,
          manager_employee_id: form.manager_employee_id || null,
        }),
      });
      toast.success(res.message || 'Department saved');
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save department');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (dept: DepartmentItem) => {
    if (!storeId) return;
    try {
      const nextStatus = dept.status === 'active' ? 'inactive' : 'active';
      await accountingFetch(`/api/hrm/departments/${dept.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ store_id: storeId, status: nextStatus }),
      });
      toast.success(`${dept.name} marked ${nextStatus}`);
      await loadData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update department status');
    }
  };

  const handleDelete = async (dept: DepartmentItem) => {
    if (!storeId) return;
    try {
      await accountingFetch(`/api/hrm/departments/${dept.id}?store_id=${encodeURIComponent(storeId)}`, {
        method: 'DELETE',
      });
      toast.success(`Deleted ${dept.name}`);
      await loadData();
    } catch (err: any) {
      toast.error(err.message || 'Cannot delete department');
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-background pb-16">
      <PageHeader
        title="Departments"
        rightAction={
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs sm:text-sm font-bold shadow-md hover:opacity-95"
          >
            <Plus size={16} />
            <span>New Department</span>
          </button>
        }
      />

      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 md:px-8 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground uppercase">Total Departments</p>
            <p className="text-2xl font-black text-foreground mt-1 tabular-nums">{departments.length}</p>
          </div>
          <div className="bg-card border border-emerald-500/25 rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-emerald-600 uppercase">Active Departments</p>
            <p className="text-2xl font-black text-emerald-600 mt-1 tabular-nums">
              {departments.filter((d) => d.status === 'active').length}
            </p>
          </div>
          <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground uppercase">Total Employees Assigned</p>
            <p className="text-2xl font-black text-primary mt-1 tabular-nums">{employees.length}</p>
          </div>
        </div>

        <div className="bg-card border border-border rounded-2xl p-4 shadow-sm">
          <div className="relative max-w-md">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search department name, code, description..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-background border border-border text-sm font-medium"
            />
          </div>
        </div>

        <div className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-12 text-center text-sm font-bold text-muted-foreground">Loading departments...</div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center">
              <Layers size={32} className="mx-auto text-muted-foreground/40 mb-3" />
              <p className="font-bold text-foreground">No departments found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/20 text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    <th className="text-left px-5 py-3">Code</th>
                    <th className="text-left px-4 py-3">Department Name</th>
                    <th className="text-left px-4 py-3">Department Head / Manager</th>
                    <th className="text-center px-4 py-3">Employees</th>
                    <th className="text-center px-4 py-3">Status</th>
                    <th className="text-right px-5 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filtered.map((dept) => (
                    <tr key={dept.id} className="hover:bg-muted/30">
                      <td className="px-5 py-3.5 font-mono font-black text-xs text-foreground">{dept.code}</td>
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          onClick={() => router.visit(`/hrm/employees?department=${encodeURIComponent(dept.name)}`)}
                          className="font-bold text-foreground hover:text-primary hover:underline text-left"
                        >
                          {dept.name}
                        </button>
                        {dept.description && <p className="text-xs text-muted-foreground mt-0.5">{dept.description}</p>}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        {dept.manager ? (
                          <div>
                            <span className="font-bold text-foreground">{dept.manager.full_name}</span>
                            <span className="font-mono text-muted-foreground ml-1">({dept.manager.employee_code})</span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground italic">Not assigned</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <button
                          type="button"
                          onClick={() => router.visit(`/hrm/employees?department=${encodeURIComponent(dept.name)}`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/10 text-primary text-xs font-black hover:bg-primary/20"
                        >
                          <Users size={12} />
                          <span>{dept.employees_count ?? 0}</span>
                        </button>
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                            dept.status === 'active'
                              ? 'bg-emerald-500/10 text-emerald-600'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {dept.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            title="View Department Employees"
                            onClick={() => router.visit(`/hrm/employees?department=${encodeURIComponent(dept.name)}`)}
                            className="p-2 rounded-lg text-muted-foreground hover:text-primary hover:bg-muted"
                          >
                            <ExternalLink size={15} />
                          </button>
                          <button
                            type="button"
                            title="Edit Department"
                            onClick={() => openEditModal(dept)}
                            className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            type="button"
                            title={dept.status === 'active' ? 'Deactivate' : 'Activate'}
                            onClick={() => handleToggleStatus(dept)}
                            className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
                          >
                            <Power size={15} />
                          </button>
                          {departments.length > 1 && (
                            <button
                              type="button"
                              title="Delete Department"
                              onClick={() => handleDelete(dept)}
                              className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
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

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between">
              <h2 className="text-lg font-black text-foreground">
                {editingDept ? `Edit ${editingDept.name}` : 'Create Department'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-muted">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Department Name *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Human Resources"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-muted-foreground mb-1">Department Code</label>
                  <input
                    type="text"
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="Auto (e.g. DEPT-002)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-mono font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">Department Manager</label>
                <select
                  value={form.manager_employee_id}
                  onChange={(e) => setForm({ ...form, manager_employee_id: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm font-bold"
                >
                  <option value="">None / Unassigned</option>
                  {employees.map((emp: any) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employee_code} — {emp.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">Description</label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Optional responsibilities or notes"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2.5 rounded-xl border border-border text-sm font-bold">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-bold">
                  {submitting ? 'Saving...' : 'Save Department'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

