import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { MediaItem, PersonalMediaState } from '../../types/movie';
import { CURATED_OMDB_RECOMMENDATIONS } from '../../data/curatedCatalog';
import { resolveStateForMediaItem } from '../../utils/mediaDedup';
import { SafeImage } from '../common/SafeImage';
import { useRegisterBackAction } from '../../contexts/BackNavigationContext';
import {
  X,
  Bookmark,
  Heart,
  Check,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  Sparkles,
  Star,
  Info,
  Layers,
  Film,
  Tv,
  Home,
  Compass,
} from 'lucide-react';

export const DAILY_SWIPE_PROMPT_DATE_KEY = 'ehsaan_daily_swipe_prompt_date_v1';
const DAILY_SWIPE_REJECTED_KEY = 'ehsaan_daily_swipe_rejected_v1';
const DAILY_SWIPE_DECK_STATE_KEY = 'ehsaan_daily_swipe_deck_state_v1';

export function getTodayLocalDateKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

type SwipeDirection = 'up' | 'down' | 'left' | 'right';

interface SwipeHistoryEntry {
  item: MediaItem;
  direction: SwipeDirection;
}

interface DailySwipeDeckModalProps {
  isOpen: boolean;
  onClose: () => void;
  mediaItems: MediaItem[];
  userStates: Record<string, PersonalMediaState>;
  onAddToWatchlist: (id: string, item: MediaItem) => void;
  onMarkWatched: (id: string, item?: MediaItem) => void;
  onToggleFavorite: (id: string, item?: MediaItem) => void;
  onSelectMedia: (item: MediaItem) => void;
  onGoToHome?: () => void;
  onGoToRecommendations?: () => void;
}

interface StoredDailyDeckState {
  date: string;
  cardIds: string[];
  currentIndex: number;
  completed: boolean;
}

function loadTodayDeckState(): StoredDailyDeckState | null {
  try {
    const raw = localStorage.getItem(DAILY_SWIPE_DECK_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.date === getTodayLocalDateKey() &&
      Array.isArray(parsed.cardIds) &&
      typeof parsed.currentIndex === 'number'
    ) {
      return {
        date: parsed.date,
        cardIds: parsed.cardIds,
        currentIndex: Math.max(0, parsed.currentIndex),
        completed: Boolean(parsed.completed),
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveTodayDeckState(cardIds: string[], currentIndex: number, completed: boolean): void {
  try {
    localStorage.setItem(
      DAILY_SWIPE_DECK_STATE_KEY,
      JSON.stringify({
        date: getTodayLocalDateKey(),
        cardIds,
        currentIndex,
        completed,
      })
    );
  } catch {
    // ignore storage errors
  }
}

function loadTodayRejectedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(DAILY_SWIPE_REJECTED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (parsed && parsed.date === getTodayLocalDateKey() && Array.isArray(parsed.ids)) {
      return new Set(parsed.ids);
    }
  } catch {
    // ignore storage errors
  }
  return new Set();
}

function saveTodayRejectedIds(ids: Set<string>): void {
  try {
    localStorage.setItem(
      DAILY_SWIPE_REJECTED_KEY,
      JSON.stringify({
        date: getTodayLocalDateKey(),
        ids: Array.from(ids),
      })
    );
  } catch {
    // ignore storage errors
  }
}

export const DailySwipeDeckModal: React.FC<DailySwipeDeckModalProps> = ({
  isOpen,
  onClose,
  mediaItems,
  userStates,
  onAddToWatchlist,
  onMarkWatched,
  onToggleFavorite,
  onSelectMedia,
  onGoToHome,
  onGoToRecommendations,
}) => {
  const [deck, setDeck] = useState<MediaItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [history, setHistory] = useState<SwipeHistoryEntry[]>([]);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [CommitSwipeDir, setCommitSwipeDir] = useState<SwipeDirection | null>(null);
  const [feedbackBadge, setFeedbackBadge] = useState<{ text: string; dir: SwipeDirection } | null>(null);
  const [isDesktopLandscape, setIsDesktopLandscape] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(min-width: 768px), (min-width: 640px) and (orientation: landscape)').matches
      : false
  );

  const dragStartRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const swipeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rejectedIdsRef = useRef<Set<string>>(loadTodayRejectedIds());
  const userStatesRef = useRef(userStates);
  userStatesRef.current = userStates;

  useRegisterBackAction(isOpen, onClose, 45);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px), (min-width: 640px) and (orientation: landscape)');
    const update = () => setIsDesktopLandscape(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    return () => {
      if (swipeTimerRef.current) clearTimeout(swipeTimerRef.current);
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  // Build or restore today's once-a-day deck of titles NOT in the user's watchlist and NOT watched
  const initTodayDeck = useCallback(() => {
    rejectedIdsRef.current = loadTodayRejectedIds();

    const states = userStatesRef.current;
    const curatedByImdb = new Map<string, MediaItem>();
    const curatedByTitle = new Map<string, MediaItem>();
    for (const c of CURATED_OMDB_RECOMMENDATIONS) {
      if (c.imdbId) curatedByImdb.set(c.imdbId.toLowerCase(), c);
      curatedByTitle.set(c.title.toLowerCase().trim(), c);
    }

    const enrichArtwork = (item: MediaItem): MediaItem => {
      if (item.backdropUrl && item.backdropUrl !== 'N/A' && item.backdropUrl.trim() !== '') {
        return item;
      }
      const match =
        (item.imdbId && curatedByImdb.get(item.imdbId.toLowerCase())) ||
        curatedByTitle.get((item.title || '').toLowerCase().trim());
      if (match?.backdropUrl) {
        return {
          ...item,
          backdropUrl: match.backdropUrl,
        };
      }
      return item;
    };

    const combinedSource = [...mediaItems, ...CURATED_OMDB_RECOMMENDATIONS].map(enrichArtwork);
    const byId = new Map<string, MediaItem>();
    for (const item of combinedSource) {
      if (item?.id && !byId.has(item.id)) {
        byId.set(item.id, item);
      }
    }

    // Check if today's deck was already dealt earlier today (once-a-day guarantee)
    const savedState = loadTodayDeckState();
    if (savedState && savedState.cardIds.length > 0) {
      const restoredDeck = savedState.cardIds
        .map(id => byId.get(id))
        .filter((item): item is MediaItem => Boolean(item));

      if (savedState.completed || savedState.currentIndex >= restoredDeck.length) {
        setDeck(restoredDeck);
        setCurrentIndex(restoredDeck.length);
        setHistory([]);
        setDragOffset({ x: 0, y: 0 });
        setCommitSwipeDir(null);
        return;
      }

      if (restoredDeck.length > 0) {
        setDeck(restoredDeck);
        setCurrentIndex(Math.min(savedState.currentIndex, restoredDeck.length));
        setHistory([]);
        setDragOffset({ x: 0, y: 0 });
        setCommitSwipeDir(null);
        return;
      }
    }

    // Generate today's single daily deck
    const seenKeys = new Set<string>();
    const eligible: MediaItem[] = [];

    for (const item of combinedSource) {
      if (!item || !item.title) continue;
      const poster = item.posterUrl || item.fallbackPosterUrl || item.backdropUrl;
      if (!poster || poster === 'N/A' || poster.trim() === '') continue;

      const key = (item.imdbId || item.id || item.title).toLowerCase().trim();
      const titleYearKey = `${item.title.toLowerCase().trim()}::${item.year || ''}`;
      if (seenKeys.has(key) || seenKeys.has(titleYearKey)) continue;

      const st = resolveStateForMediaItem(item, states, mediaItems);
      // Must NOT be in the user's watchlist and NOT already watched
      if (st?.inWatchlist || st?.isWatched) continue;
      if (rejectedIdsRef.current.has(key) || rejectedIdsRef.current.has(item.id)) continue;

      seenKeys.add(key);
      seenKeys.add(titleYearKey);
      eligible.push(item);
    }

    // Shuffle with Fisher-Yates for today's random selection
    const shuffled = [...eligible];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = temp;
    }

    // Prefer banner-backed items toward the front so desktop banner cards shine
    const withBanner = shuffled.filter(m => Boolean(m.backdropUrl && m.backdropUrl.trim() !== ''));
    const withoutBanner = shuffled.filter(m => !m.backdropUrl || m.backdropUrl.trim() === '');
    const selected = [...withBanner, ...withoutBanner].slice(0, 16);

    saveTodayDeckState(
      selected.map(c => c.id),
      0,
      selected.length === 0
    );

    setDeck(selected);
    setCurrentIndex(0);
    setHistory([]);
    setDragOffset({ x: 0, y: 0 });
    setCommitSwipeDir(null);
  }, [mediaItems]);

  // Initialize / restore today's deck whenever modal opens
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      initTodayDeck();
    } else if (!isOpen) {
      wasOpenRef.current = false;
    }
  }, [isOpen, initTodayDeck]);

  const activeCard = deck[currentIndex] || null;
  const remainingCount = Math.max(0, deck.length - currentIndex);

  const dominantDragDirection = useMemo((): { dir: SwipeDirection | null; progress: number } => {
    const { x, y } = dragOffset;
    const absX = Math.abs(x);
    const absY = Math.abs(y);
    const threshold = 78;

    if (absX < 18 && absY < 18) return { dir: null, progress: 0 };

    if (absY >= absX) {
      const dir: SwipeDirection = y < 0 ? 'up' : 'down';
      return { dir, progress: Math.min(1, absY / threshold) };
    } else {
      const dir: SwipeDirection = x > 0 ? 'right' : 'left';
      return { dir, progress: Math.min(1, absX / threshold) };
    }
  }, [dragOffset]);

  const triggerSwipeAction = useCallback(
    (dir: SwipeDirection) => {
      if (!activeCard || CommitSwipeDir !== null) return;

      setCommitSwipeDir(dir);
      setIsDragging(false);

      // Show pill feedback toast
      const feedbackLabels: Record<SwipeDirection, string> = {
        up: `Added "${activeCard.title}" to Watchlist`,
        down: `Skipped "${activeCard.title}"`,
        right: `Favorited "${activeCard.title}"`,
        left: `Marked "${activeCard.title}" as Watched`,
      };
      setFeedbackBadge({ text: feedbackLabels[dir], dir });
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = setTimeout(() => setFeedbackBadge(null), 1800);

      // Execute library state update
      const currentState = resolveStateForMediaItem(activeCard, userStatesRef.current, mediaItems);
      if (dir === 'up') {
        if (!currentState?.inWatchlist) {
          onAddToWatchlist(activeCard.id, activeCard);
        }
      } else if (dir === 'down') {
        const key = (activeCard.imdbId || activeCard.id || activeCard.title).toLowerCase().trim();
        rejectedIdsRef.current.add(key);
        rejectedIdsRef.current.add(activeCard.id);
        saveTodayRejectedIds(rejectedIdsRef.current);
      } else if (dir === 'right') {
        if (!currentState?.isFavorite) {
          onToggleFavorite(activeCard.id, activeCard);
        }
      } else if (dir === 'left') {
        onMarkWatched(activeCard.id, activeCard);
      }

      if (swipeTimerRef.current) clearTimeout(swipeTimerRef.current);
      swipeTimerRef.current = setTimeout(() => {
        setHistory(prev => [...prev, { item: activeCard, direction: dir }]);
        setCurrentIndex(prev => {
          const next = prev + 1;
          saveTodayDeckState(
            deck.map(c => c.id),
            next,
            next >= deck.length
          );
          return next;
        });
        setCommitSwipeDir(null);
        setDragOffset({ x: 0, y: 0 });
      }, 210);
    },
    [activeCard, CommitSwipeDir, deck, mediaItems, onAddToWatchlist, onToggleFavorite, onMarkWatched]
  );

  const handleUndo = useCallback(() => {
    if (history.length === 0 || CommitSwipeDir !== null) return;
    const last = history[history.length - 1];
    setHistory(prev => prev.slice(0, -1));
    setCurrentIndex(prev => {
      const next = Math.max(0, prev - 1);
      saveTodayDeckState(
        deck.map(c => c.id),
        next,
        false
      );
      return next;
    });
    setDragOffset({ x: 0, y: 0 });
    setFeedbackBadge({ text: `Brought back "${last.item.title}"`, dir: 'up' });
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => setFeedbackBadge(null), 1500);
  }, [history, CommitSwipeDir, deck]);

  // Keyboard shortcuts while Daily Swipe Deck is open
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        triggerSwipeAction('up');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        triggerSwipeAction('down');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        triggerSwipeAction('right');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        triggerSwipeAction('left');
      } else if (e.key === 'Backspace' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z')) {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, triggerSwipeAction, handleUndo]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeCard || CommitSwipeDir !== null) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || !isDragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setDragOffset({ x: dx, y: dy });
  };

  const handlePointerEnd = () => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    setIsDragging(false);

    const { x, y } = dragOffset;
    const absX = Math.abs(x);
    const absY = Math.abs(y);
    const threshold = 78;

    if (absY >= absX && absY >= threshold) {
      triggerSwipeAction(y < 0 ? 'up' : 'down');
    } else if (absX > absY && absX >= threshold) {
      triggerSwipeAction(x > 0 ? 'right' : 'left');
    } else {
      setDragOffset({ x: 0, y: 0 });
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  // Compute active card 3D transform during drag or commit animation
  const getTopCardStyle = (): React.CSSProperties => {
    if (CommitSwipeDir === 'up') {
      return {
        transform: 'translate3d(0, -125%, 0) scale3d(0.92, 0.92, 1)',
        opacity: 0,
        transition: 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out',
      };
    }
    if (CommitSwipeDir === 'down') {
      return {
        transform: 'translate3d(0, 125%, 0) scale3d(0.88, 0.88, 1)',
        opacity: 0,
        transition: 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out',
      };
    }
    if (CommitSwipeDir === 'right') {
      return {
        transform: 'translate3d(130%, 16px, 0) rotate(18deg)',
        opacity: 0,
        transition: 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out',
      };
    }
    if (CommitSwipeDir === 'left') {
      return {
        transform: 'translate3d(-130%, 16px, 0) rotate(-18deg)',
        opacity: 0,
        transition: 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out',
      };
    }

    const rotateDeg = (dragOffset.x / 18).toFixed(2);
    return {
      transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) rotate(${rotateDeg}deg)`,
      transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
      touchAction: 'none',
    };
  };

  const visibleStack = deck.slice(currentIndex, currentIndex + 3);

  return createPortal(
    <div
      className="fixed inset-0 z-50 w-full h-[100dvh] flex flex-col bg-[var(--modal-bg)] text-[var(--text-primary)] overflow-hidden animate-window-open select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Daily Card Swipe Discovery"
    >
      {/* Full-Width Edge-to-Edge Top Header */}
      <header className="w-full shrink-0 border-b border-[var(--border-subtle)] bg-[var(--modal-bg)]/95 backdrop-blur-md pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 px-4 sm:px-6">
        <div className="w-full max-w-4xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[var(--accent-secondary)] text-[var(--accent-secondary-text)] flex items-center justify-center shrink-0 shadow-2xs">
              <Layers className="w-4 h-4 stroke-[2.4]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-black uppercase tracking-widest text-[var(--accent-primary)]">
                  Daily Discovery
                </span>
                {remainingCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] text-[10px] font-extrabold tabular-nums border border-[var(--border-subtle)]">
                    {remainingCount} left
                  </span>
                )}
              </div>
              <h3 className="text-base sm:text-lg font-black text-[var(--text-primary)] truncate leading-tight">
                Card Swipe Deck
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              title="Undo last swipe"
              aria-label="Undo last swipe"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[var(--chip-bg)] hover:bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] disabled:opacity-35 flex items-center justify-center border border-[var(--border-subtle)] transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 stroke-[2.2]" />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close swipe window"
              aria-label="Close swipe window"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#DC2626] hover:bg-[#B91C1C] text-white flex items-center justify-center shadow-xs transition cursor-pointer"
            >
              <X className="w-4 h-4 stroke-[2.6]" />
            </button>
          </div>
        </div>
      </header>

      {/* 4-Way Gesture Direction Guide Bar */}
      <div className={`w-full mx-auto shrink-0 px-3.5 sm:px-5 pt-2.5 ${isDesktopLandscape ? 'max-w-2xl' : 'max-w-md'}`}>
        <div className="w-full grid grid-cols-4 gap-1.5 text-[10px] font-extrabold text-center">
          <div className="px-1.5 py-1 rounded-xl bg-[var(--chip-bg)] text-[var(--text-secondary)] flex items-center justify-center gap-1 border border-[var(--border-subtle)]">
            <ArrowUp className="w-3 h-3 text-[var(--accent-primary)] stroke-[2.5] shrink-0" />
            <span className="truncate">Watchlist</span>
          </div>
          <div className="px-1.5 py-1 rounded-xl bg-[var(--chip-bg)] text-[var(--text-secondary)] flex items-center justify-center gap-1 border border-[var(--border-subtle)]">
            <ArrowDown className="w-3 h-3 text-rose-500 stroke-[2.5] shrink-0" />
            <span className="truncate">Reject</span>
          </div>
          <div className="px-1.5 py-1 rounded-xl bg-[var(--chip-bg)] text-[var(--text-secondary)] flex items-center justify-center gap-1 border border-[var(--border-subtle)]">
            <ArrowLeft className="w-3 h-3 text-emerald-500 stroke-[2.5] shrink-0" />
            <span className="truncate">Watched</span>
          </div>
          <div className="px-1.5 py-1 rounded-xl bg-[var(--chip-bg)] text-[var(--text-secondary)] flex items-center justify-center gap-1 border border-[var(--border-subtle)]">
            <ArrowRight className="w-3 h-3 text-amber-500 stroke-[2.5] shrink-0" />
            <span className="truncate">Favorite</span>
          </div>
        </div>
      </div>

      {/* Stacked Card Stage (Landscape banner cards on desktop/landscape screens; full-height vertical cards on mobile portrait) */}
      <div
        className={`relative flex-1 min-h-0 w-full mx-auto px-3.5 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] flex items-center justify-center ${
          isDesktopLandscape ? 'max-w-5xl' : 'max-w-md'
        }`}
      >
        {/* Live Action Feedback Toast Pill (Overlay so card stack never shifts vertically) */}
        {feedbackBadge && (
          <div className="absolute top-5 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1 rounded-full bg-[var(--accent-primary)] text-[var(--bg-primary)] text-[11px] font-black shadow-md animate-scale-up truncate max-w-[90%] pointer-events-none">
            {feedbackBadge.text}
          </div>
        )}

        <div
          className={`relative flex items-center justify-center ${
            isDesktopLandscape
              ? 'w-full max-w-[min(860px,calc((100dvh-210px)*16/9))] aspect-[16/9]'
              : 'w-full h-full max-h-[640px]'
          }`}
        >
          {visibleStack.length > 0 ? (
            visibleStack
              .map((card, stackIdx) => {
                const isTop = stackIdx === 0;
                const dragProgress = dominantDragDirection.progress;
                const behindScale = isTop
                  ? 1
                  : 1 - stackIdx * 0.05 + (stackIdx === 1 ? dragProgress * 0.038 : 0);
                const behindTranslateY = isTop
                  ? 0
                  : stackIdx * 11 - (stackIdx === 1 ? dragProgress * 7 : 0);
                const rating = card.imdbRating || card.tmdbRating || 0;
                const hasDesktopBanner = Boolean(card.backdropUrl && card.backdropUrl.trim() !== '');
                const cardArtworkSrc = isDesktopLandscape
                  ? card.backdropUrl || card.posterUrl || ''
                  : card.posterUrl || card.backdropUrl || '';
                const cardFallbackSrc = isDesktopLandscape
                  ? card.posterUrl || card.fallbackPosterUrl || card.backdropUrl
                  : card.fallbackPosterUrl || card.backdropUrl;

                return (
                  <div
                    key={card.id || card.title}
                    onPointerDown={isTop ? handlePointerDown : undefined}
                    onPointerMove={isTop ? handlePointerMove : undefined}
                    onPointerUp={isTop ? handlePointerEnd : undefined}
                    onPointerCancel={isTop ? handlePointerEnd : undefined}
                    style={
                      isTop
                        ? { ...getTopCardStyle(), zIndex: 30 }
                        : {
                            transform: `translate3d(0, ${behindTranslateY}px, 0) scale3d(${behindScale}, ${behindScale}, 1)`,
                            opacity: stackIdx === 1 ? 0.92 : 0.72,
                            zIndex: 30 - stackIdx * 10,
                            transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
                          }
                    }
                    className={`absolute inset-x-0.5 sm:inset-x-1 top-0 bottom-2.5 rounded-[1.85rem] overflow-hidden bg-[var(--bg-surface-card)] border-2 border-[var(--border-subtle)] shadow-2xl flex flex-col justify-end ${
                      isTop ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
                    }`}
                  >
                    {/* Artwork Layer: Full-bleed Widescreen Banner on Desktop, Portrait Poster on Mobile */}
                    <div className="absolute inset-0 bg-[var(--bg-surface)]">
                      {isDesktopLandscape && !hasDesktopBanner && card.posterUrl ? (
                        <>
                          <SafeImage
                            src={card.posterUrl}
                            fallbackSrc={card.fallbackPosterUrl}
                            alt=""
                            aria-hidden="true"
                            size="w500"
                            className="w-full h-full object-cover blur-2xl scale-110 opacity-45 pointer-events-none"
                          />
                          <SafeImage
                            src={card.posterUrl}
                            fallbackSrc={card.fallbackPosterUrl}
                            alt={card.title}
                            size="w780"
                            className="relative z-[1] w-full h-full object-contain pointer-events-none"
                          />
                        </>
                      ) : (
                        <SafeImage
                          src={cardArtworkSrc}
                          fallbackSrc={cardFallbackSrc}
                          alt={card.title}
                          size={isDesktopLandscape ? 'w780' : 'w500'}
                          className="w-full h-full object-cover pointer-events-none"
                        />
                      )}
                      <div className="absolute inset-0 z-[2] bg-gradient-to-t from-black/95 via-black/45 to-black/15 pointer-events-none" />
                    </div>

                    {/* Top Card Corner Metadata & Info Preview Button */}
                    <div className="absolute top-3.5 sm:top-4 inset-x-3.5 sm:inset-x-5 z-20 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md text-white text-[10px] font-black uppercase tracking-wider border border-white/15">
                        {card.type === 'tv' ? (
                          <Tv className="w-3 h-3 text-[var(--bg-card-olive)]" />
                        ) : (
                          <Film className="w-3 h-3 text-[var(--bg-card-olive)]" />
                        )}
                        <span>{card.type === 'tv' ? 'Series' : 'Movie'}</span>
                        <span>·</span>
                        <span>{card.year || '2025'}</span>
                      </span>

                      <div className="flex items-center gap-1.5">
                        {rating > 0 && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F5C518] text-[#121212] text-[11px] font-black tabular-nums shadow-sm border border-[#DFB00F]">
                            <Star className="w-3 h-3 fill-current" />
                            <span>{rating.toFixed(1)}</span>
                          </span>
                        )}
                        {isTop && (
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              onSelectMedia(card);
                            }}
                            title="Open full title preview"
                            aria-label={`Preview ${card.title}`}
                            className="w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 text-white border border-white/20 backdrop-blur-md flex items-center justify-center transition cursor-pointer"
                          >
                            <Info className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Live Directional Stamp Overlay During Drag */}
                    {isTop && dominantDragDirection.dir && dominantDragDirection.progress > 0.22 && (
                      <div
                        style={{ opacity: Math.min(1, dominantDragDirection.progress * 1.25) }}
                        className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none p-4"
                      >
                        {dominantDragDirection.dir === 'up' && (
                          <div className="px-5 py-2.5 rounded-2xl bg-[var(--accent-primary)] text-[var(--bg-primary)] font-black text-base uppercase tracking-wider shadow-2xl border-2 border-white/30 flex items-center gap-2">
                            <Bookmark className="w-5 h-5 fill-current" />
                            <span>Add to Watchlist ↑</span>
                          </div>
                        )}
                        {dominantDragDirection.dir === 'down' && (
                          <div className="px-5 py-2.5 rounded-2xl bg-rose-600 text-white font-black text-base uppercase tracking-wider shadow-2xl border-2 border-white/30 flex items-center gap-2">
                            <X className="w-5 h-5 stroke-[3]" />
                            <span>Reject ↓</span>
                          </div>
                        )}
                        {dominantDragDirection.dir === 'right' && (
                          <div className="px-5 py-2.5 rounded-2xl bg-[#F5C518] text-[#121212] font-black text-base uppercase tracking-wider shadow-2xl border-2 border-[#DFB00F] flex items-center gap-2 -rotate-6">
                            <Heart className="w-5 h-5 fill-current" />
                            <span>Favorite →</span>
                          </div>
                        )}
                        {dominantDragDirection.dir === 'left' && (
                          <div className="px-5 py-2.5 rounded-2xl bg-emerald-600 text-white font-black text-base uppercase tracking-wider shadow-2xl border-2 border-white/30 flex items-center gap-2 rotate-6">
                            <Check className="w-5 h-5 stroke-[3]" />
                            <span>Watched ←</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Bottom Card Info Content */}
                    <div className={`relative z-10 text-left space-y-2 text-white ${isDesktopLandscape ? 'p-6 lg:p-7 max-w-2xl' : 'p-5 sm:p-6 space-y-2.5'}`}>
                      <h4 className={`font-black leading-tight line-clamp-2 drop-shadow-sm ${isDesktopLandscape ? 'text-2xl lg:text-3xl' : 'text-xl sm:text-2xl'}`}>
                        {card.title}
                      </h4>

                      {card.genres && card.genres.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {card.genres.slice(0, 3).map(g => (
                            <span
                              key={g}
                              className="genre-pill px-2.5 py-0.5 rounded-full bg-white/15 backdrop-blur-xs text-white text-[10px] font-bold border border-white/10"
                            >
                              {g}
                            </span>
                          ))}
                        </div>
                      )}

                      {card.overview && (
                        <p className={`text-white/85 leading-relaxed ${isDesktopLandscape ? 'text-xs sm:text-sm line-clamp-2' : 'text-xs sm:text-[13px] line-clamp-3'}`}>
                          {card.overview}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })
              .reverse()
          ) : (
            /* Once-a-Day Completed State (Prompts to Home & Recommendations Section) */
            <div className="w-full h-full min-h-[280px] overflow-y-auto rounded-[1.85rem] bg-[var(--bg-surface-card)] border border-[var(--border-subtle)] p-6 sm:p-8 flex flex-col items-center justify-center text-center space-y-3.5 shadow-lg">
              <div className="w-14 h-14 rounded-2xl bg-[var(--accent-secondary)] text-[var(--accent-secondary-text)] flex items-center justify-center shadow-xs">
                <Sparkles className="w-7 h-7 stroke-[2.2] ui-sparkle-alive" />
              </div>
              <h4 className="text-lg sm:text-xl font-black text-[var(--text-primary)]">
                Today&apos;s Daily Picks Complete
              </h4>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-sm leading-relaxed">
                Daily recommendations refresh once a day. Want more picks right now? Visit the Recommendations section on Home.
              </p>
              <div className="pt-1 flex flex-col sm:flex-row items-center justify-center gap-2.5 w-full max-w-sm">
                <button
                  type="button"
                  onClick={() => {
                    if (onGoToRecommendations) {
                      onGoToRecommendations();
                    } else {
                      onClose();
                    }
                  }}
                  className="w-full sm:flex-1 px-4 py-3 rounded-2xl bg-[var(--accent-primary)] text-[var(--bg-primary)] text-xs font-black flex items-center justify-center gap-2 shadow-sm hover:opacity-92 active:scale-95 transition cursor-pointer whitespace-nowrap"
                >
                  <Compass className="w-4 h-4 stroke-[2.4]" />
                  <span>Go to Recommendations</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onGoToHome) {
                      onGoToHome();
                    } else {
                      onClose();
                    }
                  }}
                  className="w-full sm:w-auto px-4 py-3 rounded-2xl bg-[var(--chip-bg)] hover:bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] text-xs font-bold border border-[var(--border-subtle)] flex items-center justify-center gap-2 active:scale-95 transition cursor-pointer whitespace-nowrap"
                >
                  <Home className="w-4 h-4 stroke-[2.2]" />
                  <span>Go to Home</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

interface DailySwipePromptCardProps {
  isOpen: boolean;
  onOpenDeck: () => void;
  onSkip: () => void;
}

/**
 * Compact once-a-day bottom-right floating prompt proposing to open the Daily Recommended Cards swipe deck
 */
export const DailySwipePromptCard: React.FC<DailySwipePromptCardProps> = ({
  isOpen,
  onOpenDeck,
  onSkip,
}) => {
  if (!isOpen) return null;

  return (
    <div
      role="region"
      aria-label="Daily Recommended Cards Prompt"
      className="fixed bottom-24 sm:bottom-6 right-3.5 sm:right-6 z-40 w-[290px] sm:w-[325px] rounded-[1.6rem] bg-[var(--bg-surface-card)] text-[var(--text-primary)] border-2 border-[var(--accent-primary)]/30 shadow-2xl p-3.5 sm:p-4 animate-window-open"
    >
      <div className="flex items-start gap-3">
        {/* Mini Animated Stacked Cards Graphic */}
        <div className="relative w-11 h-12 shrink-0 flex items-center justify-center mt-0.5">
          <div className="absolute w-8 h-10 rounded-xl bg-[var(--accent-secondary)] border border-[var(--border-subtle)] rotate-6 translate-x-1 shadow-2xs" />
          <div className="absolute w-8 h-10 rounded-xl bg-[var(--bg-card-yellow)] border border-[var(--border-subtle)] -rotate-6 -translate-x-1 shadow-2xs" />
          <div className="relative w-8 h-10 rounded-xl bg-[var(--accent-primary)] text-[var(--bg-primary)] flex items-center justify-center shadow-sm sticker-float-slow">
            <Sparkles className="w-4 h-4 stroke-[2.4] ui-sparkle-alive" />
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-black uppercase tracking-widest text-[var(--accent-primary)]">
              Daily Picks Ready
            </span>
            <button
              type="button"
              onClick={onSkip}
              aria-label="Skip daily cards for today"
              className="p-1 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--chip-bg)] transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <h4 className="text-sm font-black text-[var(--text-primary)] leading-snug">
            Swipe Today's Fresh Cards
          </h4>
          <p className="text-[11px] text-[var(--text-secondary)] leading-snug mt-0.5">
            Swipe ↑ Watchlist · ↓ Reject · → Favorite · ← Watched
          </p>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenDeck}
          className="flex-1 py-2 px-3 rounded-xl bg-[var(--accent-primary)] text-[var(--bg-primary)] text-xs font-black shadow-xs hover:opacity-92 transition flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Layers className="w-3.5 h-3.5 stroke-[2.4]" />
          <span>Open Swipe Cards</span>
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="py-2 px-3 rounded-xl bg-[var(--chip-bg)] hover:bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-bold border border-[var(--border-subtle)] transition cursor-pointer"
        >
          Skip
        </button>
      </div>
    </div>
  );
};
