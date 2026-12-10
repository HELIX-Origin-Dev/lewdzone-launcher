import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const args = process.argv.slice(2);
function getFlag(name, fallback = '') {
  const prefix = `--${name}=`;
  const hit = args.find((a) => a.startsWith(prefix));
  if (hit) return hit.slice(prefix.length);
  const idx = args.indexOf(`--${name}`);
  if (idx !== -1 && idx + 1 < args.length && !args[idx + 1].startsWith('--')) {
    return args[idx + 1];
  }
  return fallback;
}

const targetOs = getFlag(
  'os',
  process.platform === 'win32' ? 'win' : process.platform === 'darwin' ? 'mac' : 'linux'
).toLowerCase();
const rawSigningEnv = (getFlag('signing-env') || process.env.HELIX_SIGNING_ENV_FILE || '').trim();

const logDir = path.join(REPO_ROOT, 'logs');
fs.mkdirSync(logDir, { recursive: true });

const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const ts = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
const logFile = path.join(logDir, `package-${targetOs}-${ts}.log`);
const logStream = fs.createWriteStream(logFile, { flags: 'a', encoding: 'utf8' });

let signArg = '';
if (targetOs === 'win' && rawSigningEnv) {
  if (fs.existsSync(rawSigningEnv)) {
    signArg = `--signing-env=${rawSigningEnv}`;
  } else {
    console.warn(`[WARN] Signing env path not found: ${rawSigningEnv}`);
  }
}

const pkgArgs = ['scripts/build/package.mjs', `--target=${targetOs}`, '--skip-build'];
if (signArg) pkgArgs.push(signArg);

const STEPS = [
  {
    label: 'Typecheck (Renderer + Electron)',
    nodeArgs: ['scripts/check/typecheck.mjs'],
    startPct: 0,
    endPct: 20,
    expectedSec: 20,
  },
  {
    label: 'Build (Electron + Renderer)',
    nodeArgs: ['scripts/build/all.mjs'],
    startPct: 20,
    endPct: 55,
    expectedSec: 30,
  },
  {
    label: `Package ${targetOs.toUpperCase()}`,
    nodeArgs: pkgArgs,
    startPct: 55,
    endPct: 100,
    expectedSec: 360,
  },
];

const APP_NAME = 'LewdZone Launcher';
const isTTY = Boolean(process.stdout.isTTY);
const c = {
  reset: isTTY ? '\x1b[0m' : '',
  bold: isTTY ? '\x1b[1m' : '',
  dim: isTTY ? '\x1b[2m' : '',
  cyan: isTTY ? '\x1b[36m' : '',
  green: isTTY ? '\x1b[32m' : '',
  red: isTTY ? '\x1b[31m' : '',
};

function fmtDuration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${pad(m)}:${pad(rem)}`;
}

function renderBar(pct, width = 24) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const filled = Math.round((clamped / 100) * width);
  const empty = Math.max(0, width - filled);
  return `${'█'.repeat(filled)}${'░'.repeat(empty)}`;
}

function clearInlineLine() {
  if (isTTY) {
    process.stdout.write('\r\x1b[2K');
  }
}

function truncateText(text, maxLen) {
  if (maxLen <= 3) return text.slice(0, Math.max(1, maxLen));
  return text.length > maxLen ? `${text.slice(0, maxLen - 3)}...` : text;
}

function detectSubStatus(line, fallback) {
  const l = line.toLowerCase();
  if (l.includes('typecheck renderer')) return 'Checking Renderer TS...';
  if (l.includes('typecheck electron')) return 'Checking Electron TS...';
  if (l.includes('compile electron')) return 'Compiling Electron TS...';
  if (l.includes('building for production') || l.includes('transforming...')) return 'Bundling Vite renderer...';
  if (l.includes('packaging') && l.includes('platform=')) return 'Preparing app bundle...';
  if (l.includes('asar integrity')) return 'Updating ASAR integrity...';
  if (l.includes('signing')) return 'Authenticode signing...';
  if (l.includes('target=nsis') || l.includes('setup.exe')) return 'Building NSIS setup...';
  if (l.includes('target=portable') || l.includes('portable.exe')) return 'Building Portable exe...';
  if (l.includes('target=dmg')) return 'Building macOS DMG...';
  if (l.includes('target=appimage')) return 'Building Linux AppImage...';
  if (l.includes('target=deb')) return 'Building Linux DEB...';
  if (l.includes('block map')) return 'Writing block map...';
  return fallback;
}

logStream.write(
  `============================================================================\n` +
    `${APP_NAME} - ${targetOs.toUpperCase()} Build & Package Log [${now.toISOString()}]\n` +
    `Repo: ${REPO_ROOT}\n` +
    `Log : ${logFile}\n` +
    `Sign: ${signArg ? rawSigningEnv : 'Default / Unsigned'}\n` +
    `============================================================================\n\n`
);

console.log(`${c.bold}${APP_NAME}${c.reset} ${c.dim}| ${targetOs.toUpperCase()} Build & Package${c.reset}`);
console.log(`${c.dim}Log:${c.reset} ${logFile}`);

const totalStart = Date.now();

async function runStep(step, index) {
  const stepNum = `[${index + 1}/${STEPS.length}]`;
  const stepStart = Date.now();
  let subStatus = step.label;

  logStream.write(
    `\n----------------------------------------------------------------------------\n` +
      `[${new Date().toISOString()}] STEP ${stepNum}: ${step.label}\n` +
      `CMD: node ${step.nodeArgs.join(' ')}\n` +
      `----------------------------------------------------------------------------\n`
  );

  if (!isTTY) {
    console.log(`${stepNum} ${step.label}...`);
  }

  let ticker = null;
  const drawProgress = () => {
    if (!isTTY) return;
    const elapsedMs = Date.now() - stepStart;
    const elapsedSec = elapsedMs / 1000;
    const span = step.endPct - step.startPct;
    const ratio = 1 - Math.exp(-elapsedSec / Math.max(8, step.expectedSec * 0.45));
    const currentPct = Math.min(step.endPct - 1, step.startPct + span * ratio * 0.96);
    const bar = renderBar(currentPct);
    const cols = process.stdout.columns || 100;
    const fixedWidth = 46; // indent + [bar] + pct + [i/n] + (mm:ss)
    const statusText = truncateText(subStatus, Math.max(16, cols - fixedWidth));
    const line = `  ${c.cyan}[${bar}]${c.reset} ${c.bold}${String(Math.round(currentPct)).padStart(3)}%${c.reset} ${stepNum} ${statusText} ${c.dim}(${fmtDuration(elapsedMs)})${c.reset}`;
    process.stdout.write(`\r\x1b[2K${line}`);
  };

  if (isTTY) {
    drawProgress();
    ticker = setInterval(drawProgress, 200);
  }

  const exitCode = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, step.nodeArgs, {
      cwd: REPO_ROOT,
      shell: false,
      windowsHide: true,
      env: process.env,
    });

    let lineBuf = '';
    const handleChunk = (chunk) => {
      const text = chunk.toString('utf8');
      logStream.write(text);
      lineBuf += text;
      const parts = lineBuf.split(/\r?\n/);
      lineBuf = parts.pop() || '';
      for (const ln of parts) {
        if (ln.trim()) {
          subStatus = detectSubStatus(ln, subStatus);
        }
      }
    };

    child.stdout.on('data', handleChunk);
    child.stderr.on('data', handleChunk);
    child.on('error', reject);
    child.on('close', (code) => {
      if (lineBuf.trim()) {
        subStatus = detectSubStatus(lineBuf, subStatus);
      }
      resolve(code ?? 1);
    });
  });

  if (ticker) clearInterval(ticker);
  const elapsed = ((Date.now() - stepStart) / 1000).toFixed(1);

  if (exitCode !== 0) {
    clearInlineLine();
    console.error(
      `  ${c.red}✗${c.reset} ${stepNum} ${step.label} ${c.red}(failed with exit ${exitCode} in ${elapsed}s)${c.reset}`
    );
    return exitCode;
  }

  clearInlineLine();
  const doneBar = renderBar(step.endPct);
  console.log(
    `  ${c.green}✓${c.reset} ${c.dim}[${doneBar}]${c.reset} ${String(step.endPct).padStart(3)}% ${stepNum} ${step.label} ${c.dim}(${elapsed}s)${c.reset}`
  );
  return 0;
}

(async () => {
  for (let i = 0; i < STEPS.length; i++) {
    const code = await runStep(STEPS[i], i);
    if (code !== 0) {
      logStream.write(`\n[FAILED] Step ${i + 1} (${STEPS[i].label}) exited with code ${code}.\n`);
      await new Promise((r) => logStream.end(r));
      try {
        const tail = fs.readFileSync(logFile, 'utf8').trim().split(/\r?\n/).slice(-25).join('\n');
        console.error(`\n${c.red}--- Last 25 log lines ---${c.reset}\n${tail}\n`);
      } catch {
        // ignore tail errors
      }
      console.error(`${c.red}Full log:${c.reset} ${logFile}`);
      process.exit(code);
    }
  }

  const totalFmt = fmtDuration(Date.now() - totalStart);
  logStream.write(`\n[DONE] Completed cleanly in ${totalFmt}.\n`);
  await new Promise((r) => logStream.end(r));
  console.log(`${c.green}✓ ${APP_NAME} complete in ${totalFmt}.${c.reset} Output: ${path.join(REPO_ROOT, 'release')}\n`);
})();
