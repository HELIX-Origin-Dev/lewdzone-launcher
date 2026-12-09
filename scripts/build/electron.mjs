import { isDirectRun, resolveBin, runCommand, runScript } from '../_common.mjs';

export async function buildElectron() {
  await runCommand(resolveBin('tsc'), ['-p', 'tsconfig.electron.json'], {
    label: 'Compile Electron TypeScript (dist-electron/)',
  });
}

if (isDirectRun(import.meta.url)) {
  runScript('Build :: Electron', buildElectron);
}
