import crypto from 'crypto';
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { parentPort } from 'worker_threads';
import type { LibraryGame, MirrorPlatform } from '../../shared/types';

export type FsWorkerRequest =
  | {
      id: number;
      op: 'hashFile';
      payload: { filePath: string; algorithm: 'sha256' | 'md5' };
    }
  | {
      id: number;
      op: 'dirStats';
      payload: { dirPath: string };
    }
  | {
      id: number;
      op: 'copyDir';
      payload: { src: string; dst: string };
    }
  | {
      id: number;
      op: 'removeDir';
      payload: { dirPath: string };
    }
  | {
      id: number;
      op: 'postProcessExtract';
      payload: { destDir: string };
    }
  | {
      id: number;
      op: 'backupSaveDir';
      payload: { sourcePath: string; dataDir: string };
    }
  | {
      id: number;
      op: 'stashSaveDirs';
      payload: { installDir: string; relCandidates: string[]; stashRoot: string };
    }
  | {
      id: number;
      op: 'restoreStashedDirs';
      payload: {
        installDir: string;
        stashed: Array<{ rel: string; stashPath: string }>;
        stashRoot: string;
      };
    }
  | {
      id: number;
      op: 'discoverLaunchTarget';
      payload: {
        installDir: string;
        engineHint: string;
        titleHint: string;
        platformHint?: MirrorPlatform;
      };
    };

const IGNORED_EXE_PATTERNS = [
  /^unins\d*\.exe$/i,
  /^uninstall.*\.exe$/i,
  /^unitycrashhandler(?:32|64)?\.exe$/i,
  /^crashreporter.*\.exe$/i,
  /^ue4prereqsetup.*\.exe$/i,
  /^vc_redist.*\.exe$/i,
  /^dxsetup\.exe$/i,
  /^pythonw?\.exe$/i,
  /^zsync(?:make)?\.exe$/i,
  /^notification_helper\.exe$/i,
  /^chrome_proxy\.exe$/i,
  /^elevate\.exe$/i,
  /_console\.exe$/i,
  /^setup\.exe$/i,
];

const IGNORED_DIRS = new Set([
  'lib',
  'renpy',
  'redist',
  '_commonredist',
  '__macosx',
  'locales',
  'swiftshader',
]);

async function hashFile(filePath: string, algorithm: 'sha256' | 'md5'): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash(algorithm);
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
  });
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await fsp.access(p);
    return true;
  } catch {
    return false;
  }
}

async function computeDirStats(dirPath: string): Promise<{ fileCount: number; totalBytes: number }> {
  let fileCount = 0;
  let totalBytes = 0;
  const stack = [dirPath];

  while (stack.length > 0) {
    const cur = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = await fsp.readdir(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        try {
          const st = await fsp.stat(full);
          fileCount++;
          totalBytes += st.size;
        } catch {
          // ignore unreadable entries
        }
      }
    }
  }
  return { fileCount, totalBytes };
}

async function copyDirWithStats(src: string, dst: string): Promise<{ fileCount: number; totalBytes: number }> {
  let fileCount = 0;
  let totalBytes = 0;
  const queue: Array<{ from: string; to: string }> = [{ from: src, to: dst }];

  while (queue.length > 0) {
    const { from, to } = queue.pop()!;
    await fsp.mkdir(to, { recursive: true });
    const entries = await fsp.readdir(from, { withFileTypes: true });
    for (const entry of entries) {
      const sPath = path.join(from, entry.name);
      const dPath = path.join(to, entry.name);
      if (entry.isDirectory()) {
        queue.push({ from: sPath, to: dPath });
      } else if (entry.isFile()) {
        await fsp.copyFile(sPath, dPath);
        try {
          const st = await fsp.stat(sPath);
          fileCount++;
          totalBytes += st.size;
        } catch {
          fileCount++;
        }
      }
    }
  }

  return { fileCount, totalBytes };
}

async function assertSafeSubtree(rootDir: string): Promise<void> {
  const resolvedRoot = path.resolve(rootDir);
  const stack = [resolvedRoot];

  while (stack.length > 0) {
    const dir = stack.pop()!;
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.resolve(dir, entry.name);
      if (!full.startsWith(resolvedRoot + path.sep) && full !== resolvedRoot) {
        throw new Error(`Unsafe archive path detected (Zip-Slip): ${entry.name}`);
      }
      if (entry.isSymbolicLink()) {
        await fsp.unlink(full);
      } else if (entry.isDirectory()) {
        stack.push(full);
      }
    }
  }
}

async function flattenSingleWrapperDir(destDir: string): Promise<void> {
  const entries = (await fsp.readdir(destDir, { withFileTypes: true })).filter(
    (e) => !e.name.startsWith('__MACOSX')
  );
  if (entries.length !== 1 || !entries[0].isDirectory()) return;

  const wrapperPath = path.join(destDir, entries[0].name);
  const innerEntries = await fsp.readdir(wrapperPath);
  if (innerEntries.length === 0) return;

  const tempWrapper = path.join(destDir, `__lz_flatten_${Date.now()}`);
  await fsp.rename(wrapperPath, tempWrapper);
  for (const name of await fsp.readdir(tempWrapper)) {
    const src = path.join(tempWrapper, name);
    const dst = path.join(destDir, name);
    if (await pathExists(dst)) {
      await fsp.rm(dst, { recursive: true, force: true });
    }
    await fsp.rename(src, dst);
  }
  await fsp.rm(tempWrapper, { recursive: true, force: true });
}

async function ensureUnixPermissions(rootDir: string): Promise<void> {
  if (process.platform === 'win32') return;
  const stack = [rootDir];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = await fsp.readdir(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        const inMacOsBin = full.includes(`${path.sep}Contents${path.sep}MacOS${path.sep}`);
        if (
          inMacOsBin ||
          lower.endsWith('.sh') ||
          lower.endsWith('.appimage') ||
          lower.endsWith('.x86_64') ||
          lower.endsWith('.x86') ||
          lower.endsWith('.bin')
        ) {
          try {
            await fsp.chmod(full, 0o755);
          } catch {
            // ignore permission errors
          }
        }
      }
    }
  }
}

async function isElfBinary(filePath: string): Promise<boolean> {
  let fh: fsp.FileHandle | null = null;
  try {
    fh = await fsp.open(filePath, 'r');
    const buf = Buffer.alloc(4);
    const { bytesRead } = await fh.read(buf, 0, 4, 0);
    return (
      bytesRead === 4 &&
      buf[0] === 0x7f &&
      buf[1] === 0x45 &&
      buf[2] === 0x4c &&
      buf[3] === 0x46
    );
  } catch {
    return false;
  } finally {
    await fh?.close().catch(() => undefined);
  }
}

async function discoverLaunchTarget(
  installDir: string,
  engineHint = '',
  titleHint = '',
  platformHint?: MirrorPlatform
): Promise<{ executablePath: string; executableType: LibraryGame['executableType'] }> {
  if (platformHint === 'cg') {
    return { executablePath: installDir, executableType: 'cg' };
  }

  const winExes: { filePath: string; depth: number; size: number; name: string }[] = [];
  const macApps: { filePath: string; depth: number; name: string }[] = [];
  const macDmgs: { filePath: string; depth: number; name: string }[] = [];
  const linuxBins: { filePath: string; depth: number; size: number; name: string; priority: number }[] = [];
  const apks: { filePath: string; depth: number; name: string }[] = [];
  const htmls: { filePath: string; depth: number; name: string }[] = [];

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 4) return;
    let entries: fs.Dirent[];
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const lower = entry.name.toLowerCase();
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (lower.endsWith('.app')) {
          macApps.push({ filePath: full, depth, name: entry.name });
          continue;
        }
        if (!IGNORED_DIRS.has(lower)) await walk(full, depth + 1);
      } else if (entry.isFile()) {
        if (lower.endsWith('.apk')) {
          apks.push({ filePath: full, depth, name: entry.name });
        } else if (lower.endsWith('.dmg')) {
          macDmgs.push({ filePath: full, depth, name: entry.name });
        } else if (lower.endsWith('.exe') && !IGNORED_EXE_PATTERNS.some((rx) => rx.test(entry.name))) {
          try {
            const st = await fsp.stat(full);
            winExes.push({ filePath: full, depth, size: st.size, name: entry.name });
          } catch {
            // ignore
          }
        } else if (lower.endsWith('.appimage')) {
          linuxBins.push({ filePath: full, depth, size: 0, name: entry.name, priority: 1 });
        } else if (lower.endsWith('.sh') && !/uninstall/i.test(lower)) {
          linuxBins.push({ filePath: full, depth, size: 0, name: entry.name, priority: 2 });
        } else if (lower.endsWith('.x86_64') || lower.endsWith('.x86')) {
          linuxBins.push({ filePath: full, depth, size: 0, name: entry.name, priority: 3 });
        } else if (lower.endsWith('.html') || lower.endsWith('.htm')) {
          htmls.push({ filePath: full, depth, name: entry.name });
        } else if (process.platform === 'linux' && depth <= 2 && !path.extname(entry.name)) {
          if (await isElfBinary(full)) {
            try {
              const st = await fsp.stat(full);
              linuxBins.push({ filePath: full, depth, size: st.size, name: entry.name, priority: 4 });
            } catch {
              // ignore
            }
          }
        }
      }
    }
  }

  await walk(installDir, 0);

  if (
    platformHint === 'android' ||
    (apks.length > 0 && winExes.length === 0 && macApps.length === 0 && linuxBins.length === 0)
  ) {
    if (apks.length > 0) {
      apks.sort((a, b) => a.depth - b.depth);
      return { executablePath: apks[0].filePath, executableType: 'apk' };
    }
  }

  const normalizedTitle = titleHint.toLowerCase().replace(/[^a-z0-9]/g, '');
  const eng = engineHint.toLowerCase();

  if (eng.includes('html') && htmls.length > 0) {
    htmls.sort((a, b) => {
      const aIndex = /^index\.html?$/i.test(a.name) ? -10 : 0;
      const bIndex = /^index\.html?$/i.test(b.name) ? -10 : 0;
      return a.depth + aIndex - (b.depth + bIndex);
    });
    return { executablePath: htmls[0].filePath, executableType: 'html' };
  }

  if (process.platform === 'darwin' || platformHint === 'mac') {
    if (macApps.length > 0) {
      macApps.sort((a, b) => a.depth - b.depth);
      return { executablePath: macApps[0].filePath, executableType: 'native' };
    }
    if (macDmgs.length > 0) {
      macDmgs.sort((a, b) => a.depth - b.depth);
      return { executablePath: macDmgs[0].filePath, executableType: 'dmg' };
    }
    if (linuxBins.length > 0) {
      linuxBins.sort((a, b) => a.depth * 10 + a.priority - (b.depth * 10 + b.priority));
      return { executablePath: linuxBins[0].filePath, executableType: 'native' };
    }
  }

  if (process.platform === 'linux' || platformHint === 'linux') {
    if (linuxBins.length > 0) {
      linuxBins.sort((a, b) => a.depth * 10 + a.priority - (b.depth * 10 + b.priority));
      return { executablePath: linuxBins[0].filePath, executableType: 'native' };
    }
  }

  if (winExes.length > 0) {
    const scored = await Promise.all(
      winExes.map(async (e) => {
        let score = e.depth * 100;
        const lower = e.name.toLowerCase();
        const base = lower.replace(/\.exe$/, '').replace(/[^a-z0-9]/g, '');

        if ((eng.includes('rpg') || eng.includes('wolf')) && (lower === 'game.exe' || lower === 'nw.exe')) {
          score -= 80;
        }
        const dataDir = path.join(path.dirname(e.filePath), `${e.name.replace(/\.exe$/i, '')}_Data`);
        if (await pathExists(dataDir)) score -= 90;
        if (lower.endsWith('-win64-shipping.exe')) score -= 60;
        if (
          normalizedTitle &&
          base &&
          (base.includes(normalizedTitle.slice(0, 6)) || normalizedTitle.includes(base))
        ) {
          score -= 70;
        }
        if (e.size > 500_000) score -= 15;
        return { item: e, score };
      })
    );
    scored.sort((a, b) => a.score - b.score);
    return { executablePath: scored[0].item.filePath, executableType: 'native' };
  }

  if (htmls.length > 0) {
    htmls.sort((a, b) => {
      const aIndex = /^index\.html?$/i.test(a.name) ? -10 : 0;
      const bIndex = /^index\.html?$/i.test(b.name) ? -10 : 0;
      return a.depth + aIndex - (b.depth + bIndex);
    });
    return { executablePath: htmls[0].filePath, executableType: 'html' };
  }

  return { executablePath: '', executableType: 'native' };
}

async function handleRequest(req: FsWorkerRequest): Promise<unknown> {
  switch (req.op) {
    case 'hashFile':
      return hashFile(req.payload.filePath, req.payload.algorithm);

    case 'dirStats':
      return computeDirStats(req.payload.dirPath);

    case 'copyDir': {
      const stats = await copyDirWithStats(req.payload.src, req.payload.dst);
      return { copied: stats.fileCount, totalBytes: stats.totalBytes };
    }

    case 'removeDir':
      await fsp.rm(req.payload.dirPath, { recursive: true, force: true });
      return true;

    case 'postProcessExtract': {
      const { destDir } = req.payload;
      await assertSafeSubtree(destDir);
      await flattenSingleWrapperDir(destDir);
      await ensureUnixPermissions(destDir);
      const stats = await computeDirStats(destDir);
      return { diskSizeBytes: stats.totalBytes };
    }

    case 'backupSaveDir':
      return copyDirWithStats(req.payload.sourcePath, req.payload.dataDir);

    case 'stashSaveDirs': {
      const { installDir, relCandidates, stashRoot } = req.payload;
      const stashed: Array<{ rel: string; stashPath: string }> = [];
      for (const rel of relCandidates) {
        const abs = path.join(installDir, rel);
        try {
          const st = await fsp.stat(abs);
          if (!st.isDirectory()) continue;
          const stats = await computeDirStats(abs);
          if (stats.fileCount > 0) {
            const dst = path.join(stashRoot, rel);
            await copyDirWithStats(abs, dst);
            stashed.push({ rel, stashPath: dst });
          }
        } catch {
          // missing or unreadable candidate
        }
      }
      return { stashed };
    }

    case 'restoreStashedDirs': {
      const { installDir, stashed, stashRoot } = req.payload;
      for (const item of stashed) {
        try {
          const restoreDst = path.join(installDir, item.rel);
          await copyDirWithStats(item.stashPath, restoreDst);
        } catch {
          // ignore
        }
      }
      await fsp.rm(stashRoot, { recursive: true, force: true }).catch(() => undefined);
      return true;
    }

    case 'discoverLaunchTarget':
      return discoverLaunchTarget(
        req.payload.installDir,
        req.payload.engineHint,
        req.payload.titleHint,
        req.payload.platformHint
      );
  }
}

if (!parentPort) {
  throw new Error('fsWorker must be executed inside a worker_threads Worker');
}

const port = parentPort;

port.on('message', async (req: FsWorkerRequest) => {
  try {
    const result = await handleRequest(req);
    port.postMessage({ id: req.id, ok: true, result });
  } catch (err: any) {
    port.postMessage({
      id: req.id,
      ok: false,
      error: err?.message || String(err),
    });
  }
});
