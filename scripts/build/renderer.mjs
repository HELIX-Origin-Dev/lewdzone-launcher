import { isDirectRun, resolveBin, runCommand, runScript } from '../_common.mjs';

export async function buildRenderer() {
  await runCommand(resolveBin('vite'), ['build'], {
    label: 'Bundle Vite + Modular SCSS Renderer (dist/)',
  });
}

if (isDirectRun(import.meta.url)) {
  runScript('Build :: Renderer', buildRenderer);
}
