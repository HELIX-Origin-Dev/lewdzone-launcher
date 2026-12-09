import fs from 'fs';
import os from 'os';
import path from 'path';
import type { LibraryGame, SaveBackupSnapshot } from '../../shared/types';
import { getLibraryGame, getStandardAppDirs } from './store';

function countAndSizeDir(dir: string): { fileCount: number; totalBytes: number } {
  let fileCount = 0;
  let totalBytes = 0;
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop()!;
    try {
      for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
        const full = path.join(cur, entry.name);
        if (entry.isDirectory()) stack.push(full);
        else if (entry.isFile()) {
          fileCount++;
          totalBytes += fs.statSync(full).size;
        }
      }
    } catch {
      // ignore unreadable entries
    }
  }
  return { fileCount, totalBytes };
}

function copyDirRecursive(src: string, dst: string): void {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const sPath = path.join(src, entry.name);
    const dPath = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDirRecursive(sPath, dPath);
    else if (entry.isFile()) fs.copyFileSync(sPath, dPath);
  }
}

function parseRenPySaveDirectoryName(installDir: string): string | null {
  const optionsPath = path.join(installDir, 'game', 'options.rpy');
  if (!fs.existsSync(optionsPath)) return null;
  try {
    const raw = fs.readFileSync(optionsPath, 'utf8');
    const m = raw.match(/config\.save_directory\s*=\s*["']([^"']+)["']/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function getGlobalRenPyRoot(): string {
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'RenPy');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'RenPy');
  }
  return path.join(os.homedir(), '.renpy');
}

function getUnitySavesRoot(): string {
  if (process.platform === 'win32') {
    return path.join(os.homedir(), 'AppData', 'LocalLow');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support');
  }
  return path.join(os.homedir(), '.config', 'unity3d');
}

/**
 * Discovers existing save-game directories for an installed LibraryGame across Windows, macOS, and Linux.
 */
export function detectGameSavePaths(game: LibraryGame): string[] {
  const found: string[] = [];
  const addIfPresent = (p: string | null | undefined) => {
    if (!p) return;
    const norm = path.resolve(p);
    if (fs.existsSync(norm) && fs.statSync(norm).isDirectory() && !found.includes(norm)) {
      found.push(norm);
    }
  };

  if (game.customSaveDir) addIfPresent(game.customSaveDir);

  const eng = (game.engine || '').toLowerCase();
  const dir = game.installDir;

  // 1. Local in-folder save directories (Ren'Py, RPG Maker MV/MZ, Wolf RPG, generic)
  const localCandidates = [
    path.join(dir, 'game', 'saves'),
    path.join(dir, 'www', 'save'),
    path.join(dir, 'save'),
    path.join(dir, 'saves'),
    path.join(dir, 'Save'),
    path.join(dir, 'Saves'),
    path.join(dir, 'Data', 'SaveData'),
    path.join(dir, 'SaveData'),
  ];
  for (const cand of localCandidates) addIfPresent(cand);

  // 2. Global Ren'Py save directory
  if (eng.includes('ren') || fs.existsSync(path.join(dir, 'game'))) {
    const renpyRoot = getGlobalRenPyRoot();
    const saveDirName = parseRenPySaveDirectoryName(dir);
    if (saveDirName) {
      addIfPresent(path.join(renpyRoot, saveDirName));
    } else if (fs.existsSync(renpyRoot)) {
      const normTitle = game.title.toLowerCase().replace(/[^a-z0-9]/g, '');
      try {
        for (const entry of fs.readdirSync(renpyRoot, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          const normEntry = entry.name.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (normTitle.length >= 4 && normEntry.includes(normTitle.slice(0, 8))) {
            addIfPresent(path.join(renpyRoot, entry.name));
          }
        }
      } catch {
        // ignore
      }
    }
  }

  // 3. Global Unity save directory
  if (eng.includes('unity')) {
    const unityRoot = getUnitySavesRoot();
    if (game.developer && game.title) {
      addIfPresent(path.join(unityRoot, game.developer, game.title));
    }
  }

  return found;
}

function gameBackupsRoot(slug: string): string {
  return path.join(getStandardAppDirs().backupsDir, slug);
}

export function listSaveBackups(slug: string): SaveBackupSnapshot[] {
  const root = gameBackupsRoot(slug);
  if (!fs.existsSync(root)) return [];
  const snapshots: SaveBackupSnapshot[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifestPath = path.join(root, entry.name, 'manifest.json');
    if (!fs.existsSync(manifestPath)) continue;
    try {
      const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as SaveBackupSnapshot;
      snapshots.push(m);
    } catch {
      // ignore corrupted manifest
    }
  }
  return snapshots.sort((a, b) => b.createdAt - a.createdAt);
}

export function backupGameSaves(
  slug: string,
  label = 'Manual Backup'
): { ok: boolean; snapshot?: SaveBackupSnapshot; error?: string } {
  const game = getLibraryGame(slug);
  if (!game) return { ok: false, error: 'Game not found in library.' };

  const paths = detectGameSavePaths(game);
  if (paths.length === 0) {
    return {
      ok: false,
      error: 'No save folder detected yet. Play & save once, or set a Custom Save Folder in Properties.',
    };
  }

  // Pick the first save path with files (preferring non-empty)
  let sourcePath = paths[0];
  for (const p of paths) {
    const stats = countAndSizeDir(p);
    if (stats.fileCount > 0) {
      sourcePath = p;
      break;
    }
  }

  const stats = countAndSizeDir(sourcePath);
  if (stats.fileCount === 0) {
    return { ok: false, error: `Save folder (${sourcePath}) is currently empty.` };
  }

  const now = Date.now();
  const id = `bk-${now}`;
  const backupDir = path.join(gameBackupsRoot(slug), id);
  const dataDir = path.join(backupDir, 'data');

  copyDirRecursive(sourcePath, dataDir);

  const snapshot: SaveBackupSnapshot = {
    id,
    slug,
    label,
    gameVersion: game.installedVersion || 'Unknown',
    createdAt: now,
    sourcePath,
    backupDir,
    fileCount: stats.fileCount,
    totalBytes: stats.totalBytes,
  };

  fs.writeFileSync(path.join(backupDir, 'manifest.json'), JSON.stringify(snapshot, null, 2), 'utf8');
  return { ok: true, snapshot };
}

export function restoreSaveBackup(slug: string, backupId: string): { ok: boolean; error?: string } {
  const snapshots = listSaveBackups(slug);
  const target = snapshots.find((s) => s.id === backupId);
  if (!target) return { ok: false, error: 'Backup snapshot not found.' };

  const dataDir = path.join(target.backupDir, 'data');
  if (!fs.existsSync(dataDir)) return { ok: false, error: 'Backup payload is missing.' };

  fs.mkdirSync(target.sourcePath, { recursive: true });
  copyDirRecursive(dataDir, target.sourcePath);
  return { ok: true };
}

export function deleteSaveBackup(slug: string, backupId: string): void {
  const targetDir = path.join(gameBackupsRoot(slug), backupId);
  if (fs.existsSync(targetDir)) {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
}

/**
 * Temporarily stashes local in-folder save directories before an in-place game update,
 * returning a restore callback to merge them back cleanly after extraction.
 */
export function stashLocalSavesForInPlaceUpdate(installDir: string): () => void {
  const relCandidates = [
    path.join('game', 'saves'),
    path.join('www', 'save'),
    'save',
    'saves',
    path.join('Data', 'SaveData'),
    'SaveData',
  ];

  const stashRoot = path.join(getStandardAppDirs().cacheDir, `save-stash-${Date.now()}`);
  const stashed: { rel: string; stashPath: string }[] = [];

  for (const rel of relCandidates) {
    const abs = path.join(installDir, rel);
    if (fs.existsSync(abs) && fs.statSync(abs).isDirectory() && countAndSizeDir(abs).fileCount > 0) {
      const dst = path.join(stashRoot, rel);
      copyDirRecursive(abs, dst);
      stashed.push({ rel, stashPath: dst });
    }
  }

  return () => {
    for (const item of stashed) {
      try {
        const restoreDst = path.join(installDir, item.rel);
        copyDirRecursive(item.stashPath, restoreDst);
      } catch {
        // ignore
      }
    }
    try {
      if (fs.existsSync(stashRoot)) fs.rmSync(stashRoot, { recursive: true, force: true });
    } catch {
      // ignore
    }
  };
}
