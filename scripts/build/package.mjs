import { ensureElectronBinary, parseFlags, resolveBin, runCommand, runScript } from '../_common.mjs';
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

runScript(`Build :: Package :: ${TARGET_LABELS[target]}`, async () => {
  await ensureElectronBinary();
  await buildAll();
  await runCommand(resolveBin('electron-builder'), TARGET_ARGS[target], {
    label: `Package ${TARGET_LABELS[target]} (electron-builder)`,
  });
});
