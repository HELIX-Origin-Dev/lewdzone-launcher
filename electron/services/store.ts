import { app } from 'electron';
import crypto from 'crypto';
import fsp from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import type { AppSettings, LibraryCollection, LibraryGame } from '../../shared/types';
import { DEFAULT_MIRROR_PRIORITY } from '../../shared/hosts';
import { detectHostOS, hostOSToPlatformFilter } from '../../shared/platform';

const pbkdf2Async = promisify(crypto.pbkdf2);
const PIN_PBKDF2_ITERATIONS = 100_000;
const PIN_KEYLEN = 32;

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

const APP_FOLDER_NAME = 'LZ Launcher';
const LINUX_FOLDER_NAME = 'lz-launcher';
const LEGACY_APP_FOLDER_NAME = 'LewdZone Launcher';
const LEGACY_LINUX_FOLDER_NAME = 'lewdzone-launcher';

const listeners = new Set<(games: LibraryGame[]) => void>();
const collectionListeners = new Set<(collections: LibraryCollection[]) => void>();

/**
 * Resolves OS-standard directories for roaming config vs local heavy storage:
 * - Windows:
 *     Config (Roaming): %APPDATA%\LZ Launcher\
 *     Games / Downloads / Cache (Local): %LOCALAPPDATA%\LZ Launcher\{Games,Downloads,Cache}
 * - macOS:
 *     Config & Games: ~/Library/Application Support/LZ Launcher/
 *     Downloads & Cache: ~/Library/Caches/LZ Launcher/
 * - Linux (XDG Base Directory spec):
 *     Config: $XDG_CONFIG_HOME/lz-launcher
 *     Games: $XDG_DATA_HOME/lz-launcher/Games
 *     Downloads & Cache: $XDG_CACHE_HOME/lz-launcher/{Downloads,Cache}
 * (Legacy 'LewdZone Launcher' / 'lewdzone-launcher' folders are migrated
 *  via LEGACY_* constants below; they must not be renamed.)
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
    autoCheckUpdatesOnLaunch: true,
    scheduledUpdates: [],
    accentPreset: 'crimson',
    viewMode: 'grid',
    privacyPinEnabled: false,
    globalExcludedTags: [],
    mirrorPriority: [...DEFAULT_MIRROR_PRIORITY],
    maxConcurrentDownloads: 2,
    speedLimitKBps: 0,
  };
}

function createInitialState(): StoreState {
  return {
    settings: getDefaultSettings(),
    library: {},
    collections: [...DEFAULT_COLLECTIONS],
  };
}

// Instant in-memory state so UI initializes immediately without blocking on disk I/O.
let state: StoreState | null = null;
let initPromise: Promise<void> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function ensureMemoryState(): StoreState {
  if (!state) {
    state = createInitialState();
  }
  return state;
}

function storeFilePath(): string {
  return path.join(getStandardAppDirs().configDir, 'lewdzone-store.json');
}

async function isDirEmptyOrMissing(dir: string): Promise<boolean> {
  try {
    const entries = await fsp.readdir(dir);
    return entries.length === 0;
  } catch (err: any) {
    return err?.code === 'ENOENT';
  }
}

/**
 * Cleanly migrates early empty Documents\LewdZone Games paths to OS LocalAppData / XDG paths.
 */
async function migrateLegacyDocumentsPaths(
  settings: AppSettings,
  defaults: AppSettings
): Promise<boolean> {
  const legacyRoot = path.join(app.getPath('documents'), 'LewdZone Games');
  const legacyLib = path.join(legacyRoot, 'Library');
  const legacyDl = path.join(legacyRoot, 'Downloads');
  let changed = false;

  if (
    settings.libraryDir.toLowerCase() === legacyLib.toLowerCase() &&
    (await isDirEmptyOrMissing(legacyLib))
  ) {
    settings.libraryDir = defaults.libraryDir;
    changed = true;
  }
  if (
    settings.downloadsDir.toLowerCase() === legacyDl.toLowerCase() &&
    (await isDirEmptyOrMissing(legacyDl))
  ) {
    settings.downloadsDir = defaults.downloadsDir;
    changed = true;
  }

  if (changed) {
    try {
      if (await isDirEmptyOrMissing(legacyLib)) await fsp.rmdir(legacyLib).catch(() => undefined);
      if (await isDirEmptyOrMissing(legacyDl)) await fsp.rmdir(legacyDl).catch(() => undefined);
      if (await isDirEmptyOrMissing(legacyRoot)) await fsp.rmdir(legacyRoot).catch(() => undefined);
    } catch {
      // ignore cleanup errors
    }
  }
  return changed;
}

async function ensureStorageDirectories(settings: AppSettings): Promise<void> {
  const std = getStandardAppDirs();
  await Promise.all([
    fsp.mkdir(settings.libraryDir, { recursive: true }),
    fsp.mkdir(settings.downloadsDir, { recursive: true }),
    fsp.mkdir(std.cacheDir, { recursive: true }),
    fsp.mkdir(std.backupsDir, { recursive: true }),
  ]);
}

function persist(): void {
  const s = ensureMemoryState();
  const json = JSON.stringify(s, null, 2);
  const target = storeFilePath();

  const job = async () => {
    const dir = path.dirname(target);
    await fsp.mkdir(dir, { recursive: true });
    const tmp = `${target}.tmp`;
    await fsp.writeFile(tmp, json, 'utf8');
    await fsp.rename(tmp, target);
  };

  writeQueue = writeQueue.then(job, job).catch((err) => {
    console.error('[Store] Background persist failed:', err);
  });
}

/**
 * Loads persisted store state from disk asynchronously without blocking window creation.
 */
export function initStore(): Promise<void> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const mem = ensureMemoryState();
    const defaults = getDefaultSettings();
    let migrated = false;

    try {
      let raw: string | null = null;
      try {
        raw = await fsp.readFile(storeFilePath(), 'utf8');
      } catch {
        // One-time seamless fallback if migrating from legacy LewdZone Launcher config directory
        const legacyConfig =
          process.platform === 'linux'
            ? path.join(path.dirname(getStandardAppDirs().configDir), LEGACY_LINUX_FOLDER_NAME, 'lewdzone-store.json')
            : path.join(path.dirname(getStandardAppDirs().configDir), LEGACY_APP_FOLDER_NAME, 'lewdzone-store.json');
        raw = await fsp.readFile(legacyConfig, 'utf8').catch(() => null);
        if (raw) migrated = true;
      }
      if (!raw) throw new Error('No persisted store yet');
      const parsed = JSON.parse(raw) as Partial<StoreState>;
      const mergedSettings: AppSettings = {
        ...defaults,
        ...(parsed.settings || {}),
        mirrorPriority:
          Array.isArray(parsed.settings?.mirrorPriority) &&
          parsed.settings!.mirrorPriority.length > 0
            ? parsed.settings!.mirrorPriority
            : defaults.mirrorPriority,
      };
      migrated = await migrateLegacyDocumentsPaths(mergedSettings, defaults);
      state = {
        settings: mergedSettings,
        library: parsed.library || mem.library,
        collections:
          Array.isArray(parsed.collections) && parsed.collections.length > 0
            ? parsed.collections
            : [...DEFAULT_COLLECTIONS],
        privacyPinHash: parsed.privacyPinHash,
      };
    } catch {
      // First run or unreadable store: keep in-memory defaults
    }

    await ensureStorageDirectories(ensureMemoryState().settings).catch(() => undefined);
    if (migrated) persist();
    notifyLibrary();
    notifyCollections();
  })();

  return initPromise;
}

export async function waitForStoreReady(): Promise<void> {
  await initStore();
}

export async function flushStore(): Promise<void> {
  await writeQueue;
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
  return [...ensureMemoryState().collections];
}

export function createCollection(name: string, color = '#f43f5e'): LibraryCollection {
  const s = ensureMemoryState();
  const cleanName = name.trim();
  const id =
    cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `col-${Date.now()}`;
  const uniqueId = s.collections.some((c) => c.id === id)
    ? `${id}-${Date.now().toString(36)}`
    : id;
  const col: LibraryCollection = { id: uniqueId, name: cleanName, color, createdAt: Date.now() };
  s.collections.push(col);
  persist();
  notifyCollections();
  return col;
}

export function deleteCollection(id: string): void {
  const s = ensureMemoryState();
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
  return { ...ensureMemoryState().settings };
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const s = ensureMemoryState();
  s.settings = { ...s.settings, ...patch };
  void fsp.mkdir(s.settings.libraryDir, { recursive: true }).catch(() => undefined);
  void fsp.mkdir(s.settings.downloadsDir, { recursive: true }).catch(() => undefined);
  persist();
  return { ...s.settings };
}

export function getLibraryGames(): LibraryGame[] {
  const lib = ensureMemoryState().library;
  return Object.values(lib).sort((a, b) => {
    if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
    const aTime = a.lastPlayedAt || a.installedAt;
    const bTime = b.lastPlayedAt || b.installedAt;
    return bTime - aTime;
  });
}

export function getLibraryGame(slug: string): LibraryGame | null {
  return ensureMemoryState().library[slug] || null;
}

export function upsertLibraryGame(game: LibraryGame): LibraryGame {
  const s = ensureMemoryState();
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
  const s = ensureMemoryState();
  const existing = s.library[slug];
  if (!existing) return null;
  s.library[slug] = { ...existing, ...patch };
  persist();
  notifyLibrary();
  return s.library[slug];
}

export function removeLibraryGame(slug: string): void {
  const s = ensureMemoryState();
  if (s.library[slug]) {
    delete s.library[slug];
    persist();
    notifyLibrary();
  }
}

// --- Async PBKDF2 Launch Privacy PIN (with backwards-compatible legacy SHA-256 verification) ---
async function hashPinPbkdf2(pin: string, salt: string): Promise<string> {
  const derived = await pbkdf2Async(pin, salt, PIN_PBKDF2_ITERATIONS, PIN_KEYLEN, 'sha512');
  return derived.toString('hex');
}

function hashLegacySha256(pin: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${pin}`).digest('hex');
}

export function hasPrivacyPin(): boolean {
  const s = ensureMemoryState();
  return Boolean(s.privacyPinHash && s.settings.privacyPinEnabled);
}

export async function setPrivacyPin(pin: string): Promise<boolean> {
  const clean = pin.trim();
  if (clean.length < 4) return false;
  const s = ensureMemoryState();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await hashPinPbkdf2(clean, salt);
  s.privacyPinHash = `pbkdf2$${salt}$${hash}`;
  s.settings.privacyPinEnabled = true;
  persist();
  return true;
}

export async function verifyPrivacyPin(pin: string): Promise<boolean> {
  const s = ensureMemoryState();
  if (!s.privacyPinHash) return true;
  const parts = s.privacyPinHash.split('$');
  const clean = pin.trim();

  if (parts.length === 3 && parts[0] === 'pbkdf2') {
    const [, salt, storedHash] = parts;
    if (!salt || !storedHash) return true;
    const candidate = await hashPinPbkdf2(clean, salt);
    const a = Buffer.from(candidate, 'hex');
    const b = Buffer.from(storedHash, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  const [salt, storedHash] = parts;
  if (!salt || !storedHash) return true;
  const candidate = hashLegacySha256(clean, salt);
  const a = Buffer.from(candidate);
  const b = Buffer.from(storedHash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function clearPrivacyPin(): void {
  const s = ensureMemoryState();
  delete s.privacyPinHash;
  s.settings.privacyPinEnabled = false;
  persist();
}
