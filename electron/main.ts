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
import fs from 'fs';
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
  clearStoreCache,
  getCatalog,
  getDynamicCatalogTags,
  getGameDetail,
  getHomeData,
} from './services/lewdzoneClient';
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
  getHostVaultSummary,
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
import {
  clearPrivacyPin,
  createCollection,
  deleteCollection,
  getCollections,
  getLibraryGame,
  getLibraryGames,
  getSettings,
  hasPrivacyPin,
  onCollectionsChanged,
  onLibraryChanged,
  patchLibraryGame,
  removeLibraryGame,
  setPrivacyPin,
  updateSettings,
  upsertLibraryGame,
  verifyPrivacyPin,
} from './services/store';

let mainWindow: BrowserWindow | null = null;
let appTray: Tray | null = null;
let isQuitting = false;
app.setName('LewdZone Launcher');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.helixorigin.lewdzone-launcher');
}
installGlobalWebContentsSecurity(app);
const isDev =
  !app.isPackaged &&
  (process.argv.includes('--dev') ||
    Boolean(process.env.VITE_DEV_SERVER_URL || process.env.NODE_ENV === 'development'));

function broadcast(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function resolveAppIconPath(): string | undefined {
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
      if (fs.existsSync(full)) return full;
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

function setupSystemTray(): void {
  if (appTray) return;
  const iconPath = resolveAppIconPath();
  if (!iconPath) return;
  try {
    const img = nativeImage.createFromPath(iconPath);
    appTray = new Tray(process.platform === 'darwin' ? img.resize({ width: 18, height: 18 }) : img);
    appTray.setToolTip('LewdZone Launcher');

    const rebuildMenu = () => {
      const s = getSettings();
      const activeCount = listDownloadTasks().filter(
        (d) => d.stage !== 'completed' && d.stage !== 'failed' && d.stage !== 'cancelled' && d.stage !== 'paused'
      ).length;
      const menu = Menu.buildFromTemplate([
        { label: 'Show LewdZone Launcher', click: () => showMainWindow() },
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
          label: 'Quit LewdZone Launcher',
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
  hardenSessionPermissions(session.defaultSession);
  attachAdBlockerToSession(session.defaultSession);

  const isMac = process.platform === 'darwin';
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 900,
    minHeight: 620,
    icon: resolveAppIconPath(),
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
  ipcMain.handle('window:openFolder', (_e, folderPath: string) => {
    if (!folderPath) return;
    try {
      if (fs.statSync(folderPath).isDirectory()) {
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
    const res = await dialog.showOpenDialog(mainWindow, {
      defaultPath: defaultDir && fs.existsSync(defaultDir) ? defaultDir : undefined,
      properties: props,
      filters: getExecutablePickerFilters(hostOS),
    });
    return res.canceled || !res.filePaths[0] ? null : res.filePaths[0];
  });

  // Storefront
  ipcMain.handle('store:getHome', (_e, forceRefresh?: boolean) => getHomeData(Boolean(forceRefresh)));
  ipcMain.handle('store:getCatalog', (_e, query: CatalogQuery) => getCatalog(query || {}));
  ipcMain.handle('store:getGameDetail', (_e, slug: string, forceRefresh?: boolean) =>
    getGameDetail(slug, Boolean(forceRefresh))
  );
  ipcMain.handle('store:getTags', (_e, forceRefresh?: boolean) =>
    getDynamicCatalogTags(Boolean(forceRefresh))
  );
  ipcMain.handle('store:clearCache', () => clearStoreCache());

  // Downloads
  ipcMain.handle('downloads:list', () => listDownloadTasks());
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
  ipcMain.handle('library:list', () => getLibraryGames());
  ipcMain.handle('library:getRunning', () => getRunningGames());
  ipcMain.handle('library:launch', (_e, slug: string) => launchLibraryGame(slug));
  ipcMain.handle('library:stop', (_e, slug: string) => stopRunningGame(slug));
  ipcMain.handle('library:toggleFavorite', (_e, slug: string) => {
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
  ipcMain.handle('library:listCollections', () => getCollections());
  ipcMain.handle('library:createCollection', (_e, name: string, color?: string) =>
    createCollection(name, color)
  );
  ipcMain.handle('library:deleteCollection', (_e, id: string) => deleteCollection(id));
  ipcMain.handle('library:detectSavePaths', (_e, slug: string) => {
    const g = getLibraryGame(slug);
    return g ? detectGameSavePaths(g) : [];
  });
  ipcMain.handle('library:listSaveBackups', (_e, slug: string) => listSaveBackups(slug));
  ipcMain.handle('library:backupSaves', (_e, slug: string, label?: string) =>
    backupGameSaves(slug, label)
  );
  ipcMain.handle('library:restoreSaveBackup', (_e, slug: string, backupId: string) =>
    restoreSaveBackup(slug, backupId)
  );
  ipcMain.handle('library:deleteSaveBackup', (_e, slug: string, backupId: string) =>
    deleteSaveBackup(slug, backupId)
  );
  ipcMain.handle('library:checkRpgMakerRtp', (_e, slug: string) => checkRpgMakerRtp(slug));
  ipcMain.handle('library:uninstall', (_e, slug: string, deleteFiles: boolean) => {
    const existing = getLibraryGame(slug);
    stopRunningGame(slug);
    if (deleteFiles && existing?.installDir && fs.existsSync(existing.installDir)) {
      fs.rmSync(existing.installDir, { recursive: true, force: true });
    }
    removeLibraryGame(slug);
  });
  ipcMain.handle(
    'library:importLocal',
    (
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
      const slug = slugifyTitle(payload.title);
      const diskSizeBytes = fs.existsSync(payload.installDir)
        ? computeDirectorySize(payload.installDir)
        : 0;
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
  ipcMain.handle('settings:get', () => getSettings());
  ipcMain.handle('settings:update', (_e, patch: Partial<AppSettings>) => {
    const updated = updateSettings(patch);
    if (typeof patch.adBlockEnabled === 'boolean') {
      setAdBlockEnabled(patch.adBlockEnabled);
    }
    if (typeof patch.maxConcurrentDownloads === 'number') {
      pumpDownloadQueue();
    }
    return updated;
  });
  ipcMain.handle('privacy:hasPin', () => hasPrivacyPin());
  ipcMain.handle('privacy:setPin', (_e, pin: string) => setPrivacyPin(pin));
  ipcMain.handle('privacy:verifyPin', (_e, pin: string) => verifyPrivacyPin(pin));
  ipcMain.handle('privacy:clearPin', () => clearPrivacyPin());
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
  initDownloadManager();
  registerIpcHandlers();
  onDownloadsChanged((all) => broadcast('downloads:updated', all));
  onLibraryChanged((games) => broadcast('library:updated', games));
  onCollectionsChanged((cols) => broadcast('library:collections', cols));
  onRunningGamesChanged((running) => broadcast('library:running', running));
  onAdBlockStats((stats) => broadcast('adblock:updated', stats));

  await createMainWindow();
  setupSystemTray();

  // Boss Key global shortcut (Ctrl+Shift+B): instantly blur covers & hide/minimize launcher
  try {
    globalShortcut.register('CommandOrControl+Shift+B', () => triggerBossKeyAction());
  } catch {
    // ignore shortcut conflict
  }

  // Initialize EasyList/EasyPrivacy asynchronously so startup stays snappy
  void initAdBlocker();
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
