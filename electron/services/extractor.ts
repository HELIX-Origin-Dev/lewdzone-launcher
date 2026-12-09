import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import sevenBin from '7zip-bin';

function resolve7zaPath(): string {
  // Handle electron-builder ASAR unpacked path cleanly
  return sevenBin.path7za.replace('app.asar', 'app.asar.unpacked');
}

export function isSupportedArchive(filePath: string): boolean {
  // Never unzip Android APKs, macOS DMGs, or Linux AppImages — install them intact!
  if (/\.(?:apk|dmg|appimage)$/i.test(filePath)) return false;
  return /\.(?:zip|7z|rar|tar|gz|tgz|bz2|xz|001|part0*1\.rar)$/i.test(filePath);
}

/**
 * Restores Unix execute bits on macOS/Linux binaries & launchers after zip extraction.
 */
function ensureUnixPermissions(rootDir: string): void {
  if (process.platform === 'win32') return;
  const stack = [rootDir];
  while (stack.length) {
    const cur = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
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
            fs.chmodSync(full, 0o755);
          } catch {
            // ignore permission errors
          }
        }
      }
    }
  }
}

/**
 * Validates that every extracted file resides strictly within `destDir` (anti Zip-Slip).
 */
function assertSafeSubtree(rootDir: string): void {
  const resolvedRoot = path.resolve(rootDir);
  const stack = [resolvedRoot];
  while (stack.length) {
    const dir = stack.pop()!;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.resolve(dir, entry.name);
      if (!full.startsWith(resolvedRoot + path.sep) && full !== resolvedRoot) {
        throw new Error(`Unsafe archive path detected (Zip-Slip): ${entry.name}`);
      }
      if (entry.isSymbolicLink()) {
        // Remove unexpected symlinks inside game archives for safety
        fs.unlinkSync(full);
      } else if (entry.isDirectory()) {
        stack.push(full);
      }
    }
  }
}

/**
 * If an archive extracts into a single wrapper directory (e.g. `installDir/GameName-v1.0/...`),
 * promote its contents up one level so `<libraryDir>/<slug>/` directly holds the game files.
 */
function flattenSingleWrapperDir(destDir: string): void {
  const entries = fs.readdirSync(destDir, { withFileTypes: true }).filter((e) => !e.name.startsWith('__MACOSX'));
  if (entries.length !== 1 || !entries[0].isDirectory()) return;

  const wrapperPath = path.join(destDir, entries[0].name);
  const innerEntries = fs.readdirSync(wrapperPath);
  // Only flatten if the wrapper actually holds multiple files or looks like a versioned container
  if (innerEntries.length === 0) return;

  // Rename wrapper to a temp name first in case an inner file shares the wrapper's exact name
  const tempWrapper = path.join(destDir, `__lz_flatten_${Date.now()}`);
  fs.renameSync(wrapperPath, tempWrapper);
  for (const name of fs.readdirSync(tempWrapper)) {
    const src = path.join(tempWrapper, name);
    const dst = path.join(destDir, name);
    if (fs.existsSync(dst)) {
      fs.rmSync(dst, { recursive: true, force: true });
    }
    fs.renameSync(src, dst);
  }
  fs.rmSync(tempWrapper, { recursive: true, force: true });
}

export function computeDirectorySize(dir: string): number {
  let total = 0;
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop()!;
    try {
      for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
        const full = path.join(cur, entry.name);
        if (entry.isDirectory()) stack.push(full);
        else if (entry.isFile()) total += fs.statSync(full).size;
      }
    } catch {
      // ignore unreadable entries
    }
  }
  return total;
}

/**
 * Extracts `.zip`, `.7z`, `.rar`, or multi-part split archives via bundled `7za.exe`
 * with live percentage progress reporting and Zip-Slip path verification.
 */
export function extractArchive(
  archivePath: string,
  destDir: string,
  options?: {
    signal?: AbortSignal;
    onProgress?: (percent: number, detail: string) => void;
  }
): Promise<{ installDir: string; diskSizeBytes: number }> {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(destDir, { recursive: true });
    const bin = resolve7zaPath();

    // `x`: extract with full paths, `-y`: overwrite all, `-bsp1`: route progress percentage to stdout
    const proc = spawn(bin, ['x', archivePath, `-o${destDir}`, '-y', '-bsp1'], {
      windowsHide: true,
    });

    let stderrBuf = '';
    const onAbort = () => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      reject(new Error('Extraction cancelled'));
    };
    options?.signal?.addEventListener('abort', onAbort, { once: true });

    proc.stdout.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      const matches = [...text.matchAll(/(\d{1,3})%/g)];
      if (matches.length > 0) {
        const pct = Math.min(100, parseInt(matches[matches.length - 1][1], 10));
        options?.onProgress?.(pct, `Extracting archive (${pct}%)...`);
      }
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      stderrBuf += chunk.toString('utf8');
    });

    proc.on('error', (err) => {
      options?.signal?.removeEventListener('abort', onAbort);
      reject(new Error(`7-Zip extraction failed to start: ${err.message}`));
    });

    proc.on('close', (code) => {
      options?.signal?.removeEventListener('abort', onAbort);
      if (options?.signal?.aborted) return;
      if (code !== 0) {
        reject(new Error(`Archive extraction failed (exit ${code}): ${stderrBuf.trim() || 'Corrupt or unsupported archive'}`));
        return;
      }
      try {
        assertSafeSubtree(destDir);
        flattenSingleWrapperDir(destDir);
        ensureUnixPermissions(destDir);
        const diskSizeBytes = computeDirectorySize(destDir);
        options?.onProgress?.(100, 'Extraction complete');
        resolve({ installDir: destDir, diskSizeBytes });
      } catch (err) {
        reject(err);
      }
    });
  });
}
