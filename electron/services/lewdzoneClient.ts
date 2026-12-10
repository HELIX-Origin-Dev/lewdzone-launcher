import fs from 'fs';
import path from 'path';
import type {
  CatalogQuery,
  CatalogResult,
  GameCommentItem,
  GameDetail,
  GameStatsSummary,
  HomeData,
  QuickSearchItem,
  TagItem,
} from '../../shared/types';
import { CURATED_TAGS } from '../../shared/tags';
import {
  buildCatalogUrl,
  LEWDZONE_BASE_URL,
  mergeMirrorLists,
  parseCatalogHtml,
  parseCatalogTagsHtml,
  parseGameDetailHtml,
  parseHomeFeaturedHtml,
  parseHomeRailsHtml,
  parsePlatformsPayload,
  parseSiteDiscordUrl,
  resolveLewdZoneUrl,
} from '../../shared/lewdzoneParser';
import { USER_AGENT } from './httpUtils';
import { getStandardAppDirs } from './store';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

class TtlCache {
  private map = new Map<string, CacheEntry<unknown>>();
  get<T>(key: string): T | null {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.map.delete(key);
      return null;
    }
    return entry.data as T;
  }
  set<T>(key: string, data: T, ttlMs: number): void {
    this.map.set(key, { data, expiresAt: Date.now() + ttlMs });
  }
  delete(key: string): void {
    this.map.delete(key);
  }
  clear(): void {
    this.map.clear();
  }
}

const cache = new TtlCache();

function isElectronRuntime(): boolean {
  return Boolean(process.versions && (process.versions as Record<string, string | undefined>).electron);
}

async function performFetch(url: string, accept = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'): Promise<Response> {
  const headers: Record<string, string> = {
    'User-Agent': USER_AGENT,
    Accept: accept,
    'Accept-Language': 'en-US,en;q=0.9',
  };

  if (isElectronRuntime()) {
    // Lazy-require authService only inside Electron so Node CLI checks (`check::live`) never fail importing `electron`
    const { fetchWithLzSession } = require('./authService') as typeof import('./authService');
    return fetchWithLzSession(url, { headers });
  }

  return fetch(url, { headers });
}

async function fetchHtml(url: string): Promise<string> {
  const res = await performFetch(url);
  if (!res.ok) {
    throw new Error(`LewdZone returned HTTP ${res.status} for ${url}`);
  }
  return res.text();
}

export async function getHomeData(forceRefresh = false): Promise<HomeData> {
  const key = 'home';
  if (!forceRefresh) {
    const hit = cache.get<HomeData>(key);
    if (hit) return hit;
  }

  const homeHtml = await fetchHtml(`${LEWDZONE_BASE_URL}/`);
  const rails = parseHomeRailsHtml(homeHtml);

  const [popFallback, recentFallback, newFallback] = await Promise.all([
    rails.popular.length >= 6 ? Promise.resolve(null) : getCatalog({ sort: 'Popularity', page: 1 }),
    rails.recentlyUpdated.length >= 6 ? Promise.resolve(null) : getCatalog({ sort: 'Last Update', page: 1 }),
    rails.newGames.length >= 6 ? Promise.resolve(null) : getCatalog({ sort: 'New to Old', page: 1 }),
  ]);

  const popular = (rails.popular.length >= 6 ? rails.popular : popFallback?.games || []).slice(0, 12);
  const recentlyUpdated = (
    rails.recentlyUpdated.length >= 6 ? rails.recentlyUpdated : recentFallback?.games || []
  ).slice(0, 12);
  const newGames = (rails.newGames.length >= 6 ? rails.newGames : newFallback?.games || []).slice(0, 12);

  const data: HomeData = {
    featured: parseHomeFeaturedHtml(homeHtml, popular),
    popular,
    recentlyUpdated,
    newGames,
    topRated: rails.topRated.slice(0, 12),
    completed: rails.completed.slice(0, 12),
    discordUrl: parseSiteDiscordUrl(homeHtml),
  };

  cache.set(key, data, 5 * 60 * 1000);
  return data;
}

export async function getCatalog(query: CatalogQuery): Promise<CatalogResult> {
  const { page, url } = buildCatalogUrl(query);
  const cacheKey = `catalog:${url}`;
  const hit = cache.get<CatalogResult>(cacheKey);
  if (hit) return hit;

  const html = await fetchHtml(url);
  const result = parseCatalogHtml(html, page);
  cache.set(cacheKey, result, 3 * 60 * 1000);
  return result;
}

export async function getGameDetail(
  slug: string,
  forceRefresh = false,
  version?: string
): Promise<GameDetail> {
  const verKey = (version || '').trim();
  const key = `game:${slug}:${verKey || 'latest'}`;
  if (!forceRefresh) {
    const hit = cache.get<GameDetail>(key);
    if (hit) return hit;
  }

  const baseUrl = `${LEWDZONE_BASE_URL}/game/${encodeURIComponent(slug)}/`;
  const url = verKey ? `${baseUrl}?ver=${encodeURIComponent(verKey)}` : baseUrl;
  const html = await fetchHtml(url);
  let detail = parseGameDetailHtml(html, slug, url);

  // When authenticated in Electron, unlock community mirrors via /api/lz/more-hosts
  if (isElectronRuntime()) {
    try {
      const { getAuthState } = require('./authService') as typeof import('./authService');
      if (getAuthState().isAuthenticated) {
        const params = new URLSearchParams({ slug });
        if (verKey) params.set('ver', verKey);
        const mhRes = await performFetch(
          `${LEWDZONE_BASE_URL}/api/lz/more-hosts?${params.toString()}`,
          'application/json'
        );
        if (mhRes.ok) {
          const mhJson = await mhRes.json();
          const unlockedMirrors = parsePlatformsPayload(mhJson);
          if (unlockedMirrors.length > 0) {
            detail = {
              ...detail,
              mirrors: mergeMirrorLists(detail.mirrors, unlockedMirrors),
              lockedMirrorsCount: 0,
              lockedMirrorsSummary: undefined,
            };
          }
        }
      }
    } catch {
      // keep official mirrors if /api/lz/more-hosts is temporarily unavailable
    }
  }

  cache.set(key, detail, 10 * 60 * 1000);
  return detail;
}

export function clearStoreCache(): void {
  cache.clear();
}

export function clearGameCommentsCache(gameId: number): void {
  cache.delete(`comments:${gameId}`);
}

export async function searchQuick(query: string): Promise<QuickSearchItem[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const cacheKey = `qsearch:${q.toLowerCase()}`;
  const hit = cache.get<QuickSearchItem[]>(cacheKey);
  if (hit) return hit;

  const res = await performFetch(
    `${LEWDZONE_BASE_URL}/api/search?q=${encodeURIComponent(q)}`,
    'application/json'
  );
  if (!res.ok) return [];
  const json = (await res.json()) as {
    games?: Array<{
      id?: number;
      title?: string;
      slug?: string;
      cover?: string;
      coverThumb?: string;
      engine?: string;
      developer?: string;
    }>;
  };
  const items: QuickSearchItem[] = (json.games || [])
    .filter((g) => g?.slug && g?.title)
    .slice(0, 10)
    .map((g) => ({
      id: Number(g.id || 0),
      title: String(g.title),
      slug: String(g.slug),
      coverUrl: resolveLewdZoneUrl(g.coverThumb || g.cover || ''),
      engine: String(g.engine || ''),
      developer: String(g.developer || ''),
    }));
  cache.set(cacheKey, items, 2 * 60 * 1000);
  return items;
}

export async function getVersionNotes(slug: string, versionId: number): Promise<string> {
  if (!slug || !versionId) return '';
  const cacheKey = `vnotes:${slug}:${versionId}`;
  const hit = cache.get<string>(cacheKey);
  if (hit !== null) return hit;

  const res = await performFetch(
    `${LEWDZONE_BASE_URL}/api/lz/version-notes?slug=${encodeURIComponent(slug)}&id=${encodeURIComponent(String(versionId))}`,
    'application/json'
  );
  if (!res.ok) return '';
  const json = (await res.json()) as { html?: string };
  const rawHtml = String(json?.html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/on[a-z]+\s*=\s*(['"]).*?\1/gi, '');
  cache.set(cacheKey, rawHtml, 10 * 60 * 1000);
  return rawHtml;
}

export async function getGameStats(slug: string): Promise<GameStatsSummary | null> {
  if (!slug) return null;
  const cacheKey = `gstats:${slug}`;
  const hit = cache.get<GameStatsSummary>(cacheKey);
  if (hit) return hit;

  try {
    const res = await performFetch(
      `${LEWDZONE_BASE_URL}/api/lz/game-stats?slug=${encodeURIComponent(slug)}`,
      'application/json'
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      game?: {
        ratingAvg?: number;
        ratingCount?: number;
        viewCount?: number;
        versions?: number;
      };
      stats?: {
        downloads?: {
          total?: number;
          last30?: number;
        };
      };
    };
    const summary: GameStatsSummary = {
      ratingAvg: Number(json?.game?.ratingAvg || 0),
      ratingCount: Number(json?.game?.ratingCount || 0),
      viewCount: Number(json?.game?.viewCount || 0),
      versionsCount: Number(json?.game?.versions || 0),
      downloadsTotal: Number(json?.stats?.downloads?.total || 0),
      downloadsLast30: Number(json?.stats?.downloads?.last30 || 0),
    };
    cache.set(cacheKey, summary, 5 * 60 * 1000);
    return summary;
  } catch {
    return null;
  }
}

export async function getGameComments(
  gameId: number
): Promise<{ comments: GameCommentItem[]; totalCount: number }> {
  if (!gameId || gameId <= 0) return { comments: [], totalCount: 0 };
  const cacheKey = `comments:${gameId}`;
  const hit = cache.get<{ comments: GameCommentItem[]; totalCount: number }>(cacheKey);
  if (hit) return hit;

  try {
    const res = await performFetch(
      `${LEWDZONE_BASE_URL}/api/comments?gameId=${encodeURIComponent(String(gameId))}&limit=12`,
      'application/json'
    );
    if (!res.ok) return { comments: [], totalCount: 0 };
    const json = (await res.json()) as {
      comments?: Array<{
        id?: number;
        body?: string;
        score?: number;
        pinned?: boolean;
        createdAt?: string;
        moreReplies?: number;
        replies?: unknown[];
        user?: { username?: string; displayName?: string | null };
      }>;
      totalCount?: number;
    };
    const comments: GameCommentItem[] = (json.comments || []).map((c) => ({
      id: Number(c.id || 0),
      body: String(c.body || ''),
      score: Number(c.score || 0),
      username: String(c.user?.displayName || c.user?.username || 'Member'),
      createdAt: String(c.createdAt || ''),
      pinned: Boolean(c.pinned),
      repliesCount: Number(c.moreReplies || 0) + (Array.isArray(c.replies) ? c.replies.length : 0),
    }));
    const result = { comments, totalCount: Number(json.totalCount ?? comments.length) };
    cache.set(cacheKey, result, 3 * 60 * 1000);
    return result;
  } catch {
    return { comments: [], totalCount: 0 };
  }
}

const TAGS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function tagsCacheFile(): string {
  try {
    return path.join(getStandardAppDirs().cacheDir, 'catalog-tags.json');
  } catch {
    return '';
  }
}

export async function getDynamicCatalogTags(forceRefresh = false): Promise<TagItem[]> {
  const memKey = 'dynamic-tags';
  if (!forceRefresh) {
    const hit = cache.get<TagItem[]>(memKey);
    if (hit) return hit;

    const file = tagsCacheFile();
    if (file) {
      try {
        const raw = await fs.promises.readFile(file, 'utf8');
        const parsed = JSON.parse(raw) as {
          fetchedAt: number;
          tags: TagItem[];
        };
        if (
          Array.isArray(parsed.tags) &&
          parsed.tags.length > 0 &&
          Date.now() - parsed.fetchedAt < TAGS_CACHE_TTL_MS
        ) {
          cache.set(memKey, parsed.tags, 30 * 60 * 1000);
          return parsed.tags;
        }
      } catch {
        // ignore missing or corrupt cache
      }
    }
  }

  try {
    const html = await fetchHtml(`${LEWDZONE_BASE_URL}/game-genres/`);
    const tags = parseCatalogTagsHtml(html);

    if (tags.length > 0) {
      cache.set(memKey, tags, 30 * 60 * 1000);
      const file = tagsCacheFile();
      if (file) {
        try {
          await fs.promises.mkdir(path.dirname(file), { recursive: true });
          await fs.promises.writeFile(
            file,
            JSON.stringify({ fetchedAt: Date.now(), tags }, null, 2),
            'utf8'
          );
        } catch {
          // ignore
        }
      }
      return tags;
    }
  } catch {
    // offline fallback below
  }

  return CURATED_TAGS;
}
