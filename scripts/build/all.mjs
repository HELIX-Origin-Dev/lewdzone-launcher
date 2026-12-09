import { isDirectRun, runScript } from '../_common.mjs';
import { buildElectron } from './electron.mjs';
import { buildRenderer } from './renderer.mjs';

export async function buildAll() {
  await buildElectron();
  await buildRenderer();
}

if (isDirectRun(import.meta.url)) {
  runScript('Build :: All (Electron + Renderer)', buildAll);
}
