import { BrowserWindow, shell } from 'electron';
import fsp from 'fs/promises';
import path from 'path';
import type { ExtraLink, RpgMakerRtpStatus } from '../../shared/types';
import { copyDirInWorker, removeDirInWorker } from '../workers/workerClient';
import { extractArchive, isSupportedArchive } from './extractor';
import { resolveHostDownload } from './hostResolvers';
import { runInteractiveDownload } from './interactiveDownload';
import { parseContentDispositionFilename, sanitizeFileName, USER_AGENT } from './httpUtils';
import { getLibraryGame, getSettings } from './store';

async function pathExists(p: string): Promise<boolean> {
  try {
    await fsp.access(p);
    return true;
  } catch {
    return false;
  }
}

function inferHostSlug(url: string): string {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
    if (h.includes('pixeldrain')) return 'pixeldrain';
    if (h.includes('gofile')) return 'gofile';
    if (h.includes('anonzip')) return 'anonzip';
    if (h.includes('catbox')) return 'catbox';
    if (h.includes('fileknot')) return 'fileknot';
    if (h.includes('transfaze')) return 'transfaze';
    if (h.includes('mega')) return 'mega';
    if (h.includes('mediafire')) return 'mediafire';
    if (h.includes('drive.google')) return 'drive';
    return h.split('.')[0] || 'external';
  } catch {
    return 'external';
  }
}

async function copyMerge(src: string, dst: string): Promise<void> {
  await copyDirInWorker(src, dst);
}

/**
 * Downloads and auto-places a Walkthrough, Save Pack, or Mod into an installed game's directory:
 * - Ren'Py `.rpa` / `.rpy` / `.rpyc` files -> `<installDir>/game/`
 * - Walkthrough docs (`.pdf`, `.txt`, `.rtf`, `.md`, `.html`) -> `<installDir>/Walkthroughs/`
 * - Archives (`.zip`/`.7z`/`.rar`) -> extracted & smartly merged into `<installDir>/` (or `game/` for Ren'Py mods)
 */
export async function installGameExtra(
  slug: string,
  extra: ExtraLink,
  parentWindow?: BrowserWindow | null
): Promise<{ ok: boolean; installedPath?: string; message: string }> {
  const game = getLibraryGame(slug);
  if (!game || !(await pathExists(game.installDir))) {
    return {
      ok: false,
      message: 'Install the base game into your Library first before auto-installing mods or walkthroughs.',
    };
  }

  const hostSlug = inferHostSlug(extra.url);
  const settings = getSettings();
  const stageDir = path.join(settings.downloadsDir, `${slug}-extras`);
  await fsp.mkdir(stageDir, { recursive: true });

  let downloadedPath = '';
  let fileName = '';

  try {
    const resolved = await resolveHostDownload(hostSlug, extra.url);

    if (resolved.kind === 'http') {
      const res = await fetch(resolved.url, {
        redirect: 'follow',
        headers: { 'User-Agent': USER_AGENT, ...(resolved.headers || {}) },
      });
      if (!res.ok) throw new Error(`Host returned HTTP ${res.status}`);
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html') && !/\.html?$/i.test(extra.url)) {
        // Fallback to Safe Download View if extra link returned an HTML landing page
        const inter = await runInteractiveDownload({
          parentWindow,
          url: extra.url,
          hostSlug,
          gameTitle: `${game.title} — ${extra.label}`,
          destDir: stageDir,
        });
        downloadedPath = inter.filePath;
        fileName = inter.fileName;
      } else {
        const cdName = parseContentDispositionFilename(res.headers.get('content-disposition'));
        const urlBase = decodeURIComponent(path.basename(new URL(res.url).pathname));
        fileName = sanitizeFileName(resolved.fileName || cdName || urlBase, `${extra.category}.zip`);
        downloadedPath = path.join(stageDir, fileName);
        const buf = Buffer.from(await res.arrayBuffer());
        await fsp.writeFile(downloadedPath, buf);
      }
    } else {
      const inter = await runInteractiveDownload({
        parentWindow,
        url: resolved.url,
        hostSlug,
        gameTitle: `${game.title} — ${extra.label}`,
        destDir: stageDir,
      });
      downloadedPath = inter.filePath;
      fileName = inter.fileName;
    }

    const ext = path.extname(fileName).toLowerCase();
    const isRenPy =
      (game.engine || '').toLowerCase().includes('ren') ||
      (await pathExists(path.join(game.installDir, 'game')));

    // 1. Standalone Ren'Py mod/walkthrough file
    if (isRenPy && ['.rpa', '.rpy', '.rpyc'].includes(ext)) {
      const targetDir = path.join(game.installDir, 'game');
      await fsp.mkdir(targetDir, { recursive: true });
      const dst = path.join(targetDir, fileName);
      await fsp.copyFile(downloadedPath, dst);
      await fsp.unlink(downloadedPath).catch(() => undefined);
      return { ok: true, installedPath: dst, message: `Installed Ren'Py mod to game/${fileName}` };
    }

    // 2. Standalone walkthrough / guide document
    if (['.pdf', '.txt', '.rtf', '.md', '.html', '.htm', '.docx'].includes(ext)) {
      const targetDir = path.join(game.installDir, 'Walkthroughs');
      await fsp.mkdir(targetDir, { recursive: true });
      const dst = path.join(targetDir, fileName);
      await fsp.copyFile(downloadedPath, dst);
      await fsp.unlink(downloadedPath).catch(() => undefined);
      void shell.openPath(dst);
      return { ok: true, installedPath: dst, message: `Saved walkthrough to Walkthroughs/${fileName}` };
    }

    // 3. Archive extra -> extract to temp dir and smart-merge
    if (isSupportedArchive(downloadedPath)) {
      const tempExtract = path.join(stageDir, `extract-${Date.now()}`);
      await extractArchive(downloadedPath, tempExtract);
      const topEntries = await fsp.readdir(tempExtract);

      // If Ren'Py game and archive contains .rpa/.rpy directly at root (no `game/` wrapper), place inside `game/`
      const hasLooseRenPyFiles =
        isRenPy &&
        !topEntries.includes('game') &&
        topEntries.some((n) => /\.(?:rpa|rpy|rpyc)$/i.test(n));

      const destDir = hasLooseRenPyFiles
        ? path.join(game.installDir, 'game')
        : extra.category === 'walkthrough'
          ? path.join(game.installDir, 'Walkthroughs')
          : game.installDir;

      await copyMerge(tempExtract, destDir);
      await removeDirInWorker(tempExtract);
      await fsp.unlink(downloadedPath).catch(() => undefined);
      return {
        ok: true,
        installedPath: destDir,
        message: `Extracted & installed ${extra.label} into ${path.basename(destDir)}/`,
      };
    }

    // Fallback: move file into Extras folder
    const fallbackDir = path.join(game.installDir, 'Extras');
    await fsp.mkdir(fallbackDir, { recursive: true });
    const dst = path.join(fallbackDir, fileName);
    await fsp.copyFile(downloadedPath, dst);
    await fsp.unlink(downloadedPath).catch(() => undefined);
    return { ok: true, installedPath: dst, message: `Saved to Extras/${fileName}` };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Failed to install extra file.' };
  }
}

/**
 * Inspects an installed RPG Maker game folder to check whether it expects an external RTP
 * (e.g. RPGVXAce / RPGVX / Standard) vs bundling assets locally.
 */
export async function checkRpgMakerRtp(slug: string): Promise<RpgMakerRtpStatus> {
  const game = getLibraryGame(slug);
  if (!game || !(await pathExists(game.installDir))) {
    return { isRpgMaker: false };
  }

  const eng = (game.engine || '').toLowerCase();
  const gameIniPath = path.join(game.installDir, 'Game.ini');
  const [hasGameIni, hasWww, hasDataSystem] = await Promise.all([
    pathExists(gameIniPath),
    pathExists(path.join(game.installDir, 'www', 'index.html')),
    pathExists(path.join(game.installDir, 'data', 'System.json')),
  ]);

  if (!eng.includes('rpg') && !hasGameIni && !hasWww) {
    return { isRpgMaker: false };
  }

  if (hasWww || hasDataSystem) {
    return {
      isRpgMaker: true,
      bundledLocally: true,
      note: 'RPG Maker MV/MZ build — self-contained (no external RTP required).',
    };
  }

  if (hasGameIni) {
    try {
      const ini = await fsp.readFile(gameIniPath, 'utf8');
      const rtpMatch = ini.match(/^\s*RTP\d*\s*=\s*(.+)$/im);
      const rtpName = rtpMatch ? rtpMatch[1].trim() : '';
      if (!rtpName) {
        return {
          isRpgMaker: true,
          bundledLocally: true,
          note: 'Game.ini specifies no external RTP (assets bundled locally).',
        };
      }
      return {
        isRpgMaker: true,
        requiredRtp: rtpName,
        bundledLocally: false,
        note: `Game.ini requires "${rtpName}" Run Time Package if graphics/audio fail to load.`,
      };
    } catch {
      // ignore read errors
    }
  }

  return {
    isRpgMaker: true,
    note: 'RPG Maker game detected.',
  };
}
