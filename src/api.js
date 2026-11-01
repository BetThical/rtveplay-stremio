'use strict';

/**
 * Cliente de la API pública de RTVE Play.
 *
 * No hay token ni cuenta: los endpoints de api.rtve.es son abiertos. Solo
 * hacen falta cabeceras de navegador normales.
 */

const API_BASE = 'https://api.rtve.es/api/';
const WEB_BASE = 'https://www.rtve.es';

const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0';

const TIMEOUT_MS = 20_000;

// ---------------------------------------------------------------------------
// Caché en memoria
// ---------------------------------------------------------------------------

const cache = new Map(); // key -> { value, expiresAt }
const pending = new Map(); // key -> Promise

function memo(key, ttlMs, producer) {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expiresAt > now) return Promise.resolve(hit.value);

  const running = pending.get(key);
  if (running) return running;

  const promise = Promise.resolve()
    .then(producer)
    .then((value) => {
      cache.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    })
    .finally(() => pending.delete(key));

  pending.set(key, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'es-ES,es;q=0.9,en;q=0.5',
      Referer: `${WEB_BASE}/play/`,
      'User-Agent': USER_AGENT,
      ...(options.headers || {}),
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  const text = await response.text();
  let data = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const error = new Error(`RTVE HTTP ${response.status} en ${url}`);
    error.status = response.status;
    error.body = text.slice(0, 500);
    throw error;
  }

  if (data === null) {
    throw new Error(`RTVE devolvió una respuesta no JSON en ${url}`);
  }

  return data;
}

async function apiGet(path, params = {}) {
  const url = /^https?:\/\//i.test(path)
    ? new URL(path)
    : new URL(String(path).replace(/^\/+/, ''), API_BASE);

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, String(value));
    }
  }

  return fetchJson(url);
}

function itemsOf(data) {
  return Array.isArray(data?.page?.items) ? data.page.items : [];
}

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

async function getAgrupadorVideos(agrupadorId, page = 1, size = 30) {
  const key = `agrupador-videos:${agrupadorId}:${page}:${size}`;
  return memo(key, 15 * 60 * 1000, async () => {
    const data = await apiGet(`agrupadores/${agrupadorId}/videos.json`, {
      page,
      size,
    });
    return {
      items: itemsOf(data),
      page: Number(data?.page?.number) || page,
      totalPages: Number(data?.page?.totalPages) || 1,
      total: Number(data?.page?.total) || 0,
    };
  });
}

async function getAgrupadorPrograms(agrupadorId, page = 1, size = 30) {
  const key = `agrupador-programas:${agrupadorId}:${page}:${size}`;
  return memo(key, 15 * 60 * 1000, async () => {
    const data = await apiGet(`agrupadores/${agrupadorId}/programas.json`, {
      page,
      size,
    });
    return {
      items: itemsOf(data),
      page: Number(data?.page?.number) || page,
      totalPages: Number(data?.page?.totalPages) || 1,
      total: Number(data?.page?.total) || 0,
    };
  });
}

async function getVideo(id) {
  const key = `video:${id}`;
  return memo(key, 30 * 60 * 1000, async () => {
    const data = await apiGet(`videos/${id}.json`);
    return itemsOf(data)[0] || null;
  });
}

async function getProgram(id) {
  const key = `programa:${id}`;
  return memo(key, 30 * 60 * 1000, async () => {
    const data = await apiGet(`programas/${id}.json`);
    return itemsOf(data)[0] || null;
  });
}

async function getPagedVideos(url, maxPages = 2, size = 200, extraParams = {}) {
  const firstData = await apiGet(url, { size, page: 1, ...extraParams });
  const firstPage = itemsOf(firstData);
  const totalPages = Number(firstData?.page?.totalPages) || 1;
  const pagesToFetch = Math.min(totalPages, Math.max(maxPages, 1));

  if (pagesToFetch <= 1) return firstPage;

  const rest = await Promise.all(
    Array.from({ length: pagesToFetch - 1 }, async (_, index) => {
      try {
        const data = await apiGet(url, {
          size,
          page: index + 2,
          ...extraParams,
        });
        return itemsOf(data);
      } catch {
        return [];
      }
    })
  );

  return [firstPage, ...rest].flat();
}

async function getSeasonVideos(programId, seasonId, maxPages = 2) {
  const key = `season-videos:${programId}:${seasonId}:${maxPages}`;
  return memo(key, 30 * 60 * 1000, () =>
    getPagedVideos(
      `programas/${programId}/temporadas/${seasonId}/videos.json`,
      maxPages,
      200,
      { type: 39816 }
    )
  );
}

async function getProgramVideos(programId, maxPages = 2) {
  const key = `program-videos:${programId}:${maxPages}`;
  return memo(key, 30 * 60 * 1000, () =>
    getPagedVideos(
      `programas/${programId}/videos.json`,
      maxPages,
      200,
      { type: 39816 }
    )
  );
}

async function searchContents(query, size = 40) {
  const key = `search-contents:${query.toLowerCase()}:${size}`;
  return memo(key, 5 * 60 * 1000, async () => {
    const data = await apiGet('search/contents', { search: query, size });
    return itemsOf(data);
  });
}

async function searchPrograms(query, size = 40) {
  const key = `search-programs:${query.toLowerCase()}:${size}`;
  return memo(key, 5 * 60 * 1000, async () => {
    const data = await apiGet('search/programs', { search: query, size });
    return itemsOf(data);
  });
}

module.exports = {
  getAgrupadorPrograms,
  getAgrupadorVideos,
  getProgram,
  getProgramVideos,
  getSeasonVideos,
  getVideo,
  memo,
  searchContents,
  searchPrograms,
};
