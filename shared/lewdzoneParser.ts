import * as cheerio from 'cheerio';
import type {
  CatalogQuery,
  CatalogResult,
  ExtraLink,
  GameDetail,
  GameSummary,
  MirrorLink,
  MirrorPlatform,
  TagItem,
} from './types';
import { getHostMeta } from './hosts';
import { normalizeDiscordInviteUrl } from './links';
import { decodeTransferToken, extractTokenFromHref } from './transfer';

export const LEWDZONE_BASE_URL = 'https://lewdzone.com';

function slugFromUrl(url: string): string {
  const m = url.match(/\/game\/([^/?#]+)\/?/i);
  return m ? m[1] : '';
}

function cleanText(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function extractPlatforms($el: cheerio.Cheerio<any>): string[] {
  const platforms: string[] = [];
  $el.find('i').each((_, icon) => {
    const cls = ($el.find(icon).attr('class') || '').toLowerCase();
    if (cls.includes('fa-windows') && !platforms.includes('Windows')) platforms.push('Windows');
    if (cls.includes('fa-apple') && !platforms.includes('Mac')) platforms.push('Mac');
    if (cls.includes('fa-linux') && !platforms.includes('Linux')) platforms.push('Linux');
    if (cls.includes('fa-android') && !platforms.includes('Android')) platforms.push('Android');
    if ((cls.includes('fa-globe') || cls.includes('fa-html5')) && !platforms.includes('Web')) {
      platforms.push('Web');
    }
  });
  return platforms;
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

function parseCompactCard($: cheerio.CheerioAPI, el: any): GameSummary | null {
  const $card = $(el);
  const href = $card.find('a[href*="/game/"]').first().attr('href') || '';
  const slug = slugFromUrl(href);
  if (!slug) return null;

  const $img = $card.find('.img-wrap img').first();
  const coverUrl = $img.attr('src') || $img.attr('data-src') || '';
  const state = $card.find('.gameState').attr('title') || '';
  const $h4 = $card.find('h4').first();
  const engine = cleanText($h4.find('.engine').text()) || cleanText($card.find('.engine').first().text());
  const version = cleanText($h4.find('.version-tag').text()).replace(/^v\.?\s*/i, '');
  const title =
    cleanText($h4.attr('title') || '') ||
    cleanText($h4.clone().children().remove().end().text());
  const excerpt = cleanText($card.find('.content').text());
  const developer = cleanText($card.find('.developer').text());
  const platforms = extractPlatforms($card.find('.entry-platform'));

  return {
    slug,
    url: href.startsWith('http') ? href : `${LEWDZONE_BASE_URL}${href}`,
    title: title || slug,
    version,
    developer,
    excerpt,
    coverUrl,
    previewImages: coverUrl ? [coverUrl] : [],
    imageCount: coverUrl ? 1 : 0,
    state,
    engine,
    platforms,
    tags: [],
  };
}

function parseDetailedCard($: cheerio.CheerioAPI, el: any): GameSummary | null {
  const $card = $(el);
  const href = $card.find('a[href*="/game/"]').first().attr('href') || '';
  const slug = slugFromUrl(href);
  if (!slug) return null;

  const previewImages: string[] = [];
  $card.find('.img-wrap img').each((_, img) => {
    const src = $(img).attr('src') || $(img).attr('data-src') || '';
    if (src && !previewImages.includes(src)) previewImages.push(src);
  });

  const coverUrl = previewImages[0] || '';
  const imageCount = parseInt(cleanText($card.find('.imageCount').text()), 10) || previewImages.length;
  const state = $card.find('.gameState').attr('title') || '';

  const $h4 = $card.find('.detailedBody h4').first();
  const version = cleanText($h4.find('.version-tag').text()).replace(/^v\.?\s*/i, '');
  const developer = cleanText($h4.find('small').text()).replace(/^by\s+/i, '');
  const title =
    cleanText($h4.attr('title') || '') ||
    cleanText($h4.clone().children().remove().end().text());

  const excerpt = cleanText($card.find('.detailedBody .content').text());

  const tags: TagItem[] = [];
  $card.find('.taglist a[rel="tag"]').each((_, a) => {
    const tHref = $(a).attr('href') || '';
    const m = tHref.match(/\/game-genre\/([^/?#]+)\/?/i);
    const label = cleanText($(a).text());
    if (m && label) tags.push({ slug: m[1], label });
  });

  const $meta = $card.find('.post-meta');
  const engine = cleanText($meta.find('.engine').text());
  const platforms = extractPlatforms($meta.find('.entry-platform'));
  const updatedAt = cleanText($meta.find('.entry-date[title*="update" i]').text());
  const releasedAt = cleanText($meta.find('.entry-date[title*="release" i]').text());
  const views = cleanText($meta.find('.entry-view').text());

  return {
    slug,
    url: href.startsWith('http') ? href : `${LEWDZONE_BASE_URL}${href}`,
    title: title || slug,
    version,
    developer,
    excerpt,
    coverUrl,
    previewImages,
    imageCount,
    state,
    engine,
    platforms,
    tags,
    updatedAt: updatedAt || undefined,
    releasedAt: releasedAt || undefined,
    views: views || undefined,
  };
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
  '.item.games, .post-content, .entry-content, .comments, article, .related';

const DISCORD_SCOPE_SELECTORS = [
  'header a[href], nav a[href], .navbar a[href], .dropdown-menu a[href], .sub-menu a[href], .menu a[href], .site-header a[href]',
  'footer a[href], .site-footer a[href]',
  'a[href]',
];

/**
 * Extracts and validates the official LewdZone Discord invite link from site chrome
 * (navigation / More dropdown, footer, or non-game page fallback).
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
  return undefined;
}

export function parseHomeFeaturedHtml(homeHtml: string, fallbackPopular: GameSummary[]): GameSummary[] {
  const $ = cheerio.load(homeHtml);
  const featured: GameSummary[] = [];
  const seen = new Set<string>();

  $('.featured .item.games, .featured-games .item.games, .carousel .item, .swiper-slide, .item.games')
    .slice(0, 12)
    .each((_, el) => {
      const card = parseCompactCard($, el);
      if (card && !seen.has(card.slug) && featured.length < 6) {
        seen.add(card.slug);
        featured.push(card);
      }
    });

  if (featured.length < 4) {
    for (const g of fallbackPopular) {
      if (!seen.has(g.slug) && featured.length < 6) {
        seen.add(g.slug);
        featured.push(g);
      }
    }
  }

  return featured;
}

export function parseCatalogHtml(html: string, page: number): CatalogResult {
  const $ = cheerio.load(html);
  const games: GameSummary[] = [];
  const seen = new Set<string>();

  $('.item.games.detailed').each((_, el) => {
    const g = parseDetailedCard($, el);
    if (g && !seen.has(g.slug)) {
      seen.add(g.slug);
      games.push(g);
    }
  });

  if (games.length === 0) {
    $('.item.games').each((_, el) => {
      const g = parseCompactCard($, el);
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

  const title = cleanText($('h1.title').first().text()) || `Catalog — Page ${page}`;
  return { page, totalPages, title, games };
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

function parseDownloadPane(
  $: cheerio.CheerioAPI,
  paneSelector: string,
  source: 'official' | 'community'
): MirrorLink[] {
  const $pane = $(paneSelector);
  if (!$pane.length) return [];

  const mirrors: MirrorLink[] = [];
  let currentPlatform: MirrorPlatform = 'windows';
  let idx = 0;

  $pane.find('span.windows, span.mac, span.linux, span.android, span.cg, a.downloadLink').each((_, node) => {
    const $node = $(node);
    if (node.tagName.toLowerCase() === 'span') {
      const cls = $node.attr('class') || '';
      currentPlatform = normalizePlatform(cls || $node.text());
      return;
    }

    const href = ($node.attr('href') || '').trim();
    if (!href) return;

    const text = cleanText($node.text());
    const token = extractTokenFromHref(href);
    const decoded = token ? decodeTransferToken(token) : null;

    let hostSlug = (decoded?.h || '').toLowerCase();
    if (!hostSlug) {
      const clsMatch = ($node.attr('class') || '').match(/\bd-([a-z0-9_-]+)/i);
      if (clsMatch) hostSlug = clsMatch[1].toLowerCase();
    }
    if (!hostSlug) {
      try {
        hostSlug = new URL(href).hostname.replace(/^www\./, '').split('.')[0].toLowerCase();
      } catch {
        hostSlug = 'unknown';
      }
    }

    const meta = getHostMeta(hostSlug);
    const platform = decoded?.p ? normalizePlatform(decoded.p) : currentPlatform;
    const { variant, splitGroup, splitPart } = parseVariantAndSplit(text, meta.label);

    mirrors.push({
      id: `${source}-${hostSlug}-${platform}-${idx++}`,
      source,
      host: hostSlug,
      hostLabel: meta.label,
      tier: meta.tier,
      platform,
      label: text || meta.label,
      variant,
      splitGroup,
      splitPart,
      token: token || undefined,
      directUrl: token ? undefined : href,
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

export function parseGameDetailHtml(html: string, slug: string, url: string): GameDetail {
  const $ = cheerio.load(html);

  let postId = 0;
  const bodyClass = $('body').attr('class') || '';
  const bodyIdM = bodyClass.match(/postid-(\d+)/);
  if (bodyIdM) postId = parseInt(bodyIdM[1], 10);
  if (!postId) {
    const ratingName = $('input[name^="wp-postratings-"]').first().attr('name') || '';
    const rm = ratingName.match(/wp-postratings-(\d+)/);
    if (rm) postId = parseInt(rm[1], 10);
  }

  const rawHeading = cleanText($('h1').first().text());
  const ogTitle = $('meta[property="og:title"]').attr('content') || '';
  const title =
    rawHeading
      .replace(/\s*\[(?:Ongoing|Finished|Abandoned|Onhold|Demo)\]\s*/i, ' ')
      .replace(/\s*-\s*Version:.*$/i, '')
      .trim() ||
    ogTitle.replace(/^\[[^\]]+\]\s*/, '').replace(/\s*-\s*Version:.*$/i, '').trim() ||
    slug;

  const coverUrl =
    $('meta[property="og:image:url"]').attr('content') ||
    $('meta[property="og:image"]').attr('content') ||
    $('.wp-post-image').first().attr('src') ||
    '';

  const screenshots: string[] = [];
  $('.gallery .gallery-item a[href], .lz-pick__gallery a[href]').each((_, a) => {
    const href = $(a).attr('href') || '';
    if (href && /\.(?:jpg|jpeg|png|webp|gif)(?:\?|$)/i.test(href) && !screenshots.includes(href)) {
      screenshots.push(href);
    }
  });

  const ratingText =
    cleanText($('.wp-postratings, .post-ratings, [id^="post-ratings-"]').first().text()) ||
    cleanText($('.info-group').parent().text());
  const votesM = ratingText.match(/([\d,]+)\s*votes/i) || html.match(/<strong>([\d,]+)<\/strong>\s*votes/i);
  const avgM =
    ratingText.match(/average:\s*([\d.]+)\s*out\s*of\s*5/i) ||
    html.match(/average:\s*<strong>([\d.]+)<\/strong>\s*out\s*of\s*5/i);
  const rating = {
    votes: votesM ? parseInt(votesM[1].replace(/,/g, ''), 10) : 0,
    average: avgM ? parseFloat(avgM[1]) : 0,
  };

  let developer = 'Unknown';
  let developerUrl: string | undefined;
  let releaseDate = '';
  let gameSize = '';
  let censorship = '';
  let engine = '';
  let version = '';
  let state = '';
  let views = '';

  const $devP = $('.info-group p.dev').first();
  if ($devP.length) {
    const $devLink = $devP.find('a').first();
    if ($devLink.length) {
      developer = cleanText($devLink.text());
      developerUrl = $devLink.attr('href') || undefined;
    } else {
      developer = cleanText($devP.find('strong').text()).replace(/^Developer:\s*/i, '');
    }
  }

  $('.info-group p').each((_, p) => {
    const txt = cleanText($(p).text());
    if (/^Release Date:/i.test(txt)) releaseDate = txt.replace(/^Release Date:\s*/i, '');
    else if (/^Game Size:/i.test(txt)) gameSize = txt.replace(/^Game Size:\s*/i, '');
    else if (/^Censorship:/i.test(txt)) censorship = txt.replace(/^Censorship:\s*/i, '');
    else if (/^Game Engine:/i.test(txt)) engine = txt.replace(/^Game Engine:\s*/i, '');
    else if (/^Current Game Version:/i.test(txt)) {
      const val = txt.replace(/^Current Game Version:\s*/i, '');
      const stM = val.match(/\((Ongoing|Finished|Abandoned|Onhold|Demo)\)/i);
      if (stM) {
        state = stM[1];
        version = val.replace(stM[0], '').trim();
      } else {
        version = val;
      }
    } else if (/Total Views:/i.test(txt)) {
      views = txt.replace(/^Total Views:\s*/i, '');
    }
  });

  if (!state) {
    const stH = rawHeading.match(/\[(Ongoing|Finished|Abandoned|Onhold|Demo)\]/i);
    if (stH) state = stH[1];
  }

  const tags: TagItem[] = [];
  const seenTags = new Set<string>();
  $('.taglist a[rel="tag"]').each((_, a) => {
    const href = $(a).attr('href') || '';
    const m = href.match(/\/game-genre\/([^/?#]+)\/?/i);
    const label = cleanText($(a).text());
    if (m && label && !seenTags.has(m[1])) {
      seenTags.add(m[1]);
      tags.push({ slug: m[1], label });
    }
  });

  let synopsis = '';
  let installNotes: string | undefined;
  let systemRequirements: string | undefined;

  $('.content-block').each((_, block) => {
    const $b = $(block);
    const heading = cleanText($b.find('h2, h3, h4').first().text());
    if (/Game Informations?/i.test(heading)) {
      const paras: string[] = [];
      $b.find('p').each((__, p) => {
        const t = cleanText($(p).text());
        if (t && !/consider supporting|report dead links/i.test(t)) paras.push(t);
      });
      if (paras.length) synopsis = paras.join('\n\n');
    } else if (/How to install/i.test(heading)) {
      installNotes = cleanText($b.clone().find('h2,h3,h4').remove().end().text());
    } else if (/System Requirements/i.test(heading)) {
      systemRequirements = cleanText($b.clone().find('h2,h3,h4').remove().end().text());
    }
  });

  if (!synopsis) {
    synopsis = $('meta[name="description"]').attr('content') || '';
  }

  const $changelog = $('.content-block.Changelog').first();
  let changelogHtml: string | undefined;
  if ($changelog.length) {
    const $clone = $changelog.clone();
    $clone.find('h3, h2, script, style, ins, iframe, object, embed, form, input, meta, link').remove();
    $clone.find('*').each((_, node) => {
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
    const cleaned = $clone.html()?.trim();
    if (cleaned) changelogHtml = cleaned;
  }

  const officialMirrors = parseDownloadPane($, '#server-tab-pane', 'official');
  const communityMirrors = parseDownloadPane($, '#alt-tab-pane', 'community');
  const mirrors: MirrorLink[] = [...officialMirrors, ...communityMirrors];

  const webPlayUrls: { label: string; url: string }[] = [];
  const extras: ExtraLink[] = [];
  const seenExtras = new Set<string>();

  $('.download-tabs a[href], .content-block a[href]').each((_, a) => {
    const $a = $(a);
    if ($a.hasClass('downloadLink')) return;
    const href = ($a.attr('href') || '').trim();
    if (!href || !href.startsWith('http')) return;
    if (
      href.includes('lewdzone.com') ||
      href.includes('discord.gg') ||
      href.includes('patreon.com') ||
      /how-to-whitelist|adblock/i.test(href)
    ) {
      return;
    }
    if (seenExtras.has(href)) return;

    const text = cleanText($a.text());
    let hostname = '';
    try {
      hostname = new URL(href).hostname.replace(/^www\./, '');
    } catch {
      return;
    }

    if (/^online$/i.test(text) || /itch\.io|newgrounds\.com/i.test(hostname)) {
      seenExtras.add(href);
      webPlayUrls.push({ label: text || hostname, url: href });
      return;
    }

    const parentText = cleanText($a.closest('.content-block').find('h2,h3,h4').first().text());
    if (/walkthrough|guide|save|mod|patch|cheat/i.test(`${parentText} ${text} ${href}`)) {
      seenExtras.add(href);
      const displayLabel = deriveExtraDisplayLabel($a, text, href, parentText, hostname);
      const category = classifyExtraCategory(displayLabel, text, href, hostname, parentText);
      extras.push({
        label: displayLabel,
        host: hostname,
        url: href,
        category,
      });
    }
  });

  const relatedGames: GameSummary[] = [];
  $('#related .item.games').each((_, el) => {
    const g = parseCompactCard($, el);
    if (g && g.slug !== slug) relatedGames.push(g);
  });

  const reportBrokenUrl = $('a[href*="forum.lewdzone.com/new-topic"]').first().attr('href') || undefined;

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
    rating,
    tags,
    synopsis,
    installNotes,
    systemRequirements,
    changelogHtml,
    mirrors,
    extras,
    webPlayUrls,
    relatedGames,
    reportBrokenUrl,
  };
}

export function parseCatalogTagsHtml(html: string): TagItem[] {
  const $ = cheerio.load(html);
  const seen = new Set<string>();
  const tags: TagItem[] = [];

  $('input[name="tags[]"]').each((_, input) => {
    const slug = ($(input).attr('value') || '').trim();
    if (!slug || seen.has(slug)) return;
    const label = cleanText($(input).parent().text()) || slug;
    seen.add(slug);
    tags.push({ slug, label });
  });

  tags.sort((a, b) => a.label.localeCompare(b.label));
  return tags;
}
