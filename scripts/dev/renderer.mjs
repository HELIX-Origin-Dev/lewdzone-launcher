import { resolveBin, runCommand, runScript } from '../_common.mjs';

runScript('Dev :: Renderer (Vite HMR)', async () => {
  await runCommand(resolveBin('vite'), [], {
    label: 'Vite Dev Server (http://localhost:5173)',
  });
});
