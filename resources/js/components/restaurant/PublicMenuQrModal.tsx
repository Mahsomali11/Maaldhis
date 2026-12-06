import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, QrCode, Copy, Check, Printer, ExternalLink, Globe } from 'lucide-react';
import { csrfFetch } from '@/api';
import { toast } from 'sonner';

interface TableOption {
  id: string;
  table_number: string;
  capacity: number;
}

interface PublicMenuQrModalProps {
  open: boolean;
  onClose: () => void;
  storeName?: string;
}

export default function PublicMenuQrModal({ open, onClose, storeName }: PublicMenuQrModalProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [slug, setSlug] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [tables, setTables] = useState<TableOption[]>([]);
  const [selectedTable, setSelectedTable] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const res = await csrfFetch('/api/restaurant/public-menu-settings');
      if (res.ok) {
        const data = await res.json();
        setEnabled(Boolean(data.public_menu_enabled));
        setSlug(data.public_menu_slug || '');
        setBaseUrl(data.public_menu_url || '');
        setTables(data.tables || []);
      }
    } catch {
      toast.error('Failed to load public menu settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      loadSettings();
    }
  }, [open]);

  const effectiveUrl = selectedTable
    ? `${baseUrl}?table=${encodeURIComponent(selectedTable)}`
    : baseUrl;

  useEffect(() => {
    if (!effectiveUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(effectiveUrl, { width: 320, margin: 2 })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [effectiveUrl]);

  const handleSave = async (nextEnabled?: boolean) => {
    setSaving(true);
    try {
      const res = await csrfFetch('/api/restaurant/public-menu-settings', {
        method: 'POST',
        body: JSON.stringify({
          public_menu_enabled: nextEnabled !== undefined ? nextEnabled : enabled,
          public_menu_slug: slug,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not save public menu settings');
        return;
      }
      setEnabled(Boolean(data.public_menu_enabled));
      setSlug(data.public_menu_slug || '');
      setBaseUrl(data.public_menu_url || '');
      toast.success('Public menu settings saved');
    } catch {
      toast.error('Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = () => {
    if (!effectiveUrl) return;
    navigator.clipboard.writeText(effectiveUrl);
    setCopied(true);
    toast.success('Public menu link copied');
    setTimeout(() => setCopied(false), 1800);
  };

  const handlePrintQr = () => {
    if (!qrDataUrl) return;
    const win = window.open('', '_blank', 'width=480,height=640');
    if (!win) {
      toast.error('Please allow popups to print QR card');
      return;
    }
    const tableHeading = selectedTable ? `Table ${selectedTable}` : 'Scan for Digital Menu';
    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>${storeName || 'Restaurant'} QR Menu</title>
          <style>
            body { font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #fff; }
            .card { border: 2px solid #173C35; border-radius: 18px; padding: 32px; text-align: center; max-width: 340px; }
            h1 { font-size: 20px; margin: 0 0 6px; color: #173C35; }
            p { font-size: 13px; color: #555; margin: 0 0 18px; }
            img { width: 240px; height: 240px; display: block; margin: 0 auto 14px; }
            .badge { display: inline-block; background: #173C35; color: #fff; padding: 6px 14px; border-radius: 999px; font-size: 12px; font-weight: 600; }
            .url { margin-top: 12px; font-size: 11px; color: #666; word-break: break-all; }
          </style>
        </head>
        <body>
          <div class="card">
            <h1>${storeName || 'Our Restaurant'}</h1>
            <p>Point your phone camera to browse our menu</p>
            <img src="${qrDataUrl}" alt="Menu QR" />
            <div class="badge">${tableHeading}</div>
            <div class="url">${effectiveUrl}</div>
          </div>
          <script>window.onload = () => { window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-card border shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-primary" />
            <h2 className="text-base font-bold">Public Digital Menu & QR Code</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {loading ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Loading settings...</div>
          ) : (
            <>
              <div className="flex items-center justify-between rounded-xl border p-3.5 bg-muted/30">
                <div className="flex items-center gap-2.5">
                  <Globe className="h-4 w-4 text-primary" />
                  <div>
                    <div className="text-sm font-semibold">Enable Public Menu Link</div>
                    <div className="text-xs text-muted-foreground">
                      Guests can view your menu at <span className="font-mono">/menu/{slug || '...'}</span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(!enabled)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    enabled
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-muted text-muted-foreground hover:bg-muted/80'
                  }`}
                >
                  {enabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Menu Slug</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                      placeholder="my-restaurant"
                    />
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSave()}
                      className="shrink-0 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
                    >
                      Save
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">QR Target Table (Optional)</label>
                  <select
                    value={selectedTable}
                    onChange={(e) => setSelectedTable(e.target.value)}
                    className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                  >
                    <option value="">General Restaurant Menu</option>
                    {tables.map((t) => (
                      <option key={t.id} value={t.table_number}>
                        Table {t.table_number} ({t.capacity} seats)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {effectiveUrl && (
                <div className="rounded-xl border p-4 flex flex-col sm:flex-row items-center gap-4 bg-white dark:bg-zinc-950">
                  {qrDataUrl ? (
                    <img src={qrDataUrl} alt="Menu QR Code" className="h-36 w-36 rounded-lg border p-1 bg-white shrink-0" />
                  ) : (
                    <div className="h-36 w-36 rounded-lg border flex items-center justify-center text-xs text-muted-foreground">
                      Generating QR...
                    </div>
                  )}
                  <div className="flex-1 min-w-0 space-y-2.5 w-full">
                    <div className="text-xs font-medium text-muted-foreground">Shareable Link</div>
                    <div className="rounded-lg border bg-muted/40 px-2.5 py-2 text-xs font-mono break-all">
                      {effectiveUrl}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleCopy}
                        className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                      >
                        {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                        {copied ? 'Copied' : 'Copy Link'}
                      </button>
                      <button
                        type="button"
                        onClick={handlePrintQr}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                      >
                        <Printer className="h-3.5 w-3.5" /> Print QR Card
                      </button>
                      {enabled && (
                        <a
                          href={effectiveUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Open
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

