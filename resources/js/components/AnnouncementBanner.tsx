import { useEffect, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { AlertTriangle, Info, Wrench, X, ExternalLink, Calendar, Clock } from 'lucide-react';

interface AnnouncementItem {
  id: string;
  title: string;
  message: string;
  image_url?: string | null;
  severity: 'info' | 'warning' | 'maintenance';
  starts_at?: string | null;
  ends_at?: string | null;
  duration_label?: string | null;
  created_at?: string;
}

function formatScheduleDate(val?: string | null): string {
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

function getScheduleSummary(item: AnnouncementItem): string | null {
  const parts: string[] = [];
  if (item.starts_at) {
    parts.push(`Starts ${formatScheduleDate(item.starts_at)}`);
  }
  if (item.duration_label) {
    parts.push(`Duration: ${item.duration_label}`);
  }
  if (item.ends_at) {
    parts.push(`Ends ${formatScheduleDate(item.ends_at)}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

export default function AnnouncementBanner() {
  const { currentStore, user } = useApp();
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<AnnouncementItem | null>(null);

  const bannerStorageKey = `maaldhis_dismissed_announcements_${user?.id || 'anon'}_${currentStore?.id || 'global'}`;
  const getPopupDismissedKey = (id: string) =>
    `maaldhis_dismissed_announcement_${id}_${user?.id || 'anon'}_${currentStore?.id || 'global'}`;

  const [dismissed, setDismissed] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(bannerStorageKey) || '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      setDismissed(JSON.parse(localStorage.getItem(bannerStorageKey) || '[]'));
    } catch {
      setDismissed([]);
    }
  }, [bannerStorageKey]);

  useEffect(() => {
    const bType = currentStore?.business_type || '';
    fetch(`/api/announcements/active?business_type=${encodeURIComponent(bType)}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (!Array.isArray(data)) return;
        setItems(data);

        let currentDismissed: string[] = [];
        try {
          currentDismissed = JSON.parse(localStorage.getItem(bannerStorageKey) || '[]');
        } catch {
          currentDismissed = [];
        }

        // Auto-open login popup once per announcement per user/store; never re-open automatically once closed/dismissed
        const firstUnseen = data.find((item: AnnouncementItem) => {
          if (currentDismissed.includes(item.id)) return false;
          try {
            return !localStorage.getItem(getPopupDismissedKey(item.id));
          } catch {
            return true;
          }
        });

        if (firstUnseen) {
          setSelectedAnnouncement(firstUnseen);
        }
      })
      .catch(() => {});
  }, [currentStore?.business_type, currentStore?.id, user?.id, bannerStorageKey]);

  const markPopupDismissed = (id: string) => {
    try {
      localStorage.setItem(getPopupDismissedKey(id), '1');
    } catch {
      // ignore
    }
  };

  const closePopup = () => {
    if (selectedAnnouncement) {
      markPopupDismissed(selectedAnnouncement.id);
    }
    setSelectedAnnouncement(null);
  };

  const visible = items.filter((i) => !dismissed.includes(i.id));

  const dismissBanner = (id: string) => {
    markPopupDismissed(id);
    const next = Array.from(new Set([...dismissed, id]));
    setDismissed(next);
    if (selectedAnnouncement?.id === id) {
      setSelectedAnnouncement(null);
    }
    try {
      localStorage.setItem(bannerStorageKey, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  if (visible.length === 0 && !selectedAnnouncement) return null;

  return (
    <>
      {visible.length > 0 && (
        <div className="space-y-2 mb-6 print:hidden">
          {visible.map((a) => {
            const style =
              a.severity === 'maintenance'
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/15'
                : a.severity === 'warning'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/15'
                  : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-700 dark:text-cyan-400 hover:bg-cyan-500/15';
            const Icon = a.severity === 'maintenance' ? Wrench : a.severity === 'warning' ? AlertTriangle : Info;
            return (
              <div
                key={a.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedAnnouncement(a)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedAnnouncement(a);
                  }
                }}
                className={`rounded-xl border px-4 py-3 flex items-start justify-between gap-3 text-xs cursor-pointer transition-colors ${style}`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  {a.image_url ? (
                    <img
                      src={a.image_url}
                      alt={a.title}
                      className="w-9 h-9 rounded-lg object-cover border border-current/20 shrink-0"
                    />
                  ) : (
                    <Icon size={16} className="shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <strong className="font-bold flex items-center gap-1.5">
                      <span>{a.title}</span>
                      <ExternalLink size={11} className="opacity-70" />
                    </strong>
                    <span className="opacity-90 line-clamp-2">{a.message}</span>
                    {getScheduleSummary(a) && (
                      <span className="mt-1 inline-flex items-center gap-1 text-[11px] opacity-80 font-medium">
                        <Clock size={11} className="shrink-0" />
                        <span>{getScheduleSummary(a)}</span>
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    dismissBanner(a.id);
                  }}
                  className="p-1 rounded hover:bg-black/10 shrink-0"
                  title="Dismiss"
                >
                  <X size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Announcement Popup Modal (Post-Login & Banner Click) */}
      {selectedAnnouncement && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150 print:hidden"
          onClick={closePopup}
        >
          <div
            className="bg-card text-foreground border border-border rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {selectedAnnouncement.image_url && (
              <div className="w-full max-h-64 overflow-hidden bg-muted border-b border-border">
                <img
                  src={selectedAnnouncement.image_url}
                  alt={selectedAnnouncement.title}
                  className="w-full h-full max-h-64 object-cover"
                />
              </div>
            )}

            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      selectedAnnouncement.severity === 'maintenance'
                        ? 'bg-rose-500/15 text-rose-500'
                        : selectedAnnouncement.severity === 'warning'
                          ? 'bg-amber-500/15 text-amber-500'
                          : 'bg-cyan-500/15 text-cyan-500'
                    }`}
                  >
                    {selectedAnnouncement.severity}
                  </span>
                  <h3 className="text-lg font-bold text-foreground">{selectedAnnouncement.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={closePopup}
                  className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"
                  title="Close"
                >
                  <X size={16} />
                </button>
              </div>

              <p className="text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed">
                {selectedAnnouncement.message}
              </p>

              {(selectedAnnouncement.starts_at || selectedAnnouncement.ends_at || selectedAnnouncement.duration_label) && (
                <div className="rounded-xl bg-muted/40 border border-border px-3.5 py-2.5 text-xs space-y-1">
                  <div className="flex items-center gap-1.5 text-foreground font-semibold">
                    <Calendar size={13} className="text-primary shrink-0" />
                    <span>
                      When it runs:{' '}
                      {selectedAnnouncement.starts_at
                        ? formatScheduleDate(selectedAnnouncement.starts_at)
                        : 'Active Immediately'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <Clock size={13} className="shrink-0" />
                    <span>
                      How long:{' '}
                      {selectedAnnouncement.duration_label ||
                        (selectedAnnouncement.ends_at
                          ? `Until ${formatScheduleDate(selectedAnnouncement.ends_at)}`
                          : 'Ongoing')}
                      {selectedAnnouncement.duration_label && selectedAnnouncement.ends_at
                        ? ` (Ends ${formatScheduleDate(selectedAnnouncement.ends_at)})`
                        : ''}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={closePopup}
                  className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:opacity-90"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
