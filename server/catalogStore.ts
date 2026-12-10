import fs from 'fs/promises';
import { constants as fsConstants } from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import axios from 'axios';
import https from 'https';

const httpsAgent = new https.Agent({ rejectUnauthorized: false, keepAlive: true });

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes for misc proxy calls
const HOST_503_COOLDOWN_MS = 20 * 1000; // 20 seconds cooldown after repeated 503/429
const DEFAULT_SYNC_INTERVAL_MIN = Math.max(5, parseInt(process.env.CATALOG_SYNC_INTERVAL_MIN || '30', 10) || 30);
const SYNC_INTERVAL_MS = DEFAULT_SYNC_INTERVAL_MIN * 60 * 1000;
const MAX_IN_MEMORY_CATALOGS = 3;

const SELF_APP_HOSTS = ['4ksjpun-lbff.hf.space', '60fpssj-60fps10.hf.space', 'lb-skip.vercel.app', 'sj.4kott.online'];
export const isSelfAppHost = (urlStr: string, reqHostHeader?: string): boolean => {
  const lower = String(urlStr || '').toLowerCase();
  if (SELF_APP_HOSTS.some((h) => lower.includes(h))) return true;
  if (reqHostHeader) {
    const cleanReqHost = reqHostHeader.split(':')[0].trim().toLowerCase();
    if (cleanReqHost && cleanReqHost !== 'localhost' && cleanReqHost !== '127.0.0.1' && cleanReqHost !== '4kott.online') {
      try {
        const parsedHost = new URL(lower.startsWith('http') ? lower : `https://${lower}`).hostname.toLowerCase();
        if (parsedHost === cleanReqHost) return true;
      } catch {
        if (lower === cleanReqHost || lower.includes(`//${cleanReqHost}`)) return true;
      }
    }
  }
  return false;
};

const rawEnvHost = (process.env.IPTV_HOST || '').trim();
export const MASTER_CATALOG_HOST = (rawEnvHost && !isSelfAppHost(rawEnvHost) ? rawEnvHost : 'https://4kott.online')
  .replace(/\/$/, '')
  .replace(/:8443(?=[\/?#]|$)/g, '');
export const MASTER_CATALOG_USER = (process.env.IPTV_USER || 'webplayer44').trim();
export const MASTER_CATALOG_PASS = (process.env.IPTV_PASS || '62246624').trim();

export interface XtreamProfile {
  catalogId: string;
  origin: string;
  baseUrl: string; // e.g. https://4kott.online/player_api.php
  username: string;
  password: string;
  lastUsedAt: number;
}

export interface CatalogMeta {
  catalogId: string;
  origin: string;
  baseUrl: string;
  username: string;
  password?: string;
  lastSyncAt: number;
  lastSuccessAt: number;
  lastAttemptAt: number;
  totalMovies: number;
  totalSeries: number;
  totalLive: number;
  lastError?: string | null;
}

export interface StrippedLibraryItem {
  stream_id: string | number;
  name: string;
  category_id: string | number;
  added: number;
  stream_type: 'movie' | 'series';
}

export interface LibraryIndexPayload {
  movies: StrippedLibraryItem[];
  series: StrippedLibraryItem[];
  totalMovies: number;
  totalSeries: number;
  syncedAt: number;
}

interface CatalogCategories {
  vodCategories: any[];
  seriesCategories: any[];
  liveCategories: any[];
}

interface CatalogMemoryEntry {
  catalogId: string;
  meta: CatalogMeta;
  categories: CatalogCategories;
  vodSorted: any[];
  vodByCategory: Map<string, any[]>;
  seriesSorted: any[];
  seriesByCategory: Map<string, any[]>;
  liveAll: any[];
  liveByCategory: Map<string, any[]>;
  libraryIndex: LibraryIndexPayload;
  lastAccessedAt: number;
}

// Shared transient proxy cache & deduplication
export const proxyGenericCache = new Map<string, { data: any; expiry: number }>();
const inFlightUpstreamRequests = new Map<string, Promise<any>>();
const upstreamHostCooldownUntil = new Map<string, number>();

// Persistent catalog store state
let resolvedCacheDir: string | null = null;
const registeredProfiles = new Map<string, XtreamProfile>();
const memoryCatalogs = new Map<string, CatalogMemoryEntry>();
const activeSyncPromises = new Map<string, Promise<CatalogMemoryEntry | null>>();
let backgroundSyncTimer: NodeJS.Timeout | null = null;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const buildCanonicalUpstreamKey = (rawUrl: string, extraParams?: Record<string, any>): string => {
  try {
    const parsed = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
    if (extraParams) {
      for (const [k, v] of Object.entries(extraParams)) {
        if (v !== undefined && v !== null && !parsed.searchParams.has(k)) {
          parsed.searchParams.set(k, String(v));
        }
      }
    }
    const sortedEntries = Array.from(parsed.searchParams.entries()).sort(([a], [b]) => a.localeCompare(b));
    const qs = sortedEntries.map(([k, v]) => `${k}=${v}`).join('&');
    return `${parsed.origin}${parsed.pathname}?${qs}`;
  } catch {
    return rawUrl + (extraParams ? JSON.stringify(extraParams) : '');
  }
};

export const fetchUpstreamWithResilience = async (
  rawUrl: string,
  options: {
    params?: Record<string, any>;
    timeout?: number;
    clientIp?: string;
    cacheTtlMs?: number;
    allowListCooldown?: boolean;
    bypassMemoryCache?: boolean;
  } = {}
): Promise<{ data: any; fromCache: boolean; failed?: boolean }> => {
  const {
    params,
    timeout = 45000,
    clientIp = '',
    cacheTtlMs = CACHE_TTL_MS,
    allowListCooldown = false,
    bypassMemoryCache = false,
  } = options;

  const canonicalKey = buildCanonicalUpstreamKey(rawUrl, params);
  const cached = proxyGenericCache.get(canonicalKey);
  if (!bypassMemoryCache && cached && cached.expiry > Date.now()) {
    return { data: cached.data, fromCache: true };
  }

  let hostKey = '';
  try {
    hostKey = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`).origin;
  } catch {
    hostKey = rawUrl;
  }

  const cooldownUntil = upstreamHostCooldownUntil.get(hostKey) || 0;
  if (allowListCooldown && cooldownUntil > Date.now()) {
    if (cached) return { data: cached.data, fromCache: true };
    return { data: null, fromCache: false, failed: true };
  }

  const existingInFlight = inFlightUpstreamRequests.get(canonicalKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const requestPromise = (async () => {
    const attemptProfiles: Array<Record<string, string>> = [
      {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        ...(clientIp && clientIp !== '127.0.0.1' && clientIp !== '::1' && clientIp !== 'localhost'
          ? { 'X-Forwarded-For': clientIp, 'X-Real-IP': clientIp }
          : {}),
      },
      {
        'User-Agent': 'IPTVSmartersPro',
        'Accept': '*/*',
      },
      {
        'User-Agent': 'Lavf/60.3.100',
        'Accept': '*/*',
      },
    ];

    let lastError: any = null;

    for (let attempt = 0; attempt < attemptProfiles.length; attempt++) {
      try {
        const response = await axios.get(rawUrl, {
          params,
          timeout,
          maxContentLength: 250 * 1024 * 1024,
          httpsAgent,
          headers: attemptProfiles[attempt],
        });

        if (response.status === 200 && response.data !== undefined && response.data !== null) {
          upstreamHostCooldownUntil.delete(hostKey);
          if (cacheTtlMs > 0 && !bypassMemoryCache) {
            proxyGenericCache.set(canonicalKey, {
              data: response.data,
              expiry: Date.now() + cacheTtlMs,
            });
          }
          return { data: response.data, fromCache: false };
        }
      } catch (err: any) {
        lastError = err;
        const status = err?.response?.status;
        const isTransient =
          status === 503 ||
          status === 429 ||
          status === 502 ||
          status === 504 ||
          err?.code === 'ECONNRESET' ||
          err?.code === 'ETIMEDOUT' ||
          err?.code === 'ECONNABORTED';

        if (!isTransient || attempt === attemptProfiles.length - 1) {
          if (status === 503 || status === 429) {
            upstreamHostCooldownUntil.set(hostKey, Date.now() + HOST_503_COOLDOWN_MS);
          }
          break;
        }
        await sleep(600 * (attempt + 1));
      }
    }

    if (!bypassMemoryCache && cached && cached.expiry > Date.now()) {
      return { data: cached.data, fromCache: true };
    }

    throw lastError || new Error('Upstream IPTV request failed');
  })();

  inFlightUpstreamRequests.set(canonicalKey, requestPromise);
  try {
    return await requestPromise;
  } finally {
    inFlightUpstreamRequests.delete(canonicalKey);
  }
};

export async function getCatalogCacheDir(): Promise<string> {
  if (resolvedCacheDir) return resolvedCacheDir;

  const candidates: string[] = [];
  if (process.env.CATALOG_CACHE_DIR && process.env.CATALOG_CACHE_DIR.trim()) {
    candidates.push(process.env.CATALOG_CACHE_DIR.trim());
  }
  // Standard Hugging Face Spaces Persistent Storage mount (/data)
  try {
    await fs.access('/data', fsConstants.W_OK);
    candidates.push('/data/iptv_catalog');
  } catch {
    // /data persistent volume not mounted
  }
  // Local container disk (HF Space gives ~18-50GB here)
  candidates.push(path.join(process.cwd(), '.catalog-cache'));
  candidates.push(path.join(os.tmpdir(), 'iptv_catalog'));

  for (const dir of candidates) {
    try {
      await fs.mkdir(dir, { recursive: true });
      const probe = path.join(dir, `.probe_${process.pid}`);
      await fs.writeFile(probe, 'ok');
      await fs.unlink(probe);
      resolvedCacheDir = dir;
      console.log(`[CatalogStore] Using disk cache directory: ${resolvedCacheDir}`);
      return resolvedCacheDir;
    } catch {
      // Try next candidate
    }
  }

  resolvedCacheDir = path.join(os.tmpdir(), 'iptv_catalog');
  return resolvedCacheDir;
}

async function atomicWriteJson(filePath: string, data: any): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Math.random().toString(36).slice(2, 8)}`;
  await fs.writeFile(tmpPath, JSON.stringify(data), 'utf8');
  await fs.rename(tmpPath, filePath);
}

async function readJsonSafe<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function parseXtreamProfileFromUrl(rawUrl: string): XtreamProfile | null {
  try {
    const normalized = rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`;
    const parsed = new URL(normalized);
    const username = (parsed.searchParams.get('username') || '').trim();
    const password = (parsed.searchParams.get('password') || '').trim();
    if (!username || !password) return null;

    const cleanHost = parsed.origin.replace(/\/$/, '').replace(/:8443(?=[\/?#]|$)/g, '');
    const pathname = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '/player_api.php';
    const baseUrl = `${cleanHost}${pathname}`;

    const safeHostSlug = parsed.hostname.replace(/[^a-zA-Z0-9.-]/g, '_').slice(0, 32);
    const safeUserSlug = username.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 24);
    const hash = crypto.createHash('sha256').update(`${cleanHost.toLowerCase()}|${username}`).digest('hex').slice(0, 12);
    const catalogId = `${safeHostSlug}_${safeUserSlug}_${hash}`;

    return {
      catalogId,
      origin: cleanHost,
      baseUrl,
      username,
      password,
      lastUsedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

let cachedMasterProfile: XtreamProfile | null = null;
export function getMasterCatalogProfile(): XtreamProfile {
  if (cachedMasterProfile) {
    cachedMasterProfile.lastUsedAt = Date.now();
    return cachedMasterProfile;
  }
  const cleanHost = MASTER_CATALOG_HOST.startsWith('http') ? MASTER_CATALOG_HOST : `https://${MASTER_CATALOG_HOST}`;
  const url = `${cleanHost}/player_api.php?username=${encodeURIComponent(MASTER_CATALOG_USER)}&password=${encodeURIComponent(MASTER_CATALOG_PASS)}`;
  const parsed = parseXtreamProfileFromUrl(url);
  cachedMasterProfile = parsed || {
    catalogId: 'master_4kott_webplayer44',
    origin: cleanHost,
    baseUrl: `${cleanHost}/player_api.php`,
    username: MASTER_CATALOG_USER,
    password: MASTER_CATALOG_PASS,
    lastUsedAt: Date.now(),
  };
  return cachedMasterProfile;
}

function buildCategoryMap(items: any[]): Map<string, any[]> {
  const map = new Map<string, any[]>();
  map.set('0', items);
  for (const item of items) {
    const catId = String(item?.category_id ?? '0');
    let list = map.get(catId);
    if (!list) {
      list = [];
      map.set(catId, list);
    }
    list.push(item);
  }
  return map;
}

function sortMoviesNewest(items: any[]): any[] {
  return [...items].sort((a, b) => (parseInt(b?.added, 10) || 0) - (parseInt(a?.added, 10) || 0));
}

function sortSeriesNewest(items: any[]): any[] {
  return [...items].sort((a, b) => {
    const tA = parseInt(a?.last_modified, 10) || parseInt(a?.added, 10) || 0;
    const tB = parseInt(b?.last_modified, 10) || parseInt(b?.added, 10) || 0;
    return tB - tA;
  });
}

function buildStrippedLibraryIndex(vodSorted: any[], seriesSorted: any[], syncedAt: number): LibraryIndexPayload {
  const movies: StrippedLibraryItem[] = [];
  const series: StrippedLibraryItem[] = [];

  for (const m of vodSorted) {
    const sId = m?.stream_id || m?.num;
    if (sId && m?.name) {
      movies.push({
        stream_id: sId,
        name: String(m.name).trim(),
        category_id: m.category_id || '0',
        added: parseInt(m.added, 10) || 0,
        stream_type: 'movie',
      });
    }
  }

  for (const s of seriesSorted) {
    const sId = s?.series_id || s?.num;
    if (sId && s?.name) {
      series.push({
        stream_id: sId,
        name: String(s.name).trim(),
        category_id: s.category_id || '0',
        added: parseInt(s.last_modified, 10) || parseInt(s.added, 10) || 0,
        stream_type: 'series',
      });
    }
  }

  return {
    movies,
    series,
    totalMovies: movies.length,
    totalSeries: series.length,
    syncedAt,
  };
}

function setMemoryCatalog(entry: CatalogMemoryEntry): void {
  entry.lastAccessedAt = Date.now();
  memoryCatalogs.delete(entry.catalogId);
  memoryCatalogs.set(entry.catalogId, entry);

  while (memoryCatalogs.size > MAX_IN_MEMORY_CATALOGS) {
    const oldestKey = memoryCatalogs.keys().next().value;
    if (!oldestKey || oldestKey === entry.catalogId) break;
    memoryCatalogs.delete(oldestKey);
  }
}

async function loadCatalogFromDisk(catalogId: string): Promise<CatalogMemoryEntry | null> {
  const existingMem = memoryCatalogs.get(catalogId);
  if (existingMem) {
    existingMem.lastAccessedAt = Date.now();
    return existingMem;
  }

  const rootDir = await getCatalogCacheDir();
  const dir = path.join(rootDir, catalogId);
  const meta = await readJsonSafe<CatalogMeta>(path.join(dir, 'meta.json'));
  if (!meta) return null;

  const [categories, vodRaw, seriesRaw, liveRaw, libraryRaw] = await Promise.all([
    readJsonSafe<CatalogCategories>(path.join(dir, 'categories.json')),
    readJsonSafe<any[]>(path.join(dir, 'vod_streams.json')),
    readJsonSafe<any[]>(path.join(dir, 'series.json')),
    readJsonSafe<any[]>(path.join(dir, 'live_streams.json')),
    readJsonSafe<LibraryIndexPayload>(path.join(dir, 'library_index.json')),
  ]);

  const vodSorted = Array.isArray(vodRaw) ? vodRaw : [];
  const seriesSorted = Array.isArray(seriesRaw) ? seriesRaw : [];
  const liveAll = Array.isArray(liveRaw) ? liveRaw : [];

  if (vodSorted.length === 0 && seriesSorted.length === 0 && liveAll.length === 0) {
    return null;
  }

  const cats: CatalogCategories = {
    vodCategories: Array.isArray(categories?.vodCategories) ? categories.vodCategories : [],
    seriesCategories: Array.isArray(categories?.seriesCategories) ? categories.seriesCategories : [],
    liveCategories: Array.isArray(categories?.liveCategories) ? categories.liveCategories : [],
  };

  const libraryIndex: LibraryIndexPayload =
    libraryRaw && Array.isArray(libraryRaw.movies)
      ? libraryRaw
      : buildStrippedLibraryIndex(vodSorted, seriesSorted, meta.lastSuccessAt || Date.now());

  const entry: CatalogMemoryEntry = {
    catalogId,
    meta,
    categories: cats,
    vodSorted,
    vodByCategory: buildCategoryMap(vodSorted),
    seriesSorted,
    seriesByCategory: buildCategoryMap(seriesSorted),
    liveAll,
    liveByCategory: buildCategoryMap(liveAll),
    libraryIndex,
    lastAccessedAt: Date.now(),
  };

  setMemoryCatalog(entry);

  if (meta.baseUrl && meta.username && meta.password && !registeredProfiles.has(catalogId)) {
    registeredProfiles.set(catalogId, {
      catalogId,
      origin: meta.origin,
      baseUrl: meta.baseUrl,
      username: meta.username,
      password: meta.password,
      lastUsedAt: meta.lastSyncAt || Date.now(),
    });
  }

  console.log(
    `[CatalogStore] Hydrated snapshot from disk (${catalogId}): ${vodSorted.length} movies, ${seriesSorted.length} series, ${liveAll.length} live`
  );
  return entry;
}

export async function syncCatalog(
  profile: XtreamProfile,
  options: { force?: boolean; clientIp?: string } = {}
): Promise<CatalogMemoryEntry | null> {
  const { force = false, clientIp = '' } = options;
  registeredProfiles.set(profile.catalogId, { ...profile, lastUsedAt: Date.now() });

  const existingInFlight = activeSyncPromises.get(profile.catalogId);
  if (existingInFlight) {
    return existingInFlight;
  }

  const syncTask = (async (): Promise<CatalogMemoryEntry | null> => {
    const existing = await loadCatalogFromDisk(profile.catalogId);
    const rootDir = await getCatalogCacheDir();
    const dir = path.join(rootDir, profile.catalogId);
    await fs.mkdir(dir, { recursive: true });

    const now = Date.now();
    if (!force && existing && existing.meta.lastSuccessAt && now - existing.meta.lastSuccessAt < SYNC_INTERVAL_MS) {
      return existing;
    }

    console.log(`[CatalogStore] Starting polite background sync for ${profile.origin} (user: ${profile.username})...`);

    const makeActionUrl = (action: string) => {
      const u = new URL(profile.baseUrl);
      u.searchParams.set('username', profile.username);
      u.searchParams.set('password', profile.password);
      u.searchParams.set('action', action);
      return u.toString();
    };

    const nextCategories: CatalogCategories = {
      vodCategories: existing?.categories.vodCategories || [],
      seriesCategories: existing?.categories.seriesCategories || [],
      liveCategories: existing?.categories.liveCategories || [],
    };
    let nextVodSorted = existing?.vodSorted || [];
    let nextSeriesSorted = existing?.seriesSorted || [];
    let nextLiveAll = existing?.liveAll || [];

    let updatedMovies = false;
    let updatedSeries = false;
    let updatedLive = false;
    let updatedCats = false;
    let lastError: string | null = null;

    const fetchStep = async (action: string, timeoutMs: number): Promise<any[] | null> => {
      try {
        const res = await fetchUpstreamWithResilience(makeActionUrl(action), {
          timeout: timeoutMs,
          clientIp,
          cacheTtlMs: CACHE_TTL_MS,
          allowListCooldown: false,
          bypassMemoryCache: force,
        });
        if (!res.failed && Array.isArray(res.data) && res.data.length > 0) {
          return res.data;
        }
        return null;
      } catch (err: any) {
        lastError = `${action}: ${err?.message || 'failed'}`;
        console.warn(`[CatalogStore] Sync warning on ${action}:`, err?.message || err);
        return null;
      }
    };

    const ensureEntryInMemory = (
      currentMeta: CatalogMeta,
      cats: CatalogCategories,
      vod: any[],
      ser: any[],
      live: any[],
      libIdx: LibraryIndexPayload
    ) => {
      const prev = memoryCatalogs.get(profile.catalogId);
      const entry: CatalogMemoryEntry = {
        catalogId: profile.catalogId,
        meta: currentMeta,
        categories: cats,
        vodSorted: vod,
        vodByCategory: updatedMovies || !prev ? buildCategoryMap(vod) : prev.vodByCategory,
        seriesSorted: ser,
        seriesByCategory: updatedSeries || !prev ? buildCategoryMap(ser) : prev.seriesByCategory,
        liveAll: live,
        liveByCategory: updatedLive || !prev ? buildCategoryMap(live) : prev.liveByCategory,
        libraryIndex: libIdx,
        lastAccessedAt: Date.now(),
      };
      setMemoryCatalog(entry);
      return entry;
    };

    // Fetch categories sequentially (lightweight)
    const vodCats = await fetchStep('get_vod_categories', 25000);
    if (vodCats) {
      nextCategories.vodCategories = vodCats;
      updatedCats = true;
    }
    await sleep(300);

    const seriesCats = await fetchStep('get_series_categories', 25000);
    if (seriesCats) {
      nextCategories.seriesCategories = seriesCats;
      updatedCats = true;
    }
    await sleep(300);

    const liveCats = await fetchStep('get_live_categories', 25000);
    if (liveCats) {
      nextCategories.liveCategories = liveCats;
      updatedCats = true;
    }
    if (updatedCats) {
      atomicWriteJson(path.join(dir, 'categories.json'), nextCategories).catch(() => {});
    }
    await sleep(800);

    // Fetch full streams sequentially & update progressively so Movies are available right away
    const vodRaw = await fetchStep('get_vod_streams', 90000);
    if (vodRaw) {
      nextVodSorted = sortMoviesNewest(vodRaw);
      updatedMovies = true;
      const partialLib = buildStrippedLibraryIndex(nextVodSorted, nextSeriesSorted, Date.now());
      const partialMeta: CatalogMeta = {
        catalogId: profile.catalogId,
        origin: profile.origin,
        baseUrl: profile.baseUrl,
        username: profile.username,
        password: profile.password,
        lastSyncAt: Date.now(),
        lastSuccessAt: Date.now(),
        lastAttemptAt: Date.now(),
        totalMovies: nextVodSorted.length,
        totalSeries: nextSeriesSorted.length,
        totalLive: nextLiveAll.length,
        lastError: null,
      };
      ensureEntryInMemory(partialMeta, nextCategories, nextVodSorted, nextSeriesSorted, nextLiveAll, partialLib);
      atomicWriteJson(path.join(dir, 'vod_streams.json'), nextVodSorted).catch(() => {});
    }
    await sleep(1000);

    const seriesRaw = await fetchStep('get_series', 90000);
    if (seriesRaw) {
      nextSeriesSorted = sortSeriesNewest(seriesRaw);
      updatedSeries = true;
      const partialLib = buildStrippedLibraryIndex(nextVodSorted, nextSeriesSorted, Date.now());
      const partialMeta: CatalogMeta = {
        catalogId: profile.catalogId,
        origin: profile.origin,
        baseUrl: profile.baseUrl,
        username: profile.username,
        password: profile.password,
        lastSyncAt: Date.now(),
        lastSuccessAt: Date.now(),
        lastAttemptAt: Date.now(),
        totalMovies: nextVodSorted.length,
        totalSeries: nextSeriesSorted.length,
        totalLive: nextLiveAll.length,
        lastError: null,
      };
      ensureEntryInMemory(partialMeta, nextCategories, nextVodSorted, nextSeriesSorted, nextLiveAll, partialLib);
      atomicWriteJson(path.join(dir, 'series.json'), nextSeriesSorted).catch(() => {});
    }
    await sleep(1000);

    const liveRaw = await fetchStep('get_live_streams', 60000);
    if (liveRaw) {
      nextLiveAll = liveRaw;
      updatedLive = true;
      atomicWriteJson(path.join(dir, 'live_streams.json'), nextLiveAll).catch(() => {});
    }

    const syncedAt = Date.now();
    const hasAnyData = nextVodSorted.length > 0 || nextSeriesSorted.length > 0 || nextLiveAll.length > 0;
    const anyUpdated = updatedMovies || updatedSeries || updatedLive || updatedCats;

    const libraryIndex =
      updatedMovies || updatedSeries || !existing?.libraryIndex
        ? buildStrippedLibraryIndex(nextVodSorted, nextSeriesSorted, syncedAt)
        : existing.libraryIndex;

    const meta: CatalogMeta = {
      catalogId: profile.catalogId,
      origin: profile.origin,
      baseUrl: profile.baseUrl,
      username: profile.username,
      password: profile.password,
      lastSyncAt: syncedAt,
      lastSuccessAt: anyUpdated && hasAnyData ? syncedAt : existing?.meta.lastSuccessAt || 0,
      lastAttemptAt: syncedAt,
      totalMovies: nextVodSorted.length,
      totalSeries: nextSeriesSorted.length,
      totalLive: nextLiveAll.length,
      lastError: anyUpdated ? null : lastError,
    };

    if (hasAnyData) {
      const writeOps: Promise<void>[] = [atomicWriteJson(path.join(dir, 'meta.json'), meta)];
      if (updatedMovies || updatedSeries || !existing) {
        writeOps.push(atomicWriteJson(path.join(dir, 'library_index.json'), libraryIndex));
      }

      await Promise.all(writeOps).catch((wErr) => {
        console.warn(`[CatalogStore] Disk write warning for ${profile.catalogId}:`, wErr?.message || wErr);
      });

      const entry = ensureEntryInMemory(meta, nextCategories, nextVodSorted, nextSeriesSorted, nextLiveAll, libraryIndex);
      console.log(
        `[CatalogStore] Sync complete (${profile.catalogId}): ${nextVodSorted.length} movies, ${nextSeriesSorted.length} series, ${nextLiveAll.length} live`
      );
      return entry;
    }

    console.warn(`[CatalogStore] Sync yielded no data for ${profile.catalogId}; preserving prior state if any.`);
    return existing;
  })();

  activeSyncPromises.set(profile.catalogId, syncTask);
  try {
    return await syncTask;
  } finally {
    activeSyncPromises.delete(profile.catalogId);
  }
}

export async function ensureCatalogAvailable(
  _rawUrl?: string,
  options: { clientIp?: string; waitForInitial?: boolean; requiredSection?: 'movies' | 'series' | 'live' | 'all' } = {}
): Promise<CatalogMemoryEntry | null> {
  const { clientIp = '', waitForInitial = true, requiredSection = 'all' } = options;
  // Always serve ALL resellers & users from the SINGLE shared Master Playlist on Hugging Face
  const profile = getMasterCatalogProfile();
  registeredProfiles.set(profile.catalogId, { ...profile, lastUsedAt: Date.now() });

  const hasRequiredData = (entry: CatalogMemoryEntry | null): boolean => {
    if (!entry) return false;
    if (requiredSection === 'movies') return entry.vodSorted.length > 0;
    if (requiredSection === 'series') return entry.seriesSorted.length > 0;
    if (requiredSection === 'live') return entry.liveAll.length > 0;
    return entry.vodSorted.length > 0 || entry.seriesSorted.length > 0 || entry.liveAll.length > 0;
  };

  const cached = await loadCatalogFromDisk(profile.catalogId);
  if (cached && hasRequiredData(cached)) {
    // If stale (> SYNC_INTERVAL_MS), refresh quietly in background without blocking caller!
    const age = Date.now() - (cached.meta.lastSuccessAt || 0);
    if (age > SYNC_INTERVAL_MS && !activeSyncPromises.has(profile.catalogId)) {
      syncCatalog(profile, { clientIp }).catch(() => {});
    }
    return cached;
  }

  if (waitForInitial) {
    return syncCatalog(profile, { clientIp });
  }

  syncCatalog(profile, { clientIp }).catch(() => {});
  return cached;
}

export async function queryCatalogPage(
  _rawUrl: string | undefined,
  params: {
    type?: string;
    categoryId?: string;
    offset?: number;
    limit?: number;
    q?: string;
    clientIp?: string;
  }
): Promise<{
  items: any[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  syncedAt: number;
  fromDiskCache: boolean;
}> {
  const type = params.type === 'series' ? 'series' : params.type === 'live' ? 'live' : 'movies';
  const categoryId = String(params.categoryId || '0');
  const offset = Math.max(0, Number(params.offset) || 0);
  const limit = Math.min(Math.max(1, Number(params.limit) || 60), 200);
  const q = String(params.q || '').trim().toLowerCase();

  const entry = await ensureCatalogAvailable(undefined, { clientIp: params.clientIp, waitForInitial: true, requiredSection: type });
  if (!entry) {
    return { items: [], total: 0, offset, limit, hasMore: false, syncedAt: 0, fromDiskCache: false };
  }

  let sourceList: any[] = [];
  if (type === 'movies') {
    sourceList = entry.vodByCategory.get(categoryId) || (categoryId === '0' ? entry.vodSorted : []);
  } else if (type === 'series') {
    sourceList = entry.seriesByCategory.get(categoryId) || (categoryId === '0' ? entry.seriesSorted : []);
  } else {
    sourceList = entry.liveByCategory.get(categoryId) || (categoryId === '0' ? entry.liveAll : []);
  }

  if (q) {
    const matched = sourceList.filter((item) => item?.name && String(item.name).toLowerCase().includes(q));
    const sliced = matched.slice(offset, offset + limit);
    return {
      items: sliced,
      total: matched.length,
      offset,
      limit,
      hasMore: offset + sliced.length < matched.length,
      syncedAt: entry.meta.lastSuccessAt || entry.meta.lastSyncAt,
      fromDiskCache: true,
    };
  }

  const sliced = sourceList.slice(offset, offset + limit);
  return {
    items: sliced,
    total: sourceList.length,
    offset,
    limit,
    hasMore: offset + sliced.length < sourceList.length,
    syncedAt: entry.meta.lastSuccessAt || entry.meta.lastSyncAt,
    fromDiskCache: true,
  };
}

export async function getCatalogStatusSummary(_rawUrl?: string) {
  const cacheDir = await getCatalogCacheDir();
  const profile = getMasterCatalogProfile();
  const mem = await loadCatalogFromDisk(profile.catalogId);
  return {
    cacheDir,
    syncIntervalMinutes: DEFAULT_SYNC_INTERVAL_MIN,
    syncing: activeSyncPromises.has(profile.catalogId),
    activeSyncs: activeSyncPromises.size,
    catalogId: profile.catalogId,
    origin: profile.origin,
    username: profile.username,
    ready: !!mem,
    totalMovies: mem?.meta.totalMovies || 0,
    totalSeries: mem?.meta.totalSeries || 0,
    totalLive: mem?.meta.totalLive || 0,
    lastSyncAt: mem?.meta.lastSuccessAt || mem?.meta.lastSyncAt || 0,
    lastError: mem?.meta.lastError || null,
  };
}

export async function initCatalogStoreOnStartup(): Promise<void> {
  const rootDir = await getCatalogCacheDir();
  const masterProfile = getMasterCatalogProfile();

  // 1. Clean up stale .hf.space folders & hydrate ONLY the single Master Catalog from disk
  try {
    const entries = await fs.readdir(rootDir, { withFileTypes: true });
    for (const dirEnt of entries) {
      if (!dirEnt.isDirectory()) continue;
      if (isSelfAppHost(dirEnt.name)) {
        fs.rm(path.join(rootDir, dirEnt.name), { recursive: true, force: true }).catch(() => {});
      }
    }
    await loadCatalogFromDisk(masterProfile.catalogId);
  } catch (err: any) {
    console.warn('[CatalogStore] Boot scan warning:', err?.message || err);
  }

  // 2. Register ONLY the Master Playlist (https://4kott.online) & warm immediately in background
  registeredProfiles.clear();
  registeredProfiles.set(masterProfile.catalogId, masterProfile);
  console.log(`[CatalogStore] Master playlist configured: ${masterProfile.origin} (user: ${masterProfile.username})`);
  ensureCatalogAvailable(undefined, { waitForInitial: false }).catch(() => {});

  // 3. Start periodic background sync loop (only server fetches new content from Master IPTV host!)
  if (!backgroundSyncTimer) {
    backgroundSyncTimer = setInterval(async () => {
      try {
        await syncCatalog(getMasterCatalogProfile());
      } catch {
        // Keep prior disk snapshot intact on transient errors
      }
    }, SYNC_INTERVAL_MS);

    if (typeof backgroundSyncTimer.unref === 'function') {
      backgroundSyncTimer.unref();
    }
    console.log(`[CatalogStore] 24/7 Background auto-sync worker active for ${masterProfile.origin} (every ${DEFAULT_SYNC_INTERVAL_MIN} mins).`);
  }
}
