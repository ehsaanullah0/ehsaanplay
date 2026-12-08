import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { recheckOnlineStatus } from '../../hooks/usePWAInstall';
import { StickerOfflineCinema } from '../common/ExpressiveStickers';

interface OfflineScreenProps {
  isOpen: boolean;
}

export const OfflineScreen: React.FC<OfflineScreenProps> = ({ isOpen }) => {
  const [isChecking, setIsChecking] = useState(false);
  const [stillOfflineHint, setStillOfflineHint] = useState(false);
  const checkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setIsChecking(false);
      setStillOfflineHint(false);
      if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    };
  }, []);

  if (!isOpen) return null;

  const handleTryAgain = () => {
    if (isChecking) return;
    setIsChecking(true);
    setStillOfflineHint(false);

    if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);

    checkTimerRef.current = setTimeout(() => {
      const online = recheckOnlineStatus();
      setIsChecking(false);
      if (!online) {
        setStillOfflineHint(true);
        hintTimerRef.current = setTimeout(() => {
          setStillOfflineHint(false);
        }, 3200);
      }
    }, 450);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="offline-screen-title"
      className="fixed inset-0 z-[200] w-full h-[100dvh] bg-[var(--bg-primary)] text-[var(--text-primary)] flex flex-col items-center justify-center p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] select-none animate-fade-in transition-colors duration-200"
    >
      <div className="w-full max-w-md mx-auto flex flex-col items-center text-center">
        {/* Expressive Animated Theme-Synced Sticker */}
        <div className="relative flex items-center justify-center mb-2">
          <StickerOfflineCinema className="w-68 h-56 sm:w-84 sm:h-68" />
        </div>

        {/* Brand & Connection Context Line */}
        <div className="inline-flex items-center gap-2 text-xs font-extrabold tracking-wider uppercase text-[var(--text-secondary)] mb-2">
          <WifiOff className="w-3.5 h-3.5 text-[var(--accent-primary)] stroke-[2.5]" />
          <span>EHSAAN PLAY</span>
          <span aria-hidden="true">·</span>
          <span>Cloud Artwork</span>
        </div>

        {/* Heading */}
        <h1
          id="offline-screen-title"
          className="text-3xl sm:text-4xl font-extrabold text-[var(--text-primary)] tracking-tight leading-tight"
        >
          You&rsquo;re Offline
        </h1>

        {/* Subtitle */}
        <p className="mt-3 text-sm sm:text-base text-[var(--text-secondary)] font-medium leading-relaxed max-w-xs sm:max-w-sm px-2">
          EHSAAN PLAY needs an internet connection to stream cloud posters and film details. Check your network and refresh to continue.
        </p>

        {/* Big Tactile Theme-Synced Refresh Button */}
        <div className="w-full max-w-[290px] sm:max-w-[330px] mt-7">
          <button
            type="button"
            onClick={handleTryAgain}
            disabled={isChecking}
            className="w-full min-h-[56px] sm:min-h-[62px] px-8 py-4 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] active:scale-[0.97] text-[var(--bg-primary)] font-extrabold text-base sm:text-lg tracking-wide shadow-lg transition-all duration-200 cursor-pointer disabled:opacity-80 inline-flex items-center justify-center gap-3"
          >
            <RefreshCw
              className={`w-5 h-5 sm:w-6 sm:h-6 stroke-[2.6] shrink-0 transition-transform ${
                isChecking ? 'animate-spin' : ''
              }`}
            />
            <span>{isChecking ? 'Refreshing...' : 'Refresh Connection'}</span>
          </button>
        </div>

        {/* Feedback if user taps Refresh while still offline */}
        <div className="h-8 mt-3.5 flex items-center justify-center">
          {stillOfflineHint && (
            <span className="text-xs font-bold text-[var(--text-secondary)] animate-fade-in">
              Still offline &mdash; check your Wi-Fi or mobile data
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

