import React, { useRef, useState, useEffect, useCallback } from 'react';
import { MediaItem, PersonalMediaState, CustomList } from '../../types/movie';
import { resolveStateForMediaItem } from '../../utils/mediaDedup';
import { MoviePoster } from '../common/MoviePoster';
import { StickerOnlineOnlyRecommendations } from '../common/ExpressiveStickers';
import { useOnlineStatus } from '../../hooks/usePWAInstall';
import { ChevronLeft, ChevronRight, Maximize2, Sparkles, WifiOff } from 'lucide-react';

interface RankingRailProps {
  title: string;
  subtitle?: string;
  items: MediaItem[];
  userStates: Record<string, PersonalMediaState>;
  onSelectMedia: (item: MediaItem) => void;
  showRankingNumbers?: boolean;
  onRemoveFromWatchlist?: (id: string) => void;
  onMarkWatching?: (id: string, item?: MediaItem) => void;
  onMarkWatched?: (id: string, item?: MediaItem) => void;
  onDismissFromWatching?: (id: string) => void;
  onToggleWatchlist?: (id: string, item?: MediaItem) => void;
  onToggleFavorite?: (id: string, item?: MediaItem) => void;
  onAddMediaToLibrary?: (item: MediaItem) => void;
  customLists?: CustomList[];
  onAddItemToList?: (listId: string, mediaId: string, item?: MediaItem) => void;
  onRemoveItemFromList?: (listId: string, mediaId: string) => void;
  onExpand?: () => void;
  expandTooltip?: string;
  onRandomPick?: (items: MediaItem[]) => void;
  layout?: 'horizontal' | 'vertical';
  isOnlineOnlyRail?: boolean;
  imageStorageMode?: 'online' | 'offline';
}

export const RankingRail: React.FC<RankingRailProps> = React.memo(({
  title,
  subtitle,
  items,
  userStates,
  onSelectMedia,
  showRankingNumbers = true,
  onRemoveFromWatchlist,
  onMarkWatching,
  onMarkWatched,
  onDismissFromWatching,
  onToggleWatchlist,
  onToggleFavorite,
  onAddMediaToLibrary,
  customLists,
  onAddItemToList,
  onRemoveItemFromList,
  onExpand,
  expandTooltip,
  onRandomPick,
  layout = 'horizontal',
  isOnlineOnlyRail = false,
}) => {
  const isOnline = useOnlineStatus();
  const isOfflineRestricted = isOnlineOnlyRail && !isOnline;
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isAtEnd, setIsAtEnd] = useState(false);
  const [isAtStart, setIsAtStart] = useState(true);

  const scrollRafRef = useRef<number | null>(null);

  const checkScrollPosition = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const el = scrollRef.current;
      if (!el) return;
      const { scrollLeft, scrollWidth, clientWidth } = el;
      // We consider it at the end if all content fits without overflow or user scrolled within 16px of the end
      const atEnd = scrollWidth <= clientWidth + 10 || scrollLeft + clientWidth >= scrollWidth - 16;
      const atStart = scrollLeft <= 16;
      setIsAtEnd(prev => (prev === atEnd ? prev : atEnd));
      setIsAtStart(prev => (prev === atStart ? prev : atStart));
    });
  }, []);

  useEffect(() => {
    checkScrollPosition();
    const el = scrollRef.current;
    if (!el) return;
    el.addEventListener('scroll', checkScrollPosition, { passive: true });
    window.addEventListener('resize', checkScrollPosition);
    return () => {
      el.removeEventListener('scroll', checkScrollPosition);
      window.removeEventListener('resize', checkScrollPosition);
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
    };
  }, [checkScrollPosition, items]);

  const handleScroll = (direction: 'left' | 'right') => {
    if (direction === 'right' && isAtEnd && onExpand) {
      onExpand();
      return;
    }
    if (scrollRef.current) {
      const scrollAmount = scrollRef.current.clientWidth * 0.75;
      scrollRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth',
      });
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = setTimeout(checkScrollPosition, 350);
    }
  };

  if (!isOnlineOnlyRail && items.length === 0) return null;
  if (isOnlineOnlyRail && !isOfflineRestricted && items.length === 0) return null;

  return (
    <section className="mb-12 sm:mb-16">
      {/* Section Header */}
      <div className="flex items-end justify-between mb-4">
        <div className="min-w-0 pr-2">
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] tracking-tight">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">{subtitle}</p>
          )}
        </div>

        {/* Rail Scroll / Expand / Random Pick Controls */}
        {!isOfflineRestricted && (layout === 'vertical' ? (
          <div className="flex items-center gap-1.5 shrink-0">
            {onRandomPick && items.length > 0 && (
              <button
                type="button"
                onClick={() => onRandomPick(items)}
                aria-label="Random Pick: Pick a random title from your favorites"
                title="Pick a random title from your favorites"
                className="random-pick-btn flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--bg-card-yellow)] hover:opacity-90 text-[var(--text-card-yellow)] transition-all duration-200 focus:outline-none shadow-xs border border-[var(--border-subtle)] active:scale-95 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 stroke-[2.5]" />
                <span className="text-xs font-black">Random Pick</span>
              </button>
            )}

            {onExpand && (
              <button
                type="button"
                onClick={onExpand}
                aria-label={expandTooltip || "Expand: Open favorites in Watchlist"}
                title={expandTooltip || "Expand: Open favorites in Watchlist"}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#7F1D1D] hover:bg-[#991B1B] text-white transition-all duration-200 focus:outline-none shadow-xs border border-[#991B1B] active:scale-95 cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5 stroke-[2.5]" />
                <span className="text-xs font-black">Expand</span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 shrink-0">
            {onRandomPick && items.length > 0 && (
              <button
                type="button"
                onClick={() => onRandomPick(items)}
                aria-label="Random Pick: Pick a random title from your favorites"
                title="Pick a random title from your favorites"
                className="random-pick-btn flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--bg-card-yellow)] hover:opacity-90 text-[var(--text-card-yellow)] transition-all duration-200 focus:outline-none shadow-xs border border-[var(--border-subtle)] active:scale-95 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 stroke-[2.5]" />
                <span className="text-xs font-black">Random Pick</span>
              </button>
            )}

            {onExpand && (
              <button
                type="button"
                onClick={onExpand}
                aria-label={expandTooltip || "Expand: Open favorites in Watchlist"}
                title={expandTooltip || "Expand: Open favorites in Watchlist"}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#7F1D1D] hover:bg-[#991B1B] text-white transition-all duration-200 focus:outline-none shadow-xs border border-[#991B1B] active:scale-95 cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5 stroke-[2.5]" />
                <span className="text-xs font-black">Expand</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleScroll('left')}
              disabled={isAtStart}
              aria-label="Scroll left"
              className={`p-2 rounded-full transition focus:outline-none shadow-2xs border border-[var(--border-subtle)] active:scale-95 ${
                isAtStart
                  ? 'opacity-35 cursor-not-allowed bg-[var(--chip-bg)] text-[var(--text-secondary)]'
                  : 'bg-[var(--bg-card-yellow)] hover:opacity-90 text-[var(--text-card-yellow)] cursor-pointer'
              }`}
            >
              <ChevronLeft className={`w-4 h-4 stroke-[2.5] ${isAtStart ? 'mono-accent-deep-red' : 'mono-accent-deep-red-on-card-yellow'}`} />
            </button>

            <button
              type="button"
              onClick={() => handleScroll('right')}
              aria-label="Scroll right"
              className="p-2 rounded-full bg-[var(--bg-card-yellow)] hover:opacity-90 text-[var(--text-card-yellow)] transition focus:outline-none shadow-2xs border border-[var(--border-subtle)] active:scale-95 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4 stroke-[2.5] mono-accent-deep-red-on-card-yellow" />
            </button>
          </div>
        ))}
      </div>

      {/* Items Container: Online-Only Notice OR Vertical Grid OR Horizontal Rail */}
      {isOfflineRestricted ? (
        <div className="p-6 sm:p-8 rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-subtle)] text-center text-[var(--text-secondary)] shadow-2xs flex flex-col items-center select-none animate-fade-in">
          <StickerOnlineOnlyRecommendations className="w-52 h-42 sm:w-64 sm:h-52 mb-2.5" />
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] text-[10px] font-extrabold uppercase tracking-wider border border-[var(--border-subtle)] mb-2">
            <WifiOff className="w-3 h-3 text-[var(--accent-primary)] stroke-[2.4]" />
            <span>Online Only Feature</span>
          </div>
          <p className="text-sm sm:text-base font-extrabold text-[var(--text-primary)]">
            {title} recommendations are only available when online
          </p>
          <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-md leading-relaxed">
            Offline artwork mode stores posters and backdrops exclusively for your Watchlist and Custom Lists.
          </p>
        </div>
      ) : layout === 'vertical' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-6 pt-1">
          {items.map((item, index) => (
            <div key={item.id} className="w-full">
              <MoviePoster
                item={item}
                userState={resolveStateForMediaItem(item, userStates)}
                onClick={() => onSelectMedia(item)}
                showRanking={showRankingNumbers ? index + 1 : undefined}
                onRemoveFromWatchlist={onRemoveFromWatchlist}
                onMarkWatching={onMarkWatching}
                onMarkWatched={onMarkWatched}
                onDismissFromWatching={onDismissFromWatching}
                onToggleWatchlist={onToggleWatchlist}
                onToggleFavorite={onToggleFavorite}
                onAddMediaToLibrary={onAddMediaToLibrary}
                customLists={customLists}
                onAddItemToList={onAddItemToList}
                onRemoveItemFromList={onRemoveItemFromList}
              />
            </div>
          ))}
        </div>
      ) : (
        <div
          ref={scrollRef}
          className="flex gap-4 sm:gap-6 overflow-x-auto no-scrollbar pb-4 pt-1 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 snap-x snap-mandatory"
        >
          {items.map((item, index) => (
            <div
              key={item.id}
              className="flex-none w-[140px] sm:w-[170px] md:w-[190px] snap-start"
            >
              <MoviePoster
                item={item}
                userState={resolveStateForMediaItem(item, userStates)}
                onClick={() => onSelectMedia(item)}
                showRanking={showRankingNumbers ? index + 1 : undefined}
                onRemoveFromWatchlist={onRemoveFromWatchlist}
                onMarkWatching={onMarkWatching}
                onMarkWatched={onMarkWatched}
                onDismissFromWatching={onDismissFromWatching}
                onToggleWatchlist={onToggleWatchlist}
                onToggleFavorite={onToggleFavorite}
                onAddMediaToLibrary={onAddMediaToLibrary}
                customLists={customLists}
                onAddItemToList={onAddItemToList}
                onRemoveItemFromList={onRemoveItemFromList}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
});
