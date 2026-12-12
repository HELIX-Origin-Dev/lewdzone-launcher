import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  session,
  shell,
  Tray,
} from 'electron';
import fsp from 'fs/promises';
import path from 'path';
import type {
  AppSettings,
  CatalogQuery,
  ExtraLink,
  GameDetail,
  MirrorLink,
  MirrorPlatform,
} from '../shared/types';
import { slugifyTitle } from '../shared/format';
import { detectHostOS, getExecutablePickerFilters, hostOSToMirrorPlatform } from '../shared/platform';
import { installApkViaAdb, listAdbDevices } from './services/androidBridge';
import {
  clearGameCommentsCache,
  clearStoreCache,
  getStoreCacheStats,
  hydrateStoreCache,
  getCatalog,
  getDynamicCatalogTags,
  getGameComments,
  getGameDetail,
  getGameStats,
  getAzGames,
  getBlogPosts,
  getCommunityLists,
  getDevelopers,
  getListGames,
  getHomeData,
  getLeaderboard,
  getVersionNotes,
  searchQuick,
} from './services/lewdzoneClient';
import {
  fetchGameRequests,
  fetchGameReviews,
  fetchNotifications,
  fetchProfileCollection,
  fetchProfileLists,
  fetchRequestUserState,
  fetchRemoteGameStates,
  getAuthState,
  loginWithCredentials,
  importSessionToken,
  logoutLewdZone,
  markNotificationsRead,
  onAuthStateChanged,
  refreshAuthState,
  setAuthServiceContext,
  submitGameComment,
  submitGameReview,
  submitBrokenLinkReport,
  toggleRemoteFavorite,
  voteForGameRequest,
} from './services/authService';
import { USER_AGENT } from './services/httpUtils';
import {
  attachAdBlockerToSession,
  getAdBlockStats,
  hardenWindowAgainstAds,
  initAdBlocker,
  onAdBlockStats,
  resetAdBlockStats,
  setAdBlockEnabled,
} from './services/adblocker';
import {
  hardenSessionPermissions,
  installGlobalWebContentsSecurity,
  isSafeExternalHttpUrl,
  lockMainWindowNavigation,
} from './services/security';
import {
  cancelDownloadTask,
  clearFinishedDownloadTasks,
  flushDownloadQueue,
  initDownloadManager,
  listDownloadTasks,
  onDownloadsChanged,
  pauseDownloadTask,
  pumpDownloadQueue,
  removeDownloadTask,
  reorderDownloadTask,
  resumeDownloadTask,
  setDownloadParentWindow,
  startMirrorInstall,
  startSmartInstall,
  startSplitGroupInstall,
} from './services/downloadManager';
import { getAllMirrorHealth } from './services/mirrorHealth';
import { checkRpgMakerRtp, installGameExtra } from './services/modInstaller';
import {
  clearVaultCredential,
  flushCredentialsVault,
  getHostVaultSummary,
  initCredentialsVault,
  setVaultCredential,
  VaultCredentialKey,
} from './services/credentialsVault';
import {
  backupGameSaves,
  deleteSaveBackup,
  detectGameSavePaths,
  listSaveBackups,
  restoreSaveBackup,
} from './services/saveManager';
import {
  getRunningGames,
  launchLibraryGame,
  onRunningGamesChanged,
  openAdBlockedWebGame,
  stopRunningGame,
} from './services/gameLauncher';
import { computeDirectorySize } from './services/extractor';
import { removeDirInWorker, shutdownFsWorker } from './workers/workerClient';
import {
  clearPrivacyPin,
  createCollection,
  deleteCollection,
  flushStore,
  getCollections,
  getStandardAppDirs,
  getLibraryGame,
  getLibraryGames,
  getSettings,
  hasPrivacyPin,
  initStore,
  onCollectionsChanged,
  onLibraryChanged,
  patchLibraryGame,
  removeLibraryGame,
  setPrivacyPin,
  updateSettings,
  upsertLibraryGame,
  verifyPrivacyPin,
  waitForStoreReady,
} from './services/store';
import { SevenZipService } from './services/sevenZipService';

let mainWindow: BrowserWindow | null = null;
let sevenZipService: SevenZipService | null = null;
let appTray: Tray | null = null;
let isQuitting = false;
app.setName('LZ Launcher');
app.userAgentFallback = USER_AGENT;
if (process.platform === 'win32') {
  app.setAppUserModelId('com.helixorigin.lz-launcher');
}
installGlobalWebContentsSecurity(app);

// Enforce a single running instance. A second launch focuses the existing window
// instead of spawning an unauthenticated copy that shares the same profile.
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      showMainWindow();
    } else {
      void createMainWindow();
    }
  });
}

const isDev =
  !app.isPackaged &&
  (process.argv.includes('--dev') ||
    Boolean(process.env.VITE_DEV_SERVER_URL || process.env.NODE_ENV === 'development'));

function broadcast(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function getSevenZipService(): SevenZipService {
  if (!sevenZipService) {
    sevenZipService = new SevenZipService(getStandardAppDirs().cacheDir, (progress) =>
      broadcast('sevenzip:progress', progress)
    );
  }
  return sevenZipService;
}

async function resolveAppIconPath(): Promise<string | undefined> {
  const rawRoot = path.join(__dirname, '..', '..');
  const unpackedRoot = rawRoot.replace('app.asar', 'app.asar.unpacked');
  const roots = unpackedRoot !== rawRoot ? [unpackedRoot, rawRoot] : [rawRoot];
  const rels =
    process.platform === 'win32'
      ? [path.join('build', 'icons', 'icon.ico'), path.join('build', 'icons', 'icon.png')]
      : [path.join('build', 'icons', 'icon.png'), path.join('build', 'icons', 'png', '512x512.png')];
  for (const r of roots) {
    for (const rel of rels) {
      const full = path.join(r, rel);
      try {
        await fsp.access(full);
        return full;
      } catch {
        // try next candidate
      }
    }
  }
  return undefined;
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function triggerBossKeyAction(): void {
  const cur = getSettings();
  if (!cur.sfwBlurCovers) {
    updateSettings({ sfwBlurCovers: true });
  }
  broadcast('privacy:bossKey', true);
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (cur.minimizeToTray && appTray) mainWindow.hide();
    else mainWindow.minimize();
  }
}

async function setupSystemTray(): Promise<void> {
  if (appTray) return;
  const iconPath = await resolveAppIconPath();
  if (!iconPath) return;
  try {
    const img = nativeImage.createFromPath(iconPath);
    appTray = new Tray(process.platform === 'darwin' ? img.resize({ width: 18, height: 18 }) : img);
    appTray.setToolTip('LZ Launcher');

    const rebuildMenu = () => {
      const s = getSettings();
      const activeCount = listDownloadTasks().filter(
        (d) => d.stage !== 'completed' && d.stage !== 'failed' && d.stage !== 'cancelled' && d.stage !== 'paused'
      ).length;
      const menu = Menu.buildFromTemplate([
        { label: 'Show LZ Launcher', click: () => showMainWindow() },
        {
          label: activeCount > 0 ? `Active Downloads (${activeCount})` : 'Downloads',
          click: () => showMainWindow(),
        },
        { type: 'separator' },
        {
          label: s.sfwBlurCovers ? 'Disable Cover Blur' : 'Enable Cover Blur',
          click: () => {
            updateSettings({ sfwBlurCovers: !s.sfwBlurCovers });
            broadcast('privacy:bossKey', false);
          },
        },
        ...(hasPrivacyPin()
          ? [
              {
                label: 'Lock Launcher Now',
                click: () => broadcast('privacy:lockRequested', true),
              },
            ]
          : []),
        {
          label: 'Boss Key (Hide & Blur)',
          click: () => triggerBossKeyAction(),
        },
        { type: 'separator' },
        {
          label: 'Quit LZ Launcher',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ]);
      appTray?.setContextMenu(menu);
    };

    appTray.on('click', () => {
      if (mainWindow?.isVisible()) mainWindow.focus();
      else showMainWindow();
    });
    appTray.on('right-click', rebuildMenu);
    rebuildMenu();
  } catch (err) {
    console.warn('[Tray] Could not initialize system tray:', err);
  }
}

async function createMainWindow(): Promise<void> {
  session.defaultSession.setUserAgent(USER_AGENT);
  hardenSessionPermissions(session.defaultSession);
  attachAdBlockerToSession(session.defaultSession);

  const isMac = process.platform === 'darwin';
  const iconPath = await resolveAppIconPath();
  setAuthServiceContext({
    onSessionChanged: () => {
      void clearStoreCache();
    },
  });
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 900,
    minHeight: 620,
    icon: iconPath,
    frame: isMac ? true : false,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    backgroundColor: '#09090d',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || (isDev ? 'http://localhost:5173' : '');
  hardenWindowAgainstAds(mainWindow);
  lockMainWindowNavigation(mainWindow, devUrl);
  setDownloadParentWindow(mainWindow);

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  if (devUrl) {
    await mainWindow.loadURL(devUrl);
  } else {
    const indexPath = path.join(__dirname, '..', '..', 'dist', 'index.html');
    await mainWindow.loadFile(indexPath);
  }

  mainWindow.on('close', (event) => {
    const settings = getSettings();
    const hasActiveDls = listDownloadTasks().some(
      (d) =>
        d.stage !== 'completed' &&
        d.stage !== 'failed' &&
        d.stage !== 'cancelled' &&
        d.stage !== 'paused'
    );
    if (!isQuitting && appTray && (settings.minimizeToTray || hasActiveDls)) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    setDownloadParentWindow(null);
  });
}

function registerIpcHandlers(): void {
  // Window controls
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximizeToggle', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.handle('window:close', () => {
    const settings = getSettings();
    if (settings.minimizeToTray && appTray) {
      mainWindow?.hide();
    } else {
      isQuitting = true;
      mainWindow?.close();
    }
  });
  ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false);
  ipcMain.handle('window:openExternal', (_e, url: string) => {
    if (isSafeExternalHttpUrl(url)) return shell.openExternal(url);
  });
  ipcMain.handle('window:openWebGame', (_e, title: string, url: string) => {
    if (isSafeExternalHttpUrl(url)) openAdBlockedWebGame(title, url);
  });
  ipcMain.handle('window:openFolder', async (_e, folderPath: string) => {
    if (!folderPath) return;
    try {
      if ((await fsp.stat(folderPath)).isDirectory()) {
        return shell.openPath(folderPath);
      }
    } catch {
      // ignore invalid or non-directory paths
    }
  });
  ipcMain.handle('window:pickDirectory', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] });
    return res.canceled || !res.filePaths[0] ? null : res.filePaths[0];
  });
  ipcMain.handle('window:pickExecutable', async (_e, defaultDir?: string) => {
    if (!mainWindow) return null;
    const hostOS = detectHostOS(process.platform);
    const props: Array<'openFile' | 'openDirectory'> =
      hostOS === 'darwin' ? ['openFile', 'openDirectory'] : ['openFile'];
    let resolvedDefault: string | undefined;
    if (defaultDir) {
      try {
        await fsp.access(defaultDir);
        resolvedDefault = defaultDir;
      } catch {
        resolvedDefault = undefined;
      }
    }
    const res = await dialog.showOpenDialog(mainWindow, {
      defaultPath: resolvedDefault,
      properties: props,
      filters: getExecutablePickerFilters(hostOS),
    });
    return res.canceled || !res.filePaths[0] ? null : res.filePaths[0];
  });

  // Storefront
  ipcMain.handle('store:getHome', (_e, forceRefresh?: boolean) => getHomeData(Boolean(forceRefresh)));
  ipcMain.handle('store:getCatalog', (_e, query: CatalogQuery) => getCatalog(query || {}));
  ipcMain.handle('store:getGameDetail', (_e, slug: string, forceRefresh?: boolean, version?: string) =>
    getGameDetail(slug, Boolean(forceRefresh), version)
  );
  ipcMain.handle('store:getTags', (_e, forceRefresh?: boolean) =>
    getDynamicCatalogTags(Boolean(forceRefresh))
  );
  ipcMain.handle('store:searchQuick', (_e, q: string) => searchQuick(q || ''));
  ipcMain.handle('store:getVersionNotes', (_e, slug: string, versionId: number) =>
    getVersionNotes(slug, versionId)
  );
  ipcMain.handle('store:getGameStats', (_e, slug: string) => getGameStats(slug));
  ipcMain.handle('store:getGameComments', (_e, gameId: number) => getGameComments(gameId));
  ipcMain.handle('store:getDevelopers', (_e, forceRefresh?: boolean) =>
    getDevelopers(Boolean(forceRefresh))
  );
  ipcMain.handle('store:getBlogPosts', (_e, forceRefresh?: boolean) =>
    getBlogPosts(Boolean(forceRefresh))
  );
  ipcMain.handle('store:getAzGames', (_e, forceRefresh?: boolean) =>
    getAzGames(Boolean(forceRefresh))
  );
  ipcMain.handle('store:getLeaderboard', (_e, forceRefresh?: boolean) =>
    getLeaderboard(Boolean(forceRefresh))
  );
  ipcMain.handle('store:getCommunityLists', (_e, forceRefresh?: boolean) =>
    getCommunityLists(Boolean(forceRefresh))
  );
  ipcMain.handle('store:getListGames', (_e, listRef?: string) => getListGames(String(listRef || '')));
  ipcMain.handle('store:clearCache', () => clearStoreCache());
  ipcMain.handle('store:getCacheStats', async () => {
    await hydrateStoreCache().catch(() => {});
    return getStoreCacheStats();
  });
  ipcMain.handle('sevenzip:getStatus', () => getSevenZipService().getStatus());
  ipcMain.handle('sevenzip:download', () => getSevenZipService().downloadManaged());

  // LewdZone Per-User Profile & Auth
  ipcMain.handle('auth:getState', () => getAuthState());
  ipcMain.handle('auth:refresh', () => refreshAuthState());
  ipcMain.handle('auth:loginWithCredentials', (_e, usernameOrEmail: string, password: string) =>
    loginWithCredentials(usernameOrEmail, password)
  );
  ipcMain.handle('auth:importSessionToken', (_e, sessionToken: string) =>
    importSessionToken(sessionToken)
  );
  ipcMain.handle('auth:logout', () => logoutLewdZone());
  ipcMain.handle('auth:getGameStates', (_e, gameIds: number[]) => fetchRemoteGameStates(gameIds || []));
  ipcMain.handle('auth:toggleFavorite', (_e, gameId: number) => toggleRemoteFavorite(gameId));
  ipcMain.handle('auth:getProfileCollection', (_e, kind: 'favorites' | 'library' | 'history') =>
    fetchProfileCollection(kind)
  );
  ipcMain.handle('auth:getProfileLists', () => fetchProfileLists());
  ipcMain.handle('auth:submitGameComment', async (_e, gameId: number, body: string) => {
    const result = await submitGameComment(gameId, body);
    if (!result.held) clearGameCommentsCache(gameId);
    return result;
  });
  ipcMain.handle('auth:getGameReviews', (_e, gameId: number) => fetchGameReviews(gameId));
  ipcMain.handle(
    'auth:submitGameReview',
    (_e, gameId: number, score: number, review?: string) =>
      submitGameReview(gameId, score, review)
  );
  ipcMain.handle(
    'auth:getRequests',
    (_e, status: 'open' | 'accepted' | 'done' | 'closed', sort?: 'votes' | 'new') =>
      fetchGameRequests(status, sort)
  );
  ipcMain.handle('auth:getRequestUserState', (_e, ids: number[]) =>
    fetchRequestUserState(ids || [])
  );
  ipcMain.handle('auth:voteForRequest', (_e, requestId: number) =>
    voteForGameRequest(requestId)
  );
  ipcMain.handle('auth:getNotifications', (_e, limit?: number) => fetchNotifications(limit));
  ipcMain.handle('auth:markNotificationsRead', () => markNotificationsRead());
  ipcMain.handle(
    'auth:reportBrokenLink',
    (
      _e,
      payload: {
        versionId: number;
        platform: string;
        reason: string;
        host?: string;
        details?: string;
      }
    ) => submitBrokenLinkReport(payload)
  );

  // Downloads
  ipcMain.handle('downloads:list', async () => {
    await waitForStoreReady();
    await initDownloadManager();
    return listDownloadTasks();
  });
  ipcMain.handle('downloads:smartInstall', (_e, game: GameDetail, platform?: MirrorPlatform, variant?: string) =>
    startSmartInstall(game, platform || hostOSToMirrorPlatform(detectHostOS(process.platform)), variant)
  );
  ipcMain.handle('downloads:installMirror', (_e, game: GameDetail, mirror: MirrorLink) =>
    startMirrorInstall(game, mirror)
  );
  ipcMain.handle('downloads:installSplitGroup', (_e, game: GameDetail, mirrors: MirrorLink[]) =>
    startSplitGroupInstall(game, mirrors)
  );
  ipcMain.handle('downloads:installExtra', (_e, slug: string, extra: ExtraLink) =>
    installGameExtra(slug, extra, mainWindow)
  );
  ipcMain.handle('downloads:pause', (_e, taskId: string) => pauseDownloadTask(taskId));
  ipcMain.handle('downloads:resume', (_e, taskId: string) => resumeDownloadTask(taskId));
  ipcMain.handle('downloads:reorder', (_e, taskId: string, direction: 'up' | 'down') =>
    reorderDownloadTask(taskId, direction)
  );
  ipcMain.handle('downloads:cancel', (_e, taskId: string) => cancelDownloadTask(taskId));
  ipcMain.handle('downloads:remove', (_e, taskId: string) => removeDownloadTask(taskId));
  ipcMain.handle('downloads:clearCompleted', () => clearFinishedDownloadTasks());
  ipcMain.handle('downloads:getMirrorHealth', () => getAllMirrorHealth());

  // Library & Launcher
  ipcMain.handle('library:list', async () => {
    await waitForStoreReady();
    return getLibraryGames();
  });
  ipcMain.handle('library:getRunning', () => getRunningGames());
  ipcMain.handle('library:launch', async (_e, slug: string) => {
    await waitForStoreReady();
    return launchLibraryGame(slug);
  });
  ipcMain.handle('library:stop', (_e, slug: string) => stopRunningGame(slug));
  ipcMain.handle('library:toggleFavorite', async (_e, slug: string) => {
    await waitForStoreReady();
    const existing = getLibraryGame(slug);
    if (!existing) return null;
    return patchLibraryGame(slug, { favorite: !existing.favorite });
  });
  ipcMain.handle('library:setExecutable', (_e, slug: string, exePath: string) => {
    const lower = exePath.toLowerCase();
    const type = /\.html?$/.test(lower)
      ? 'html'
      : lower.endsWith('.apk')
        ? 'apk'
        : lower.endsWith('.dmg')
          ? 'dmg'
          : 'native';
    return patchLibraryGame(slug, { executablePath: exePath, executableType: type });
  });
  ipcMain.handle('library:setCustomSaveDir', (_e, slug: string, saveDir: string) =>
    patchLibraryGame(slug, { customSaveDir: saveDir || undefined })
  );
  ipcMain.handle('library:setGameCollections', (_e, slug: string, collectionIds: string[]) =>
    patchLibraryGame(slug, { collections: collectionIds })
  );
  ipcMain.handle('library:listCollections', async () => {
    await waitForStoreReady();
    return getCollections();
  });
  ipcMain.handle('library:createCollection', async (_e, name: string, color?: string) => {
    await waitForStoreReady();
    return createCollection(name, color);
  });
  ipcMain.handle('library:deleteCollection', async (_e, id: string) => {
    await waitForStoreReady();
    return deleteCollection(id);
  });
  ipcMain.handle('library:detectSavePaths', async (_e, slug: string) => {
    await waitForStoreReady();
    const g = getLibraryGame(slug);
    return g ? detectGameSavePaths(g) : [];
  });
  ipcMain.handle('library:listSaveBackups', async (_e, slug: string) => {
    await waitForStoreReady();
    return listSaveBackups(slug);
  });
  ipcMain.handle('library:backupSaves', async (_e, slug: string, label?: string) => {
    await waitForStoreReady();
    return backupGameSaves(slug, label);
  });
  ipcMain.handle('library:restoreSaveBackup', async (_e, slug: string, backupId: string) => {
    await waitForStoreReady();
    return restoreSaveBackup(slug, backupId);
  });
  ipcMain.handle('library:deleteSaveBackup', async (_e, slug: string, backupId: string) => {
    await waitForStoreReady();
    return deleteSaveBackup(slug, backupId);
  });
  ipcMain.handle('library:checkRpgMakerRtp', async (_e, slug: string) => {
    await waitForStoreReady();
    return checkRpgMakerRtp(slug);
  });
  ipcMain.handle('library:uninstall', async (_e, slug: string, deleteFiles: boolean) => {
    await waitForStoreReady();
    const existing = getLibraryGame(slug);
    stopRunningGame(slug);
    if (deleteFiles && existing?.installDir) {
      await removeDirInWorker(existing.installDir);
    }
    removeLibraryGame(slug);
  });
  ipcMain.handle(
    'library:importLocal',
    async (
      _e,
      payload: {
        title: string;
        installDir: string;
        executablePath: string;
        engine?: string;
        developer?: string;
        version?: string;
      }
    ) => {
      await waitForStoreReady();
      const slug = slugifyTitle(payload.title);
      let diskSizeBytes = 0;
      try {
        await fsp.access(payload.installDir);
        diskSizeBytes = await computeDirectorySize(payload.installDir);
      } catch {
        diskSizeBytes = 0;
      }
      return upsertLibraryGame({
        slug,
        title: payload.title,
        developer: payload.developer || 'Local Import',
        engine: payload.engine || 'Other',
        coverUrl: '',
        installedVersion: payload.version || 'Local',
        installDir: payload.installDir,
        executablePath: payload.executablePath,
        executableType: /\.html?$/i.test(payload.executablePath) ? 'html' : 'native',
        diskSizeBytes,
        installedAt: Date.now(),
        playtimeSeconds: 0,
        favorite: false,
        tags: ['Imported'],
      });
    }
  );
  ipcMain.handle('library:checkUpdates', async () => {
    await waitForStoreReady();
    const games = getLibraryGames();
    let checked = 0;
    let updatesFound = 0;
    for (const g of games) {
      if (!g.postId && g.developer === 'Local Import') continue;
      try {
        const fresh = await getGameDetail(g.slug, true);
        checked++;
        const latest = (fresh.version || '').trim();
        const installed = (g.installedVersion || '').trim();
        const hasUpdate = Boolean(latest && installed && latest.toLowerCase() !== installed.toLowerCase());
        if (hasUpdate) updatesFound++;
        patchLibraryGame(g.slug, {
          latestKnownVersion: latest || g.latestKnownVersion,
          hasUpdate,
        });
      } catch {
        // skip unreachable titles
      }
    }
    return { checked, updatesFound };
  });

  // System & Android ADB bridge
  ipcMain.handle('system:getHostOS', () => detectHostOS(process.platform));
  ipcMain.handle('android:listDevices', () => listAdbDevices());
  ipcMain.handle('android:installApk', async (_e, slug: string, serial?: string) => {
    const g = getLibraryGame(slug);
    if (!g || !g.executablePath) return { ok: false, message: 'No APK found for this game.' };
    return installApkViaAdb(g.executablePath, serial);
  });

  // Settings, Host Credentials Vault & AdBlocker
  ipcMain.handle('settings:get', async () => {
    await waitForStoreReady();
    return getSettings();
  });
  ipcMain.handle('settings:update', async (_e, patch: Partial<AppSettings>) => {
    await waitForStoreReady();
    const updated = updateSettings(patch);
    if (typeof patch.adBlockEnabled === 'boolean') {
      setAdBlockEnabled(patch.adBlockEnabled);
    }
    if (typeof patch.maxConcurrentDownloads === 'number') {
      pumpDownloadQueue();
    }
    return updated;
  });
  ipcMain.handle('privacy:hasPin', async () => {
    await waitForStoreReady();
    return hasPrivacyPin();
  });
  ipcMain.handle('privacy:setPin', async (_e, pin: string) => {
    await waitForStoreReady();
    return setPrivacyPin(pin);
  });
  ipcMain.handle('privacy:verifyPin', async (_e, pin: string) => {
    await waitForStoreReady();
    return verifyPrivacyPin(pin);
  });
  ipcMain.handle('privacy:clearPin', async () => {
    await waitForStoreReady();
    return clearPrivacyPin();
  });
  ipcMain.handle('privacy:triggerBossKey', () => triggerBossKeyAction());

  ipcMain.handle('vault:getSummary', () => getHostVaultSummary());
  ipcMain.handle('vault:setCredential', (_e, key: VaultCredentialKey, value: string) =>
    setVaultCredential(key, value)
  );
  ipcMain.handle('vault:clearCredential', (_e, key: VaultCredentialKey) =>
    clearVaultCredential(key)
  );
  ipcMain.handle('adblock:getStats', () => getAdBlockStats());
  ipcMain.handle('adblock:resetStats', () => resetAdBlockStats());
}

app.whenReady().then(async () => {
  if (!hasSingleInstanceLock) return;
  registerIpcHandlers();
  onDownloadsChanged((all) => broadcast('downloads:updated', all));
  onLibraryChanged((games) => broadcast('library:updated', games));
  onCollectionsChanged((cols) => broadcast('library:collections', cols));
  onRunningGamesChanged((running) => broadcast('library:running', running));
  onAdBlockStats((stats) => broadcast('adblock:updated', stats));
  onAuthStateChanged((state) => broadcast('auth:updated', state));

  // Hydrate persisted store, encrypted vault, and queue in background while UI initializes in-memory immediately
  void initStore().then(() => {
    void refreshAuthState();
    return initDownloadManager().then(() => {
      broadcast('downloads:updated', listDownloadTasks());
    });
  });
  void initCredentialsVault();

  await createMainWindow();
  await setupSystemTray();

  // Boss Key global shortcut (Ctrl+Shift+B): instantly blur covers & hide/minimize launcher
  try {
    globalShortcut.register('CommandOrControl+Shift+B', () => triggerBossKeyAction());
  } catch {
    // ignore shortcut conflict
  }

  // Initialize EasyList/EasyPrivacy asynchronously so startup stays snappy
  void waitForStoreReady().then(() => initAdBlocker());
});

let cleanedUpOnQuit = false;
app.on('will-quit', (event) => {
  if (cleanedUpOnQuit) return;
  event.preventDefault();
  cleanedUpOnQuit = true;
  void Promise.allSettled([
    flushStore(),
    flushDownloadQueue(),
    flushCredentialsVault(),
    shutdownFsWorker(),
  ]).finally(() => {
    app.quit();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && (!appTray || isQuitting)) app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) void createMainWindow();
});
