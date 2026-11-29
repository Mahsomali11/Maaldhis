import { useState, useEffect } from 'react';
import { Wifi, WifiOff } from 'lucide-react';

export default function ConnectionStatusBadge() {
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return (
    <span
      title={online ? 'Connected to server — changes sync immediately' : 'Offline mode — actions will queue until reconnected'}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
        online
          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25'
          : 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30'
      }`}
    >
      {online ? <Wifi size={12} /> : <WifiOff size={12} />}
      <span>{online ? 'Online • Synced' : 'Offline • Queued'}</span>
    </span>
  );
}

