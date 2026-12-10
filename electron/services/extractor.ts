import { spawn } from 'child_process';
import fsp from 'fs/promises';
import path from 'path';
import sevenBin from '7zip-bin';
import { getDirStatsInWorker, postProcessExtractInWorker } from '../workers/workerClient';

function resolve7zaPath(): string {
  // Handle electron-builder ASAR unpacked path cleanly
  return sevenBin.path7za.replace('app.asar', 'app.asar.unpacked');
}

export function isSupportedArchive(filePath: string): boolean {
  // Never unzip Android APKs, macOS DMGs, or Linux AppImages — install them intact!
  if (/\.(?:apk|dmg|appimage)$/i.test(filePath)) return false;
  return /\.(?:zip|7z|rar|tar|gz|tgz|bz2|xz|001|part0*1\.rar)$/i.test(filePath);
}

export async function computeDirectorySize(dir: string): Promise<number> {
  const stats = await getDirStatsInWorker(dir);
  return stats.totalBytes;
}

/**
 * Extracts `.zip`, `.7z`, `.rar`, or multi-part split archives via bundled `7za.exe`
 * with live percentage progress reporting and worker-thread Zip-Slip verification.
 */
export async function extractArchive(
  archivePath: string,
  destDir: string,
  options?: {
    signal?: AbortSignal;
    onProgress?: (percent: number, detail: string) => void;
  }
): Promise<{ installDir: string; diskSizeBytes: number }> {
  await fsp.mkdir(destDir, { recursive: true });
  const bin = resolve7zaPath();

  await new Promise<void>((resolve, reject) => {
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
        const pct = Math.min(98, parseInt(matches[matches.length - 1][1], 10));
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
        reject(
          new Error(
            `Archive extraction failed (exit ${code}): ${stderrBuf.trim() || 'Corrupt or unsupported archive'}`
          )
        );
        return;
      }
      resolve();
    });
  });

  if (options?.signal?.aborted) {
    throw new Error('Extraction cancelled');
  }

  options?.onProgress?.(99, 'Verifying extracted files in background...');
  const { diskSizeBytes } = await postProcessExtractInWorker(destDir);
  options?.onProgress?.(100, 'Extraction complete');
  return { installDir: destDir, diskSizeBytes };
}
