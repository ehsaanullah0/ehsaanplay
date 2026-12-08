import React, { useState, useEffect } from 'react';
import { useOnlineStatus } from '../../hooks/usePWAInstall';
import { WifiOff, X } from 'lucide-react';

interface OfflineToastProps {
  hidden?: boolean;
}

export const OfflineToast: React.FC<OfflineToastProps> = ({ hidden = false }) => {
  const isOnline = useOnlineStatus();
  const [isDismissed, setIsDismissed] = useState(false);

  // Reset dismissed state whenever connection returns so future offline drops notify the user again
  useEffect(() => {
    if (isOnline) {
      setIsDismissed(false);
    }
  }, [isOnline]);

  if (isOnline || hidden || isDismissed) return null;

  return (
    <aside
      aria-label="Offline Mode Notification"
      className="fixed bottom-20 md:bottom-6 right-4 z-50 flex items-center gap-2.5 pl-4 pr-2.5 py-2.5 rounded-2xl bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] text-xs font-bold shadow-xl border border-[var(--border-subtle)] backdrop-blur-md animate-fade-in select-none"
    >
      <WifiOff className="w-4 h-4 text-[var(--accent-primary)] shrink-0 stroke-[2.2]" />
      <span>Offline Mode · Using local journal</span>
      <button
        type="button"
        onClick={() => setIsDismissed(true)}
        aria-label="Close offline notification"
        title="Dismiss notification"
        className="ml-1 w-6 h-6 rounded-full bg-[var(--bg-primary)]/40 hover:bg-[var(--bg-primary)]/75 text-[var(--text-card-olive)] flex items-center justify-center transition active:scale-90 cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5 stroke-[2.5]" />
      </button>
    </aside>
  );
};



