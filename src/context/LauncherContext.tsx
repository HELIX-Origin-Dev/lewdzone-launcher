import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AdBlockStats,
  AppSettings,
  CatalogQuery,
  DownloadTask,
  GameDetail,
  GameSummary,
  LewdZoneAuthState,
  LibraryCollection,
  LibraryGame,
  MirrorLink,
  MirrorPlatform,
  RunningGameState,
  TagItem,
} from '@shared/types';
import { LEWDZONE_DISCORD_URL, normalizeDiscordInviteUrl } from '@shared/links';
import { CURATED_TAGS } from '@shared/tags';
import {
  HostOS,
  hostOSToMirrorPlatform,
  platformFilterToMirrorPlatform,
} from '@shared/platform';

export type NavView =
  | 'discover'
  | 'catalog'
  | 'detail'
  | 'library'
  | 'downloads'
  | 'requests'
  | 'profile'
  | 'settings';

export interface ToastMessage {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'danger';
  text: string;
}

interface LauncherContextValue {
  view: NavView;
  selectedSlug: string | null;
  catalogQuery: CatalogQuery;
  setCatalogQuery: (q: CatalogQuery) => void;
  navigate: (view: NavView, opts?: { slug?: string; catalogQuery?: CatalogQuery }) => void;
  openGame: (slug: string) => void;
  goBack: () => void;
  canGoBack: boolean;

  library: LibraryGame[];
  libraryBySlug: Map<string, LibraryGame>;
  remoteFavoriteGames: GameSummary[];
  refreshFavorites: () => Promise<void>;
  collections: LibraryCollection[];
  catalogTags: TagItem[];
  refreshCatalogTags: () => Promise<void>;
  runningGames: RunningGameState[];
  runningSlugs: Set<string>;
  downloads: DownloadTask[];
  activeDownloadsCount: number;
  settings: AppSettings | null;
  hostOS: HostOS;
  preferredMirrorPlatform: MirrorPlatform;
  adblockStats: AdBlockStats;
  authState: LewdZoneAuthState;
  discordUrl: string;
  syncDiscordUrl: (url?: string) => void;
  locked: boolean;
  unlockApp: () => void;
  lockApp: () => void;

  toasts: ToastMessage[];
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;

  // Actions
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  loginWithCredentials: (usernameOrEmail: string, password: string) => Promise<LewdZoneAuthState>;
  logoutAccount: () => Promise<void>;
  refreshAuth: () => Promise<LewdZoneAuthState>;
  smartInstall: (game: GameDetail, platform?: MirrorPlatform, variant?: string) => Promise<void>;
  installMirror: (game: GameDetail, mirror: MirrorLink) => Promise<void>;
  installSplitGroup: (game: GameDetail, mirrors: MirrorLink[]) => Promise<void>;
  launchGame: (slug: string) => Promise<void>;
  stopGame: (slug: string) => Promise<void>;
  toggleFavorite: (slug: string, postId?: number) => Promise<boolean>;
}

const DEFAULT_ADBLOCK: AdBlockStats = {
  enabled: true,
  engineReady: false,
  blockedRequests: 0,
  blockedPopups: 0,
  blockedNavigations: 0,
  recentBlocked: [],
};

const LauncherContext = createContext<LauncherContextValue | null>(null);

export const LauncherProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [history, setHistory] = useState<Array<{ view: NavView; slug: string | null }>>([
    { view: 'discover', slug: null },
  ]);
  const [catalogQuery, setCatalogQuery] = useState<CatalogQuery>({
    page: 1,
    sort: 'Last Update',
    platform: 'PC',
    engine: 'All',
    state: 'All',
    tags: [],
    excludeTags: [],
  });

  const [library, setLibrary] = useState<LibraryGame[]>([]);
  const [remoteFavoriteGames, setRemoteFavoriteGames] = useState<GameSummary[]>([]);
  const [collections, setCollections] = useState<LibraryCollection[]>([]);
  const [catalogTags, setCatalogTags] = useState<TagItem[]>(CURATED_TAGS);
  const [runningGames, setRunningGames] = useState<RunningGameState[]>([]);
  const [downloads, setDownloads] = useState<DownloadTask[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [hostOS, setHostOS] = useState<HostOS>('win32');
  const [adblockStats, setAdblockStats] = useState<AdBlockStats>(DEFAULT_ADBLOCK);
  const [authState, setAuthState] = useState<LewdZoneAuthState>({ isAuthenticated: false, user: null });
  const libraryRef = useRef(library);
  const authStateRef = useRef(authState);
  const favoritesSyncRef = useRef({ running: false, pending: false });
  libraryRef.current = library;
  authStateRef.current = authState;
  const [discordUrl, setDiscordUrl] = useState<string>(LEWDZONE_DISCORD_URL);
  const [locked, setLocked] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const current = history[history.length - 1];

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      window.lz.library.list(),
      window.lz.library.listCollections(),
      window.lz.library.getRunning(),
      window.lz.downloads.list(),
      window.lz.settings.get(),
      window.lz.adblock.getStats(),
      window.lz.system.getHostOS(),
      window.lz.privacy.hasPin(),
      window.lz.auth.getState(),
    ])
      .then(([lib, cols, run, dls, set, adb, os, hasPin, auth]) => {
        if (!mounted) return;
        setLibrary(lib);
        setCollections(cols);
        setRunningGames(run);
        setDownloads(dls);
        setSettings(set);
        setAdblockStats(adb);
        setHostOS(os);
        setLocked(hasPin);
        setAuthState(auth);
        document.documentElement.dataset.accent = set.accentPreset || 'crimson';
        setCatalogQuery((prev) => ({
          ...prev,
          platform: set.defaultPlatform || 'All',
          excludeTags: set.globalExcludedTags || [],
        }));
      })
      .catch((err) => {
        console.error('Failed to bootstrap launcher state:', err);
      });

    // Sync full live catalog tags asynchronously
    window.lz.store
      .getTags(false)
      .then((tags) => {
        if (mounted && tags.length > 0) setCatalogTags(tags);
      })
      .catch(() => {
        // keep CURATED_TAGS fallback
      });

    const unsubLib = window.lz.library.onUpdate(setLibrary);
    const unsubCols = window.lz.library.onCollectionsUpdate(setCollections);
    const unsubRun = window.lz.library.onRunningChange(setRunningGames);
    const unsubDl = window.lz.downloads.onUpdate(setDownloads);
    const unsubAd = window.lz.adblock.onUpdate(setAdblockStats);
    const unsubAuth = window.lz.auth.onStateChange(setAuthState);
    const unsubBoss = window.lz.privacy.onBossKey(() => {
      window.lz.settings.get().then((s) => {
        if (mounted) setSettings(s);
      });
    });
    const unsubLock = window.lz.privacy.onLockRequested(() => {
      if (mounted) setLocked(true);
    });

    return () => {
      mounted = false;
      unsubLib();
      unsubCols();
      unsubRun();
      unsubDl();
      unsubAd();
      unsubAuth();
      unsubBoss();
      unsubLock();
    };
  }, []);

  const navigate = useCallback(
    (view: NavView, opts?: { slug?: string; catalogQuery?: CatalogQuery }) => {
      if (opts?.catalogQuery) {
        setCatalogQuery((prev) => ({ ...prev, ...opts.catalogQuery, page: opts.catalogQuery?.page ?? 1 }));
      }
      setHistory((prev) => {
        const nextSlug = opts?.slug ?? null;
        const last = prev[prev.length - 1];
        if (last.view === view && last.slug === nextSlug) return prev;
        return [...prev.slice(-24), { view, slug: nextSlug }];
      });
    },
    []
  );

  const openGame = useCallback(
    (slug: string) => {
      navigate('detail', { slug });
    },
    [navigate]
  );

  const goBack = useCallback(() => {
    setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const updated = await window.lz.settings.update(patch);
      setSettings(updated);
      if (updated.accentPreset) {
        document.documentElement.dataset.accent = updated.accentPreset;
      }
      if (patch.globalExcludedTags) {
        setCatalogQuery((prev) => ({ ...prev, excludeTags: updated.globalExcludedTags }));
      }
    },
    []
  );

  const preferredMirrorPlatform: MirrorPlatform = useMemo(() => {
    if (settings?.defaultPlatform && settings.defaultPlatform !== 'All') {
      return platformFilterToMirrorPlatform(settings.defaultPlatform);
    }
    return hostOSToMirrorPlatform(hostOS);
  }, [settings?.defaultPlatform, hostOS]);

  const smartInstall = useCallback(
    async (game: GameDetail, platform?: MirrorPlatform, variant?: string) => {
      try {
        await window.lz.downloads.smartInstall(game, platform || preferredMirrorPlatform, variant);
        notify(`Started Smart Install for ${game.title}`, 'success');
      } catch (err: any) {
        notify(err?.message || 'Failed to start download', 'danger');
      }
    },
    [notify, preferredMirrorPlatform]
  );

  const installMirror = useCallback(
    async (game: GameDetail, mirror: MirrorLink) => {
      try {
        await window.lz.downloads.installMirror(game, mirror);
        notify(`Started download from ${mirror.hostLabel}`, 'success');
      } catch (err: any) {
        notify(err?.message || 'Failed to start mirror download', 'danger');
      }
    },
    [notify]
  );

  const installSplitGroup = useCallback(
    async (game: GameDetail, mirrors: MirrorLink[]) => {
      try {
        await window.lz.downloads.installSplitGroup(game, mirrors);
        notify(`Started ${mirrors.length}-part download for ${game.title}`, 'success');
      } catch (err: any) {
        notify(err?.message || 'Failed to start multi-part download', 'danger');
      }
    },
    [notify]
  );

  const launchGame = useCallback(
    async (slug: string) => {
      const res = await window.lz.library.launch(slug);
      if (!res.ok) notify(res.error || 'Could not launch game', 'danger');
      else notify('Game launched', 'success');
    },
    [notify]
  );

  const stopGame = useCallback(
    async (slug: string) => {
      await window.lz.library.stop(slug);
      notify('Stopped game process', 'info');
    },
    [notify]
  );

  const refreshFavorites = useCallback(async () => {
    const sync = favoritesSyncRef.current;
    if (sync.running) {
      sync.pending = true;
      return;
    }

    sync.running = true;
    try {
      do {
        sync.pending = false;
        const account = authStateRef.current;
        if (!account.isAuthenticated) {
          setRemoteFavoriteGames([]);
          return;
        }
        const accountId = account.user?.id;
        const linkedGames = libraryRef.current.filter(
          (game) => Number.isInteger(game.postId) && Number(game.postId) > 0
        );
        const remoteState =
          linkedGames.length > 0
            ? await window.lz.auth.getGameStates(linkedGames.map((game) => Number(game.postId)))
            : { favorites: {}, shelves: {} };

        for (const game of linkedGames) {
          const currentAccount = authStateRef.current;
          if (!currentAccount.isAuthenticated || currentAccount.user?.id !== accountId) return;
          const remoteFavorite = Boolean(remoteState.favorites[Number(game.postId)]);
          if (game.favorite && !remoteFavorite) {
            const result = await window.lz.auth.toggleFavorite(Number(game.postId));
            if (!result.isFavorited) {
              throw new Error(`Could not sync "${game.title}" to LewdZone Favorites.`);
            }
          } else if (!game.favorite && remoteFavorite) {
            const updated = await window.lz.library.toggleFavorite(game.slug);
            if (!updated?.favorite) {
              throw new Error(`Could not sync "${game.title}" to launcher Favorites.`);
            }
          }
        }

        const favorites = await window.lz.auth.getProfileCollection('favorites');
        const currentAccount = authStateRef.current;
        if (currentAccount.isAuthenticated && currentAccount.user?.id === accountId) {
          setRemoteFavoriteGames(favorites);
        }
      } while (sync.pending);
    } finally {
      sync.running = false;
    }
  }, []);

  const favoriteSyncKey = useMemo(
    () =>
      library
        .filter((game) => Number.isInteger(game.postId) && Number(game.postId) > 0)
        .map((game) => `${game.slug}:${game.postId}:${Number(game.favorite)}`)
        .sort()
        .join('|'),
    [library]
  );
  useEffect(() => {
    if (!authState.isAuthenticated) {
      setRemoteFavoriteGames([]);
      return;
    }
    void refreshFavorites().catch((err) => {
      notify(err instanceof Error ? err.message : 'Failed to sync Favorites.', 'danger');
    });
  }, [authState.isAuthenticated, authState.user?.id, favoriteSyncKey, refreshFavorites, notify]);

  const toggleFavorite = useCallback(
    async (slug: string, postId?: number): Promise<boolean> => {
      const localGame = library.find((game) => game.slug === slug);
      const candidateId = postId || localGame?.postId;
      const gameId =
        Number.isInteger(candidateId) && Number(candidateId) > 0 ? Number(candidateId) : undefined;

      if (!authState.isAuthenticated) {
        if (!localGame) {
          throw new Error('Sign in to favorite games that are not installed.');
        }
        const updated = await window.lz.library.toggleFavorite(slug);
        if (!updated) throw new Error('Could not update launcher Favorites.');
        return updated.favorite;
      }

      if (!gameId && localGame) {
        const updated = await window.lz.library.toggleFavorite(slug);
        if (!updated) throw new Error('Could not update launcher Favorites.');
        notify('This local game is not linked to a LewdZone account, so its Favorite stays on this device.', 'warning');
        return updated.favorite;
      }

      let remoteFavorite = false;
      if (gameId && gameId > 0) {
        const state = await window.lz.auth.getGameStates([gameId]);
        remoteFavorite = Boolean(state.favorites[gameId]);
      }

      const localFavorite = Boolean(localGame?.favorite);
      const nextFavorite = !(localFavorite || remoteFavorite);
      if (gameId && remoteFavorite !== nextFavorite) {
        const updated = await window.lz.auth.toggleFavorite(gameId);
        if (updated.isFavorited !== nextFavorite) {
          throw new Error('LewdZone did not confirm the requested Favorites change.');
        }
      }
      if (localGame && localFavorite !== nextFavorite) {
        const updated = await window.lz.library.toggleFavorite(slug);
        if (!updated || updated.favorite !== nextFavorite) {
          throw new Error('Could not sync the launcher Favorite state.');
        }
      }
      if (!gameId && !localGame) {
        throw new Error('Could not find this game in your launcher or LewdZone account.');
      }
      if (gameId) {
        try {
          setRemoteFavoriteGames(await window.lz.auth.getProfileCollection('favorites'));
        } catch (err) {
          notify(
            err instanceof Error
              ? `Favorite updated, but the Favorites list could not refresh: ${err.message}`
              : 'Favorite updated, but the Favorites list could not refresh.',
            'warning'
          );
        }
      }
      return nextFavorite;
    },
    [authState.isAuthenticated, library, notify]
  );

  const libraryBySlug = useMemo(() => {
    const map = new Map<string, LibraryGame>();
    for (const g of library) map.set(g.slug, g);
    return map;
  }, [library]);

  const runningSlugs = useMemo(() => new Set(runningGames.map((r) => r.slug)), [runningGames]);

  const syncDiscordUrl = useCallback((url?: string) => {
    const valid = normalizeDiscordInviteUrl(url);
    if (valid) setDiscordUrl(valid);
  }, []);

  const refreshCatalogTags = useCallback(async () => {
    const tags = await window.lz.store.getTags(true);
    if (tags.length > 0) {
      setCatalogTags(tags);
      notify(`Synced ${tags.length} live catalog tags`, 'success');
    }
  }, [notify]);

  const refreshAuth = useCallback(async () => {
    const next = await window.lz.auth.refresh();
    setAuthState(next);
    if (next.isAuthenticated && authState.isAuthenticated) {
      await refreshFavorites();
    }
    return next;
  }, [authState.isAuthenticated, refreshFavorites]);

  const loginWithCredentials = useCallback(
    async (usernameOrEmail: string, password: string) => {
      const next = await window.lz.auth.loginWithCredentials(usernameOrEmail, password);
      setAuthState(next);
      if (next.isAuthenticated) {
        notify(`Signed in as ${next.user?.name || 'LewdZone Member'}`, 'success');
      }
      return next;
    },
    [notify]
  );

  const logoutAccount = useCallback(async () => {
    const next = await window.lz.auth.logout();
    setAuthState(next);
    notify('Signed out of LewdZone', 'info');
  }, [notify]);

  const activeDownloadsCount = useMemo(
    () =>
      downloads.filter(
        (d) =>
          d.stage !== 'completed' &&
          d.stage !== 'failed' &&
          d.stage !== 'cancelled' &&
          d.stage !== 'paused'
      ).length,
    [downloads]
  );

  const value: LauncherContextValue = {
    view: current.view,
    selectedSlug: current.slug,
    catalogQuery,
    setCatalogQuery,
    navigate,
    openGame,
    goBack,
    canGoBack: history.length > 1,
    library,
    libraryBySlug,
    remoteFavoriteGames,
    refreshFavorites,
    collections,
    catalogTags,
    refreshCatalogTags,
    runningGames,
    runningSlugs,
    downloads,
    activeDownloadsCount,
    settings,
    hostOS,
    preferredMirrorPlatform,
    adblockStats,
    authState,
    discordUrl,
    syncDiscordUrl,
    locked,
    unlockApp: () => setLocked(false),
    lockApp: () => setLocked(true),
    toasts,
    notify,
    dismissToast,
    updateSettings,
    loginWithCredentials,
    logoutAccount,
    refreshAuth,
    smartInstall,
    installMirror,
    installSplitGroup,
    launchGame,
    stopGame,
    toggleFavorite,
  };

  return <LauncherContext.Provider value={value}>{children}</LauncherContext.Provider>;
};

export function useLauncher(): LauncherContextValue {
  const ctx = useContext(LauncherContext);
  if (!ctx) throw new Error('useLauncher must be used within LauncherProvider');
  return ctx;
}
