import { runScript } from '../_common.mjs';
import { cleanDist } from './dist.mjs';
import { cleanCache } from './cache.mjs';

runScript('Clean :: All (Build Outputs + Cache)', async () => {
  cleanDist();
  cleanCache();
});
