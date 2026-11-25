import PageHeader from '@/components/PageHeader';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  Briefcase,
  CheckCircle2,
  Edit2,
  Plus,
  Power,
  ShieldCheck,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { adminFetch } from '@/lib/adminApi';
import {
  type BusinessModelOption,
  getBusinessModelBadgeClasses,
  notifyBusinessModelsUpdated,
} from '@/hooks/useBusinessModels';

const COLOR_OPTIONS = [
  { value: 'emerald', label: 'Emerald' },
  { value: 'amber', label: 'Amber' },
  { value: 'cyan', label: 'Cyan' },
  { value: 'teal', label: 'Teal' },
  { value: 'indigo', label: 'Indigo' },
  { value: 'purple', label: 'Purple' },
  { value: 'rose', label: 'Rose' },
  { value: 'blue', label: 'Blue' },
];

const LANDING_OPTIONS = [
  { value: '/dashboard', label: 'General Retail / Multi-Purpose POS (/dashboard)' },
  { value: '/pharmacy/dashboard', label: 'Pharmacy & Dispensary Workspace (/pharmacy/dashboard)' },
  { value: '/dental/dashboard', label: 'Dental Clinic Workspace (/dental/dashboard)' },
];

function slugifyModelName(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
}

export default function AdminBusinessModelsPage() {
  const [models, setModels] = useState<BusinessModelOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<BusinessModelOption | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [badgeColor, setBadgeColor] = useState('indigo');
  const [landingRoute, setLandingRoute] = useState('/dashboard');
  const [sortOrder, setSortOrder] = useState('50');
  const [isActive, setIsActive] = useState(true);

  const loadModels = useCallback(async () => {
    try {
      const data = await adminFetch<BusinessModelOption[]>('/api/admin/business-models');
      setModels(Array.isArray(data) ? data : []);
      notifyBusinessModelsUpdated((Array.isArray(data) ? data : []).filter((m) => m.is_active));
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load business models');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadModels();
  }, [loadModels]);

  const openCreateModal = () => {
    setEditing(null);
    setName('');
    setSlug('');
    setSlugTouched(false);
    setDescription('');
    setBadgeColor('indigo');
    setLandingRoute('/dashboard');
    setSortOrder(String((models.reduce((max, m) => Math.max(max, m.sort_order || 0), 0) || 40) + 10));
    setIsActive(true);
    setShowModal(true);
  };

  const openEditModal = (m: BusinessModelOption) => {
    setEditing(m);
    setName(m.name);
    setSlug(m.slug);
    setSlugTouched(true);
    setDescription(m.description || '');
    setBadgeColor(m.badge_color || 'emerald');
    setLandingRoute(m.default_landing_route || '/dashboard');
    setSortOrder(String(m.sort_order ?? 100));
    setIsActive(Boolean(m.is_active));
    setShowModal(true);
  };

  const handleNameChange = (val: string) => {
    setName(val);
    if (!editing && !slugTouched) {
      setSlug(slugifyModelName(val));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Business model name is required');
      return;
    }

    setSaving(true);
    try {
      if (editing?.id) {
        await adminFetch(`/api/admin/business-models/${editing.id}`, {
          method: 'PATCH',
          body: {
            name: name.trim(),
            description: description.trim(),
            badge_color: badgeColor,
            default_landing_route: landingRoute,
            has_pharmacy_module: landingRoute === '/pharmacy/dashboard',
            is_active: isActive,
            sort_order: parseInt(sortOrder, 10) || 100,
          },
        });
        toast.success(`"${name.trim()}" updated and synced to registration`);
      } else {
        const finalSlug = slugifyModelName(slug || name);
        if (!finalSlug) {
          toast.error('Please enter a valid identifier slug');
          setSaving(false);
          return;
        }
        await adminFetch('/api/admin/business-models', {
          method: 'POST',
          body: {
            name: name.trim(),
            slug: finalSlug,
            description: description.trim(),
            badge_color: badgeColor,
            default_landing_route: landingRoute,
            has_pharmacy_module: landingRoute === '/pharmacy/dashboard',
            is_active: isActive,
            sort_order: parseInt(sortOrder, 10) || 100,
          },
        });
        toast.success(`Business model "${name.trim()}" created and published to user registration`);
      }

      setShowModal(false);
      await loadModels();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save business model');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (m: BusinessModelOption) => {
    if (!m.id) return;
    try {
      await adminFetch(`/api/admin/business-models/${m.id}`, {
        method: 'PATCH',
        body: { is_active: !m.is_active },
      });
      toast.success(`${m.name} is now ${!m.is_active ? 'active on registration' : 'hidden from registration'}`);
      await loadModels();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update status');
    }
  };

  const handleDelete = async (m: BusinessModelOption) => {
    if (!m.id) return;
    if (!confirm(`Delete custom business model "${m.name}"?`)) return;
    try {
      await adminFetch(`/api/admin/business-models/${m.id}`, { method: 'DELETE' });
      toast.success(`Deleted "${m.name}"`);
      await loadModels();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete business model');
    }
  };

  const activeCount = models.filter((m) => m.is_active).length;
  const inactiveCount = models.length - activeCount;
  const totalStores = models.reduce((acc, m) => acc + (m.stores_count || 0), 0);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <PageHeader title="Business Models" />
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:px-8 space-y-6 max-w-7xl mx-auto w-full">
      <PageHeader title="Business Models" />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card rounded-2xl border border-border p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Briefcase size={18} className="text-primary" />
            <h2 className="text-base font-bold text-foreground">Central Business Models Catalog</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Active business models created or toggled here automatically synchronize with New User Registration and Store Creation.
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity shrink-0"
        >
          <Plus size={16} /> Add Business Model
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card rounded-xl border border-border p-4">
          <p className="text-xs text-muted-foreground font-medium">Total Models</p>
          <p className="text-2xl font-bold text-foreground mt-1">{models.length}</p>
        </div>
        <div className="bg-card rounded-xl border border-border p-4">
          <p className="text-xs text-muted-foreground font-medium">Active on Signup</p>
          <p className="text-2xl font-bold text-emerald-400 mt-1">{activeCount}</p>
        </div>
        <div className="bg-card rounded-xl border border-border p-4">
          <p className="text-xs text-muted-foreground font-medium">Disabled / Hidden</p>
          <p className="text-2xl font-bold text-amber-400 mt-1">{inactiveCount}</p>
        </div>
        <div className="bg-card rounded-xl border border-border p-4">
          <p className="text-xs text-muted-foreground font-medium">Assigned Stores</p>
          <p className="text-2xl font-bold text-foreground mt-1">{totalStores}</p>
        </div>
      </div>

      {/* Business Models Table */}
      <div className="bg-card rounded-xl border border-border overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-border">
              {['Model Name', 'Identifier Slug', 'Description', 'Workspace Route', 'Stores', 'Registration Sync', 'Actions'].map((h) => (
                <th key={h} className="text-left py-3 px-4 text-xs font-medium text-muted-foreground">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {models.map((m) => (
              <tr key={m.slug} className="border-b border-border last:border-0 hover:bg-muted/40">
                <td className="py-3.5 px-4">
                  <div className="flex items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getBusinessModelBadgeClasses(m.badge_color)}`}>
                      {m.name}
                    </span>
                    {m.is_system && (
                      <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground" title="Built-in Core Business Model">
                        <ShieldCheck size={10} /> Core
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-3.5 px-4 font-mono text-xs text-muted-foreground">{m.slug}</td>
                <td className="py-3.5 px-4 text-xs text-muted-foreground max-w-xs">
                  {m.description || '—'}
                </td>
                <td className="py-3.5 px-4 font-mono text-xs text-muted-foreground">
                  {m.default_landing_route || '/dashboard'}
                </td>
                <td className="py-3.5 px-4">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
                    <Store size={13} className="text-primary" />
                    {m.stores_count ?? 0}
                  </span>
                </td>
                <td className="py-3.5 px-4">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(m)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                      m.is_active
                        ? 'bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25'
                        : 'bg-zinc-500/15 text-zinc-400 hover:bg-zinc-500/25'
                    }`}
                  >
                    {m.is_active ? <CheckCircle2 size={12} /> : <Power size={12} />}
                    {m.is_active ? 'Visible on Signup' : 'Hidden'}
                  </button>
                </td>
                <td className="py-3.5 px-4">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(m)}
                      className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-muted hover:bg-accent text-foreground transition-colors"
                    >
                      <Edit2 size={12} /> Edit
                    </button>
                    {!m.is_system && (m.stores_count ?? 0) === 0 && (
                      <button
                        type="button"
                        onClick={() => handleDelete(m)}
                        className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors"
                      >
                        <Trash2 size={12} /> Delete
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {models.length === 0 && (
              <tr>
                <td colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                  No business models configured yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowModal(false)}
        >
          <div
            className="bg-card rounded-2xl border border-border max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-foreground">
                {editing ? `Edit Business Model: ${editing.name}` : 'Add Business Model'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">Display Name *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="e.g. Electronics & Repair"
                  className="w-full px-3 py-2 rounded-lg bg-background border border-input text-sm text-foreground"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Identifier Slug * {editing && <span className="text-[11px] font-normal">(locked after creation)</span>}
                </label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(slugifyModelName(e.target.value));
                  }}
                  placeholder="e.g. electronics_repair"
                  disabled={Boolean(editing)}
                  className="w-full px-3 py-2 rounded-lg bg-background border border-input text-sm font-mono text-foreground disabled:opacity-60"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">Description (shown on Registration)</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  placeholder="Short description shown when a user selects this model on signup..."
                  className="w-full px-3 py-2 rounded-lg bg-background border border-input text-sm text-foreground"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">Badge Color</label>
                  <select
                    value={badgeColor}
                    onChange={(e) => setBadgeColor(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-background border border-input text-sm text-foreground"
                  >
                    {COLOR_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">Sort Order</label>
                  <input
                    type="number"
                    min="0"
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-background border border-input text-sm text-foreground"
                  />
                </div>
              </div>

              {!editing?.is_system && (
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">Default Workspace Mode</label>
                  <select
                    value={landingRoute}
                    onChange={(e) => setLandingRoute(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-background border border-input text-sm text-foreground"
                  >
                    {LANDING_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <label className="flex items-center gap-2.5 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="rounded border-input accent-[hsl(145,63%,42%)]"
                />
                <span className="text-sm text-foreground font-medium">
                  Active & visible on New User Registration
                </span>
              </label>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 py-2.5 rounded-lg bg-muted text-foreground text-sm font-medium hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Business Model'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

