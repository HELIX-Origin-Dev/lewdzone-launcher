import { app } from 'electron';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AppSettings, LibraryCollection, LibraryGame } from '../../shared/types';
import { DEFAULT_MIRROR_PRIORITY } from '../../shared/hosts';
import { detectHostOS, hostOSToPlatformFilter } from '../../shared/platform';

interface StoreState {
  settings: AppSettings;
  library: Record<string, LibraryGame>;
  collections: LibraryCollection[];
  privacyPinHash?: string;
}

const DEFAULT_COLLECTIONS: LibraryCollection[] = [
  { id: 'playing', name: 'Playing', color: '#22c55e', createdAt: 1 },
  { id: 'backlog', name: 'Backlog', color: '#38bdf8', createdAt: 2 },
  { id: 'completed', name: 'Completed', color: '#a855f7', createdAt: 3 },
];

const APP_FOLDER_NAME = 'LewdZone Launcher';
const LINUX_FOLDER_NAME = 'lewdzone-launcher';

const listeners = new Set<(games: LibraryGame[]) => void>();
const collectionListeners = new Set<(collections: LibraryCollection[]) => void>();

/**
 * Resolves OS-standard directories for roaming config vs local heavy storage:
 * - Windows:
 *     Config (Roaming): %APPDATA%\LewdZone Launcher\
 *     Games / Downloads / Cache (Local): %LOCALAPPDATA%\LewdZone Launcher\{Games,Downloads,Cache}
 * - macOS:
 *     Config & Games: ~/Library/Application Support/LewdZone Launcher/
 *     Downloads & Cache: ~/Library/Caches/LewdZone Launcher/
 * - Linux (XDG Base Directory spec):
 *     Config: $XDG_CONFIG_HOME/lewdzone-launcher
 *     Games: $XDG_DATA_HOME/lewdzone-launcher/Games
 *     Downloads & Cache: $XDG_CACHE_HOME/lewdzone-launcher/{Downloads,Cache}
 */
export function getStandardAppDirs(): {
  configDir: string;
  libraryDir: string;
  downloadsDir: string;
  cacheDir: string;
  backupsDir: string;
} {
  const configDir = app.getPath('userData');

  if (process.platform === 'win32') {
    const localAppData =
      process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const localRoot = path.join(localAppData, APP_FOLDER_NAME);
    return {
      configDir,
      libraryDir: path.join(localRoot, 'Games'),
      downloadsDir: path.join(localRoot, 'Downloads'),
      cacheDir: path.join(localRoot, 'Cache'),
      backupsDir: path.join(localRoot, 'Backups'),
    };
  }

  if (process.platform === 'darwin') {
    const appSupportRoot = path.join(os.homedir(), 'Library', 'Application Support', APP_FOLDER_NAME);
    const cachesRoot = path.join(os.homedir(), 'Library', 'Caches', APP_FOLDER_NAME);
    return {
      configDir,
      libraryDir: path.join(appSupportRoot, 'Games'),
      downloadsDir: path.join(cachesRoot, 'Downloads'),
      cacheDir: path.join(cachesRoot, 'Cache'),
      backupsDir: path.join(appSupportRoot, 'Backups'),
    };
  }

  // Linux / BSD (XDG Base Directory Specification)
  const xdgData = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  const xdgCache = process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache');
  return {
    configDir,
    libraryDir: path.join(xdgData, LINUX_FOLDER_NAME, 'Games'),
    downloadsDir: path.join(xdgCache, LINUX_FOLDER_NAME, 'Downloads'),
    cacheDir: path.join(xdgCache, LINUX_FOLDER_NAME, 'Cache'),
    backupsDir: path.join(xdgData, LINUX_FOLDER_NAME, 'Backups'),
  };
}

function getDefaultSettings(): AppSettings {
  const dirs = getStandardAppDirs();
  return {
    libraryDir: dirs.libraryDir,
    downloadsDir: dirs.downloadsDir,
    defaultPlatform: hostOSToPlatformFilter(detectHostOS(process.platform)),
    autoDeleteArchives: true,
    adBlockEnabled: true,
    sfwBlurCovers: false,
    minimizeToTray: true,
    desktopNotifications: true,
    accentPreset: 'crimson',
    viewMode: 'grid',
    privacyPinEnabled: false,
    globalExcludedTags: [],
    mirrorPriority: [...DEFAULT_MIRROR_PRIORITY],
    maxConcurrentDownloads: 2,
    speedLimitKBps: 0,
  };
}

let state: StoreState | null = null;

function storeFilePath(): string {
  return path.join(getStandardAppDirs().configDir, 'lewdzone-store.json');
}

function isDirEmptyOrMissing(dir: string): boolean {
  if (!fs.existsSync(dir)) return true;
  try {
    return fs.readdirSync(dir).length === 0;
  } catch {
    return false;
  }
}

/**
 * Cleanly migrates early empty Documents\LewdZone Games paths to OS LocalAppData / XDG paths.
 */
function migrateLegacyDocumentsPaths(settings: AppSettings, defaults: AppSettings): boolean {
  const legacyRoot = path.join(app.getPath('documents'), 'LewdZone Games');
  const legacyLib = path.join(legacyRoot, 'Library');
  const legacyDl = path.join(legacyRoot, 'Downloads');
  let changed = false;

  if (
    settings.libraryDir.toLowerCase() === legacyLib.toLowerCase() &&
    isDirEmptyOrMissing(legacyLib)
  ) {
    settings.libraryDir = defaults.libraryDir;
    changed = true;
  }
  if (
    settings.downloadsDir.toLowerCase() === legacyDl.toLowerCase() &&
    isDirEmptyOrMissing(legacyDl)
  ) {
    settings.downloadsDir = defaults.downloadsDir;
    changed = true;
  }

  if (changed) {
    try {
      if (fs.existsSync(legacyLib) && isDirEmptyOrMissing(legacyLib)) fs.rmdirSync(legacyLib);
      if (fs.existsSync(legacyDl) && isDirEmptyOrMissing(legacyDl)) fs.rmdirSync(legacyDl);
      if (fs.existsSync(legacyRoot) && isDirEmptyOrMissing(legacyRoot)) fs.rmdirSync(legacyRoot);
    } catch {
      // ignore cleanup errors
    }
  }
  return changed;
}

function ensureLoaded(): StoreState {
  if (state) return state;
  const defaults = getDefaultSettings();
  let migrated = false;

  try {
    const raw = fs.readFileSync(storeFilePath(), 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreState>;
    const mergedSettings: AppSettings = {
      ...defaults,
      ...(parsed.settings || {}),
      mirrorPriority:
        Array.isArray(parsed.settings?.mirrorPriority) && parsed.settings!.mirrorPriority.length > 0
          ? parsed.settings!.mirrorPriority
          : defaults.mirrorPriority,
    };
    migrated = migrateLegacyDocumentsPaths(mergedSettings, defaults);
    state = {
      settings: mergedSettings,
      library: parsed.library || {},
      collections:
        Array.isArray(parsed.collections) && parsed.collections.length > 0
          ? parsed.collections
          : [...DEFAULT_COLLECTIONS],
      privacyPinHash: parsed.privacyPinHash,
    };
  } catch {
    state = {
      settings: defaults,
      library: {},
      collections: [...DEFAULT_COLLECTIONS],
    };
  }

  const std = getStandardAppDirs();
  fs.mkdirSync(state.settings.libraryDir, { recursive: true });
  fs.mkdirSync(state.settings.downloadsDir, { recursive: true });
  fs.mkdirSync(std.cacheDir, { recursive: true });
  fs.mkdirSync(std.backupsDir, { recursive: true });

  if (migrated) persist();
  return state;
}

function persist(): void {
  const s = ensureLoaded();
  const dir = path.dirname(storeFilePath());
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(storeFilePath(), JSON.stringify(s, null, 2), 'utf8');
}

function notifyLibrary(): void {
  const list = getLibraryGames();
  for (const cb of listeners) cb(list);
}

function notifyCollections(): void {
  const list = getCollections();
  for (const cb of collectionListeners) cb(list);
}

export function onLibraryChanged(cb: (games: LibraryGame[]) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function onCollectionsChanged(cb: (collections: LibraryCollection[]) => void): () => void {
  collectionListeners.add(cb);
  return () => collectionListeners.delete(cb);
}

export function getCollections(): LibraryCollection[] {
  return [...ensureLoaded().collections];
}

export function createCollection(name: string, color = '#f43f5e'): LibraryCollection {
  const s = ensureLoaded();
  const cleanName = name.trim();
  const id =
    cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `col-${Date.now()}`;
  const uniqueId = s.collections.some((c) => c.id === id) ? `${id}-${Date.now().toString(36)}` : id;
  const col: LibraryCollection = { id: uniqueId, name: cleanName, color, createdAt: Date.now() };
  s.collections.push(col);
  persist();
  notifyCollections();
  return col;
}

export function deleteCollection(id: string): void {
  const s = ensureLoaded();
  s.collections = s.collections.filter((c) => c.id !== id);
  for (const g of Object.values(s.library)) {
    if (g.collections?.includes(id)) {
      g.collections = g.collections.filter((cid) => cid !== id);
    }
  }
  persist();
  notifyCollections();
  notifyLibrary();
}

export function getSettings(): AppSettings {
  return { ...ensureLoaded().settings };
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const s = ensureLoaded();
  s.settings = { ...s.settings, ...patch };
  fs.mkdirSync(s.settings.libraryDir, { recursive: true });
  fs.mkdirSync(s.settings.downloadsDir, { recursive: true });
  persist();
  return { ...s.settings };
}

export function getLibraryGames(): LibraryGame[] {
  const lib = ensureLoaded().library;
  return Object.values(lib).sort((a, b) => {
    if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
    const aTime = a.lastPlayedAt || a.installedAt;
    const bTime = b.lastPlayedAt || b.installedAt;
    return bTime - aTime;
  });
}

export function getLibraryGame(slug: string): LibraryGame | null {
  return ensureLoaded().library[slug] || null;
}

export function upsertLibraryGame(game: LibraryGame): LibraryGame {
  const s = ensureLoaded();
  const prev = s.library[game.slug];
  s.library[game.slug] = {
    ...(prev || {}),
    ...game,
    favorite: prev ? prev.favorite : game.favorite,
    collections: prev?.collections ?? game.collections ?? [],
    customSaveDir: prev?.customSaveDir ?? game.customSaveDir,
    playtimeSeconds: prev ? Math.max(prev.playtimeSeconds, game.playtimeSeconds) : game.playtimeSeconds,
  };
  persist();
  notifyLibrary();
  return s.library[game.slug];
}

export function patchLibraryGame(slug: string, patch: Partial<LibraryGame>): LibraryGame | null {
  const s = ensureLoaded();
  const existing = s.library[slug];
  if (!existing) return null;
  s.library[slug] = { ...existing, ...patch };
  persist();
  notifyLibrary();
  return s.library[slug];
}

export function removeLibraryGame(slug: string): void {
  const s = ensureLoaded();
  if (s.library[slug]) {
    delete s.library[slug];
    persist();
    notifyLibrary();
  }
}

// --- Salted SHA-256 Launch Privacy PIN ---
function hashPin(pin: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${pin}`).digest('hex');
}

export function hasPrivacyPin(): boolean {
  const s = ensureLoaded();
  return Boolean(s.privacyPinHash && s.settings.privacyPinEnabled);
}

export function setPrivacyPin(pin: string): boolean {
  const clean = pin.trim();
  if (clean.length < 4) return false;
  const s = ensureLoaded();
  const salt = crypto.randomBytes(16).toString('hex');
  s.privacyPinHash = `${salt}$${hashPin(clean, salt)}`;
  s.settings.privacyPinEnabled = true;
  persist();
  return true;
}

export function verifyPrivacyPin(pin: string): boolean {
  const s = ensureLoaded();
  if (!s.privacyPinHash) return true;
  const [salt, storedHash] = s.privacyPinHash.split('$');
  if (!salt || !storedHash) return true;
  const candidate = hashPin(pin.trim(), salt);
  return crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(storedHash));
}

export function clearPrivacyPin(): void {
  const s = ensureLoaded();
  delete s.privacyPinHash;
  s.settings.privacyPinEnabled = false;
  persist();
}
