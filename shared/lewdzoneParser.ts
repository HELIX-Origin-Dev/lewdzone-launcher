import * as cheerio from 'cheerio';
import type {
  AzGameEntry,
  BlogPostItem,
  CatalogQuery,
  CatalogResult,
  DeveloperItem,
  ExtraLink,
  GameDetail,
  GameRequestItem,
  GameRequestStatus,
  GameSummary,
  GameVersionEntry,
  LeaderboardData,
  MirrorLink,
  MirrorPlatform,
  ProfileListItem,
  TagItem,
} from './types';
import { getHostMeta } from './hosts';
import { normalizeGameSummaries, normalizeGameSummary } from './gameSummary';
import { normalizeDiscordInviteUrl } from './links';
import { decodeTransferToken, extractTokenFromHref } from './transfer';

export const LEWDZONE_BASE_URL = 'https://lewdzone.com';

export function resolveLewdZoneUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('/')) return `${LEWDZONE_BASE_URL}${trimmed}`;
  return trimmed;
}

function slugFromUrl(url: string): string {
  const m = url.match(/\/game\/([^/?#]+)\/?/i);
  return m ? m[1] : '';
}

function cleanText(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function capitalizeState(raw: string): string {
  const s = cleanText(raw);
  if (!s) return '';
  const lower = s.toLowerCase();
  if (lower === 'completed' || lower === 'finished') return 'Finished';
  if (lower === 'on hold' || lower === 'onhold') return 'Onhold';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function parseHumanSizeToBytes(sizeText: string): number | undefined {
  const m = sizeText.match(/([\d.,]+)\s*(KB|MB|GB|TB)/i);
  if (!m) return undefined;
  const val = parseFloat(m[1].replace(/,/g, ''));
  if (!Number.isFinite(val)) return undefined;
  const unit = m[2].toUpperCase();
  const mult =
    unit === 'TB'
      ? 1024 ** 4
      : unit === 'GB'
        ? 1024 ** 3
        : unit === 'MB'
          ? 1024 ** 2
          : 1024;
  return Math.round(val * mult);
}

function extractCleanTagLabel($a: cheerio.Cheerio<any>): string {
  const $clone = $a.clone();
  $clone.find('.tabular-nums').remove();
  $clone.find('span').each((_, sp) => {
    if (/^[\d,]+$/.test(cleanText($clone.find(sp).text()))) {
      $clone.find(sp).remove();
    }
  });
  return cleanText($clone.text());
}

/**
 * Extracts and concatenates Next.js App Router `self.__next_f.push([1,"..."])` payloads.
 */
export function extractNextFlightPayload(html: string): string {
  const chunks: string[] = [];
  const re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    try {
      chunks.push(JSON.parse(`"${m[1]}"`) as string);
    } catch {
      chunks.push(m[1]);
    }
  }
  return chunks.join('');
}

function extractBalancedJson(text: string, marker: string): unknown | null {
  const idx = text.indexOf(marker);
  if (idx < 0) return null;

  // Find opening '{' or '[' at or after marker
  let start = idx;
  if (text[start] !== '{' && text[start] !== '[') {
    const brace = text.indexOf('{', idx);
    const bracket = text.indexOf('[', idx);
    if (brace === -1 && bracket === -1) return null;
    start = brace !== -1 && (bracket === -1 || brace < bracket) ? brace : bracket;
  }

  const openChar = text[start];
  const closeChar = openChar === '{' ? '}' : ']';
  let depth = 0;
  let inStr = false;
  let esc = false;

  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (esc) {
      esc = false;
      continue;
    }
    if (c === '\\' && inStr) {
      esc = true;
      continue;
    }
    if (c === '"') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (c === openChar) depth++;
    else if (c === closeChar) {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/** Display label for the `data-engine` values used by the site's .lz-eng span. */
function engineLabelFromDataAttr(value: string): string {
  switch (value.trim().toLowerCase()) {
    case 'renpy':
    case 'ren-py':
      return "Ren'Py";
    case 'rpgm':
    case 'rpg-maker':
    case 'rpgmakermv':
    case 'rpgmakermz':
      return 'RPGM';
    case 'unity':
      return 'Unity';
    case 'godot':
      return 'Godot';
    case 'html':
      return 'HTML';
    case 'wolf':
    case 'wolfrpg':
    case 'wolf-rpg':
      return 'Wolf RPG';
    default:
      return '';
  }
}

function parseGcCard($: cheerio.CheerioAPI, el: any): GameSummary | null {
  const $card = $(el);
  const href =
    $card.find('a.gc-title[href]').first().attr('href') ||
    $card.find('a.gc-cover[href]').first().attr('href') ||
    $card.find('a[href*="/game/"]').first().attr('href') ||
    '';
  const slug = slugFromUrl(href);
  if (!slug) return null;

  const $img = $card.find('img.gc-img, img[data-cover], img').first();
  const coverUrl = resolveLewdZoneUrl($img.attr('src') || $img.attr('data-src') || '');

  // The title link embeds the engine as <span class="lz-eng">Ren'Py</span> Title.
  // Extract it as the engine badge and exclude it from the display title.
  const $engineSpan = $card.find('a.gc-title .lz-eng').first();
  const engineFromTitle =
    cleanText($engineSpan.text()) || engineLabelFromDataAttr($engineSpan.attr('data-engine') || '');
  const $titleClone = $card.find('a.gc-title').first().clone();
  $titleClone.find('.lz-eng').remove();

  const title =
    cleanText($titleClone.text()) ||
    cleanText($card.find('a.gc-cover').first().attr('aria-label') || '') ||
    cleanText($img.attr('alt') || '') ||
    cleanText($card.find('a.gc-cover').first().attr('title') || '') ||
    slug;

  const developer = cleanText($card.find('.gc-sub a').first().text());
  const stateRaw =
    $card.find('.gc-sub .gst').first().attr('title') ||
    $card.find('.gc-sub .gst title').first().text() ||
    $card.find('.gc-pop .gc-facts .gst').first().attr('title') ||
    '';
  const state = capitalizeState(stateRaw);

  const version = cleanText($card.find('.gc-sub .gc-ver span').first().text()).replace(/^v\.?\s*/i, '');

  let rating: number | undefined;
  let views: string | undefined;
  $card.find('.gc-meta .gc-ib').each((_, ib) => {
    const $ib = $(ib);
    const txt = cleanText($ib.text());
    if (!txt) return;
    const useHref = $ib.find('use').attr('href') || '';
    if (useHref.includes('star') || /^\d+(?:\.\d+)?$/.test(txt)) {
      const val = parseFloat(txt);
      if (Number.isFinite(val) && rating === undefined) rating = val;
    } else if (useHref.includes('eye') || /[\d.]+[KM]?$/i.test(txt)) {
      views = txt;
    }
  });

  const excerpt = cleanText($card.find('.gc-pop .gc-premise').text());

  let engine = engineFromTitle;
  let updatedAt = '';
  let releasedAt = '';
  const dotText = cleanText($card.find('.gc-pop .gc-dot').text());
  if (dotText) {
    const parts = dotText.split('·').map((p) => cleanText(p)).filter(Boolean);
    for (const part of parts) {
      if (/^released\s+/i.test(part)) {
        releasedAt = part.replace(/^released\s+/i, '');
      } else if (/^updated\s+/i.test(part)) {
        updatedAt = part.replace(/^updated\s+/i, '');
      } else if (!engine) {
        // Legacy dot format: "<Engine> · Updated <when>".
        engine = part;
      }
      if (/^updated\s+/i.test(part) && parts.length > 1 && !updatedAt) {
        updatedAt = part.replace(/^updated\s+/i, '');
      }
    }
    // Legacy two-part dot: second segment is the update stamp even without prefix.
    if (parts.length >= 2 && !updatedAt && !/^released\s+/i.test(parts[1])) {
      updatedAt = parts[1].replace(/^updated\s+/i, '');
    }
  }

  const tags: TagItem[] = [];
  const seenTags = new Set<string>();
  $card.find('.gc-pop ul[aria-label="Tags"] a[href*="/game-genre/"]').each((_, a) => {
    const tHref = $(a).attr('href') || '';
    const m = tHref.match(/\/game-genre\/([^/?#]+)\/?/i);
    const label = extractCleanTagLabel($(a));
    if (m && label && !seenTags.has(m[1])) {
      seenTags.add(m[1]);
      tags.push({ slug: m[1], label });
    }
  });

  return normalizeGameSummary({
    slug,
    url: resolveLewdZoneUrl(href),
    title,
    version,
    developer,
    excerpt,
    coverUrl,
    previewImages: coverUrl ? [coverUrl] : [],
    imageCount: coverUrl ? 1 : 0,
    state,
    engine,
    platforms: [],
    tags,
    rating,
    updatedAt: updatedAt || undefined,
    releasedAt: releasedAt || undefined,
    views: views || undefined,
  });
}

function parseLegacyCompactCard($: cheerio.CheerioAPI, el: any): GameSummary | null {
  const $card = $(el);
  const href = $card.find('a[href*="/game/"]').first().attr('href') || '';
  const slug = slugFromUrl(href);
  if (!slug) return null;

  const $img = $card.find('.img-wrap img, img').first();
  const coverUrl = resolveLewdZoneUrl($img.attr('src') || $img.attr('data-src') || '');
  const state = capitalizeState($card.find('.gameState').attr('title') || '');
  const $h4 = $card.find('h4').first();
  const engine = cleanText($h4.find('.engine').text()) || cleanText($card.find('.engine').first().text());
  const version = cleanText($h4.find('.version-tag').text()).replace(/^v\.?\s*/i, '');
  const title =
    cleanText($h4.attr('title') || '') ||
    cleanText($h4.clone().children().remove().end().text()) ||
    cleanText($card.text());
  const excerpt = cleanText($card.find('.content').text());
  const developer = cleanText($card.find('.developer').text());

  return normalizeGameSummary({
    slug,
    url: resolveLewdZoneUrl(href),
    title,
    version,
    developer,
    excerpt,
    coverUrl,
    previewImages: coverUrl ? [coverUrl] : [],
    imageCount: coverUrl ? 1 : 0,
    state,
    engine,
    platforms: [],
    tags: [],
  });
}

export function buildCatalogUrl(query: CatalogQuery): { page: number; url: string } {
  const page = Math.max(1, query.page || 1);
  const params = new URLSearchParams();
  if (query.q && query.q.trim()) params.set('q', query.q.trim());
  if (query.platform && query.platform !== 'All') params.set('platform', query.platform);
  if (query.engine && query.engine !== 'All') params.set('engine', query.engine);
  if (query.state && query.state !== 'All') params.set('state', query.state);
  if (query.sort) params.set('sort', query.sort);
  for (const t of query.tags || []) params.append('tags[]', t);
  for (const t of query.excludeTags || []) params.append('tags-exclude[]', t);

  const qs = params.toString();
  const pathPart = page > 1 ? `/games/page/${page}/` : '/games/';
  return { page, url: `${LEWDZONE_BASE_URL}${pathPart}${qs ? `?${qs}` : ''}` };
}

const DISCORD_SKIP_CONTAINER_SELECTOR =
  'article.gc, .item.games, .prose-game, .post-content, .entry-content, .comments, .related';

const DISCORD_SCOPE_SELECTORS = [
  'header a[href], nav a[href], .navbar a[href], .dropdown-menu a[href], .sub-menu a[href], .menu a[href], .site-header a[href]',
  'footer a[href], .site-footer a[href]',
  'a[href]',
];

/**
 * Extracts and validates the official LewdZone Discord invite link from site chrome.
 */
export function parseSiteDiscordUrl(html: string): string | undefined {
  const $ = cheerio.load(html);
  for (const selector of DISCORD_SCOPE_SELECTORS) {
    let firstValid: string | undefined;
    let preferredValid: string | undefined;

    $(selector).each((_, el) => {
      if (preferredValid) return;
      const $el = $(el);
      if ($el.closest(DISCORD_SKIP_CONTAINER_SELECTOR).length > 0) return;

      const normalized = normalizeDiscordInviteUrl($el.attr('href'));
      if (!normalized) return;

      if (!firstValid) firstValid = normalized;
      const hintText = `${$el.text()} ${$el.attr('title') || ''} ${$el.attr('aria-label') || ''}`.toLowerCase();
      if (hintText.includes('discord') || $el.find('.fa-discord').length > 0) {
        preferredValid = normalized;
      }
    });

    if (preferredValid) return preferredValid;
    if (firstValid) return firstValid;
  }

  // Fallback: check RSC payload for discord invite URL
  const rsc = extractNextFlightPayload(html);
  const m = rsc.match(/https?:\/\/(?:discord\.gg|discord\.com\/invite)\/[A-Za-z0-9-]{2,64}/i);
  return m ? normalizeDiscordInviteUrl(m[0]) : undefined;
}

interface RawRscSlide {
  id?: number;
  slug?: string;
  title?: string;
  cover?: string;
  coverThumb?: string;
  premise?: string;
  developer?: string;
  version?: string;
  state?: string;
  updatedAgo?: string;
}

export function parseHomeFeaturedHtml(homeHtml: string, fallbackPopular: GameSummary[]): GameSummary[] {
  const featured: GameSummary[] = [];
  const seen = new Set<string>();

  const rsc = extractNextFlightPayload(homeHtml);
  const slides = extractBalancedJson(rsc, '"slides":[') as RawRscSlide[] | null;
  if (Array.isArray(slides)) {
    for (const s of slides) {
      if (!s?.slug || seen.has(s.slug)) continue;
      seen.add(s.slug);
      const coverUrl = resolveLewdZoneUrl(s.cover || s.coverThumb || '');
      featured.push({
        postId: typeof s.id === 'number' ? s.id : undefined,
        slug: s.slug,
        url: `${LEWDZONE_BASE_URL}/game/${s.slug}/`,
        title: cleanText(s.title || s.slug),
        version: cleanText(s.version || '').replace(/^v\.?\s*/i, ''),
        developer: cleanText(s.developer || ''),
        excerpt: cleanText(s.premise || ''),
        coverUrl,
        previewImages: coverUrl ? [coverUrl] : [],
        imageCount: coverUrl ? 1 : 0,
        state: capitalizeState(s.state || ''),
        engine: '',
        platforms: [],
        tags: [],
        updatedAt: s.updatedAgo ? cleanText(s.updatedAgo) : undefined,
      });
      if (featured.length >= 8) break;
    }
  }

  if (featured.length < 4) {
    const $ = cheerio.load(homeHtml);
    $('article.gc').slice(0, 12).each((_, el) => {
      const card = parseGcCard($, el);
      if (card && !seen.has(card.slug) && featured.length < 6) {
        seen.add(card.slug);
        featured.push(card);
      }
    });
  }

  if (featured.length < 4) {
    for (const g of fallbackPopular) {
      if (!seen.has(g.slug) && featured.length < 6) {
        seen.add(g.slug);
        featured.push(g);
      }
    }
  }

  return normalizeGameSummaries(featured);
}

export function parseHomeRailsHtml(homeHtml: string): {
  popular: GameSummary[];
  recentlyUpdated: GameSummary[];
  newGames: GameSummary[];
  completed: GameSummary[];
  topRated: GameSummary[];
} {
  const $ = cheerio.load(homeHtml);
  const rails = {
    popular: [] as GameSummary[],
    recentlyUpdated: [] as GameSummary[],
    newGames: [] as GameSummary[],
    completed: [] as GameSummary[],
    topRated: [] as GameSummary[],
  };

  $('section').each((_, sec) => {
    const $sec = $(sec);
    const $cards = $sec.find('article.gc');
    if ($cards.length === 0) return;
    const heading = cleanText($sec.find('h2').first().text()).toLowerCase();

    const parsed: GameSummary[] = [];
    const seen = new Set<string>();
    $cards.each((__, cardEl) => {
      const g = parseGcCard($, cardEl);
      if (g && !seen.has(g.slug)) {
        seen.add(g.slug);
        parsed.push(g);
      }
    });

    if (heading.includes('popular lately') && rails.popular.length === 0) {
      rails.popular = parsed;
    } else if (heading.includes('recently updated') && rails.recentlyUpdated.length === 0) {
      rails.recentlyUpdated = parsed;
    } else if (heading.includes('new on the site') && rails.newGames.length === 0) {
      rails.newGames = parsed;
    } else if (heading.includes('completed') && rails.completed.length === 0) {
      rails.completed = parsed;
    } else if (heading.includes('top rated') && rails.topRated.length === 0) {
      rails.topRated = parsed;
    }
  });

  return rails;
}

export function parseCatalogHtml(html: string, page: number): CatalogResult {
  const $ = cheerio.load(html);
  const games: GameSummary[] = [];
  const seen = new Set<string>();

  $('article.gc').each((_, el) => {
    const g = parseGcCard($, el);
    if (g && !seen.has(g.slug)) {
      seen.add(g.slug);
      games.push(g);
    }
  });

  // Fallback for legacy markup if ever encountered
  if (games.length === 0) {
    $('.item.games').each((_, el) => {
      const g = parseLegacyCompactCard($, el);
      if (g && !seen.has(g.slug)) {
        seen.add(g.slug);
        games.push(g);
      }
    });
  }

  let totalPages = page;
  $('a[href*="/games/page/"]').each((_, a) => {
    const href = $(a).attr('href') || '';
    const m = href.match(/\/games\/page\/(\d+)\//);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > totalPages) totalPages = n;
    }
  });

  const title = cleanText($('h1').first().text()) || `Catalog — Page ${page}`;
  return { page, totalPages, title, games };
}

export function parseProfileCollectionHtml(html: string): GameSummary[] {
  const $ = cheerio.load(html);
  const games: GameSummary[] = [];
  const seen = new Set<string>();

  $('article.gc').each((_, el) => {
    const g = parseGcCard($, el);
    if (g && !seen.has(g.slug)) {
      seen.add(g.slug);
      games.push(g);
    }
  });

  if (games.length === 0) {
    $('main a[href*="/game/"]').each((_, a) => {
      const href = $(a).attr('href') || '';
      const slug = slugFromUrl(href);
      if (!slug || seen.has(slug)) return;
      seen.add(slug);
      const $card = $(a).closest('li, article, div');
      const $img = $card.find('img').first();
      const img = $img.attr('src') || '';
      // Image-only profile links have no anchor text. Prefer real labels before
      // falling back to a humanized slug so cards never show raw URL slugs.
      const label =
        cleanText($(a).text()) ||
        cleanText($(a).attr('title') || '') ||
        cleanText($(a).attr('aria-label') || '') ||
        cleanText($img.attr('alt') || '') ||
        cleanText($card.find('h1, h2, h3, h4, h5').first().text());
      const title = label && label !== slug ? label : slug;
      games.push({
        slug,
        url: resolveLewdZoneUrl(href),
        title,
        version: '',
        developer: '',
        excerpt: '',
        coverUrl: resolveLewdZoneUrl(img),
        previewImages: img ? [resolveLewdZoneUrl(img)] : [],
        imageCount: img ? 1 : 0,
        state: '',
        engine: '',
        platforms: [],
        tags: [],
      });
    });
  }

  return normalizeGameSummaries(games);
}

export function parseDevelopersHtml(html: string): DeveloperItem[] {
  const $ = cheerio.load(html);
  const items: DeveloperItem[] = [];
  const seen = new Set<string>();

  $('a[href^="/developer/"]').each((_, a) => {
    const $a = $(a);
    const href = $a.attr('href') || '';
    const slug = href.match(/^\/developer\/([^/?#]+)/)?.[1] || '';
    if (!slug || seen.has(slug)) return;
    const name =
      cleanText($a.find('span.font-semibold').first().text()) ||
      cleanText($a.find('h2, h3').first().text());
    // Navigation/plain links have no card title and are intentionally skipped.
    if (!name) return;

    const statsText = cleanText($a.find('.tabular-nums').first().text());
    const gameCountRaw = statsText.match(/(\d[\d,]*)\s+games?/i)?.[1];
    const plays = cleanText($a.find('span.inline-flex').first().text()) || undefined;
    const covers = $a
      .find('img')
      .map((__, img) => resolveLewdZoneUrl($(img).attr('src') || ''))
      .get()
      .filter(Boolean)
      .slice(0, 3);

    seen.add(slug);
    items.push({
      slug,
      name,
      url: resolveLewdZoneUrl(href),
      gameCount: gameCountRaw ? Number(gameCountRaw.replace(/,/g, '')) : undefined,
      plays,
      covers,
    });
  });

  return items;
}

export function parseBlogHtml(html: string): BlogPostItem[] {
  const $ = cheerio.load(html);
  const posts: BlogPostItem[] = [];
  const seen = new Set<string>();

  $('a.bg-card.p-4[href], a.bg-card.p-3[href]').each((_, a) => {
    const $a = $(a);
    const href = $a.attr('href') || '';
    const slug = href.replace(/^https?:\/\/[^/]+/i, '').split('/').filter(Boolean)[0] || '';
    const title = cleanText($a.find('h2').first().text());
    if (!slug || !title || seen.has(slug)) return;
    seen.add(slug);
    posts.push({
      slug,
      title,
      url: resolveLewdZoneUrl(href),
      date: cleanText($a.find('span.text-xs').first().text()) || undefined,
      excerpt: cleanText($a.find('p').first().text()) || undefined,
    });
  });

  return posts;
}

export function parseAzGamesHtml(html: string): AzGameEntry[] {
  const $ = cheerio.load(html);
  const entries: AzGameEntry[] = [];
  const seen = new Set<string>();

  $('li.break-inside-avoid a[href^="/game/"]').each((_, a) => {
    const $a = $(a);
    const href = $a.attr('href') || '';
    const slug = slugFromUrl(href);
    const title = cleanText($a.text());
    if (!slug || !title || seen.has(slug)) return;
    seen.add(slug);
    entries.push({ slug, title, url: resolveLewdZoneUrl(href) });
  });

  return entries;
}

export function parseLeaderboardHtml(html: string): LeaderboardData {
  const $ = cheerio.load(html);
  const topUsers: LeaderboardData['topUsers'] = [];
  const seen = new Set<string>();

  $('a[href^="/user/"]').each((_, a) => {
    const $a = $(a);
    const href = $a.attr('href') || '';
    const username =
      cleanText($a.find('.flair-prize-name').first().text()) || cleanText($a.text());
    if (!username) return;
    const key = href.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);

    const $flair = $a.find('.flair-prize-name').first();
    const tier = $flair.attr('data-tier') || '';
    const note = $flair.attr('title') || '';
    topUsers.push({
      username,
      url: resolveLewdZoneUrl(href),
      tier: tier ? tier.charAt(0).toUpperCase() + tier.slice(1) : undefined,
      note: note || undefined,
    });
  });

  const rules: LeaderboardData['rules'] = [];
  $('table tr').each((_, tr) => {
    const tds = $(tr).find('td');
    if (tds.length < 2) return;
    const $action = tds.eq(0);
    const $points = tds.eq(1);
    const action = cleanText($action.clone().children().remove().end().text());
    const points = cleanText($points.clone().children().remove().end().text());
    if (!action || !points) return;
    rules.push({
      action,
      description: cleanText($action.find('span').first().text()) || undefined,
      points,
      dailyCap: cleanText($points.find('span').first().text()) || undefined,
    });
  });

  return { topUsers, rules };
}

export function parseGameRequestsHtml(
  html: string,
  status: GameRequestStatus = 'open'
): GameRequestItem[] {
  const $ = cheerio.load(html);
  const requests: GameRequestItem[] = [];
  const seen = new Set<number>();

  $('main li').each((_, el) => {
    const $item = $(el);
    const $link = $item.find('a[href^="/requests/"]').first();
    const href = $link.attr('href') || '';
    const id = Number(href.match(/^\/requests\/(\d+)\/?$/)?.[1]);
    const title = cleanText($link.text());
    if (!Number.isInteger(id) || id <= 0 || !title || seen.has(id)) return;

    const requestType = cleanText($link.parent().find('span').first().text());
    const spans = $item.find('span').map((__, span) => cleanText($(span).text())).get();
    const versionLabel = spans.find((text) => /^On the site:/i.test(text));
    const authorLabel = spans.find((text) => text.includes('·') && !/^On the site:/i.test(text));
    const voteLabel = $item.find('button[aria-label*="vote"]').first().attr('aria-label') || '';
    const voteMatch = voteLabel.match(/^([\d,]+)\s+votes?/i);
    const votes = voteMatch
      ? Number(voteMatch[1].replace(/,/g, ''))
      : Number($item.find('button span').first().text()) || 0;
    const coverUrl = resolveLewdZoneUrl($item.find('img').first().attr('src'));

    seen.add(id);
    requests.push({
      id,
      title,
      requestType: requestType || 'Game request',
      currentVersion: versionLabel?.replace(/^On the site:\s*/i, ''),
      requester: authorLabel?.split('·')[0].trim(),
      requestedAt: authorLabel?.split('·').slice(1).join('·').trim(),
      votes: Number.isFinite(votes) ? votes : 0,
      coverUrl: coverUrl || undefined,
      url: resolveLewdZoneUrl(href),
      status,
      voted: false,
      ownRequest: false,
    });
  });

  return requests;
}

export function parseProfileListsHtml(html: string): ProfileListItem[] {
  const $ = cheerio.load(html);
  const lists: ProfileListItem[] = [];
  const seen = new Set<string>();

  $('main a[href^="/list/"], main a[href^="/lists/"]').each((_, el) => {
    const $link = $(el);
    const href = $link.attr('href') || '';
    const match = href.match(/^\/lists?\/([^/?#]+)\/?/i);
    const $heading = $link.find('h2, h3, h4').first();
    const title = cleanText($heading.text());
    if (!match || !title || seen.has(match[1])) return;

    const text = cleanText($link.text());
    const count = (unit: 'games?' | 'views?'): number | undefined => {
      const value = text.match(new RegExp(`([\\d,.]+)\\s*(k|m)?\\s+${unit}`, 'i'));
      if (!value) return undefined;
      const amount = Number.parseFloat(value[1].replace(/,/g, ''));
      if (!Number.isFinite(amount)) return undefined;
      const multiplier = value[2]?.toLowerCase() === 'm' ? 1_000_000 : value[2] ? 1_000 : 1;
      return Math.round(amount * multiplier);
    };
    const cover = $link.find('img').first().attr('src') || '';

    seen.add(match[1]);
    lists.push({
      id: match[1],
      title,
      description: cleanText($link.find('p').first().text()) || undefined,
      url: resolveLewdZoneUrl(href),
      coverUrl: resolveLewdZoneUrl(cover) || undefined,
      gameCount: count('games?'),
      viewCount: count('views?'),
      isAutomatic: /\bauto\b/i.test(text),
    });
  });

  return lists;
}

function normalizePlatform(raw: string): MirrorPlatform {
  const p = raw.toLowerCase();
  if (p.includes('win') || p === 'pc') return 'windows';
  if (p.includes('mac') || p.includes('osx') || p.includes('apple')) return 'mac';
  if (p.includes('lin')) return 'linux';
  if (p.includes('and') || p.includes('apk')) return 'android';
  if (p.includes('cg')) return 'cg';
  if (p.includes('web') || p.includes('online')) return 'web';
  return 'other';
}

function parseVariantAndSplit(
  rawText: string,
  hostLabel: string
): {
  variant: string;
  splitGroup?: string;
  splitPart?: number;
} {
  let rest = rawText.trim();
  const escaped = hostLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  rest = rest.replace(new RegExp(`^${escaped}\\s*`, 'i'), '').trim();
  if (rest.startsWith('(') && rest.endsWith(')')) {
    rest = rest.slice(1, -1).trim();
  }
  const variant = rest || 'Main Download';

  const splitMatch = variant.match(/^(.*?)\s*(?:split\s*)?part\s*(\d+)\b/i);
  if (splitMatch) {
    const groupBase = cleanText(splitMatch[1].replace(/[-–—:]$/, '')) || 'Split Archive';
    return {
      variant,
      splitGroup: groupBase,
      splitPart: parseInt(splitMatch[2], 10),
    };
  }
  return { variant };
}

interface RscDownloadLink {
  host?: string;
  token?: string;
  url?: string;
  lead?: boolean;
  note?: string | null;
}

interface RscDownloadFile {
  name?: string | null;
  kind?: string | null;
  label?: string | null;
  part?: number | null;
  parts?: number | null;
  split?: boolean;
  links?: RscDownloadLink[];
}

interface RscDownloadPlatform {
  key?: string;
  label?: string;
  files?: RscDownloadFile[];
}

interface RscPlatformsPayload {
  platforms?: RscDownloadPlatform[];
}

export function parsePlatformsPayload(payload: unknown): MirrorLink[] {
  const data = payload as RscPlatformsPayload | null;
  if (!data || !Array.isArray(data.platforms)) return [];

  const mirrors: MirrorLink[] = [];
  let idx = 0;

  for (const plat of data.platforms) {
    const platKey = normalizePlatform(plat.key || plat.label || 'windows');
    for (const file of plat.files || []) {
      const rawName = cleanText(file.name || file.label || '');
      const kindTag =
        file.kind && file.kind !== 'full' && !rawName.toLowerCase().includes(file.kind.toLowerCase())
          ? ` (${file.kind})`
          : '';
      const variantBase = rawName ? `${rawName}${kindTag}` : file.kind === 'compressed' ? 'Compressed' : file.kind === 'update' ? 'Update Only' : 'Main Download';

      const isSplit = Boolean(file.split && file.part);
      let splitGroup: string | undefined;
      let splitPart: number | undefined;
      if (isSplit) {
        splitPart = Number(file.part);
        const groupFromLabel = cleanText(file.label || '');
        const groupFromName = cleanText(rawName.replace(/\s*(?:split\s*)?part\s*\d+\b.*$/i, '').replace(/[-–—:·]$/, ''));
        splitGroup = groupFromLabel || groupFromName || 'Split Archive';
      } else {
        const parsedSplit = parseVariantAndSplit(variantBase, '');
        splitGroup = parsedSplit.splitGroup;
        splitPart = parsedSplit.splitPart;
      }

      for (const link of file.links || []) {
        const token = (link.token || '').trim();
        const directUrl = (link.url || '').trim();
        if (!token && !directUrl) continue;

        const decoded = token ? decodeTransferToken(token) : null;
        let hostSlug = (decoded?.h || link.host || '').toLowerCase().trim();
        if (hostSlug === 'bzzhr') hostSlug = 'buzzheavier';
        if (!hostSlug && directUrl) {
          try {
            hostSlug = new URL(directUrl).hostname.replace(/^www\./, '').split('.')[0].toLowerCase();
          } catch {
            hostSlug = 'unknown';
          }
        }
        if (!hostSlug) hostSlug = 'unknown';

        const meta = getHostMeta(hostSlug);
        const platform = decoded?.p ? normalizePlatform(decoded.p) : platKey;
        const source: MirrorLink['source'] = link.lead ? 'official' : 'community';
        const label =
          variantBase && variantBase !== 'Main Download'
            ? `${meta.label} (${variantBase})`
            : meta.label;

        mirrors.push({
          id: `${source}-${hostSlug}-${platform}-${idx++}`,
          source,
          host: meta.slug,
          hostLabel: meta.label,
          tier: meta.tier,
          platform,
          label,
          variant: variantBase,
          splitGroup,
          splitPart,
          token: token || undefined,
          directUrl: token ? undefined : resolveLewdZoneUrl(directUrl),
          release: decoded?.r,
          gamePostId: decoded?.g,
        });
      }
    }
  }

  return mirrors;
}

export function mergeMirrorLists(primary: MirrorLink[], extra: MirrorLink[]): MirrorLink[] {
  const out: MirrorLink[] = [];
  const seen = new Set<string>();
  for (const m of [...primary, ...extra]) {
    const key = m.token
      ? `tok:${m.token}`
      : `url:${m.platform}:${m.host}:${m.variant}:${m.directUrl || m.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...m, id: `${m.source}-${m.host}-${m.platform}-${out.length}` });
  }
  return out;
}

function parseMirrorsFromRsc(rsc: string): MirrorLink[] {
  const payload = extractBalancedJson(rsc, '{"platforms":[') as RscPlatformsPayload | null;
  return parsePlatformsPayload(payload);
}

function parseMirrorsFromDownloadsDom($: cheerio.CheerioAPI): MirrorLink[] {
  const mirrors: MirrorLink[] = [];
  const activeTabLabel =
    cleanText($('#downloads [role="tab"][aria-selected="true"]').first().text()) || 'windows';
  const defaultPlat = normalizePlatform(activeTabLabel);
  let idx = 0;

  $('#downloads a[href*="/go/#t="]').each((_, a) => {
    const $a = $(a);
    const href = ($a.attr('href') || '').trim();
    const token = extractTokenFromHref(href);
    if (!token) return;
    const decoded = decodeTransferToken(token);
    const rawHost = cleanText($a.text()) || 'unknown';
    let hostSlug = (decoded?.h || rawHost).toLowerCase().trim();
    if (hostSlug === 'bzzhr') hostSlug = 'buzzheavier';
    const meta = getHostMeta(hostSlug);
    const platform = decoded?.p ? normalizePlatform(decoded.p) : defaultPlat;
    const rowTitle = cleanText($a.closest('li').find('span').first().text());
    const variant = rowTitle || 'Main Download';
    const { splitGroup, splitPart } = parseVariantAndSplit(variant, meta.label);
    const source: MirrorLink['source'] = $a.hasClass('lz-dl--lead') ? 'official' : 'community';

    mirrors.push({
      id: `${source}-${meta.slug}-${platform}-${idx++}`,
      source,
      host: meta.slug,
      hostLabel: meta.label,
      tier: meta.tier,
      platform,
      label: variant !== 'Main Download' ? `${meta.label} (${variant})` : meta.label,
      variant,
      splitGroup,
      splitPart,
      token,
      release: decoded?.r,
      gamePostId: decoded?.g,
    });
  });

  return mirrors;
}

const GENERIC_EXTRA_LABELS = new Set([
  'fileknot',
  'transfaze',
  'mediafire',
  'gofile',
  'pixeldrain',
  'mega',
  'anonzip',
  'buzzheavier',
  'datanodes',
  'vikingfile',
  'workupload',
  'uploadhaven',
  'akirabox',
  'catbox',
  'mixdrop',
  'mxdrop',
  'google drive',
  'gdrive',
  'drive',
  'here',
  'mirror',
  'download',
  'link',
  'click here',
  'learn how',
  'read more',
  'more info',
]);

function extractReadableArticleTitleFromUrl(href: string): string | null {
  try {
    const u = new URL(href);
    const segments = u.pathname.split('/').filter(Boolean);
    const slug = segments[segments.length - 1];
    if (!slug || /^\d+$/.test(slug) || slug.length < 5) return null;
    const words = decodeURIComponent(slug)
      .replace(/\.html?$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    if (!words) return null;
    return words.charAt(0).toUpperCase() + words.slice(1);
  } catch {
    return null;
  }
}

function classifyExtraCategory(
  displayLabel: string,
  rawText: string,
  href: string,
  hostname: string,
  parentHeading: string
): ExtraLink['category'] {
  const hostLower = hostname.toLowerCase();
  const urlPath = (() => {
    try {
      return decodeURIComponent(new URL(href).pathname);
    } catch {
      return href;
    }
  })();

  if (
    hostLower === 'lzmods.com' ||
    hostLower === 'savelocation.net' ||
    hostLower === 'rentry.org' ||
    /\/how-to-/i.test(urlPath)
  ) {
    return 'guide';
  }

  const itemSignal = `${displayLabel} ${rawText} ${urlPath}`;

  if (
    /\.(?:rpy|rpa|rpyc)(?:\?|$|\b)/i.test(itemSignal) ||
    /\b(?:mod|mods|modded|patch|patcher|cheat|cheats|trainer|unlocker|uncensor|decensor|sound[s_-]*patch|voice[s_-]*patch|portrait)\b/i.test(
      itemSignal
    )
  ) {
    return 'mod';
  }

  if (/\b(?:saves?|savegame|savefile|persistent)\b/i.test(itemSignal)) {
    return 'save';
  }

  if (
    /\b(?:walkthrough|guide|roadmap|flowchart|ending[s]?)\b/i.test(itemSignal) ||
    /\.(?:pdf|txt|rtf|md|docx?)(?:\?|$|\b)/i.test(itemSignal)
  ) {
    return 'walkthrough';
  }

  if (/save/i.test(parentHeading)) return 'save';
  if (/mod|patch|cheat/i.test(parentHeading)) return 'mod';
  if (/walkthrough|guide/i.test(parentHeading)) return 'walkthrough';
  return 'other';
}

function extractReadableFilenameFromUrl(href: string): string | null {
  try {
    const u = new URL(href);
    const segments = u.pathname.split('/').filter(Boolean);
    if (segments.length === 0) return null;

    let candidate = segments[segments.length - 1];
    if (candidate.toLowerCase() === 'file' && segments.length >= 2) {
      candidate = segments[segments.length - 2];
    }

    if (!/\.[a-z0-9]{2,5}$/i.test(candidate) && candidate.length <= 16 && !/[-_ ]/.test(candidate)) {
      return null;
    }

    let decoded = candidate;
    for (let i = 0; i < 2; i++) {
      try {
        const next = decodeURIComponent(decoded);
        if (next === decoded) break;
        decoded = next;
      } catch {
        break;
      }
    }

    const cleaned = decoded
      .replace(/\.html$/i, '')
      .replace(/_+/g, ' ')
      .replace(/\s+-\s+/g, ' — ')
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned.length >= 3 ? cleaned : null;
  } catch {
    return null;
  }
}

function deriveExtraDisplayLabel(
  $a: cheerio.Cheerio<any>,
  rawText: string,
  href: string,
  parentHeading: string,
  hostname: string
): string {
  const norm = rawText.toLowerCase().replace(/[^a-z0-9 ]+/g, '').trim();
  const hostBase = hostname.split('.')[0].toLowerCase();
  const isGeneric =
    !norm ||
    GENERIC_EXTRA_LABELS.has(norm) ||
    norm === hostBase ||
    norm.startsWith(`${hostBase} `) ||
    /^mirror\s*\d*$/i.test(norm) ||
    /^link\s*\d*$/i.test(norm);

  if (!isGeneric && rawText.length >= 4) {
    return rawText;
  }

  const fromUrl = extractReadableFilenameFromUrl(href);
  if (fromUrl) return fromUrl;

  if (/lzmods\.com|savelocation\.net|rentry\.org/i.test(hostname)) {
    const articleTitle = extractReadableArticleTitleFromUrl(href);
    if (articleTitle) return articleTitle;
  }

  const container = $a.closest('li, p, div');
  if (container.length) {
    const clone = container.clone();
    clone.find('a').remove();
    const ctxText = cleanText(clone.text())
      .replace(/[:\-–—|•]+$/g, '')
      .replace(/\b(download|from|mirror|link|click)\b\s*$/gi, '')
      .trim();
    if (ctxText.length >= 4 && ctxText.length <= 72 && !GENERIC_EXTRA_LABELS.has(ctxText.toLowerCase())) {
      return ctxText;
    }
  }

  if (parentHeading && !GENERIC_EXTRA_LABELS.has(parentHeading.toLowerCase())) {
    return parentHeading;
  }
  return rawText || hostname;
}

function sanitizeChangelogHtml($el: cheerio.Cheerio<any>): string | undefined {
  if (!$el.length) return undefined;
  const $ = cheerio.load($el.html() || '');
  $('script, style, ins, iframe, object, embed, form, input, meta, link').remove();
  $('*').each((_, node) => {
    const attribs = (node as any).attribs || {};
    for (const attrName of Object.keys(attribs)) {
      const lower = attrName.toLowerCase();
      const val = String(attribs[attrName] || '').trim();
      if (lower.startsWith('on') || lower === 'style' || lower === 'srcdoc') {
        $(node).removeAttr(attrName);
      } else if ((lower === 'href' || lower === 'src') && /^(?:javascript|vbscript|data):/i.test(val)) {
        $(node).removeAttr(attrName);
      }
    }
  });
  const cleaned = $.html().trim();
  return cleaned || undefined;
}

export function parseGameDetailHtml(html: string, slug: string, url: string): GameDetail {
  const $ = cheerio.load(html);
  const rsc = extractNextFlightPayload(html);

  let postId = 0;
  const rscIdM = rsc.match(/"gameId":(\d+)/);
  if (rscIdM) postId = parseInt(rscIdM[1], 10);
  if (!postId) {
    const bodyClass = $('body').attr('class') || '';
    const bodyIdM = bodyClass.match(/postid-(\d+)/);
    if (bodyIdM) postId = parseInt(bodyIdM[1], 10);
  }

  // Parse <dl> definition pairs from "Game details"
  const dlMap = new Map<string, string>();
  $('dl').each((_, dl) => {
    $(dl)
      .find('dt')
      .each((__, dt) => {
        const key = cleanText($(dt).text()).toLowerCase();
        const dd = $(dt).next('dd');
        if (key && dd.length) {
          dlMap.set(key, cleanText(dd.text()));
        }
      });
  });

  const $h1 = $('[data-area="head"] h1, h1').first();
  const rawHeading = cleanText($h1.text());
  const ogTitle = $('meta[property="og:title"]').attr('content') || '';
  const titleFromH1 = cleanText($h1.clone().find('span').remove().end().text())
    .replace(/\s*\[(?:Ongoing|Finished|Abandoned|Onhold|Demo)\]\s*/i, ' ')
    .replace(/\s*-\s*Version:.*$/i, '')
    .trim();
  const title =
    titleFromH1 ||
    ogTitle.replace(/^\[[^\]]+\]\s*/, '').replace(/\s*-\s*Version:.*$/i, '').trim() ||
    slug;

  const coverUrl = resolveLewdZoneUrl(
    $('meta[property="og:image:url"]').attr('content') ||
      $('meta[property="og:image"]').attr('content') ||
      $('img[alt*="game cover" i], [data-area="media"] img').first().attr('src') ||
      ''
  );

  const screenshots: string[] = [];
  $('#screenshots img').each((_, img) => {
    const src = resolveLewdZoneUrl($(img).attr('src') || $(img).attr('data-src') || '');
    if (src && !screenshots.includes(src)) screenshots.push(src);
  });
  if (screenshots.length === 0) {
    $('.gallery .gallery-item a[href]').each((_, a) => {
      const href = resolveLewdZoneUrl($(a).attr('href') || '');
      if (href && /\.(?:jpg|jpeg|png|webp|gif)(?:\?|$)/i.test(href) && !screenshots.includes(href)) {
        screenshots.push(href);
      }
    });
  }

  // Rating
  let ratingAvg = 0;
  let ratingVotes = 0;
  const $reviewLink = $('[data-area="head"] a[href="#reviews"]').first();
  if ($reviewLink.length) {
    const titleAttr = $reviewLink.attr('title') || '';
    const m = titleAttr.match(/Rated\s+([\d.]+)\s+out\s+of\s+5\s+by\s+([\d,]+)/i);
    if (m) {
      ratingAvg = parseFloat(m[1]) || 0;
      ratingVotes = parseInt(m[2].replace(/,/g, ''), 10) || 0;
    } else {
      const txt = cleanText($reviewLink.text());
      const tm = txt.match(/([\d.]+)\s*\(([\d,]+)\)/);
      if (tm) {
        ratingAvg = parseFloat(tm[1]) || 0;
        ratingVotes = parseInt(tm[2].replace(/,/g, ''), 10) || 0;
      }
    }
  }
  if (!ratingVotes && dlMap.has('rating')) {
    const rm = (dlMap.get('rating') || '').match(/([\d.]+)\s*\/\s*5\s*\(([\d,]+)\)/);
    if (rm) {
      ratingAvg = parseFloat(rm[1]) || 0;
      ratingVotes = parseInt(rm[2].replace(/,/g, ''), 10) || 0;
    }
  }

  const $headDev = $('[data-area="head"] a[href*="/developer/"]').first();
  const developer =
    cleanText($headDev.text()) || dlMap.get('developer') || 'Unknown';
  const developerUrl =
    $('[data-area="head"] a[aria-label*="support the developer" i]').first().attr('href') ||
    $('[data-area="head"] a[target="_blank"][rel*="noopener"]').first().attr('href') ||
    undefined;

  const releaseDate = dlMap.get('released') || '';
  const gameSize = dlMap.get('size') || '';
  const censorship = dlMap.get('censorship') || '';
  const engine = dlMap.get('engine') || '';
  const views = dlMap.get('views') || '';

  let version = (dlMap.get('version') || '').replace(/^v\.?\s*/i, '');
  let state = capitalizeState(dlMap.get('state') || '');

  if (!version || !state) {
    $('[data-area="head"] .lz-pill').each((_, pill) => {
      const txt = cleanText($(pill).text());
      if (/^Version:/i.test(txt) && !version) {
        version = txt.replace(/^Version:\s*/i, '').replace(/^v\.?\s*/i, '');
      } else if (/^(Ongoing|Finished|Completed|Abandoned|Onhold|On hold|Demo)$/i.test(txt) && !state) {
        state = capitalizeState(txt);
      }
    });
  }

  // Tags
  const tags: TagItem[] = [];
  const seenTags = new Set<string>();
  $('main a[href*="/game-genre/"]').each((_, a) => {
    const $a = $(a);
    const tHref = $a.attr('href') || '';
    const m = tHref.match(/\/game-genre\/([^/?#]+)\/?/i);
    const label = extractCleanTagLabel($a);
    if (m && label && !seenTags.has(m[1])) {
      seenTags.add(m[1]);
      tags.push({ slug: m[1], label });
    }
  });

  // Synopsis, install notes, system requirements
  let synopsis = '';
  const aboutParas: string[] = [];
  $('#about .prose-game p').each((_, p) => {
    const t = cleanText($(p).text());
    if (t && !/consider supporting|report dead links/i.test(t)) aboutParas.push(t);
  });
  if (aboutParas.length > 0) synopsis = aboutParas.join('\n\n');
  if (!synopsis) {
    synopsis = cleanText($('#about .prose-game').text()) || $('meta[name="description"]').attr('content') || '';
  }

  let installNotes: string | undefined;
  const $install = $('#install');
  if ($install.length) {
    const $installBody = $install.find('.prose-game').first();
    const text = cleanText(($installBody.length ? $installBody : $install.clone().find('h2,h3,h4').remove().end()).text());
    if (text) installNotes = text;
  }

  let systemRequirements: string | undefined;
  $('h2, h3').each((_, h) => {
    if (/System requirements/i.test($(h).text())) {
      const $box = $(h).parent();
      const text = cleanText($box.clone().find('h2,h3,h4').remove().end().text());
      if (text) systemRequirements = text;
    }
  });

  // Changelog
  let changelogHtml: string | undefined;
  const $updatesCard = $('#updates .rounded-xl, #updates').first();
  if ($updatesCard.length) {
    const $clone = $updatesCard.clone();
    $clone.find('h2').first().remove();
    $clone.find('a[href="#changelog"]').remove();
    changelogHtml = sanitizeChangelogHtml($clone);
  }

  // Mirrors from RSC (all platforms) + DOM fallback
  let mirrors = parseMirrorsFromRsc(rsc);
  if (mirrors.length === 0) {
    mirrors = parseMirrorsFromDownloadsDom($);
  }

  // Locked community mirrors indicator when unauthenticated
  let lockedMirrorsCount: number | undefined;
  let lockedMirrorsSummary: string | undefined;
  const $moreBtn = $('#downloads .lz-more').first();
  if ($moreBtn.length) {
    const moreText = cleanText($moreBtn.text());
    const cm = moreText.match(/(\d+)\s+more\s+links?\s+on\s+other\s+hosts/i);
    if (cm) lockedMirrorsCount = parseInt(cm[1], 10);
    const spans = $moreBtn.find('span.block.truncate').first();
    if (spans.length) lockedMirrorsSummary = cleanText(spans.text());
  }

  // Versions list
  const versionsRaw = extractBalancedJson(rsc, '"versions":[') as GameVersionEntry[] | null;
  const versions: GameVersionEntry[] = [];
  if (Array.isArray(versionsRaw)) {
    for (const v of versionsRaw) {
      if (v?.label && v?.href) {
        versions.push({
          id: v.id,
          label: cleanText(v.label),
          date: cleanText(v.date || ''),
          href: resolveLewdZoneUrl(v.href),
          latest: Boolean(v.latest),
        });
      }
    }
  } else {
    $('#downloads .lz-vers a.lz-ver').each((_, a) => {
      const $a = $(a);
      const href = resolveLewdZoneUrl($a.attr('href') || '');
      const label = cleanText($a.find('.lz-ver__name').clone().find('.lz-badge').remove().end().text());
      const date = cleanText($a.find('.lz-ver__date').text());
      if (label && href) {
        versions.push({ label, date, href, latest: $a.find('.lz-badge').length > 0 });
      }
    });
  }

  // Walkthroughs, guides, mods, saves, web play URLs
  const webPlayUrls: { label: string; url: string }[] = [];
  const extras: ExtraLink[] = [];
  const seenExtras = new Set<string>();

  $('#walkthrough a[href], #about a[href], #install a[href], #downloads a[href]').each((_, a) => {
    const $a = $(a);
    if ($a.hasClass('lz-dl') || $a.hasClass('lz-ver')) return;
    const rawHref = ($a.attr('href') || '').trim();
    if (!rawHref || !rawHref.startsWith('http')) return;
    if (
      rawHref.includes('lewdzone.com') ||
      rawHref.includes('gamex.to') ||
      rawHref.includes('discord.gg') ||
      rawHref.includes('discord.com/invite') ||
      rawHref.includes('patreon.com') ||
      /how-to-whitelist|adblock/i.test(rawHref)
    ) {
      return;
    }
    if (seenExtras.has(rawHref)) return;

    const text = cleanText($a.text());
    let hostname = '';
    try {
      hostname = new URL(rawHref).hostname.replace(/^www\./, '');
    } catch {
      return;
    }

    if (/^online$/i.test(text) || /itch\.io|newgrounds\.com/i.test(hostname)) {
      seenExtras.add(rawHref);
      webPlayUrls.push({ label: text || hostname, url: rawHref });
      return;
    }

    const parentSection = $a.closest('details, section');
    const parentHeading = cleanText(parentSection.find('summary, h2, h3, h4').first().text());
    if (
      parentSection.attr('id') === 'walkthrough' ||
      /walkthrough|guide|save|mod|patch|cheat/i.test(`${parentHeading} ${text} ${rawHref}`)
    ) {
      seenExtras.add(rawHref);
      const displayLabel = deriveExtraDisplayLabel($a, text, rawHref, parentHeading, hostname);
      const category = classifyExtraCategory(displayLabel, text, rawHref, hostname, parentHeading);
      extras.push({
        label: displayLabel,
        host: hostname,
        url: rawHref,
        category,
      });
    }
  });

  // Related games ("More from ..." and "Similar games")
  const relatedGames: GameSummary[] = [];
  const seenRelated = new Set<string>([slug]);
  $('h2').each((_, h) => {
    const heading = cleanText($(h).text());
    if (!/Similar games|More from/i.test(heading)) return;
    $(h)
      .parent()
      .find('ul li a[href*="/game/"]')
      .each((__, a) => {
        const $a = $(a);
        const href = $a.attr('href') || '';
        const relSlug = slugFromUrl(href);
        if (!relSlug || seenRelated.has(relSlug)) return;
        seenRelated.add(relSlug);
        const cover = resolveLewdZoneUrl($a.find('img').first().attr('src') || '');
        const relTitle =
          cleanText($a.find('p').first().text()) ||
          cleanText($a.find('span.font-medium').first().text()) ||
          relSlug;
        const relState = capitalizeState($a.find('.gst').first().attr('title') || '');
        const relVer = cleanText($a.find('.gst span').last().text()).replace(/^v\.?\s*/i, '');
        relatedGames.push({
          slug: relSlug,
          url: resolveLewdZoneUrl(href),
          title: relTitle,
          version: relVer,
          developer: '',
          excerpt: '',
          coverUrl: cover,
          previewImages: cover ? [cover] : [],
          imageCount: cover ? 1 : 0,
          state: relState,
          engine: '',
          platforms: [],
          tags: [],
        });
      });
  });

  const requestUpdateUrl = resolveLewdZoneUrl(
    $('a[href*="/requests/new/"]').first().attr('href') || undefined
  ) || undefined;
  const reportBrokenUrl =
    resolveLewdZoneUrl($('a[href*="/forum/new/"]').first().attr('href') || undefined) ||
    requestUpdateUrl;

  return {
    postId,
    slug,
    url,
    title,
    rawHeading,
    coverUrl,
    screenshots,
    developer,
    developerUrl,
    releaseDate,
    gameSize,
    expectedSizeBytes: parseHumanSizeToBytes(gameSize),
    censorship,
    engine,
    version,
    state,
    views,
    rating: {
      average: ratingAvg,
      votes: ratingVotes,
    },
    tags,
    synopsis,
    installNotes,
    systemRequirements,
    changelogHtml,
    mirrors,
    lockedMirrorsCount,
    lockedMirrorsSummary,
    versions: versions.length > 0 ? versions : undefined,
    extras,
    webPlayUrls,
    relatedGames: normalizeGameSummaries(relatedGames),
    reportBrokenUrl,
    requestUpdateUrl,
  };
}

export function parseCatalogTagsHtml(html: string): TagItem[] {
  const $ = cheerio.load(html);
  const seen = new Set<string>();
  const tags: TagItem[] = [];

  $('a[href*="/game-genre/"]').each((_, a) => {
    const $a = $(a);
    const href = $a.attr('href') || '';
    const m = href.match(/\/game-genre\/([^/?#]+)\/?/i);
    if (!m) return;
    const slug = m[1].trim();
    if (!slug || seen.has(slug)) return;
    const label = extractCleanTagLabel($a) || slug;
    seen.add(slug);
    tags.push({ slug, label });
  });

  if (tags.length === 0) {
    $('input[name="tags[]"]').each((_, input) => {
      const slug = ($(input).attr('value') || '').trim();
      if (!slug || seen.has(slug)) return;
      const label = cleanText($(input).parent().text()) || slug;
      seen.add(slug);
      tags.push({ slug, label });
    });
  }

  tags.sort((a, b) => a.label.localeCompare(b.label));
  return tags;
}
