import { ensureElectronBinary, parseFlags, resolveBin, runCommand, runScript } from '../_common.mjs';
import { buildElectron } from '../build/electron.mjs';

const flags = parseFlags();
const isProd = Boolean(flags.prod);

runScript(isProd ? 'Start :: Electron (Production)' : 'Dev :: Electron', async () => {
  await ensureElectronBinary();
  if (!isProd && !flags['skip-build']) {
    await buildElectron();
  }
  const args = isProd ? ['.'] : ['.', '--dev'];
  await runCommand(resolveBin('electron'), args, {
    label: isProd ? 'Launch Electron (production dist/)' : 'Launch Electron (dev HMR)',
  });
});
