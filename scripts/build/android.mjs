import fs from 'node:fs';
import path from 'node:path';
import {
  isDirectRun,
  IS_WIN,
  log,
  parseFlags,
  resolveBin,
  ROOT_DIR,
  runCommand,
  runScript,
} from '../_common.mjs';
import { buildRenderer } from './renderer.mjs';

const ANDROID_DIR = path.join(ROOT_DIR, 'android');
const RES_DIR = path.join(ANDROID_DIR, 'app', 'src', 'main', 'res');
const ICONS_DIR = path.join(ROOT_DIR, 'build', 'icons', 'png');

const MIPMAP_MAP = [
  { folder: 'mipmap-mdpi', size: 48 },
  { folder: 'mipmap-hdpi', size: 72 },
  { folder: 'mipmap-xhdpi', size: 96 },
  { folder: 'mipmap-xxhdpi', size: 144 },
  { folder: 'mipmap-xxxhdpi', size: 192 },
];

export function syncAndroidIcons() {
  if (!fs.existsSync(ICONS_DIR) || !fs.existsSync(RES_DIR)) {
    log.warn('Skipping Android mipmap icon sync (icons or android/res not found).');
    return;
  }

  let copied = 0;
  for (const { folder, size } of MIPMAP_MAP) {
    const src = path.join(ICONS_DIR, `${size}x${size}.png`);
    const fallback = path.join(ICONS_DIR, '256x256.png');
    const chosen = fs.existsSync(src) ? src : fs.existsSync(fallback) ? fallback : null;
    if (!chosen) continue;

    const targetDir = path.join(RES_DIR, folder);
    fs.mkdirSync(targetDir, { recursive: true });
    for (const name of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      fs.copyFileSync(chosen, path.join(targetDir, name));
      copied++;
    }
  }
  log.ok(`Synced ${copied} LewdZone mipmap launcher icon files into android/res/`);
}

export async function syncAndroid() {
  await buildRenderer();
  syncAndroidIcons();
  await runCommand(resolveBin('capacitor'), ['sync', 'android'], {
    label: 'Sync Vite dist/ & plugins into Capacitor Android',
    env: { CAPACITOR_TELEMETRY_DISABLED: '1', CI: 'true' },
  });
}

export async function buildAndroidApk(variant = 'debug') {
  await syncAndroid();

  const gradlew = path.join(ANDROID_DIR, IS_WIN ? 'gradlew.bat' : 'gradlew');
  if (!fs.existsSync(gradlew)) {
    throw new Error('Gradle wrapper not found in android/. Run Capacitor Android setup first.');
  }
  if (!IS_WIN) {
    fs.chmodSync(gradlew, 0o755);
  }

  const task = variant === 'release' ? 'assembleRelease' : 'assembleDebug';
  const initScript = path.join(ANDROID_DIR, 'maven-mirror.init.gradle');
  const gradleArgs = [];
  if (fs.existsSync(initScript)) {
    gradleArgs.push('--init-script', initScript);
  }
  if (process.env.CI === 'true') {
    gradleArgs.push('--no-daemon', '--max-workers=2');
  }
  gradleArgs.push(task);

  try {
    await runCommand(gradlew, gradleArgs, {
      cwd: ANDROID_DIR,
      shell: IS_WIN,
      label: `Gradle ${task} (Android APK)`,
    });
  } catch (err) {
    log.warn(`Gradle ${task} failed once (${err?.message || err}); retrying in 15s...`);
    await new Promise((r) => setTimeout(r, 15000));
    await runCommand(gradlew, gradleArgs, {
      cwd: ANDROID_DIR,
      shell: IS_WIN,
      label: `Gradle ${task} Retry (Android APK)`,
    });
  }

  const apkDir = path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', variant);
  const apkFiles = fs.existsSync(apkDir)
    ? fs.readdirSync(apkDir).filter((f) => f.endsWith('.apk'))
    : [];
  if (apkFiles.length === 0) {
    throw new Error(`No APK output found in ${apkDir}`);
  }

  const releaseDir = path.join(ROOT_DIR, 'release');
  fs.mkdirSync(releaseDir, { recursive: true });
  const srcApk = path.join(apkDir, apkFiles[0]);
  const outApk = path.join(releaseDir, `LewdZone-Launcher-android-${variant}.apk`);
  fs.copyFileSync(srcApk, outApk);
  log.ok(`Packaged Android APK -> ${path.relative(ROOT_DIR, outApk)}`);
}

if (isDirectRun(import.meta.url)) {
  const flags = parseFlags();
  const mode = String(flags.mode || 'sync').toLowerCase();
  const variant = String(flags.variant || 'debug').toLowerCase();

  if (mode === 'apk') {
    runScript(`Build :: Package :: Android APK (${variant})`, () => buildAndroidApk(variant));
  } else {
    runScript('Build :: Android :: Sync Capacitor Project', () => syncAndroid());
  }
}
