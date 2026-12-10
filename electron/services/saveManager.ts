import fsp from 'fs/promises';
import os from 'os';
import path from 'path';
import type { LibraryGame, SaveBackupSnapshot } from '../../shared/types';
import {
  backupSaveDirInWorker,
  copyDirInWorker,
  getDirStatsInWorker,
  removeDirInWorker,
  restoreStashedDirsInWorker,
  stashSaveDirsInWorker,
} from '../workers/workerClient';
import { getLibraryGame, getStandardAppDirs } from './store';

async function isDirectory(p: string): Promise<boolean> {
  try {
    return (await fsp.stat(p)).isDirectory();
  } catch {
    return false;
  }
}

async function parseRenPySaveDirectoryName(installDir: string): Promise<string | null> {
  const optionsPath = path.join(installDir, 'game', 'options.rpy');
  try {
    const raw = await fsp.readFile(optionsPath, 'utf8');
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
export async function detectGameSavePaths(game: LibraryGame): Promise<string[]> {
  const found: string[] = [];
  const addIfPresent = async (p: string | null | undefined) => {
    if (!p) return;
    const norm = path.resolve(p);
    if (!found.includes(norm) && (await isDirectory(norm))) {
      found.push(norm);
    }
  };

  if (game.customSaveDir) await addIfPresent(game.customSaveDir);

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
  for (const cand of localCandidates) await addIfPresent(cand);

  // 2. Global Ren'Py save directory
  if (eng.includes('ren') || (await isDirectory(path.join(dir, 'game')))) {
    const renpyRoot = getGlobalRenPyRoot();
    const saveDirName = await parseRenPySaveDirectoryName(dir);
    if (saveDirName) {
      await addIfPresent(path.join(renpyRoot, saveDirName));
    } else if (await isDirectory(renpyRoot)) {
      const normTitle = game.title.toLowerCase().replace(/[^a-z0-9]/g, '');
      try {
        for (const entry of await fsp.readdir(renpyRoot, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          const normEntry = entry.name.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (normTitle.length >= 4 && normEntry.includes(normTitle.slice(0, 8))) {
            await addIfPresent(path.join(renpyRoot, entry.name));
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
      await addIfPresent(path.join(unityRoot, game.developer, game.title));
    }
  }

  return found;
}

function gameBackupsRoot(slug: string): string {
  return path.join(getStandardAppDirs().backupsDir, slug);
}

export async function listSaveBackups(slug: string): Promise<SaveBackupSnapshot[]> {
  const root = gameBackupsRoot(slug);
  if (!(await isDirectory(root))) return [];
  const snapshots: SaveBackupSnapshot[] = [];
  for (const entry of await fsp.readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifestPath = path.join(root, entry.name, 'manifest.json');
    try {
      const raw = await fsp.readFile(manifestPath, 'utf8');
      const m = JSON.parse(raw) as SaveBackupSnapshot;
      snapshots.push(m);
    } catch {
      // ignore missing or corrupted manifest
    }
  }
  return snapshots.sort((a, b) => b.createdAt - a.createdAt);
}

export async function backupGameSaves(
  slug: string,
  label = 'Manual Backup'
): Promise<{ ok: boolean; snapshot?: SaveBackupSnapshot; error?: string }> {
  const game = getLibraryGame(slug);
  if (!game) return { ok: false, error: 'Game not found in library.' };

  const paths = await detectGameSavePaths(game);
  if (paths.length === 0) {
    return {
      ok: false,
      error: 'No save folder detected yet. Play & save once, or set a Custom Save Folder in Properties.',
    };
  }

  let sourcePath = paths[0];
  let sourceStats = await getDirStatsInWorker(sourcePath);
  for (const p of paths) {
    const stats = p === sourcePath ? sourceStats : await getDirStatsInWorker(p);
    if (stats.fileCount > 0) {
      sourcePath = p;
      sourceStats = stats;
      break;
    }
  }

  if (sourceStats.fileCount === 0) {
    return { ok: false, error: `Save folder (${sourcePath}) is currently empty.` };
  }

  const now = Date.now();
  const id = `bk-${now}`;
  const backupDir = path.join(gameBackupsRoot(slug), id);
  const dataDir = path.join(backupDir, 'data');

  const copiedStats = await backupSaveDirInWorker(sourcePath, dataDir);

  const snapshot: SaveBackupSnapshot = {
    id,
    slug,
    label,
    gameVersion: game.installedVersion || 'Unknown',
    createdAt: now,
    sourcePath,
    backupDir,
    fileCount: copiedStats.fileCount,
    totalBytes: copiedStats.totalBytes,
  };

  await fsp.writeFile(path.join(backupDir, 'manifest.json'), JSON.stringify(snapshot, null, 2), 'utf8');
  return { ok: true, snapshot };
}

export async function restoreSaveBackup(
  slug: string,
  backupId: string
): Promise<{ ok: boolean; error?: string }> {
  const snapshots = await listSaveBackups(slug);
  const target = snapshots.find((s) => s.id === backupId);
  if (!target) return { ok: false, error: 'Backup snapshot not found.' };

  const dataDir = path.join(target.backupDir, 'data');
  if (!(await isDirectory(dataDir))) return { ok: false, error: 'Backup payload is missing.' };

  await fsp.mkdir(target.sourcePath, { recursive: true });
  await copyDirInWorker(dataDir, target.sourcePath);
  return { ok: true };
}

export async function deleteSaveBackup(slug: string, backupId: string): Promise<void> {
  const targetDir = path.join(gameBackupsRoot(slug), backupId);
  await removeDirInWorker(targetDir);
}

/**
 * Temporarily stashes local in-folder save directories before an in-place game update,
 * returning an async restore callback to merge them back cleanly after extraction.
 */
export async function stashLocalSavesForInPlaceUpdate(
  installDir: string
): Promise<() => Promise<void>> {
  const relCandidates = [
    path.join('game', 'saves'),
    path.join('www', 'save'),
    'save',
    'saves',
    path.join('Data', 'SaveData'),
    'SaveData',
  ];

  const stashRoot = path.join(getStandardAppDirs().cacheDir, `save-stash-${Date.now()}`);
  const { stashed } = await stashSaveDirsInWorker(installDir, relCandidates, stashRoot);

  return async () => {
    if (stashed.length === 0) {
      await removeDirInWorker(stashRoot).catch(() => undefined);
      return;
    }
    await restoreStashedDirsInWorker(installDir, stashed, stashRoot).catch(() => undefined);
  };
}
