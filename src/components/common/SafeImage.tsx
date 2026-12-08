import React, { useState, useEffect, useRef } from 'react';
import { Film } from 'lucide-react';
import { getArtworkDisplaySrc, resolveArtworkUrl } from '../../services/imageStorage';
import { loadUserSettings } from '../../services/storage';
import { useOnlineStatus } from '../../hooks/usePWAInstall';

interface SafeImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  fallbackTitle?: string;
  fallbackSrc?: string;
  containerClassName?: string;
  size?: 'w342' | 'w500' | 'w780' | 'original';
  forceOffline?: boolean;
}

export { resolveArtworkUrl as resolveImageUrl };

// Singleton storage state subscriber to avoid dozens of redundant window listeners and localStorage hits
let singletonStorageOffline: boolean | null = null;
const storageOfflineSubscribers = new Set<(isOffline: boolean) => void>();
let isStorageListenerAttached = false;

function getSingletonStorageOffline(): boolean {
  if (singletonStorageOffline !== null) return singletonStorageOffline;
  try {
    if (typeof window !== 'undefined') {
      const settings = loadUserSettings();
      if (settings?.imageStorageMode) {
        singletonStorageOffline = settings.imageStorageMode === 'offline';
        return singletonStorageOffline;
      }
      const raw = localStorage.getItem('ehsaan_user_settings_v1') || localStorage.getItem('ehsaan_movie_user_settings');
      if (raw) {
        singletonStorageOffline = JSON.parse(raw).imageStorageMode === 'offline';
        return singletonStorageOffline;
      }
    }
  } catch {
    // ignore
  }
  singletonStorageOffline = false;
  return false;
}

function ensureStorageListenerAttached() {
  if (isStorageListenerAttached || typeof window === 'undefined') return;
  isStorageListenerAttached = true;

  const update = () => {
    try {
      const settings = loadUserSettings();
      const newMode = settings?.imageStorageMode === 'offline';
      if (newMode !== singletonStorageOffline) {
        singletonStorageOffline = newMode;
        storageOfflineSubscribers.forEach(cb => cb(newMode));
      }
    } catch {
      // ignore
    }
  };

  window.addEventListener('ehsaan:settings-change', update, { passive: true });
  window.addEventListener('storage', update, { passive: true });
}

export const SafeImage: React.FC<SafeImageProps> = React.memo(({
  src,
  alt,
  fallbackTitle,
  fallbackSrc,
  className = '',
  containerClassName = '',
  style,
  size = 'w500',
  forceOffline = false,
  loading = 'lazy',
  ...props
}) => {
  const isOnline = useOnlineStatus();
  const triedFallbackRef = useRef<boolean>(false);
  const [isStorageOffline, setIsStorageOffline] = useState<boolean>(getSingletonStorageOffline);

  useEffect(() => {
    ensureStorageListenerAttached();
    const handleUpdate = (offline: boolean) => setIsStorageOffline(offline);
    storageOfflineSubscribers.add(handleUpdate);
    return () => {
      storageOfflineSubscribers.delete(handleUpdate);
    };
  }, []);

  const isOffline = forceOffline || !isOnline || isStorageOffline;
  const syncDirectUrl =
    !isOffline && src ? resolveArtworkUrl(src, size) : null;

  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() => syncDirectUrl || null);
  const [hasError, setHasError] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(src));
  const currentReqRef = useRef<string | null>(src || null);

  useEffect(() => {
    let isMounted = true;
    const currentSrc = src;
    currentReqRef.current = currentSrc || null;

    triedFallbackRef.current = false;
    setHasError(false);

    if (!currentSrc) {
      setResolvedSrc(null);
      setIsLoading(false);
      return;
    }

    // Fast synchronous resolution when online (avoids async promise tick + blank frame)
    if (!isOffline) {
      const direct = resolveArtworkUrl(currentSrc, size);
      if (direct) {
        setResolvedSrc(direct);
        return;
      }
    }

    setIsLoading(true);
    getArtworkDisplaySrc(currentSrc, isOffline, size)
      .then(async displayUrl => {
        if (!isMounted || currentReqRef.current !== currentSrc) return;
        if (displayUrl) {
          setResolvedSrc(displayUrl);
          setHasError(false);
          return;
        }
        // Try fallbackSrc from offline cache if primary posterUrl wasn't cached
        if (fallbackSrc && fallbackSrc !== currentSrc) {
          triedFallbackRef.current = true;
          const fallbackDisplayUrl = await getArtworkDisplaySrc(fallbackSrc, isOffline, size);
          if (!isMounted || currentReqRef.current !== currentSrc) return;
          if (fallbackDisplayUrl) {
            setResolvedSrc(fallbackDisplayUrl);
            setHasError(false);
            return;
          }
        }
        setResolvedSrc(null);
        setHasError(true);
        setIsLoading(false);
      })
      .catch(() => {
        if (isMounted && currentReqRef.current === currentSrc) {
          setResolvedSrc(null);
          setHasError(true);
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [src, fallbackSrc, isOffline, size]);

  const handleImageError = () => {
    // 1. If fallbackSrc is available and hasn't been tried yet, resolve it (supporting offline cache too)
    if (fallbackSrc && !triedFallbackRef.current && fallbackSrc !== resolvedSrc) {
      triedFallbackRef.current = true;
      if (!isOffline && fallbackSrc.startsWith('http')) {
        setResolvedSrc(fallbackSrc);
        setIsLoading(false);
        setHasError(false);
        return;
      }
      getArtworkDisplaySrc(fallbackSrc, true, size)
        .then(cachedFallback => {
          if (cachedFallback) {
            setResolvedSrc(cachedFallback);
            setIsLoading(false);
            setHasError(false);
          } else {
            setHasError(true);
            setIsLoading(false);
          }
        })
        .catch(() => {
          setHasError(true);
          setIsLoading(false);
        });
      return;
    }

    // 2. Attempt fallback from offline cache first if not already a blob URL
    if (src && !resolvedSrc?.startsWith('blob:')) {
      getArtworkDisplaySrc(src, true, size)
        .then(cachedBlobUrl => {
          if (cachedBlobUrl) {
            setResolvedSrc(cachedBlobUrl);
            setHasError(false);
            setIsLoading(false);
            return;
          }
          // If online, attempt fallback to original or smaller resolution once
          if (!isOffline && size === 'w500') {
            const fallbackUrl = resolveArtworkUrl(src, 'original');
            if (fallbackUrl && fallbackUrl !== resolvedSrc) {
              setResolvedSrc(fallbackUrl);
              return;
            }
          }
          setHasError(true);
          setIsLoading(false);
        })
        .catch(() => {
          setHasError(true);
          setIsLoading(false);
        });
      return;
    }

    setHasError(true);
    setIsLoading(false);
  };

  const hasCustomBg = /\bbg-/.test(containerClassName);

  if (!resolvedSrc || hasError) {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center ${
          hasCustomBg ? 'text-white/70' : 'bg-[#EAE5D8] text-[#4E562F]'
        } p-3 text-center select-none ${containerClassName}`}
        style={style}
      >
        <Film className="w-8 h-8 opacity-40 mb-1.5 stroke-[1.5]" />
        {fallbackTitle && (
          <span
            className={`text-xs font-bold leading-tight line-clamp-3 opacity-90 px-1 ${
              hasCustomBg ? 'text-white/85' : 'text-[#4E562F]'
            }`}
          >
            {fallbackTitle}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative w-full h-full overflow-hidden ${
        hasCustomBg ? '' : 'bg-[#EAE5D8]'
      } ${containerClassName}`}
      style={style}
    >
      {isLoading && (
        <div
          className={`absolute inset-0 animate-pulse z-0 ${
            hasCustomBg ? 'bg-black/40' : 'bg-[#EAE5D8]'
          }`}
        />
      )}
      <img
        src={resolvedSrc}
        alt={alt || fallbackTitle || 'Media artwork'}
        referrerPolicy="no-referrer"
        loading={loading}
        decoding="async"
        onLoad={() => setIsLoading(false)}
        onError={handleImageError}
        className={`w-full h-full object-cover transition-opacity duration-200 ${
          isLoading ? 'opacity-0' : 'opacity-100'
        } ${className}`}
        {...props}
      />
    </div>
  );
});

SafeImage.displayName = 'SafeImage';
