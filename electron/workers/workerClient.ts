import fs from 'fs';
import path from 'path';
import { Worker } from 'worker_threads';
import type { LibraryGame, MirrorPlatform } from '../../shared/types';
import type { FsWorkerRequest } from './fsWorker';

interface WorkerResponse {
  id: number;
  ok: boolean;
  result?: any;
  error?: string;
}

interface PendingCall {
  resolve: (value: any) => void;
  reject: (err: Error) => void;
}

let workerInstance: Worker | null = null;
let nextRequestId = 1;
const pending = new Map<number, PendingCall>();
let shuttingDown = false;

function resolveWorkerEntry(): string {
  const standard = path.join(__dirname, 'fsWorker.js');
  if (standard.includes('app.asar') && !standard.includes('app.asar.unpacked')) {
    const unpacked = standard.replace('app.asar', 'app.asar.unpacked');
    if (fs.existsSync(unpacked)) return unpacked;
  }
  return standard;
}

function getWorker(): Worker {
  if (workerInstance) return workerInstance;

  shuttingDown = false;
  const worker = new Worker(resolveWorkerEntry());
  worker.unref(); // Keep Node event loop exit unblocked if app is tearing down

  worker.on('message', (msg: WorkerResponse) => {
    const waiter = pending.get(msg.id);
    if (!waiter) return;
    pending.delete(msg.id);
    if (msg.ok) waiter.resolve(msg.result);
    else waiter.reject(new Error(msg.error || 'Background worker task failed'));
  });

  const rejectAll = (reason: Error) => {
    for (const [id, waiter] of pending) {
      pending.delete(id);
      waiter.reject(reason);
    }
  };

  worker.on('error', (err) => {
    workerInstance = null;
    rejectAll(err instanceof Error ? err : new Error(String(err)));
  });

  worker.on('exit', (code) => {
    workerInstance = null;
    if (!shuttingDown && code !== 0) {
      rejectAll(new Error(`Background worker exited unexpectedly with code ${code}`));
    }
  });

  workerInstance = worker;
  return worker;
}

function callWorker<T>(op: FsWorkerRequest['op'], payload: any): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = nextRequestId++;
    pending.set(id, { resolve, reject });
    try {
      getWorker().postMessage({ id, op, payload });
    } catch (err: any) {
      pending.delete(id);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export function hashFileInWorker(filePath: string, algorithm: 'sha256' | 'md5'): Promise<string> {
  return callWorker<string>('hashFile', { filePath, algorithm });
}

export function getDirStatsInWorker(dirPath: string): Promise<{ fileCount: number; totalBytes: number }> {
  return callWorker<{ fileCount: number; totalBytes: number }>('dirStats', { dirPath });
}

export function copyDirInWorker(
  src: string,
  dst: string
): Promise<{ copied: number; totalBytes: number }> {
  return callWorker<{ copied: number; totalBytes: number }>('copyDir', { src, dst });
}

export function removeDirInWorker(dirPath: string): Promise<boolean> {
  return callWorker<boolean>('removeDir', { dirPath });
}

export function postProcessExtractInWorker(destDir: string): Promise<{ diskSizeBytes: number }> {
  return callWorker<{ diskSizeBytes: number }>('postProcessExtract', { destDir });
}

export function backupSaveDirInWorker(
  sourcePath: string,
  dataDir: string
): Promise<{ fileCount: number; totalBytes: number }> {
  return callWorker<{ fileCount: number; totalBytes: number }>('backupSaveDir', {
    sourcePath,
    dataDir,
  });
}

export function stashSaveDirsInWorker(
  installDir: string,
  relCandidates: string[],
  stashRoot: string
): Promise<{ stashed: Array<{ rel: string; stashPath: string }> }> {
  return callWorker<{ stashed: Array<{ rel: string; stashPath: string }> }>('stashSaveDirs', {
    installDir,
    relCandidates,
    stashRoot,
  });
}

export function restoreStashedDirsInWorker(
  installDir: string,
  stashed: Array<{ rel: string; stashPath: string }>,
  stashRoot: string
): Promise<boolean> {
  return callWorker<boolean>('restoreStashedDirs', { installDir, stashed, stashRoot });
}

export function discoverLaunchTargetInWorker(
  installDir: string,
  engineHint = '',
  titleHint = '',
  platformHint?: MirrorPlatform
): Promise<{ executablePath: string; executableType: LibraryGame['executableType'] }> {
  return callWorker<{ executablePath: string; executableType: LibraryGame['executableType'] }>(
    'discoverLaunchTarget',
    { installDir, engineHint, titleHint, platformHint }
  );
}

export async function shutdownFsWorker(): Promise<void> {
  if (!workerInstance) return;
  shuttingDown = true;
  const w = workerInstance;
  workerInstance = null;
  await w.terminate().catch(() => undefined);
}
