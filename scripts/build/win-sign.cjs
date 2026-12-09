'use strict';

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Waits until Windows Defender / Search Indexer releases any exclusive scan lock
 * on a freshly generated .exe before invoking signtool.exe.
 */
async function waitForFileWritable(filePath, maxWaitMs = 45000) {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    try {
      const fd = fs.openSync(filePath, 'r+');
      fs.closeSync(fd);
      return;
    } catch (err) {
      if (err && (err.code === 'EBUSY' || err.code === 'EPERM' || err.code === 'EACCES')) {
        await sleep(600);
        continue;
      }
      return;
    }
  }
}

function execFileAsync(cmd, args, options) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, options, (error, stdout, stderr) => {
      if (error) {
        const err = new Error(`${stdout || ''}\n${stderr || ''}`.trim() || error.message);
        err.code = error.code;
        reject(err);
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

function findLocalWindowsSdkSignTool() {
  if (process.platform !== 'win32') return null;
  const kitsBin = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Windows Kits', '10', 'bin');
  if (!fs.existsSync(kitsBin)) return null;
  const versions = fs
    .readdirSync(kitsBin, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\d+\./.test(d.name))
    .map((d) => d.name)
    .sort()
    .reverse();
  for (const ver of versions) {
    const candidate = path.join(kitsBin, ver, 'x64', 'signtool.exe');
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

async function resolveSignTool(packager) {
  const localSdk = findLocalWindowsSdkSignTool();
  if (localSdk) {
    return { path: localSdk, env: {} };
  }
  const { getSignToolPath } = require('app-builder-lib/out/toolsets/windows');
  const toolset = packager?.config?.toolsets?.winCodeSign;
  return getSignToolPath(toolset, process.platform === 'win32');
}

/**
 * Custom electron-builder Windows signing hook with Defender lock pre-wait
 * and automatic retry backoff for transient file-lock & timestamp server errors.
 */
exports.default = async function sign(configuration, packager) {
  if (!configuration || !configuration.cscInfo) {
    return;
  }

  const filePath = configuration.path;
  await waitForFileWritable(filePath);

  const isWin = process.platform === 'win32';
  const toolInfo = await resolveSignTool(packager);
  const args = configuration.computeSignToolArgs(isWin);

  const delays = [2000, 4000, 7000, 12000, 18000];
  let lastError;

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      await waitForFileWritable(filePath, 15000);
      await execFileAsync(toolInfo.path, args, {
        timeout: 120000,
        env: { ...process.env, ...(toolInfo.env || {}) },
        windowsHide: true,
      });
      return;
    } catch (err) {
      lastError = err;
      const msg = String(err?.message || '');
      const retryable =
        /being used by another process|sharing violation|0x80070020|timestamp server|could not be reached|timed out/i.test(
          msg
        );
      if (!retryable || attempt === delays.length) {
        break;
      }
      const waitMs = delays[attempt];
      console.warn(
        `[win-sign] Retry ${attempt + 1}/${delays.length} for ${path.basename(filePath)} in ${waitMs / 1000}s (transient file lock / timestamp error)...`
      );
      await sleep(waitMs);
    }
  }

  // Strip password value before rethrowing any signtool error
  const sanitizedMsg = String(lastError?.message || 'Windows code signing failed').replace(
    /\/p\s+\S+/gi,
    '/p <REDACTED>'
  );
  throw new Error(sanitizedMsg);
};
