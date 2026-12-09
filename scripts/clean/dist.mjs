import { isDirectRun, removePaths, runScript } from '../_common.mjs';

export function cleanDist() {
  removePaths(['dist', 'dist-electron', 'release']);
}

if (isDirectRun(import.meta.url)) {
  runScript('Clean :: Build Outputs', async () => {
    cleanDist();
  });
}
