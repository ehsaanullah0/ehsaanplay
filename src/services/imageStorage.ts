import { MediaItem, PersonalMediaState, CustomList } from '../types/movie';
import { resolveStateForMediaItem } from '../utils/mediaDedup';

export const ARTWORK_CACHE_NAME = 'ehsaan-movie-offline-images-v1';
const LEGACY_ARTWORK_CACHES = ['ehsaan-movie-artwork-v1', 'media-poster-cache'];

export interface ImageCacheStats {
  count: number;
  bytes: number;
  formattedSize: string;
}

export interface PreCacheResult {
  success: boolean;
  total: number;
  cached: number;
  alreadyCached: number;
  failed: number;
  message: string;
}

export interface CacheCheckResult {
  totalRequired: number;
  cachedCount: number;
  isFullyCached: boolean;
  missingUrls: string[];
}

// In-memory LRU Object URL cache to prevent memory leaks while providing instant offline access
const objectUrlMap = new Map<string, string>();
const MAX_OBJECT_URLS = 300;

/**
 * Extracts a stable filename token from an artwork URL so cache hits succeed
 * even if TMDB size paths (/w342/, /w500/, /w780/, /w1280/, /original/) differ.
 */
function extractArtworkFilenameKey(url: string): string {
  try {
    const u = new URL(url, typeof window !== 'undefined' ? window.location.origin : 'https://localhost');
    if (u.pathname === '/api/image-proxy') {
      const inner = u.searchParams.get('url');
      if (inner) return extractArtworkFilenameKey(inner);
    }
    const lastSeg = u.pathname.split('/').filter(Boolean).pop() || '';
    return lastSeg.split('?')[0].trim();
  } catch {
    const lastSeg = url.split('/').filter(Boolean).pop() || '';
    return lastSeg.split('?')[0].trim();
  }
}

/**
 * Matches a canonical artwork URL in a Cache instance, with fallback to filename matching
 * so different TMDB image size variants or proxied URLs still resolve cleanly offline.
 */
async function findCachedArtworkResponse(cache: Cache, canonicalUrl: string): Promise<Response | undefined> {
  const exact = await cache.match(canonicalUrl, { ignoreSearch: true, ignoreVary: true });
  if (exact) return exact;

  const proxiedUrl = `/api/image-proxy?url=${encodeURIComponent(canonicalUrl)}`;
  const proxiedMatch = await cache.match(proxiedUrl, { ignoreVary: true });
  if (proxiedMatch) return proxiedMatch;

  const filename = extractArtworkFilenameKey(canonicalUrl);
  if (filename && filename.length > 6) {
    const keys = await cache.keys();
    for (const req of keys) {
      if (extractArtworkFilenameKey(req.url) === filename) {
        const matched = await cache.match(req);
        if (matched) return matched;
      }
    }
  }

  return undefined;
}

/**
 * Filters media items to ONLY titles belonging to the user's Watchlist (including watched/watching/favorites)
 * or Custom Lists. Strictly excludes Explore Recommendations, Similar Titles, and un-saved search results.
 */
export function getOfflineLibraryEligibleItems(
  mediaItems: MediaItem[],
  userStates: Record<string, PersonalMediaState>,
  customLists: CustomList[]
): MediaItem[] {
  const customListIds = new Set<string>();
  for (const list of customLists || []) {
    if (Array.isArray(list?.itemIds)) {
      for (const id of list.itemIds) {
        if (id) customListIds.add(String(id).toLowerCase());
      }
    }
  }

  const unique = new Map<string, MediaItem>();

  for (const item of mediaItems || []) {
    if (!item || !item.id) continue;

    const state = resolveStateForMediaItem(item, userStates || {}, mediaItems);
    const isInWatchlistSection = Boolean(
      state?.inWatchlist ||
        state?.isWatched ||
        state?.isFavorite ||
        (state?.progressPercent !== undefined && state.progressPercent > 0) ||
        state?.personalRating !== undefined ||
        (state?.notes && state.notes.trim().length > 0)
    );

    const isInCustomList =
      customListIds.has(item.id.toLowerCase()) ||
      Boolean(item.imdbId && customListIds.has(item.imdbId.toLowerCase())) ||
      Boolean(item.tmdbId && customListIds.has(`tmdb-${item.type || 'movie'}-${item.tmdbId}`));

    if ((isInWatchlistSection || isInCustomList) && !unique.has(item.id)) {
      unique.set(item.id, item);
    }
  }

  return Array.from(unique.values());
}

/**
 * Collects canonical artwork URLs (poster, fallback poster, backdrop) for eligible Watchlist & Custom List items
 */
export function collectEligibleArtworkUrls(items: MediaItem[]): Set<string> {
  const urls = new Set<string>();
  for (const item of items) {
    const poster = resolveArtworkUrl(item.posterUrl, 'w500');
    if (poster) urls.add(poster);
    const fallbackPoster = resolveArtworkUrl(item.fallbackPosterUrl, 'w500');
    if (fallbackPoster) urls.add(fallbackPoster);
    const backdrop = resolveArtworkUrl(item.backdropUrl, 'w780');
    if (backdrop) urls.add(backdrop);
  }
  return urls;
}

/**
 * Normalizes any artwork path or URL to a canonical absolute HTTPS URL
 */
export function resolveArtworkUrl(
  rawPath: string | null | undefined,
  _size: 'w342' | 'w500' | 'w780' | 'original' = 'w500'
): string {
  if (!rawPath || typeof rawPath !== 'string') return '';
  const trimmed = rawPath.trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('data:') || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  if (trimmed.startsWith('/')) {
    return `https://image.tmdb.org/t/p/w500${trimmed}`;
  }

  return trimmed;
}

/**
 * Stores a fetched image blob into CacheStorage under the canonical URL
 */
async function putBlobInArtworkCache(cache: Cache, canonicalUrl: string, blob: Blob): Promise<void> {
  const cacheResponse = new Response(blob, {
    status: 200,
    statusText: 'OK',
    headers: {
      'Content-Type': blob.type || 'image/jpeg',
      'Content-Length': String(blob.size),
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
  await cache.put(canonicalUrl, cacheResponse);
}

/**
 * Fetches an artwork blob using direct CORS first and falling back to `/api/image-proxy`
 * so Amazon/OMDb (`m.media-amazon.com`) and TMDB images are always captured reliably as non-opaque blobs.
 */
async function fetchArtworkBlobWithProxyFallback(canonicalUrl: string, timeoutMs = 12000): Promise<Blob | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return null;
  }

  const tryFetchBlob = async (targetUrl: string): Promise<Blob | null> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(targetUrl, {
        signal: controller.signal,
        credentials: 'omit',
      });
      clearTimeout(timeoutId);
      if (res.ok && res.status === 200) {
        const blob = await res.blob();
        if (blob && blob.size > 200) {
          return blob;
        }
      }
    } catch {
      clearTimeout(timeoutId);
    }
    return null;
  };

  // For Amazon/IMDb URLs that frequently lack CORS headers on direct fetch(), try proxy first or fallback immediately
  const isAmazonHost =
    canonicalUrl.includes('media-amazon.com') || canonicalUrl.includes('media-imdb.com');

  if (!isAmazonHost) {
    const directBlob = await tryFetchBlob(canonicalUrl);
    if (directBlob) return directBlob;
  }

  const proxyUrl = `/api/image-proxy?url=${encodeURIComponent(canonicalUrl)}`;
  const proxiedBlob = await tryFetchBlob(proxyUrl);
  if (proxiedBlob) return proxiedBlob;

  if (isAmazonHost) {
    return await tryFetchBlob(canonicalUrl);
  }

  return null;
}

/**
 * Stores a cached blob in the in-memory Object URL LRU map
 */
function rememberObjectUrl(canonicalUrl: string, blob: Blob): string {
  const existing = objectUrlMap.get(canonicalUrl);
  if (existing) return existing;

  const objectUrl = URL.createObjectURL(blob);
  if (objectUrlMap.size >= MAX_OBJECT_URLS) {
    const oldestKey = objectUrlMap.keys().next().value;
    if (oldestKey) {
      const oldUrl = objectUrlMap.get(oldestKey);
      if (oldUrl) {
        try {
          URL.revokeObjectURL(oldUrl);
        } catch {
          // ignore
        }
      }
      objectUrlMap.delete(oldestKey);
    }
  }
  objectUrlMap.set(canonicalUrl, objectUrl);
  return objectUrl;
}

/**
 * Centralized Artwork Resolver
 * - Checks in-memory Object URL cache first
 * - Looks up CacheStorage (`ehsaan-movie-offline-images-v1`) when in Offline mode or disconnected
 * - If `isOfflineMode` is enabled while the device is online and an image wasn't cached yet,
 *   fetches it on-the-fly, caches it into `ARTWORK_CACHE_NAME`, and returns it so Watchlist cards never appear blank.
 */
export async function getArtworkDisplaySrc(
  rawPath: string | null | undefined,
  isOfflineMode: boolean,
  size: 'w342' | 'w500' | 'w780' | 'original' = 'w500'
): Promise<string | null> {
  const canonicalUrl = resolveArtworkUrl(rawPath, size);
  if (!canonicalUrl) return null;

  if (objectUrlMap.has(canonicalUrl)) {
    return objectUrlMap.get(canonicalUrl)!;
  }

  const isBrowserOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  const shouldUseLocalCache = isOfflineMode || !isBrowserOnline;

  // Fast path: When in Online Cloud Stream mode and browser is online, stream directly
  if (!shouldUseLocalCache) {
    return canonicalUrl;
  }

  // 1. Lookup in CacheStorage for pre-cached offline artwork
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cacheNames = [ARTWORK_CACHE_NAME, ...LEGACY_ARTWORK_CACHES];
      for (const cName of cacheNames) {
        const cache = await caches.open(cName);
        const match = await findCachedArtworkResponse(cache, canonicalUrl);

        if (match) {
          const blob = await match.blob();
          if (blob && blob.size > 0) {
            return rememberObjectUrl(canonicalUrl, blob);
          }
        }
      }

      // 2. When connected to the internet, stream any uncached artwork (such as recommendations,
      // similar titles, or newly added items not yet pre-cached) directly from the cloud
      // WITHOUT writing non-Watchlist/non-Custom-List images into ARTWORK_CACHE_NAME.
      if (isBrowserOnline) {
        return canonicalUrl;
      }
    } catch (err) {
      console.warn('Cache API lookup failed for artwork:', err);
      if (isBrowserOnline) {
        return canonicalUrl;
      }
    }
  }

  return isBrowserOnline ? canonicalUrl : null;
}

/**
 * Storage metrics for the artwork cache
 */
export async function getImageCacheStats(): Promise<ImageCacheStats> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return { count: 0, bytes: 0, formattedSize: '0 KB' };
  }

  try {
    const cache = await caches.open(ARTWORK_CACHE_NAME);
    const keys = await cache.keys();
    let totalBytes = 0;

    for (const req of keys) {
      const res = await cache.match(req);
      if (res) {
        const blob = await res.blob();
        totalBytes += blob.size;
      }
    }

    let formattedSize = '0 KB';
    if (totalBytes > 1024 * 1024 * 1024) {
      formattedSize = `${(totalBytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    } else if (totalBytes > 1024 * 1024) {
      formattedSize = `${(totalBytes / (1024 * 1024)).toFixed(1)} MB`;
    } else if (totalBytes > 0) {
      formattedSize = `${Math.round(totalBytes / 1024)} KB`;
    }

    return {
      count: keys.length,
      bytes: totalBytes,
      formattedSize,
    };
  } catch {
    return { count: 0, bytes: 0, formattedSize: '0 KB' };
  }
}

/**
 * Check whether all required artwork for Watchlist & Custom Lists is cached before switching offline
 */
export async function checkLibraryCacheStatus(items: MediaItem[]): Promise<CacheCheckResult> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return { totalRequired: 0, cachedCount: 0, isFullyCached: false, missingUrls: [] };
  }

  try {
    const cache = await caches.open(ARTWORK_CACHE_NAME);
    const requiredUrls = collectEligibleArtworkUrls(items);

    const missingUrls: string[] = [];
    let cachedCount = 0;

    for (const url of requiredUrls) {
      const match = await findCachedArtworkResponse(cache, url);
      if (match) {
        cachedCount++;
      } else {
        missingUrls.push(url);
      }
    }

    return {
      totalRequired: requiredUrls.size,
      cachedCount,
      isFullyCached: missingUrls.length === 0,
      missingUrls,
    };
  } catch {
    return { totalRequired: 0, cachedCount: 0, isFullyCached: false, missingUrls: [] };
  }
}

/**
 * Pre-cache system: stores artwork strictly for Watchlist and Custom Lists titles,
 * and prunes any cached artwork belonging to recommendations or similar titles.
 */
export async function preCacheLibraryImages(
  items: MediaItem[],
  onProgress?: (done: number, total: number, cached: number, failed: number) => void
): Promise<PreCacheResult> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return {
      success: false,
      total: 0,
      cached: 0,
      alreadyCached: 0,
      failed: 0,
      message: 'Cache API is not supported in this browser.',
    };
  }

  try {
    const cache = await caches.open(ARTWORK_CACHE_NAME);
    const urlSet = collectEligibleArtworkUrls(items);
    const eligibleFilenames = new Set<string>();
    for (const u of urlSet) {
      const fn = extractArtworkFilenameKey(u);
      if (fn) eligibleFilenames.add(fn);
    }

    // Prune any cached entries that do not belong to Watchlist or Custom Lists
    const existingKeys = await cache.keys();
    for (const req of existingKeys) {
      const reqFn = extractArtworkFilenameKey(req.url);
      const isAllowed = urlSet.has(req.url) || (reqFn && eligibleFilenames.has(reqFn));
      if (!isAllowed) {
        await cache.delete(req);
        const oldObjUrl = objectUrlMap.get(req.url);
        if (oldObjUrl) {
          try {
            URL.revokeObjectURL(oldUrlOrEmpty(oldObjUrl));
          } catch {
            // ignore
          }
          objectUrlMap.delete(req.url);
        }
      }
    }

    const allUrls = Array.from(urlSet);
    if (allUrls.length === 0) {
      return {
        success: true,
        total: 0,
        cached: 0,
        alreadyCached: 0,
        failed: 0,
        message: 'No Watchlist or Custom List artwork URLs found to cache.',
      };
    }

    const urlsToFetch: string[] = [];
    let alreadyCachedCount = 0;

    for (const url of allUrls) {
      const exists = await findCachedArtworkResponse(cache, url);
      if (exists) {
        alreadyCachedCount++;
      } else {
        urlsToFetch.push(url);
      }
    }

    let completed = alreadyCachedCount;
    let newlyCached = 0;
    let failedCount = 0;

    if (onProgress) {
      onProgress(completed, allUrls.length, newlyCached, failedCount);
    }

    const CONCURRENCY = 5;
    const queue = [...urlsToFetch];

    const worker = async () => {
      while (queue.length > 0) {
        const url = queue.shift();
        if (!url) break;

        try {
          const blob = await fetchArtworkBlobWithProxyFallback(url, 12000);
          if (blob && blob.size > 200) {
            await putBlobInArtworkCache(cache, url, blob);
            newlyCached++;
          } else {
            failedCount++;
          }
        } catch {
          failedCount++;
        } finally {
          completed++;
          if (onProgress) {
            onProgress(completed, allUrls.length, newlyCached, failedCount);
          }
        }
      }
    };

    const workers = Array.from({ length: Math.min(CONCURRENCY, urlsToFetch.length) }, () => worker());
    await Promise.all(workers);

    return {
      success: true,
      total: allUrls.length,
      cached: newlyCached,
      alreadyCached: alreadyCachedCount,
      failed: failedCount,
      message: `Watchlist & Custom Lists artwork cached (${newlyCached + alreadyCachedCount} of ${allUrls.length} files stored offline).`,
    };
  } catch (err) {
    return {
      success: false,
      total: 0,
      cached: 0,
      alreadyCached: 0,
      failed: 0,
      message: err instanceof Error ? err.message : 'Unknown cache error occurred.',
    };
  }
}

function oldUrlOrEmpty(u?: string): string {
  return u || '';
}

/**
 * Clears artwork storage
 */
export async function clearImageCache(): Promise<void> {
  for (const url of objectUrlMap.values()) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
  objectUrlMap.clear();

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      await caches.delete(ARTWORK_CACHE_NAME);
      for (const legacy of LEGACY_ARTWORK_CACHES) {
        await caches.delete(legacy);
      }
    } catch (err) {
      console.error('Failed to clear artwork cache:', err);
    }
  }
}
