import fs from 'fs';
import path from 'path';
import type { CatalogQuery, CatalogResult, GameDetail, HomeData, TagItem } from '../../shared/types';
import { CURATED_TAGS } from '../../shared/tags';
import {
  buildCatalogUrl,
  LEWDZONE_BASE_URL,
  parseCatalogHtml,
  parseCatalogTagsHtml,
  parseGameDetailHtml,
  parseHomeFeaturedHtml,
  parseSiteDiscordUrl,
} from '../../shared/lewdzoneParser';
import { getStandardAppDirs } from './store';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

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
  clear(): void {
    this.map.clear();
  }
}

const cache = new TtlCache();

async function fetchHtml(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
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

  const [homeHtml, popCatalog, recentCatalog, newCatalog] = await Promise.all([
    fetchHtml(`${LEWDZONE_BASE_URL}/`),
    getCatalog({ sort: 'Popularity', page: 1 }),
    getCatalog({ sort: 'Last Update', page: 1 }),
    getCatalog({ sort: 'New to Old', page: 1 }),
  ]);

  const data: HomeData = {
    featured: parseHomeFeaturedHtml(homeHtml, popCatalog.games),
    popular: popCatalog.games.slice(0, 12),
    recentlyUpdated: recentCatalog.games.slice(0, 12),
    newGames: newCatalog.games.slice(0, 12),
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

export async function getGameDetail(slug: string, forceRefresh = false): Promise<GameDetail> {
  const key = `game:${slug}`;
  if (!forceRefresh) {
    const hit = cache.get<GameDetail>(key);
    if (hit) return hit;
  }

  const url = `${LEWDZONE_BASE_URL}/game/${encodeURIComponent(slug)}/`;
  const html = await fetchHtml(url);
  const detail = parseGameDetailHtml(html, slug, url);
  cache.set(key, detail, 10 * 60 * 1000);
  return detail;
}

export function clearStoreCache(): void {
  cache.clear();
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
    const html = await fetchHtml(`${LEWDZONE_BASE_URL}/games/`);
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
