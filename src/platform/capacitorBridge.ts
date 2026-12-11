import { Capacitor } from '@capacitor/core';
import type {
  AdBlockStats,
  AppSettings,
  CatalogQuery,
  CatalogResult,
  DownloadTask,
  ExtraLink,
  GameDetail,
  HomeData,
  HostVaultSummary,
  LewdZoneAPI,
  LibraryCollection,
  LibraryGame,
  MirrorHealthRecord,
  MirrorLink,
  MirrorPlatform,
  RunningGameState,
  TagItem,
} from '@shared/types';
import {
  buildCatalogUrl,
  LEWDZONE_BASE_URL,
  parseCatalogHtml,
  parseCatalogTagsHtml,
  parseGameDetailHtml,
  parseHomeFeaturedHtml,
  parseHomeRailsHtml,
  parseSiteDiscordUrl,
  resolveLewdZoneUrl,
} from '@shared/lewdzoneParser';
import { CURATED_TAGS } from '@shared/tags';
import { getHostMeta } from '@shared/hosts';
import { LewdZoneNative } from './nativePlugin';
import {
  nativeFetchText,
  resolveMobileHostDownload,
  resolveMobileTransferToken,
  type MobileVaultCreds,
} from './mobileResolvers';

const STORAGE_KEYS = {
  settings: 'lz_mobile_settings_v1',
  library: 'lz_mobile_library_v1',
  collections: 'lz_mobile_collections_v1',
  tags: 'lz_mobile_tags_v1',
  pin: 'lz_mobile_pin_v1',
  vault: 'lz_mobile_vault_v1',
};

const DEFAULT_COLLECTIONS: LibraryCollection[] = [
  { id: 'playing', name: 'Playing', color: '#22c55e', createdAt: 1 },
  { id: 'backlog', name: 'Backlog', color: '#38bdf8', createdAt: 2 },
  { id: 'completed', name: 'Completed', color: '#a855f7', createdAt: 3 },
];

const DEFAULT_SETTINGS: AppSettings = {
  libraryDir: 'Android/data/com.helixorigin.lewdzone.launcher/files/Games',
  downloadsDir: 'Android/data/com.helixorigin.lewdzone.launcher/files/Downloads',
  defaultPlatform: 'Android',
  autoDeleteArchives: false,
  adBlockEnabled: true,
  sfwBlurCovers: false,
  minimizeToTray: false,
  desktopNotifications: true,
  autoCheckUpdatesOnLaunch: true,
  scheduledUpdates: [],
  accentPreset: 'crimson',
  viewMode: 'grid',
  privacyPinEnabled: false,
  globalExcludedTags: [],
  mirrorPriority: ['pixeldrain', 'gofile', 'fileknot', 'transfaze', 'buzzheavier', 'mediafire'],
  maxConcurrentDownloads: 2,
  speedLimitKBps: 0,
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage quota fallback
  }
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function sanitizeFileName(name: string): string {
  return (name || 'download.apk').replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_').trim() || 'download.apk';
}

export function installCapacitorBridge(): void {
  if (typeof window === 'undefined' || window.lz) return;

  const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

  const memCache = new Map<string, { data: unknown; expiresAt: number }>();
  const getCached = <T,>(k: string): T | null => {
    const hit = memCache.get(k);
    if (!hit || Date.now() > hit.expiresAt) {
      memCache.delete(k);
      return null;
    }
    return hit.data as T;
  };
  const setCached = (k: string, data: unknown, ttlMs: number) => {
    memCache.set(k, { data, expiresAt: Date.now() + ttlMs });
  };

  let settings: AppSettings = { ...DEFAULT_SETTINGS, ...readJson<Partial<AppSettings>>(STORAGE_KEYS.settings, {}) };
  let library: LibraryGame[] = readJson<LibraryGame[]>(STORAGE_KEYS.library, []);
  let collections: LibraryCollection[] = readJson<LibraryCollection[]>(STORAGE_KEYS.collections, DEFAULT_COLLECTIONS);
  let vaultCreds: MobileVaultCreds = readJson<MobileVaultCreds>(STORAGE_KEYS.vault, {});
  let downloads: DownloadTask[] = [];
  const mirrorHealth: Record<string, MirrorHealthRecord> = {};
  let adblockStats: AdBlockStats = {
    enabled: settings.adBlockEnabled,
    engineReady: isNativeAndroid,
    blockedRequests: 0,
    blockedPopups: 0,
    blockedNavigations: 0,
    recentBlocked: [],
  };

  const downloadSubs = new Set<(tasks: DownloadTask[]) => void>();
  const librarySubs = new Set<(games: LibraryGame[]) => void>();
  const runningSubs = new Set<(running: RunningGameState[]) => void>();
  const collectionSubs = new Set<(cols: LibraryCollection[]) => void>();
  const adblockSubs = new Set<(stats: AdBlockStats) => void>();
  const bossKeySubs = new Set<() => void>();
  const lockSubs = new Set<() => void>();

  const emitDownloads = () => {
    const snap = [...downloads];
    downloadSubs.forEach((cb) => cb(snap));
  };
  const emitLibrary = () => {
    writeJson(STORAGE_KEYS.library, library);
    const snap = [...library];
    librarySubs.forEach((cb) => cb(snap));
  };
  const emitCollections = () => {
    writeJson(STORAGE_KEYS.collections, collections);
    const snap = [...collections];
    collectionSubs.forEach((cb) => cb(snap));
  };
  const emitAdblock = () => {
    const snap = { ...adblockStats, recentBlocked: [...adblockStats.recentBlocked] };
    adblockSubs.forEach((cb) => cb(snap));
  };

  if (isNativeAndroid) {
    LewdZoneNative.getStorageDirs()
      .then((dirs) => {
        settings = { ...settings, libraryDir: dirs.libraryDir, downloadsDir: dirs.downloadsDir };
        writeJson(STORAGE_KEYS.settings, settings);
      })
      .catch(() => undefined);

    LewdZoneNative.addListener('downloadProgress', (ev) => {
      const idx = downloads.findIndex((t) => t.id === ev.taskId);
      if (idx === -1) return;
      const t = { ...downloads[idx] };
      t.downloadedBytes = ev.downloadedBytes;
      t.totalBytes = ev.totalBytes || t.totalBytes;
      t.speedBytesPerSec = ev.speedBytesPerSec || 0;
      t.progress = t.totalBytes > 0 ? Math.min(99, Math.round((t.downloadedBytes / t.totalBytes) * 100)) : t.progress;
      if (t.speedBytesPerSec > 0 && t.totalBytes > t.downloadedBytes) {
        t.etaSeconds = Math.ceil((t.totalBytes - t.downloadedBytes) / t.speedBytesPerSec);
      }
      downloads[idx] = t;
      emitDownloads();
    }).catch(() => undefined);

    LewdZoneNative.addListener('adBlocked', (ev) => {
      adblockStats.blockedRequests += 1;
      adblockStats.recentBlocked = [
        { domain: ev.domain, reason: ev.reason, timestamp: Date.now() },
        ...adblockStats.recentBlocked.slice(0, 49),
      ];
      emitAdblock();
    }).catch(() => undefined);
  }

  const updateTask = (taskId: string, patch: Partial<DownloadTask>) => {
    const idx = downloads.findIndex((t) => t.id === taskId);
    if (idx === -1) return;
    downloads[idx] = { ...downloads[idx], ...patch };
    emitDownloads();
  };

  const fetchHtml = async (url: string): Promise<string> => {
    const res = await nativeFetchText(url);
    if (res.status >= 400) {
      throw new Error(`LewdZone returned HTTP ${res.status}`);
    }
    return res.text;
  };

  const getCatalog = async (query: CatalogQuery): Promise<CatalogResult> => {
    const { page, url } = buildCatalogUrl(query);
    const hit = getCached<CatalogResult>(`catalog:${url}`);
    if (hit) return hit;
    const html = await fetchHtml(url);
    const result = parseCatalogHtml(html, page);
    setCached(`catalog:${url}`, result, 3 * 60 * 1000);
    return result;
  };

  const getGameDetail = async (
    slug: string,
    forceRefresh = false,
    version?: string
  ): Promise<GameDetail> => {
    const verKey = (version || '').trim();
    const key = `game:${slug}:${verKey || 'latest'}`;
    if (!forceRefresh) {
      const hit = getCached<GameDetail>(key);
      if (hit) return hit;
    }
    const baseUrl = `${LEWDZONE_BASE_URL}/game/${encodeURIComponent(slug)}/`;
    const url = verKey ? `${baseUrl}?ver=${encodeURIComponent(verKey)}` : baseUrl;
    const html = await fetchHtml(url);
    const detail = parseGameDetailHtml(html, slug, url);
    setCached(key, detail, 10 * 60 * 1000);
    return detail;
  };

  const rankMobileMirrors = (mirrors: MirrorLink[], platform: MirrorPlatform, variant?: string): MirrorLink[] => {
    const pool = mirrors.filter((m) => m.platform === platform && (!variant || m.variant === variant));
    const list = pool.length ? pool : mirrors.filter((m) => m.platform === 'android');
    const priority = settings.mirrorPriority || DEFAULT_SETTINGS.mirrorPriority;

    return [...list].sort((a, b) => {
      const ai = priority.indexOf(a.host);
      const bi = priority.indexOf(b.host);
      const ap = ai === -1 ? 99 : ai;
      const bp = bi === -1 ? 99 : bi;
      if (ap !== bp) return ap - bp;
      const at = getHostMeta(a.host).tier === 'native' ? 0 : 1;
      const bt = getHostMeta(b.host).tier === 'native' ? 0 : 1;
      return at - bt;
    });
  };

  const runMirrorInstall = async (taskId: string, game: GameDetail, candidates: MirrorLink[]): Promise<void> => {
    const attempts: string[] = [];

    for (const mirror of candidates) {
      try {
        updateTask(taskId, {
          host: mirror.hostLabel,
          stage: 'resolving_transfer',
          stageMessage: `Resolving ${mirror.hostLabel} link...`,
          attemptsLog: [...attempts, `Trying ${mirror.hostLabel}`],
        });

        let revealedUrl = mirror.directUrl || '';
        if (mirror.token) {
          const transfer = await resolveMobileTransferToken(mirror.token, (rem, total) => {
            updateTask(taskId, {
              stage: 'waiting_transfer',
              stageMessage: `LewdZone transfer timer (${rem}s / ${total}s)...`,
            });
          });
          if (transfer.requiresInteractiveTransfer && transfer.transferPageUrl) {
            revealedUrl = transfer.transferPageUrl;
          } else {
            revealedUrl = transfer.url;
          }
        }

        updateTask(taskId, {
          stage: 'resolving_host',
          stageMessage: `Preparing ${mirror.hostLabel} download...`,
        });

        const resolved = await resolveMobileHostDownload(mirror.host, revealedUrl, vaultCreds);
        let downloadUrl = resolved.directUrl || '';
        let headers = resolved.headers || {};
        let fileName = sanitizeFileName(
          resolved.fileName || `${game.slug}-${game.version || 'latest'}.${mirror.platform === 'android' ? 'apk' : 'zip'}`
        );

        if (resolved.requiresInteractive) {
          updateTask(taskId, {
            stage: 'awaiting_user_verification',
            stageMessage: `Complete download in AdShield Safe View (${mirror.hostLabel})...`,
          });
          const captured = await LewdZoneNative.openSafeDownloadView({
            url: resolved.interactiveUrl || revealedUrl,
            title: `${game.title} — ${mirror.hostLabel}`,
            adBlockEnabled: settings.adBlockEnabled,
          });
          if (captured.cancelled || !captured.url) {
            throw new Error('Download cancelled in Safe View.');
          }
          downloadUrl = captured.url;
          if (captured.suggestedFileName) fileName = sanitizeFileName(captured.suggestedFileName);
          if (captured.cookies) headers = { ...headers, Cookie: captured.cookies };
          if (captured.userAgent) headers = { ...headers, 'User-Agent': captured.userAgent };
        }

        if (!downloadUrl) throw new Error(`Could not resolve download URL for ${mirror.hostLabel}.`);

        updateTask(taskId, {
          stage: 'downloading',
          stageMessage: `Downloading ${fileName}...`,
          fileName,
          totalBytes: resolved.fileSize || 0,
        });

        const dlResult = await LewdZoneNative.downloadFile({
          taskId,
          url: downloadUrl,
          fileName,
          headers,
        });

        mirrorHealth[`${mirror.host}:${mirror.id}`] = {
          key: `${mirror.host}:${mirror.id}`,
          host: mirror.host,
          status: 'ok',
          updatedAt: Date.now(),
        };

        const isApk = dlResult.filePath.toLowerCase().endsWith('.apk');
        let pkgName: string | undefined;
        if (isApk) {
          updateTask(taskId, {
            stage: 'extracting',
            progress: 96,
            stageMessage: 'Inspecting APK package & launching Android installer...',
          });
          try {
            const info = await LewdZoneNative.getApkInfo({ filePath: dlResult.filePath });
            pkgName = info.packageName;
          } catch {
            // optional metadata
          }
          await LewdZoneNative.installApk({ filePath: dlResult.filePath }).catch(() => undefined);
        }

        const existingIdx = library.findIndex((g) => g.slug === game.slug);
        const entry: LibraryGame = {
          slug: game.slug,
          postId: game.postId,
          title: game.title,
          developer: game.developer,
          engine: game.engine,
          coverUrl: game.coverUrl,
          installedVersion: game.version || 'Unknown',
          latestKnownVersion: game.version || undefined,
          hasUpdate: false,
          installDir: settings.downloadsDir,
          executablePath: dlResult.filePath,
          executableType: isApk ? 'apk' : 'native',
          platform: mirror.platform,
          androidPackageName: pkgName,
          diskSizeBytes: dlResult.totalBytes,
          installedAt: Date.now(),
          playtimeSeconds: existingIdx >= 0 ? library[existingIdx].playtimeSeconds : 0,
          favorite: existingIdx >= 0 ? library[existingIdx].favorite : false,
          collections: existingIdx >= 0 ? library[existingIdx].collections : ['playing'],
          tags: game.tags.map((t) => t.label),
        };

        if (existingIdx >= 0) library[existingIdx] = entry;
        else library = [entry, ...library];
        emitLibrary();

        updateTask(taskId, {
          stage: 'completed',
          progress: 100,
          downloadedBytes: dlResult.totalBytes,
          totalBytes: dlResult.totalBytes,
          archivePath: dlResult.filePath,
          installDir: settings.downloadsDir,
          stageMessage: isApk ? 'Downloaded! Tap Launch or Install APK.' : 'Download complete.',
          finishedAt: Date.now(),
        });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        attempts.push(`${mirror.hostLabel}: ${msg}`);
        mirrorHealth[`${mirror.host}:${mirror.id}`] = {
          key: `${mirror.host}:${mirror.id}`,
          host: mirror.host,
          status: /quota|limit/i.test(msg) ? 'quota' : 'failed',
          detail: msg,
          updatedAt: Date.now(),
        };
      }
    }

    updateTask(taskId, {
      stage: 'failed',
      stageMessage: 'All mirrors failed.',
      error: attempts[attempts.length - 1] || 'Download failed.',
      attemptsLog: attempts,
      finishedAt: Date.now(),
    });
  };

  const enqueueMobileDownload = (game: GameDetail, candidates: MirrorLink[], platform: MirrorPlatform): DownloadTask => {
    const first = candidates[0];
    const task: DownloadTask = {
      id: `mob-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      gameSlug: game.slug,
      gameTitle: game.title,
      gameVersion: game.version || 'Unknown',
      gameCover: game.coverUrl,
      gameEngine: game.engine,
      gameDeveloper: game.developer,
      platform,
      variant: first?.variant || 'Android APK',
      host: first?.hostLabel || 'Auto',
      stage: 'queued',
      stageMessage: 'Queued on Android...',
      progress: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      speedBytesPerSec: 0,
      attemptsLog: [],
      startedAt: Date.now(),
    };
    downloads = [task, ...downloads];
    emitDownloads();

    if (candidates.length === 0) {
      updateTask(task.id, {
        stage: 'failed',
        stageMessage: 'No Android mirrors found for this game.',
        error: 'This title does not list an Android build on LewdZone.',
        finishedAt: Date.now(),
      });
    } else {
      void runMirrorInstall(task.id, game, candidates);
    }
    return task;
  };

  const api: LewdZoneAPI = {
    window: {
      minimize: async () => undefined,
      maximizeToggle: async () => undefined,
      close: async () => undefined,
      isMaximized: async () => false,
      openExternal: async (url) => {
        if (isNativeAndroid) await LewdZoneNative.openExternal({ url });
        else window.open(url, '_blank', 'noopener,noreferrer');
      },
      openWebGame: async (_title, url) => {
        if (isNativeAndroid) await LewdZoneNative.openExternal({ url });
        else window.open(url, '_blank', 'noopener,noreferrer');
      },
      pickDirectory: async () => null,
      pickExecutable: async () => null,
      openFolder: async () => undefined,
    },
    store: {
      getHome: async (forceRefresh = false): Promise<HomeData> => {
        if (!forceRefresh) {
          const hit = getCached<HomeData>('home');
          if (hit) return hit;
        }
        const homeHtml = await fetchHtml(`${LEWDZONE_BASE_URL}/`);
        const rails = parseHomeRailsHtml(homeHtml);
        const [popCatalog, recentCatalog, newCatalog] = await Promise.all([
          rails.popular.length >= 6 ? Promise.resolve(null) : getCatalog({ sort: 'Popularity', page: 1 }),
          rails.recentlyUpdated.length >= 6 ? Promise.resolve(null) : getCatalog({ sort: 'Last Update', page: 1 }),
          rails.newGames.length >= 6 ? Promise.resolve(null) : getCatalog({ sort: 'New to Old', page: 1 }),
        ]);
        const popular = (rails.popular.length >= 6 ? rails.popular : popCatalog?.games || []).slice(0, 12);
        const recentlyUpdated = (
          rails.recentlyUpdated.length >= 6 ? rails.recentlyUpdated : recentCatalog?.games || []
        ).slice(0, 12);
        const newGames = (rails.newGames.length >= 6 ? rails.newGames : newCatalog?.games || []).slice(0, 12);
        const data: HomeData = {
          featured: parseHomeFeaturedHtml(homeHtml, popular),
          popular,
          recentlyUpdated,
          newGames,
          topRated: rails.topRated.slice(0, 12),
          completed: rails.completed.slice(0, 12),
          discordUrl: parseSiteDiscordUrl(homeHtml),
        };
        setCached('home', data, 5 * 60 * 1000);
        return data;
      },
      getCatalog,
      getGameDetail,
      getTags: async (forceRefresh = false): Promise<TagItem[]> => {
        if (!forceRefresh) {
          const stored = readJson<{ fetchedAt: number; tags: TagItem[] } | null>(STORAGE_KEYS.tags, null);
          if (stored && stored.tags.length > 0 && Date.now() - stored.fetchedAt < 24 * 60 * 60 * 1000) {
            return stored.tags;
          }
        }
        try {
          const html = await fetchHtml(`${LEWDZONE_BASE_URL}/game-genres/`);
          const tags = parseCatalogTagsHtml(html);
          if (tags.length > 0) {
            writeJson(STORAGE_KEYS.tags, { fetchedAt: Date.now(), tags });
            return tags;
          }
        } catch {
          // fallback
        }
        return CURATED_TAGS;
      },
      searchQuick: async (q: string) => {
        const clean = q.trim();
        if (clean.length < 2) return [];
        try {
          const res = await nativeFetchText(`${LEWDZONE_BASE_URL}/api/search?q=${encodeURIComponent(clean)}`);
          const json = JSON.parse(res.text) as { games?: any[] };
          return (json.games || []).slice(0, 10).map((g) => ({
            id: Number(g.id || 0),
            title: String(g.title || ''),
            slug: String(g.slug || ''),
            coverUrl: resolveLewdZoneUrl(g.coverThumb || g.cover || ''),
            engine: String(g.engine || ''),
            developer: String(g.developer || ''),
          }));
        } catch {
          return [];
        }
      },
      getVersionNotes: async (slug: string, versionId: number) => {
        try {
          const res = await nativeFetchText(
            `${LEWDZONE_BASE_URL}/api/lz/version-notes?slug=${encodeURIComponent(slug)}&id=${encodeURIComponent(String(versionId))}`
          );
          const json = JSON.parse(res.text) as { html?: string };
          return String(json?.html || '');
        } catch {
          return '';
        }
      },
      getGameStats: async () => null,
      getDevelopers: async () => [],
      getBlogPosts: async () => [],
      getAzGames: async () => [],
      getLeaderboard: async () => ({ topUsers: [], rules: [] }),
      getCommunityLists: async () => [],
      getListGames: async () => [],
      getGameComments: async () => ({ comments: [], totalCount: 0 }),
      clearCache: async () => {
        memCache.clear();
      },
    },
    auth: {
      getState: async () => ({ isAuthenticated: false, user: null }),
      refresh: async () => ({ isAuthenticated: false, user: null }),
      loginWithCredentials: async () => {
        throw new Error('LewdZone profile sign-in is currently supported on Desktop.');
      },
      importSessionToken: async () => {
        throw new Error('LewdZone session-token sign-in is currently supported on Desktop.');
      },
      logout: async () => ({ isAuthenticated: false, user: null }),
      getGameStates: async () => ({ favorites: {}, shelves: {} }),
      toggleFavorite: async () => {
        throw new Error('Sign in on Desktop to sync LewdZone favorites.');
      },
      getProfileCollection: async () => [],
      getProfileLists: async () => [],
      submitGameComment: async () => {
        throw new Error('LewdZone comments are currently supported on Desktop.');
      },
      getGameReviews: async () => ({
        average: 0,
        totalCount: 0,
        reviewCount: 0,
        userRating: null,
      }),
      submitGameReview: async () => {
        throw new Error('LewdZone reviews are currently supported on Desktop.');
      },
      getRequests: async () => [],
      getRequestUserState: async () => ({ signedIn: false, voted: [], mine: [] }),
      voteForRequest: async () => {
        throw new Error('LewdZone request voting is currently supported on Desktop.');
      },
      getNotifications: async () => ({ notifications: [], unreadCount: 0 }),
      markNotificationsRead: async () => undefined,
      reportBrokenLink: async () => ({
        ok: false,
        message: 'Sign in on Desktop to report broken links in-app.',
      }),
      onStateChange: () => () => undefined,
    },
    downloads: {
      list: async () => [...downloads],
      smartInstall: async (game, platform = 'android', variant) => {
        const ranked = rankMobileMirrors(game.mirrors, platform, variant);
        return enqueueMobileDownload(game, ranked, platform);
      },
      installMirror: async (game, mirror) => enqueueMobileDownload(game, [mirror], mirror.platform),
      installSplitGroup: async (game, mirrors) =>
        enqueueMobileDownload(game, mirrors, mirrors[0]?.platform || 'android'),
      installExtra: async (_slug, extra: ExtraLink) => {
        if (isNativeAndroid) {
          await LewdZoneNative.openExternal({ url: extra.url });
        } else {
          window.open(extra.url, '_blank', 'noopener,noreferrer');
        }
        return { ok: true, message: `Opened ${extra.label}` };
      },
      pause: async (taskId) => {
        if (isNativeAndroid) await LewdZoneNative.cancelDownload({ taskId }).catch(() => undefined);
        updateTask(taskId, { stage: 'paused', stageMessage: 'Paused', speedBytesPerSec: 0 });
      },
      resume: async (taskId) => {
        updateTask(taskId, { stage: 'failed', stageMessage: 'Start download again from game page to resume.' });
      },
      reorder: async () => undefined,
      cancel: async (taskId) => {
        if (isNativeAndroid) await LewdZoneNative.cancelDownload({ taskId }).catch(() => undefined);
        updateTask(taskId, { stage: 'cancelled', stageMessage: 'Cancelled', speedBytesPerSec: 0, finishedAt: Date.now() });
      },
      remove: async (taskId) => {
        downloads = downloads.filter((t) => t.id !== taskId);
        emitDownloads();
      },
      clearCompleted: async () => {
        downloads = downloads.filter(
          (t) => t.stage !== 'completed' && t.stage !== 'failed' && t.stage !== 'cancelled'
        );
        emitDownloads();
      },
      getMirrorHealth: async () => ({ ...mirrorHealth }),
      onUpdate: (cb) => {
        downloadSubs.add(cb);
        return () => downloadSubs.delete(cb);
      },
    },
    library: {
      list: async () => [...library],
      getRunning: async () => [],
      launch: async (slug) => {
        const game = library.find((g) => g.slug === slug);
        if (!game) return { ok: false, error: 'Game not found in library.' };
        if (game.webUrl) {
          await api.window.openExternal(game.webUrl);
          return { ok: true };
        }
        if (isNativeAndroid) {
          if (game.androidPackageName) {
            const check = await LewdZoneNative.isPackageInstalled({ packageName: game.androidPackageName });
            if (check.installed) {
              const res = await LewdZoneNative.launchPackage({ packageName: game.androidPackageName });
              if (res.ok) {
                game.lastPlayedAt = Date.now();
                emitLibrary();
              }
              return res;
            }
          }
          if (game.executablePath?.toLowerCase().endsWith('.apk')) {
            const installRes = await LewdZoneNative.installApk({ filePath: game.executablePath });
            return { ok: installRes.ok, error: installRes.ok ? undefined : installRes.message };
          }
        }
        return { ok: false, error: 'Install the downloaded APK to launch on Android.' };
      },
      stop: async () => undefined,
      toggleFavorite: async (slug) => {
        const g = library.find((item) => item.slug === slug);
        if (!g) return null;
        g.favorite = !g.favorite;
        emitLibrary();
        return g;
      },
      setExecutable: async (slug, exePath) => {
        const g = library.find((item) => item.slug === slug);
        if (!g) return null;
        g.executablePath = exePath;
        emitLibrary();
        return g;
      },
      setCustomSaveDir: async (slug, saveDir) => {
        const g = library.find((item) => item.slug === slug);
        if (!g) return null;
        g.customSaveDir = saveDir || undefined;
        emitLibrary();
        return g;
      },
      setGameCollections: async (slug, collectionIds) => {
        const g = library.find((item) => item.slug === slug);
        if (!g) return null;
        g.collections = collectionIds;
        emitLibrary();
        return g;
      },
      listCollections: async () => [...collections],
      createCollection: async (name, color = '#f43f5e') => {
        const col: LibraryCollection = {
          id: `col-${Date.now()}`,
          name: name.trim(),
          color,
          createdAt: Date.now(),
        };
        collections = [...collections, col];
        emitCollections();
        return col;
      },
      deleteCollection: async (id) => {
        collections = collections.filter((c) => c.id !== id);
        library = library.map((g) => ({
          ...g,
          collections: (g.collections || []).filter((cid) => cid !== id),
        }));
        emitCollections();
        emitLibrary();
      },
      detectSavePaths: async () => [],
      listSaveBackups: async () => [],
      backupSaves: async () => ({ ok: false, error: 'Android OS sandboxes third-party app saves.' }),
      restoreSaveBackup: async () => ({ ok: false, error: 'Android OS sandboxes third-party app saves.' }),
      deleteSaveBackup: async () => undefined,
      checkRpgMakerRtp: async () => ({ isRpgMaker: false }),
      uninstall: async (slug, deleteFiles) => {
        const g = library.find((item) => item.slug === slug);
        if (deleteFiles && g?.executablePath && isNativeAndroid) {
          await LewdZoneNative.deleteFile({ filePath: g.executablePath }).catch(() => undefined);
        }
        library = library.filter((item) => item.slug !== slug);
        emitLibrary();
      },
      importLocal: async (payload) => {
        const entry: LibraryGame = {
          slug: `local-${Date.now()}`,
          title: payload.title,
          developer: payload.developer || 'Local',
          engine: payload.engine || 'Android',
          coverUrl: '',
          installedVersion: payload.version || '1.0',
          installDir: payload.installDir,
          executablePath: payload.executablePath,
          executableType: 'apk',
          platform: 'android',
          installedAt: Date.now(),
          playtimeSeconds: 0,
          favorite: false,
          tags: [],
        };
        library = [entry, ...library];
        emitLibrary();
        return entry;
      },
      checkUpdates: async () => {
        let updatesFound = 0;
        for (const g of library) {
          if (g.slug.startsWith('local-')) continue;
          try {
            const d = await getGameDetail(g.slug, true);
            if (d.version && d.version !== g.installedVersion) {
              g.latestKnownVersion = d.version;
              g.hasUpdate = true;
              updatesFound++;
            }
          } catch {
            // ignore individual check failure
          }
        }
        emitLibrary();
        return { checked: library.length, updatesFound };
      },
      onUpdate: (cb) => {
        librarySubs.add(cb);
        return () => librarySubs.delete(cb);
      },
      onRunningChange: (cb) => {
        runningSubs.add(cb);
        return () => runningSubs.delete(cb);
      },
      onCollectionsUpdate: (cb) => {
        collectionSubs.add(cb);
        return () => collectionSubs.delete(cb);
      },
    },
    settings: {
      get: async () => ({ ...settings }),
      update: async (patch) => {
        settings = { ...settings, ...patch };
        adblockStats.enabled = settings.adBlockEnabled;
        writeJson(STORAGE_KEYS.settings, settings);
        emitAdblock();
        return { ...settings };
      },
    },
    privacy: {
      hasPin: async () => Boolean(localStorage.getItem(STORAGE_KEYS.pin)),
      setPin: async (pin) => {
        const trimmed = pin.trim();
        if (trimmed.length < 4 || trimmed.length > 16) return false;
        const salt = Math.random().toString(36).slice(2) + Date.now().toString(36);
        const hash = await sha256Hex(`${salt}:${trimmed}`);
        writeJson(STORAGE_KEYS.pin, { salt, hash });
        settings = { ...settings, privacyPinEnabled: true };
        writeJson(STORAGE_KEYS.settings, settings);
        return true;
      },
      verifyPin: async (pin) => {
        const stored = readJson<{ salt: string; hash: string } | null>(STORAGE_KEYS.pin, null);
        if (!stored) return true;
        const hash = await sha256Hex(`${stored.salt}:${pin.trim()}`);
        return hash === stored.hash;
      },
      clearPin: async () => {
        localStorage.removeItem(STORAGE_KEYS.pin);
        settings = { ...settings, privacyPinEnabled: false };
        writeJson(STORAGE_KEYS.settings, settings);
      },
      triggerBossKey: async () => {
        bossKeySubs.forEach((cb) => cb());
      },
      onBossKey: (cb) => {
        bossKeySubs.add(cb);
        return () => bossKeySubs.delete(cb);
      },
      onLockRequested: (cb) => {
        lockSubs.add(cb);
        return () => lockSubs.delete(cb);
      },
    },
    vault: {
      getSummary: async (): Promise<HostVaultSummary> => ({
        encryptionAvailable: true,
        configuredHosts: {
          pixeldrainApiKey: Boolean(vaultCreds.pixeldrainApiKey),
          gofileToken: Boolean(vaultCreds.gofileToken),
          fileknotCookie: Boolean(vaultCreds.fileknotCookie),
          transfazeCookie: Boolean(vaultCreds.transfazeCookie),
        },
      }),
      setCredential: async (key, value) => {
        vaultCreds = { ...vaultCreds, [key]: value.trim() };
        writeJson(STORAGE_KEYS.vault, vaultCreds);
        return api.vault.getSummary();
      },
      clearCredential: async (key) => {
        const next = { ...vaultCreds };
        delete next[key];
        vaultCreds = next;
        writeJson(STORAGE_KEYS.vault, vaultCreds);
        return api.vault.getSummary();
      },
    },
    system: {
      getHostOS: async () => (isNativeAndroid ? 'android' : 'other'),
    },
    android: {
      listDevices: async () => ({
        available: isNativeAndroid,
        devices: isNativeAndroid ? [{ serial: 'local-device', state: 'device', model: 'This Android Device' }] : [],
      }),
      installApk: async (slug) => {
        const g = library.find((item) => item.slug === slug);
        if (!g?.executablePath) return { ok: false, message: 'No APK file found for this title.' };
        return LewdZoneNative.installApk({ filePath: g.executablePath });
      },
    },
    adblock: {
      getStats: async () => ({ ...adblockStats }),
      resetStats: async () => {
        adblockStats = {
          ...adblockStats,
          blockedRequests: 0,
          blockedPopups: 0,
          blockedNavigations: 0,
          recentBlocked: [],
        };
        emitAdblock();
        return { ...adblockStats };
      },
      onUpdate: (cb) => {
        adblockSubs.add(cb);
        return () => adblockSubs.delete(cb);
      },
    },
  };

  window.lz = api;
}
