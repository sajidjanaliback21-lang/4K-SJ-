import express from "express";
import { createServer as createViteServer } from "vite";
import axios from "axios";
import path from "path";
import https from "https";
import compression from "compression";
import {
  proxyGenericCache,
  fetchUpstreamWithResilience,
  getMasterCatalogProfile,
  isSelfAppHost,
  ensureCatalogAvailable,
  syncCatalog,
  queryCatalogPage,
  getCatalogStatusSummary,
  initCatalogStoreOnStartup,
} from "./server/catalogStore.ts";

const httpsAgent = new https.Agent({ rejectUnauthorized: false, keepAlive: true });
const CACHE_TTL = 15 * 60 * 1000; // 15 minutes
const redirectCheckCache = new Map<string, boolean>();

async function startServer() {
  const app = express();
  const PORT = process.env.SPACE_ID ? 7860 : (process.env.PORT ? parseInt(process.env.PORT) : 3000);

  // Enable HTTP Compression (Gzip / Deflate) to accelerate JSON transfers
  app.use(compression({
    threshold: 1024,
    filter: (req, res) => {
      if (req.headers['x-no-compression']) return false;
      return compression.filter(req, res);
    }
  }));

  app.use(express.json());

  // -------------------------------------------------------------
  // HUGGING FACE DISK-CACHED MASTER CATALOG & PAGINATION ENDPOINTS
  // Serves lightweight slices (~30KB) directly from the ONE shared Master Playlist on disk
  // -------------------------------------------------------------
  app.get("/api/catalog", async (req, res) => {
    const { url = '', type = 'movies', category_id = '0', offset = '0', limit = '60', q = '' } = req.query;

    let targetUrl = typeof url === 'string' ? url : '';
    try { if (targetUrl) targetUrl = decodeURIComponent(targetUrl); } catch (_) {}

    const rawIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || req.ip || '';
    const clientIp = rawIp.split(',')[0].trim();

    try {
      const result = await queryCatalogPage(targetUrl, {
        type: String(type),
        categoryId: String(category_id || '0'),
        offset: parseInt(String(offset), 10) || 0,
        limit: parseInt(String(limit), 10) || 60,
        q: String(q || ''),
        clientIp,
      });

      res.setHeader('X-Catalog-Store', result.fromDiskCache ? 'HIT' : 'MISS');
      return res.json(result);
    } catch (err: any) {
      console.warn('[Catalog] /api/catalog warning:', err?.message || err);
      return res.json({ items: [], total: 0, offset: 0, limit: 60, hasMore: false, syncedAt: 0, fromDiskCache: false });
    }
  });

  app.get("/api/catalog/status", async (req, res) => {
    const { url } = req.query;
    let targetUrl = typeof url === 'string' ? url : undefined;
    if (targetUrl) {
      try { targetUrl = decodeURIComponent(targetUrl); } catch (_) {}
    }
    const status = await getCatalogStatusSummary(targetUrl);
    return res.json(status);
  });

  app.post("/api/catalog/sync", async (req, res) => {
    // Always sync the single canonical Master Playlist (https://4kott.online) shared across all resellers
    const masterProfile = getMasterCatalogProfile();

    const rawIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || req.ip || '';
    const clientIp = rawIp.split(',')[0].trim();

    try {
      const entry = await syncCatalog(masterProfile, { force: true, clientIp });
      return res.json({
        success: !!entry,
        origin: masterProfile.origin,
        totalMovies: entry?.meta.totalMovies || 0,
        totalSeries: entry?.meta.totalSeries || 0,
        totalLive: entry?.meta.totalLive || 0,
        syncedAt: entry?.meta.lastSuccessAt || Date.now(),
      });
    } catch (err: any) {
      return res.status(200).json({
        success: false,
        error: err?.message || 'Sync failed cleanly; preserved cached data',
      });
    }
  });

  // -------------------------------------------------------------
  // HIGH-PERFORMANCE SMART PROXY ENDPOINT
  // Serves categories/streams from Hugging Face disk catalog first when available
  // -------------------------------------------------------------
  app.get("/api/proxy", async (req, res) => {
    const { url, ...params } = req.query;
    if (!url || typeof url !== 'string') return res.status(400).json({ error: "URL is required" });

    const rawIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || req.ip || '';
    const clientIp = rawIp.split(',')[0].trim();
    const master = getMasterCatalogProfile();

    let fullUrl = url;
    try {
      fullUrl = decodeURIComponent(url);
    } catch (_) {}

    // Safeguard: never allow proxy to call the Hugging Face / portal self-domain recursively
    const reqHostHeader = req.get('host') || '';
    if (isSelfAppHost(fullUrl, reqHostHeader)) {
      try {
        const u = new URL(fullUrl.startsWith('http') ? fullUrl : `https://${fullUrl}`);
        fullUrl = `${master.origin}${u.pathname}${u.search}`;
      } catch {
        fullUrl = master.baseUrl;
      }
    }

    let parsedFull: URL | null = null;
    try {
      parsedFull = new URL(fullUrl.startsWith('http') ? fullUrl : `https://${fullUrl}`);
    } catch {}

    const action = String(params.action || parsedFull?.searchParams.get('action') || '').trim().toLowerCase();
    const LIST_ACTIONS = new Set([
      'get_vod_streams',
      'get_series',
      'get_live_streams',
      'get_vod_categories',
      'get_series_categories',
      'get_live_categories',
    ]);
    const INFO_ACTIONS = new Set(['get_vod_info', 'get_series_info']);
    const isListEndpoint = LIST_ACTIONS.has(action);
    const isInfoEndpoint = INFO_ACTIONS.has(action);
    const isLoginEndpoint = !isListEndpoint && !isInfoEndpoint && fullUrl.toLowerCase().includes('player_api.php');

    // ALWAYS serve shared playlist & categories from the SINGLE Master Catalog on Hugging Face disk
    if (isListEndpoint) {
      const catId = String(params.category_id || parsedFull?.searchParams.get('category_id') || '0');
      const isStreamAction = action === 'get_vod_streams' || action === 'get_series' || action === 'get_live_streams';

      try {
        const entry = await ensureCatalogAvailable(undefined, { clientIp, waitForInitial: isStreamAction });
        if (entry) {
          if (action === 'get_vod_categories' && entry.categories.vodCategories.length > 0) {
            res.setHeader('X-Catalog-Store', 'HIT');
            return res.json(entry.categories.vodCategories);
          }
          if (action === 'get_series_categories' && entry.categories.seriesCategories.length > 0) {
            res.setHeader('X-Catalog-Store', 'HIT');
            return res.json(entry.categories.seriesCategories);
          }
          if (action === 'get_live_categories' && entry.categories.liveCategories.length > 0) {
            res.setHeader('X-Catalog-Store', 'HIT');
            return res.json(entry.categories.liveCategories);
          }
          if (action === 'get_vod_streams' && entry.vodSorted.length > 0) {
            res.setHeader('X-Catalog-Store', 'HIT');
            return res.json(entry.vodByCategory.get(catId) || (catId === '0' ? entry.vodSorted : []));
          }
          if (action === 'get_series' && entry.seriesSorted.length > 0) {
            res.setHeader('X-Catalog-Store', 'HIT');
            return res.json(entry.seriesByCategory.get(catId) || (catId === '0' ? entry.seriesSorted : []));
          }
          if (action === 'get_live_streams' && entry.liveAll.length > 0) {
            res.setHeader('X-Catalog-Store', 'HIT');
            return res.json(entry.liveByCategory.get(catId) || (catId === '0' ? entry.liveAll : []));
          }
        }
      } catch {
        // Fall through to single Master upstream fallback
      }

      // If catalog hasn't finished initial download yet, fetch the list from Master IPTV host (NOT per-reseller)
      try {
        const masterListUrl = new URL(master.baseUrl);
        masterListUrl.searchParams.set('username', master.username);
        masterListUrl.searchParams.set('password', master.password);
        if (action) masterListUrl.searchParams.set('action', action);
        if (catId && catId !== '0') masterListUrl.searchParams.set('category_id', catId);

        const masterRes = await fetchUpstreamWithResilience(masterListUrl.toString(), {
          timeout: 35000,
          clientIp,
          cacheTtlMs: CACHE_TTL,
          allowListCooldown: true,
        });
        if (!masterRes.failed && masterRes.data) {
          return res.json(masterRes.data);
        }
      } catch {}
      res.setHeader('X-Upstream-Fallback', 'EMPTY_LIST');
      return res.json([]);
    }

    // Login & info endpoints use the user's/reseller's actual server URL
    try {
      const result = await fetchUpstreamWithResilience(fullUrl, {
        params,
        timeout: isLoginEndpoint ? 18000 : 35000,
        clientIp,
        cacheTtlMs: isLoginEndpoint ? 0 : CACHE_TTL,
        bypassMemoryCache: isLoginEndpoint,
        allowListCooldown: false,
      });

      const isEmptyInfoResult =
        isInfoEndpoint &&
        (!result.data ||
          (typeof result.data === 'object' &&
            !result.data.episodes &&
            !result.data.info &&
            !result.data.movie_data &&
            !result.data.seasons));

      const isInvalidLoginPayload =
        isLoginEndpoint &&
        (!result.data || typeof result.data !== 'object' || (!result.data.user_info && !result.data.server_info));

      if (!result.failed && !isEmptyInfoResult && !isInvalidLoginPayload) {
        res.setHeader('X-Cache-Lookup', result.fromCache ? 'HIT' : 'MISS');
        return res.json(result.data);
      }

      if (!isInfoEndpoint && !isLoginEndpoint) {
        return res.json({});
      }
      throw new Error(isLoginEndpoint ? 'Invalid login payload from primary host' : 'Empty info response from primary host');
    } catch (error: any) {
      // If info endpoint fails on reseller host, fallback cleanly to Master IPTV host for movie/series metadata
      if (isInfoEndpoint) {
        try {
          const orig = new URL(fullUrl.startsWith('http') ? fullUrl : `https://${fullUrl}`);
          const masterInfoUrl = new URL(master.baseUrl);
          masterInfoUrl.search = orig.search;
          masterInfoUrl.searchParams.set('username', master.username);
          masterInfoUrl.searchParams.set('password', master.password);
          const fallbackInfo = await fetchUpstreamWithResilience(masterInfoUrl.toString(), {
            params,
            timeout: 20000,
            clientIp,
            cacheTtlMs: CACHE_TTL,
          });
          if (!fallbackInfo.failed && fallbackInfo.data) {
            return res.json(fallbackInfo.data);
          }
        } catch {}
        res.setHeader('X-Upstream-Fallback', 'EMPTY_INFO');
        return res.json({});
      }

      // If login endpoint fails on a custom reseller host, retry on Master origin with the USER's own credentials
      if (isLoginEndpoint && parsedFull && parsedFull.origin.toLowerCase() !== master.origin.toLowerCase()) {
        try {
          const retryMasterLogin = new URL(master.baseUrl);
          retryMasterLogin.search = parsedFull.search;
          const retryResult = await fetchUpstreamWithResilience(retryMasterLogin.toString(), {
            params,
            timeout: 18000,
            clientIp,
            cacheTtlMs: 0,
            bypassMemoryCache: true,
            allowListCooldown: false,
          });
          if (!retryResult.failed && retryResult.data && typeof retryResult.data === 'object' && (retryResult.data.user_info || retryResult.data.server_info)) {
            return res.json(retryResult.data);
          }
        } catch {}
      }

      const status = error?.response?.status || 500;
      const data = error?.response?.data || { error: "Failed to fetch from IPTV server", details: error?.message || 'Upstream unavailable' };
      return res.status(status).json(data);
    }
  });

  // -------------------------------------------------------------
  // RECENTLY ADDED API (Top 100 with Posters & Metadata for instant homepage rendering)
  // Always served from the SINGLE Master Catalog on Hugging Face disk
  // -------------------------------------------------------------
  app.get("/api/recently-added", async (req, res) => {
    const { type = 'movies', limit: limitParam } = req.query;
    const limit = Math.min(parseInt(limitParam as string) || 100, 200);
    const action = type === 'series' ? 'get_series' : 'get_vod_streams';
    const rawIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || req.ip || '';
    const clientIp = rawIp.split(',')[0].trim();

    try {
      const entry = await ensureCatalogAvailable(undefined, { clientIp, waitForInitial: true, requiredSection: type === 'series' ? 'series' : 'movies' });
      if (entry) {
        const list = type === 'series' ? entry.seriesSorted : entry.vodSorted;
        if (list.length > 0) {
          res.setHeader('X-Catalog-Store', 'HIT');
          return res.json(list.slice(0, limit));
        }
      }
    } catch {}

    const master = getMasterCatalogProfile();
    const parsed = new URL(master.baseUrl);
    parsed.searchParams.set('username', master.username);
    parsed.searchParams.set('password', master.password);
    parsed.searchParams.set('action', action);

    const cacheKey = `recent_${type}_${master.catalogId}_${limit}`;
    const cached = proxyGenericCache.get(cacheKey);
    if (cached && cached.expiry > Date.now()) {
      return res.json(cached.data);
    }

    try {
      const upstream = await fetchUpstreamWithResilience(parsed.toString(), {
        timeout: 45000,
        clientIp,
        cacheTtlMs: CACHE_TTL,
        allowListCooldown: true,
      });

      if (!upstream.failed && Array.isArray(upstream.data)) {
        const sorted =
          type === 'series'
            ? [...upstream.data].sort((a, b) => (parseInt(b.last_modified) || 0) - (parseInt(a.last_modified) || 0))
            : [...upstream.data].sort((a, b) => (parseInt(b.added) || 0) - (parseInt(a.added) || 0));
        const topRecent = sorted.slice(0, limit);
        if (topRecent.length > 0) {
          proxyGenericCache.set(cacheKey, { data: topRecent, expiry: Date.now() + CACHE_TTL });
        }
        return res.json(topRecent);
      }

      if (cached) return res.json(cached.data);
      return res.json([]);
    } catch {
      if (cached) return res.json(cached.data);
      return res.json([]);
    }
  });

  // -------------------------------------------------------------
  // FULL LIBRARY SYNC API (For Search & Real Counts)
  // Always served from the SINGLE Master Catalog on Hugging Face disk
  // -------------------------------------------------------------
  app.get("/api/library-sync", async (req, res) => {
    const rawIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || req.ip || '';
    const clientIp = rawIp.split(',')[0].trim();

    try {
      const entry = await ensureCatalogAvailable(undefined, { clientIp, waitForInitial: true });
      if (entry && (entry.libraryIndex.totalMovies > 0 || entry.libraryIndex.totalSeries > 0)) {
        res.setHeader('X-Catalog-Store', 'HIT');
        return res.json(entry.libraryIndex);
      }
    } catch {}

    const master = getMasterCatalogProfile();
    const parsed = new URL(master.baseUrl);
    parsed.searchParams.set('username', master.username);
    parsed.searchParams.set('password', master.password);

    const cacheKey = `library_sync_${master.catalogId}`;
    const cached = proxyGenericCache.get(cacheKey);
    if (cached && cached.expiry > Date.now()) {
      return res.json(cached.data);
    }

    try {
      const strippedMovies: Array<{ stream_id: string | number; name: string; category_id: string | number; added: number; stream_type: 'movie' }> = [];
      const strippedSeries: Array<{ stream_id: string | number; name: string; category_id: string | number; added: number; stream_type: 'series' }> = [];

      const vodUrl = new URL(parsed.toString());
      vodUrl.searchParams.set('action', 'get_vod_streams');

      const seriesUrl = new URL(parsed.toString());
      seriesUrl.searchParams.set('action', 'get_series');

      let vodList: any[] = [];
      try {
        const vodRes = await fetchUpstreamWithResilience(vodUrl.toString(), {
          timeout: 60000,
          clientIp,
          cacheTtlMs: CACHE_TTL,
          allowListCooldown: true,
        });
        if (!vodRes.failed && Array.isArray(vodRes.data)) {
          vodList = vodRes.data;
        }
      } catch {
        vodList = [];
      }

      let seriesList: any[] = [];
      try {
        const seriesRes = await fetchUpstreamWithResilience(seriesUrl.toString(), {
          timeout: 60000,
          clientIp,
          cacheTtlMs: CACHE_TTL,
          allowListCooldown: true,
        });
        if (!seriesRes.failed && Array.isArray(seriesRes.data)) {
          seriesList = seriesRes.data;
        }
      } catch {
        seriesList = [];
      }

      for (const m of vodList) {
        const sId = m.stream_id || m.num;
        if (sId && m.name) {
          strippedMovies.push({
            stream_id: sId,
            name: String(m.name).trim(),
            category_id: m.category_id || '0',
            added: parseInt(m.added) || 0,
            stream_type: 'movie'
          });
        }
      }

      for (const s of seriesList) {
        const sId = s.series_id || s.num;
        if (sId && s.name) {
          strippedSeries.push({
            stream_id: sId,
            name: String(s.name).trim(),
            category_id: s.category_id || '0',
            added: parseInt(s.last_modified) || parseInt(s.added) || 0,
            stream_type: 'series'
          });
        }
      }

      const payload = {
        movies: strippedMovies,
        series: strippedSeries,
        totalMovies: strippedMovies.length,
        totalSeries: strippedSeries.length,
        syncedAt: Date.now()
      };

      if (strippedMovies.length > 0 || strippedSeries.length > 0) {
        proxyGenericCache.set(cacheKey, { data: payload, expiry: Date.now() + 30 * 60 * 1000 });
      } else if (cached) {
        return res.json(cached.data);
      }

      return res.json(payload);
    } catch {
      if (cached) return res.json(cached.data);
      return res.json({
        movies: [],
        series: [],
        totalMovies: 0,
        totalSeries: 0,
        syncedAt: Date.now(),
      });
    }
  });

  // -------------------------------------------------------------
  // ON-DEMAND POSTER & STREAM URL ENRICHER FOR SEARCH MATCHES (Top 30 matches)
  // Takes matched lightweight items and fetches posters/metadata on demand
  // -------------------------------------------------------------
  app.post("/api/enrich-matches", async (req, res) => {
    const { url, items } = req.body;
    if (!url || !Array.isArray(items)) return res.status(400).json({ error: "URL and items array are required" });

    const master = getMasterCatalogProfile();
    let targetUrl = url;
    try { targetUrl = decodeURIComponent(url); } catch (_) {}
    const parsed = new URL(targetUrl.startsWith('http') ? targetUrl : `https://${targetUrl}`);
    const username = parsed.searchParams.get('username') || master.username;
    const password = parsed.searchParams.get('password') || master.password;
    const rawHost = parsed.origin;
    const playbackHost = isSelfAppHost(rawHost) ? master.origin : rawHost;

    const slice = items.slice(0, 30);
    const enrichedResults: Record<string, any> = {};

    await Promise.all(
      slice.map(async (item: any) => {
        const key = `enrich_${playbackHost}_${item.stream_type}_${item.stream_id}`;
        const cached = proxyGenericCache.get(key);
        if (cached && cached.expiry > Date.now()) {
          enrichedResults[item.stream_id] = cached.data;
          return;
        }

        const fetchInfoWithMasterFallback = async (actionParam: string, idParamName: string) => {
          const primaryUrl = `${playbackHost}/player_api.php?username=${username}&password=${password}&action=${actionParam}&${idParamName}=${item.stream_id}`;
          try {
            const r = await axios.get(primaryUrl, { timeout: 10000, httpsAgent });
            if (r?.data && (r.data.info || r.data.movie_data || r.data.series_info)) return r.data;
          } catch {}
          if (playbackHost !== master.origin) {
            const masterUrl = `${master.baseUrl}?username=${master.username}&password=${master.password}&action=${actionParam}&${idParamName}=${item.stream_id}`;
            const mr = await axios.get(masterUrl, { timeout: 10000, httpsAgent });
            return mr.data;
          }
          return null;
        };

        try {
          if (item.stream_type === 'series') {
            const resData = await fetchInfoWithMasterFallback('get_series_info', 'series_id');
            const info = resData?.info || {};
            const poster = info.cover || info.poster || resData?.series_info?.cover || '';
            const data = {
              stream_id: item.stream_id,
              stream_type: 'series',
              poster,
              plot: info.plot || '',
              rating: info.rating || '',
              cast: info.cast || '',
              genre: info.genre || '',
              stream_url: `${playbackHost}/series/${username}/${password}/${item.stream_id}.mp4`
            };
            proxyGenericCache.set(key, { data, expiry: Date.now() + 60 * 60 * 1000 });
            enrichedResults[item.stream_id] = data;
          } else {
            const resData = await fetchInfoWithMasterFallback('get_vod_info', 'vod_id');
            const info = resData?.info || {};
            const movieData = resData?.movie_data || {};
            const poster = info.movie_image || info.cover_big || movieData.stream_icon || '';
            const ext = movieData.container_extension || info.container_extension || 'mp4';
            const data = {
              stream_id: item.stream_id,
              stream_type: 'movie',
              poster,
              plot: info.plot || '',
              rating: info.rating || '',
              cast: info.cast || '',
              genre: info.genre || '',
              container_extension: ext,
              stream_url: `${playbackHost}/movie/${username}/${password}/${item.stream_id}.${ext}`
            };
            proxyGenericCache.set(key, { data, expiry: Date.now() + 60 * 60 * 1000 });
            enrichedResults[item.stream_id] = data;
          }
        } catch (e: any) {
          const ext = 'mp4';
          const type = item.stream_type === 'series' ? 'series' : 'movie';
          enrichedResults[item.stream_id] = {
            stream_id: item.stream_id,
            stream_type: item.stream_type,
            poster: '',
            stream_url: `${playbackHost}/${type}/${username}/${password}/${item.stream_id}.${ext}`
          };
        }
      })
    );

    return res.json({ matches: enrichedResults });
  });

  // -------------------------------------------------------------
  // LIGHTWEIGHT SEARCH INDEX API (Backward compatible)
  // Uses the SINGLE Master Catalog on Hugging Face disk
  // -------------------------------------------------------------
  app.get("/api/search-index", async (req, res) => {
    const { type = 'all' } = req.query;
    const rawIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || req.ip || '';
    const clientIp = rawIp.split(',')[0].trim();

    try {
      const entry = await ensureCatalogAvailable(undefined, { clientIp, waitForInitial: true });
      if (entry) {
        const fetchVod = type === 'all' || type === 'movies';
        const fetchSeries = type === 'all' || type === 'series';
        const fetchLive = type === 'all' || type === 'live';

        const out: Array<{ stream_id: string | number; name: string; stream_type: 'movie' | 'series' | 'live'; category_id: string | number }> = [];
        if (fetchVod) {
          for (const m of entry.libraryIndex.movies) {
            out.push({ stream_id: m.stream_id, name: m.name, stream_type: 'movie', category_id: m.category_id });
          }
        }
        if (fetchSeries) {
          for (const s of entry.libraryIndex.series) {
            out.push({ stream_id: s.stream_id, name: s.name, stream_type: 'series', category_id: s.category_id });
          }
        }
        if (fetchLive) {
          for (const l of entry.liveAll) {
            const sId = l.stream_id || l.num;
            if (sId && l.name) {
              out.push({ stream_id: sId, name: String(l.name).trim(), stream_type: 'live', category_id: l.category_id || '0' });
            }
          }
        }
        res.setHeader('X-Catalog-Store', 'HIT');
        return res.json(out);
      }
    } catch {}

    const master = getMasterCatalogProfile();
    const parsed = new URL(master.baseUrl);
    parsed.searchParams.set('username', master.username);
    parsed.searchParams.set('password', master.password);
    const cacheKey = `search_index_${type}_${master.catalogId}`;
    const cached = proxyGenericCache.get(cacheKey);
    if (cached && cached.expiry > Date.now()) {
      return res.json(cached.data);
    }

    try {
      const results: Array<{ stream_id: string | number; name: string; stream_type: 'movie' | 'series' | 'live'; category_id: string | number }> = [];

      const fetchVod = type === 'all' || type === 'movies';
      const fetchSeries = type === 'all' || type === 'series';
      const fetchLive = type === 'all' || type === 'live';

      const promises: Promise<any>[] = [];

      if (fetchVod) {
        const vodUrl = new URL(parsed.toString());
        vodUrl.searchParams.set('action', 'get_vod_streams');
        promises.push(
          axios.get(vodUrl.toString(), {
            timeout: 50000,
            httpsAgent,
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
          }).then(r => {
            if (Array.isArray(r.data)) {
              for (const m of r.data) {
                const sId = m.stream_id || m.num;
                if (sId && m.name) {
                  results.push({
                    stream_id: sId,
                    name: String(m.name).trim(),
                    stream_type: 'movie',
                    category_id: m.category_id || '0'
                  });
                }
              }
            }
          }).catch(e => console.warn('[Search-Index] VOD fetch warning:', e.message))
        );
      }

      if (fetchSeries) {
        const seriesUrl = new URL(parsed.toString());
        seriesUrl.searchParams.set('action', 'get_series');
        promises.push(
          axios.get(seriesUrl.toString(), {
            timeout: 50000,
            httpsAgent,
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
          }).then(r => {
            if (Array.isArray(r.data)) {
              for (const s of r.data) {
                const sId = s.series_id || s.num;
                if (sId && s.name) {
                  results.push({
                    stream_id: sId,
                    name: String(s.name).trim(),
                    stream_type: 'series',
                    category_id: s.category_id || '0'
                  });
                }
              }
            }
          }).catch(e => console.warn('[Search-Index] Series fetch warning:', e.message))
        );
      }

      if (fetchLive) {
        const liveUrl = new URL(parsed.toString());
        liveUrl.searchParams.set('action', 'get_live_streams');
        promises.push(
          axios.get(liveUrl.toString(), {
            timeout: 50000,
            httpsAgent,
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
          }).then(r => {
            if (Array.isArray(r.data)) {
              for (const l of r.data) {
                const sId = l.stream_id || l.num;
                if (sId && l.name) {
                  results.push({
                    stream_id: sId,
                    name: String(l.name).trim(),
                    stream_type: 'live',
                    category_id: l.category_id || '0'
                  });
                }
              }
            }
          }).catch(e => console.warn('[Search-Index] Live fetch warning:', e.message))
        );
      }

      await Promise.all(promises);

      // Cache search index for 30 minutes
      proxyGenericCache.set(cacheKey, { data: results, expiry: Date.now() + 30 * 60 * 1000 });
      return res.json(results);
    } catch (err: any) {
      console.warn('[Search-Index] Error building search index:', err.message);
      if (cached) return res.json(cached.data);
      return res.json([]);
    }
  });

  // Video Streaming Proxy with Range support
  app.get("/api/stream", async (req, res) => {
    const { url } = req.query;
    if (!url) return res.status(400).send("URL is required");

    const rawIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || req.ip || '';
    const clientIp = rawIp.split(',')[0].trim();
    const targetUrl = url as string;
    const range = req.headers.range;

    try {
      const headers: any = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
        'X-Forwarded-For': clientIp,
        'X-Real-IP': clientIp,
      };
      if (range) {
        headers['Range'] = range;
      }

      const response = await axios({
        method: 'get',
        url: targetUrl,
        responseType: 'stream',
        headers: headers,
        httpsAgent,
        timeout: 0,
      });

      const responseHeaders = {
        'Content-Type': response.headers['content-type'] || 'video/x-matroska',
        'Content-Length': response.headers['content-length'],
        'Content-Range': response.headers['content-range'],
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
      };

      res.writeHead(response.status, responseHeaders);
      response.data.pipe(res);

      req.on('close', () => {
        if (response.data && response.data.destroy) {
          response.data.destroy();
        }
      });
    } catch (error: any) {
      console.error(`Streaming error for ${targetUrl}:`, error.message);
      res.status(500).send("Streaming failed");
    }
  });

  // Check if an HTTPS stream redirects to HTTP (Mixed Content prevention)
  app.get("/api/check-redirect", async (req, res) => {
    const { url } = req.query;
    if (!url || typeof url !== "string") {
      return res.status(400).json({ error: "URL is required" });
    }

    const rawUrl = url.trim();
    if (rawUrl.startsWith("http://")) {
      return res.json({ originalUrl: rawUrl, redirectsToHttp: true });
    }

    if (redirectCheckCache.has(rawUrl)) {
      return res.json({ originalUrl: rawUrl, redirectsToHttp: redirectCheckCache.get(rawUrl) });
    }

    try {
      let currentUrl = rawUrl;
      let redirectsToHttp = false;
      let hops = 0;

      while (hops < 5) {
        let resp: any = null;
        try {
          resp = await axios({
            method: "HEAD",
            url: currentUrl,
            maxRedirects: 0,
            timeout: 3000,
            httpsAgent,
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36",
            },
            validateStatus: (status) => status >= 200 && status < 400,
          });
        } catch (headErr: any) {
          if (headErr.response && headErr.response.status >= 300 && headErr.response.status < 400) {
            resp = headErr.response;
          } else {
            try {
              resp = await axios({
                method: "GET",
                url: currentUrl,
                maxRedirects: 0,
                timeout: 3000,
                httpsAgent,
                headers: {
                  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36",
                  "Range": "bytes=0-1",
                },
                validateStatus: (status) => status >= 200 && status < 400,
              });
            } catch (getErr: any) {
              if (getErr.response && getErr.response.status >= 300 && getErr.response.status < 400) {
                resp = getErr.response;
              } else {
                break;
              }
            }
          }
        }

        if (resp && resp.status >= 300 && resp.status < 400 && resp.headers?.location) {
          const nextLoc = resp.headers.location;
          const resolved = new URL(nextLoc, currentUrl).toString();
          if (resolved.startsWith("http://")) {
            redirectsToHttp = true;
            break;
          }
          currentUrl = resolved;
          hops++;
          continue;
        }
        break;
      }

      redirectCheckCache.set(rawUrl, redirectsToHttp);
      return res.json({ originalUrl: rawUrl, redirectsToHttp });
    } catch (err: any) {
      return res.json({ originalUrl: rawUrl, redirectsToHttp: false, error: err.message });
    }
  });

  // -------------------------------------------------------------
  // UNIVERSAL AUTO-FETCH STORE METADATA
  // Strictly allowlisted to official App Store, Mac App Store, Play Store,
  // Microsoft Store, Roku Channel Store, LG/Samsung Smart TV & Amazon Appstore URLs
  // -------------------------------------------------------------
  const decodeHtmlEntities = (str: string): string => {
    return str
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;|&#x27;/gi, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  };

  const cleanConciseDescription = (raw: string, maxLen = 220): string => {
    const normalized = raw.replace(/<[^>]+>/g, ' ').replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!normalized) return '';
    if (normalized.length <= maxLen) return normalized;
    const cut = normalized.slice(0, maxLen);
    const lastSpace = cut.lastIndexOf(' ');
    return `${(lastSpace > 120 ? cut.slice(0, lastSpace) : cut).trim()}...`;
  };

  const normalizeExternalImageUrl = (raw: string): string => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    const withProto = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
    try {
      const p = new URL(withProto);
      return p.protocol === 'https:' || p.protocol === 'http:' ? p.toString() : '';
    } catch {
      return '';
    }
  };

  const isSafeHttpsImageUrl = (u: string): boolean => normalizeExternalImageUrl(u) !== '';

  const extractHtmlMeta = (html: string, attr: 'property' | 'name', key: string): string => {
    const re1 = new RegExp(`<meta[^>]+${attr}=["']${key}["'][^>]+content=["']([^"']+)["']`, 'i');
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+${attr}=["']${key}["']`, 'i');
    const match = html.match(re1) || html.match(re2);
    return match ? decodeHtmlEntities(match[1]).trim() : '';
  };

  const extractHtmlTitle = (html: string): string => {
    const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    return m ? decodeHtmlEntities(m[1]).replace(/\s+/g, ' ').trim() : '';
  };

  const humanizeSlug = (slug: string): string => {
    const cleaned = decodeURIComponent(slug || '')
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned || /^\d+$/.test(cleaned)) return '';
    return cleaned.replace(/\b([a-z])/g, (_, c) => c.toUpperCase());
  };

  // Enrich missing HD icon/description via official public iTunes Search API when a store
  // SPA/bot-wall returns a generic placeholder (e.g., Roku purple logo or Amazon CAPTCHA)
  const enrichAppFromItunesSearch = async (appTitle: string): Promise<{ logo_url: string; description: string; version: string }> => {
    const query = appTitle.split(/[:\-–|]/)[0].trim();
    if (!query || query.length < 2) return { logo_url: '', description: '', version: '' };
    try {
      const resp = await axios.get(
        `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=software&limit=4`,
        { timeout: 6000 }
      );
      const results = Array.isArray(resp.data?.results) ? resp.data.results : [];
      const qLower = query.toLowerCase();
      const firstWord = qLower.split(/\s+/)[0];
      const match =
        results.find((r: any) => String(r.trackName || '').toLowerCase() === qLower) ||
        results.find((r: any) => String(r.trackName || '').toLowerCase().startsWith(qLower)) ||
        results.find((r: any) => firstWord.length >= 3 && String(r.trackName || '').toLowerCase().includes(firstWord));
      if (!match) return { logo_url: '', description: '', version: '' };
      const rawLogo = String(match.artworkUrl512 || match.artworkUrl100 || match.artworkUrl60 || '')
        .replace(/\/100x100bb\./, '/512x512bb.')
        .replace(/\/60x60bb\./, '/512x512bb.');
      return {
        logo_url: normalizeExternalImageUrl(rawLogo),
        description: cleanConciseDescription(String(match.description || '')),
        version: match.version ? `v${String(match.version).trim()}` : '',
      };
    } catch {
      return { logo_url: '', description: '', version: '' };
    }
  };

  const fetchGooglePlayByPackageId = async (pkgId: string) => {
    const canonicalPlayUrl = `https://play.google.com/store/apps/details?id=${encodeURIComponent(pkgId)}&hl=en&gl=US`;
    const playResp = await axios.get(canonicalPlayUrl, {
      timeout: 12000,
      maxRedirects: 3,
      maxContentLength: 6 * 1024 * 1024,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });

    const html = typeof playResp.data === 'string' ? playResp.data : '';
    let name = '';
    let logoUrl = '';
    let description = '';
    let version = '';

    const ldMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
    for (const m of ldMatches) {
      try {
        const parsedLd = JSON.parse(m[1]);
        const nodes = Array.isArray(parsedLd) ? parsedLd : [parsedLd];
        for (const node of nodes) {
          if (node && (node['@type'] === 'SoftwareApplication' || node['@type'] === 'MobileApplication')) {
            if (node.name && !name) name = decodeHtmlEntities(String(node.name)).trim();
            if (node.image && !logoUrl) {
              const candidate = typeof node.image === 'string' ? node.image : node.image?.url || '';
              if (isSafeHttpsImageUrl(candidate)) logoUrl = normalizeExternalImageUrl(candidate);
            }
            if (node.description && !description) {
              description = cleanConciseDescription(decodeHtmlEntities(String(node.description)));
            }
            if (node.softwareVersion && !version) {
              version = `v${String(node.softwareVersion).trim()}`;
            }
          }
        }
      } catch {
        // Ignore malformed JSON-LD blocks
      }
    }

    if (!name) {
      const ogTitle = extractHtmlMeta(html, 'property', 'og:title');
      name = ogTitle.replace(/\s*[-–|]\s*Apps on Google Play$/i, '').trim();
    }
    if (!logoUrl) {
      const ogImg = extractHtmlMeta(html, 'property', 'og:image');
      if (isSafeHttpsImageUrl(ogImg)) logoUrl = normalizeExternalImageUrl(ogImg);
    }
    if (!description) {
      const ogDesc = extractHtmlMeta(html, 'property', 'og:description') || extractHtmlMeta(html, 'name', 'description');
      description = cleanConciseDescription(ogDesc);
    }

    return { name, logo_url: logoUrl, version, description };
  };

  app.get("/api/fetch-store-metadata", async (req, res) => {
    const rawParam = req.query.url;
    if (!rawParam || typeof rawParam !== 'string' || rawParam.trim().length > 1000) {
      return res.status(400).json({ error: "A valid official store URL is required." });
    }

    let parsed: URL;
    try {
      parsed = new URL(rawParam.trim());
    } catch {
      return res.status(400).json({ error: "Invalid URL format." });
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return res.status(400).json({ error: "Only HTTP/HTTPS URLs are supported." });
    }

    const host = parsed.hostname.toLowerCase();
    const isAppleStore = host === 'apps.apple.com' || host === 'itunes.apple.com';
    const isPlayStore = host === 'play.google.com';
    const isMicrosoftStore = host === 'apps.microsoft.com' || host === 'www.microsoft.com' || host === 'microsoft.com';
    const isRokuStore = host === 'channelstore.roku.com';
    const isLgStore = host === 'us.lgappstv.com' || host === 'lgappstv.com' || /^[a-z]{2}\.lgappstv\.com$/.test(host) || host === 'www.lg.com' || host === 'lg.com';
    const isSamsungStore = host === 'galaxystore.samsung.com' || host === 'apps.samsung.com' || host === 'www.samsung.com' || host === 'samsung.com';
    const isAmazonStore = /^(www\.)?amazon\.(com|co\.uk|de|ca|in|fr|es|it|ae|sa|com\.au|co\.jp)$/.test(host);

    if (!isAppleStore && !isPlayStore && !isMicrosoftStore && !isRokuStore && !isLgStore && !isSamsungStore && !isAmazonStore) {
      return res.status(400).json({
        error: "Supported stores: Play Store, Apple App/Mac Store, Microsoft Store, Roku, LG/Samsung Smart TV, and Amazon Fire TV."
      });
    }

    const cacheKey = `store_meta_v2_${parsed.toString()}`;
    const cached = proxyGenericCache.get(cacheKey);
    if (cached && cached.expiry > Date.now()) {
      return res.json(cached.data);
    }

    const browserHeaders = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    };

    try {
      // 1. Apple App Store (iPhone/iPad/Apple TV) & Mac App Store (MacBook/macOS)
      if (isAppleStore) {
        const idMatch = parsed.pathname.match(/\/id(\d{5,15})/i) || parsed.search.match(/[?&]id=(\d{5,15})/i);
        if (!idMatch) {
          return res.status(400).json({ error: "Could not find an Apple App Store numeric ID (e.g. id123456789) in that link." });
        }
        const appId = idMatch[1];
        const countryMatch = parsed.pathname.match(/^\/([a-z]{2})\//i);
        const country = countryMatch ? countryMatch[1].toLowerCase() : '';

        const lookupUrl = country
          ? `https://itunes.apple.com/lookup?id=${appId}&country=${country}`
          : `https://itunes.apple.com/lookup?id=${appId}`;

        let lookupResp = await axios.get(lookupUrl, { timeout: 10000 });
        let item = Array.isArray(lookupResp.data?.results) ? lookupResp.data.results[0] : null;

        if (!item && country) {
          lookupResp = await axios.get(`https://itunes.apple.com/lookup?id=${appId}`, { timeout: 10000 });
          item = Array.isArray(lookupResp.data?.results) ? lookupResp.data.results[0] : null;
        }

        if (!item) {
          return res.status(404).json({ error: "App not found on Apple App Store / Mac App Store." });
        }

        const isMacApp =
          String(item.kind || '').toLowerCase() === 'mac-software' ||
          parsed.searchParams.get('mt') === '12' ||
          /\/mac\//i.test(parsed.pathname);

        const rawLogo = String(item.artworkUrl512 || item.artworkUrl100 || item.artworkUrl60 || '')
          .replace(/\/100x100bb\./, '/512x512bb.')
          .replace(/\/60x60bb\./, '/512x512bb.');

        const result = {
          store: isMacApp ? ('pc_laptop' as const) : ('app_store' as const),
          storeLabel: isMacApp ? 'Mac App Store' : 'Apple App Store',
          targetField: isMacApp ? ('mac_store_url' as const) : ('app_store_url' as const),
          name: String(item.trackName || '').trim(),
          logo_url: normalizeExternalImageUrl(rawLogo),
          version: item.version ? `v${String(item.version).trim()}` : '',
          description: cleanConciseDescription(String(item.description || '')),
        };

        proxyGenericCache.set(cacheKey, { data: result, expiry: Date.now() + CACHE_TTL });
        return res.json(result);
      }

      // 2. Google Play Store
      if (isPlayStore) {
        const pkgId = (parsed.searchParams.get('id') || '').trim();
        if (!pkgId || !/^[a-zA-Z0-9._-]{3,150}$/.test(pkgId)) {
          return res.status(400).json({ error: "Could not find a valid Play Store package ID (?id=...) in that link." });
        }

        const playData = await fetchGooglePlayByPackageId(pkgId);
        if (!playData.name && !playData.logo_url) {
          return res.status(404).json({ error: "Could not read app details from that Google Play Store link." });
        }

        const result = {
          store: 'play_store' as const,
          storeLabel: 'Google Play Store',
          targetField: 'play_store_url' as const,
          ...playData,
        };

        proxyGenericCache.set(cacheKey, { data: result, expiry: Date.now() + CACHE_TTL });
        return res.json(result);
      }

      // 3. Microsoft Store (Windows PC & Laptop — supports both 9N... UWP and XP... Win32 IDs)
      if (isMicrosoftStore) {
        const idMatch =
          parsed.pathname.match(/\/(?:detail|productId|p\/[^/]+)\/([A-Z0-9]{10,16})/i) ||
          parsed.pathname.match(/\/([9][A-Z0-9]{11}|XP[A-Z0-9]{10,14})(?:\/|$)/i) ||
          parsed.search.match(/[?&]productId=([A-Z0-9]{10,16})/i);

        if (!idMatch) {
          return res.status(400).json({
            error: "Could not find a Microsoft Store product ID (e.g. 9N... or XP...) in that link."
          });
        }

        const productId = idMatch[1].toUpperCase();
        let name = '';
        let logoUrl = '';
        let description = '';
        let version = '';

        // Primary: Microsoft Storefront Edge v9 API (handles both UWP 9N... and Win32 XP...)
        try {
          const edgeResp = await axios.get(
            `https://storeedgefd.dsx.mp.microsoft.com/v9.0/products/${encodeURIComponent(productId)}?market=US&locale=en-us&deviceFamily=Windows.Desktop`,
            { timeout: 10000, maxContentLength: 4 * 1024 * 1024 }
          );
          const payload = edgeResp.data?.Payload;
          if (payload && payload.Title) {
            name = String(payload.Title).trim();
            description = cleanConciseDescription(String(payload.ShortDescription || payload.Description || ''));
            const imgs: any[] = Array.isArray(payload.Images) ? payload.Images : [];
            const preferredImg =
              imgs.find((i) => String(i.ImageType || '').toLowerCase() === 'logo') ||
              imgs.find((i) => String(i.ImageType || '').toLowerCase() === 'tile') ||
              imgs.find((i) => String(i.ImageType || '').toLowerCase() === 'boxart') ||
              imgs[0];
            if (preferredImg?.Url) {
              logoUrl = normalizeExternalImageUrl(String(preferredImg.Url));
            }
          }
        } catch {
          // Fall through to DisplayCatalog v7 API
        }

        // Secondary: Microsoft DisplayCatalog v7 API
        if (!name || !logoUrl) {
          try {
            const catResp = await axios.get(
              `https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${encodeURIComponent(productId)}&market=US&languages=en-us`,
              { timeout: 10000, maxContentLength: 4 * 1024 * 1024 }
            );
            const loc = catResp.data?.Products?.[0]?.LocalizedProperties?.[0];
            if (loc) {
              if (!name && loc.ProductTitle) name = String(loc.ProductTitle).trim();
              if (!description) {
                description = cleanConciseDescription(String(loc.ShortDescription || loc.ProductDescription || ''));
              }
              if (!logoUrl && Array.isArray(loc.Images)) {
                const preferred =
                  loc.Images.find((i: any) => i.ImagePurpose === 'Tile') ||
                  loc.Images.find((i: any) => i.ImagePurpose === 'BoxArt') ||
                  loc.Images.find((i: any) => i.ImagePurpose === 'Logo') ||
                  loc.Images[0];
                if (preferred?.Uri) {
                  logoUrl = normalizeExternalImageUrl(String(preferred.Uri));
                }
              }
            }
          } catch {
            // Handled below
          }
        }

        if (!name && !logoUrl) {
          return res.status(404).json({ error: "Could not find this application on Microsoft Store." });
        }

        const result = {
          store: 'pc_laptop' as const,
          storeLabel: 'Microsoft Store',
          targetField: 'windows_store_url' as const,
          name,
          logo_url: logoUrl,
          version,
          description,
        };

        proxyGenericCache.set(cacheKey, { data: result, expiry: Date.now() + CACHE_TTL });
        return res.json(result);
      }

      // 4. Roku Channel Store
      if (isRokuStore) {
        const detailsMatch = parsed.pathname.match(/\/details\/([a-zA-Z0-9_-]+)(?:\/([^/?#]+))?/i);
        if (!detailsMatch) {
          return res.status(400).json({ error: "Please paste a valid Roku Channel Store details link (channelstore.roku.com/details/...)." });
        }
        const channelId = detailsMatch[1];
        const slug = detailsMatch[2] || '';
        const canonicalRokuUrl = slug
          ? `https://channelstore.roku.com/details/${encodeURIComponent(channelId)}/${encodeURIComponent(slug)}`
          : `https://channelstore.roku.com/details/${encodeURIComponent(channelId)}`;

        let name = '';
        let logoUrl = '';
        let description = '';
        let version = '';

        try {
          const rokuResp = await axios.get(canonicalRokuUrl, {
            timeout: 10000,
            maxRedirects: 3,
            maxContentLength: 5 * 1024 * 1024,
            headers: browserHeaders,
          });
          const html = typeof rokuResp.data === 'string' ? rokuResp.data : '';
          const ogTitle = extractHtmlMeta(html, 'property', 'og:title');
          const ogImg = extractHtmlMeta(html, 'property', 'og:image');
          const ogDesc = extractHtmlMeta(html, 'property', 'og:description') || extractHtmlMeta(html, 'name', 'description');

          if (ogTitle && ogTitle.toLowerCase() !== 'roku' && !/^roku channel store$/i.test(ogTitle)) {
            name = ogTitle.replace(/\s*\|\s*Roku.*$/i, '').trim();
          }
          if (ogImg && !/roku-logo/i.test(ogImg)) {
            logoUrl = normalizeExternalImageUrl(ogImg);
          }
          if (ogDesc && !/^roku provides the simplest way/i.test(ogDesc)) {
            description = cleanConciseDescription(ogDesc);
          }
        } catch {
          // Fall back to slug & search enrichment
        }

        if (!name && slug) {
          name = humanizeSlug(slug);
        }

        if (name && (!logoUrl || !description)) {
          const enriched = await enrichAppFromItunesSearch(name);
          if (!logoUrl && enriched.logo_url) logoUrl = enriched.logo_url;
          if (!description && enriched.description) description = enriched.description;
          if (!version && enriched.version) version = enriched.version;
        }

        if (!name && !logoUrl) {
          return res.status(404).json({ error: "Could not read app details from that Roku link. You can enter them manually." });
        }

        const result = {
          store: 'roku' as const,
          storeLabel: 'Roku Channel Store',
          targetField: 'roku_url' as const,
          name,
          logo_url: logoUrl,
          version,
          description,
        };

        proxyGenericCache.set(cacheKey, { data: result, expiry: Date.now() + CACHE_TTL });
        return res.json(result);
      }

      // 5. Smart TV Stores (LG Content Store & Samsung Apps / Galaxy Store)
      if (isLgStore || isSamsungStore) {
        let name = '';
        let logoUrl = '';
        let description = '';
        let version = '';

        // Samsung Galaxy Store Android package shortcut (e.g. galaxystore.samsung.com/detail/com.example.app)
        if (host === 'galaxystore.samsung.com') {
          const pkgMatch = parsed.pathname.match(/\/(?:detail|prepost)\/([a-zA-Z0-9._-]{3,150})/i);
          if (pkgMatch) {
            const pkgId = pkgMatch[1];
            try {
              const galResp = await axios.get(
                `https://galaxystore.samsung.com/api/detail/${encodeURIComponent(pkgId)}`,
                { timeout: 8000, headers: browserHeaders }
              );
              const detail = galResp.data?.DetailMain || galResp.data;
              if (detail?.contentName) name = String(detail.contentName).trim();
              if (detail?.iconUrl) logoUrl = normalizeExternalImageUrl(String(detail.iconUrl));
              if (detail?.contentDescription) description = cleanConciseDescription(String(detail.contentDescription));
              if (detail?.version) version = `v${String(detail.version).trim()}`;
            } catch {
              // Ignore and try Play Store package match
            }

            if ((!name || !logoUrl) && pkgId.includes('.')) {
              try {
                const playFallback = await fetchGooglePlayByPackageId(pkgId);
                if (!name && playFallback.name) name = playFallback.name;
                if (!logoUrl && playFallback.logo_url) logoUrl = playFallback.logo_url;
                if (!description && playFallback.description) description = playFallback.description;
                if (!version && playFallback.version) version = playFallback.version;
              } catch {
                // Ignore
              }
            }
          }
        }

        // General LG / Samsung page metadata fetch (strictly on allowlisted host)
        if (!name || !logoUrl) {
          const canonicalTvUrl = `https://${host}${parsed.pathname}${parsed.search}`;
          try {
            const tvResp = await axios.get(canonicalTvUrl, {
              timeout: 10000,
              maxRedirects: 3,
              maxContentLength: 5 * 1024 * 1024,
              headers: browserHeaders,
            });
            const html = typeof tvResp.data === 'string' ? tvResp.data : '';
            const ogTitle = extractHtmlMeta(html, 'property', 'og:title') || extractHtmlTitle(html);
            const ogImg = extractHtmlMeta(html, 'property', 'og:image');
            const ogDesc = extractHtmlMeta(html, 'property', 'og:description') || extractHtmlMeta(html, 'name', 'description');

            const cleanedTitle = ogTitle
              .replace(/\s*[-–|]\s*(LG Apps|LG Content Store|LG USA|Samsung.*|Galaxy Store)$/i, '')
              .trim();
            if (!name && cleanedTitle && !/^(lg apps|lg content store|samsung|samsung tv|galaxy store)$/i.test(cleanedTitle)) {
              name = cleanedTitle;
            }
            if (!logoUrl && ogImg && !/(lg-logo|samsung-logo|favicon)/i.test(ogImg)) {
              logoUrl = normalizeExternalImageUrl(ogImg);
            }
            if (!description && ogDesc) {
              description = cleanConciseDescription(ogDesc);
            }
          } catch {
            // Fall through to slug extraction
          }
        }

        // Fallback: extract app name from readable URL path segment if store SPA hid HTML title
        if (!name) {
          const segments = parsed.pathname.split('/').filter(Boolean);
          const candidateSeg = [...segments]
            .reverse()
            .find((s) => !/^(main|tvapp|detail|details|apps|app|us|en|uk|smart-tv|tvs|content|store|product|\d+)$/i.test(s));
          if (candidateSeg) {
            name = humanizeSlug(candidateSeg.replace(/\.(html?|php)$/i, ''));
          }
        }

        if (name && (!logoUrl || !description)) {
          const enriched = await enrichAppFromItunesSearch(name);
          if (!logoUrl && enriched.logo_url) logoUrl = enriched.logo_url;
          if (!description && enriched.description) description = enriched.description;
          if (!version && enriched.version) version = enriched.version;
        }

        if (!name && !logoUrl) {
          return res.status(404).json({
            error: "LG/Samsung store page uses dynamic loading without public details for this ID. Please type the app name manually."
          });
        }

        const result = {
          store: 'smart_tv' as const,
          storeLabel: isLgStore ? 'LG Smart TV Store' : 'Samsung Smart TV Store',
          targetField: 'smart_tv_url' as const,
          name,
          logo_url: logoUrl,
          version,
          description,
        };

        proxyGenericCache.set(cacheKey, { data: result, expiry: Date.now() + CACHE_TTL });
        return res.json(result);
      }

      // 6. Amazon Fire TV & Vega (Amazon Appstore)
      if (isAmazonStore) {
        const asinMatch =
          parsed.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:\/|$)/i) ||
          parsed.pathname.match(/\/([B][A-Z0-9]{9})(?:\/|$)/i);
        if (!asinMatch) {
          return res.status(400).json({ error: "Could not find an Amazon Appstore product ID (/dp/B0...) in that link." });
        }
        const asin = asinMatch[1].toUpperCase();
        const slugMatch = parsed.pathname.match(/^\/([^/]+)\/dp\/[A-Z0-9]{10}/i);
        const slugName = slugMatch ? humanizeSlug(slugMatch[1]) : '';

        let name = '';
        let logoUrl = '';
        let description = '';
        let version = '';

        try {
          const canonicalAmzUrl = `https://${host}/dp/${asin}`;
          const amzResp = await axios.get(canonicalAmzUrl, {
            timeout: 10000,
            maxRedirects: 3,
            maxContentLength: 6 * 1024 * 1024,
            headers: {
              ...browserHeaders,
              'Accept-Encoding': 'gzip, deflate, br',
            },
          });
          const html = typeof amzResp.data === 'string' ? amzResp.data : '';
          const isBotWall = /Robot Check|Type the characters you see|api-services-support@amazon/i.test(html);

          if (!isBotWall && html) {
            const titleTag =
              html.match(/id=["']productTitle["'][^>]*>([\s\S]*?)<\/span>/i)?.[1] ||
              html.match(/id=["']mas-title["'][^>]*>([\s\S]*?)<\/span>/i)?.[1] ||
              extractHtmlMeta(html, 'property', 'og:title');
            if (titleTag) {
              name = decodeHtmlEntities(titleTag)
                .replace(/\s*:\s*Appstore for Android.*$/i, '')
                .replace(/\s*[-–|]\s*Amazon\..*$/i, '')
                .replace(/^Amazon\.[^:]+:\s*/i, '')
                .trim();
            }

            const imgMatch =
              html.match(/id=["'](?:landingImage|js-masrw-main-image)["'][^>]+(?:data-old-hires|src)=["']([^"']+)["']/i)?.[1] ||
              extractHtmlMeta(html, 'property', 'og:image');
            if (imgMatch && !/amazon-logo|prime-logo/i.test(imgMatch)) {
              logoUrl = normalizeExternalImageUrl(imgMatch);
            }

            const descMatch =
              html.match(/id=["']mas-product-description["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] ||
              extractHtmlMeta(html, 'property', 'og:description') ||
              extractHtmlMeta(html, 'name', 'description');
            if (descMatch) {
              description = cleanConciseDescription(decodeHtmlEntities(descMatch));
            }
          }
        } catch {
          // Fall back to slug + search enrichment below
        }

        if (!name && slugName) {
          name = slugName;
        }

        if (name && (!logoUrl || !description)) {
          const enriched = await enrichAppFromItunesSearch(name);
          if (!logoUrl && enriched.logo_url) logoUrl = enriched.logo_url;
          if (!description && enriched.description) description = enriched.description;
          if (!version && enriched.version) version = enriched.version;
        }

        if (!name && !logoUrl) {
          return res.status(404).json({
            error: "Amazon restricted automated reading for this link. Tip: paste the full Amazon link with the app name in the URL (e.g. amazon.com/App-Name/dp/B0...) or type the name manually."
          });
        }

        const result = {
          store: 'fire_tv' as const,
          storeLabel: 'Amazon Fire TV & Vega',
          targetField: 'fire_tv_url' as const,
          name,
          logo_url: logoUrl,
          version,
          description,
        };

        proxyGenericCache.set(cacheKey, { data: result, expiry: Date.now() + CACHE_TTL });
        return res.json(result);
      }

      return res.status(400).json({ error: "Unsupported store link." });
    } catch (err: any) {
      const statusCode = err?.response?.status === 404 ? 404 : 502;
      return res.status(statusCode).json({
        error: statusCode === 404
          ? "Application was not found at this store link."
          : "Unable to fetch store metadata right now. You can still enter details manually."
      });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    console.log("Starting in development mode with Vite middleware...");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    console.log("Starting in production mode...");
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    
    app.get('*', (req, res) => {
      const indexPath = path.join(distPath, 'index.html');
      res.sendFile(indexPath);
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    // Initialize Hugging Face disk cache & 24/7 background auto-sync worker
    initCatalogStoreOnStartup().catch((err) => {
      console.warn('[CatalogStore] Startup warmup notice:', err?.message || err);
    });
  });
}

startServer();
