import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  MediaItem,
  PersonalMediaState,
  FilterState,
  UserSettings,
  resolveRatingTag,
  CustomList,
} from '../../types/movie';
import { SafeImage } from '../common/SafeImage';
import { resolveStateForMediaItem } from '../../utils/mediaDedup';
import { getImdbRatingPageUrl } from '../../utils/imdbUrl';
import { MoviePoster } from '../common/MoviePoster';
import { StickerEmptyWatchlist } from '../common/ExpressiveStickers';
import { useRegisterBackAction } from '../../contexts/BackNavigationContext';
import { FilterSheet } from './FilterSheet';
import { CURATED_OMDB_RECOMMENDATIONS } from '../../data/curatedCatalog';
import { RandomModal } from './RandomModal';
import {
  SlidersHorizontal,
  Sparkles,
  Bookmark,
  Search,
  X,
  Star,
  Check,
  Share2,
  Trash2,
  Download,
  CheckSquare,
  Copy,
} from 'lucide-react';
import { getNextChangeId, LibraryChangeEntry, RecentChangesPackage } from '../../services/recentChanges';

interface WatchlistViewProps {
  mediaItems: MediaItem[];
  userStates: Record<string, PersonalMediaState>;
  onSelectMedia: (item: MediaItem) => void;
  initialFilterStatus?: string;
  onRemoveFromWatchlist?: (id: string) => void;
  onMarkWatching?: (id: string, item?: MediaItem) => void;
  onMarkWatched?: (id: string, item?: MediaItem) => void;
  onDismissFromWatching?: (id: string) => void;
  onToggleWatchlist?: (id: string, item?: MediaItem) => void;
  onToggleFavorite?: (id: string, item?: MediaItem) => void;
  onNavigateToDiscover?: () => void;
  viewMode?: 'grid' | 'list' | 'cards';
  settings?: UserSettings;
  customLists?: CustomList[];
  onAddItemToList?: (listId: string, mediaId: string, item?: MediaItem) => void;
  onRemoveItemFromList?: (listId: string, mediaId: string) => void;
  onCreateList?: (title: string, description?: string, colorTag?: string) => CustomList | void;
}

const GRID_COLS_CLASS_MAP: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
  6: 'grid-cols-6',
  7: 'grid-cols-7',
  8: 'grid-cols-8',
};

const CARD_SIZE_WIDTH_CLASS_MAP: Record<number, string> = {
  60: 'w-[60%] mx-auto',
  65: 'w-[65%] mx-auto',
  70: 'w-[70%] mx-auto',
  75: 'w-[75%] mx-auto',
  80: 'w-[80%] mx-auto',
  85: 'w-[85%] mx-auto',
  90: 'w-[90%] mx-auto',
  95: 'w-[95%] mx-auto',
  100: 'w-full',
  105: 'w-full',
  110: 'w-full',
  115: 'w-full',
  120: 'w-full',
};

const CONTAINER_MAX_WIDTH_CLASS_MAP: Record<number, string> = {
  105: 'max-w-[1360px]',
  110: 'max-w-[1440px]',
  115: 'max-w-[1560px]',
  120: 'max-w-[1680px]',
};

const GRID_EXPANDED_GAP_CLASS_MAP: Record<number, string> = {
  105: '-mx-1 sm:-mx-2 gap-3 sm:gap-4',
  110: '-mx-2 sm:-mx-3 gap-2.5 sm:gap-3',
  115: '-mx-2.5 sm:-mx-4 gap-2 sm:gap-2.5',
  120: '-mx-3 sm:-mx-5 gap-1.5 sm:gap-2',
};

const DEFAULT_FILTERS: FilterState = {
  type: 'all',
  status: 'watchlist',
  genre: 'all',
  year: 'all',
  minRating: 0,
  sortBy: 'recent',
  searchQuery: '',
};

export const WatchlistView: React.FC<WatchlistViewProps> = React.memo(({
  mediaItems,
  userStates,
  onSelectMedia,
  initialFilterStatus,
  onRemoveFromWatchlist,
  onMarkWatching,
  onMarkWatched,
  onDismissFromWatching,
  onToggleWatchlist,
  onToggleFavorite,
  onNavigateToDiscover,
  viewMode = 'grid',
  settings,
  customLists,
  onAddItemToList,
  onRemoveItemFromList,
  onCreateList,
}) => {
  const [filters, setFilters] = useState<FilterState>({
    ...DEFAULT_FILTERS,
    status: (initialFilterStatus as FilterState['status']) || 'watchlist',
  });

  useEffect(() => {
    if (initialFilterStatus) {
      setFilters(prev => ({
        ...prev,
        status: (initialFilterStatus as FilterState['status']) || 'watchlist',
      }));
    }
  }, [initialFilterStatus]);
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);
  const [randomItem, setRandomItem] = useState<MediaItem | null>(null);
  const [isRandomModalOpen, setIsRandomModalOpen] = useState(false);

  // Batch Selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBatchModeActive, setIsBatchModeActive] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  useRegisterBackAction(isShareModalOpen, () => setIsShareModalOpen(false), 25);

  const rawCardSize = settings?.tweaks?.watchlistCardSize ?? 100;
  const watchlistCardSize = Math.min(120, Math.max(60, Math.round(rawCardSize / 5) * 5));
  const rawCardsPerRow = settings?.tweaks?.watchlistCardsPerRow ?? 0;
  const watchlistCardsPerRow = rawCardsPerRow >= 1 && rawCardsPerRow <= 8 ? Math.round(rawCardsPerRow) : 0;
  const [actionToast, setActionToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string) => {
    setActionToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setActionToast(null), 3200);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const isSelectionModeActive = isBatchModeActive || selectedIds.size > 0;

  const handleToggleItemSelection = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    if (selectedIds.size === filteredItems.length && filteredItems.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredItems.map(i => i.id)));
    }
  };

  const handleLongPressItem = (id: string) => {
    setIsBatchModeActive(true);
    handleToggleItemSelection(id);
  };

  // Helper to create a change package for only selected items
  const createSelectedItemsChangePackage = (
    itemIds: string[],
    mediaItemsList: MediaItem[],
    statesMap: Record<string, PersonalMediaState>
  ): RecentChangesPackage => {
    const changes: LibraryChangeEntry[] = [];
    let currentChangeId = getNextChangeId();
    const itemMap = new Map<string, MediaItem>(mediaItemsList.map(m => [m.id, m]));

    itemIds.forEach((id) => {
      const item = itemMap.get(id);
      if (item) {
        const state = resolveStateForMediaItem(item, statesMap);
        currentChangeId += 1;
        changes.push({
          changeId: currentChangeId,
          timestamp: Date.now(),
          entityId: id,
          operation: 'add',
          data: {
            mediaItem: item,
            state: state || {
              mediaId: id,
              inWatchlist: true,
              isWatched: false,
              isFavorite: false,
              addedAt: new Date().toISOString(),
            },
          },
        });
      }
    });

    return {
      format: 'ehsaan-play-recent-changes',
      version: 1,
      exportedAt: Date.now(),
      fromChangeId: changes[0]?.changeId || currentChangeId,
      toChangeId: changes[changes.length - 1]?.changeId || currentChangeId,
      changeCount: changes.length,
      changes,
    };
  };

  // Download Selected Items as a Change-JSON
  const handleBatchDownloadJSON = () => {
    try {
      const selectedList = Array.from(selectedIds);
      const pkg = createSelectedItemsChangePackage(selectedList, mediaItems, userStates);
      
      const jsonString = JSON.stringify(pkg, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ehsaan-play-watchlist-selection-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setIsShareModalOpen(false);
      setSelectedIds(new Set()); // Clear selection after export
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to export selection.');
    }
  };

  // Share Selected Items via Web Share API
  const handleBatchNativeShare = async () => {
    try {
      const selectedList = Array.from(selectedIds);
      const pkg = createSelectedItemsChangePackage(selectedList, mediaItems, userStates);
      const jsonString = JSON.stringify(pkg, null, 2);

      if (typeof navigator !== 'undefined' && navigator.share) {
        const file = new File([jsonString], `ehsaan-play-shared-changes-${Date.now()}.json`, { type: 'application/json' });
        
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: 'EHSAAN PLAY Watchlist Selection',
            text: `Here are my shared watchlist items from EHSAAN PLAY! (${selectedList.length} titles)`,
          });
        } else {
          await navigator.share({
            title: 'EHSAAN PLAY Watchlist Selection',
            text: jsonString,
          });
        }
        setIsShareModalOpen(false);
        setSelectedIds(new Set()); // Clear selection after share
      } else {
        // Clipboard fallback for browsers without navigator.share
        await navigator.clipboard.writeText(jsonString);
        showToast('Copied Change-JSON payload to clipboard.');
        setIsShareModalOpen(false);
        setSelectedIds(new Set());
      }
    } catch (err) {
      console.error('Sharing failed', err);
    }
  };

  const [copyCodeSuccess, setCopyCodeSuccess] = useState(false);

  // Copy Change JSON code directly to clipboard
  const handleBatchCopyCode = async () => {
    try {
      const selectedList = Array.from(selectedIds);
      const pkg = createSelectedItemsChangePackage(selectedList, mediaItems, userStates);
      const jsonString = JSON.stringify(pkg, null, 2);
      await navigator.clipboard.writeText(jsonString);
      setCopyCodeSuccess(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopyCodeSuccess(false);
        setIsShareModalOpen(false);
        setSelectedIds(new Set());
      }, 1200);
    } catch (err) {
      console.error('Copy code failed', err);
    }
  };

  const handleBatchDelete = () => {
    const count = selectedIds.size;
    if (count === 0) return;
    if (window.confirm(`Are you sure you want to remove these ${count} selected item(s) from your watchlist?`)) {
      if (onRemoveFromWatchlist) {
        const ids = Array.from(selectedIds);
        ids.forEach((id) => {
          try {
            onRemoveFromWatchlist(id);
          } catch (err) {
            console.warn('Batch delete error for item:', id, err);
          }
        });
      }
      setSelectedIds(new Set());
      setIsBatchModeActive(false);
    }
  };

  // Extract all distinct genres across library
  const allGenres = useMemo(() => {
    const set = new Set<string>();
    mediaItems.forEach(item => {
      item.genres.forEach(g => set.add(g));
    });
    return Array.from(set).sort();
  }, [mediaItems]);

  // Precompute state map once in O(N) instead of repeated lookups in filter/sort/map
  const resolvedStateMap = useMemo(() => {
    const map = new Map<string, PersonalMediaState | undefined>();
    for (const item of mediaItems) {
      map.set(item.id, resolveStateForMediaItem(item, userStates));
    }
    return map;
  }, [mediaItems, userStates]);

  // Filter & Sort Logic
  const filteredItems = useMemo(() => {
    const sorted = mediaItems.filter(item => {
      const state = resolvedStateMap.get(item.id);

      // Format filter
      if (filters.type !== 'all' && item.type !== filters.type) return false;

      // Status filter
      if (filters.status === 'watchlist') {
        // Default: items in user's watchlist that are NOT watched
        if (!state?.inWatchlist || state?.isWatched) return false;
      } else if (filters.status === 'watched') {
        if (!state?.isWatched) return false;
      } else if (filters.status === 'unwatched') {
        // Unwatched in user's personal collection: must be saved to watchlist/library and not watched
        if (!state?.inWatchlist || state?.isWatched) return false;
      } else if (filters.status === 'favorites') {
        if (!state?.isFavorite) return false;
      } else if (filters.status === 'in_progress') {
        if (
          !(
            !state?.isWatched &&
            state?.progressPercent !== undefined &&
            state.progressPercent > 0 &&
            state.progressPercent < 100
          )
        ) {
          return false;
        }
      } else if (filters.status === 'all') {
        // All items in user's personal collection/library
        const hasInteraction =
          state &&
          (state.inWatchlist ||
            state.isWatched ||
            state.isFavorite ||
            (state.progressPercent !== undefined && state.progressPercent > 0) ||
            state.personalRating ||
            state.notes);
        if (!hasInteraction) return false;
      }

      // Rating Tier Tag filter
      if (filters.ratingTag && filters.ratingTag !== 'all') {
        const resolvedTag = resolveRatingTag(state);
        if (!resolvedTag || resolvedTag.id !== filters.ratingTag) {
          return false;
        }
      }

      // Genre filter
      if (filters.genre !== 'all' && !item.genres.includes(filters.genre)) {
        return false;
      }

      // Search filter within watchlist
      if (filters.searchQuery.trim()) {
        const query = filters.searchQuery.toLowerCase();
        const matchesTitle = item.title.toLowerCase().includes(query);
        const matchesCast = item.cast.some(c => c.name.toLowerCase().includes(query));
        if (!matchesTitle && !matchesCast) return false;
      }

      return true;
    }).sort((a, b) => {
      const stateA = resolvedStateMap.get(a.id);
      const stateB = resolvedStateMap.get(b.id);

      if (filters.sortBy === 'recent') {
        const timeA = stateA?.addedAt || '';
        const timeB = stateB?.addedAt || '';
        if (timeA !== timeB) {
          return timeB.localeCompare(timeA);
        }
        return 0;
      }
      if (filters.sortBy === 'rating_desc') {
        const ratingA = stateA?.personalRating || (a.imdbRating || 0);
        const ratingB = stateB?.personalRating || (b.imdbRating || 0);
        return ratingB - ratingA;
      }
      if (filters.sortBy === 'rating_asc') {
        const ratingA = stateA?.personalRating || (a.imdbRating || 0);
        const ratingB = stateB?.personalRating || (b.imdbRating || 0);
        return ratingA - ratingB;
      }
      if (filters.sortBy === 'year_desc') return b.year - a.year;
      if (filters.sortBy === 'year_asc') return a.year - b.year;
      if (filters.sortBy === 'title_asc') return a.title.localeCompare(b.title);
      return 0;
    });

    const unique: MediaItem[] = [];
    const seen = new Set<string>();
    for (const item of sorted) {
      const normTitle = (item.title || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      const dedupKey = normTitle ? `${normTitle}_${item.year || ''}` : item.id;
      if (!seen.has(dedupKey)) {
        seen.add(dedupKey);
        unique.push(item);
      }
    }
    return unique;
  }, [mediaItems, resolvedStateMap, filters]);

  // Handle Random Pick (strictly excludes watched titles, falls back to library or curated catalog if filter is empty)
  const handleTriggerRandom = () => {
    const sourceItems =
      filteredItems.length > 0
        ? filteredItems
        : mediaItems.length > 0
        ? mediaItems
        : CURATED_OMDB_RECOMMENDATIONS;
    const unwatched = sourceItems.filter(i => !resolveStateForMediaItem(i, userStates)?.isWatched);
    const targetPool =
      unwatched.length > 0
        ? unwatched
        : CURATED_OMDB_RECOMMENDATIONS.filter(i => !resolveStateForMediaItem(i, userStates)?.isWatched);
    const finalPool = targetPool.length > 0 ? targetPool : sourceItems;
    if (finalPool.length === 0) return;
    const validPool = finalPool.filter(i => Boolean(i.posterUrl && i.posterUrl !== 'N/A' && i.posterUrl.trim() !== ''));
    const pool = validPool.length > 0 ? validPool : finalPool;
    const randomIndex = Math.floor(Math.random() * pool.length);
    setRandomItem(pool[randomIndex]);
    setIsRandomModalOpen(true);
  };

  const hasActiveFilters =
    filters.type !== 'all' ||
    filters.status !== 'watchlist' ||
    filters.genre !== 'all' ||
    (filters.ratingTag && filters.ratingTag !== 'all') ||
    filters.sortBy !== 'recent' ||
    filters.searchQuery.length > 0;

  return (
    <div className={`${CONTAINER_MAX_WIDTH_CLASS_MAP[watchlistCardSize] || 'max-w-7xl'} mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 pb-28 md:pb-16`}>
      {/* Header & Controls Bar */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[var(--text-secondary)]">
            Collection
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[var(--text-primary)] tracking-tight mt-0.5">
            Watchlist & Library
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
            {filteredItems.length} {filteredItems.length === 1 ? 'title' : 'titles'} matching your criteria
          </p>
        </div>

        {/* Quick Toolbar */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* In-view search box */}
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.searchQuery}
              onChange={e => setFilters(prev => ({ ...prev, searchQuery: e.target.value }))}
              placeholder="Filter by title..."
              className="w-full sm:w-48 pl-9 pr-8 py-2 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] border border-[var(--border-subtle)]"
            />
            {filters.searchQuery && (
              <button
                onClick={() => setFilters(prev => ({ ...prev, searchQuery: '' }))}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Batch Selection Action Bar when active */}
          {isSelectionModeActive && (
            <div className="flex items-center gap-2 animate-scale-up flex-wrap">
              {/* Select All / Deselect All Button */}
              <button
                onClick={handleToggleSelectAll}
                className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)] text-xs font-bold transition active:scale-95 shadow-xs"
              >
                <span>{selectedIds.size === filteredItems.length && filteredItems.length > 0 ? 'Deselect All' : 'Select All'}</span>
              </button>

              {/* Delete Button */}
              <button
                onClick={handleBatchDelete}
                disabled={selectedIds.size === 0}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-red-600/90 hover:bg-red-600 text-white disabled:opacity-40 text-xs font-bold transition active:scale-95 shadow-xs"
              >
                <Trash2 className="w-3.5 h-3.5 stroke-[2.2]" />
                <span>Delete ({selectedIds.size})</span>
              </button>

              {/* Share Button */}
              <button
                onClick={() => setIsShareModalOpen(true)}
                disabled={selectedIds.size === 0}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--accent-primary)] text-[var(--bg-primary)] hover:opacity-95 disabled:opacity-40 text-xs font-bold transition active:scale-95 shadow-xs"
              >
                <Share2 className="w-3.5 h-3.5 stroke-[2.2]" />
                <span>Share ({selectedIds.size})</span>
              </button>

              {/* Cancel / Done Selection Button */}
              <button
                onClick={() => {
                  setSelectedIds(new Set());
                  setIsBatchModeActive(false);
                }}
                className="p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--chip-bg)] transition active:scale-95"
                title="Exit batch selection"
              >
                <X className="w-4 h-4" />
              </button>

              {/* Subtle divider */}
              <div className="w-[1px] h-5 bg-[var(--border-subtle)] mx-1 hidden sm:block" />
            </div>
          )}

          {/* Toggle Batch Mode Button - only shown when toggled on in Tweaks section or currently active */}
          {(Boolean(settings?.tweaks?.showBatchSelectButton) || isSelectionModeActive) && (
            <button
              onClick={() => {
                if (isSelectionModeActive) {
                  setIsBatchModeActive(false);
                  setSelectedIds(new Set());
                } else {
                  setIsBatchModeActive(true);
                }
              }}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold transition active:scale-95 shadow-xs border ${
                isSelectionModeActive
                  ? 'bg-[var(--accent-primary)] text-[var(--bg-primary)] border-[var(--accent-primary)]'
                  : 'bg-[var(--chip-bg)] text-[var(--text-primary)] border-[var(--border-subtle)] hover:bg-[var(--border-subtle)]'
              }`}
              title="Toggle Batch Multi-Select Mode"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>{isSelectionModeActive ? 'Done' : 'Batch Select'}</span>
            </button>
          )}

          {/* Random Pick Button (In Secondary Theme Color / IMDb Yellow in Mint) */}
          <button
            type="button"
            onClick={handleTriggerRandom}
            className="random-pick-btn flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent-secondary)] text-[var(--accent-secondary-text)] text-xs font-bold hover:opacity-90 transition active:scale-95 shadow-xs border border-[var(--border-subtle)] cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent-secondary-text)] ui-sparkle-alive" />
            <span>Random Pick</span>
          </button>

          {/* Filter Modal Trigger */}
          <button
            type="button"
            onClick={() => setIsFilterSheetOpen(true)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-black transition shadow-xs ${
              hasActiveFilters
                ? 'bg-[var(--accent-primary)] text-[var(--bg-primary)]'
                : 'bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] hover:opacity-90'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>Filter & Sort</span>
            {hasActiveFilters && (
              <span className="w-2 h-2 rounded-full bg-current ml-0.5" />
            )}
          </button>
        </div>
      </div>

      {/* Active Filter Chips Row */}
      {hasActiveFilters && (
        <div className="flex items-center gap-2 mb-6 flex-wrap text-xs text-[var(--text-secondary)]">
          <span className="font-medium">Active filters:</span>
          {filters.status !== 'watchlist' && (
            <span className="px-2.5 py-1 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] font-medium capitalize">
              {filters.status.replace('_', ' ')}
            </span>
          )}
          {filters.type !== 'all' && (
            <span className="px-2.5 py-1 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] font-medium capitalize">
              {filters.type === 'tv' ? 'TV Series' : 'Movies'}
            </span>
          )}
          {filters.genre !== 'all' && (
            <span className="px-2.5 py-1 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] font-medium">
              {filters.genre}
            </span>
          )}
          {filters.ratingTag && filters.ratingTag !== 'all' && (
            <span className="px-2.5 py-1 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] font-medium capitalize">
              {filters.ratingTag.replace(/_/g, ' ')}
            </span>
          )}
          <button
            onClick={() => setFilters(DEFAULT_FILTERS)}
            className="text-xs text-[var(--accent-primary)] underline hover:opacity-80 ml-1 font-semibold"
          >
            Clear all
          </button>
        </div>
      )}

      {/* Main Grid / List View */}
      {filteredItems.length > 0 ? (
        viewMode === 'list' ? (
          <div className="space-y-3">
            {filteredItems.map(item => {
              const state = resolvedStateMap.get(item.id);
              const rating = state?.personalRating || (item.imdbRating || 0);
              const progress = state?.progressPercent || 0;
              const year = item.releaseDate ? item.releaseDate.split('-')[0] : '';

              return (
                <div
                  key={item.id}
                  onClick={(e) => {
                    if (isSelectionModeActive) {
                      e.stopPropagation();
                      handleToggleItemSelection(item.id);
                    } else {
                      onSelectMedia(item);
                    }
                  }}
                  className={`group p-3.5 sm:p-4 rounded-2xl bg-[var(--bg-surface-card)] hover:shadow-md transition flex items-center gap-4 cursor-pointer text-left select-none border ${
                    selectedIds.has(item.id)
                      ? 'border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)] bg-[var(--accent-primary)]/5'
                      : 'border-[var(--border-subtle)]'
                  }`}
                >
                  {/* Selection Circle in List View */}
                  {isSelectionModeActive && (
                    <div className="mr-1 shrink-0">
                      {selectedIds.has(item.id) ? (
                        <div className="w-5 h-5 rounded-full bg-[var(--accent-primary)] text-[var(--bg-primary)] flex items-center justify-center border border-[var(--bg-primary)] shadow-xs animate-scale-up">
                          <Check className="w-3 h-3 stroke-[3.5]" />
                        </div>
                      ) : (
                        <div className="w-5 h-5 rounded-full border border-[var(--text-secondary)]/50 bg-[var(--chip-bg)]" />
                      )}
                    </div>
                  )}

                  {/* Poster Thumbnail */}
                  <div className="w-16 h-24 sm:w-20 sm:h-28 rounded-xl overflow-hidden bg-[var(--chip-bg)] shrink-0 shadow-2xs">
                    <SafeImage
                      src={item.posterUrl}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                  </div>

                  {/* Details */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-extrabold text-[var(--text-primary)] truncate group-hover:text-[var(--accent-primary)] transition-colors">
                        {item.title}
                      </h3>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[var(--chip-bg)] text-[var(--text-secondary)] shrink-0 uppercase tracking-wider">
                        {item.type === 'tv' ? 'Series' : 'Movie'}
                      </span>
                    </div>

                    <div className="mt-1 flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] flex-wrap">
                      {year && <span>{year}</span>}
                      {year && rating > 0 && <span aria-hidden="true">·</span>}
                      {item.imdbRating && item.imdbRating > 0 ? (
                        <a
                          href={getImdbRatingPageUrl(item)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title={`Open IMDb ratings page (${item.imdbRating.toFixed(1)}/10)`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F5C518] hover:bg-[#E2B616] text-[#121212] text-[11px] font-black leading-none tabular-nums border border-[#DFB00F] shadow-2xs transition active:scale-95"
                        >
                          <Star className="w-3 h-3 fill-[#121212] text-[#121212]" />
                          <span>{item.imdbRating.toFixed(1)}</span>
                        </a>
                      ) : rating > 0 ? (
                        <span className="flex items-center gap-1 font-bold text-[var(--text-primary)]">
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                          <span>{rating.toFixed(1)}</span>
                        </span>
                      ) : null}
                      {item.genres && item.genres.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-[200px] sm:max-w-none">
                            {item.genres.slice(0, 2).join(', ')}
                          </span>
                        </>
                      )}
                    </div>

                    {item.overview && (
                      <p className="mt-1.5 text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed hidden sm:block">
                        {item.overview}
                      </p>
                    )}

                    {/* Status Badge & Progress */}
                    <div className="mt-2.5 flex items-center gap-2">
                      {state?.isWatched && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--bg-card-olive)] text-[var(--text-card-olive)]">
                          <Check className="w-3 h-3 stroke-[2.5]" /> Watched
                        </span>
                      )}
                      {state?.inWatchlist && !state?.isWatched && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-[#F5C518] text-[#121212] border border-[#DFB00F]">
                          <Bookmark className="w-3 h-3 fill-current text-[#121212]" /> Watchlist
                        </span>
                      )}
                      {state && resolveRatingTag(state) && (
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${resolveRatingTag(state)!.activeBgClass} ${resolveRatingTag(state)!.activeBorderClass} ${resolveRatingTag(state)!.colorClass}`}>
                          <span>{resolveRatingTag(state)!.label}</span>
                        </span>
                      )}
                      {progress > 0 && !state?.isWatched && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent-primary)]">
                          {progress}% completed
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div
            className={`grid ${
              watchlistCardsPerRow > 0
                ? GRID_COLS_CLASS_MAP[watchlistCardsPerRow]
                : watchlistCardSize >= 115
                ? 'grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
                : watchlistCardSize >= 105
                ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
                : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'
            } ${
              GRID_EXPANDED_GAP_CLASS_MAP[watchlistCardSize] ||
              ((watchlistCardsPerRow >= 6 || watchlistCardSize <= 75)
                ? 'gap-2.5 sm:gap-3.5'
                : 'gap-4 sm:gap-6')
            }`}
          >
            {filteredItems.map(item => (
              <div
                key={item.id}
                className={`cv-auto ${CARD_SIZE_WIDTH_CLASS_MAP[watchlistCardSize] || 'w-full'}`}
              >
                <MoviePoster
                  item={item}
                  userState={resolvedStateMap.get(item.id)}
                  compact={watchlistCardsPerRow >= 7 && watchlistCardSize <= 70}
                  onClick={() => {
                    if (isSelectionModeActive) {
                      handleToggleItemSelection(item.id);
                    } else {
                      onSelectMedia(item);
                    }
                  }}
                  onRemoveFromWatchlist={onRemoveFromWatchlist}
                  onMarkWatching={onMarkWatching}
                  onMarkWatched={onMarkWatched}
                  onDismissFromWatching={onDismissFromWatching}
                  onToggleWatchlist={onToggleWatchlist}
                  onToggleFavorite={onToggleFavorite}
                  customLists={customLists}
                  onAddItemToList={onAddItemToList}
                  onRemoveItemFromList={onRemoveItemFromList}
                  isSelected={selectedIds.has(item.id)}
                  isSelectionModeActive={isSelectionModeActive}
                  onLongPress={
                    settings?.tweaks?.longPressBatchSelection || isSelectionModeActive
                      ? () => handleLongPressItem(item.id)
                      : undefined
                  }
                />
              </div>
            ))}
          </div>
        )
      ) : (
        /* Material Expressive Empty State */
        <div className="flex flex-col items-center justify-center py-14 sm:py-20 px-4 text-center max-w-sm mx-auto select-none">
          <StickerEmptyWatchlist className="w-56 h-44 sm:w-72 sm:h-56 mb-4" />
          <h3 className="text-xl font-bold text-[var(--text-primary)] tracking-tight">
            Your watchlist is empty.
          </h3>
          <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
            Save movies and TV series you want to watch by tapping the bookmark icon or + on any title.
          </p>
          {onNavigateToDiscover && (
            <button
              onClick={onNavigateToDiscover}
              className="mt-6 px-6 py-2.5 rounded-full bg-[var(--accent-primary)] text-[var(--bg-primary)] text-xs font-bold hover:opacity-90 transition shadow-xs active:scale-95"
            >
              Discover Movies & Shows
            </button>
          )}
        </div>
      )}

      {/* Filter Drawer / Sheet */}
      <FilterSheet
        isOpen={isFilterSheetOpen}
        onClose={() => setIsFilterSheetOpen(false)}
        filters={filters}
        onUpdateFilters={partial => setFilters(prev => ({ ...prev, ...partial }))}
        onResetFilters={() => setFilters(DEFAULT_FILTERS)}
        availableGenres={allGenres}
      />

      {/* Random Pick Modal */}
      <RandomModal
        item={randomItem}
        isOpen={isRandomModalOpen}
        onClose={() => setIsRandomModalOpen(false)}
        onSelectMedia={onSelectMedia}
        onPickAnother={handleTriggerRandom}
        userState={randomItem ? resolveStateForMediaItem(randomItem, userStates) : undefined}
        userStates={userStates}
        candidatePool={filteredItems.length > 0 ? filteredItems : mediaItems}
        customLists={customLists}
        onAddItemToList={onAddItemToList}
        onRemoveItemFromList={onRemoveItemFromList}
        onCreateList={onCreateList}
        onToggleFavorite={onToggleFavorite}
      />

      {/* Custom Themed Share & Export Modal */}
      {isShareModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
            onClick={() => setIsShareModalOpen(false)}
          />

          {/* Modal Container */}
          <div className="relative w-full max-w-md bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] p-6 sm:p-8 shadow-2xl animate-scale-up text-left space-y-6">
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-[var(--accent-primary)]">
                Batch Transfer
              </span>
              <h3 className="text-xl font-black text-[var(--text-primary)] tracking-tight mt-0.5">
                Share Watchlist Items
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                You have selected <strong className="text-[var(--text-primary)] font-extrabold">{selectedIds.size}</strong> item{selectedIds.size !== 1 ? 's' : ''}. How would you like to transfer them?
              </p>
            </div>

            {/* Selection Grid */}
            <div className="grid grid-cols-1 gap-3.5">
              {/* Option 1: Download Change JSON File */}
              <button
                onClick={handleBatchDownloadJSON}
                className="flex items-center gap-4 p-4 rounded-2xl bg-[var(--chip-bg)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)] text-left transition duration-200 active:scale-[0.98] group"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--accent-primary)]/10 text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  <Download className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--text-primary)]">
                    Download Change JSON File ⭐
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                    Download a lightweight file containing only these selected items. Perfect for manual importing.
                  </div>
                </div>
              </button>

              {/* Option 2: Share with Apps */}
              <button
                onClick={handleBatchNativeShare}
                className="flex items-center gap-4 p-4 rounded-2xl bg-[var(--chip-bg)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)] text-left transition duration-200 active:scale-[0.98] group"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--accent-primary)]/10 text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  <Share2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--text-primary)]">
                    Share with Other Apps
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                    Open your device's native sharing menu to send the changes directly via email, chat, or other apps.
                  </div>
                </div>
              </button>

              {/* Option 3: Copy Code */}
              <button
                onClick={handleBatchCopyCode}
                className="flex items-center gap-4 p-4 rounded-2xl bg-[var(--chip-bg)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)] text-left transition duration-200 active:scale-[0.98] group"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--accent-primary)]/10 text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  {copyCodeSuccess ? <Check className="w-5 h-5 text-emerald-500" /> : <Copy className="w-5 h-5" />}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--text-primary)]">
                    {copyCodeSuccess ? '✓ Copied to Clipboard!' : 'Copy Code (JSON Payload)'}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                    Copy the batch transfer JSON payload code to your clipboard. Easily paste into Device Transfer.
                  </div>
                </div>
              </button>
            </div>

            {/* Footer buttons */}
            <div className="flex items-center justify-end pt-2">
              <button
                onClick={() => setIsShareModalOpen(false)}
                className="px-5 py-2.5 rounded-full bg-[var(--chip-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-bold text-xs border border-[var(--border-subtle)] active:scale-95 transition"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {actionToast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-[var(--accent-primary)] text-[var(--bg-primary)] text-xs font-bold shadow-xl flex items-center gap-2 animate-scale-up pointer-events-none">
          <Check className="w-3.5 h-3.5 stroke-[3]" />
          <span>{actionToast}</span>
        </div>
      )}
    </div>
  );
});
