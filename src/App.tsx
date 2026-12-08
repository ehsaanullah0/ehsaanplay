/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { ActiveTab, MediaItem, DEFAULT_KEYBOARD_SHORTCUTS, DEFAULT_APP_TWEAKS, GenreMixBottomBarAction, CustomList, HomeSectionsConfig } from './types/movie';
import { useMediaLibrary } from './hooks/useMediaLibrary';
import { loadCustomLists, saveCustomLists, DEFAULT_HOME_SECTIONS } from './services/storage';
import { Header } from './components/layout/Header';
import { BottomNavigation } from './components/layout/BottomNavigation';
import { FloatingBackButton } from './components/layout/FloatingBackButton';
import { OfflineToast } from './components/layout/OfflineToast';
import { OfflineScreen } from './components/layout/OfflineScreen';
import { HomeView } from './components/home/HomeView';
import { WatchlistView } from './components/watchlist/WatchlistView';
import { ListsView } from './components/lists/ListsView';
import { SettingsView, SettingsTopicId } from './components/settings/SettingsView';
import { MoviePreviewModal } from './components/preview/MoviePreviewModal';
import { SearchModal } from './components/search/SearchModal';
import { ImdbPreviewModal } from './components/imdb/ImdbPreviewModal';
import { RandomModal } from './components/watchlist/RandomModal';
import { StartGuideModal } from './components/onboarding/StartGuideModal';
import { StarterBundleModal, STARTER_BUNDLE_SEEN_KEY } from './components/onboarding/StarterBundleModal';
import { LicenseModal } from './components/common/LicenseModal';
import { UpdateNotification } from './components/layout/UpdateNotification';
import { SwapNavModal } from './components/common/SwapNavModal';
import { usePWAUpdate, useOnlineStatus } from './hooks/usePWAInstall';
import { useBackNavigation } from './contexts/BackNavigationContext';
import { deviceTransferService, IncomingTransferEvent } from './services/deviceTransfer';
import { applyRecentChanges } from './services/recentChanges';
import { triggerBackgroundSync } from './services/supabase/syncService';
import { resolveStateForMediaItem } from './utils/mediaDedup';
import { getOfflineLibraryEligibleItems, preCacheLibraryImages } from './services/imageStorage';
import { CURATED_OMDB_RECOMMENDATIONS } from './data/curatedCatalog';
import {
  DailySwipeDeckModal,
  DailySwipePromptCard,
  DAILY_SWIPE_PROMPT_DATE_KEY,
  getTodayLocalDateKey,
} from './components/home/DailySwipeDeckModal';
import { Wifi, Check } from 'lucide-react';

export default function App() {
  const { hasUpdate, isUpdating, applyUpdate, dismissUpdate } = usePWAUpdate();
  const isOnline = useOnlineStatus();
  const {
    isInitialized,
    mediaItems,
    userStates,
    customLists,
    settings,
    stats,
    updateSettings,
    hydrateMediaDetails,
    toggleWatchlist,
    removeFromWatchlist,
    dismissFromWatching,
    markWatching,
    markWatched,
    toggleWatched,
    toggleFavorite,
    setPersonalRating,
    setNotes,
    setProgress,
    toggleTVEpisode,
    toggleSeasonEpisodes,
    createCustomList,
    updateCustomList,
    deleteCustomList,
    addItemToList,
    removeItemFromList,
    addMediaToLibrary,
    getRandomItem,
    deleteAllData,
    clearCachedTitlesAndImages,
    restoreBackup,
    refreshLibrary,
    reloadAllArtwork,
    removeAllDuplicates,
  } = useMediaLibrary();

  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [visitedTabs, setVisitedTabs] = useState<Set<ActiveTab>>(() => new Set(['home']));
  const [listsResetSignal, setListsResetSignal] = useState(0);
  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isImdbPreviewOpen, setIsImdbPreviewOpen] = useState(false);
  const [imdbPreviewInput, setImdbPreviewInput] = useState('');
  const [randomModalItem, setRandomModalItem] = useState<MediaItem | null>(null);
  const [randomModalPool, setRandomModalPool] = useState<MediaItem[]>([]);
  const [watchlistInitialFilter, setWatchlistInitialFilter] = useState<string>('watchlist');
  const [backToastMessage, setBackToastMessage] = useState<string | null>(null);
  const [settingsTopic, setSettingsTopic] = useState<SettingsTopicId | null>(null);
  const [isSwapNavConfirmOpen, setIsSwapNavConfirmOpen] = useState(false);
  const [globalIncomingTransfer, setGlobalIncomingTransfer] = useState<IncomingTransferEvent | null>(null);
  const [genreMixAction, setGenreMixAction] = useState<GenreMixBottomBarAction | null>(null);

  const [syncSuccessToast, setSyncSuccessToast] = useState<string | null>(null);
  const syncToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tabScrollYRef = useRef<Record<ActiveTab, number>>({
    home: 0,
    watchlist: 0,
    lists: 0,
    settings: 0,
  });

  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    setIsDesktopViewport(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsDesktopViewport(e.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  const settingsTweaksRef = useRef(settings.tweaks);
  settingsTweaksRef.current = settings.tweaks;

  useEffect(() => {
    return () => {
      if (syncToastTimerRef.current) clearTimeout(syncToastTimerRef.current);
      if (backToastTimerRef.current) clearTimeout(backToastTimerRef.current);
    };
  }, []);

  const { hasRegisteredBackAction, triggerTopBackAction } = useBackNavigation();

  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(() => {
    try {
      return !localStorage.getItem('ehsaan_start_guide_completed_v1');
    } catch {
      return false;
    }
  });
  const [isStarterBundleOpen, setIsStarterBundleOpen] = useState<boolean>(false);
  const [isLicenseModalOpen, setIsLicenseModalOpen] = useState<boolean>(false);
  const [isDailySwipeOpen, setIsDailySwipeOpen] = useState<boolean>(false);
  const [isDailySwipePromptVisible, setIsDailySwipePromptVisible] = useState<boolean>(false);

  // Show Starter Bundle popup once after entering the Home page for the first time (strictly separate from Start Guide)
  useEffect(() => {
    if (!isInitialized || isOnboardingOpen || activeTab !== 'home') return;
    try {
      if (localStorage.getItem(STARTER_BUNDLE_SEEN_KEY) === 'true') return;
    } catch {
      return;
    }
    const timer = setTimeout(() => {
      setIsStarterBundleOpen(true);
    }, 450);
    return () => clearTimeout(timer);
  }, [isInitialized, isOnboardingOpen, activeTab]);

  // Show the bottom-right Daily Recommended Card Swipe prompt strictly once per day at startup
  useEffect(() => {
    if (!isInitialized || isOnboardingOpen || isStarterBundleOpen) return;
    if (settings.tweaks?.enableDailySwipePrompt === false) return;
    try {
      // Wait until starter bundle has been seen before showing daily prompt
      if (localStorage.getItem(STARTER_BUNDLE_SEEN_KEY) !== 'true') return;
      const todayKey = getTodayLocalDateKey();
      const lastShownDate = localStorage.getItem(DAILY_SWIPE_PROMPT_DATE_KEY);
      if (lastShownDate === todayKey) return;

      const timer = setTimeout(() => {
        try {
          localStorage.setItem(DAILY_SWIPE_PROMPT_DATE_KEY, todayKey);
        } catch {
          // ignore storage errors
        }
        setIsDailySwipePromptVisible(true);
      }, 750);
      return () => clearTimeout(timer);
    } catch {
      return;
    }
  }, [isInitialized, isOnboardingOpen, isStarterBundleOpen, settings.tweaks?.enableDailySwipePrompt]);

  // Automatically keep Watchlist & Custom Lists artwork cached (and non-library images pruned) when Offline Local Artwork mode is active
  useEffect(() => {
    if (!isInitialized || !isOnline || settings.imageStorageMode !== 'offline') return;
    const timer = setTimeout(() => {
      const eligible = getOfflineLibraryEligibleItems(mediaItems, userStates, customLists);
      if (eligible.length > 0) {
        preCacheLibraryImages(eligible).catch(() => {});
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [isInitialized, isOnline, settings.imageStorageMode, mediaItems, userStates, customLists]);

  useEffect(() => {
    // Listen for incoming Wi-Fi transfers across all screens persistently
    const unsubscribe = deviceTransferService.startReceivingMode(transfer => {
      setGlobalIncomingTransfer(transfer);
    });
    return () => {
      unsubscribe();
    };
  }, []);

  const handleGlobalAcceptTransfer = () => {
    if (!globalIncomingTransfer) return;
    try {
      const applyResult = applyRecentChanges({
        format: 'ehsaan-play-recent-changes',
        version: 1,
        exportedAt: globalIncomingTransfer.timestamp,
        fromChangeId: globalIncomingTransfer.payload.fromChangeId,
        toChangeId: globalIncomingTransfer.payload.toChangeId,
        changeCount: globalIncomingTransfer.payload.changes.length,
        changes: globalIncomingTransfer.payload.changes,
      });
      if (applyResult.success) {
        deviceTransferService.respondToIncomingTransfer(
          globalIncomingTransfer.sourceDevice.deviceId,
          globalIncomingTransfer.transferId,
          'accept'
        );
        const added = applyResult.newItemsCount;
        const updated = applyResult.updatesCount;
        setSyncSuccessToast(`✓ Library Synced: ${added} new title${added !== 1 ? 's' : ''} • ${updated} update${updated !== 1 ? 's' : ''} from ${globalIncomingTransfer.sourceDevice.deviceName}`);
        if (syncToastTimerRef.current) clearTimeout(syncToastTimerRef.current);
        syncToastTimerRef.current = setTimeout(() => setSyncSuccessToast(null), 4000);
        refreshLibrary();
      }
    } finally {
      setGlobalIncomingTransfer(null);
    }
  };

  const handleGlobalDeclineTransfer = () => {
    if (!globalIncomingTransfer) return;
    deviceTransferService.respondToIncomingTransfer(
      globalIncomingTransfer.sourceDevice.deviceId,
      globalIncomingTransfer.transferId,
      'decline'
    );
    setGlobalIncomingTransfer(null);
  };

  const isSwappedNav = Boolean(settings.swapSearchAndLists || settings.tweaks?.swapSearchAndLists);

  const handleConfirmSwapNav = () => {
    const nextVal = !isSwappedNav;
    updateSettings({
      swapSearchAndLists: nextVal,
      tweaks: {
        ...DEFAULT_APP_TWEAKS,
        ...settings.tweaks,
        swapSearchAndLists: nextVal,
      },
    });
  };

  const lastBackPressTimeRef = useRef<number>(0);
  const selectedMediaRef = useRef<MediaItem | null>(null);
  const isSearchOpenRef = useRef<boolean>(false);
  const isImdbPreviewOpenRef = useRef<boolean>(false);
  const randomModalItemRef = useRef<MediaItem | null>(null);
  const activeTabRef = useRef<ActiveTab>('home');
  const settingsTopicRef = useRef<SettingsTopicId | null>(null);
  const isLicenseModalOpenRef = useRef<boolean>(false);
  const isSwapNavConfirmOpenRef = useRef<boolean>(false);
  const isOnboardingOpenRef = useRef<boolean>(false);
  const isStarterBundleOpenRef = useRef<boolean>(false);
  const moviePreviewBackHandlerRef = useRef<(() => boolean) | null>(null);
  const listsBackHandlerRef = useRef<(() => boolean) | null>(null);
  const tabHistoryRef = useRef<ActiveTab[]>([]);

  // Keep refs synchronized
  useEffect(() => {
    selectedMediaRef.current = selectedMedia;
  }, [selectedMedia]);

  useEffect(() => {
    isSearchOpenRef.current = isSearchOpen;
  }, [isSearchOpen]);

  useEffect(() => {
    isImdbPreviewOpenRef.current = isImdbPreviewOpen;
  }, [isImdbPreviewOpen]);

  useEffect(() => {
    randomModalItemRef.current = randomModalItem;
  }, [randomModalItem]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    settingsTopicRef.current = settingsTopic;
  }, [settingsTopic]);

  useEffect(() => {
    isLicenseModalOpenRef.current = isLicenseModalOpen;
  }, [isLicenseModalOpen]);

  useEffect(() => {
    isSwapNavConfirmOpenRef.current = isSwapNavConfirmOpen;
  }, [isSwapNavConfirmOpen]);

  useEffect(() => {
    isOnboardingOpenRef.current = isOnboardingOpen;
  }, [isOnboardingOpen]);

  useEffect(() => {
    isStarterBundleOpenRef.current = isStarterBundleOpen;
  }, [isStarterBundleOpen]);

  // Switch primary tabs instantly (cached mount + per-tab scroll preservation)
  const handleSelectTab = useCallback((tab: ActiveTab, options?: { scrollToTop?: boolean; skipHistory?: boolean }) => {
    const prevTab = activeTabRef.current;

    if (prevTab === tab) {
      if (tab === 'lists') {
        setListsResetSignal(s => s + 1);
      } else if (tab === 'settings') {
        setSettingsTopic(null);
      }
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }

    if (!options?.skipHistory) {
      const history = tabHistoryRef.current;
      if (history[history.length - 1] !== prevTab) {
        history.push(prevTab);
        if (history.length > 20) history.shift();
      }
    }

    if (typeof window !== 'undefined') {
      tabScrollYRef.current[prevTab] = window.scrollY;
    }

    if (tab === 'settings') {
      setSettingsTopic(null);
    }
    if (tab === 'watchlist') {
      triggerBackgroundSync();
    }

    setVisitedTabs(prev => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
    setActiveTab(tab);

    if (typeof window !== 'undefined') {
      const targetY = options?.scrollToTop ? 0 : (tabScrollYRef.current[tab] || 0);
      requestAnimationFrame(() => {
        window.scrollTo(0, targetY);
      });
    }
  }, []);

  // Universal & Custom Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger shortcuts if user is typing in an input or textarea
      const target = e.target as HTMLElement | null;
      const isTyping = target && (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
      );
      if (isTyping) return;

      const shortcuts = settings.keyboardShortcuts || DEFAULT_KEYBOARD_SHORTCUTS;
      const pressedKey = e.key;
      const normalize = (k: string) => k.toLowerCase().trim();
      const pKey = normalize(pressedKey);

      // 1. Back / Close Action
      if (
        pKey === normalize(shortcuts.goBack) ||
        (shortcuts.goBack === 'Escape' && pressedKey === 'Escape')
      ) {
        if (isStarterBundleOpenRef.current) return;
        if (isLicenseModalOpenRef.current) setIsLicenseModalOpen(false);
        else if (isSwapNavConfirmOpenRef.current) setIsSwapNavConfirmOpen(false);
        else if (isOnboardingOpenRef.current) setIsOnboardingOpen(false);
        else if (triggerTopBackAction()) return;
        else if (isImdbPreviewOpenRef.current) setIsImdbPreviewOpen(false);
        else if (selectedMediaRef.current) {
          if (moviePreviewBackHandlerRef.current && moviePreviewBackHandlerRef.current()) {
            return;
          }
          setSelectedMedia(null);
        }
        else if (isSearchOpenRef.current) setIsSearchOpen(false);
        else if (randomModalItemRef.current) setRandomModalItem(null);
        else if (activeTabRef.current === 'settings' && settingsTopicRef.current === 'resume-database') {
          setSettingsTopic('supabase-sync');
        }
        else if (activeTabRef.current === 'settings' && settingsTopicRef.current !== null) setSettingsTopic(null);
        else if (activeTabRef.current === 'lists' && listsBackHandlerRef.current && listsBackHandlerRef.current()) return;
        else if (activeTabRef.current !== 'home') handleSelectTab('home', { skipHistory: true });
        return;
      }

      // 2. Open Search Modal
      if (
        pKey === normalize(shortcuts.openSearch) ||
        ((e.metaKey || e.ctrlKey) && pKey === 'k')
      ) {
        e.preventDefault();
        setIsSearchOpen(prev => !prev);
        return;
      }

      // 3. Go to Home Page
      if (pKey === normalize(shortcuts.goHome)) {
        e.preventDefault();
        handleSelectTab('home');
        return;
      }

      // 4. Go to Watchlist Page
      if (pKey === normalize(shortcuts.goWatchlist)) {
        e.preventDefault();
        handleSelectTab('watchlist');
        return;
      }

      // 5. Go to Custom Lists Page
      if (pKey === normalize(shortcuts.goLists)) {
        e.preventDefault();
        handleSelectTab('lists');
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [settings.keyboardShortcuts, handleSelectTab, triggerTopBackAction]);

  // Back gesture navigation trap (Double-back to exit on home screen, otherwise back closes modals/tabs)
  useEffect(() => {
    try {
      window.history.pushState({ page: 'ehsaan-home' }, '');
    } catch {
      // Ignore pushState errors in sandboxed iframes
    }

    const handlePopState = () => {
      // 1. If License modal is open, close license modal
      if (isLicenseModalOpenRef.current) {
        setIsLicenseModalOpen(false);
        try { window.history.pushState({ page: 'ehsaan-app' }, ''); } catch {}
        return;
      }

      // 3. If Swap Nav Confirm modal is open, close it
      if (isSwapNavConfirmOpenRef.current) {
        setIsSwapNavConfirmOpen(false);
        try { window.history.pushState({ page: 'ehsaan-app' }, ''); } catch {}
        return;
      }

      // 4. If Starter Bundle popup is open, keep it open until user clicks its top-corner red cross button
      if (isStarterBundleOpenRef.current) {
        try { window.history.pushState({ page: 'ehsaan-app' }, ''); } catch {}
        return;
      }

      // 5. If Start Guide modal is open, close it
      if (isOnboardingOpenRef.current) {
        setIsOnboardingOpen(false);
        try { window.history.pushState({ page: 'ehsaan-app' }, ''); } catch {}
        return;
      }

      // 6. Delegate to any active stacked popup / preview / modal layer
      if (triggerTopBackAction()) {
        try { window.history.pushState({ page: 'ehsaan-app' }, ''); } catch {}
        return;
      }

      // 7. Fallbacks for global modals
      if (isImdbPreviewOpenRef.current) {
        setIsImdbPreviewOpen(false);
        try { window.history.pushState({ page: 'ehsaan-app' }, ''); } catch {}
        return;
      }

      if (selectedMediaRef.current) {
        if (moviePreviewBackHandlerRef.current && moviePreviewBackHandlerRef.current()) {
          try { window.history.pushState({ page: 'ehsaan-app' }, ''); } catch {}
          return;
        }
        setSelectedMedia(null);
        try { window.history.pushState({ page: 'ehsaan-app' }, ''); } catch {}
        return;
      }

      if (isSearchOpenRef.current) {
        setIsSearchOpen(false);
        try { window.history.pushState({ page: 'ehsaan-app' }, ''); } catch {}
        return;
      }

      if (randomModalItemRef.current) {
        setRandomModalItem(null);
        try { window.history.pushState({ page: 'ehsaan-app' }, ''); } catch {}
        return;
      }

      // 8. If in any Settings subpage, return one step back
      if (activeTabRef.current === 'settings' && settingsTopicRef.current === 'resume-database') {
        setSettingsTopic('supabase-sync');
        try { window.history.pushState({ page: 'ehsaan-app' }, ''); } catch {}
        return;
      }
      if (activeTabRef.current === 'settings' && settingsTopicRef.current !== null) {
        setSettingsTopic(null);
        try { window.history.pushState({ page: 'ehsaan-app' }, ''); } catch {}
        return;
      }

      // 8b. If inside a Lists subview, step back one level
      if (activeTabRef.current === 'lists' && listsBackHandlerRef.current && listsBackHandlerRef.current()) {
        try { window.history.pushState({ page: 'ehsaan-app' }, ''); } catch {}
        return;
      }

      // 9. If on another tab, go back to Home tab
      if (activeTabRef.current !== 'home') {
        handleSelectTab('home', { skipHistory: true });
        try { window.history.pushState({ page: 'ehsaan-app' }, ''); } catch {}
        return;
      }

      // 10. On Home tab: double back within 2 seconds to exit
      const now = Date.now();
      if (now - lastBackPressTimeRef.current < 2000) {
        // Allow exit
        return;
      } else {
        lastBackPressTimeRef.current = now;
        setBackToastMessage('Press back again to exit');
        if (backToastTimerRef.current) clearTimeout(backToastTimerRef.current);
        backToastTimerRef.current = setTimeout(() => setBackToastMessage(null), 2000);
        try {
          window.history.pushState({ page: 'ehsaan-home' }, '');
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [handleSelectTab, triggerTopBackAction]);

  // Floating wavy back arrow: goes back exactly one step (modal/popup -> subpage -> menu -> previous tab -> home)
  const handleGoBackOnce = useCallback(() => {
    if (triggerTopBackAction()) {
      return;
    }

    if (activeTabRef.current === 'settings') {
      if (settingsTopicRef.current === 'resume-database') {
        setSettingsTopic('supabase-sync');
        return;
      }
      const isMobileSettingsView = typeof window !== 'undefined' && window.innerWidth < 768;
      if (isMobileSettingsView && settingsTopicRef.current !== null) {
        setSettingsTopic(null);
        return;
      }
    }

    if (activeTabRef.current === 'lists' && listsBackHandlerRef.current && listsBackHandlerRef.current()) {
      return;
    }

    let previousTab: ActiveTab = 'home';
    while (tabHistoryRef.current.length > 0) {
      const popped = tabHistoryRef.current.pop()!;
      if (popped !== activeTabRef.current) {
        previousTab = popped;
        break;
      }
    }
    handleSelectTab(previousTab, { skipHistory: true });
  }, [handleSelectTab, triggerTopBackAction]);

  const handleRegisterListsBackHandler = useCallback((handler: (() => boolean) | null) => {
    listsBackHandlerRef.current = handler;
  }, []);

  // Open IMDb Link Preview Modal with optional initial link/ID
  const handleOpenImdbPreview = useCallback((initialVal: string = '') => {
    setImdbPreviewInput(initialVal);
    setIsImdbPreviewOpen(true);
  }, []);

  // Navigate to Watchlist with a specific initial filter
  const handleNavigateToWatchlistWithFilter = useCallback((status: string = 'all') => {
    setWatchlistInitialFilter(status);
    handleSelectTab('watchlist', { scrollToTop: true });
  }, [handleSelectTab]);

  // Quick Random Pick trigger from top bar or home (strictly excludes watched titles, falls back to curated catalog if library is empty)
  const handleTriggerRandomGlobal = useCallback(() => {
    const sourcePool = mediaItems.length > 0 ? mediaItems : CURATED_OMDB_RECOMMENDATIONS;
    const unwatched = sourcePool.filter(i => !resolveStateForMediaItem(i, userStates)?.isWatched);
    const fallbackUnwatched =
      unwatched.length > 0
        ? unwatched
        : CURATED_OMDB_RECOMMENDATIONS.filter(i => !resolveStateForMediaItem(i, userStates)?.isWatched);
    const targetPool = fallbackUnwatched.length > 0 ? fallbackUnwatched : sourcePool;
    const validPool = targetPool.filter(i => Boolean(i.posterUrl && i.posterUrl !== 'N/A' && i.posterUrl.trim() !== ''));
    const pool = validPool.length > 0 ? validPool : targetPool;
    if (pool.length > 0) {
      const picked = pool[Math.floor(Math.random() * pool.length)];
      setRandomModalPool(targetPool);
      setRandomModalItem(picked);
    }
  }, [mediaItems, userStates]);

  // Pick random item from a specific pool of items (e.g. Personal Favorites or Custom List)
  const handleRandomPickFromItems = useCallback(
    (items: MediaItem[]) => {
      if (!items || items.length === 0) return;
      const unwatched = items.filter(i => !resolveStateForMediaItem(i, userStates)?.isWatched);
      const targetPool = unwatched.length > 0 ? unwatched : items;
      const validPool = targetPool.filter(i => Boolean(i.posterUrl && i.posterUrl !== 'N/A' && i.posterUrl.trim() !== ''));
      const pool = validPool.length > 0 ? validPool : targetPool;
      const picked = pool[Math.floor(Math.random() * pool.length)];
      setRandomModalPool(items);
      setRandomModalItem(picked);
    },
    [userStates]
  );

  // Auto-save generated AI list to Custom Collections with AI badge
  const handleSaveAiList = useCallback(
    (title: string, description: string, items: MediaItem[]) => {
      // 1. Add all items to library cache
      items.forEach(item => addMediaToLibrary(item));

      // 2. Persist custom list with isAiGenerated: true
      const cleanKey = title.toLowerCase().replace(/[^a-z0-9]/g, '-');
      const listId = `list-ai-${cleanKey}`;
      const itemIds = items.map(i => i.id);

      const currentLists = loadCustomLists();
      const existingIdx = currentLists.findIndex(l => l.id === listId);

      let updatedLists: CustomList[] = [];
      if (existingIdx >= 0) {
        updatedLists = currentLists.map(l => {
          if (l.id === listId) {
            return {
              ...l,
              title,
              description,
              itemIds,
              updatedAt: new Date().toISOString(),
              isAiGenerated: true,
              aiLabel: 'AI',
            };
          }
          return l;
        });
      } else {
        const newList: CustomList = {
          id: listId,
          title,
          description,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          itemIds,
          colorTag: '#F59E0B',
          isAiGenerated: true,
          aiLabel: 'AI',
        };
        updatedLists = [newList, ...currentLists];
      }

      saveCustomLists(updatedLists);
      refreshLibrary();
    },
    [addMediaToLibrary, refreshLibrary]
  );

  // Manual save or rename generated list (removes AI label when renamed/saved manually)
  const handleManualSaveList = useCallback(
    (
      title: string,
      description: string,
      items: MediaItem[],
      isRenamedOrManual: boolean,
      existingListId?: string
    ) => {
      // 1. Add all items to library cache
      items.forEach(item => addMediaToLibrary(item));

      // 2. Determine if AI label should be retained or removed
      const isAiGenerated = !isRenamedOrManual;
      const listId = existingListId || `list-user-${Date.now()}`;
      const itemIds = items.map(i => i.id);

      const currentLists = loadCustomLists();
      const existingIdx = currentLists.findIndex(l => l.id === listId);

      let updatedLists: CustomList[] = [];
      if (existingIdx >= 0) {
        updatedLists = currentLists.map(l => {
          if (l.id === listId) {
            return {
              ...l,
              title: title.trim(),
              description: description.trim(),
              itemIds: Array.from(new Set([...l.itemIds, ...itemIds])),
              updatedAt: new Date().toISOString(),
              isAiGenerated,
              aiLabel: isAiGenerated ? 'AI' : undefined,
            };
          }
          return l;
        });
      } else {
        const newList: CustomList = {
          id: listId,
          title: title.trim(),
          description: description.trim(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          itemIds,
          colorTag: isAiGenerated ? '#F59E0B' : '#4E562F',
          isAiGenerated,
          aiLabel: isAiGenerated ? 'AI' : undefined,
        };
        updatedLists = [newList, ...currentLists];
      }

      saveCustomLists(updatedLists);
      refreshLibrary();
    },
    [addMediaToLibrary, refreshLibrary]
  );

  // Navigate directly to Changelog inside Settings > EHSAAN PLAY
  const handleOpenChangelog = useCallback(() => {
    handleSelectTab('settings', { scrollToTop: true });
    setSettingsTopic('app');
  }, [handleSelectTab]);

  const handleOpenSearch = useCallback(() => setIsSearchOpen(true), []);
  const handleCloseSearch = useCallback(() => setIsSearchOpen(false), []);
  const handleTriggerSwapConfirm = useCallback(() => setIsSwapNavConfirmOpen(true), []);
  const handleCloseSwapConfirm = useCallback(() => setIsSwapNavConfirmOpen(false), []);
  const handleNavigateToDiscover = useCallback(() => handleSelectTab('home', { scrollToTop: true }), [handleSelectTab]);
  const handleNavigateToSettingsTopic = useCallback((topic: SettingsTopicId) => {
    handleSelectTab('settings', { scrollToTop: true });
    setSettingsTopic(topic);
  }, [handleSelectTab]);
  const handleUpdateHomeSections = useCallback((sections: HomeSectionsConfig) => {
    updateSettings({ homeSections: sections });
  }, [updateSettings]);
  const handleReplayGuide = useCallback(() => setIsOnboardingOpen(true), []);
  const handleCloseOnboarding = useCallback(() => setIsOnboardingOpen(false), []);
  const handleCloseStarterBundle = useCallback(() => {
    try {
      localStorage.setItem(STARTER_BUNDLE_SEEN_KEY, 'true');
    } catch {
      // ignore
    }
    setIsStarterBundleOpen(false);
  }, []);
  const handleOpenLicense = useCallback(() => setIsLicenseModalOpen(true), []);
  const handleCloseLicense = useCallback(() => setIsLicenseModalOpen(false), []);
  const handleClosePreview = useCallback(() => setSelectedMedia(null), []);
  const handleCloseImdbPreview = useCallback(() => setIsImdbPreviewOpen(false), []);
  const handleCloseRandomModal = useCallback(() => setRandomModalItem(null), []);
  const handleRegisterPreviewBackHandler = useCallback((handler: (() => boolean) | null) => {
    moviePreviewBackHandlerRef.current = handler;
  }, []);
  const handleTogglePosterGlow = useCallback((enabled: boolean) => {
    updateSettings({
      tweaks: {
        ...DEFAULT_APP_TWEAKS,
        ...settingsTweaksRef.current,
        previewPosterGlow: enabled,
      },
    });
  }, [updateSettings]);
  const handleChangePosterGlowContrast = useCallback((contrast: number) => {
    updateSettings({
      tweaks: {
        ...DEFAULT_APP_TWEAKS,
        ...settingsTweaksRef.current,
        previewPosterGlowContrast: contrast,
      },
    });
  }, [updateSettings]);
  const handleToggleShowPosterCard = useCallback((show: boolean) => {
    updateSettings({
      tweaks: {
        ...DEFAULT_APP_TWEAKS,
        ...settingsTweaksRef.current,
        ...(isDesktopViewport
          ? { previewShowPosterCardDesktop: show }
          : { previewShowPosterCard: show }),
      },
    });
  }, [updateSettings, isDesktopViewport]);

  const handleChangeSimilarTitlesLayout = useCallback((layout: 'horizontal' | 'vertical') => {
    updateSettings({
      tweaks: {
        ...DEFAULT_APP_TWEAKS,
        ...settingsTweaksRef.current,
        similarTitlesLayout: layout,
      },
    });
  }, [updateSettings]);

  const handleChangePreviewTitleCardSize = useCallback((size: number) => {
    updateSettings({
      tweaks: {
        ...DEFAULT_APP_TWEAKS,
        ...settingsTweaksRef.current,
        previewTitleCardSize: size,
      },
    });
  }, [updateSettings]);

  const effectiveShowPosterCard = isDesktopViewport
    ? settings.tweaks?.previewShowPosterCardDesktop === true
    : settings.tweaks?.previewShowPosterCard !== false;

  const selectedMediaState = useMemo(
    () => (selectedMedia ? resolveStateForMediaItem(selectedMedia, userStates, mediaItems) : undefined),
    [selectedMedia, userStates, mediaItems]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] transition-colors duration-200 selection:bg-[var(--accent-primary)] selection:text-[var(--bg-primary)]">
      {/* Top Bar Navigation */}
      <Header
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenSearch={handleOpenSearch}
        onRandomPick={handleTriggerRandomGlobal}
        onOpenImdbPreview={handleOpenImdbPreview}
        autoHideHeader={settings.tweaks?.autoHideHeader !== false}
        swapSearchAndLists={isSwappedNav}
        onTriggerSwapConfirm={handleTriggerSwapConfirm}
      />

      {/* Main Content Area (Visited tabs remain mounted for instant zero-lag switching with smooth entrance animation) */}
      <main className="flex-1 w-full">
        {visitedTabs.has('home') && (
          <div className={activeTab === 'home' ? 'block animate-page-switch' : 'hidden'}>
            <HomeView
              mediaItems={mediaItems}
              userStates={userStates}
              stats={stats}
              onSelectMedia={setSelectedMedia}
              onNavigateTab={handleSelectTab}
              onNavigateToWatchlistWithFilter={handleNavigateToWatchlistWithFilter}
              homeSections={settings.homeSections}
              onUpdateHomeSections={handleUpdateHomeSections}
              onRemoveFromWatchlist={removeFromWatchlist}
              onDismissFromWatching={dismissFromWatching}
              onMarkWatching={markWatching}
              onMarkWatched={markWatched}
              onToggleWatchlist={toggleWatchlist}
              onToggleFavorite={toggleFavorite}
              onAddMediaToLibrary={addMediaToLibrary}
              customLists={customLists}
              onAddItemToList={addItemToList}
              onRemoveItemFromList={removeItemFromList}
              onOpenChangelog={handleOpenChangelog}
              onOpenLicense={handleOpenLicense}
              onRandomPick={handleRandomPickFromItems}
              tweaks={settings.tweaks}
              settings={settings}
              onUpdateSettings={updateSettings}
              onOpenSearch={() => setIsSearchOpen(true)}
            />
          </div>
        )}

        {visitedTabs.has('watchlist') && (
          <div className={activeTab === 'watchlist' ? 'block animate-page-switch' : 'hidden'}>
            <WatchlistView
              mediaItems={mediaItems}
              userStates={userStates}
              onSelectMedia={setSelectedMedia}
              initialFilterStatus={watchlistInitialFilter}
              onRemoveFromWatchlist={removeFromWatchlist}
              onMarkWatching={markWatching}
              onMarkWatched={markWatched}
              onDismissFromWatching={dismissFromWatching}
              onToggleWatchlist={toggleWatchlist}
              onToggleFavorite={toggleFavorite}
              onNavigateToDiscover={handleNavigateToDiscover}
              settings={settings}
              customLists={customLists}
              onAddItemToList={addItemToList}
              onRemoveItemFromList={removeItemFromList}
              onCreateList={createCustomList}
            />
          </div>
        )}

        {visitedTabs.has('lists') && (
          <div className={activeTab === 'lists' ? 'block animate-page-switch' : 'hidden'}>
            <ListsView
              customLists={customLists}
              mediaItems={mediaItems}
              userStates={userStates}
              onSelectMedia={setSelectedMedia}
              onCreateList={createCustomList}
              onUpdateList={updateCustomList}
              onDeleteList={deleteCustomList}
              onAddItemToList={addItemToList}
              onRemoveItemFromList={removeItemFromList}
              onRandomPick={handleRandomPickFromItems}
              onRemoveFromWatchlist={removeFromWatchlist}
              onMarkWatching={markWatching}
              onMarkWatched={markWatched}
              onDismissFromWatching={dismissFromWatching}
              onToggleWatchlist={toggleWatchlist}
              onToggleFavorite={toggleFavorite}
              onAddMediaToLibrary={addMediaToLibrary}
              settings={settings}
              onUpdateSettings={updateSettings}
              onGenreMixActionChange={setGenreMixAction}
              onAutoSaveAiList={handleSaveAiList}
              onManualSaveList={handleManualSaveList}
              resetSignal={listsResetSignal}
              onNavigateToSettingsTopic={handleNavigateToSettingsTopic}
              onRegisterBackHandler={handleRegisterListsBackHandler}
            />
          </div>
        )}

        {visitedTabs.has('settings') && (
          <div className={activeTab === 'settings' ? 'block animate-page-switch' : 'hidden'}>
            <SettingsView
              settings={settings}
              onUpdateSettings={updateSettings}
              onDeleteAllData={deleteAllData}
              onRestoreBackup={restoreBackup}
              onClearCachedTitlesAndImages={clearCachedTitlesAndImages}
              onReplayGuide={handleReplayGuide}
              onOpenLicense={handleOpenLicense}
              mediaItems={mediaItems}
              activeTopicId={settingsTopic}
              onSelectTopic={setSettingsTopic}
              onRefreshData={refreshLibrary}
              onReloadAllArtwork={reloadAllArtwork}
              onRemoveAllDuplicates={removeAllDuplicates}
              onOpenDailySwipe={() => {
                setIsDailySwipePromptVisible(false);
                setIsDailySwipeOpen(true);
              }}
              isActive={activeTab === 'settings'}
            />
          </div>
        )}
      </main>

      {/* Floating Pill Bottom Navigation / Liquid Morph Generate Bar */}
      <BottomNavigation
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        swapSearchAndLists={isSwappedNav}
        onOpenSearch={handleOpenSearch}
        onTriggerSwapConfirm={handleTriggerSwapConfirm}
        genreMixAction={activeTab === 'lists' ? genreMixAction : null}
      />

      {/* Floating Wavy Circular Back Arrow at Bottom-Left (visible everywhere except Home base, Start Guide, and Starter Bundle) */}
      <FloatingBackButton
        visible={
          !isOnboardingOpen &&
          !isStarterBundleOpen &&
          (activeTab !== 'home' || hasRegisteredBackAction)
        }
        onBack={handleGoBackOnce}
        isGenreMixing={activeTab === 'lists' && Boolean(genreMixAction && genreMixAction.genreCount > 0) && !hasRegisteredBackAction}
      />

      {/* Swap Navigation Layout Confirmation Modal */}
      <SwapNavModal
        isOpen={isSwapNavConfirmOpen}
        onClose={handleCloseSwapConfirm}
        onConfirmSwap={handleConfirmSwapNav}
        isCurrentlySwapped={isSwappedNav}
      />

      {/* Offline Toast Indicator (shown in Offline Local Artwork mode when offline) */}
      <OfflineToast hidden={!isOnline && settings.imageStorageMode !== 'offline'} />

      {/* Full-Screen Offline Screen (shown ONLY in Online Cloud Artwork mode when offline) */}
      <OfflineScreen isOpen={!isOnline && settings.imageStorageMode !== 'offline'} />

      {/* PWA Application Update Notification */}
      <UpdateNotification
        hasUpdate={hasUpdate}
        isUpdating={isUpdating}
        onUpdate={applyUpdate}
        onDismiss={dismissUpdate}
      />

      {/* Double Back Toast Notification */}
      {backToastMessage && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#282C1B] text-[#FAF8F2] text-xs font-semibold shadow-xl border border-white/10 animate-fade-in pointer-events-none">
          {backToastMessage}
        </div>
      )}

      {/* Movie / Series Cinematic Preview Modal */}
      <MoviePreviewModal
        item={selectedMedia}
        isOpen={selectedMedia !== null}
        onClose={handleClosePreview}
        userState={selectedMediaState}
        customLists={customLists}
        backdropOpacity={settings.backdropOpacity}
        colorScheme={settings.colorScheme}
        appTheme={settings.theme}
        onHydrateDetails={hydrateMediaDetails}
        onToggleWatchlist={toggleWatchlist}
        onToggleWatched={toggleWatched}
        onMarkWatched={markWatched}
        onMarkWatching={markWatching}
        onRemoveFromWatchlist={removeFromWatchlist}
        onDismissFromWatching={dismissFromWatching}
        onAddMediaToLibrary={addMediaToLibrary}
        onToggleFavorite={toggleFavorite}
        onSetRating={setPersonalRating}
        onSetNotes={setNotes}
        onSetProgress={setProgress}
        onToggleTVEpisode={toggleTVEpisode}
        onToggleSeasonEpisodes={toggleSeasonEpisodes}
        onAddItemToList={addItemToList}
        onRemoveItemFromList={removeItemFromList}
        onOpenImdbPreview={handleOpenImdbPreview}
        mediaItems={mediaItems}
        userStates={userStates}
        onSelectMedia={setSelectedMedia}
        onRegisterBackHandler={handleRegisterPreviewBackHandler}
        posterGlowEnabled={settings.tweaks?.previewPosterGlow !== false}
        onTogglePosterGlow={handleTogglePosterGlow}
        posterGlowContrast={settings.tweaks?.previewPosterGlowContrast ?? 1.0}
        onChangePosterGlowContrast={handleChangePosterGlowContrast}
        showPosterCard={effectiveShowPosterCard}
        onToggleShowPosterCard={handleToggleShowPosterCard}
        titleCardSize={settings.tweaks?.previewTitleCardSize ?? 100}
        onChangeTitleCardSize={handleChangePreviewTitleCardSize}
        similarTitlesLayout={settings.tweaks?.similarTitlesLayout === 'horizontal' ? 'horizontal' : 'vertical'}
        onChangeSimilarTitlesLayout={handleChangeSimilarTitlesLayout}
      />

      {/* Universal Search Modal with Plus/Tick Actions */}
      <SearchModal
        isOpen={isSearchOpen}
        onClose={handleCloseSearch}
        onSelectMedia={setSelectedMedia}
        localMediaItems={mediaItems}
        tmdbApiKey={settings.tmdbApiKey}
        omdbApiKey={settings.omdbApiKey}
        onAddMediaToLibrary={addMediaToLibrary}
        userStates={userStates}
        onToggleWatchlist={toggleWatchlist}
        onToggleWatched={toggleWatched}
        onOpenImdbPreview={handleOpenImdbPreview}
      />

      {/* IMDb Movie & TV Series Link Preview Modal */}
      <ImdbPreviewModal
        isOpen={isImdbPreviewOpen}
        onClose={handleCloseImdbPreview}
        initialInput={imdbPreviewInput}
        customApiKey={settings.omdbApiKey}
        onSelectMedia={setSelectedMedia}
        onAddMediaToLibrary={addMediaToLibrary}
        onToggleWatchlist={toggleWatchlist}
        userStates={userStates}
        mediaItems={mediaItems}
      />

      {/* Random Pick Modal */}
      <RandomModal
        item={randomModalItem}
        isOpen={randomModalItem !== null}
        onClose={handleCloseRandomModal}
        onSelectMedia={setSelectedMedia}
        onPickAnother={handleTriggerRandomGlobal}
        userState={randomModalItem ? resolveStateForMediaItem(randomModalItem, userStates) : undefined}
        userStates={userStates}
        candidatePool={randomModalPool.length > 0 ? randomModalPool : mediaItems}
        customLists={customLists}
        onAddItemToList={addItemToList}
        onRemoveItemFromList={removeItemFromList}
        onCreateList={createCustomList}
        onToggleFavorite={toggleFavorite}
      />

      {/* Once-a-Day Bottom-Right Daily Recommended Card Swipe Proposal */}
      <DailySwipePromptCard
        isOpen={
          isDailySwipePromptVisible &&
          !isDailySwipeOpen &&
          !isOnboardingOpen &&
          !isStarterBundleOpen &&
          selectedMedia === null &&
          !isSearchOpen
        }
        onOpenDeck={() => {
          setIsDailySwipePromptVisible(false);
          setIsDailySwipeOpen(true);
        }}
        onSkip={() => setIsDailySwipePromptVisible(false)}
      />

      {/* Daily Stacked Card Swipe Discovery Window */}
      <DailySwipeDeckModal
        isOpen={isDailySwipeOpen}
        onClose={() => setIsDailySwipeOpen(false)}
        mediaItems={mediaItems}
        userStates={userStates}
        onAddToWatchlist={toggleWatchlist}
        onMarkWatched={markWatched}
        onToggleFavorite={toggleFavorite}
        onSelectMedia={item => {
          setSelectedMedia(item);
        }}
        onGoToHome={() => {
          setIsDailySwipeOpen(false);
          handleSelectTab('home', { scrollToTop: true });
        }}
        onGoToRecommendations={() => {
          const currentSections: HomeSectionsConfig = {
            ...DEFAULT_HOME_SECTIONS,
            ...settings.homeSections,
          };
          if (currentSections.showExplore === false) {
            handleUpdateHomeSections({
              ...currentSections,
              showExplore: true,
            });
          }
          setIsDailySwipeOpen(false);
          handleSelectTab('home', { scrollToTop: false });
          setTimeout(() => {
            const target = document.getElementById('explore-recommendations');
            if (target) {
              target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            } else {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }, 140);
        }}
      />

      {/* Global In-App Incoming Transfer Alert (LocalSend Style) */}
      {globalIncomingTransfer && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-11/12 max-w-md p-4 rounded-3xl bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] border border-black/10 dark:border-white/10 shadow-2xl animate-scale-up text-left space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-black/10 dark:bg-white/10 flex items-center justify-center font-black shrink-0">
                <Wifi className="w-4 h-4 text-[var(--accent-primary)] animate-pulse" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">Local Wi-Fi Transfer</div>
                <div className="text-sm font-black truncate">{globalIncomingTransfer.sourceDevice.deviceName}</div>
              </div>
            </div>
            <span className="font-mono text-xs font-black px-2.5 py-1 rounded-full bg-[var(--accent-primary)] text-[var(--bg-primary)] shrink-0">
              {globalIncomingTransfer.summary.totalChanges} changes
            </span>
          </div>

          <p className="text-xs opacity-90 leading-relaxed">
            wants to send {globalIncomingTransfer.summary.totalChanges} library changes ({globalIncomingTransfer.summary.detailPoints.slice(0, 2).join(', ') || 'new items & ratings'}).
          </p>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={handleGlobalAcceptTransfer}
              className="flex-1 py-2.5 px-3 rounded-xl bg-[var(--accent-primary)] text-[var(--bg-primary)] font-black text-xs transition active:scale-95 shadow-xs flex items-center justify-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5 stroke-[3]" />
              <span>Accept & Merge</span>
            </button>
            <button
              type="button"
              onClick={handleGlobalDeclineTransfer}
              className="py-2.5 px-3 rounded-xl bg-black/10 dark:bg-white/10 font-bold text-xs transition active:scale-95 hover:bg-black/15"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {/* Sync Success Toast */}
      {syncSuccessToast && (
        <div className="fixed bottom-20 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-3 rounded-2xl bg-[var(--accent-primary)] text-[var(--bg-primary)] text-xs font-black shadow-2xl animate-slide-up flex items-center gap-2 border border-white/20">
          <Check className="w-4 h-4 stroke-[3]" />
          <span>{syncSuccessToast}</span>
        </div>
      )}

      {/* First Visit Start Guide / Onboarding Flow (includes Fullscreen Launch as Page 1) */}
      <StartGuideModal
        isOpen={isOnboardingOpen}
        onClose={handleCloseOnboarding}
        settings={settings}
        onUpdateSettings={updateSettings}
        onRestoreBackup={restoreBackup}
        onOpenLicense={handleOpenLicense}
      />

      {/* Separate First-Visit Home Starter Bundle Download Proposal */}
      <StarterBundleModal
        isOpen={isStarterBundleOpen}
        onClose={handleCloseStarterBundle}
        onRestoreBackup={restoreBackup}
      />

      {/* GNU General Public License v3.0 Modal */}
      <LicenseModal
        isOpen={isLicenseModalOpen}
        onClose={handleCloseLicense}
      />
    </div>
  );
}
