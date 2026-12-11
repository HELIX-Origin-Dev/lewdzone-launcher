import { createRequire } from 'node:module';
import path from 'node:path';
import { log, ROOT_DIR, runScript } from '../_common.mjs';
import { buildElectron } from '../build/electron.mjs';

// Offline parser check for Profile Lists (`/profile/lists/`) and Community
// Member Lists (`/lists/`). Uses only neutral synthetic fixtures: no network
// access and no live page content, unlike `check::live`.
const require = createRequire(import.meta.url);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertList(list, expected, label) {
  assert(list, `${label}: expected one list, got none`);
  for (const [field, value] of Object.entries(expected)) {
    assert(
      list[field] === value,
      `${label}: expected ${field}=${JSON.stringify(value)}, got ${JSON.stringify(list[field])}`
    );
  }
}

runScript('Check :: Lists Parser (Offline)', async () => {
  await buildElectron();

  const parserPath = path.join(ROOT_DIR, 'dist-electron', 'shared', 'lewdzoneParser.js');
  const { parseProfileListsHtml, parseProfileCollectionHtml } = require(parserPath);

  log.step('Ideal markup still parses with all fields');
  let lists = parseProfileListsHtml(
    `<main><a href="/lists/alpha-list"><h3>Alpha List</h3><p>About alpha</p>` +
      `<img src="/covers/alpha.jpg"><span>12 games · 1.2k views</span></a></main>`
  );
  assert(lists.length === 1, `ideal: expected 1 list, got ${lists.length}`);
  assertList(
    lists[0],
    {
      id: 'alpha-list',
      title: 'Alpha List',
      description: 'About alpha',
      url: 'https://lewdzone.com/lists/alpha-list',
      coverUrl: 'https://lewdzone.com/covers/alpha.jpg',
      gameCount: 12,
      viewCount: 1200,
      isAutomatic: false,
    },
    'ideal'
  );
  log.ok('Ideal markup parsed');

  log.step('Absolute href parses');
  lists = parseProfileListsHtml(
    `<main><a href="https://lewdzone.com/lists/alpha-list"><h3>Alpha List</h3>` +
      `<img src="/covers/alpha.jpg"><span>12 games</span></a></main>`
  );
  assert(lists.length === 1 && lists[0].gameCount === 12, 'absolute href: expected 1 list with 12 games');
  log.ok('Absolute href parsed');

  log.step('Markup without <main> parses via document fallback');
  lists = parseProfileListsHtml(
    `<div><a href="/lists/alpha-list"><h3>Alpha List</h3><p>About alpha</p><span>12 games</span></a></div>`
  );
  assert(lists.length === 1 && lists[0].title === 'Alpha List', 'no-main: expected 1 list');
  log.ok('No-<main> fallback parsed');

  log.step('Span / anchor-text / aria titles parse');
  lists = parseProfileListsHtml(
    `<main>` +
      `<a href="/lists/alpha-list"><span class="font-semibold">Alpha List</span><p>About alpha</p><span>12 games</span></a>` +
      `<a href="/lists/beta-list">Beta List<p>About beta</p><span>3 games · 300 views</span></a>` +
      `<a href="/lists/gamma-list" aria-label="Gamma List"><img src="/covers/gamma.jpg"></a>` +
      `</main>`
  );
  assert(lists.length === 3, `title fallbacks: expected 3 lists, got ${lists.length}`);
  assertList(lists[0], { title: 'Alpha List', gameCount: 12 }, 'span title');
  assertList(lists[1], { title: 'Beta List', gameCount: 3, viewCount: 300 }, 'anchor-text title');
  assertList(lists[2], { title: 'Gamma List', coverUrl: 'https://lewdzone.com/covers/gamma.jpg' }, 'aria title');
  log.ok('Title fallbacks parsed');

  log.step('Split cover/title cards merge into one complete list');
  lists = parseProfileListsHtml(
    `<main><li><a href="/lists/alpha-list"><img src="/covers/alpha.jpg" alt="Alpha List"></a>` +
      `<a href="/lists/alpha-list"><h3>Alpha List</h3></a><p>About alpha</p><span>12 games · 40 views</span></li></main>`
  );
  assert(lists.length === 1, `split card: expected 1 list, got ${lists.length}`);
  assertList(
    lists[0],
    {
      title: 'Alpha List',
      description: 'About alpha',
      coverUrl: 'https://lewdzone.com/covers/alpha.jpg',
      gameCount: 12,
      viewCount: 40,
    },
    'split card'
  );
  log.ok('Split card merged');

  log.step('Singular /list/ href and Automatic wording parse');
  lists = parseProfileListsHtml(
    `<main><a href="/list/alpha-list"><h3>Alpha List</h3><span>12 games · Automatic</span></a></main>`
  );
  assert(lists.length === 1 && lists[0].isAutomatic === true, 'automatic: expected isAutomatic=true');
  log.ok('Automatic wording parsed');

  log.step('Label-first counts parse');
  lists = parseProfileListsHtml(
    `<main><a href="/lists/alpha-list"><h3>Alpha List</h3><span>Games: 12 · Views: 1,200</span></a></main>`
  );
  assertList(lists[0], { gameCount: 12, viewCount: 1200 }, 'label-first counts');
  log.ok('Label-first counts parsed');

  log.step('Edit-only anchors yield the list, not the editor');
  lists = parseProfileListsHtml(
    `<main><a href="/lists/alpha-list/edit"><h3>Edit Alpha List</h3><p>12 games · Public</p></a></main>`
  );
  assert(lists.length === 1, `edit-only: expected 1 list, got ${lists.length}`);
  assertList(
    lists[0],
    {
      title: 'Alpha List',
      url: 'https://lewdzone.com/lists/alpha-list',
      description: undefined,
      visibility: 'Public',
      gameCount: 12,
    },
    'edit-only'
  );
  lists = parseProfileListsHtml(
    `<main><li><a href="/profile/lists/beta-list/edit"><h3>Edit Beta List</h3><p>0 games · System</p></a></li></main>`
  );
  assert(lists.length === 1, `profile edit-only: expected 1 list, got ${lists.length}`);
  assertList(
    lists[0],
    {
      title: 'Beta List',
      url: 'https://lewdzone.com/lists/beta-list',
      visibility: 'System',
      gameCount: 0,
    },
    'profile edit-only'
  );
  log.ok('Edit-only anchors parsed as view lists');

  log.step('Edit anchor next to view anchor does not win title or URL');
  lists = parseProfileListsHtml(
    `<main><li><a href="/lists/alpha-list/edit">Edit Alpha List</a>` +
      `<a href="/lists/alpha-list"><h3>Alpha List</h3></a><p>About alpha</p><span>12 games</span></li></main>`
  );
  assert(lists.length === 1, `edit+view: expected 1 list, got ${lists.length}`);
  assertList(
    lists[0],
    {
      title: 'Alpha List',
      url: 'https://lewdzone.com/lists/alpha-list',
      description: 'About alpha',
      gameCount: 12,
    },
    'edit+view'
  );
  log.ok('View anchor wins over edit anchor');

  log.step('Profile-prefixed view links and My Lists summary card');
  lists = parseProfileListsHtml(
    `<main><a href="/lists/my-lists"><h3>My Lists</h3><p>2 lists</p></a>` +
      `<a href="/profile/lists/beta-list"><h3>Beta List</h3><span>4 games</span></a></main>`
  );
  assert(lists.length === 1, `summary+profile view: expected 1 list, got ${lists.length}`);
  assertList(
    lists[0],
    { id: 'beta-list', title: 'Beta List', url: 'https://lewdzone.com/profile/lists/beta-list', gameCount: 4 },
    'profile view'
  );
  log.ok('Summary card excluded, profile-prefixed list parsed');

  log.step('Saved lists outside <main> are included alongside created lists');
  lists = parseProfileListsHtml(
    `<main><a href="/lists/alpha-list/edit"><h3>Edit Alpha List</h3><p>12 games · Public</p></a></main>` +
      `<aside><a href="/lists/saved-list"><h3>Saved List</h3><p>About saved</p><span>7 games</span></a></aside>` +
      `<section><a href="/lists/saved-lists"><h3>Saved Lists</h3><p>1 lists</p></a></section>`
  );
  assert(lists.length === 2, `saved+created: expected 2 lists, got ${lists.length}: ${JSON.stringify(lists.map((l) => l.id))}`);
  assertList(lists[0], { id: 'alpha-list', title: 'Alpha List', visibility: 'Public' }, 'created list');
  assertList(lists[1], { id: 'saved-list', title: 'Saved List', description: 'About saved', gameCount: 7 }, 'saved list');
  log.ok('Created (edit-derived) and saved (aside) lists both parsed');

  log.step('View verb prefixes are not part of the list title');
  lists = parseProfileListsHtml(
    `<main><a href="/lists/alpha-list" aria-label="View Alpha List"><img src="/covers/alpha.jpg" alt="Alpha List"></a>` +
      `<a href="/lists/beta-list"><h3>View Beta List</h3><p>2 games · Public</p></a></main>`
  );
  assert(lists.length === 2, `view prefix: expected 2 lists, got ${lists.length}`);
  assertList(lists[0], { title: 'Alpha List' }, 'aria view title');
  assertList(lists[1], { title: 'Beta List', visibility: 'Public' }, 'heading view title');
  log.ok('View prefixes stripped');

  log.step('Saved lists in a plain div panel outside landmarks are included');
  lists = parseProfileListsHtml(
    `<main><a href="/lists/alpha-list"><h3>Alpha List</h3><span>12 games</span></a></main>` +
      `<div class="tab-panel"><a href="/lists/saved-list"><h3>Saved List</h3><span>7 games</span></a></div>`
  );
  assert(lists.length === 2, `div saved panel: expected 2 lists, got ${lists.length}`);
  assertList(lists[1], { id: 'saved-list', title: 'Saved List', gameCount: 7 }, 'div saved list');
  log.ok('Document-wide merge includes saved panel');

  log.step('Site-shaped profile page: My Lists rows + Saved Lists rows');
  lists = parseProfileListsHtml(
    `<main><h2>My Lists</h2><p>2 lists</p>` +
      `<div class="row"><a href="/list/play-later/"><h3>Play later</h3></a><span>System</span><p>0 games</p>` +
      `<a href="/list/play-later/edit">Edit</a><a href="/list/play-later/" aria-label="View Play later">View</a></div>` +
      `<div class="row"><a href="/list/great-games/"><h3>Great RPG Games</h3></a><span>Public</span><p>5 games</p>` +
      `<a href="/list/great-games/edit">Edit</a></div>` +
      `<h2>Saved Lists</h2><p>1 lists from other players</p>` +
      `<a href="/list/trending/"><img src="/covers/collage.jpg"><h3>Trending games</h3>` +
      `<p>by SomeAuthor · 50 games · 1 save</p></a></main>`
  );
  assert(lists.length === 3, `site-shaped: expected 3 lists, got ${lists.length}: ${JSON.stringify(lists.map((l) => l.id))}`);
  assertList(
    lists[0],
    { id: 'play-later', title: 'Play later', section: 'mine', visibility: 'System', gameCount: 0, description: undefined },
    'mine system row'
  );
  assertList(
    lists[1],
    { id: 'great-games', title: 'Great RPG Games', section: 'mine', visibility: 'Public', gameCount: 5 },
    'mine public row'
  );
  assertList(
    lists[2],
    {
      id: 'trending',
      title: 'Trending games',
      section: 'saved',
      author: 'SomeAuthor',
      gameCount: 50,
      saveCount: 1,
      description: undefined,
      coverUrl: 'https://lewdzone.com/covers/collage.jpg',
    },
    'saved row'
  );
  log.ok('Site-shaped sections parsed (mine/saved, author, saves, badges)');

  log.step('List-page fallback rows extract meta/excerpt/rating/tags');
  const rowGames = parseProfileCollectionHtml(
    `<main><div class="row">` +
      `<a href="/game/alpha-game/"><img src="/covers/alpha.jpg" alt="Alpha Game"></a>` +
      `<a href="/game/alpha-game/"><h3>Alpha Game</h3></a>` +
      `<div class="gc-sub"><a href="/developer/some-dev">SomeDev</a><span class="gst" title="Ongoing"></span>` +
      `<span class="gc-ver"><span>v1.2.3</span></span></div>` +
      `<p>Alpha premise text here.</p>` +
      `<div class="gc-meta"><span class="gc-ib"><svg><use href="#star"></use></svg>4.4</span>` +
      `<span class="gc-ib"><svg><use href="#eye"></use></svg>2M</span></div>` +
      `<ul aria-label="Tags"><li><a href="/game-genre/adventure/">Adventure</a></li></ul>` +
      `</div></main>`
  );
  assert(rowGames.length === 1, `fallback row: expected 1 game, got ${rowGames.length}`);
  assertList(
    rowGames[0],
    {
      slug: 'alpha-game',
      title: 'Alpha Game',
      developer: 'SomeDev',
      state: 'Ongoing',
      version: '1.2.3',
      excerpt: 'Alpha premise text here.',
      rating: 4.4,
      views: '2M',
    },
    'fallback row'
  );
  assert(
    rowGames[0].tags?.length === 1 && rowGames[0].tags[0].label === 'Adventure',
    `fallback row: expected Adventure tag, got ${JSON.stringify(rowGames[0].tags)}`
  );
  log.ok('Fallback row fields extracted');

  log.step('Non-anchor saved rows carrying a data list ref are included');
  lists = parseProfileListsHtml(
    `<main><h2>Saved Lists</h2><p>1 lists from other players</p>` +
      `<div class="row" data-href="/list/trending/"><img src="/covers/collage.jpg"><h3>Trending games</h3>` +
      `<p>by SomeAuthor · 50 games · 1 save</p></div>` +
      `<button data-url="/list/most-viewed/"><span>Most Viewed</span><p>by SomeAuthor · 50 games · 2 saves</p></button></main>`
  );
  assert(lists.length === 2, `attribute rows: expected 2 lists, got ${lists.length}: ${JSON.stringify(lists.map((l) => l.id))}`);
  assertList(
    lists[0],
    {
      id: 'trending',
      title: 'Trending games',
      section: 'saved',
      author: 'SomeAuthor',
      gameCount: 50,
      saveCount: 1,
      coverUrl: 'https://lewdzone.com/covers/collage.jpg',
    },
    'data-href saved row'
  );
  assertList(
    lists[1],
    { id: 'most-viewed', title: 'Most Viewed', section: 'saved', gameCount: 50, saveCount: 2 },
    'data-url saved row'
  );
  log.ok('Attribute-carried saved rows parsed');

  log.step('Flight-payload saved lists without DOM anchors are included');
  const flightHtml =
    `<main><h2>Saved Lists</h2><p>1 lists from other players</p><p>No DOM rows</p></main>` +
    `<script>self.__next_f.push([1,"{\\"saved\\":[{\\"url\\":\\"/list/trending/\\",\\"title\\":\\"Trending games\\",` +
    `\\"author\\":\\"SomeAuthor\\",\\"gameCount\\":50,\\"saves\\":1,\\"coverUrl\\":\\"/covers/c.jpg\\"}]}"])</script>`;
  lists = parseProfileListsHtml(flightHtml);
  assert(lists.length === 1, `flight saved: expected 1 list, got ${lists.length}: ${JSON.stringify(lists.map((l) => l.id))}`);
  assertList(
    lists[0],
    {
      id: 'trending',
      title: 'Trending games',
      section: 'saved',
      author: 'SomeAuthor',
      gameCount: 50,
      saveCount: 1,
      coverUrl: 'https://lewdzone.com/covers/c.jpg',
    },
    'flight saved row'
  );
  log.ok('Flight payload saved row parsed');

  log.step('Non-list links stay excluded');
  lists = parseProfileListsHtml(
    `<main><a href="/lists/page/2">2</a>` +
      `<a href="https://example.com/lists/alpha-list"><h3>Alpha List</h3></a>` +
      `<a href="/lists/alpha-list"><h3>Alpha List</h3><span>1 game</span></a></main>`
  );
  assert(lists.length === 1 && lists[0].id === 'alpha-list', 'exclusions: expected only the real list');
  lists = parseProfileListsHtml(
    `<header><a href="/lists/alpha-list">Alpha List</a></header><main><p>Nothing here</p></main>`
  );
  assert(lists.length === 0, 'header-only link: expected 0 lists');
  log.ok('Pagination, off-site, and header links excluded');
});
