import { parseFlags, resolveBin, runCommand, runScript } from '../_common.mjs';

const flags = parseFlags();
const target = String(flags.target || 'all').toLowerCase();

const titleMap = {
  all: 'Check :: TypeScript (Renderer + Electron)',
  renderer: 'Check :: TypeScript :: Renderer',
  electron: 'Check :: TypeScript :: Electron',
};

runScript(titleMap[target] || titleMap.all, async () => {
  if (target === 'all' || target === 'renderer') {
    await runCommand(resolveBin('tsc'), ['--noEmit'], {
      label: 'Typecheck Renderer (tsconfig.json)',
    });
  }
  if (target === 'all' || target === 'electron') {
    await runCommand(resolveBin('tsc'), ['-p', 'tsconfig.electron.json', '--noEmit'], {
      label: 'Typecheck Electron (tsconfig.electron.json)',
    });
  }
});
