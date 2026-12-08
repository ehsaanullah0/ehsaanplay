import React, { useState, useEffect, useCallback } from 'react';
import {
  UserSettings,
  MediaItem,
  DEFAULT_KEYBOARD_SHORTCUTS,
  KeyboardShortcutsConfig,
  DEFAULT_APP_TWEAKS,
  AppFontFamily,
  AVAILABLE_GEMINI_MODELS,
} from '../../types/movie';
import {
  exportLibraryBackup,
  getStorageStats,
  StorageStats,
  ImportResult,
  DEFAULT_HOME_SECTIONS,
  loadUserStates,
  loadCustomLists,
} from '../../services/storage';
import {
  getImageCacheStats,
  preCacheLibraryImages,
  clearImageCache,
  checkLibraryCacheStatus,
  getOfflineLibraryEligibleItems,
  ImageCacheStats,
  PreCacheResult,
} from '../../services/imageStorage';
import { testOMDbConnection, testOMDbSearch, DiagnosticResult } from '../../data/curatedCatalog';
import { testOMDBConnection, isOMDBConfigured } from '../../services/omdb';
import { testTMDBConnection, isTMDBConfigured } from '../../services/tmdb';
import { getProvidersHealthStatus } from '../../services/metadataFallback';
import { omdbCircuitBreaker } from '../../services/circuitBreaker';
import { usePWAInstall, useOnlineStatus, usePWAUpdate } from '../../hooks/usePWAInstall';
import { useFullscreen } from '../../hooks/useFullscreen';
import { CHANGELOG_VERSIONS } from '../../data/changelogData';
import { DeviceTransferView } from './DeviceTransferView';
import { SupabaseSyncSettingsView } from './SupabaseSyncSettingsView';
import { ResumeDatabaseView } from './ResumeDatabaseView';
import { GithubMark } from '../common/GithubMark';
import {
  Palette,
  HardDrive,
  Download,
  Upload,
  Sparkles,
  Cloud,
  Key,
  Check,
  X,
  Smartphone,
  CheckCircle2,
  Database,
  RefreshCw,
  Info,
  ExternalLink,
  Code2,
  Keyboard,
  Coffee,
  SlidersHorizontal,
  History,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  GitCommit,
  Type,
  Sun,
  Contrast,
  Sliders,
  Eye,
  EyeOff,
  AlertCircle,
  Trash2,
  Brain,
  Heart,
  Bookmark,
  CheckSquare,
  PlusCircle,
  Globe,
  Mail,
  Minimize2,
  Lightbulb,
  MousePointerClick,
  ArrowLeftRight,
  Pencil,
  RotateCcw,
  QrCode,
  Wifi,
  Compass,
  LayoutGrid,
  StretchHorizontal,
  User,
} from 'lucide-react';
import { testGeminiConnection } from '../../services/gemini';

export type SettingsTopicId =
  | 'app'
  | 'device-transfer'
  | 'supabase-sync'
  | 'resume-database'
  | 'appearance'
  | 'tweaks'
  | 'tips'
  | 'storage'
  | 'OMDb'
  | 'gemini'
  | 'shortcuts'
  | 'backup'
  | 'about';

interface SettingsViewProps {
  settings: UserSettings;
  onUpdateSettings: (partial: Partial<UserSettings>) => void;
  onDeleteAllData: () => void;
  onRestoreBackup: (json: string) => ImportResult | boolean;
  mediaItems?: MediaItem[];
  initialTopic?: SettingsTopicId | null;
  activeTopicId?: SettingsTopicId | null;
  onSelectTopic?: (topic: SettingsTopicId | null) => void;
  onRefreshData?: () => void;
  onClearCachedTitlesAndImages?: () => Promise<boolean | void> | void;
  onReplayGuide?: () => void;
  onOpenLicense?: () => void;
  onReloadAllArtwork?: (onProgress?: (count: number, total: number) => void) => Promise<{ total: number; updatedCount: number }>;
  onRemoveAllDuplicates?: () => { beforeCount: number; afterCount: number; removedCount: number };
  onOpenDailySwipe?: () => void;
  isActive?: boolean;
}

/**
 * Material 3 Expressive Category Pill Heading
 */
const SettingsSectionPill: React.FC<{
  icon?: React.ReactNode;
  label: string;
  rightSlot?: React.ReactNode;
}> = ({ icon, label, rightSlot }) => (
  <div className="flex items-center justify-between gap-2 px-0.5 pt-1">
    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--accent-secondary)] text-[var(--accent-secondary-text)] border border-[var(--border-subtle)] text-[11px] font-extrabold uppercase tracking-wider shadow-2xs">
      {icon}
      <span>{label}</span>
    </span>
    {rightSlot}
  </div>
);

/**
 * Material 3 Tactile Switch Component
 * Matches the visual design in the reference screenshots with sliding checkmark/cross knob.
 */
interface M3SwitchProps {
  checked: boolean;
  onChange: () => void;
  ariaLabel?: string;
  disabled?: boolean;
}

const M3Switch: React.FC<M3SwitchProps> = ({ checked, onChange, ariaLabel, disabled = false }) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none ${
        checked
          ? 'bg-[var(--accent-primary)]'
          : 'bg-[var(--chip-bg)] border border-[var(--border-subtle)]'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : 'active:scale-95'}`}
    >
      <span
        className={`pointer-events-none flex h-5 w-5 transform items-center justify-center rounded-full shadow-2xs transition duration-200 ease-in-out my-auto ${
          checked
            ? 'translate-x-6 bg-[var(--bg-primary)] text-[var(--accent-primary)] font-bold'
            : 'translate-x-1 bg-[var(--text-secondary)]/45 text-white'
        }`}
      >
        {checked ? (
          <Check className="w-3 h-3 stroke-[3]" />
        ) : (
          <X className="w-2.5 h-2.5 stroke-[2.5]" />
        )}
      </span>
    </button>
  );
};

/**
 * Material 3 Expressive Tactile Slider Component
 * Matches the visual style from the reference screenshot with thick track, vertical line thumb, and end-stop dot.
 */
interface M3SliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (val: number) => void;
  ariaLabel?: string;
}

const M3Slider: React.FC<M3SliderProps> = ({
  value,
  min,
  max,
  step = 0.05,
  onChange,
  ariaLabel,
}) => {
  const percentage = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));

  return (
    <div className="relative w-full py-2 flex items-center select-none">
      {/* Thick M3 Tactile Track */}
      <div className="relative w-full h-3.5 rounded-full flex items-center overflow-hidden bg-[var(--chip-bg)] border border-[var(--border-subtle)]">
        {/* Active Track */}
        <div
          className="h-full bg-[var(--accent-primary)] transition-all duration-75 rounded-l-full"
          style={{ width: `${percentage}%` }}
        />
        {/* Inactive Track */}
        <div className="h-full flex-1 bg-[var(--chip-bg)] relative">
          {/* Subtle End Stop Dot */}
          <span className="absolute right-2 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-[var(--text-secondary)]/35" />
        </div>
      </div>

      {/* M3 Vertical Pill Line Thumb */}
      <div
        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 pointer-events-none transition-all duration-75 flex items-center justify-center z-10"
        style={{ left: `${percentage}%` }}
      >
        <div className="w-1.5 h-6 rounded-full bg-[var(--accent-primary)] shadow-sm ring-2 ring-[var(--bg-primary)]" />
      </div>

      {/* Invisible Native Input for 100% Touch & Mouse Dragging + Accessibility */}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        aria-label={ariaLabel}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
      />
    </div>
  );
};

export const SettingsView: React.FC<SettingsViewProps> = React.memo(({
  settings,
  onUpdateSettings,
  onDeleteAllData,
  onRestoreBackup,
  mediaItems = [],
  initialTopic,
  activeTopicId,
  onSelectTopic,
  onRefreshData,
  onClearCachedTitlesAndImages,
  onReplayGuide,
  onOpenLicense,
  onReloadAllArtwork,
  onRemoveAllDuplicates,
  onOpenDailySwipe,
  isActive = true,
}) => {
  const [isReloadingArt, setIsReloadingArt] = useState(false);
  const [reloadArtStatus, setReloadArtStatus] = useState<string | null>(null);

  const [isDeduping, setIsDeduping] = useState(false);
  const [dedupStatus, setDedupStatus] = useState<string | null>(null);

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

  const isTitleCardVisibleInCurrentView = isDesktopViewport
    ? settings.tweaks?.previewShowPosterCardDesktop === true
    : settings.tweaks?.previewShowPosterCard !== false;

  // Collapsible desktop sidebar state (persisted in localStorage)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ehsaan_settings_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const toggleSidebarCollapse = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem('ehsaan_settings_sidebar_collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleReloadAllArtworkClick = async () => {
    if (isReloadingArt) return;
    setIsReloadingArt(true);
    setReloadArtStatus('Connecting to TMDB & OMDb to reload artwork...');
    try {
      if (onReloadAllArtwork) {
        const result = await onReloadAllArtwork((count, total) => {
          setReloadArtStatus(`Reloading artwork: ${count}/${total} titles processed...`);
        });
        setReloadArtStatus(`✓ Reload complete! Refreshed artwork for ${result.updatedCount} of ${result.total} titles.`);
      } else {
        setReloadArtStatus('✓ Artwork reloaded successfully!');
      }
    } catch {
      setReloadArtStatus('Failed to reload artwork. Please check your network connection.');
    } finally {
      setIsReloadingArt(false);
    }
  };

  const handleRemoveAllDuplicatesClick = () => {
    if (isDeduping) return;
    setIsDeduping(true);
    try {
      if (onRemoveAllDuplicates) {
        const res = onRemoveAllDuplicates();
        if (res.removedCount > 0) {
          setDedupStatus(`✓ Cleaned library! Successfully removed ${res.removedCount} duplicate title(s).`);
        } else {
          setDedupStatus('✓ Scan complete. No duplicate titles found! Library is 100% clean.');
        }
      } else {
        setDedupStatus('✓ Duplicate check completed.');
      }
    } catch {
      setDedupStatus('Failed to run duplicate cleanup.');
    } finally {
      setIsDeduping(false);
    }
  };
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const { hasUpdate, isUpdating, isChecking, checkMessage, applyUpdate, checkForUpdate } = usePWAUpdate();
  const isOnline = useOnlineStatus();
  const { isFullscreen, toggleFullscreen } = useFullscreen();
  const [storageStats, setStorageStats] = useState<StorageStats>(() => ({
    usedKb: 0,
    totalItems: mediaItems.length,
    watchedCount: 0,
    watchlistCount: 0,
    listsCount: 0,
  }));
  const [imageCacheStats, setImageCacheStats] = useState<ImageCacheStats>({ count: 0, bytes: 0, formattedSize: '0 KB' });
  const [tmdbKeyInput, setTmdbKeyInput] = useState(settings.tmdbApiKey || '');
  const [omdbKeyInput, setOmdbKeyInput] = useState(settings.omdbApiKey || '');
  const [activeApiTab, setActiveApiTab] = useState<'TMDB' | 'OMDb'>('TMDB');
  const [importFeedback, setImportFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [exportCopySuccess, setExportCopySuccess] = useState(false);
  const [tmdbCopySuccess, setTmdbCopySuccess] = useState(false);
  const [omdbCopySuccess, setOmdbCopySuccess] = useState(false);
  const [isRunningTmdbDiagnostic, setIsRunningTmdbDiagnostic] = useState(false);
  const [tmdbDiagnosticResult, setTmdbDiagnosticResult] = useState<{ ok: boolean; message: string; source?: string; latencyMs?: number; sampleCount?: number } | null>(null);
  const [isRunningOmdbDiagnostic, setIsRunningOmdbDiagnostic] = useState(false);
  const [omdbDiagnosticResult, setOmdbDiagnosticResult] = useState<DiagnosticResult | null>(null);

  // Gemini AI Integration States
  const [geminiKeyInput, setGeminiKeyInput] = useState(settings.geminiApiKey || '');
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [isTestingGemini, setIsTestingGemini] = useState(false);
  const [geminiStatus, setGeminiStatus] = useState<'not_configured' | 'connected' | 'invalid_key' | 'connection_error'>(
    settings.geminiApiKey ? 'connected' : 'not_configured'
  );
  const [geminiMessage, setGeminiMessage] = useState<string>(
    settings.geminiApiKey ? 'API key saved locally.' : 'Not Configured'
  );
  const [geminiSavedToast, setGeminiSavedToast] = useState(false);

  useEffect(() => {
    setGeminiKeyInput(settings.geminiApiKey || '');
    if (!settings.geminiApiKey) {
      setGeminiStatus('not_configured');
      setGeminiMessage('Not Configured');
    }
  }, [settings.geminiApiKey]);

  // State for older versions expand/collapse in EHSAAN PLAY section
  const [isOlderVersionsExpanded, setIsOlderVersionsExpanded] = useState(false);

  // Selected topic: on desktop default to 'app', on mobile null means topic hub menu
  const [selectedTopic, setSelectedTopic] = useState<SettingsTopicId | null>(() => {
    if (activeTopicId !== undefined) {
      return activeTopicId;
    }
    if (initialTopic !== undefined && initialTopic !== null) {
      return initialTopic;
    }
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return null;
    }
    return 'app';
  });

  useEffect(() => {
    if (activeTopicId !== undefined) {
      setSelectedTopic(activeTopicId);
    } else if (initialTopic !== undefined) {
      setSelectedTopic(initialTopic);
    }
  }, [activeTopicId, initialTopic]);

  const handleSelectTopic = (topicId: SettingsTopicId | null) => {
    setSelectedTopic(topicId);
    if (onSelectTopic) {
      onSelectTopic(topicId);
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Diagnostic state
  const [isRunningDiagnostic, setIsRunningDiagnostic] = useState(false);
  const [diagnosticResult, setDiagnosticResult] = useState<DiagnosticResult | null>(null);
  const [searchDiagnosticResult, setSearchDiagnosticResult] = useState<DiagnosticResult | null>(null);

  // Pre-cache state & results
  const [isPreCaching, setIsPreCaching] = useState(false);
  const [preCacheResult, setPreCacheResult] = useState<PreCacheResult | null>(null);

  // Offline transition confirmation state
  const [offlinePrompt, setOfflinePrompt] = useState<{ missingCount: number } | null>(null);

  // Keyboard Shortcuts state & key recorder
  const shortcuts = settings.keyboardShortcuts || DEFAULT_KEYBOARD_SHORTCUTS;
  const [recordingAction, setRecordingAction] = useState<keyof KeyboardShortcutsConfig | null>(null);

  useEffect(() => {
    if (!recordingAction) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      let key = e.key;
      if (key === ' ') key = 'Space';

      onUpdateSettings({
        keyboardShortcuts: {
          ...shortcuts,
          [recordingAction]: key,
        },
      });
      setRecordingAction(null);
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [recordingAction, shortcuts, onUpdateSettings]);

  useEffect(() => {
    if (!isActive) return;
    setStorageStats(getStorageStats());
    getImageCacheStats().then(setImageCacheStats);
  }, [isActive, mediaItems.length]);

  const handleRunDiagnostic = async () => {
    setIsRunningDiagnostic(true);
    setDiagnosticResult(null);
    setSearchDiagnosticResult(null);
    try {
      const [connRes, searchRes] = await Promise.all([
        testOMDbConnection(settings.omdbApiKey),
        testOMDbSearch(settings.omdbApiKey, 'Inception'),
      ]);
      setDiagnosticResult(connRes);
      setSearchDiagnosticResult(searchRes);
    } catch (err: unknown) {
      setDiagnosticResult({
        success: false,
        status: 0,
        message: err instanceof Error ? err.message : 'Unknown diagnostic error',
        latencyMs: 0,
      });
    } finally {
      setIsRunningDiagnostic(false);
    }
  };

  const handleRunOmdbDiagnostic = async () => {
    setIsRunningOmdbDiagnostic(true);
    setOmdbDiagnosticResult(null);
    try {
      const result = await testOMDBConnection(settings.omdbApiKey);
      setOmdbDiagnosticResult(result);
    } catch (err: unknown) {
      setOmdbDiagnosticResult({
        success: false,
        status: 0,
        message: err instanceof Error ? err.message : 'Unknown diagnostic error',
        latencyMs: 0,
      });
    } finally {
      setIsRunningOmdbDiagnostic(false);
    }
  };

  const handleRunTmdbDiagnostic = async () => {
    setIsRunningTmdbDiagnostic(true);
    setTmdbDiagnosticResult(null);
    try {
      const result = await testTMDBConnection(settings.tmdbApiKey);
      setTmdbDiagnosticResult(result);
    } catch (err: unknown) {
      setTmdbDiagnosticResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Diagnostic test failed',
      });
    } finally {
      setIsRunningTmdbDiagnostic(false);
    }
  };

  const getAllOfflineCandidateItems = useCallback(() => {
    return getOfflineLibraryEligibleItems(mediaItems, loadUserStates(), loadCustomLists());
  }, [mediaItems]);

  const executePreCache = async () => {
    const candidates = getAllOfflineCandidateItems();
    if (candidates.length === 0) return;
    setIsPreCaching(true);
    setPreCacheResult(null);
    setOfflinePrompt(null);

    const result = await preCacheLibraryImages(candidates, () => {});

    const stats = await getImageCacheStats();
    setImageCacheStats(stats);
    setPreCacheResult(result);
    setIsPreCaching(false);
    return result;
  };

  // Safe Offline Mode Switch
  const handleSelectStorageMode = async (mode: 'online' | 'offline') => {
    if (mode === 'online') {
      onUpdateSettings({ imageStorageMode: 'online' });
      setOfflinePrompt(null);
      return;
    }

    // Checking cache readiness before activating Offline mode
    const candidates = getAllOfflineCandidateItems();
    const status = await checkLibraryCacheStatus(candidates);
    if (status.isFullyCached || status.missingUrls.length === 0) {
      onUpdateSettings({ imageStorageMode: 'offline' });
      setOfflinePrompt(null);
    } else {
      setOfflinePrompt({ missingCount: status.missingUrls.length });
    }
  };

  const handlePreCacheAndActivateOffline = async () => {
    const result = await executePreCache();
    if (result && result.success) {
      onUpdateSettings({ imageStorageMode: 'offline' });
    }
  };

  // Safe Clear Cache
  const handleClearCachedImages = async () => {
    if (settings.imageStorageMode === 'offline') {
      onUpdateSettings({ imageStorageMode: 'online' });
    }
    await clearImageCache();
    const stats = await getImageCacheStats();
    setImageCacheStats(stats);
    setPreCacheResult(null);
  };

  const handleExport = () => {
    const json = exportLibraryBackup();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ehsaan-play-journal-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExportCopySuccess(true);
    setTimeout(() => setExportCopySuccess(false), 3000);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = event => {
      const content = event.target?.result as string;
      if (content) {
        const res = onRestoreBackup(content);
        if (typeof res === 'object' && res !== null) {
          setImportFeedback({
            success: res.success,
            message: res.success
              ? `Backup restored: ${res.restoredCounts?.mediaCount ?? 0} titles and ${res.restoredCounts?.listsCount ?? 0} lists.`
              : res.message,
          });
        } else {
          setImportFeedback({
            success: Boolean(res),
            message: res ? 'Backup restored successfully!' : 'Failed to restore backup file.',
          });
        }
        setStorageStats(getStorageStats());
        setTimeout(() => setImportFeedback(null), 5000);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Color schemes list (Default Orange, Olive, Blue, Pink, Purple, Mint, and Monochrome)
  const colorSchemes = [
    { id: 'orange', name: 'Default (Orange)', color: '#FFB084', secondaryColor: '#F4DF77' },
    { id: 'olive', name: 'Olive', color: '#4E562F', secondaryColor: '#E4EAB8' },
    { id: 'blue', name: 'Blue', color: '#ADC8FA', secondaryColor: '#DCC6FA' },
    { id: 'pink', name: 'Pink', color: '#EE91A0', secondaryColor: '#F2D3F5' },
    { id: 'purple', name: 'Purple', color: '#D7C5F9', secondaryColor: '#F8BBD0' },
    { id: 'mint', name: 'Mint', color: '#13635B', secondaryColor: '#7F1D1D' },
    { id: 'monochrome', name: 'Monochrome', color: '#141414', secondaryColor: '#F5F5F5', isMonochrome: true },
  ];

  // Font options for Tweaks
  const fontOptions: { id: AppFontFamily; name: string; subtitle: string }[] = [
    {
      id: 'default',
      name: 'Default',
      subtitle: 'Plus Jakarta Sans',
    },
    {
      id: 'google-sans-flex',
      name: 'Google Sans Flex',
      subtitle: 'Material 3 Variable',
    },
  ];

  type TopicCategoryId = 'changelog' | 'sync' | 'personalize' | 'storage' | 'intelligence' | 'guide' | 'app';

  // List of all Settings Topics
  const topics: {
    id: SettingsTopicId;
    category: TopicCategoryId;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'app',
      category: 'changelog',
      title: 'Changelog & Updates',
      subtitle: `Version ${CHANGELOG_VERSIONS[0]?.version || 'v2.4.8'} · Release Notes & ${isInstalled ? 'Installed PWA' : isOnline ? 'Online Ready' : 'Offline Mode'}`,
      icon: <History className="w-5 h-5 text-[var(--accent-primary)]" />,
    },
    {
      id: 'device-transfer',
      category: 'sync',
      title: 'Device Transfer',
      subtitle: 'Same-Wi-Fi direct sync (Beta) · Send or receive recent changes',
      icon: <Wifi className="w-5 h-5 text-[var(--accent-primary)]" />,
    },
    {
      id: 'supabase-sync',
      category: 'sync',
      title: 'Cloud Database & Sync',
      subtitle: 'Supabase BYOD · Email/Password Account · Live Cross-Device Sync',
      icon: <Cloud className="w-5 h-5 text-[var(--accent-primary)]" />,
    },
    {
      id: 'appearance',
      category: 'personalize',
      title: 'Appearance',
      subtitle: `Theme: ${settings.theme === 'dark-olive' ? 'Dark' : settings.theme === 'oled-black' ? 'OLED Black' : 'Warm Cream'} · Color: ${colorSchemes.find(s => s.id === (settings.colorScheme || 'orange'))?.name || 'Default (Orange)'}`,
      icon: <Palette className="w-5 h-5 text-[var(--accent-primary)]" />,
    },
    {
      id: 'tweaks',
      category: 'personalize',
      title: 'Tweaks & Shelves',
      subtitle: `Font: ${settings.tweaks?.fontFamily === 'google-sans-flex' ? 'Google Sans Flex' : 'Default'}${settings.tweaks?.roundedText !== false ? ' (Rounded)' : ''} · Shelves & Gestures`,
      icon: <SlidersHorizontal className="w-5 h-5 text-[var(--accent-primary)]" />,
    },
    {
      id: 'storage',
      category: 'storage',
      title: 'Storage & Offline',
      subtitle: `${settings.imageStorageMode === 'offline' ? 'Offline Local Artwork' : 'Online Cloud Stream'} · ${imageCacheStats.formattedSize}`,
      icon: <Database className="w-5 h-5 text-[var(--accent-primary)]" />,
    },
    {
      id: 'backup',
      category: 'storage',
      title: 'Backup & Restore',
      subtitle: `Journal: ~${storageStats.usedKb} KB · Titles: ${storageStats.totalItems} · Lists: ${storageStats.listsCount}`,
      icon: <HardDrive className="w-5 h-5 text-[var(--accent-primary)]" />,
    },
    {
      id: 'OMDb',
      category: 'intelligence',
      title: 'API & Diagnostics (TMDB / OMDb)',
      subtitle: `${settings.tmdbApiKey ? 'TMDB Custom' : 'TMDB Primary'} · ${settings.omdbApiKey || isOMDBConfigured() ? 'OMDb Fallback Active' : 'OMDb Fallback Ready'}`,
      icon: <Key className="w-5 h-5 text-[var(--accent-primary)]" />,
    },
    {
      id: 'gemini',
      category: 'intelligence',
      title: 'Gemini AI Integration',
      subtitle: settings.geminiApiKey
        ? 'Gemini API Key Configured · Trending Genres Ready'
        : 'Connect personal key to generate Top 50 collections',
      icon: <Sparkles className="w-5 h-5 text-[var(--accent-primary)]" />,
    },
    {
      id: 'tips',
      category: 'guide',
      title: 'Tips & Tricks',
      subtitle: 'Long-press gestures, shelf editing & power shortcuts',
      icon: <Lightbulb className="w-5 h-5 text-[var(--accent-primary)]" />,
    },
    {
      id: 'shortcuts',
      category: 'guide',
      title: 'Keyboard Shortcuts',
      subtitle: `Back: ${shortcuts.goBack}, Home: ${shortcuts.goHome}, Search: ${shortcuts.openSearch}`,
      icon: <Keyboard className="w-5 h-5 text-[var(--accent-primary)]" />,
    },
    {
      id: 'about',
      category: 'app',
      title: 'About',
      subtitle: `EHSAAN PLAY ${CHANGELOG_VERSIONS[0]?.version || 'v2.4.8'} · Ecosystem · Open Source · Support`,
      icon: <Info className="w-5 h-5 text-[var(--accent-primary)]" />,
    },
  ];

  const topicGroups: {
    id: TopicCategoryId;
    label: string;
    icon: React.ReactNode;
  }[] = [
    { id: 'changelog', label: 'Changelog & Updates', icon: <History className="w-3.5 h-3.5" /> },
    { id: 'sync', label: 'Sync & Cloud', icon: <Cloud className="w-3.5 h-3.5" /> },
    { id: 'personalize', label: 'Appearance & Layout', icon: <Palette className="w-3.5 h-3.5" /> },
    { id: 'storage', label: 'Storage & Backup', icon: <HardDrive className="w-3.5 h-3.5" /> },
    { id: 'intelligence', label: 'APIs & AI', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'guide', label: 'Tips & Controls', icon: <Lightbulb className="w-3.5 h-3.5" /> },
    { id: 'app', label: 'Application', icon: <Smartphone className="w-3.5 h-3.5" /> },
  ];

  // Active topic object for desktop / sub-page view
  const currentTopic = topics.find(t => t.id === selectedTopic) || topics[0];

  // Render Inner Content for a Selected Topic (Material 3 Clean Minimal Grouped Layout)
  const renderTopicContent = (topicId: SettingsTopicId) => {
    switch (topicId) {
      case 'device-transfer':
        return <DeviceTransferView onRefreshData={onRefreshData} />;

      case 'supabase-sync':
        return (
          <SupabaseSyncSettingsView
            onRefreshData={onRefreshData}
            onOpenResumePage={() => handleSelectTopic('resume-database')}
          />
        );

      case 'resume-database':
        return (
          <ResumeDatabaseView
            onBack={() => handleSelectTopic('supabase-sync')}
            onConnectionRestored={() => {
              if (onRefreshData) onRefreshData();
            }}
            onRefreshData={onRefreshData}
            isSubpage={true}
          />
        );

      case 'appearance':
        return (
          <div className="space-y-4">
            <SettingsSectionPill icon={<Palette className="w-3.5 h-3.5" />} label="Theme & Color Palette" />

            {/* Card Group 1: Theme & Color Palette */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs divide-y divide-[var(--border-subtle)] overflow-hidden">
              {/* Theme Segmented Bubble Selector */}
              <div className="p-4 sm:p-5 flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <Sun className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
                  <div className="font-bold text-sm text-[var(--text-primary)]">Theme</div>
                </div>

                {/* Pill Bubbles */}
                <div className="grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-[var(--chip-bg)] border border-[var(--border-subtle)]">
                  {[
                    { id: 'cream' as const, label: 'Warm Cream' },
                    { id: 'dark-olive' as const, label: 'Dark Olive' },
                    { id: 'oled-black' as const, label: 'OLED Black' },
                  ].map(t => {
                    const isActive = settings.theme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onUpdateSettings({ theme: t.id })}
                        className={`py-2 px-2 sm:px-3 rounded-xl text-xs font-bold transition-all text-center truncate active:scale-95 ${
                          isActive
                            ? 'bg-[var(--accent-primary)] text-[var(--bg-primary)] shadow-xs'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Color Scheme Palette Row (Matching Screenshot 1) */}
              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center gap-3">
                  <Palette className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
                  <div>
                    <div className="font-bold text-sm text-[var(--text-primary)]">Color scheme</div>
                    <div className="text-xs text-[var(--text-secondary)] font-medium">
                      {colorSchemes.find(s => s.id === (settings.colorScheme || 'orange'))?.name || 'Default (Orange)'}
                    </div>
                  </div>
                </div>

                {/* Swatch Squircle Rail (Full-width 7-color palette matching Material 3 & Monochrome themes) */}
                <div data-keep-color="true" className="grid grid-cols-4 sm:grid-cols-7 gap-2 sm:gap-2.5 w-full py-1">
                  {colorSchemes.map(scheme => {
                    const isSelected =
                      (settings.colorScheme || 'orange') === scheme.id ||
                      (scheme.id === 'orange' && (settings.colorScheme === 'default' || !settings.colorScheme));
                    return (
                      <button
                        key={scheme.id}
                        type="button"
                        onClick={() => onUpdateSettings({ colorScheme: scheme.id })}
                        aria-label={`Select ${scheme.name} color scheme`}
                        style={
                          scheme.isMonochrome
                            ? { background: 'linear-gradient(135deg, #121212 50%, #F5F5F5 50%)' }
                            : { backgroundColor: scheme.color }
                        }
                        className={`relative w-full h-11 rounded-2xl shrink-0 transition-all flex items-center justify-center shadow-xs active:scale-95 border ${
                          isSelected
                            ? 'border-2 border-[var(--accent-primary)] scale-105 shadow-md'
                            : 'border-black/15 hover:scale-102 opacity-90 hover:opacity-100'
                        }`}
                      >
                        {isSelected && (
                          <span className="w-5 h-5 rounded-full bg-[var(--accent-primary)] text-[var(--bg-primary)] flex items-center justify-center shadow-2xs border border-white/25">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Backdrop Opacity Slider Row (Matching Screenshot 2) */}
              <div className="p-4 sm:p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Sliders className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
                    <div>
                      <div className="font-bold text-sm text-[var(--text-primary)]">Backdrop opacity</div>
                      <div className="text-xs text-[var(--text-secondary)]">Glass overlay density</div>
                    </div>
                  </div>
                  <span className="text-sm font-extrabold text-[var(--text-primary)] tabular-nums font-mono">
                    {Math.round((settings.backdropOpacity ?? 0.8) * 100)}%
                  </span>
                </div>

                <M3Slider
                  min={0.2}
                  max={1.0}
                  step={0.05}
                  value={settings.backdropOpacity ?? 0.8}
                  onChange={val => onUpdateSettings({ backdropOpacity: val })}
                  ariaLabel="Backdrop opacity"
                />
              </div>

              {/* Pure Black Dark Theme Toggle */}
              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="flex items-center gap-3 pr-3">
                  <Contrast className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
                  <div>
                    <div className="font-bold text-sm text-[var(--text-primary)]">Black theme</div>
                    <div className="text-xs text-[var(--text-secondary)]">Pure #000000 black for OLED screens</div>
                  </div>
                </div>
                <M3Switch
                  checked={settings.theme === 'oled-black'}
                  onChange={() =>
                    onUpdateSettings({
                      theme: settings.theme === 'oled-black' ? 'dark-olive' : 'oled-black',
                    })
                  }
                  ariaLabel="Toggle pure black OLED theme"
                />
              </div>
            </div>

            <SettingsSectionPill icon={<Eye className="w-3.5 h-3.5" />} label="Preview & Hero Layout" />

            {/* Card Group 2: Preview & Hero Layout */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs divide-y divide-[var(--border-subtle)] overflow-hidden">
              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="flex items-center gap-3 pr-3">
                  <Eye className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
                  <div>
                    <div className="font-bold text-sm text-[var(--text-primary)]">Preview button style</div>
                    <div className="text-xs text-[var(--text-secondary)]">Display mode for hero action buttons</div>
                  </div>
                </div>

                {/* Bubble toggle: Full Labels vs Icon Only */}
                <div className="flex p-1 rounded-xl bg-[var(--chip-bg)] border border-[var(--border-subtle)] shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        const saved = localStorage.getItem('ehsaan_hero_customizer_v1');
                        const parsed = saved ? JSON.parse(saved) : {};
                        localStorage.setItem('ehsaan_hero_customizer_v1', JSON.stringify({ ...parsed, buttonDisplayMode: 'full' }));
                      } catch {
                        // ignore
                      }
                      onUpdateSettings({ previewButtonFormat: 'full' });
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition active:scale-95 ${
                      settings.previewButtonFormat === 'full'
                        ? 'bg-[var(--accent-primary)] text-[var(--bg-primary)] shadow-2xs'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Full
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        const saved = localStorage.getItem('ehsaan_hero_customizer_v1');
                        const parsed = saved ? JSON.parse(saved) : {};
                        localStorage.setItem('ehsaan_hero_customizer_v1', JSON.stringify({ ...parsed, buttonDisplayMode: 'icon' }));
                      } catch {
                        // ignore
                      }
                      onUpdateSettings({ previewButtonFormat: 'icon-only' });
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition active:scale-95 ${
                      settings.previewButtonFormat !== 'full'
                        ? 'bg-[var(--accent-primary)] text-[var(--bg-primary)] shadow-2xs'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    Icons
                  </button>
                </div>
              </div>
            </div>
          </div>
        );

      case 'tweaks':
        return (
          <div className="space-y-4">
            <SettingsSectionPill icon={<RefreshCw className="w-3.5 h-3.5" />} label="Library Maintenance" />

            {/* Card Group 0: Library Maintenance (Reload Artwork & Deduplication) */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs divide-y divide-[var(--border-subtle)] overflow-hidden">
              {/* Action 1: Reload All Movies & Series Album Art / Banners */}
              <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[var(--accent-primary)]" />
                    <span>Reload All Album Art & Banners</span>
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                    Re-fetch high-resolution poster artwork, backdrops, and cover banners for all movies and series in your library from TMDB & OMDb.
                  </div>
                  {reloadArtStatus && (
                    <div className="mt-2 text-xs font-semibold text-[var(--accent-primary)] flex items-center gap-1.5 animate-fade-in">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{reloadArtStatus}</span>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleReloadAllArtworkClick}
                  disabled={isReloadingArt}
                  className="px-4 py-2.5 rounded-2xl bg-[var(--chip-bg)] hover:bg-[var(--border-subtle)] text-[var(--text-primary)] font-bold text-xs border border-[var(--border-subtle)] transition active:scale-95 disabled:opacity-50 flex items-center gap-2 shrink-0 self-start sm:self-center cursor-pointer shadow-xs"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent-primary)] ${isReloadingArt ? 'animate-spin' : ''}`} />
                  <span>{isReloadingArt ? 'Reloading Artwork...' : 'Reload All Artwork'}</span>
                </button>
              </div>

              {/* Action 2: Remove All Duplicates in One Click */}
              <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                    <Database className="w-4 h-4 text-[var(--accent-primary)]" />
                    <span>Remove All Duplicates (One-Click)</span>
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                    Scan your saved library, watchlist, and custom collections to automatically merge and remove all duplicate movie or series titles in one click.
                  </div>
                  {dedupStatus && (
                    <div className="mt-2 text-xs font-semibold text-[var(--accent-primary)] flex items-center gap-1.5 animate-fade-in">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{dedupStatus}</span>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleRemoveAllDuplicatesClick}
                  disabled={isDeduping}
                  className="px-4 py-2.5 rounded-2xl bg-[var(--accent-primary)] text-[var(--bg-primary)] font-bold text-xs hover:opacity-90 transition active:scale-95 disabled:opacity-50 flex items-center gap-2 shrink-0 self-start sm:self-center cursor-pointer shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isDeduping ? 'Cleaning Duplicates...' : 'Remove All Duplicates'}</span>
                </button>
              </div>
            </div>

            <SettingsSectionPill icon={<Type className="w-3.5 h-3.5" />} label="Typography" />

            {/* Card Group 1: Typography (Font Family) */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs divide-y divide-[var(--border-subtle)] overflow-hidden">
              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center gap-3">
                  <Type className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
                  <div>
                    <div className="font-bold text-sm text-[var(--text-primary)]">Typography</div>
                    <div className="text-xs text-[var(--text-secondary)]">Select app-wide font family</div>
                  </div>
                </div>

                {/* Font Bubbles */}
                <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-[var(--chip-bg)] border border-[var(--border-subtle)]">
                  {fontOptions.map(font => {
                    const isSelected = (settings.tweaks?.fontFamily || 'google-sans-flex') === font.id;
                    return (
                      <button
                        key={font.id}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            tweaks: {
                              ...DEFAULT_APP_TWEAKS,
                              ...settings.tweaks,
                              fontFamily: font.id,
                            },
                          })
                        }
                        className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all text-center truncate active:scale-95 ${
                          isSelected
                            ? 'bg-[var(--accent-primary)] text-[var(--bg-primary)] shadow-xs'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {font.name}
                      </button>
                    );
                  })}
                </div>

                {/* Coming More Hint */}
                <div className="flex items-center gap-2 pt-1 text-[11px] text-[var(--text-secondary)]">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                  <span>More typefaces coming: Cabinet Grotesk, Inter Tight, Satoshi, Literata</span>
                </div>
              </div>

              {/* Rounded Text Toggle for Material Expressive UI */}
              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                    <span>Rounded Text</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-[var(--accent-secondary)] text-[var(--accent-secondary-text)]">
                      Expressive
                    </span>
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Enable soft, rounded letterforms across headings, buttons, and labels to make the UI more Material Expressive
                  </div>
                </div>
                <M3Switch
                  checked={settings.tweaks?.roundedText !== false}
                  onChange={() =>
                    onUpdateSettings({
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        roundedText: settings.tweaks?.roundedText === false,
                      },
                    })
                  }
                  ariaLabel="Toggle Rounded Text"
                />
              </div>
            </div>

            <SettingsSectionPill icon={<Sparkles className="w-3.5 h-3.5" />} label="Daily Card Swipe Discovery" />

            {/* Card Group: Daily Recommended Card Swipe Deck */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs divide-y divide-[var(--border-subtle)] overflow-hidden">
              <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="pr-2">
                  <div className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                    <span>Daily Recommended Card Swipe</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-[var(--accent-secondary)] text-[var(--accent-secondary-text)]">
                      4-Way Swipe
                    </span>
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Open the stacked card deck of fresh random titles not in your watchlist (↑ Watchlist · ↓ Reject · → Favorite · ← Watched)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenDailySwipe?.()}
                  className="px-4 py-2.5 rounded-2xl bg-[var(--accent-primary)] text-[var(--bg-primary)] font-extrabold text-xs hover:opacity-90 transition active:scale-95 flex items-center gap-2 shrink-0 self-start sm:self-center cursor-pointer shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Open Card Swipe</span>
                </button>
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Daily Bottom-Right Card Proposal</div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Show a compact card popup once a day at startup proposing to open today's fresh swipe deck
                  </div>
                </div>
                <M3Switch
                  checked={settings.tweaks?.enableDailySwipePrompt !== false}
                  onChange={() =>
                    onUpdateSettings({
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        enableDailySwipePrompt: settings.tweaks?.enableDailySwipePrompt === false,
                      },
                    })
                  }
                  ariaLabel="Toggle Daily Bottom-Right Card Proposal"
                />
              </div>
            </div>

            <SettingsSectionPill icon={<SlidersHorizontal className="w-3.5 h-3.5" />} label="Navigation & Gestures" />

            {/* Card Group 2: Navigation & Gestures (M3 Switch Rows) */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs divide-y divide-[var(--border-subtle)] overflow-hidden">
              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                    <span>Force Fullscreen OS Mode</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                      isFullscreen
                        ? 'bg-[var(--accent-primary)] text-[var(--bg-primary)]'
                        : 'bg-[var(--chip-bg)] text-[var(--text-secondary)] border border-[var(--border-subtle)]'
                    }`}>
                      {isFullscreen ? 'Active' : 'Exited'}
                    </span>
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Bypass browser navigation bars and expand UI to fill complete screen area
                  </div>
                </div>
                <M3Switch
                  checked={isFullscreen}
                  onChange={toggleFullscreen}
                  ariaLabel="Toggle Force Fullscreen OS Mode"
                />
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Auto-hide topbar</div>
                  <div className="text-xs text-[var(--text-secondary)]">Hide header on scroll down to maximize screen area</div>
                </div>
                <M3Switch
                  checked={settings.tweaks?.autoHideHeader !== false}
                  onChange={() =>
                    onUpdateSettings({
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        autoHideHeader: settings.tweaks?.autoHideHeader === false,
                      },
                    })
                  }
                  ariaLabel="Toggle auto-hide topbar"
                />
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Exchange Search & Lists</div>
                  <div className="text-xs text-[var(--text-secondary)]">Move Search to bottom navigation and Lists to top corner (or long-press Search/Lists)</div>
                </div>
                <M3Switch
                  checked={Boolean(settings.swapSearchAndLists || settings.tweaks?.swapSearchAndLists)}
                  onChange={() => {
                    const nextVal = !Boolean(settings.swapSearchAndLists || settings.tweaks?.swapSearchAndLists);
                    onUpdateSettings({
                      swapSearchAndLists: nextVal,
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        swapSearchAndLists: nextVal,
                      },
                    });
                  }}
                  ariaLabel="Toggle Exchange Search and Lists positions"
                />
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Smooth scrolling</div>
                  <div className="text-xs text-[var(--text-secondary)]">Fluid momentum scrolling across rails and carousels</div>
                </div>
                <M3Switch
                  checked={settings.tweaks?.smoothScrolling !== false}
                  onChange={() =>
                    onUpdateSettings({
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        smoothScrolling: settings.tweaks?.smoothScrolling === false,
                      },
                    })
                  }
                  ariaLabel="Toggle smooth scrolling"
                />
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Haptic & micro-animations</div>
                  <div className="text-xs text-[var(--text-secondary)]">Subtle tactile motion on buttons and tabs</div>
                </div>
                <M3Switch
                  checked={settings.tweaks?.microAnimations !== false}
                  onChange={() =>
                    onUpdateSettings({
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        microAnimations: settings.tweaks?.microAnimations === false,
                      },
                    })
                  }
                  ariaLabel="Toggle micro-animations"
                />
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Watchlist Batch Selection Button</div>
                  <div className="text-xs text-[var(--text-secondary)]">Display the 'Batch Select' pill button in the Watchlist action bar to easily multi-select, share, or delete titles</div>
                </div>
                <M3Switch
                  checked={Boolean(settings.tweaks?.showBatchSelectButton)}
                  onChange={() => {
                    const nextVal = !Boolean(settings.tweaks?.showBatchSelectButton);
                    onUpdateSettings({
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        showBatchSelectButton: nextVal,
                      },
                    });
                  }}
                  ariaLabel="Toggle Watchlist Batch Selection Button"
                />
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Long press for Watchlist Batch Selection</div>
                  <div className="text-xs text-[var(--text-secondary)]">When enabled, long-pressing on a watchlist item initiates multi-select/batch actions instead of the action popup</div>
                </div>
                <M3Switch
                  checked={Boolean(settings.tweaks?.longPressBatchSelection)}
                  onChange={() =>
                    onUpdateSettings({
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        longPressBatchSelection: !settings.tweaks?.longPressBatchSelection,
                      },
                    })
                  }
                  ariaLabel="Toggle Long Press Watchlist Batch Selection"
                />
              </div>

              {/* Watchlist Card Size Slider */}
              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-sm text-[var(--text-primary)]">Watchlist Card Size</div>
                    <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Adjust the scale of movie and series poster cards inside the Watchlist grid
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {(settings.tweaks?.watchlistCardSize ?? 100) !== 100 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            tweaks: {
                              ...DEFAULT_APP_TWEAKS,
                              ...settings.tweaks,
                              watchlistCardSize: 100,
                            },
                          })
                        }
                        className="text-[11px] font-bold text-[var(--text-secondary)] hover:text-[var(--accent-primary)] flex items-center gap-1 transition active:scale-95 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    )}
                    <span className="font-mono tabular-nums text-xs font-black px-2.5 py-1 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] border border-[var(--border-subtle)]">
                      {Math.min(120, Math.max(60, Math.round((settings.tweaks?.watchlistCardSize ?? 100) / 5) * 5))}%
                    </span>
                  </div>
                </div>

                <div className="relative h-3.5 rounded-full bg-[var(--chip-bg)] border border-[var(--border-subtle)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-75"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(
                          100,
                          (((Math.min(120, Math.max(60, settings.tweaks?.watchlistCardSize ?? 100)) - 60) / 60) * 100)
                        )
                      )}%`,
                    }}
                  />
                  <input
                    type="range"
                    min="60"
                    max="120"
                    step="5"
                    value={Math.min(120, Math.max(60, Math.round((settings.tweaks?.watchlistCardSize ?? 100) / 5) * 5))}
                    onChange={(e) =>
                      onUpdateSettings({
                        tweaks: {
                          ...DEFAULT_APP_TWEAKS,
                          ...settings.tweaks,
                          watchlistCardSize: Number(e.target.value),
                        },
                      })
                    }
                    aria-label="Watchlist Card Size"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] font-semibold tabular-nums">
                  {[60, 70, 80, 90, 100, 110, 120].map(val => (
                    <button
                      key={val}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          tweaks: {
                            ...DEFAULT_APP_TWEAKS,
                            ...settings.tweaks,
                            watchlistCardSize: val,
                          },
                        })
                      }
                      className={`cursor-pointer transition ${
                        Math.round((settings.tweaks?.watchlistCardSize ?? 100) / 5) * 5 === val
                          ? 'text-[var(--accent-primary)] font-black'
                          : 'hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {val}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Watchlist Cards Per Row Slider */}
              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-sm text-[var(--text-primary)]">Watchlist Cards Per Row</div>
                    <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Set a fixed number of cards per row (1–8) or leave on Auto for responsive layout
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {(settings.tweaks?.watchlistCardsPerRow ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            tweaks: {
                              ...DEFAULT_APP_TWEAKS,
                              ...settings.tweaks,
                              watchlistCardsPerRow: 0,
                            },
                          })
                        }
                        className="text-[11px] font-bold text-[var(--text-secondary)] hover:text-[var(--accent-primary)] flex items-center gap-1 transition active:scale-95 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Auto</span>
                      </button>
                    )}
                    <span className="font-mono tabular-nums text-xs font-black px-2.5 py-1 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] border border-[var(--border-subtle)]">
                      {(settings.tweaks?.watchlistCardsPerRow ?? 0) > 0
                        ? `${settings.tweaks?.watchlistCardsPerRow} / row`
                        : `Auto (${isDesktopViewport ? 6 : 2})`}
                    </span>
                  </div>
                </div>

                <div className="relative h-3.5 rounded-full bg-[var(--chip-bg)] border border-[var(--border-subtle)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-75"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(
                          100,
                          ((((settings.tweaks?.watchlistCardsPerRow ?? 0) > 0
                            ? (settings.tweaks?.watchlistCardsPerRow ?? 0)
                            : isDesktopViewport
                            ? 6
                            : 2) - 1) / 7) * 100
                        )
                      )}%`,
                    }}
                  />
                  <input
                    type="range"
                    min="1"
                    max="8"
                    step="1"
                    value={
                      (settings.tweaks?.watchlistCardsPerRow ?? 0) > 0
                        ? (settings.tweaks?.watchlistCardsPerRow ?? 0)
                        : isDesktopViewport
                        ? 6
                        : 2
                    }
                    onChange={(e) =>
                      onUpdateSettings({
                        tweaks: {
                          ...DEFAULT_APP_TWEAKS,
                          ...settings.tweaks,
                          watchlistCardsPerRow: Number(e.target.value),
                        },
                      })
                    }
                    aria-label="Watchlist Cards Per Row"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] font-semibold tabular-nums px-0.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map(num => {
                    const currentRowCount =
                      (settings.tweaks?.watchlistCardsPerRow ?? 0) > 0
                        ? (settings.tweaks?.watchlistCardsPerRow ?? 0)
                        : isDesktopViewport
                        ? 6
                        : 2;
                    return (
                      <button
                        key={num}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            tweaks: {
                              ...DEFAULT_APP_TWEAKS,
                              ...settings.tweaks,
                              watchlistCardsPerRow: num,
                            },
                          })
                        }
                        className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer transition ${
                          currentRowCount === num
                            ? 'bg-[var(--accent-primary)] text-[var(--bg-primary)] font-black'
                            : 'hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {num}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Recommendation Filter Bar Text Labels */}
              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Recommendation Filter Bar Labels</div>
                  <div className="text-xs text-[var(--text-secondary)]">Display text labels alongside icons (All, New Releases, Movies, Series, Top Rated) in the Explore recommendations selection bar (default is compact icons only)</div>
                </div>
                <M3Switch
                  checked={Boolean(settings.tweaks?.showExploreFilterLabels)}
                  onChange={() => {
                    const nextVal = !Boolean(settings.tweaks?.showExploreFilterLabels);
                    onUpdateSettings({
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        showExploreFilterLabels: nextVal,
                      },
                    });
                  }}
                  ariaLabel="Toggle Recommendation Filter Bar Labels"
                />
              </div>

              {/* Recommendation Source Provider */}
              <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Recommendation Source Engine</div>
                  <div className="text-xs text-[var(--text-secondary)]">Choose between TMDB trending discovery or OMDb acclaimed recommendations on the Home Explore shelf</div>
                </div>
                <div className="inline-flex p-1 rounded-full bg-[var(--chip-bg)] border border-[var(--border-subtle)] text-xs font-bold self-start sm:self-auto shrink-0 shadow-2xs">
                  <button
                    onClick={() => onUpdateSettings({ recommendationProvider: 'tmdb' })}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition active:scale-95 ${
                      (settings.recommendationProvider || 'tmdb') === 'tmdb'
                        ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] shadow-xs font-black'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] opacity-75'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
                    <span>TMDB</span>
                  </button>
                  <button
                    onClick={() => onUpdateSettings({ recommendationProvider: 'omdb' })}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition active:scale-95 ${
                      settings.recommendationProvider === 'omdb'
                        ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] shadow-xs font-black'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] opacity-75'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-[#3B82F6]" />
                    <span>OMDb</span>
                  </button>
                </div>
              </div>
            </div>

            <SettingsSectionPill icon={<LayoutGrid className="w-3.5 h-3.5" />} label="Home Shelves & Rails" />

            {/* Card Group 3: Home Shelves Visibility */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs divide-y divide-[var(--border-subtle)] overflow-hidden">

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div>
                  <div className="font-bold text-sm text-[var(--text-primary)]">Daily Mix (Watchlist)</div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">Animated random picks from your Watchlist in Material Design shapes</div>
                </div>
                <M3Switch
                  checked={settings.homeSections?.showDailyMix === true}
                  onChange={() =>
                    onUpdateSettings({
                      homeSections: {
                        ...DEFAULT_HOME_SECTIONS,
                        ...settings.homeSections,
                        showDailyMix: settings.homeSections?.showDailyMix !== true,
                      },
                    })
                  }
                  ariaLabel="Toggle Daily Mix"
                />
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div>
                  <div className="font-bold text-sm text-[var(--text-primary)]">Dashboard (Your Cinema Shelf)</div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">Library stats card and total watch time summary</div>
                </div>
                <M3Switch
                  checked={settings.homeSections?.showDashboard !== false}
                  onChange={() =>
                    onUpdateSettings({
                      homeSections: {
                        ...DEFAULT_HOME_SECTIONS,
                        ...settings.homeSections,
                        showDashboard: settings.homeSections?.showDashboard === false,
                      },
                    })
                  }
                  ariaLabel="Toggle Dashboard"
                />
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between gap-3">
                <div className="pr-2">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Explore Recommendations</div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    Active in both Online &amp; Offline Artwork modes while connected to the internet; automatically pauses with an online-only notice when offline
                  </div>
                </div>
                <M3Switch
                  checked={settings.homeSections?.showExplore !== false}
                  onChange={() => {
                    const nextVal = settings.homeSections?.showExplore === false;
                    onUpdateSettings({
                      homeSections: {
                        ...DEFAULT_HOME_SECTIONS,
                        ...settings.homeSections,
                        showExplore: nextVal,
                      },
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        showExploreShelf: nextVal,
                      },
                    });
                  }}
                  ariaLabel="Toggle Explore shelf"
                />
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="font-bold text-sm text-[var(--text-primary)]">Continue Watching Rail</div>
                <M3Switch
                  checked={settings.homeSections?.showContinueWatching !== false}
                  onChange={() => {
                    const nextVal = settings.homeSections?.showContinueWatching === false;
                    onUpdateSettings({
                      homeSections: {
                        ...DEFAULT_HOME_SECTIONS,
                        ...settings.homeSections,
                        showContinueWatching: nextVal,
                      },
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        showContinueWatching: nextVal,
                      },
                    });
                  }}
                  ariaLabel="Toggle Continue Watching rail"
                />
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="font-bold text-sm text-[var(--text-primary)]">Top 10 Movies Rail</div>
                <M3Switch
                  checked={settings.homeSections?.showTopMovies !== false}
                  onChange={() => {
                    const nextVal = settings.homeSections?.showTopMovies === false;
                    onUpdateSettings({
                      homeSections: {
                        ...DEFAULT_HOME_SECTIONS,
                        ...settings.homeSections,
                        showTopMovies: nextVal,
                      },
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        showTop10Movies: nextVal,
                      },
                    });
                  }}
                  ariaLabel="Toggle Top 10 Movies rail"
                />
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="font-bold text-sm text-[var(--text-primary)]">Top 10 Series Rail</div>
                <M3Switch
                  checked={settings.homeSections?.showTopSeries !== false}
                  onChange={() => {
                    const nextVal = settings.homeSections?.showTopSeries === false;
                    onUpdateSettings({
                      homeSections: {
                        ...DEFAULT_HOME_SECTIONS,
                        ...settings.homeSections,
                        showTopSeries: nextVal,
                      },
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        showTop10Series: nextVal,
                      },
                    });
                  }}
                  ariaLabel="Toggle Top 10 Series rail"
                />
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="font-bold text-sm text-[var(--text-primary)]">Personal Favorites Rail</div>
                <M3Switch
                  checked={settings.homeSections?.showFavorites !== false}
                  onChange={() =>
                    onUpdateSettings({
                      homeSections: {
                        ...DEFAULT_HOME_SECTIONS,
                        ...settings.homeSections,
                        showFavorites: settings.homeSections?.showFavorites === false,
                      },
                    })
                  }
                  ariaLabel="Toggle Personal Favorites rail"
                />
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="font-bold text-sm text-[var(--text-primary)]">Recently Watched Rail</div>
                <M3Switch
                  checked={settings.homeSections?.showRecentlyWatched !== false}
                  onChange={() =>
                    onUpdateSettings({
                      homeSections: {
                        ...DEFAULT_HOME_SECTIONS,
                        ...settings.homeSections,
                        showRecentlyWatched: settings.homeSections?.showRecentlyWatched === false,
                      },
                    })
                  }
                  ariaLabel="Toggle Recently Watched rail"
                />
              </div>

              {/* Personal Favorites Layout (Horizontal Rail vs Vertical Grid) */}
              <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Personal Favorites Layout</div>
                  <div className="text-xs text-[var(--text-secondary)]">Switch between horizontal scrolling rail and vertical grid on the home screen</div>
                </div>
                <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-[var(--chip-bg)] border border-[var(--border-subtle)] shrink-0 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        tweaks: {
                          ...DEFAULT_APP_TWEAKS,
                          ...settings.tweaks,
                          favoritesLayout: 'horizontal',
                        },
                      })
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                      (settings.tweaks?.favoritesLayout ?? 'horizontal') === 'horizontal'
                        ? 'bg-[var(--accent-primary)] text-[var(--bg-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <StretchHorizontal className="w-3.5 h-3.5" />
                    <span>Horizontal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        tweaks: {
                          ...DEFAULT_APP_TWEAKS,
                          ...settings.tweaks,
                          favoritesLayout: 'vertical',
                        },
                      })
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                      settings.tweaks?.favoritesLayout === 'vertical'
                        ? 'bg-[var(--accent-primary)] text-[var(--bg-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Vertical</span>
                  </button>
                </div>
              </div>

              {/* Bottom Footer Showcase Visibility */}
              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div>
                  <div className="font-bold text-sm text-[var(--text-primary)]">Bottom Footer Showcase</div>
                  <div className="text-xs text-[var(--text-secondary)]">Display open-source information and GitHub showcase at the bottom of the home screen</div>
                </div>
                <M3Switch
                  checked={settings.tweaks?.showFooterShowcase !== false}
                  onChange={() =>
                    onUpdateSettings({
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        showFooterShowcase: settings.tweaks?.showFooterShowcase === false,
                      },
                    })
                  }
                  ariaLabel="Toggle Bottom Footer Showcase"
                />
              </div>
            </div>

            <SettingsSectionPill icon={<Eye className="w-3.5 h-3.5" />} label="Preview Window & Action Buttons" />

            {/* Card Group 4: Preview Window & Action Buttons */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs divide-y divide-[var(--border-subtle)] overflow-hidden">

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="flex items-center gap-2.5 font-bold text-sm text-[var(--text-primary)]">
                    {isTitleCardVisibleInCurrentView ? (
                      <Eye className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                    ) : (
                      <EyeOff className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                    )}
                    <span>Title Image Card</span>
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Hide the poster card in the preview hero to adjust all details to the bottom-left and give full space to background artwork
                  </div>
                </div>
                <M3Switch
                  checked={isTitleCardVisibleInCurrentView}
                  onChange={() =>
                    onUpdateSettings({
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        ...(isDesktopViewport
                          ? { previewShowPosterCardDesktop: !isTitleCardVisibleInCurrentView }
                          : { previewShowPosterCard: !isTitleCardVisibleInCurrentView }),
                      },
                    })
                  }
                  ariaLabel="Toggle Title Image Card in Preview"
                />
              </div>

              {/* Preview Window Title Card Size Slider */}
              <div className={`p-4 sm:p-5 space-y-3 transition-opacity ${isTitleCardVisibleInCurrentView ? 'opacity-100' : 'opacity-50'}`}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-sm text-[var(--text-primary)]">Title Card Size</div>
                    <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Increase or scale down the poster card size inside the Preview window hero
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {(settings.tweaks?.previewTitleCardSize ?? 100) !== 100 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            tweaks: {
                              ...DEFAULT_APP_TWEAKS,
                              ...settings.tweaks,
                              previewTitleCardSize: 100,
                            },
                          })
                        }
                        className="text-[11px] font-bold text-[var(--text-secondary)] hover:text-[var(--accent-primary)] flex items-center gap-1 transition active:scale-95 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    )}
                    <span className="font-mono tabular-nums text-xs font-black px-2.5 py-1 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] border border-[var(--border-subtle)]">
                      {Math.min(140, Math.max(80, Math.round((settings.tweaks?.previewTitleCardSize ?? 100) / 10) * 10))}%
                    </span>
                  </div>
                </div>

                <div className="relative h-3.5 rounded-full bg-[var(--chip-bg)] border border-[var(--border-subtle)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-75"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(
                          100,
                          (((Math.min(140, Math.max(80, settings.tweaks?.previewTitleCardSize ?? 100)) - 80) / 60) * 100)
                        )
                      )}%`,
                    }}
                  />
                  <input
                    type="range"
                    min="80"
                    max="140"
                    step="10"
                    value={Math.min(140, Math.max(80, Math.round((settings.tweaks?.previewTitleCardSize ?? 100) / 10) * 10))}
                    onChange={(e) =>
                      onUpdateSettings({
                        tweaks: {
                          ...DEFAULT_APP_TWEAKS,
                          ...settings.tweaks,
                          previewTitleCardSize: Number(e.target.value),
                        },
                      })
                    }
                    aria-label="Preview Title Card Size"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] font-semibold tabular-nums">
                  {[80, 90, 100, 110, 120, 130, 140].map(val => (
                    <button
                      key={val}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          tweaks: {
                            ...DEFAULT_APP_TWEAKS,
                            ...settings.tweaks,
                            previewTitleCardSize: val,
                          },
                        })
                      }
                      className={`cursor-pointer transition ${
                        Math.round((settings.tweaks?.previewTitleCardSize ?? 100) / 10) * 10 === val
                          ? 'text-[var(--accent-primary)] font-black'
                          : 'hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {val}%
                    </button>
                  ))}
                </div>
              </div>

              <div className={`p-4 sm:p-5 flex items-center justify-between transition-opacity ${isTitleCardVisibleInCurrentView ? 'opacity-100' : 'opacity-50'}`}>
                <div className="pr-3">
                  <div className="flex items-center gap-2.5 font-bold text-sm text-[var(--text-primary)]">
                    <Sparkles className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                    <span>Poster Adaptive Color Glow</span>
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Subtle directional glow around the movie card in the preview window matching the poster's top, bottom, and side colors
                  </div>
                </div>
                <M3Switch
                  checked={settings.tweaks?.previewPosterGlow !== false}
                  onChange={() =>
                    onUpdateSettings({
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        previewPosterGlow: settings.tweaks?.previewPosterGlow === false,
                      },
                    })
                  }
                  ariaLabel="Toggle Poster Adaptive Color Glow"
                />
              </div>

              <div className={`p-4 sm:p-5 space-y-3 transition-opacity ${settings.tweaks?.previewPosterGlow !== false ? 'opacity-100' : 'opacity-45'}`}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-sm text-[var(--text-primary)]">Poster Glow Contrast</div>
                    <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Adjust the contrast and intensity of the directional glow around preview poster cards
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {Math.abs((settings.tweaks?.previewPosterGlowContrast ?? 1.0) - 1.0) >= 0.05 &&
                      settings.tweaks?.previewPosterGlow !== false && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              tweaks: {
                                ...DEFAULT_APP_TWEAKS,
                                ...settings.tweaks,
                                previewPosterGlowContrast: 1.0,
                              },
                            })
                          }
                          className="text-[11px] font-bold text-[var(--text-secondary)] hover:text-[var(--accent-primary)] flex items-center gap-1 transition active:scale-95"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset</span>
                        </button>
                      )}
                    <span className="font-mono tabular-nums text-xs font-black px-2.5 py-1 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] border border-[var(--border-subtle)]">
                      {settings.tweaks?.previewPosterGlow !== false
                        ? `${Math.round((settings.tweaks?.previewPosterGlowContrast ?? 1.0) * 100)}%`
                        : 'OFF'}
                    </span>
                  </div>
                </div>

                <div className="relative h-3.5 rounded-full bg-[var(--chip-bg)] border border-[var(--border-subtle)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-75"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(
                          100,
                          (((settings.tweaks?.previewPosterGlowContrast ?? 1.0) - 0.25) / 1.75) * 100
                        )
                      )}%`,
                    }}
                  />
                  <input
                    type="range"
                    min="0.25"
                    max="2.0"
                    step="0.05"
                    value={settings.tweaks?.previewPosterGlowContrast ?? 1.0}
                    disabled={settings.tweaks?.previewPosterGlow === false}
                    onChange={(e) =>
                      onUpdateSettings({
                        tweaks: {
                          ...DEFAULT_APP_TWEAKS,
                          ...settings.tweaks,
                          previewPosterGlowContrast: parseFloat(e.target.value),
                        },
                      })
                    }
                    aria-label="Poster Glow Contrast"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed z-10"
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] font-semibold">
                  <span>Soft (25%)</span>
                  <span>Balanced (100%)</span>
                  <span>High Contrast (200%)</span>
                </div>
              </div>

              {/* Similar Titles Layout (Horizontal Rail vs Vertical Grid) */}
              <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Similar Titles Layout</div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    Switch between horizontal rail and vertical grid in the preview window (active in both artwork modes while connected; shows an online-only notice when offline)
                  </div>
                </div>
                <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-[var(--chip-bg)] border border-[var(--border-subtle)] shrink-0 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        tweaks: {
                          ...DEFAULT_APP_TWEAKS,
                          ...settings.tweaks,
                          similarTitlesLayout: 'horizontal',
                        },
                      })
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                      settings.tweaks?.similarTitlesLayout === 'horizontal'
                        ? 'bg-[var(--accent-primary)] text-[var(--bg-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <StretchHorizontal className="w-3.5 h-3.5" />
                    <span>Horizontal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        tweaks: {
                          ...DEFAULT_APP_TWEAKS,
                          ...settings.tweaks,
                          similarTitlesLayout: 'vertical',
                        },
                      })
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                      (settings.tweaks?.similarTitlesLayout ?? 'vertical') === 'vertical'
                        ? 'bg-[var(--accent-primary)] text-[var(--bg-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Vertical</span>
                  </button>
                </div>
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="flex items-center gap-2.5 font-bold text-sm text-[var(--text-primary)]">
                  <Heart className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>Favorite Button</span>
                </div>
                <M3Switch
                  checked={settings.tweaks?.showFavoriteButton !== false}
                  onChange={() =>
                    onUpdateSettings({
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        showFavoriteButton: settings.tweaks?.showFavoriteButton === false,
                      },
                    })
                  }
                  ariaLabel="Toggle favorite button"
                />
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="flex items-center gap-2.5 font-bold text-sm text-[var(--text-primary)]">
                  <PlusCircle className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>Add to List Button</span>
                </div>
                <M3Switch
                  checked={settings.tweaks?.showAddToListButton !== false}
                  onChange={() =>
                    onUpdateSettings({
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        showAddToListButton: settings.tweaks?.showAddToListButton === false,
                      },
                    })
                  }
                  ariaLabel="Toggle add to list button"
                />
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="flex items-center gap-2.5 font-bold text-sm text-[var(--text-primary)]">
                  <CheckSquare className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>Watched / Watching Button</span>
                </div>
                <M3Switch
                  checked={settings.tweaks?.showWatchedButton !== false}
                  onChange={() =>
                    onUpdateSettings({
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        showWatchedButton: settings.tweaks?.showWatchedButton === false,
                      },
                    })
                  }
                  ariaLabel="Toggle watched button"
                />
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="flex items-center gap-2.5 font-bold text-sm text-[var(--text-primary)]">
                  <Bookmark className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>Watchlist Button</span>
                </div>
                <M3Switch
                  checked={settings.tweaks?.showWatchlistButton !== false}
                  onChange={() =>
                    onUpdateSettings({
                      tweaks: {
                        ...DEFAULT_APP_TWEAKS,
                        ...settings.tweaks,
                        showWatchlistButton: settings.tweaks?.showWatchlistButton === false,
                      },
                    })
                  }
                  ariaLabel="Toggle watchlist button"
                />
              </div>
            </div>
          </div>
        );

      case 'tips':
        return (
          <div className="space-y-4">
            <SettingsSectionPill icon={<Lightbulb className="w-3.5 h-3.5" />} label="Guide Overview" />

            {/* Header / Intro Card */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs p-5 sm:p-6 flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] flex items-center justify-center shrink-0 border border-[var(--border-subtle)] shadow-xs">
                <Lightbulb className="w-6 h-6 stroke-[2.5]" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-black text-[var(--text-primary)] tracking-tight">
                  Pro Tips & Hidden Tricks
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Unlock the full power of EHSAAN PLAY with tactile gestures, shortcuts, and customizer tools.
                </p>
              </div>
            </div>

            <SettingsSectionPill icon={<MousePointerClick className="w-3.5 h-3.5" />} label="Gestures & Workflows" />

            {/* Responsive 2-Column Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
              {/* Tip 1: Long-Press Poster Menu */}
              <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs p-4 sm:p-5 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-black text-sm text-[var(--text-primary)]">
                      <div className="w-8 h-8 rounded-xl bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] flex items-center justify-center shrink-0">
                        <MousePointerClick className="w-4 h-4" />
                      </div>
                      <span>Quick Action Popup</span>
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--chip-bg)] text-[var(--text-secondary)]">
                      Poster
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Long-press (or right-click) any movie or TV poster to open the compact 4-button quick menu: toggle watchlist, cycle watch status, add to collections, or delete instantly.
                  </p>
                </div>
                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-bold text-[var(--accent-primary)]">
                  <span>Hold ~450ms on poster</span>
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
              </div>

              {/* Tip 2: Long-Press Search Button (Swap Layout) */}
              <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs p-4 sm:p-5 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-black text-sm text-[var(--text-primary)]">
                      <div className="w-8 h-8 rounded-xl bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] flex items-center justify-center shrink-0">
                        <ArrowLeftRight className="w-4 h-4" />
                      </div>
                      <span>Search & Lists Swap</span>
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--chip-bg)] text-[var(--text-secondary)]">
                      Layout
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Long-press the top header Search bar to exchange its position with Custom Lists. Search shifts down into the bottom navigation bar for quick thumb reach, and Lists moves to the top corner.
                  </p>
                </div>
                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-bold text-[var(--accent-primary)]">
                  <span>Hold Search or Lists icon</span>
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
              </div>

              {/* Tip 3: Shelf Pencil Edit Mode */}
              <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs p-4 sm:p-5 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-black text-sm text-[var(--text-primary)]">
                      <div className="w-8 h-8 rounded-xl bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] flex items-center justify-center shrink-0">
                        <Pencil className="w-4 h-4" />
                      </div>
                      <span>Shelf Pencil Edit</span>
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--chip-bg)] text-[var(--text-secondary)]">
                      Home
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Tap the floating pencil icon on the Home view to customize your shelves: show or hide Top 10 Movies, Top 10 Series, Continue Watching, or Explore shelves.
                  </p>
                </div>
                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-bold text-[var(--accent-primary)]">
                  <span>Home bottom-right pencil</span>
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
              </div>

              {/* Tip 4: Cinematic Preview Customizer */}
              <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs p-4 sm:p-5 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-black text-sm text-[var(--text-primary)]">
                      <div className="w-8 h-8 rounded-xl bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] flex items-center justify-center shrink-0">
                        <SlidersHorizontal className="w-4 h-4" />
                      </div>
                      <span>Preview Customizer</span>
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--chip-bg)] text-[var(--text-secondary)]">
                      Modal
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Inside any movie preview window, tap the Sliders icon in the top right to customize backdrop opacity, rearrange detail cards, and switch action buttons between full text and icon-only.
                  </p>
                </div>
                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-bold text-[var(--accent-primary)]">
                  <span>Top-right Sliders in modal</span>
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
              </div>

              {/* Tip 5: 3-Tap Watch Status Cycler */}
              <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs p-4 sm:p-5 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-black text-sm text-[var(--text-primary)]">
                      <div className="w-8 h-8 rounded-xl bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] flex items-center justify-center shrink-0">
                        <RotateCcw className="w-4 h-4" />
                      </div>
                      <span>3-Tap Status Cycle</span>
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--chip-bg)] text-[var(--text-secondary)]">
                      Library
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Tap the watch status button sequentially: 1st tap marks as Watched (Olive), 2nd tap switches to Watching in progress (Accent), and 3rd tap resets the item to unwatched.
                  </p>
                </div>
                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-bold text-[var(--accent-primary)]">
                  <span>Watched → Watching → Reset</span>
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
              </div>

              {/* Tip 6: Power Keyboard Shortcuts */}
              <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs p-4 sm:p-5 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-black text-sm text-[var(--text-primary)]">
                      <div className="w-8 h-8 rounded-xl bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] flex items-center justify-center shrink-0">
                        <Keyboard className="w-4 h-4" />
                      </div>
                      <span>Keyboard Power Keys</span>
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--chip-bg)] text-[var(--text-secondary)]">
                      Speed
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Navigate swiftly with one keystroke: press <strong>K</strong> or <strong>Ctrl/Cmd+K</strong> for search, <strong>W</strong> for Watchlist, <strong>L</strong> for Lists, <strong>H</strong> for Home, and <strong>Esc</strong> to close any popup.
                  </p>
                </div>
                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-bold text-[var(--accent-primary)]">
                  <span>K · W · L · H · Esc</span>
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
              </div>

              {/* Tip 7: Same-Wi-Fi Device Transfer */}
              <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs p-4 sm:p-5 flex flex-col justify-between space-y-3 sm:col-span-2">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-black text-sm text-[var(--text-primary)]">
                      <div className="w-8 h-8 rounded-xl bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] flex items-center justify-center shrink-0">
                        <Wifi className="w-4 h-4" />
                      </div>
                      <span>Same-Wi-Fi Device Transfer</span>
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--chip-bg)] text-[var(--text-secondary)]">
                      Local Sync
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Instantly transfer newly added movies, ratings, and watch progress to other devices on the same Wi-Fi network. No cloud accounts, QR codes, or file exports required.
                  </p>
                </div>
                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-bold text-[var(--accent-primary)]">
                  <span>Settings → Device Transfer → Send Changes</span>
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
              </div>

              {/* Tip 8: Watchlist Batch Selection */}
              <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs p-4 sm:p-5 flex flex-col justify-between space-y-3 sm:col-span-2">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-black text-sm text-[var(--text-primary)]">
                      <div className="w-8 h-8 rounded-xl bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] flex items-center justify-center shrink-0">
                        <CheckSquare className="w-4 h-4" />
                      </div>
                      <span>Watchlist Batch Selection & Curated Share</span>
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--chip-bg)] text-[var(--text-secondary)]">
                      Batch Actions
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Toggle the "Long press for Watchlist Batch Selection" option under Tweaks. Once active, long-pressing any watchlist card lets you select multiple movies or series. You can then delete them at once or export/share a custom Change-JSON containing only the selected items!
                  </p>
                </div>
                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-bold text-[var(--accent-primary)]">
                  <span>Settings → Tweaks → Long press for Watchlist Batch Selection</span>
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
              </div>

              {/* Tip 9: Hero Slideshow Adjustments */}
              <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs p-4 sm:p-5 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-black text-sm text-[var(--text-primary)]">
                      <div className="w-8 h-8 rounded-xl bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] flex items-center justify-center shrink-0">
                        <Sliders className="w-4 h-4" />
                      </div>
                      <span>Hero Slideshow Adjustments</span>
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--chip-bg)] text-[var(--text-secondary)]">
                      Tweaks
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Fine-tune the featured home slideshow under Tweaks: toggle between boxed Card View and top/sides Full-Width View, dial in dark fog opacity (0%–100%), format genres into theme-filled capsule pills, and choose standard white or adaptive title colors.
                  </p>
                </div>
                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-bold text-[var(--accent-primary)]">
                  <span>Settings → Tweaks → Hero Slideshow Controls</span>
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
              </div>

              {/* Tip 10: Expanded Vertical Favorites Section */}
              <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs p-4 sm:p-5 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-black text-sm text-[var(--text-primary)]">
                      <div className="w-8 h-8 rounded-xl bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] flex items-center justify-center shrink-0">
                        <Heart className="w-4 h-4" />
                      </div>
                      <span>Expanded Vertical Favorites</span>
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--chip-bg)] text-[var(--text-secondary)]">
                      Shelf
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Prefer viewing all saved favorites at a glance instead of scrolling horizontally? Switch Personal Favorites Layout to "Vertical" in Tweaks to render your favorites shelf as an expanded, multi-column grid directly on your home screen.
                  </p>
                </div>
                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-bold text-[var(--accent-primary)]">
                  <span>Settings → Tweaks → Favorites Layout → Vertical</span>
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
              </div>

              {/* Tip 11: Actor & Crew Profile Section */}
              <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs p-4 sm:p-5 flex flex-col justify-between space-y-3 sm:col-span-2">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-black text-sm text-[var(--text-primary)]">
                      <div className="w-8 h-8 rounded-xl bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] flex items-center justify-center shrink-0">
                        <User className="w-4 h-4" />
                      </div>
                      <span>Actor & Crew Profile Explorer</span>
                    </div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--chip-bg)] text-[var(--text-secondary)]">
                      Profiles
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Tap any actor or director in a title preview to launch their full-screen profile: view high-res portrait art, rapid cast & crew switcher rail, biography, library appearances, and their complete notable filmography. Every title card is clickable for instant preview navigation, with a top-right deep-red button to add titles directly to your watchlist.
                  </p>
                </div>
                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-bold text-[var(--accent-primary)]">
                  <span>Tap any actor/crew member in movie preview</span>
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
              </div>
            </div>
          </div>
        );

      case 'storage':
        return (
          <div className="space-y-4">
            <SettingsSectionPill icon={<HardDrive className="w-3.5 h-3.5" />} label="Local Privacy Guarantee" />

            {/* Privacy & Local Storage Guarantee Banner */}
            <div className="p-4 sm:p-5 rounded-3xl bg-[var(--accent-secondary)] text-[var(--accent-secondary-text)] border border-[var(--border-subtle)] shadow-xs space-y-1.5">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <h4 className="text-xs sm:text-sm font-black uppercase tracking-wider">
                  Privacy & Local Storage Guarantee
                </h4>
              </div>
              <p className="text-xs font-semibold leading-relaxed opacity-95">
                Your personal watchlist, library records, custom notes, and ratings never leave your local device storage. Only poster images and backdrop artworks are streamed on-demand from cloud CDNs.
              </p>
            </div>

            <SettingsSectionPill icon={<Database className="w-3.5 h-3.5" />} label="Artwork Storage & Volume" />

            {/* Card Group 1: Storage Mode */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs divide-y divide-[var(--border-subtle)] overflow-hidden">
              <div className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center gap-3">
                  <Database className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
                  <div>
                    <div className="font-bold text-sm text-[var(--text-primary)]">Artwork storage mode</div>
                    <div className="text-xs text-[var(--text-secondary)]">Choose how poster and backdrop images are loaded</div>
                  </div>
                </div>

                {/* Segmented Bubbles */}
                <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-[var(--chip-bg)] border border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => handleSelectStorageMode('online')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all text-center truncate active:scale-95 ${
                      settings.imageStorageMode !== 'offline'
                        ? 'bg-[var(--accent-primary)] text-[var(--bg-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Online Cloud Stream
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectStorageMode('offline')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all text-center truncate active:scale-95 ${
                      settings.imageStorageMode === 'offline'
                        ? 'bg-[var(--accent-primary)] text-[var(--bg-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Offline Local Artwork
                  </button>
                </div>

                {/* Clear System Behavior Explanation for Both Modes */}
                <div className="pt-2 space-y-2 text-xs text-[var(--text-secondary)] leading-relaxed">
                  <div className="p-3 rounded-2xl bg-[var(--bg-primary)]/70 border border-[var(--border-subtle)] space-y-1.5">
                    <div className="font-extrabold text-[var(--text-primary)]">
                      How Both Artwork Modes Work:
                    </div>
                    <p>
                      <span className="font-bold text-[var(--text-primary)]">• While Connected to the Internet (Both Modes):</span> Every app feature works at full capacity—including Watchlist, Custom Lists, Explore Recommendations, Similar Titles, Top 10 Trending, and Search.
                    </p>
                    <p>
                      <span className="font-bold text-[var(--text-primary)]">• Online Cloud Stream (When Internet Disconnects):</span> Uses zero local artwork storage by streaming posters on demand. If you lose internet connection, a full-screen <span className="font-semibold">You&rsquo;re Offline</span> refresh screen appears until connection is restored.
                    </p>
                    <p>
                      <span className="font-bold text-[var(--text-primary)]">• Offline Local Artwork (When Internet Disconnects):</span> Stores posters and backdrops locally <span className="font-semibold">exclusively for your Watchlist and Custom Lists</span>. If you lose internet connection, your Watchlist and Custom Lists remain completely accessible offline with full artwork, while online-only discovery sections (Explore Recommendations, Similar Titles &amp; Top 10) pause with an online-only notice.
                    </p>
                  </div>
                </div>
              </div>

              {/* Cache Stats Row */}
              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div>
                  <div className="font-bold text-sm text-[var(--text-primary)]">Cached artwork volume</div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {imageCacheStats.count} artwork files stored locally (Watchlist &amp; Custom Lists only)
                  </div>
                </div>
                <span className="text-xs font-mono font-bold px-3 py-1 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] border border-[var(--border-subtle)]">
                  {imageCacheStats.formattedSize}
                </span>
              </div>
            </div>

            {/* Offline Confirmation Alert */}
            {offlinePrompt && (
              <div className="p-4 rounded-2xl bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] text-xs space-y-2 border border-[var(--border-subtle)]">
                <div className="font-extrabold flex items-center gap-2">
                  <Sparkles className="w-4 h-4" />
                  <span>Pre-cache Required for Offline</span>
                </div>
                <p>
                  {offlinePrompt.missingCount} Watchlist &amp; Custom List artwork files are not cached yet. Pre-cache now to enable full offline viewing?
                </p>
                <div className="flex gap-2 pt-1">
                  <button
                    onClick={handlePreCacheAndActivateOffline}
                    disabled={isPreCaching}
                    className="px-4 py-1.5 rounded-full bg-[var(--accent-primary)] text-[var(--bg-primary)] font-bold text-xs hover:opacity-90 transition"
                  >
                    {isPreCaching ? 'Downloading...' : 'Pre-cache Artwork Now'}
                  </button>
                  <button
                    onClick={() => setOfflinePrompt(null)}
                    className="px-3 py-1.5 rounded-full bg-black/10 font-bold text-xs hover:bg-black/20 transition"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <SettingsSectionPill icon={<RefreshCw className="w-3.5 h-3.5" />} label="Cache Actions" />

            {/* Card Group 2: Actions */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs divide-y divide-[var(--border-subtle)] overflow-hidden">
              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Pre-cache Watchlist &amp; Custom Lists</div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    Download posters &amp; backdrops only for Watchlist and Custom Lists (excludes recommendations &amp; similar titles)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={executePreCache}
                  disabled={isPreCaching || mediaItems.length === 0}
                  className="px-4 py-2 rounded-full bg-[var(--chip-bg)] hover:bg-[var(--accent-primary)] hover:text-[var(--bg-primary)] text-[var(--text-primary)] text-xs font-bold transition border border-[var(--border-subtle)] active:scale-95 disabled:opacity-50 shrink-0"
                >
                  {isPreCaching ? 'Caching...' : 'Pre-cache'}
                </button>
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Clear image cache</div>
                  <div className="text-xs text-[var(--text-secondary)]">Free up storage while preserving watchlist metadata</div>
                </div>
                <button
                  type="button"
                  onClick={handleClearCachedImages}
                  className="px-4 py-2 rounded-full bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-xs font-bold transition border border-rose-500/20 active:scale-95 shrink-0"
                >
                  Clear
                </button>
              </div>
            </div>
          </div>
        );

      case 'app':
        return (
          <div className="space-y-4">
            <SettingsSectionPill icon={<Smartphone className="w-3.5 h-3.5" />} label="Application Status" />

            {/* Card Group 1: Application Shell & Status */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs overflow-hidden p-5 sm:p-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                      EHSAAN PLAY
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[var(--accent-secondary)] text-[var(--accent-secondary-text)]">
                      {CHANGELOG_VERSIONS[0]?.version || 'v3.0.0'}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {isInstalled ? 'Standalone PWA' : 'Distraction-free cinema journal'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {hasUpdate ? (
                    <button
                      onClick={applyUpdate}
                      disabled={isUpdating}
                      className="px-4 py-2 rounded-full bg-[var(--accent-primary)] text-[var(--bg-primary)] text-xs font-extrabold hover:opacity-90 transition active:scale-95"
                    >
                      {isUpdating ? 'Updating...' : 'Update Ready'}
                    </button>
                  ) : (
                    <button
                      onClick={checkForUpdate}
                      disabled={isChecking}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] text-xs font-bold border border-[var(--border-subtle)] active:scale-95"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 text-[var(--accent-primary)] ${isChecking ? 'animate-spin' : ''}`} />
                      <span>{isChecking ? 'Checking...' : checkMessage || 'Check Update'}</span>
                    </button>
                  )}

                  {!isInstalled && (
                    <button
                      onClick={install}
                      className="px-3.5 py-1.5 rounded-full bg-[var(--accent-primary)] text-[var(--bg-primary)] text-xs font-bold shadow-xs active:scale-95 cursor-pointer"
                    >
                      Install PWA
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Card Group 2: Latest Release Showcase (GitHub Showcase Card Style) */}
            {CHANGELOG_VERSIONS[0] && (
              <>
                <SettingsSectionPill icon={<History className="w-3.5 h-3.5" />} label="Release Notes & Archive" />
                <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs overflow-hidden p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
                  <div className="flex items-center gap-2.5">
                    <Sparkles className="w-4 h-4 text-[var(--accent-primary)]" />
                    <span className="font-extrabold text-sm text-[var(--text-primary)]">
                      Changelog & Version Notes
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href="https://ehsaan.odoo.com/support"
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open Support (ehsaan.odoo.com/support)"
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--chip-bg)] hover:bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-xs font-bold transition active:scale-95"
                    >
                      <span>Support</span>
                      <ExternalLink className="w-3 h-3 text-[var(--accent-primary)]" />
                    </a>
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent-primary)] text-[var(--bg-primary)] text-xs font-extrabold">
                      {CHANGELOG_VERSIONS[0].version} (Latest)
                    </span>
                  </div>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] space-y-3 shadow-2xs border border-[var(--border-subtle)]">
                  <div className="font-extrabold text-xs sm:text-sm flex items-center gap-2">
                    <GitCommit className="w-4 h-4 text-[var(--text-card-olive)] shrink-0" />
                    <span>{CHANGELOG_VERSIONS[0].tagline}</span>
                  </div>

                  <ul className="space-y-2 text-xs sm:text-sm font-medium leading-relaxed">
                    {CHANGELOG_VERSIONS[0].points.map((pt, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[var(--text-card-olive)] flex-none mt-0.5" />
                        <span>
                          {pt.title && <strong className="font-bold">{pt.title}: </strong>}
                          <span>{pt.description}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Older Versions Toggle */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setIsOlderVersionsExpanded(!isOlderVersionsExpanded)}
                    className="w-full flex items-center justify-between p-3.5 rounded-2xl bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] text-xs sm:text-sm font-bold transition border border-[var(--border-subtle)] active:scale-[0.99] group shadow-2xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <History className="w-4 h-4 text-[var(--text-card-yellow)] group-hover:rotate-12 transition-transform" />
                      <span>{isOlderVersionsExpanded ? 'Hide Historical Versions' : `Explore Historical Archive (${CHANGELOG_VERSIONS.length - 1} Releases: ${CHANGELOG_VERSIONS[1]?.version || 'v2.1.2'} – ${CHANGELOG_VERSIONS[CHANGELOG_VERSIONS.length - 1]?.version || 'v2.0.0'})`}</span>
                    </div>
                    <div className="w-7 h-7 rounded-full bg-[var(--bg-card-yellow)] flex items-center justify-center border border-black/10">
                      <ChevronDown className={`w-3.5 h-3.5 mono-accent-deep-red-on-card-yellow transition-transform duration-300 ${isOlderVersionsExpanded ? 'rotate-180' : ''}`} />
                    </div>
                  </button>
                </div>

                {/* Older Versions Archive */}
                {isOlderVersionsExpanded && (
                  <div className="space-y-4 pt-3 animate-fade-in divide-y divide-[var(--border-subtle)]">
                    {CHANGELOG_VERSIONS.slice(1).map(ver => (
                      <div key={ver.version} className="pt-4 space-y-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] font-extrabold text-xs">
                            {ver.version}
                          </span>
                          <span className="font-bold text-[var(--text-primary)] text-xs sm:text-sm">{ver.tagline}</span>
                        </div>
                        <ul className="space-y-1.5 text-[var(--text-secondary)] pl-2 pt-1">
                          {ver.points.map((pt, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-primary)] flex-none mt-0.5" />
                              <span>{pt.title ? <strong className="font-bold text-[var(--text-primary)]">{pt.title}: </strong> : null}{pt.description}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}

                {/* Minimal Support Footer Button inside Changelog Section */}
                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
                  <span className="text-xs text-[var(--text-secondary)] font-medium">
                    Need help, bug report, or feedback?
                  </span>
                  <a
                    href="https://ehsaan.odoo.com/support"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--chip-bg)] hover:bg-[var(--accent-primary)] hover:text-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-xs font-bold transition active:scale-95 shrink-0"
                  >
                    <span>Support · ehsaan.odoo.com/support</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
                </div>
              </>
            )}
          </div>
        );

      case 'OMDb': {
        const healthStatus = getProvidersHealthStatus(settings.tmdbApiKey, settings.omdbApiKey);
        const isOmdbActive = isOMDBConfigured(settings.omdbApiKey);

        return (
          <div className="space-y-4">
            <SettingsSectionPill icon={<Key className="w-3.5 h-3.5" />} label="Metadata Providers" />

            {/* Provider Selector Tabs (TMDB Secret Integration / OMDb) */}
            <div className="flex p-1 rounded-2xl bg-[var(--chip-bg)] border border-[var(--border-subtle)] gap-1 shadow-2xs">
              <button
                type="button"
                onClick={() => setActiveApiTab('TMDB')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                  activeApiTab === 'TMDB'
                    ? 'bg-[var(--bg-surface-card)] text-[var(--accent-primary)] shadow-xs border border-[var(--border-subtle)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Key className="w-3.5 h-3.5" />
                <span>TMDB (Secret Integration)</span>
                <span className="w-2 h-2 rounded-full bg-red-800 animate-pulse" title="TMDB Proxy Active" />
              </button>
              <button
                type="button"
                onClick={() => setActiveApiTab('OMDb')}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                  activeApiTab === 'OMDb'
                    ? 'bg-[var(--bg-surface-card)] text-[var(--accent-primary)] shadow-xs border border-[var(--border-subtle)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                <span>OMDb API (Fallback)</span>
                {isOmdbActive && (
                  <span className="w-2 h-2 rounded-full bg-blue-800" title="OMDb Configured" />
                )}
              </button>
            </div>

            <SettingsSectionPill icon={<Sparkles className="w-3.5 h-3.5" />} label="Failover & Health" />

            {/* Provider Health & Circuit Overview */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] p-4 sm:p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span className="font-bold text-xs uppercase tracking-wider text-[var(--text-primary)]">
                    Dual-Provider Failover Engine
                  </span>
                </div>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full font-bold bg-[var(--chip-bg)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                  Automatic Failover
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                EHSAAN PLAY uses TMDB (via secure server-side proxy secret integration) as the primary provider for high-resolution posters, backdrops, actor credits, and trending media, with OMDb as an automatic failover provider.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
                <div className="p-3 rounded-2xl bg-[var(--chip-bg)]/60 border border-[var(--border-subtle)] space-y-1">
                  <div className="flex items-center justify-between font-bold text-[var(--text-primary)]">
                    <span>TMDB (Primary)</span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-red-800 font-extrabold">
                      <span className="w-1.5 h-1.5 rounded-full bg-red-800" />
                      {healthStatus.tmdb.state}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {healthStatus.tmdb.message}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-[var(--chip-bg)]/60 border border-[var(--border-subtle)] space-y-1">
                  <div className="flex items-center justify-between font-bold text-[var(--text-primary)]">
                    <span>OMDb (Fallback)</span>
                    <span className={`inline-flex items-center gap-1 text-[11px] font-extrabold ${isOmdbActive ? 'text-blue-800' : 'text-amber-600'}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${isOmdbActive ? 'bg-blue-800' : 'bg-amber-600'}`} />
                      {isOmdbActive ? healthStatus.omdb.state : 'Standby'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {isOmdbActive ? healthStatus.omdb.message : 'Optional fallback key not configured'}
                  </div>
                </div>
              </div>
            </div>

            {/* Tab 1: TMDB API Details */}
            {activeApiTab === 'TMDB' && (
              <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs divide-y divide-[var(--border-subtle)] overflow-hidden">
                <div className="p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Key className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
                      <div>
                        <div className="font-bold text-sm text-[var(--text-primary)]">TMDB Secret Integration</div>
                        <div className="text-xs text-[var(--text-secondary)]">Server-side proxy (/api/tmdb) using environment secret key</div>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-red-800/10 text-red-800 border border-red-800/20 text-[11px] font-bold">
                      Secret Proxy Active
                    </span>
                  </div>

                  <div className="p-3 rounded-2xl bg-[var(--chip-bg)]/50 border border-[var(--border-subtle)] flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-[var(--text-primary)]">Environment Secret (TMDB_API_KEY)</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Server-side proxy route `/api/tmdb` secures API calls automatically.
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                      Configured
                    </span>
                  </div>

                  <div className="space-y-2 pt-1">
                    <label className="text-xs font-bold text-[var(--text-secondary)]">
                      Custom TMDB API Key (Optional Override)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={tmdbKeyInput}
                        onChange={e => setTmdbKeyInput(e.target.value)}
                        placeholder="Enter custom TMDB v3 Key (Leave empty to use server secret)"
                        className="flex-1 px-4 py-2 rounded-xl bg-[var(--chip-bg)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateSettings({ tmdbApiKey: tmdbKeyInput.trim() || undefined });
                          setTmdbCopySuccess(true);
                          setTimeout(() => setTmdbCopySuccess(false), 2000);
                        }}
                        className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--bg-primary)] text-xs font-bold transition active:scale-95 shrink-0 shadow-xs"
                      >
                        Save
                      </button>
                    </div>
                    {tmdbCopySuccess && <p className="text-xs text-red-800 font-bold">TMDB API Key saved successfully!</p>}
                  </div>
                </div>

                {/* TMDB Health Diagnostic */}
                <div className="p-4 sm:p-5 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-sm text-[var(--text-primary)]">TMDB Secret Proxy Diagnostic</div>
                    <div className="text-xs text-[var(--text-secondary)]">Test server-side secret proxy connectivity, CDN status & query response</div>
                  </div>

                  <button
                    type="button"
                    onClick={handleRunTmdbDiagnostic}
                    disabled={isRunningTmdbDiagnostic}
                    className="px-4 py-2 rounded-full bg-[var(--chip-bg)] hover:bg-[var(--accent-primary)] hover:text-[var(--bg-primary)] text-[var(--text-primary)] text-xs font-bold transition border border-[var(--border-subtle)] active:scale-95 disabled:opacity-50 shrink-0"
                  >
                    {isRunningTmdbDiagnostic ? 'Testing...' : 'Run Test'}
                  </button>
                </div>

                {tmdbDiagnosticResult && (
                  <div className="p-4 bg-[var(--chip-bg)]/40 flex items-center gap-3 border-t border-[var(--border-subtle)]">
                    {tmdbDiagnosticResult.ok ? (
                      <CheckCircle2 className="w-5 h-5 text-red-800 shrink-0" />
                    ) : (
                      <X className="w-5 h-5 text-rose-500 shrink-0" />
                    )}
                    <div className="text-xs space-y-0.5">
                      <div className="font-bold text-[var(--text-primary)]">
                        {tmdbDiagnosticResult.ok ? 'TMDB Secret Integration Operational' : 'TMDB Connection Failed'}
                      </div>
                      <div className="text-[var(--text-secondary)]">
                        {tmdbDiagnosticResult.message} ({tmdbDiagnosticResult.latencyMs}ms)
                      </div>
                      {tmdbDiagnosticResult.source && (
                        <div className="text-[11px] font-semibold text-[var(--accent-primary)]">
                          Source: {tmdbDiagnosticResult.source}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: OMDb API Details */}
            {activeApiTab === 'OMDb' && (
              <div className="space-y-4">
                <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs divide-y divide-[var(--border-subtle)] overflow-hidden">
                  <div className="p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <Database className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
                        <div>
                          <div className="font-bold text-sm text-[var(--text-primary)]">OMDb Fallback Configuration</div>
                          <div className="text-xs text-[var(--text-secondary)]">Configured via environment variable or custom key override</div>
                        </div>
                      </div>
                      {isOmdbActive ? (
                        <span className="px-2.5 py-1 rounded-full bg-blue-800/10 text-blue-800 border border-blue-800/20 text-[11px] font-bold">
                          Active
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-600 border border-amber-500/20 text-[11px] font-bold">
                          Not Configured
                        </span>
                      )}
                    </div>

                    {/* Environment Key Indicator */}
                    <div className="p-3 rounded-2xl bg-[var(--chip-bg)]/50 border border-[var(--border-subtle)] flex items-center justify-between text-xs">
                      <div>
                        <div className="font-bold text-[var(--text-primary)]">Environment Provider (VITE_OMDB_API_KEY)</div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          {import.meta.env.VITE_OMDB_API_KEY
                            ? 'Detected in environment (.env). OMDb fallback is active and ready.'
                            : 'No environment key found. OMDb continues working normally.'}
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                        {import.meta.env.VITE_OMDB_API_KEY ? '••••••••' : 'None'}
                      </span>
                    </div>

                    <div className="space-y-2 pt-1">
                      <label className="text-xs font-bold text-[var(--text-secondary)]">
                        Custom OMDb API Key (Optional Override)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="password"
                          value={omdbKeyInput}
                          onChange={e => setOmdbKeyInput(e.target.value)}
                          placeholder="Enter custom OMDb key (Leave empty to use .env key)"
                          className="flex-1 px-4 py-2 rounded-xl bg-[var(--chip-bg)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateSettings({ omdbApiKey: omdbKeyInput.trim() || undefined });
                            setOmdbCopySuccess(true);
                            setTimeout(() => setOmdbCopySuccess(false), 2000);
                          }}
                          className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--bg-primary)] text-xs font-bold transition active:scale-95 shrink-0 shadow-xs"
                        >
                          Save
                        </button>
                      </div>
                      {omdbCopySuccess && <p className="text-xs text-blue-800 font-bold">OMDb API Key saved successfully!</p>}
                    </div>
                  </div>

                  {/* OMDb Health Diagnostic */}
                  <div className="p-4 sm:p-5 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-sm text-[var(--text-primary)]">OMDb connection health test</div>
                      <div className="text-xs text-[var(--text-secondary)]">Ping OMDb endpoint to measure response latency & verification</div>
                    </div>

                    <button
                      type="button"
                      onClick={handleRunOmdbDiagnostic}
                      disabled={isRunningOmdbDiagnostic}
                      className="px-4 py-2 rounded-full bg-[var(--chip-bg)] hover:bg-[var(--accent-primary)] hover:text-[var(--bg-primary)] text-[var(--text-primary)] text-xs font-bold transition border border-[var(--border-subtle)] active:scale-95 disabled:opacity-50 shrink-0"
                    >
                      {isRunningOmdbDiagnostic ? 'Testing...' : 'Run Test'}
                    </button>
                  </div>

                  {omdbDiagnosticResult && (
                    <div className="p-4 bg-[var(--chip-bg)]/40 flex items-center gap-3">
                      {omdbDiagnosticResult.success ? (
                        <CheckCircle2 className="w-5 h-5 text-blue-800 shrink-0" />
                      ) : (
                        <X className="w-5 h-5 text-rose-500 shrink-0" />
                      )}
                      <div className="text-xs">
                        <div className="font-bold text-[var(--text-primary)]">
                          {omdbDiagnosticResult.success ? 'OMDb Connection Healthy' : 'OMDb Diagnostic Failed'}
                        </div>
                        <div className="text-[var(--text-secondary)]">
                          {omdbDiagnosticResult.message} ({omdbDiagnosticResult.latencyMs}ms)
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Transparency Notice on Client Environment Variables */}
                <div className="p-4 sm:p-5 rounded-3xl bg-[var(--chip-bg)]/60 border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] space-y-2">
                  <div className="font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <Info className="w-4 h-4 text-[var(--accent-primary)]" />
                    <span>Client-Side Architecture & Security Notice</span>
                  </div>
                  <p className="leading-relaxed">
                    In single-page browser applications built with Vite, environment variables prefixed with <code className="px-1.5 py-0.5 rounded bg-[var(--bg-surface-card)] text-[var(--text-primary)] font-mono text-[11px]">VITE_</code> are embedded into the client JavaScript bundle delivered to the web browser. Consequently, they are visible upon client inspection and are not confidential server-side secrets.
                  </p>
                  <p className="leading-relaxed">
                    OMDb operates as a secondary read-only metadata fallback. If no key is provided, the application continues to operate smoothly using TMDB as the primary source.
                  </p>
                </div>
              </div>
            )}
          </div>
        );
      }

      case 'gemini': {
        const isConfigured = Boolean(settings.geminiApiKey || geminiKeyInput.trim());
        const selectedModelId = settings.geminiModel || 'gemini-3.8-flash';

        const handleSaveKey = async () => {
          const cleanKey = geminiKeyInput.trim();
          onUpdateSettings({ geminiApiKey: cleanKey || undefined });
          setGeminiSavedToast(true);
          setTimeout(() => setGeminiSavedToast(false), 2500);

          if (!cleanKey) {
            setGeminiStatus('not_configured');
            setGeminiMessage('API key removed.');
          } else {
            setIsTestingGemini(true);
            const res = await testGeminiConnection(cleanKey, selectedModelId);
            setGeminiStatus(res.state);
            setGeminiMessage(res.message);
            setIsTestingGemini(false);
          }
        };

        const handleTestKey = async () => {
          const keyToTest = geminiKeyInput.trim() || settings.geminiApiKey;
          if (!keyToTest) {
            setGeminiStatus('not_configured');
            setGeminiMessage('Please enter an API key to test.');
            return;
          }
          setIsTestingGemini(true);
          const res = await testGeminiConnection(keyToTest, selectedModelId);
          setGeminiStatus(res.state);
          setGeminiMessage(res.message);
          setIsTestingGemini(false);
        };

        const handleRemoveKey = () => {
          setGeminiKeyInput('');
          onUpdateSettings({ geminiApiKey: undefined });
          setGeminiStatus('not_configured');
          setGeminiMessage('API key removed from local storage.');
        };

        return (
          <div className="space-y-5 animate-fade-in">
            <SettingsSectionPill icon={<Sparkles className="w-3.5 h-3.5" />} label="Gemini AI Overview" />

            {/* Header Description Card */}
            <div className="p-5 sm:p-6 rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-subtle)] shadow-xs">
              <div className="flex items-center gap-3 mb-2">
                <div className="w-10 h-10 rounded-2xl bg-[var(--accent-primary)]/10 text-[var(--accent-primary)] flex items-center justify-center">
                  <Sparkles className="w-5 h-5 fill-current" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-[var(--text-primary)] tracking-tight">
                    Gemini AI Integration
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Configure your API key and choose your preferred Gemini model
                  </p>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed mt-2">
                Connect your own Gemini API key to generate intelligent, genre-based movie and TV show collections.
              </p>
            </div>

            <SettingsSectionPill icon={<CheckCircle2 className="w-3.5 h-3.5" />} label="Connection & Model Setup" />

            {/* Connection Status Card */}
            <div
              className={`p-4 sm:p-5 rounded-3xl border transition-all duration-200 flex items-center gap-3.5 ${
                geminiStatus === 'connected'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-950 dark:text-emerald-100'
                  : geminiStatus === 'invalid_key'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-950 dark:text-rose-100'
                  : geminiStatus === 'connection_error'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-950 dark:text-amber-100'
                  : 'bg-[var(--chip-bg)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              <div className="shrink-0">
                {geminiStatus === 'connected' ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                ) : geminiStatus === 'invalid_key' ? (
                  <AlertCircle className="w-6 h-6 text-rose-600 dark:text-rose-400" />
                ) : geminiStatus === 'connection_error' ? (
                  <AlertCircle className="w-6 h-6 text-amber-600 dark:text-amber-400" />
                ) : (
                  <Info className="w-6 h-6 text-[var(--text-secondary)]" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black uppercase tracking-wider">
                    Connection State:
                  </span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-black ${
                      geminiStatus === 'connected'
                        ? 'bg-emerald-600 text-white'
                        : geminiStatus === 'invalid_key'
                        ? 'bg-rose-600 text-white'
                        : geminiStatus === 'connection_error'
                        ? 'bg-amber-600 text-white'
                        : 'bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                    }`}
                  >
                    {geminiStatus === 'connected'
                      ? 'Connected'
                      : geminiStatus === 'invalid_key'
                      ? 'Invalid Key'
                      : geminiStatus === 'connection_error'
                      ? 'Connection Error'
                      : 'Not Configured'}
                  </span>
                </div>
                <p className="text-xs mt-1 text-[var(--text-secondary)] truncate">
                  {geminiMessage}
                </p>
              </div>
            </div>

            {/* API Key Configuration Form */}
            <div className="p-5 sm:p-6 rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-subtle)] shadow-xs space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-1.5">
                  Personal Google Gemini API Key
                </label>
                <div className="relative flex items-center">
                  <input
                    type={showGeminiKey ? 'text' : 'password'}
                    value={geminiKeyInput}
                    onChange={e => setGeminiKeyInput(e.target.value)}
                    placeholder="Paste your Gemini API key (e.g. AIzaSy...)"
                    className="w-full pr-12 pl-4 py-3 rounded-2xl bg-[var(--chip-bg)] border border-[var(--border-subtle)] text-xs sm:text-sm font-mono text-[var(--text-primary)] placeholder-[var(--text-secondary)]/50 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/40 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowGeminiKey(prev => !prev)}
                    className="absolute right-3 p-1.5 rounded-xl hover:bg-[var(--border-subtle)]/40 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
                    title={showGeminiKey ? 'Hide API Key' : 'Show API Key'}
                    aria-label={showGeminiKey ? 'Hide API Key' : 'Show API Key'}
                  >
                    {showGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] mt-1.5">
                  Your key is never hardcoded, never exposed in client logs, and securely saved in local storage.
                </p>
              </div>

              {/* Action Buttons: Save Key, Test Connection, Remove Key */}
              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
                {/* Save API Key */}
                <button
                  type="button"
                  onClick={handleSaveKey}
                  className="px-4 py-2.5 rounded-xl bg-[var(--accent-primary)] text-[var(--bg-primary)] text-xs font-bold hover:opacity-90 active:scale-95 transition shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{geminiSavedToast ? 'Saved!' : 'Save API Key'}</span>
                </button>

                {/* Test Connection */}
                <button
                  type="button"
                  onClick={handleTestKey}
                  disabled={isTestingGemini || !isConfigured}
                  className="px-4 py-2.5 rounded-xl bg-[var(--chip-bg)] hover:bg-[var(--border-subtle)]/50 text-[var(--text-primary)] border border-[var(--border-subtle)] text-xs font-bold active:scale-95 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isTestingGemini ? 'animate-spin' : ''}`} />
                  <span>{isTestingGemini ? 'Testing Connection...' : 'Test Connection'}</span>
                </button>

                {/* Remove Key */}
                {(settings.geminiApiKey || geminiKeyInput) && (
                  <button
                    type="button"
                    onClick={handleRemoveKey}
                    className="px-3.5 py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-xs font-bold active:scale-95 transition flex items-center gap-1.5 cursor-pointer ml-auto"
                    title="Remove API Key"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove Key</span>
                  </button>
                )}
              </div>
            </div>

            {/* Dedicated Gemini Model Selection Section */}
            <div className="p-5 sm:p-6 rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-subtle)] shadow-xs space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      Gemini Model
                    </label>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Choose which Gemini model to power your AI-curated Top 50 collections
                    </p>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-[var(--chip-bg)] text-[var(--accent-primary)] border border-[var(--border-subtle)] font-bold">
                    {selectedModelId}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {AVAILABLE_GEMINI_MODELS.map(model => {
                  const isSelected = selectedModelId === model.id;
                  return (
                    <div
                      key={model.id}
                      onClick={() => onUpdateSettings({ geminiModel: model.id })}
                      role="button"
                      tabIndex={0}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onUpdateSettings({ geminiModel: model.id });
                        }
                      }}
                      className={`group relative p-4 rounded-2xl border transition-all duration-200 cursor-pointer text-left flex flex-col justify-between ${
                        isSelected
                          ? 'bg-[var(--accent-primary)]/10 border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)] shadow-xs'
                          : 'bg-[var(--chip-bg)] border-[var(--border-subtle)] hover:border-[var(--text-secondary)]/50 hover:bg-[var(--border-subtle)]/30'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-sm font-bold text-[var(--text-primary)]">
                            {model.name}
                          </span>
                          {model.isRecommended ? (
                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--accent-primary)] text-[var(--bg-primary)]">
                              Recommended
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                              {model.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                          {model.description}
                        </p>
                      </div>

                      <div className="mt-3 flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]/60 text-[11px]">
                        <span className="font-mono text-[var(--text-secondary)]/80 text-[10px]">
                          {model.id}
                        </span>
                        <div
                          className={`w-4 h-4 rounded-full border flex items-center justify-center transition ${
                            isSelected
                              ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--bg-primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]'
                          }`}
                        >
                          {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* How to Get a Gemini Key Card */}
            <div className="p-5 sm:p-6 rounded-3xl bg-[var(--bg-surface-card)] border border-[var(--border-subtle)] shadow-xs space-y-3">
              <div className="flex items-center gap-2 font-bold text-sm text-[var(--text-primary)]">
                <Brain className="w-4 h-4 text-[var(--accent-primary)]" />
                <span>How to Get a Free Google Gemini API Key</span>
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-[var(--text-secondary)] leading-relaxed pl-1">
                <li>Open the official Google Gemini API key page.</li>
                <li>Click <strong className="text-[var(--text-primary)]">"Get API key"</strong> or <strong className="text-[var(--text-primary)]">"Create API key"</strong>.</li>
                <li>Copy your generated key string (starts with <code className="font-mono text-[11px] bg-[var(--chip-bg)] px-1 rounded">AIzaSy...</code>).</li>
                <li>Paste it in the field above and tap <strong className="text-[var(--text-primary)]">Save API Key</strong>.</li>
              </ol>
              <div className="pt-2">
                <a
                  href="https://ai.google.dev/gemini-api/docs/api-key"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--chip-bg)] hover:bg-[var(--border-subtle)]/40 text-[var(--accent-primary)] text-xs font-bold border border-[var(--border-subtle)] transition active:scale-95"
                >
                  <span>Open Gemini API key guide</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* Feature Usage Overview */}
            <div className="p-4 sm:p-5 rounded-3xl bg-[var(--chip-bg)]/60 border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] space-y-2">
              <div className="font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Info className="w-4 h-4 text-[var(--accent-primary)]" />
                <span>On-Demand Trending Genres Discovery</span>
              </div>
              <p className="leading-relaxed">
                When you explore a genre in the <strong className="text-[var(--text-primary)]">Lists &gt; Trending Genres</strong> view, EHSAAN PLAY calls Gemini on-demand to curate an authentic Top 50 collection. Titles are verified through live TMDB &amp; OMDb metadata.
              </p>
              <p className="leading-relaxed">
                Collections are cached on this device so opening them later uses zero API quota. You can tap "Refresh" inside any collection whenever you want updated picks.
              </p>
            </div>
          </div>
        );
      }

      case 'shortcuts':
        return (
          <div className="space-y-4">
            <SettingsSectionPill icon={<Keyboard className="w-3.5 h-3.5" />} label="Custom Shortcuts" />

            {/* Card Group 1: Custom Shortcuts List */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs divide-y divide-[var(--border-subtle)] overflow-hidden">
              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Keyboard className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
                  <div>
                    <div className="font-bold text-sm text-[var(--text-primary)]">Keyboard shortcuts</div>
                    <div className="text-xs text-[var(--text-secondary)]">Tap key button to record a custom shortcut</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ keyboardShortcuts: DEFAULT_KEYBOARD_SHORTCUTS })}
                  className="text-xs font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Reset
                </button>
              </div>

              {[
                { key: 'goBack' as const, label: 'Back / Close Action' },
                { key: 'goHome' as const, label: 'Home Page' },
                { key: 'goWatchlist' as const, label: 'Watchlist Page' },
                { key: 'openSearch' as const, label: 'Search Modal' },
                { key: 'goLists' as const, label: 'Custom Lists Page' },
              ].map(item => {
                const currentKey = shortcuts[item.key] || DEFAULT_KEYBOARD_SHORTCUTS[item.key];
                const isRecording = recordingAction === item.key;

                return (
                  <div key={item.key} className="p-4 sm:p-5 flex items-center justify-between">
                    <div className="font-bold text-sm text-[var(--text-primary)]">{item.label}</div>
                    <button
                      onClick={() => setRecordingAction(isRecording ? null : item.key)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-2 active:scale-95 ${
                        isRecording
                          ? 'bg-[var(--accent-primary)] text-[var(--bg-primary)] shadow-xs animate-pulse'
                          : 'bg-[var(--chip-bg)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:bg-[var(--accent-primary)] hover:text-[var(--bg-primary)]'
                      }`}
                    >
                      <kbd className="font-mono uppercase font-black">{isRecording ? 'Press key...' : currentKey}</kbd>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        );

      case 'backup':
        return (
          <div className="space-y-4">
            <SettingsSectionPill icon={<HardDrive className="w-3.5 h-3.5" />} label="Full Library Backup & Data" />

            {/* Card Group 1: Storage Metrics & Backup Actions */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs divide-y divide-[var(--border-subtle)] overflow-hidden">
              <div className="p-4 sm:p-5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-secondary)] mb-2.5">
                  Full Library Backup
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-2xl bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] text-center">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">Journal Storage</div>
                    <div className="text-base font-black tabular-nums">~{storageStats.usedKb} KB</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">Cached Titles</div>
                    <div className="text-base font-black tabular-nums">{storageStats.totalItems}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">Watchlist</div>
                    <div className="text-base font-black tabular-nums">{storageStats.watchlistCount}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">Lists</div>
                    <div className="text-base font-black tabular-nums">{storageStats.listsCount}</div>
                  </div>
                </div>
              </div>

              {/* Action Rows */}
              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Export backup JSON</div>
                  <div className="text-xs text-[var(--text-secondary)]">Save complete movie journal and watchlist to a file</div>
                </div>
                <button
                  type="button"
                  onClick={handleExport}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent-primary)] text-[var(--bg-primary)] text-xs font-bold shadow-xs active:scale-95 shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export</span>
                </button>
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Restore backup</div>
                  <div className="text-xs text-[var(--text-secondary)]">Import previously exported JSON journal backup</div>
                </div>
                <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] text-xs font-bold border border-[var(--border-subtle)] active:scale-95 cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>Restore</span>
                  <input type="file" accept=".json" onChange={handleFileUpload} className="hidden" />
                </label>
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[var(--text-primary)]">Clear cached titles & images</div>
                  <div className="text-xs text-[var(--text-secondary)]">Safely free storage without deleting personal entries</div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (window.confirm('Clear pre-cached poster artwork and offline metadata? Your personal notes, ratings, and watchlist will NOT be deleted.')) {
                      if (onClearCachedTitlesAndImages) {
                        await onClearCachedTitlesAndImages();
                      } else {
                        await clearImageCache();
                      }
                      const newImgStats = await getImageCacheStats();
                      setImageCacheStats(newImgStats);
                      setStorageStats(getStorageStats());
                      setImportFeedback({
                        success: true,
                        message: 'Cleared cached titles and offline images!',
                      });
                      setTimeout(() => setImportFeedback(null), 3000);
                    }
                  }}
                  className="px-4 py-2 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] text-xs font-bold border border-[var(--border-subtle)] active:scale-95 shrink-0"
                >
                  Clean Cache
                </button>
              </div>

              <div className="p-4 sm:p-5 flex items-center justify-between">
                <div className="pr-3">
                  <div className="font-bold text-sm text-[#991B1B] dark:text-[#F87171]">Delete all data</div>
                  <div className="text-xs text-[var(--text-secondary)]">Permanently erase all watchlists, ratings, notes, and playlists</div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (window.confirm('Are you sure you want to delete all saved items and settings? This cannot be undone.')) {
                      await onDeleteAllData();
                      const newImgStats = await getImageCacheStats();
                      setImageCacheStats(newImgStats);
                      setStorageStats(getStorageStats());
                    }
                  }}
                  className="px-4 py-2 rounded-full bg-[#7F1D1D] hover:bg-[#991B1B] text-white text-xs font-black shadow-xs active:scale-95 shrink-0"
                >
                  Delete All
                </button>
              </div>
            </div>

            {importFeedback && (
              <p className={`text-xs font-bold px-3 ${importFeedback.success ? 'text-emerald-500' : 'text-rose-500'}`}>
                {importFeedback.message}
              </p>
            )}
          </div>
        );

      case 'about':
        return (
          <div className="space-y-4">
            <SettingsSectionPill icon={<Info className="w-3.5 h-3.5" />} label="App Information" />

            {/* Card Group 1: App Header Card */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs overflow-hidden p-5 sm:p-6">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-14 h-14 rounded-2xl bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] flex items-center justify-center overflow-hidden border border-[var(--border-subtle)] shrink-0 shadow-2xs p-2.5">
                    <svg
                      viewBox="0 0 64 64"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                      className="w-full h-full stroke-[var(--text-card-olive)] stroke-[3.2]"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      {/* Top angled clapper stick */}
                      <g transform="rotate(-6 32 20)">
                        <rect x="8" y="10" width="48" height="11" rx="3.5" fill="var(--bg-primary)" />
                        <line x1="18" y1="10" x2="22" y2="21" />
                        <line x1="28" y1="10" x2="32" y2="21" />
                        <line x1="38" y1="10" x2="42" y2="21" />
                        <line x1="48" y1="10" x2="52" y2="21" />
                      </g>

                      {/* Main Clapper Body */}
                      <rect x="8" y="24" width="48" height="32" rx="6" fill="var(--bg-primary)" />

                      {/* Centered Play Mark */}
                      <polygon
                        points="28,34 28,46 40,40"
                        fill="var(--accent-primary)"
                        stroke="var(--accent-primary)"
                        strokeWidth="1.5"
                      />
                    </svg>
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-extrabold text-[var(--text-primary)]">
                      EHSAAN PLAY
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] font-mono mt-0.5">{CHANGELOG_VERSIONS[0]?.version || 'v3.0.0'} (Stable)</p>
                  </div>
                </div>

                {/* Right circle social icons & Start Guide */}
                <div className="flex items-center gap-2">
                  {onReplayGuide && (
                    <button
                      type="button"
                      onClick={onReplayGuide}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] hover:bg-[var(--accent-primary)] hover:text-[var(--bg-primary)] text-xs font-bold transition active:scale-95 shadow-2xs border border-[var(--border-subtle)]"
                      title="Replay introductory start guide"
                    >
                      <Compass className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>Start Guide</span>
                    </button>
                  )}
                  <a
                    href="https://github.com/ehsaanullah0/ehsaanplay"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-10 h-10 rounded-full bg-[var(--chip-bg)] text-[var(--text-primary)] flex items-center justify-center hover:bg-[var(--accent-primary)] hover:text-[var(--bg-primary)] transition active:scale-95 shadow-2xs border border-[var(--border-subtle)]"
                    aria-label="GitHub Repository"
                  >
                    <GithubMark className="w-4 h-4" />
                  </a>
                </div>
              </div>
            </div>

            <SettingsSectionPill icon={<Code2 className="w-3.5 h-3.5" />} label="Developer & Contact" />

            {/* Card Group 2: Developer Card */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs overflow-hidden p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] flex items-center justify-center font-extrabold text-lg border border-[var(--border-subtle)] shadow-2xs shrink-0">
                  <Code2 className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-base font-extrabold text-[var(--text-primary)]">
                    EHSAAN ULLAH
                  </h4>
                  <p className="text-xs text-[var(--text-secondary)]">Lead Developer & Cinephile</p>
                </div>
              </div>

              {/* Circle Social & Action Buttons Row (Opposite/Complementary Card Color) */}
              <div className="flex items-center gap-2.5 pt-1">
                <a
                  href="https://github.com/ehsaanullah0/ehsaanplay"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-10 h-10 rounded-full bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] flex items-center justify-center hover:scale-105 hover:opacity-90 transition active:scale-95 border border-[var(--border-subtle)] shadow-2xs"
                  aria-label="GitHub"
                >
                  <GithubMark className="w-4 h-4 text-[var(--text-card-yellow)]" />
                </a>

                <a
                  href="https://ehsaan.odoo.com/support"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-10 h-10 rounded-full bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] flex items-center justify-center hover:scale-105 hover:opacity-90 transition active:scale-95 border border-[var(--border-subtle)] shadow-2xs"
                  aria-label="Support Project"
                >
                  <Coffee className="w-4 h-4 text-[var(--text-card-yellow)]" />
                </a>

                <a
                  href="https://ehsaan.odoo.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-10 h-10 rounded-full bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] flex items-center justify-center hover:scale-105 hover:opacity-90 transition active:scale-95 border border-[var(--border-subtle)] shadow-2xs"
                  aria-label="Website"
                >
                  <Globe className="w-4 h-4 text-[var(--text-card-yellow)]" />
                </a>

                <a
                  href="mailto:worsmon@proton.me"
                  className="w-10 h-10 rounded-full bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] flex items-center justify-center hover:scale-105 hover:opacity-90 transition active:scale-95 border border-[var(--border-subtle)] shadow-2xs"
                  aria-label="Email"
                >
                  <Mail className="w-4 h-4 text-[var(--text-card-yellow)]" />
                </a>
              </div>
            </div>

            <SettingsSectionPill icon={<Heart className="w-3.5 h-3.5" />} label="Links & Support" />

            {/* Card Group 3: Links & Support Group */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs divide-y divide-[var(--border-subtle)] overflow-hidden">
              <a
                href="https://ehsaan.odoo.com/support"
                target="_blank"
                rel="noopener noreferrer"
                className="p-4 sm:p-5 flex items-center justify-between hover:bg-[var(--bg-surface-elevated)] transition group"
              >
                <div className="flex items-center gap-3">
                  <Coffee className="w-5 h-5 text-[var(--accent-primary)] group-hover:rotate-12 transition-transform shrink-0" />
                  <div>
                    <div className="font-bold text-sm text-[var(--text-primary)]">BuyMeACoffee</div>
                    <div className="text-xs text-[var(--text-secondary)]">Support EHSAAN PLAY with a small donation</div>
                  </div>
                </div>
                <ExternalLink className="w-4 h-4 text-[var(--text-secondary)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
              </a>

              <button
                type="button"
                onClick={() => handleSelectTopic('app')}
                className="w-full p-4 sm:p-5 flex items-center justify-between hover:bg-[var(--bg-surface-elevated)] transition text-left group"
              >
                <div className="flex items-center gap-3">
                  <History className="w-5 h-5 text-[var(--accent-primary)] group-hover:rotate-12 transition-transform shrink-0" />
                  <div>
                    <div className="font-bold text-sm text-[var(--text-primary)]">Changelog & Version Notes</div>
                    <div className="text-xs text-[var(--text-secondary)]">View latest {CHANGELOG_VERSIONS[0]?.version || 'v2.4.8'} updates & historical archive</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] mono-accent-deep-red group-hover:translate-x-0.5 transition-transform" />
              </button>

              <button
                type="button"
                onClick={onOpenLicense}
                className="w-full p-4 sm:p-5 flex items-center justify-between hover:bg-[var(--bg-surface-elevated)] transition group text-left cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <Code2 className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
                  <div>
                    <div className="font-bold text-sm text-[var(--text-primary)]">License</div>
                    <div className="text-xs text-[var(--text-secondary)]">GNU General Public License v3.0 (GPL-3) · Open Source</div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent-primary)] group-hover:translate-x-0.5 transition-transform">
                  <span>View Terms</span>
                  <ChevronRight className="w-4 h-4 mono-accent-deep-red" />
                </div>
              </button>
            </div>

            <SettingsSectionPill icon={<Sparkles className="w-3.5 h-3.5" />} label="Ehsaan Ecosystem" />

            {/* Card Group 4: EHSAAN ECOSYSTEM (Shifted to bottom) */}
            <div className="bg-[var(--bg-surface-card)] rounded-3xl border border-[var(--border-subtle)] shadow-2xs overflow-hidden p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3 pb-2 border-b border-[var(--border-subtle)]">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] flex items-center justify-center shrink-0 border border-[var(--border-subtle)] shadow-2xs">
                    <Sparkles className="w-5 h-5 stroke-[2]" />
                  </div>
                  <div>
                    <h4 className="text-base font-extrabold text-[var(--text-primary)] tracking-tight">
                      EHSAAN ECOSYSTEM
                    </h4>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Thoughtfully crafted, minimal tools sharing the same design ethos
                    </p>
                  </div>
                </div>
                <span className="hidden sm:inline-flex px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-[var(--chip-bg)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                  4 Apps
                </span>
              </div>

              {/* Ecosystem Apps Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                {/* 1. EHSAAN FLOW */}
                <a
                  href="https://ehsaanflow.ai.studio"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative p-4.5 rounded-2xl bg-[var(--bg-primary)] hover:bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] transition-all duration-200 active:scale-[0.99] flex flex-col justify-between space-y-3.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] flex items-center justify-center shrink-0 border border-[var(--border-subtle)] group-hover:scale-105 transition-transform">
                        <CheckSquare className="w-5 h-5 stroke-[2.2]" />
                      </div>
                      <div>
                        <h5 className="font-extrabold text-sm text-[var(--text-primary)] tracking-wide">
                          EHSAAN FLOW
                        </h5>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5 line-clamp-2 leading-relaxed">
                          A to-do list and work management app
                        </p>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-[var(--text-secondary)] group-hover:text-[var(--accent-primary)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0 mt-0.5" />
                  </div>
                  <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-[var(--border-subtle)]">
                    <span className="font-mono text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
                      ehsaanflow.ai.studio
                    </span>
                    <span className="font-bold text-[10px] uppercase tracking-wider text-[var(--accent-primary)] group-hover:underline">
                      Open App →
                    </span>
                  </div>
                </a>

                {/* 2. EHSAAN QR */}
                <a
                  href="https://ehsaanqr.ai.studio"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative p-4.5 rounded-2xl bg-[var(--bg-primary)] hover:bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] transition-all duration-200 active:scale-[0.99] flex flex-col justify-between space-y-3.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] flex items-center justify-center shrink-0 border border-[var(--border-subtle)] group-hover:scale-105 transition-transform">
                        <QrCode className="w-5 h-5 stroke-[2.2]" />
                      </div>
                      <div>
                        <h5 className="font-extrabold text-sm text-[var(--text-primary)] tracking-wide">
                          EHSAAN QR
                        </h5>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5 line-clamp-2 leading-relaxed">
                          A beautiful QR code generator
                        </p>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-[var(--text-secondary)] group-hover:text-[var(--accent-primary)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0 mt-0.5" />
                  </div>
                  <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-[var(--border-subtle)]">
                    <span className="font-mono text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
                      ehsaanqr.ai.studio
                    </span>
                    <span className="font-bold text-[10px] uppercase tracking-wider text-[var(--accent-primary)] group-hover:underline">
                      Open App →
                    </span>
                  </div>
                </a>

                {/* 3. EHSAAN COMPRESS */}
                <a
                  href="https://ehsaancompress.ai.studio"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative p-4.5 rounded-2xl bg-[var(--bg-primary)] hover:bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] transition-all duration-200 active:scale-[0.99] flex flex-col justify-between space-y-3.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] flex items-center justify-center shrink-0 border border-[var(--border-subtle)] group-hover:scale-105 transition-transform">
                        <Minimize2 className="w-5 h-5 stroke-[2.2]" />
                      </div>
                      <div>
                        <h5 className="font-extrabold text-sm text-[var(--text-primary)] tracking-wide">
                          EHSAAN COMPRESS
                        </h5>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5 line-clamp-2 leading-relaxed">
                          A minimal image compress and bg remover
                        </p>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-[var(--text-secondary)] group-hover:text-[var(--accent-primary)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0 mt-0.5" />
                  </div>
                  <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-[var(--border-subtle)]">
                    <span className="font-mono text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
                      ehsaancompress.ai.studio
                    </span>
                    <span className="font-bold text-[10px] uppercase tracking-wider text-[var(--accent-primary)] group-hover:underline">
                      Open App →
                    </span>
                  </div>
                </a>

                {/* 4. EHSAAN COLOUR */}
                <a
                  href="https://ehsaancolour.ai.studio"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative p-4.5 rounded-2xl bg-[var(--bg-primary)] hover:bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] transition-all duration-200 active:scale-[0.99] flex flex-col justify-between space-y-3.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] flex items-center justify-center shrink-0 border border-[var(--border-subtle)] group-hover:scale-105 transition-transform">
                        <Palette className="w-5 h-5 stroke-[2.2]" />
                      </div>
                      <div>
                        <h5 className="font-extrabold text-sm text-[var(--text-primary)] tracking-wide">
                          EHSAAN COLOUR
                        </h5>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5 line-clamp-2 leading-relaxed">
                          A colour and design inspiration hub
                        </p>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-[var(--text-secondary)] group-hover:text-[var(--accent-primary)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0 mt-0.5" />
                  </div>
                  <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-[var(--border-subtle)]">
                    <span className="font-mono text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
                      ehsaancolour.ai.studio
                    </span>
                    <span className="font-bold text-[10px] uppercase tracking-wider text-[var(--accent-primary)] group-hover:underline">
                      Open App →
                    </span>
                  </div>
                </a>
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 pb-28 md:pb-16 text-[var(--text-primary)]">
      {/* ========================================================================= */}
      {/* MOBILE VIEW (< md): Topic Hub Menu or Sub-Page View                       */}
      {/* ========================================================================= */}
      <div className="block md:hidden">
        {selectedTopic === null ? (
          /* Mobile Topic Hub List */
          <div className="space-y-6">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-[var(--text-secondary)]">
                Preferences
              </span>
              <h1 className="text-3xl font-extrabold tracking-tight mt-0.5 text-[var(--text-primary)]">
                Settings
              </h1>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Customize appearance, local storage, offline artwork, and metadata
              </p>
            </div>

            {/* Categorized Topics List with Material Pill Headings */}
            <div className="space-y-5">
              {topicGroups.map(group => {
                const groupItems = topics.filter(t => t.category === group.id);
                if (groupItems.length === 0) return null;
                return (
                  <div key={group.id} className="space-y-2">
                    <SettingsSectionPill icon={group.icon} label={group.label} />
                    <div className="space-y-2.5">
                      {groupItems.map(topic => (
                        <button
                          key={topic.id}
                          onClick={() => handleSelectTopic(topic.id)}
                          className="w-full flex items-center justify-between p-4 sm:p-4.5 rounded-2xl bg-[var(--bg-surface-card)] hover:bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-left transition-all active:scale-[0.99] shadow-2xs group"
                        >
                          <div className="flex items-center gap-3.5 min-w-0 pr-2">
                            <div className="w-10 h-10 rounded-xl bg-[var(--chip-bg)] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                              {topic.icon}
                            </div>
                            <div className="min-w-0">
                              <h3 className="text-sm font-bold text-[var(--text-primary)] truncate">
                                {topic.title}
                              </h3>
                              <p className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                                {topic.subtitle}
                              </p>
                            </div>
                          </div>
                          <div className="w-8 h-8 rounded-full bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] flex items-center justify-center shrink-0 shadow-2xs border border-[var(--border-subtle)] group-hover:scale-110 transition-transform">
                            <ChevronRight className="w-4 h-4 stroke-[2.5] mono-accent-deep-red-on-card-yellow" />
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

          </div>
        ) : (
          /* Mobile Sub-Page View */
          <div className="space-y-5 animate-fade-in">
            {/* Top Navigation Back Bar */}
            <div className="flex items-center gap-3.5">
              <button
                onClick={() => handleSelectTopic(null)}
                aria-label="Back to settings"
                className="w-10 h-10 rounded-full bg-[var(--chip-bg)] hover:bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] flex items-center justify-center transition active:scale-95 border border-[var(--border-subtle)] shadow-2xs shrink-0"
              >
                <ArrowLeft className="w-5 h-5 stroke-[2.5] mono-accent-deep-red" />
              </button>
              <div>
                <h2 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
                  {currentTopic.title}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] font-medium">Settings</p>
              </div>
            </div>

            {/* Inner Content */}
            <div className="mt-2">
              {renderTopicContent(selectedTopic)}
            </div>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* DESKTOP & TABLET VIEW (>= md): Master-Detail Split Screen Sidebar Layout  */}
      {/* ========================================================================= */}
      <div className="hidden md:flex items-start gap-6 lg:gap-8 transition-all duration-300">
        {/* Left Sticky Sidebar: Topic List */}
        <aside
          className={`shrink-0 sticky top-20 transition-all duration-300 ease-in-out ${
            isSidebarCollapsed ? 'w-16 lg:w-20' : 'w-72 lg:w-84'
          }`}
        >
          {isSidebarCollapsed ? (
            /* Collapsed Sidebar Header: Expand Toggle */
            <div className="flex flex-col items-center gap-1.5 pb-2 mb-2 animate-fade-in">
              <button
                type="button"
                onClick={toggleSidebarCollapse}
                title="Expand sidebar"
                aria-label="Expand sidebar"
                className="w-10 h-10 rounded-2xl bg-[var(--chip-bg)] hover:bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] flex items-center justify-center transition-all active:scale-95 shadow-2xs hover:scale-105 cursor-pointer group"
              >
                <ChevronRight className="w-4 h-4 stroke-[2.5] text-[var(--accent-primary)] mono-accent-deep-red group-hover:translate-x-0.5 transition-transform" />
              </button>
              <span className="text-[10px] font-black uppercase tracking-wider text-[var(--text-secondary)]">
                Menu
              </span>
            </div>
          ) : (
            /* Expanded Sidebar Header: Title & Collapse Toggle */
            <div className="flex items-start justify-between gap-2 mb-4 animate-fade-in">
              <div className="min-w-0">
                <span className="text-xs font-bold uppercase tracking-widest text-[var(--text-secondary)]">
                  Preferences
                </span>
                <h1 className="text-2xl lg:text-3xl font-extrabold tracking-tight mt-0.5 text-[var(--text-primary)]">
                  Settings
                </h1>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  Select a category to customize
                </p>
              </div>
              <button
                type="button"
                onClick={toggleSidebarCollapse}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
                className="w-8 h-8 rounded-full bg-[var(--chip-bg)] hover:bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] flex items-center justify-center transition-all active:scale-95 shadow-2xs hover:scale-105 shrink-0 mt-1 cursor-pointer group"
              >
                <ChevronLeft className="w-4 h-4 stroke-[2.5] text-[var(--text-secondary)] mono-accent-deep-red group-hover:text-[var(--accent-primary)] group-hover:-translate-x-0.5 transition-all" />
              </button>
            </div>
          )}

          {isSidebarCollapsed ? (
            /* Collapsed Sidebar Nav: Sleek Icon Rail with Group Dividers */
            <nav className="space-y-3 flex flex-col items-center animate-fade-in" aria-label="Settings Categories">
              {topicGroups.map((group, groupIdx) => {
                const groupItems = topics.filter(t => t.category === group.id);
                if (groupItems.length === 0) return null;
                return (
                  <div
                    key={group.id}
                    className={`w-full flex flex-col items-center space-y-2 ${
                      groupIdx > 0 ? 'pt-2.5 border-t border-[var(--border-subtle)]/50' : ''
                    }`}
                  >
                    {groupItems.map(topic => {
                      const isSelected = (selectedTopic || 'app') === topic.id;
                      return (
                        <button
                          key={topic.id}
                          type="button"
                          onClick={() => handleSelectTopic(topic.id)}
                          title={`${group.label} · ${topic.title}`}
                          aria-label={topic.title}
                          className={`relative group w-11 h-11 lg:w-12 lg:h-12 rounded-2xl flex items-center justify-center transition-all active:scale-90 cursor-pointer ${
                            isSelected
                              ? 'bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] shadow-xs ring-2 ring-[var(--accent-primary)]/40 font-bold'
                              : 'bg-[var(--bg-surface-card)] hover:bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:scale-105'
                          }`}
                        >
                          <div className="w-5 h-5 flex items-center justify-center">
                            {topic.icon}
                          </div>

                          {/* Active side pill indicator */}
                          {isSelected && (
                            <span className="mono-accent-deep-red-bg absolute -left-1 w-1 h-5 rounded-full bg-[var(--accent-primary)] shadow-xs" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </nav>
          ) : (
            /* Expanded Sidebar Nav: Categorized with Material Pill Headings */
            <nav className="space-y-4 animate-fade-in" aria-label="Settings Categories">
              {topicGroups.map(group => {
                const groupItems = topics.filter(t => t.category === group.id);
                if (groupItems.length === 0) return null;
                return (
                  <div key={group.id} className="space-y-1.5">
                    <SettingsSectionPill icon={group.icon} label={group.label} />
                    <div className="space-y-1.5">
                      {groupItems.map(topic => {
                        const isSelected = (selectedTopic || 'app') === topic.id;
                        return (
                          <button
                            key={topic.id}
                            onClick={() => handleSelectTopic(topic.id)}
                            className={`w-full flex items-center justify-between p-3.5 rounded-2xl text-left transition-all active:scale-[0.98] cursor-pointer ${
                              isSelected
                                ? 'bg-[var(--bg-card-olive)] text-[var(--text-card-olive)] shadow-xs font-bold border border-transparent'
                                : 'bg-[var(--bg-surface-card)] hover:bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0 pr-2">
                              <div
                                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                                  isSelected
                                    ? 'bg-black/15 text-[var(--text-card-olive)]'
                                    : 'bg-[var(--chip-bg)] text-[var(--accent-primary)]'
                                }`}
                              >
                                {topic.icon}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs lg:text-sm font-bold truncate">
                                  {topic.title}
                                </div>
                                <div className={`text-[11px] truncate mt-0.5 ${isSelected ? 'opacity-90' : 'text-[var(--text-secondary)]'}`}>
                                  {topic.subtitle}
                                </div>
                              </div>
                            </div>
                            {/* Filled Circle with Yellow Colour in Arrow */}
                            <div
                              className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-transform ${
                                isSelected
                                  ? 'bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] shadow-xs scale-105 border border-black/10'
                                  : 'bg-[var(--bg-card-yellow)] text-[var(--text-card-yellow)] opacity-85 group-hover:opacity-100 group-hover:scale-105 border border-[var(--border-subtle)]'
                              }`}
                            >
                              <ChevronRight className="w-3.5 h-3.5 stroke-[2.5] mono-accent-deep-red-on-card-yellow" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </nav>
          )}
        </aside>

        {/* Right Main Canvas: Active Topic Inner Settings Full Screen */}
        <main className="flex-1 min-w-0 animate-fade-in">
          {/* Header of Active Topic with Expand Arrow when Collapsed */}
          <div className="mb-6 flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-3">
              {isSidebarCollapsed && (
                <button
                  type="button"
                  onClick={toggleSidebarCollapse}
                  title="Expand sidebar"
                  aria-label="Expand sidebar"
                  className="w-8 h-8 rounded-full bg-[var(--chip-bg)] hover:bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] flex items-center justify-center transition-all active:scale-95 shadow-2xs hover:scale-105 cursor-pointer shrink-0 group"
                >
                  <ChevronRight className="w-4 h-4 stroke-[2.5] text-[var(--accent-primary)] mono-accent-deep-red group-hover:translate-x-0.5 transition-transform" />
                </button>
              )}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                  <span>Settings</span>
                  <span>/</span>
                  <span className="text-[var(--text-primary)]">{currentTopic.title}</span>
                </div>
                <h2 className="text-xl lg:text-2xl font-extrabold text-[var(--text-primary)] mt-0.5">
                  {currentTopic.title}
                </h2>
              </div>
            </div>
          </div>

          {/* Render Active Topic Inner Settings */}
          <div className="w-full">
            {renderTopicContent(selectedTopic || 'app')}
          </div>
        </main>
      </div>
    </div>
  );
});
