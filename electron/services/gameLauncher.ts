import { BrowserWindow, session, shell } from 'electron';
import { ChildProcess, spawn } from 'child_process';
import fsp from 'fs/promises';
import path from 'path';
import type { LibraryGame, MirrorPlatform, RunningGameState } from '../../shared/types';
import { discoverLaunchTargetInWorker } from '../workers/workerClient';
import { getLibraryGame, patchLibraryGame } from './store';
import { attachAdBlockerToSession, hardenWindowAgainstAds } from './adblocker';
import { hardenSessionPermissions } from './security';
import { installApkViaAdb } from './androidBridge';

interface ActiveProcess {
  slug: string;
  startedAt: number;
  proc?: ChildProcess;
  win?: BrowserWindow;
}

const runningGames = new Map<string, ActiveProcess>();
const runningListeners = new Set<(states: RunningGameState[]) => void>();

function emitRunning(): void {
  const states: RunningGameState[] = [...runningGames.values()].map((r) => ({
    slug: r.slug,
    pid: r.proc?.pid,
    startedAt: r.startedAt,
  }));
  for (const cb of runningListeners) cb(states);
}

export function onRunningGamesChanged(cb: (states: RunningGameState[]) => void): () => void {
  runningListeners.add(cb);
  return () => runningListeners.delete(cb);
}

export function getRunningGames(): RunningGameState[] {
  return [...runningGames.values()].map((r) => ({
    slug: r.slug,
    pid: r.proc?.pid,
    startedAt: r.startedAt,
  }));
}

/**
 * Cross-platform, engine-aware launch target discovery offloaded to the background worker thread.
 */
export function discoverLaunchTarget(
  installDir: string,
  engineHint = '',
  titleHint = '',
  platformHint?: MirrorPlatform
): Promise<{ executablePath: string; executableType: LibraryGame['executableType'] }> {
  return discoverLaunchTargetInWorker(installDir, engineHint, titleHint, platformHint);
}

function finalizeSession(slug: string): void {
  const active = runningGames.get(slug);
  if (!active) return;
  runningGames.delete(slug);
  const elapsedSec = Math.max(1, Math.round((Date.now() - active.startedAt) / 1000));
  const game = getLibraryGame(slug);
  if (game) {
    patchLibraryGame(slug, {
      playtimeSeconds: (game.playtimeSeconds || 0) + elapsedSec,
      lastPlayedAt: Date.now(),
    });
  }
  emitRunning();
}

export function openAdBlockedWebGame(title: string, url: string, slug?: string): BrowserWindow {
  const ses = session.fromPartition('persist:webgames-sandbox');
  hardenSessionPermissions(ses);
  attachAdBlockerToSession(ses);

  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    title: `${title} — LewdZone Launcher (Ad-Blocked)`,
    backgroundColor: '#09090d',
    autoHideMenuBar: true,
    webPreferences: {
      partition: 'persist:webgames-sandbox',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
    },
  });

  hardenWindowAgainstAds(win);
  win.loadURL(url);

  if (slug) {
    runningGames.set(slug, { slug, startedAt: Date.now(), win });
    emitRunning();
    win.on('closed', () => finalizeSession(slug));
  }

  return win;
}

export async function launchLibraryGame(slug: string): Promise<{ ok: boolean; error?: string }> {
  const game: LibraryGame | null = getLibraryGame(slug);
  if (!game) return { ok: false, error: 'Game not found in library.' };

  if (runningGames.has(slug)) {
    const active = runningGames.get(slug);
    if (active?.win && !active.win.isDestroyed()) active.win.focus();
    return { ok: true };
  }

  if (game.executableType === 'web' && game.webUrl) {
    openAdBlockedWebGame(game.title, game.webUrl, slug);
    patchLibraryGame(slug, { lastPlayedAt: Date.now() });
    return { ok: true };
  }

  if (game.executableType === 'cg') {
    await shell.openPath(game.installDir);
    patchLibraryGame(slug, { lastPlayedAt: Date.now() });
    return { ok: true };
  }

  let exePath = game.executablePath;
  let exeExists = false;
  if (exePath) {
    try {
      await fsp.access(exePath);
      exeExists = true;
    } catch {
      exeExists = false;
    }
  }
  if (!exePath || !exeExists) {
    const discovered = await discoverLaunchTarget(game.installDir, game.engine, game.title, game.platform);
    if (!discovered.executablePath) {
      return {
        ok: false,
        error: 'No launchable file found automatically. Use "Set Executable" in the library menu to pick it.',
      };
    }
    exePath = discovered.executablePath;
    patchLibraryGame(slug, {
      executablePath: exePath,
      executableType: discovered.executableType,
    });
  }

  // Android APK -> attempt ADB sideload, or open containing folder if ADB / device unavailable
  if (game.executableType === 'apk' || /\.apk$/i.test(exePath)) {
    const adbRes = await installApkViaAdb(exePath);
    if (adbRes.ok) {
      patchLibraryGame(slug, { lastPlayedAt: Date.now() });
      return { ok: true };
    }
    await shell.showItemInFolder(exePath);
    return { ok: false, error: `${adbRes.message} Opened APK folder instead.` };
  }

  // macOS DMG -> open disk image directly via Finder
  if (game.executableType === 'dmg' || /\.dmg$/i.test(exePath)) {
    await shell.openPath(exePath);
    patchLibraryGame(slug, { lastPlayedAt: Date.now() });
    return { ok: true };
  }

  // HTML / Twine local game -> open cleanly inside an Electron window
  if (game.executableType === 'html' || /\.html?$/i.test(exePath)) {
    const win = new BrowserWindow({
      width: 1280,
      height: 820,
      title: `${game.title} — LewdZone Launcher`,
      backgroundColor: '#09090d',
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        webviewTag: false,
      },
    });
    hardenWindowAgainstAds(win);
    await win.loadFile(exePath);
    runningGames.set(slug, { slug, startedAt: Date.now(), win });
    patchLibraryGame(slug, { lastPlayedAt: Date.now() });
    emitRunning();
    win.on('closed', () => finalizeSession(slug));
    return { ok: true };
  }

  // Native launch per OS
  try {
    let proc: ChildProcess;

    if (process.platform === 'darwin' && exePath.toLowerCase().endsWith('.app')) {
      // `-W` waits until the macOS app exits so playtime tracking works cleanly
      proc = spawn('open', ['-W', '-a', exePath], {
        cwd: path.dirname(exePath),
        stdio: 'ignore',
      });
    } else if (process.platform !== 'win32' && exePath.toLowerCase().endsWith('.sh')) {
      await fsp.chmod(exePath, 0o755).catch(() => undefined);
      proc = spawn('/bin/sh', [exePath], {
        cwd: path.dirname(exePath),
        stdio: 'ignore',
      });
    } else {
      if (process.platform !== 'win32') {
        await fsp.chmod(exePath, 0o755).catch(() => undefined);
      }
      proc = spawn(exePath, [], {
        cwd: path.dirname(exePath),
        detached: false,
        stdio: 'ignore',
        windowsHide: false,
      });
    }

    runningGames.set(slug, { slug, startedAt: Date.now(), proc });
    patchLibraryGame(slug, { lastPlayedAt: Date.now() });
    emitRunning();

    proc.on('exit', () => finalizeSession(slug));
    proc.on('error', () => finalizeSession(slug));
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to launch game process.' };
  }
}

export function stopRunningGame(slug: string): void {
  const active = runningGames.get(slug);
  if (!active) return;
  if (active.win && !active.win.isDestroyed()) active.win.close();
  if (active.proc && !active.proc.killed) {
    try {
      active.proc.kill();
    } catch {
      // ignore
    }
  }
  finalizeSession(slug);
}
