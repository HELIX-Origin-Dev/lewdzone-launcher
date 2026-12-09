import { isDirectRun, removePaths, runScript } from '../_common.mjs';

export function cleanCache() {
  removePaths(['.cache']);
}

if (isDirectRun(import.meta.url)) {
  runScript('Clean :: Local Cache', async () => {
    cleanCache();
  });
}
