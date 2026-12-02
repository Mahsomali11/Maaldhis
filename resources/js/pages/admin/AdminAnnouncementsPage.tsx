import { useCallback, useEffect, useRef, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import { csrfFetch } from '@/api';
import { toast } from 'sonner';
import { Trash2, Plus, CheckCircle2, AlertTriangle, Image as ImageIcon, Upload, X, Edit2, Calendar, Clock } from 'lucide-react';

interface Announcement {
  id: string;
  title: string;
  message: string;
  image_url?: string | null;
  severity: 'info' | 'warning' | 'maintenance';
  target_business_type?: string | null;
  is_active: boolean;
  starts_at?: string | null;
  ends_at?: string | null;
  duration_label?: string | null;
  created_at: string;
}

type DurationPreset = 'indefinite' | '24h' | '3d' | '7d' | '30d' | 'custom';

const DURATION_PRESET_HOURS: Record<Exclude<DurationPreset, 'indefinite' | 'custom'>, { hours: number; label: string }> = {
  '24h': { hours: 24, label: '24 Hours' },
  '3d': { hours: 72, label: '3 Days' },
  '7d': { hours: 168, label: '7 Days' },
  '30d': { hours: 720, label: '30 Days' },
};

function toDateTimeLocal(val?: string | null): string {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) {
    return String(val).replace(' ', 'T').substring(0, 16);
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDateTimeDisplay(val?: string | null): string {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).replace('T', ' ').substring(0, 16);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminAnnouncementsPage() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    title: '',
    message: '',
    image_url: '',
    severity: 'info' as Announcement['severity'],
    target_business_type: '',
    starts_at: '',
    ends_at: '',
    duration_preset: 'indefinite' as DurationPreset,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await csrfFetch('/api/admin/announcements');
      if (res.ok) setItems(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const resetForm = () => {
    setEditingId(null);
    setForm({
      title: '',
      message: '',
      image_url: '',
      severity: 'info',
      target_business_type: '',
      starts_at: '',
      ends_at: '',
      duration_preset: 'indefinite',
    });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 350000) {
      toast.error('Image size must not exceed 350KB.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploadingImage(true);
    try {
      const formData = new FormData();
      formData.append('image', file);
      formData.append('folder', 'announcements');

      const res = await csrfFetch('/api/upload-image', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data?.message || 'Failed to upload image');
      } else {
        setForm((prev) => ({ ...prev, image_url: data.url || '' }));
        toast.success('Announcement image attached');
      }
    } catch {
      toast.error('Image upload failed');
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.message.trim()) return;

    const presetMeta =
      form.duration_preset !== 'indefinite' && form.duration_preset !== 'custom'
        ? DURATION_PRESET_HOURS[form.duration_preset]
        : null;

    let computedEndsAt: string | null = null;
    if (form.duration_preset === 'custom') {
      computedEndsAt = form.ends_at || null;
    } else if (presetMeta) {
      const base = form.starts_at ? new Date(form.starts_at) : new Date();
      computedEndsAt = new Date(base.getTime() + presetMeta.hours * 3600 * 1000).toISOString();
    }

    setSaving(true);
    try {
      const url = editingId ? `/api/admin/announcements/${editingId}` : '/api/admin/announcements';
      const method = editingId ? 'PUT' : 'POST';
      const res = await csrfFetch(url, {
        method,
        body: JSON.stringify({
          title: form.title.trim(),
          message: form.message.trim(),
          image_url: form.image_url.trim() || null,
          severity: form.severity,
          target_business_type: form.target_business_type || null,
          starts_at: form.starts_at || null,
          ends_at: computedEndsAt,
          duration_hours: presetMeta ? presetMeta.hours : null,
          duration_label: presetMeta ? presetMeta.label : null,
          is_active: true,
        }),
      });
      if (res.ok) {
        toast.success(editingId ? 'Announcement updated' : 'System announcement published');
        resetForm();
        load();
      } else {
        const errData = await res.json().catch(() => ({}));
        toast.error(errData?.message || errData?.error || 'Failed to save announcement');
      }
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (item: Announcement) => {
    setEditingId(item.id);
    const matchingPreset = (Object.entries(DURATION_PRESET_HOURS).find(
      ([, meta]) => meta.label === item.duration_label
    )?.[0] || (item.ends_at ? 'custom' : 'indefinite')) as DurationPreset;

    setForm({
      title: item.title,
      message: item.message,
      image_url: item.image_url || '',
      severity: item.severity,
      target_business_type: item.target_business_type || '',
      starts_at: toDateTimeLocal(item.starts_at),
      ends_at: toDateTimeLocal(item.ends_at),
      duration_preset: matchingPreset,
    });
  };

  const toggleActive = async (item: Announcement) => {
    await csrfFetch(`/api/admin/announcements/${item.id}`, {
      method: 'PUT',
      body: JSON.stringify({ is_active: !item.is_active }),
    });
    load();
  };

  const handleDelete = async (id: string) => {
    await csrfFetch(`/api/admin/announcements/${id}`, {
      method: 'DELETE',
    });
    if (editingId === id) resetForm();
    toast.success('Announcement deleted');
    load();
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader title="Targeted System Announcements" />

      <div className="p-4 sm:p-6 md:px-8 max-w-6xl mx-auto space-y-6">
        <div className="bg-card border border-border rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-foreground">
              {editingId ? 'Edit Announcement / Maintenance Banner' : 'Publish New Announcement / Maintenance Banner'}
            </h2>
            {editingId && (
              <button type="button" onClick={resetForm} className="text-xs font-semibold text-muted-foreground hover:text-foreground">
                Cancel Edit
              </button>
            )}
          </div>

          <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <input
              type="text"
              required
              placeholder="Announcement Title *"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="px-3 h-10 rounded-lg border border-input bg-background sm:col-span-2"
            />
            <select
              value={form.severity}
              onChange={(e) => setForm({ ...form, severity: e.target.value as Announcement['severity'] })}
              className="px-3 h-10 rounded-lg border border-input bg-background"
            >
              <option value="info">Info Notice</option>
              <option value="warning">Warning</option>
              <option value="maintenance">Scheduled Maintenance</option>
            </select>

            <textarea
              rows={2}
              required
              placeholder="Message displayed to targeted tenant dashboards & login popup *"
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
              className="p-3 rounded-lg border border-input bg-background sm:col-span-3"
            />

            {/* Image Upload & Live Preview */}
            <div className="sm:col-span-3 p-3.5 rounded-xl border border-dashed border-border bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {form.image_url ? (
                  <div className="relative w-16 h-16 rounded-lg overflow-hidden border border-border bg-card shrink-0">
                    <img src={form.image_url} alt="Announcement preview" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, image_url: '' })}
                      className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-black/70 text-white hover:bg-black"
                      title="Remove image"
                    >
                      <X size={10} />
                    </button>
                  </div>
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-muted flex items-center justify-center text-muted-foreground shrink-0">
                    <ImageIcon size={20} />
                  </div>
                )}
                <div>
                  <span className="font-bold text-foreground block">Announcement Image (Optional)</span>
                  <span className="text-[11px] text-muted-foreground">PNG, JPG, WEBP, or SVG up to 350KB. Shown in login & banner popup.</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handleImageUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingImage}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 h-9 rounded-lg bg-card border border-border font-bold hover:bg-muted flex items-center gap-1.5"
                >
                  <Upload size={13} /> {uploadingImage ? 'Uploading...' : (form.image_url ? 'Change Image' : 'Upload Image')}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-muted-foreground uppercase mb-1">
                Target Audience
              </label>
              <select
                value={form.target_business_type}
                onChange={(e) => setForm({ ...form, target_business_type: e.target.value })}
                className="w-full px-3 h-10 rounded-lg border border-input bg-background"
              >
                <option value="">All Stores (Global)</option>
                <option value="standard_retail">Standard Retail Only</option>
                <option value="wholesale">Wholesale Only</option>
                <option value="pharmacy">Pharmacy Only</option>
                <option value="dental_clinic">Dental Clinics Only</option>
                <option value="hrm">HRM Only</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-muted-foreground uppercase mb-1">
                When It Runs (Starts At)
              </label>
              <input
                type="datetime-local"
                value={form.starts_at}
                onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
                className="w-full px-3 h-10 rounded-lg border border-input bg-background"
                title="Leave blank to start immediately"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-muted-foreground uppercase mb-1">
                How Long It Runs (Duration)
              </label>
              <select
                value={form.duration_preset}
                onChange={(e) =>
                  setForm({
                    ...form,
                    duration_preset: e.target.value as DurationPreset,
                  })
                }
                className="w-full px-3 h-10 rounded-lg border border-input bg-background"
              >
                <option value="indefinite">Indefinite (Until Paused)</option>
                <option value="24h">24 Hours</option>
                <option value="3d">3 Days</option>
                <option value="7d">7 Days</option>
                <option value="30d">30 Days</option>
                <option value="custom">Custom End Date &amp; Time</option>
              </select>
            </div>

            {form.duration_preset === 'custom' && (
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-muted-foreground uppercase mb-1">
                  Ends / Expires At
                </label>
                <input
                  type="datetime-local"
                  value={form.ends_at}
                  onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
                  className="w-full px-3 h-10 rounded-lg border border-input bg-background"
                />
              </div>
            )}

            <div className={`${form.duration_preset === 'custom' ? 'sm:col-span-1' : 'sm:col-span-3'} flex items-end justify-end`}>
              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto px-5 h-10 rounded-lg bg-primary text-primary-foreground font-bold hover:opacity-90 flex items-center justify-center gap-1.5"
              >
                <Plus size={14} /> {saving ? 'Saving...' : (editingId ? 'Update Banner' : 'Publish Banner')}
              </button>
            </div>
          </form>
        </div>

        <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase">
              <tr>
                <th className="py-3 px-4">Announcement</th>
                <th className="py-3 px-4">Target Audience</th>
                <th className="py-3 px-4">Schedule &amp; Duration</th>
                <th className="py-3 px-4">Severity</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr><td colSpan={6} className="py-10 text-center text-muted-foreground">Loading...</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={6} className="py-10 text-center text-muted-foreground">No announcements created yet.</td></tr>
              ) : (
                items.map((a) => {
                  const nowMs = Date.now();
                  const startsMs = a.starts_at ? new Date(a.starts_at).getTime() : null;
                  const endsMs = a.ends_at ? new Date(a.ends_at).getTime() : null;
                  const isScheduled = Boolean(a.is_active && startsMs && startsMs > nowMs);
                  const isExpired = Boolean(endsMs && endsMs < nowMs);
                  return (
                  <tr key={a.id}>
                    <td className="py-3 px-4">
                      <div className="flex items-start gap-3">
                        {a.image_url && (
                          <img src={a.image_url} alt={a.title} className="w-10 h-10 rounded-lg object-cover border border-border shrink-0" />
                        )}
                        <div>
                          <div className="font-bold text-foreground">{a.title}</div>
                          <div className="text-muted-foreground mt-0.5 line-clamp-2">{a.message}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono">
                      {a.target_business_type ? a.target_business_type : 'All Stores'}
                    </td>
                    <td className="py-3 px-4 space-y-1">
                      <div className="flex items-center gap-1 text-[11px] text-foreground">
                        <Calendar size={11} className="text-muted-foreground shrink-0" />
                        <span>{a.starts_at ? formatDateTimeDisplay(a.starts_at) : 'Starts Immediately'}</span>
                      </div>
                      <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Clock size={11} className="shrink-0" />
                        <span>
                          {a.duration_label ? `${a.duration_label} · ` : ''}
                          {a.ends_at ? `Ends ${formatDateTimeDisplay(a.ends_at)}` : 'No Expiry'}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 uppercase font-bold">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] ${
                        a.severity === 'maintenance'
                          ? 'bg-rose-500/15 text-rose-500'
                          : a.severity === 'warning'
                            ? 'bg-amber-500/15 text-amber-500'
                            : 'bg-cyan-500/15 text-cyan-500'
                      }`}>
                        <AlertTriangle size={10} /> {a.severity}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => toggleActive(a)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold ${
                          !a.is_active
                            ? 'bg-muted text-muted-foreground'
                            : isExpired
                              ? 'bg-rose-500/15 text-rose-500'
                              : isScheduled
                                ? 'bg-amber-500/15 text-amber-500'
                                : 'bg-emerald-500/15 text-emerald-500'
                        }`}
                      >
                        <CheckCircle2 size={11} />
                        {!a.is_active ? 'Paused' : isExpired ? 'Expired' : isScheduled ? 'Scheduled' : 'Active'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(a)}
                          className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                          title="Edit"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(a.id)}
                          className="p-1.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                          title="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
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
  );
}
