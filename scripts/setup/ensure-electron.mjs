import { ensureElectronBinary, runScript } from '../_common.mjs';

runScript('Setup :: Electron Binary', async () => {
  await ensureElectronBinary();
});
