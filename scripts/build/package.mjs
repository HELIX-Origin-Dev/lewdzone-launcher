import fs from 'node:fs';
import path from 'node:path';
import {
  ensureElectronBinary,
  log,
  parseFlags,
  resolveBin,
  runCommand,
  runScript,
} from '../_common.mjs';
import { buildAll } from './all.mjs';

const flags = parseFlags();
const target = String(flags.target || 'win').toLowerCase();

const TARGET_ARGS = {
  win: ['--win'],
  mac: ['--mac'],
  linux: ['--linux'],
  all: ['--win', '--mac', '--linux'],
};

const TARGET_LABELS = {
  win: 'Windows (NSIS + Portable)',
  mac: 'macOS (DMG + ZIP)',
  linux: 'Linux (AppImage + DEB)',
  all: 'All Desktop Targets (Win + macOS + Linux)',
};

if (!TARGET_ARGS[target]) {
  console.error(`Unknown package target "${target}". Use --target=win|mac|linux|all`);
  process.exit(1);
}

function parseEnvFileInto(filePath, targetMap) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (val) targetMap[key] = val;
  }
}

/**
 * Loads optional local Windows signing credentials strictly in-memory from a `.env` file
 * or certificate folder specified via `--signing-env=<path>` or `HELIX_SIGNING_ENV_FILE`
 * (never logged or written to disk).
 */
function loadOptionalSigningEnv() {
  const extraEnv = {};
  const rawInput = String(flags['signing-env'] || process.env.HELIX_SIGNING_ENV_FILE || '').trim();
  if (!rawInput) {
    if (process.env.WIN_CSC_LINK || process.env.CSC_LINK) {
      log.info('Using Windows code signing certificate from environment variables.');
    }
    return extraEnv;
  }

  if (!fs.existsSync(rawInput)) {
    throw new Error(`Signing env path not found: ${rawInput}`);
  }

  const stat = fs.statSync(rawInput);
  const baseDir = stat.isDirectory() ? rawInput : path.dirname(rawInput);
  const parsed = {};

  if (stat.isDirectory()) {
    parseEnvFileInto(path.join(baseDir, '.env'), parsed);
    parseEnvFileInto(path.join(baseDir, '.env.secrets'), parsed);
  } else {
    parseEnvFileInto(rawInput, parsed);
    parseEnvFileInto(path.join(baseDir, '.env.secrets'), parsed);
  }

  // Resolve PFX file path (env key first, then auto-discover *.pfx in same folder)
  let pfxPath = '';
  if (parsed.WINDOWS_CODESIGN_PFX_PATH) {
    const candidate = path.isAbsolute(parsed.WINDOWS_CODESIGN_PFX_PATH)
      ? parsed.WINDOWS_CODESIGN_PFX_PATH
      : path.resolve(baseDir, parsed.WINDOWS_CODESIGN_PFX_PATH);
    if (fs.existsSync(candidate)) pfxPath = candidate;
  }
  if (!pfxPath) {
    const pfxFile = fs.readdirSync(baseDir).find((f) => f.toLowerCase().endsWith('.pfx'));
    if (pfxFile) pfxPath = path.join(baseDir, pfxFile);
  }

  const password =
    process.env.WIN_CSC_KEY_PASSWORD ||
    parsed.WINDOWS_CODESIGN_PFX_PASSWORD ||
    parsed.WINDOWS_CERTIFICATE_PASSWORD ||
    '';

  if (!pfxPath) {
    throw new Error(`No .pfx certificate file found for signing input: ${rawInput}`);
  }
  if (!password) {
    throw new Error('Windows signing certificate password was not found in .env / .env.secrets.');
  }

  extraEnv.WIN_CSC_LINK = pfxPath;
  extraEnv.WIN_CSC_KEY_PASSWORD = password;
  log.ok(`Loaded Windows signing certificate (${path.basename(pfxPath)}) in-memory.`);
  return extraEnv;
}

runScript(`Build :: Package :: ${TARGET_LABELS[target]}`, async () => {
  await ensureElectronBinary();
  if (!flags['skip-build']) {
    await buildAll();
  }

  const releaseDir = path.join(process.cwd(), 'release');
  if (fs.existsSync(releaseDir)) {
    for (const entry of fs.readdirSync(releaseDir)) {
      if (entry.endsWith('.nsis.7z') || entry.includes('__uninstaller')) {
        try {
          fs.rmSync(path.join(releaseDir, entry), { force: true, maxRetries: 3, retryDelay: 200 });
        } catch {
          // ignore if locked
        }
      }
    }
  }

  const signingEnv = target === 'win' || target === 'all' ? loadOptionalSigningEnv() : {};
  await runCommand(resolveBin('electron-builder'), [...TARGET_ARGS[target], '--publish', 'never'], {
    label: `Package ${TARGET_LABELS[target]} (electron-builder)`,
    env: signingEnv,
  });
});
