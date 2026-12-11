import { createRequire } from 'node:module';
import path from 'node:path';
import { log, ROOT_DIR, runScript } from '../_common.mjs';
import { buildElectron } from '../build/electron.mjs';

const require = createRequire(import.meta.url);

runScript('Check :: Live Integration Smoke Test', async () => {
  await buildElectron();

  const clientPath = path.join(ROOT_DIR, 'dist-electron', 'electron', 'services', 'lewdzoneClient.js');
  const transferPath = path.join(ROOT_DIR, 'dist-electron', 'electron', 'services', 'transferResolver.js');
  const hostsPath = path.join(ROOT_DIR, 'dist-electron', 'electron', 'services', 'hostResolvers.js');
  const parserPath = path.join(ROOT_DIR, 'dist-electron', 'shared', 'lewdzoneParser.js');

  const { getHomeData, getCatalog, getGameDetail, getDynamicCatalogTags } = require(clientPath);
  const { sanitizeRevealedUrl } = require(transferPath);
  const { rankMirrorsForSmartInstall, resolveHostDownload } = require(hostsPath);
  const { parseGameRequestsHtml, parseProfileListsHtml } = require(parserPath);

  log.step('Verify MEGA affiliate suffix & CR URL sanitizer');
  const cleanMega = sanitizeRevealedUrl(
    'https://mega.nz/file/2kQBnJKT#AryYO_SyT31GTiW2m4_VQhpZRHcSQonJpwcPHIllyhs\r/aff/T2NL5IS7MOw'
  );
  if (cleanMega !== 'https://mega.nz/file/2kQBnJKT#AryYO_SyT31GTiW2m4_VQhpZRHcSQonJpwcPHIllyhs') {
    throw new Error(`Sanitizer failed: ${cleanMega}`);
  }
  log.ok('URL sanitizer passed');

  log.step('Verify live community-list parser');
  const listsRes = await fetch('https://lewdzone.com/lists/', {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!listsRes.ok) throw new Error(`Community lists returned HTTP ${listsRes.status}`);
  const lists = parseProfileListsHtml(await listsRes.text());
  if (!lists.length || !lists.some((item) => item.title && item.url && item.gameCount)) {
    throw new Error('Expected list titles, links, and game counts from the live lists page');
  }
  log.ok(`Community lists parsed (${lists.length} entries)`);

  log.step('Verify live game-request parser');
  const requestsRes = await fetch('https://lewdzone.com/requests/', {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!requestsRes.ok) throw new Error(`Game requests returned HTTP ${requestsRes.status}`);
  const requests = parseGameRequestsHtml(await requestsRes.text());
  if (!requests.length || requests.some((item) => !item.id || !item.title || !item.url)) {
    throw new Error('Expected request IDs, titles, and links from the live requests page');
  }
  log.ok(`Game requests parsed (${requests.length} open items)`);

  log.step('Verify live request vote-state endpoint');
  const requestStateRes = await fetch(
    `https://lewdzone.com/api/requests/me?ids=${encodeURIComponent(String(requests[0].id))}`,
    { headers: { Accept: 'application/json' } }
  );
  if (!requestStateRes.ok) {
    throw new Error(`Request vote state returned HTTP ${requestStateRes.status}`);
  }
  const requestState = await requestStateRes.json();
  if (
    typeof requestState.signedIn !== 'boolean' ||
    !Array.isArray(requestState.voted) ||
    !Array.isArray(requestState.mine)
  ) {
    throw new Error('Request vote-state response is missing expected account fields');
  }
  log.ok('Request vote-state response verified');

  log.step('Verify live getHomeData()');
  const home = await getHomeData(true);
  if (home.popular.length < 5) throw new Error('Expected at least 5 popular games');
  log.ok(
    `Home loaded (featured=${home.featured.length}, popular=${home.popular.length}, updated=${home.recentlyUpdated.length})`
  );

  log.step('Verify live getCatalog() filtering');
  const cat = await getCatalog({
    platform: 'PC',
    engine: 'RenPy',
    state: 'Finished',
    sort: 'Rating',
    page: 1,
  });
  if (cat.games.length === 0) throw new Error('Expected catalog matches');
  log.ok(`Catalog loaded (${cat.games.length} items, ${cat.totalPages} pages)`);

  log.step('Verify live getGameDetail("being-a-dik-a6z")');
  const detail = await getGameDetail('being-a-dik-a6z', true);
  const ranked = rankMirrorsForSmartInstall(detail.mirrors, 'windows');
  if (detail.mirrors.length === 0 || detail.rating.votes === 0) {
    throw new Error('Expected mirrors and non-zero ratings');
  }
  log.ok(
    `Detail parsed (${detail.title} v${detail.version}, ${detail.rating.average}/5 from ${detail.rating.votes} votes, ${detail.mirrors.length} mirrors, top=${ranked[0]?.hostLabel})`
  );

  log.step('Verify live game reviews endpoint');
  const reviewsRes = await fetch(`https://lewdzone.com/api/games/${detail.postId}/reviews`, {
    headers: { Accept: 'application/json' },
  });
  if (!reviewsRes.ok) throw new Error(`Game reviews returned HTTP ${reviewsRes.status}`);
  const reviews = await reviewsRes.json();
  if (
    !Array.isArray(reviews.reviews) ||
    !Number.isFinite(reviews.overview?.average) ||
    !Number.isFinite(reviews.overview?.totalCount) ||
    !Number.isFinite(reviews.reviewCount) ||
    !(reviews.userRating === null || Number.isInteger(reviews.userRating))
  ) {
    throw new Error('Game reviews response is missing expected rating and review fields');
  }
  log.ok(
    `Reviews endpoint verified (${reviews.overview.average}/5, ${reviews.overview.totalCount} ratings, ${reviews.reviewCount} written reviews)`
  );

  if (detail.extras.length > 0) {
    const sampleLabels = detail.extras.slice(0, 5).map((e) => `[${e.category}] ${e.label} (${e.host})`);
    const badHostOnly = detail.extras.filter((e) => /^(fileknot|mediafire|here|mirror|learn how)$/i.test(e.label));
    if (badHostOnly.length > 0) {
      throw new Error(`Extras still showing raw host/generic labels: ${badHostOnly.map((e) => e.label).join(', ')}`);
    }
    const misclassifiedGuide = detail.extras.find((e) => e.host === 'lzmods.com' && e.category !== 'guide');
    if (misclassifiedGuide) {
      throw new Error(`lzmods.com guide misclassified as ${misclassifiedGuide.category}`);
    }
    log.ok(`Walkthroughs & Extras verified: ${sampleLabels.join(' | ')}`);
  }

  log.step('Verify live getDynamicCatalogTags() sync');
  const liveTags = await getDynamicCatalogTags(true);
  if (liveTags.length < 50) throw new Error(`Expected >=50 live tags, got ${liveTags.length}`);
  log.ok(`Dynamic tag sync verified (${liveTags.length} live catalog tags)`);

  log.step('Verify live Pixeldrain native API resolver');
  const pd = await resolveHostDownload('pixeldrain', 'https://pixeldrain.com/u/ozdWrToU');
  if (pd.kind !== 'http' || !pd.expectedHash?.hex) {
    throw new Error('Expected Pixeldrain direct HTTP target with SHA-256');
  }
  log.ok(`Pixeldrain API verified (${pd.fileName}, sha256=${pd.expectedHash.hex.slice(0, 12)}...)`);
});
