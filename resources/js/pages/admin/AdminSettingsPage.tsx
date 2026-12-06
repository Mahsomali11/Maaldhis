import PageHeader from '@/components/PageHeader';
import { useEffect, useState, useRef } from 'react';
import { api as apiClient, csrfFetch } from '@/api';
import { toast } from 'sonner';
import { Save, Upload, X, Globe, Image as ImageIcon, Type, Store, Loader2, Briefcase, ArrowRight, Plus, Trash2, LayoutTemplate } from 'lucide-react';
import { Link } from '@inertiajs/react';
import {
  clearPlatformNameCache,
  updateSystemBrandingCache,
  useSystemBranding,
} from '@/hooks/usePlatformName';

const BRANDING_KEYS = [
  'platform_name',
  'system_name',
  'system_logo',
  'platform_logo',
  'system_favicon',
  'platform_favicon',
  'landing_page_config',
];

interface LandingFaqItem {
  q: string;
  a: string;
}

interface LandingPageConfig {
  hero_badge: string;
  hero_headline: string;
  hero_subheadline: string;
  primary_cta_label: string;
  secondary_cta_label: string;
  highlights: string[];
  faqs: LandingFaqItem[];
  contact_email: string;
  contact_phone: string;
  footer_tagline: string;
}

const DEFAULT_LANDING_CONFIG: LandingPageConfig = {
  hero_badge: 'Five Business Models · Standardized in $ USD',
  hero_headline: 'One Disciplined Platform for Every Store, Pharmacy & Clinic.',
  hero_subheadline:
    'Run Retail & Wholesale POS, FEFO Pharmacy Dispensaries, Dental Clinics, and HRM Biometric Attendance with automated IFRS/GAAP double-entry accounting—strictly isolated per branch.',
  primary_cta_label: 'Get Started Free',
  secondary_cta_label: 'Explore Workspaces',
  highlights: ['Offline IndexedDB', 'IFRS/GAAP Ledger', 'Per-Store Isolation'],
  faqs: [],
  contact_email: 'support@maaldhis.com',
  contact_phone: '',
  footer_tagline: 'Multi-Industry SaaS ERP & POS ($ USD)',
};

function getCsrfToken(): string {
  if (typeof document === 'undefined') return '';
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith('XSRF-TOKEN='))
    ?.split('=')[1];
  return match ? decodeURIComponent(match) : '';
}

export default function AdminSettingsPage() {
  const { systemName: initialName, systemLogo: initialLogo, systemFavicon: initialFavicon } = useSystemBranding();

  const [settings, setSettings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [edited, setEdited] = useState<Record<string, string>>({});

  // Branding state
  const [systemName, setSystemName] = useState(initialName || 'Maaldhis');
  const [systemLogo, setSystemLogo] = useState(initialLogo || '');
  const [systemFavicon, setSystemFavicon] = useState(initialFavicon || '');

  const [savingBranding, setSavingBranding] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingFavicon, setUploadingFavicon] = useState(false);

  const [activeTab, setActiveTab] = useState<'branding' | 'landing'>('branding');
  const [landingConfig, setLandingConfig] = useState<LandingPageConfig>(DEFAULT_LANDING_CONFIG);
  const [savingLanding, setSavingLanding] = useState(false);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const faviconInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadSettings();
    loadLandingSettings();
  }, []);

  const loadLandingSettings = async () => {
    try {
      const res = await csrfFetch('/api/admin/landing-settings');
      if (res.ok) {
        const data = await res.json();
        if (data?.config) {
          setLandingConfig({ ...DEFAULT_LANDING_CONFIG, ...data.config });
        }
      }
    } catch {
      // keep defaults
    }
  };

  const handleSaveLanding = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingLanding(true);
    try {
      const res = await csrfFetch('/api/admin/landing-settings', {
        method: 'PUT',
        body: JSON.stringify(landingConfig),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.message || 'Failed to save landing page settings.');
        return;
      }
      if (data?.config) {
        setLandingConfig({ ...DEFAULT_LANDING_CONFIG, ...data.config });
      }
      toast.success('Landing page settings saved & published.');
    } catch {
      toast.error('Failed to save landing page settings.');
    } finally {
      setSavingLanding(false);
    }
  };

  const loadSettings = async () => {
    setLoading(true);
    const { data } = await apiClient.from('system_settings').select('*').order('setting_key');
    const rows = data || [];
    setSettings(rows);

    const byKey: Record<string, string> = {};
    rows.forEach((r: any) => {
      if (r.setting_key) {
        byKey[r.setting_key] = r.setting_value ?? '';
      }
    });

    const loadedName = byKey.system_name || byKey.platform_name || initialName || 'Maaldhis';
    const loadedLogo = byKey.system_logo || byKey.platform_logo || initialLogo || '';
    const loadedFavicon = byKey.system_favicon || byKey.platform_favicon || initialFavicon || '';

    setSystemName(loadedName);
    setSystemLogo(loadedLogo);
    setSystemFavicon(loadedFavicon);

    updateSystemBrandingCache({
      systemName: loadedName,
      systemLogo: loadedLogo,
      systemFavicon: loadedFavicon,
    });

    setLoading(false);
  };

  const upsertSetting = async (key: string, value: string, description: string) => {
    const existing = settings.find((s: any) => s.setting_key === key);
    if (existing?.id) {
      const { error } = await apiClient
        .from('system_settings')
        .update({ setting_value: value, description } as any)
        .eq('id', existing.id);
      if (error) throw error;
      setSettings((prev) =>
        prev.map((s: any) => (s.id === existing.id ? { ...s, setting_value: value, description } : s))
      );
    } else {
      const { data, error } = await apiClient
        .from('system_settings')
        .insert({ setting_key: key, setting_value: value, description } as any);
      if (error) throw error;
      const inserted = Array.isArray(data) ? data[0] : data;
      if (inserted) {
        setSettings((prev) => {
          const exists = prev.some((s: any) => s.setting_key === key);
          if (exists) {
            return prev.map((s: any) => (s.setting_key === key ? inserted : s));
          }
          return [...prev, inserted];
        });
      }
    }
  };

  const handleSaveBranding = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmedName = systemName.trim();
    if (!trimmedName) {
      toast.error('System name cannot be empty.');
      return;
    }

    setSavingBranding(true);
    try {
      await upsertSetting('platform_name', trimmedName, 'Official platform/system name');
      await upsertSetting('system_name', trimmedName, 'Official system name displayed across layout, headers, and sidebar');
      await upsertSetting('system_logo', systemLogo, 'System logo URL displayed on sidebar and headers');
      await upsertSetting('system_favicon', systemFavicon, 'Web icon / favicon URL displayed in browser tabs');

      updateSystemBrandingCache({
        systemName: trimmedName,
        systemLogo,
        systemFavicon,
      });

      toast.success('System branding settings saved successfully');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save branding settings');
    } finally {
      setSavingBranding(false);
    }
  };

  const uploadBrandingFile = async (file: File): Promise<string> => {
    const formData = new FormData();
    formData.append('image', file);
    formData.append('folder', 'system-branding');

    const response = await fetch('/api/upload-image', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'X-XSRF-TOKEN': getCsrfToken(),
        'X-Requested-With': 'XMLHttpRequest',
        Accept: 'application/json',
      },
      body: formData,
    });

    if (!response.ok) {
      let errMsg = 'Failed to upload image';
      try {
        const errData = await response.json();
        errMsg = errData.message || errData.error || errMsg;
      } catch {
        // Ignore parse error
      }
      throw new Error(errMsg);
    }

    const { url } = await response.json();
    return url;
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const allowedExts = ['png', 'jpg', 'jpeg', 'svg', 'webp'];
    if (!allowedExts.includes(ext)) {
      toast.error('Only PNG, JPG, JPEG, WEBP, or SVG files are allowed for the System Logo.');
      return;
    }

    if (file.size > 350000) {
      toast.error('Image size must not exceed 350KB.');
      if (logoInputRef.current) logoInputRef.current.value = '';
      return;
    }

    setUploadingLogo(true);
    try {
      const url = await uploadBrandingFile(file);
      setSystemLogo(url);
      await upsertSetting('system_logo', url, 'System logo URL displayed on sidebar and headers');
      updateSystemBrandingCache({ systemLogo: url });
      toast.success('System logo uploaded and applied');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to upload system logo');
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleRemoveLogo = async () => {
    setUploadingLogo(true);
    try {
      setSystemLogo('');
      await upsertSetting('system_logo', '', 'System logo URL displayed on sidebar and headers');
      updateSystemBrandingCache({ systemLogo: '' });
      toast.success('System logo removed');
    } catch {
      toast.error('Failed to remove system logo');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleFaviconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const allowedExts = ['ico', 'png', 'svg', 'jpg', 'jpeg', 'webp'];
    if (!allowedExts.includes(ext)) {
      toast.error('Only ICO, PNG, SVG, JPG, or WEBP files are allowed for the Favicon.');
      return;
    }

    if (file.size > 350000) {
      toast.error('Image size must not exceed 350KB.');
      if (faviconInputRef.current) faviconInputRef.current.value = '';
      return;
    }

    setUploadingFavicon(true);
    try {
      const url = await uploadBrandingFile(file);
      setSystemFavicon(url);
      await upsertSetting('system_favicon', url, 'Web icon / favicon URL displayed in browser tabs');
      updateSystemBrandingCache({ systemFavicon: url });
      toast.success('Web Icon (Favicon) uploaded and applied');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to upload favicon');
    } finally {
      setUploadingFavicon(false);
      if (faviconInputRef.current) faviconInputRef.current.value = '';
    }
  };

  const handleRemoveFavicon = async () => {
    setUploadingFavicon(true);
    try {
      setSystemFavicon('');
      await upsertSetting('system_favicon', '', 'Web icon / favicon URL displayed in browser tabs');
      updateSystemBrandingCache({ systemFavicon: '' });
      toast.success('Favicon reset to default');
    } catch {
      toast.error('Failed to reset favicon');
    } finally {
      setUploadingFavicon(false);
    }
  };

  const saveOtherSetting = async (id: string, key: string) => {
    if (!(key in edited)) return;
    const { error } = await apiClient
      .from('system_settings')
      .update({ setting_value: edited[key] } as any)
      .eq('id', id);
    if (error) {
      toast.error('Failed to save');
    } else {
      toast.success(`${key} updated`);
      if (key === 'platform_name' || key === 'system_name') clearPlatformNameCache();
      setSettings(settings.map((s: any) => (s.id === id ? { ...s, setting_value: edited[key] } : s)));
      const next = { ...edited };
      delete next[key];
      setEdited(next);
    }
  };

  const otherSettings = settings.filter((s: any) => !BRANDING_KEYS.includes(s.setting_key));

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:px-8 space-y-6 max-w-7xl mx-auto w-full">
      <PageHeader
        title="System Settings"
        rightAction={
          activeTab === 'branding' ? (
            <button
              type="button"
              onClick={() => handleSaveBranding()}
              disabled={savingBranding}
              className="flex items-center gap-2 bg-primary text-primary-foreground px-5 py-2.5 rounded-lg text-sm font-bold shadow-sm hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {savingBranding ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              <span>{savingBranding ? 'Saving...' : 'Save Branding'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleSaveLanding()}
              disabled={savingLanding}
              className="flex items-center gap-2 bg-primary text-primary-foreground px-5 py-2.5 rounded-lg text-sm font-bold shadow-sm hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {savingLanding ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              <span>{savingLanding ? 'Saving...' : 'Save Landing Page'}</span>
            </button>
          )
        }
      />

      {/* Settings Navigation Tabs */}
      <div className="flex bg-muted p-1 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('branding')}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
            activeTab === 'branding'
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Globe size={14} />
          <span>System Branding &amp; Parameters</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('landing')}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
            activeTab === 'landing'
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <LayoutTemplate size={14} />
          <span>Landing Page Content</span>
        </button>
      </div>

      {activeTab === 'landing' ? (
        <form onSubmit={handleSaveLanding} className="space-y-6">
          <div className="bg-card rounded-xl border border-border overflow-hidden shadow-sm">
            <div className="p-6 border-b border-border bg-muted/20">
              <h2 className="text-lg font-bold text-foreground">Hero &amp; Call-to-Action Content</h2>
              <p className="text-sm text-muted-foreground mt-1">
                Changes saved here publish automatically to the standalone Maaldhis Landing Page. Plans sync automatically from Admin Plans.
              </p>
            </div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
              <div className="md:col-span-2">
                <label className="block font-bold text-muted-foreground uppercase mb-1.5">Hero Badge</label>
                <input
                  type="text"
                  required
                  value={landingConfig.hero_badge}
                  onChange={(e) => setLandingConfig({ ...landingConfig, hero_badge: e.target.value })}
                  className="w-full px-3.5 h-10 rounded-lg border border-input bg-background text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-bold text-muted-foreground uppercase mb-1.5">Hero Headline</label>
                <input
                  type="text"
                  required
                  value={landingConfig.hero_headline}
                  onChange={(e) => setLandingConfig({ ...landingConfig, hero_headline: e.target.value })}
                  className="w-full px-3.5 h-10 rounded-lg border border-input bg-background text-sm font-semibold"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-bold text-muted-foreground uppercase mb-1.5">Hero Subheadline</label>
                <textarea
                  rows={3}
                  required
                  value={landingConfig.hero_subheadline}
                  onChange={(e) => setLandingConfig({ ...landingConfig, hero_subheadline: e.target.value })}
                  className="w-full p-3.5 rounded-lg border border-input bg-background text-sm"
                />
              </div>
              <div>
                <label className="block font-bold text-muted-foreground uppercase mb-1.5">Primary CTA Label</label>
                <input
                  type="text"
                  required
                  value={landingConfig.primary_cta_label}
                  onChange={(e) => setLandingConfig({ ...landingConfig, primary_cta_label: e.target.value })}
                  className="w-full px-3.5 h-10 rounded-lg border border-input bg-background text-sm"
                />
              </div>
              <div>
                <label className="block font-bold text-muted-foreground uppercase mb-1.5">Secondary CTA Label</label>
                <input
                  type="text"
                  required
                  value={landingConfig.secondary_cta_label}
                  onChange={(e) => setLandingConfig({ ...landingConfig, secondary_cta_label: e.target.value })}
                  className="w-full px-3.5 h-10 rounded-lg border border-input bg-background text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-bold text-muted-foreground uppercase mb-1.5">
                  Key Highlights (comma-separated, up to 3)
                </label>
                <input
                  type="text"
                  value={landingConfig.highlights.join(', ')}
                  onChange={(e) =>
                    setLandingConfig({
                      ...landingConfig,
                      highlights: e.target.value.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 3),
                    })
                  }
                  className="w-full px-3.5 h-10 rounded-lg border border-input bg-background text-sm"
                />
              </div>
            </div>
          </div>

          {/* FAQ Editor */}
          <div className="bg-card rounded-xl border border-border overflow-hidden shadow-sm">
            <div className="p-6 border-b border-border bg-muted/20 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-foreground">Frequently Asked Questions</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Manage FAQ entries displayed on the landing page.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setLandingConfig({
                    ...landingConfig,
                    faqs: [...landingConfig.faqs, { q: '', a: '' }],
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary/10 text-primary text-xs font-bold hover:bg-primary/20"
              >
                <Plus size={14} /> Add FAQ
              </button>
            </div>
            <div className="p-6 space-y-4">
              {landingConfig.faqs.length === 0 ? (
                <p className="text-xs text-muted-foreground">No custom FAQs added yet.</p>
              ) : (
                landingConfig.faqs.map((faq, idx) => (
                  <div key={idx} className="p-4 rounded-xl border border-border bg-muted/15 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-muted-foreground">FAQ #{idx + 1}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setLandingConfig({
                            ...landingConfig,
                            faqs: landingConfig.faqs.filter((_, i) => i !== idx),
                          })
                        }
                        className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="Question..."
                      value={faq.q}
                      onChange={(e) => {
                        const next = [...landingConfig.faqs];
                        next[idx] = { ...next[idx], q: e.target.value };
                        setLandingConfig({ ...landingConfig, faqs: next });
                      }}
                      className="w-full px-3 h-9 rounded-lg border border-input bg-background text-sm font-semibold"
                    />
                    <textarea
                      rows={2}
                      required
                      placeholder="Answer..."
                      value={faq.a}
                      onChange={(e) => {
                        const next = [...landingConfig.faqs];
                        next[idx] = { ...next[idx], a: e.target.value };
                        setLandingConfig({ ...landingConfig, faqs: next });
                      }}
                      className="w-full p-3 rounded-lg border border-input bg-background text-xs"
                    />
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Footer & Contact Details */}
          <div className="bg-card rounded-xl border border-border overflow-hidden shadow-sm">
            <div className="p-6 border-b border-border bg-muted/20">
              <h2 className="text-lg font-bold text-foreground">Footer &amp; Contact Details</h2>
            </div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-bold text-muted-foreground uppercase mb-1.5">Footer Tagline</label>
                <input
                  type="text"
                  value={landingConfig.footer_tagline}
                  onChange={(e) => setLandingConfig({ ...landingConfig, footer_tagline: e.target.value })}
                  className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm"
                />
              </div>
              <div>
                <label className="block font-bold text-muted-foreground uppercase mb-1.5">Contact Email</label>
                <input
                  type="email"
                  value={landingConfig.contact_email}
                  onChange={(e) => setLandingConfig({ ...landingConfig, contact_email: e.target.value })}
                  className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm"
                />
              </div>
              <div>
                <label className="block font-bold text-muted-foreground uppercase mb-1.5">Contact Phone</label>
                <input
                  type="text"
                  value={landingConfig.contact_phone}
                  onChange={(e) => setLandingConfig({ ...landingConfig, contact_phone: e.target.value })}
                  placeholder="+1 ..."
                  className="w-full px-3 h-10 rounded-lg border border-input bg-background text-sm"
                />
              </div>
            </div>
          </div>
        </form>
      ) : (
        <>

      {/* System Branding Card */}
      <div className="bg-card rounded-xl border border-border overflow-hidden shadow-sm">
        <div className="p-6 border-b border-border bg-muted/20">
          <h2 className="text-lg font-bold text-foreground">System Branding</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Manage the official system name, logo, and browser tab icon (favicon) displayed across all pages.
          </p>
        </div>

        <div className="divide-y divide-border">
          {/* 1. System Name */}
          <form onSubmit={handleSaveBranding} className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-1 max-w-xl">
              <div className="flex items-center gap-2">
                <Type size={16} className="text-primary" />
                <label htmlFor="system-name-input" className="text-sm font-bold text-foreground">
                  System Name
                </label>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                The official name of your platform. Updates dynamically across the application layout, headers, sidebar, and page titles.
              </p>
            </div>

            <div className="flex items-center gap-3 w-full lg:w-auto">
              <input
                id="system-name-input"
                type="text"
                value={systemName}
                onChange={(e) => setSystemName(e.target.value)}
                placeholder="e.g. Maaldhis"
                className="flex-1 lg:w-72 px-4 py-2.5 rounded-lg bg-background border border-input text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                required
              />
              <button
                type="submit"
                disabled={savingBranding}
                className="px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2 shrink-0"
              >
                <Save size={16} />
                <span>Save</span>
              </button>
            </div>
          </form>

          {/* 2. System Logo */}
          <div className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-1 max-w-xl">
              <div className="flex items-center gap-2">
                <ImageIcon size={16} className="text-primary" />
                <label className="text-sm font-bold text-foreground">System Logo</label>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Displayed in the main sidebar, mobile header, and authentication screens. Recommended: square or compact logo (PNG, JPG, SVG, or WEBP, max 350KB).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              {/* Preview */}
              <div className="w-20 h-20 rounded-2xl bg-background border border-border flex items-center justify-center overflow-hidden relative shrink-0 shadow-sm">
                {systemLogo ? (
                  <img src={systemLogo} alt={systemName} className="w-full h-full object-contain p-1.5" />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-primary flex items-center justify-center">
                    <Store size={22} className="text-primary-foreground" />
                  </div>
                )}
                {uploadingLogo && (
                  <div className="absolute inset-0 bg-background/80 flex items-center justify-center">
                    <Loader2 size={20} className="animate-spin text-primary" />
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/svg+xml,image/webp"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    disabled={uploadingLogo}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary/10 text-primary text-sm font-semibold hover:bg-primary/20 transition-colors disabled:opacity-50"
                  >
                    <Upload size={16} />
                    <span>{systemLogo ? 'Change Logo' : 'Upload Logo'}</span>
                  </button>
                  {systemLogo && (
                    <button
                      type="button"
                      onClick={handleRemoveLogo}
                      disabled={uploadingLogo}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-destructive/10 text-destructive text-sm font-semibold hover:bg-destructive/20 transition-colors disabled:opacity-50"
                    >
                      <X size={16} />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
                <span className="text-[11px] text-muted-foreground">
                  PNG, JPG, SVG, WEBP · Max 350KB
                </span>
              </div>
            </div>
          </div>

          {/* 3. Web Icon (Favicon) */}
          <div className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-1 max-w-xl">
              <div className="flex items-center gap-2">
                <Globe size={16} className="text-primary" />
                <label className="text-sm font-bold text-foreground">Web Icon (Favicon)</label>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Browser tab icon and bookmark icon rendered across all pages. Recommended: 32×32px or 64×64px (ICO, PNG, or SVG, max 350KB).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              {/* Favicon + Browser Tab Preview */}
              <div className="flex items-center gap-3">
                <div className="w-16 h-16 rounded-2xl bg-background border border-border flex items-center justify-center overflow-hidden relative shrink-0 shadow-sm">
                  {systemFavicon ? (
                    <img src={systemFavicon} alt="Favicon" className="w-9 h-9 object-contain" />
                  ) : (
                    <Globe size={24} className="text-muted-foreground" />
                  )}
                  {uploadingFavicon && (
                    <div className="absolute inset-0 bg-background/80 flex items-center justify-center">
                      <Loader2 size={18} className="animate-spin text-primary" />
                    </div>
                  )}
                </div>

                {/* Live Browser Tab Mock */}
                <div className="hidden sm:flex items-center gap-2 px-3 py-2 rounded-t-lg bg-muted/60 border border-border max-w-[180px] shadow-inner">
                  {systemFavicon ? (
                    <img src={systemFavicon} alt="" className="w-4 h-4 object-contain shrink-0" />
                  ) : (
                    <Globe size={14} className="text-muted-foreground shrink-0" />
                  )}
                  <span className="text-xs font-medium text-foreground truncate">
                    {systemName || 'Maaldhis'}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <input
                  ref={faviconInputRef}
                  type="file"
                  accept="image/x-icon,image/vnd.microsoft.icon,image/png,image/svg+xml,image/jpeg,image/webp,.ico"
                  onChange={handleFaviconUpload}
                  className="hidden"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => faviconInputRef.current?.click()}
                    disabled={uploadingFavicon}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary/10 text-primary text-sm font-semibold hover:bg-primary/20 transition-colors disabled:opacity-50"
                  >
                    <Upload size={16} />
                    <span>{systemFavicon ? 'Change Favicon' : 'Upload Favicon'}</span>
                  </button>
                  {systemFavicon && (
                    <button
                      type="button"
                      onClick={handleRemoveFavicon}
                      disabled={uploadingFavicon}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-destructive/10 text-destructive text-sm font-semibold hover:bg-destructive/20 transition-colors disabled:opacity-50"
                    >
                      <X size={16} />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
                <span className="text-[11px] text-muted-foreground">
                  ICO, PNG, SVG, WEBP · Max 350KB
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Business Models Catalog Sync */}
      <div className="bg-card rounded-xl border border-border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Briefcase size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-foreground">Business Models & Registration Sync</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Add, edit, or toggle business types (Standard Retail, Grocery, Dental, Pharmacy, and custom models) available on New User Registration.
            </p>
          </div>
        </div>
        <Link
          href="/admin/business-models"
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-primary/10 text-primary text-xs font-bold hover:bg-primary/20 transition-colors shrink-0"
        >
          Manage Business Models <ArrowRight size={14} />
        </Link>
      </div>

      {/* Additional System Parameters (if any non-branding settings exist) */}
      {otherSettings.length > 0 && (
        <div className="bg-card rounded-xl border border-border divide-y divide-border overflow-hidden shadow-sm">
          <div className="p-5 bg-muted/20">
            <h3 className="text-sm font-bold text-foreground">Additional System Parameters</h3>
          </div>
          {otherSettings.map((s: any) => (
            <div key={s.id} className="p-5 flex items-center gap-4">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground">{s.setting_key.replace(/_/g, ' ')}</p>
                <p className="text-xs text-muted-foreground">{s.description}</p>
              </div>
              <input
                type="text"
                value={s.setting_key in edited ? edited[s.setting_key] : s.setting_value}
                onChange={(e) => setEdited({ ...edited, [s.setting_key]: e.target.value })}
                className="w-64 px-3 py-2 rounded-lg bg-background border border-input text-foreground text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
              {s.setting_key in edited && (
                <button
                  onClick={() => saveOtherSetting(s.id, s.setting_key)}
                  className="p-2 rounded-lg bg-primary text-primary-foreground hover:opacity-90"
                >
                  <Save size={16} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
        </>
      )}
    </div>
  );
}
