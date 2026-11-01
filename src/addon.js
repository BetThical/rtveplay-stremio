'use strict';

const { addonBuilder } = require('stremio-addon-sdk');
const api = require('./api');
const png = require('./png');

const VIDEO_PREFIX = 'rtveplay:video:';
const PROGRAM_PREFIX = 'rtveplay:program:';
const EPISODE_PREFIX = 'rtveplay:episode:';
const LIVE_PREFIX = 'rtveplay:live:';

const WEBSITE = 'https://www.rtve.es/play/';
const FALLBACK_POSTER =
  'https://img.rtve.es/imagenes/1-portada-play/01782724325261.jpg';
const ADDON_LOGO =
  'https://img.rtve.es/css/rtve.commons/rtve.header.footer/i/logoRTVE.png';

const CINEMETA_BASE = 'https://v3-cinemeta.strem.io';
const WIKIDATA_SPARQL = 'https://query.wikidata.org/sparql';
const EXTERNAL_TIMEOUT_MS = 15_000;

// auto: usa el resolvedor público de RTVE también para hasDRM=true.
// never: respeta hasDRM y ofrece solo el enlace externo para esos vídeos.
const DRM_FALLBACK = ['auto', 'never'].includes(
  String(process.env.RTVE_DRM_FALLBACK || '').toLowerCase()
)
  ? String(process.env.RTVE_DRM_FALLBACK).toLowerCase()
  : 'auto';

const MAX_SEASONS = 25;
const MAX_EPISODES = 1200;

// Canales lineales. Las URLs claras son las que RTVE publica para
// distribución; las variantes _drm del reproductor web no se usan.
const LIVE_CHANNELS = [
  {
    id: 'la1',
    name: 'La 1',
    url: 'https://rtvelivestream.rtve.es/rtvesec/la1/la1_main.m3u8',
    poster: 'https://img.rtve.es/imagenes/1-portada-play/01782724325261.jpg',
    website: 'https://www.rtve.es/play/la-1/',
    description:
      'Canal principal de RTVE: informativos, series, cine, deporte y entretenimiento.',
  },
  {
    id: 'la2',
    name: 'La 2',
    url: 'https://rtvelivestream.rtve.es/rtvesec/la2/la2_main.m3u8',
    poster: 'https://img.rtve.es/imagenes/2-portada-play/01782724387326.jpg',
    website: 'https://www.rtve.es/play/la-2/',
    description:
      'Cultura, documentales, cine clásico, música y programas divulgativos.',
  },
  {
    id: '24h',
    name: '24 horas',
    url: 'https://rtvelivestream.rtve.es/rtvesec/24h/24h_main.m3u8',
    poster: 'https://img.rtve.es/imagenes/24h-portada-play/01782470979604.jpg',
    website: 'https://www.rtve.es/play/24-horas/',
    description: 'Canal de información continua de RTVE.',
  },
  {
    id: 'tdp',
    name: 'Teledeporte',
    url: 'https://rtvelivestream.rtve.es/rtvesec/tdp/tdp_main.m3u8',
    poster: 'https://img.rtve.es/imagenes/portada-tdp-play/01779976571532.jpg',
    website: 'https://www.rtve.es/play/teledeporte/',
    description: 'Deporte en directo y resúmenes de las principales competiciones.',
  },
  {
    id: 'clan',
    name: 'Clan',
    url: 'https://rtvelivestream.rtve.es/rtvesec/clan/clan_main.m3u8',
    poster: 'https://img.rtve.es/imagenes/clan/01764256276106.jpg',
    website: 'https://www.rtve.es/play/clan/',
    description: 'Canal infantil de RTVE.',
  },
];

// Catálogos publicados en Stremio. `sources` son ids de agrupadores de RTVE.
const CATALOG_DEFS = [
  {
    id: 'rtveplay-cine',
    type: 'movie',
    name: 'RTVE Play · Cine',
    mode: 'videos',
    sources: [42173],
    pages: 4,
    fullOnly: true,
  },
  {
    id: 'rtveplay-series',
    type: 'series',
    name: 'RTVE Play · Series',
    mode: 'programs',
    sources: [42170],
    pages: 4,
  },
  {
    id: 'rtveplay-documentales',
    type: 'movie',
    name: 'RTVE Play · Documentales',
    mode: 'videos',
    sources: [42171],
    pages: 4,
    fullOnly: true,
  },
  {
    id: 'rtveplay-infantil',
    type: 'series',
    name: 'RTVE Play · Infantil',
    mode: 'programs',
    sources: [42431],
    pages: 4,
  },
  {
    id: 'rtveplay-informativos',
    type: 'movie',
    name: 'RTVE Play · Informativos',
    mode: 'videos',
    sources: [39814],
    pages: 4,
    fullOnly: true,
  },
  {
    id: 'rtveplay-programas',
    type: 'movie',
    name: 'RTVE Play · Programas',
    mode: 'videos',
    sources: [42210, 42190, 42172, 42272, 42251],
    pages: 1,
    fullOnly: true,
  },
  {
    id: 'rtveplay-musica',
    type: 'movie',
    name: 'RTVE Play · Música',
    mode: 'videos',
    sources: [42192],
    pages: 2,
    fullOnly: false,
  },
  {
    id: 'rtveplay-filmoteca',
    type: 'movie',
    name: 'RTVE Play · Filmoteca',
    mode: 'videos',
    sources: [60570],
    pages: 4,
    fullOnly: false,
  },
  {
    id: 'rtveplay-deportes',
    type: 'movie',
    name: 'RTVE Play · Deportes',
    mode: 'videos',
    sources: [42191],
    pages: 3,
    fullOnly: true,
  },
  {
    id: 'rtveplay-directos',
    type: 'channel',
    name: 'RTVE Play · Directos',
    mode: 'channels',
  },
];

const SEARCH_CATALOGS = [
  {
    type: 'movie',
    id: 'rtveplay-search-movies',
    name: 'RTVE Play · Buscar películas',
    extra: [{ name: 'search', isRequired: true }],
  },
  {
    type: 'series',
    id: 'rtveplay-search-series',
    name: 'RTVE Play · Buscar series',
    extra: [{ name: 'search', isRequired: true }],
  },
];

const manifest = {
  id: 'com.betthical.rtveplay',
  version: '0.1.0',
  name: 'RTVE Play',
  description:
    'Addon no oficial para ver los directos y el catálogo público de RTVE Play en Stremio.',
  logo: ADDON_LOGO,
  resources: ['catalog', 'meta', 'stream'],
  types: ['movie', 'series', 'channel'],
  idPrefixes: ['rtveplay:', 'tt'],
  catalogs: [
    ...CATALOG_DEFS.map((catalog) => ({
      type: catalog.type,
      id: catalog.id,
      name: catalog.name,
      posterShape: 'landscape',
      extra: [{ name: 'skip' }],
    })),
    ...SEARCH_CATALOGS.map((catalog) => ({
      ...catalog,
      posterShape: 'landscape',
    })),
  ],
  behaviorHints: { adult: false },
};

const builder = new addonBuilder(manifest);

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  iexcl: '¡',
  iquest: '¿',
  laquo: '«',
  raquo: '»',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  middot: '·',
  deg: '°',
  euro: '€',
  copy: '©',
  reg: '®',
  trade: '™',
  times: '×',
  divide: '÷',
  frac12: '½',
  ordf: 'ª',
  ordm: 'º',
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  ntilde: 'ñ',
  Ntilde: 'Ñ',
  uuml: 'ü',
  Uuml: 'Ü',
  agrave: 'à',
  egrave: 'è',
  igrave: 'ì',
  ograve: 'ò',
  ugrave: 'ù',
  auml: 'ä',
  euml: 'ë',
  iuml: 'ï',
  ouml: 'ö',
  Auml: 'Ä',
  Ouml: 'Ö',
  ccedil: 'ç',
  Ccedil: 'Ç',
  szlig: 'ß',
};

function decodeEntities(value) {
  return String(value ?? '').replace(
    /&(#x?[0-9a-f]+|[a-z][a-z0-9]+);/gi,
    (match, entity) => {
      if (entity.startsWith('#')) {
        const hex = entity[1]?.toLowerCase() === 'x';
        const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
        return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : match;
      }

      return NAMED_ENTITIES[entity] ?? NAMED_ENTITIES[entity.toLowerCase()] ?? match;
    }
  );
}

function clean(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function plainText(value) {
  return decodeEntities(
    String(value ?? '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<[^>]*>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function truncate(value, max) {
  const text = clean(value);
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function parseRtveDate(value) {
  const match = String(value ?? '').match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (!match) return null;

  const date = new Date(
    Date.UTC(
      Number.parseInt(match[3], 10),
      Number.parseInt(match[2], 10) - 1,
      Number.parseInt(match[1], 10),
      Number.parseInt(match[4] || '0', 10),
      Number.parseInt(match[5] || '0', 10),
      Number.parseInt(match[6] || '0', 10)
    )
  );

  return Number.isNaN(date.getTime()) ? null : date;
}

function yearOf(value) {
  const date = parseRtveDate(value);
  return date ? String(date.getUTCFullYear()) : undefined;
}

function isoDate(value) {
  const date = parseRtveDate(value);
  return date ? date.toISOString() : undefined;
}

function runtimeOf(duration) {
  const ms = Number(duration);
  if (!Number.isFinite(ms) || ms <= 0) return undefined;
  return `${Math.max(1, Math.round(ms / 60_000))} min`;
}

function splitList(value) {
  if (Array.isArray(value)) {
    return [
      ...new Set(
        value
          .map((item) => clean(item?.name || item))
          .filter(Boolean)
      ),
    ];
  }

  return [
    ...new Set(
      String(value ?? '')
        .split(/\s*\|\s*/)
        .map(clean)
        .filter(Boolean)
    ),
  ];
}

function genresOf(item) {
  const out = [];
  if (Array.isArray(item?.generos)) {
    for (const genre of item.generos) {
      if (genre?.generoInf) out.push(clean(genre.generoInf));
      if (genre?.subGeneroInf) out.push(clean(genre.subGeneroInf));
    }
  }
  return [...new Set(out.filter(Boolean))].slice(0, 6);
}

function posterOfVideo(item) {
  return (
    item?.imageSEO ||
    item?.previews?.horizontal ||
    item?.thumbnail ||
    item?.image ||
    FALLBACK_POSTER
  );
}

function backgroundOfVideo(item) {
  return (
    item?.previews?.horizontal ||
    item?.imageSEO ||
    item?.thumbnail ||
    item?.image ||
    FALLBACK_POSTER
  );
}

function posterOfProgram(program) {
  return (
    program?.imageSEO ||
    program?.imgPoster ||
    program?.imgBackground ||
    program?.thumbnail ||
    FALLBACK_POSTER
  );
}

function backgroundOfProgram(program) {
  return (
    program?.imgBackground ||
    program?.imgPoster ||
    program?.imageSEO ||
    program?.thumbnail ||
    FALLBACK_POSTER
  );
}

function isVideoItem(item) {
  return Boolean(
    item && (item.assetType === 'video' || item.contentType === 'video')
  );
}

function isFullVideo(item) {
  const type = item?.type?.name || item?.type;
  return String(type).toLowerCase() === 'completo';
}

function isTvProgram(item) {
  return Boolean(
    item &&
      item.contentType === 'programa' &&
      String(item.htmlUrl || '').includes('/play/videos/')
  );
}

// ---------------------------------------------------------------------------
// Cinemeta e IMDb
// ---------------------------------------------------------------------------

async function fetchExternalJson(url) {
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent':
        'Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0',
    },
    signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} al pedir ${url}`);
  }

  return response.json();
}

async function getCinemetaMeta(type, imdbId) {
  return api.memo(`cinemeta:${type}:${imdbId}`, 6 * 60 * 60 * 1000, async () => {
    const data = await fetchExternalJson(
      `${CINEMETA_BASE}/meta/${type}/${imdbId}.json`
    );
    return data?.meta || null;
  });
}

function stripTitleNoise(value) {
  return clean(value)
    .replace(/\(\s*(19|20)\d{2}\s*\)/g, '')
    .replace(/\s*[-–—]\s*(19|20)\d{2}\s*$/, '')
    .trim();
}

function normalizeTitle(value) {
  return stripTitleNoise(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleScore(candidate, title) {
  const candidateTitle = normalizeTitle(candidate);
  const otherTitle = normalizeTitle(title);

  if (!candidateTitle || !otherTitle) return 0;
  if (otherTitle === candidateTitle) return 100;
  if (otherTitle.startsWith(candidateTitle) || candidateTitle.startsWith(otherTitle)) {
    return 85;
  }
  if (otherTitle.includes(candidateTitle) || candidateTitle.includes(otherTitle)) {
    return 65;
  }

  const candidateTokens = new Set(candidateTitle.split(' ').filter(Boolean));
  const otherTokens = new Set(otherTitle.split(' ').filter(Boolean));
  const intersection = [...candidateTokens].filter((token) =>
    otherTokens.has(token)
  ).length;
  const union = new Set([...candidateTokens, ...otherTokens]).size;

  return union ? Math.round(45 * (intersection / union)) : 0;
}

function extractYear(value) {
  const match = String(value ?? '').match(/\b(19|20)\d{2}\b/);
  return match ? match[0] : undefined;
}

function itemYear(item) {
  return (
    extractYear(item?.productionDate) ||
    yearOf(
      item?.dateOfEmission ||
        item?.publicationDate ||
        item?.emission ||
        item?.releaseDate
    ) ||
    extractYear(item?.releaseInfo)
  );
}

function yearScore(meta, item) {
  const metaYear = extractYear(meta?.year || meta?.releaseInfo);
  const otherYear = itemYear(item);
  if (!metaYear || !otherYear) return 0;

  const difference = Math.abs(
    Number.parseInt(metaYear, 10) - Number.parseInt(otherYear, 10)
  );
  if (difference === 0) return 15;
  if (difference <= 1) return 8;
  return -10;
}

function basicTitles(meta) {
  return [
    ...new Set(
      [meta?.name, meta?.originalName]
        .map(stripTitleNoise)
        .filter(Boolean)
    ),
  ];
}

async function getWikidataTitles(imdbId) {
  if (!/^tt\d+$/.test(imdbId)) return [];

  return api.memo(`wikidata:${imdbId}`, 24 * 60 * 60 * 1000, async () => {
    const query = `SELECT ?itemLabel ?alias WHERE {
      ?item wdt:P345 "${imdbId}".
      OPTIONAL {
        ?item skos:altLabel ?alias.
        FILTER(LANG(?alias) IN ("es", "en", "gl", "ca"))
      }
      SERVICE wikibase:label {
        bd:serviceParam wikibase:language "es,en,gl,ca".
      }
    } LIMIT 40`;

    const data = await fetchExternalJson(
      `${WIKIDATA_SPARQL}?format=json&query=${encodeURIComponent(query)}`
    );

    const titles = new Set();
    for (const row of data?.results?.bindings || []) {
      for (const key of ['itemLabel', 'alias']) {
        const value = row[key]?.value;
        if (!value) continue;

        const title = value.replace(/\s*\([^)]*\)\s*$/, '').trim();
        if (title && !/^Q\d+$/.test(title)) titles.add(title);
      }
    }

    return [...titles];
  });
}

async function allTitles(meta, imdbId) {
  const wikidata = await getWikidataTitles(imdbId).catch(() => []);
  return [...new Set([...basicTitles(meta), ...wikidata])];
}

function parseImdbVideoId(id) {
  const match = String(id).match(/^(tt\d{5,})(?::(\d+):(\d+))?$/);
  if (!match) return null;

  return {
    imdbId: match[1],
    season: match[2] ? Number.parseInt(match[2], 10) : null,
    episode: match[3] ? Number.parseInt(match[3], 10) : null,
  };
}

async function findVideoByImdb(imdbId, meta) {
  const indexed = imdbIndex.get(imdbId);
  if (indexed?.kind === 'video') return indexed.item;

  await loadMovieImdbIndex(imdbId).catch(() => {});
  const afterLoad = imdbIndex.get(imdbId);
  if (afterLoad?.kind === 'video') return afterLoad.item;

  let best = null;
  const candidates = await allTitles(meta, imdbId);

  for (const candidate of candidates) {
    let results = [];
    try {
      results = await api.searchContents(candidate, 40);
    } catch {
      continue;
    }

    for (const item of results) {
      if (!isVideoItem(item)) continue;
      if (item.idImdb && item.idImdb !== imdbId) continue;

      const exact = item.idImdb === imdbId;
      const title = titleScore(candidate, item.title || item.longTitle);
      const year = yearScore(meta, item);

      // Sin idImdb exacto exigimos título prácticamente idéntico, vídeo
      // completo y un año compatible. Así evitamos mapear un tráiler o un
      // programa que solo menciona la película.
      if (!exact && (!isFullVideo(item) || title < 95 || year < 0)) {
        continue;
      }

      const score =
        (exact ? 200 : 0) +
        title +
        year +
        (isFullVideo(item) ? 10 : 0);
      if (!best || score > best.score) best = { item, score };
    }
  }

  return best && best.score >= 100 ? best.item : null;
}

async function findProgramByImdb(imdbId, meta) {
  let best = null;
  const candidates = await allTitles(meta, imdbId);

  for (const candidate of candidates) {
    let results = [];
    try {
      results = await api.searchPrograms(candidate, 40);
    } catch {
      continue;
    }

    for (const item of results) {
      if (!isTvProgram(item)) continue;
      if (item.idImdb && item.idImdb !== imdbId) continue;

      const exact = item.idImdb === imdbId;
      const title = titleScore(candidate, item.name || item.longTitle);
      const year = yearScore(meta, item);

      if (!exact && (title < 95 || year < 0)) continue;

      const score = (exact ? 200 : 0) + title + year;
      if (!best || score > best.score) best = { item, score };
    }
  }

  if (best && best.score >= 100) return best.item;

  const indexed = imdbIndex.get(imdbId);
  if (indexed?.kind === 'program') return indexed.item;

  await loadSeriesImdbIndex(imdbId).catch(() => {});
  const afterLoad = imdbIndex.get(imdbId);
  return afterLoad?.kind === 'program' ? afterLoad.item : null;
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;

  const workers = Array.from(
    { length: Math.min(Math.max(limit, 1), items.length) },
    async () => {
      while (true) {
        const index = next;
        next += 1;
        if (index >= items.length) return;
        results[index] = await fn(items[index], index);
      }
    }
  );

  await Promise.all(workers);
  return results;
}

function sortEpisodes(items) {
  return [...items].sort((a, b) => {
    const episodeA = Number(a.episode);
    const episodeB = Number(b.episode);

    if (
      Number.isFinite(episodeA) &&
      Number.isFinite(episodeB) &&
      episodeA !== episodeB &&
      episodeA > 0 &&
      episodeB > 0
    ) {
      return episodeA - episodeB;
    }

    const dateA = parseRtveDate(a.dateOfEmission || a.publicationDate)?.getTime();
    const dateB = parseRtveDate(b.dateOfEmission || b.publicationDate)?.getTime();
    const timeA = Number.isFinite(dateA) ? dateA : Number.MAX_SAFE_INTEGER;
    const timeB = Number.isFinite(dateB) ? dateB : Number.MAX_SAFE_INTEGER;
    return timeA - timeB;
  });
}

async function findEpisode(program, season, episode) {
  const detail = await api.getProgram(program.id);
  if (!detail) return null;

  const seasons = Array.isArray(detail.seasons)
    ? [...detail.seasons].sort(
        (a, b) => Number(a.orden) - Number(b.orden)
      )
    : [];

  let targetSeason = seasons.find(
    (item) => Number(item.orden) === season
  );
  if (!targetSeason) targetSeason = seasons[season - 1];

  if (targetSeason) {
    const items = await api
      .getSeasonVideos(detail.id, targetSeason.id, 2)
      .catch(() => []);
    const sorted = sortEpisodes(items);
    const match = sorted.find((item) => Number(item.episode) === episode);
    return match || sorted[episode - 1] || null;
  }

  const items = await api.getProgramVideos(detail.id, 2).catch(() => []);
  const sorted = sortEpisodes(items);
  const match = sorted.find(
    (item) =>
      Number(item.temporadaOrden) === season &&
      Number(item.episode) === episode
  );
  return match || sorted[episode - 1] || null;
}

async function resolveImdbStream(type, id) {
  const parsed = parseImdbVideoId(id);
  if (!parsed) return null;
  if (type !== 'movie' && type !== 'series') return null;
  if (type === 'movie' && parsed.season !== null) return null;
  if (
    type === 'series' &&
    (parsed.season === null || parsed.episode === null)
  ) {
    return null;
  }

  const meta = await getCinemetaMeta(type, parsed.imdbId);
  if (!meta) return null;

  return api.memo(
    `imdb-map:${type}:${parsed.imdbId}:${parsed.season ?? ''}:${
      parsed.episode ?? ''
    }`,
    6 * 60 * 60 * 1000,
    async () => {
      if (type === 'movie') {
        const video = await findVideoByImdb(parsed.imdbId, meta);
        return video ? { videoId: video.id } : null;
      }

      const program = await findProgramByImdb(parsed.imdbId, meta);
      if (!program) return null;

      const episode = await findEpisode(
        program,
        parsed.season,
        parsed.episode
      );
      return episode ? { videoId: episode.id } : null;
    }
  );
}

// ---------------------------------------------------------------------------
// Catálogos
// ---------------------------------------------------------------------------

const catalogCache = new Map(); // id -> { items, expiresAt }
const catalogPromises = new Map(); // id -> Promise
const imdbIndex = new Map(); // imdbId -> { kind, item }

function rememberImdb(item, kind) {
  const imdbId = item?.idImdb;
  if (!imdbId || !/^tt\d+$/.test(imdbId)) return;

  const previous = imdbIndex.get(imdbId);
  if (!previous) {
    imdbIndex.set(imdbId, { kind, item });
    return;
  }

  // Para películas, prefiere el vídeo completo frente a un tráiler o fragmento.
  if (
    kind === 'video' &&
    previous.kind === 'video' &&
    isFullVideo(item) &&
    !isFullVideo(previous.item)
  ) {
    imdbIndex.set(imdbId, { kind, item });
    return;
  }

  // Para series, prefiere una serie real frente a un spin-off o programa
  // de entretenimiento que comparta el mismo idImdb.
  if (kind === 'program' && previous.kind === 'program') {
    const priority = (value) => {
      const type = String(value?.programType || '');
      if (/^series/i.test(type)) return 3;
      if (/infantil|documental|informativ/i.test(type)) return 2;
      return 1;
    };

    if (priority(item) > priority(previous.item)) {
      imdbIndex.set(imdbId, { kind, item });
    }
  }
}

function catalogDef(id) {
  return CATALOG_DEFS.find((definition) => definition.id === id) || null;
}

async function loadMovieImdbIndex(imdbId) {
  for (const id of ['rtveplay-cine', 'rtveplay-filmoteca']) {
    const definition = catalogDef(id);
    if (definition) await getCatalogItems(definition).catch(() => []);
    if (imdbIndex.get(imdbId)?.kind === 'video') return;
  }
}

async function loadSeriesImdbIndex(imdbId) {
  const definition = catalogDef('rtveplay-series');
  if (definition) await getCatalogItems(definition).catch(() => []);
  if (imdbIndex.get(imdbId)?.kind === 'program') return;

  const infantil = catalogDef('rtveplay-infantil');
  if (infantil && imdbIndex.get(imdbId)?.kind !== 'program') {
    await getCatalogItems(infantil).catch(() => []);
  }
}

function videoPreview(item) {
  return {
    id: `${VIDEO_PREFIX}${item.id}`,
    type: 'movie',
    name: clean(item.title || item.longTitle),
    poster: posterOfVideo(item),
    posterShape: 'landscape',
    description: truncate(
      item.shortDescription || plainText(item.description),
      300
    ),
    releaseInfo: itemYear(item),
    runtime: runtimeOf(item.duration),
    genres: genresOf(item),
  };
}

function programPreview(item) {
  return {
    id: `${PROGRAM_PREFIX}${item.id}`,
    type: 'series',
    name: clean(item.name || item.longTitle),
    poster: posterOfProgram(item),
    posterShape: 'landscape',
    description: truncate(
      decodeEntities(item.description) || plainText(item.longDescription),
      300
    ),
    releaseInfo: yearOf(item.publicationDate || item.emission),
    genres: genresOf(item),
  };
}

function channelPreview(channel) {
  return {
    id: `${LIVE_PREFIX}${channel.id}`,
    type: 'channel',
    name: channel.name,
    poster: channel.poster,
    posterShape: 'landscape',
    description: channel.description,
  };
}

async function fetchAgrupadorVideoPages(source, pages) {
  const first = await api.getAgrupadorVideos(source, 1, 30);
  if (first.items.length === 0) return [];

  const lastPage = Math.min(pages, first.totalPages || 1);
  if (lastPage <= 1) return first.items;

  const rest = await Promise.all(
    Array.from({ length: lastPage - 1 }, (_, index) =>
      api
        .getAgrupadorVideos(source, index + 2, 30)
        .catch(() => ({ items: [] }))
    )
  );

  return [first.items, ...rest.map((data) => data.items)].flat();
}

async function fetchAgrupadorProgramPages(source, pages) {
  const first = await api.getAgrupadorPrograms(source, 1, 30);
  if (first.items.length === 0) return [];

  const lastPage = Math.min(pages, first.totalPages || 1);
  if (lastPage <= 1) return first.items;

  const rest = await Promise.all(
    Array.from({ length: lastPage - 1 }, (_, index) =>
      api
        .getAgrupadorPrograms(source, index + 2, 30)
        .catch(() => ({ items: [] }))
    )
  );

  return [first.items, ...rest.map((data) => data.items)].flat();
}

async function buildVideoCatalog(def) {
  const out = [];
  const seen = new Set();

  const sourceItems = await mapLimit(def.sources, 2, async (source) => {
    try {
      return await fetchAgrupadorVideoPages(source, def.pages);
    } catch (error) {
      console.error(
        `[rtveplay] no se pudo cargar el agrupador ${source}:`,
        error.message
      );
      return [];
    }
  });

  for (const items of sourceItems) {
    for (const item of items) {
      if (!isVideoItem(item)) continue;
      if (def.fullOnly && !isFullVideo(item)) continue;
      if (seen.has(item.id)) continue;

      seen.add(item.id);
      rememberImdb(item, 'video');
      out.push(videoPreview(item));
    }
  }

  return out;
}

async function buildProgramCatalog(def) {
  const out = [];
  const seen = new Set();

  const sourceItems = await mapLimit(def.sources, 2, async (source) => {
    try {
      return await fetchAgrupadorProgramPages(source, def.pages);
    } catch (error) {
      console.error(
        `[rtveplay] no se pudo cargar el agrupador ${source}:`,
        error.message
      );
      return [];
    }
  });

  for (const items of sourceItems) {
    for (const item of items) {
      if (!isTvProgram(item)) continue;
      if (seen.has(item.id)) continue;

      seen.add(item.id);
      rememberImdb(item, 'program');
      out.push(programPreview(item));
    }
  }

  return out;
}

async function buildCatalog(def) {
  if (def.mode === 'channels') {
    return LIVE_CHANNELS.map(channelPreview);
  }
  if (def.mode === 'programs') {
    return buildProgramCatalog(def);
  }
  return buildVideoCatalog(def);
}

async function getCatalogItems(def) {
  const cached = catalogCache.get(def.id);
  if (cached && cached.expiresAt > Date.now()) return cached.items;

  const running = catalogPromises.get(def.id);
  if (running) return running;

  const promise = buildCatalog(def)
    .then((items) => {
      catalogCache.set(def.id, {
        items,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });
      return items;
    })
    .finally(() => catalogPromises.delete(def.id));

  catalogPromises.set(def.id, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// Búsqueda
// ---------------------------------------------------------------------------

async function searchLocalCatalogs(type, query) {
  const normalizedQuery = normalizeTitle(query);
  if (!normalizedQuery) return [];

  const ids =
    type === 'movie'
      ? ['rtveplay-cine', 'rtveplay-filmoteca']
      : ['rtveplay-series', 'rtveplay-infantil'];

  const results = await Promise.all(
    ids.map(async (id) => {
      const definition = catalogDef(id);
      if (!definition) return [];
      const items = await getCatalogItems(definition).catch(() => []);
      return items.filter((item) =>
        normalizeTitle(item.name).includes(normalizedQuery)
      );
    })
  );

  return results.flat().slice(0, 40);
}

async function searchByType(type, query) {
  if (type === 'movie') {
    const [local, contents] = await Promise.all([
      searchLocalCatalogs(type, query).catch(() => []),
      api.searchContents(query, 60).catch(() => []),
    ]);

    const out = [];
    const seen = new Set();

    for (const item of local) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }

    for (const item of contents) {
      if (!isVideoItem(item)) continue;
      const id = `${VIDEO_PREFIX}${item.id}`;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(videoPreview(item));
    }

    return out.slice(0, 60);
  }

  if (type === 'series') {
    const [local, programs, contents] = await Promise.all([
      searchLocalCatalogs(type, query).catch(() => []),
      api.searchPrograms(query, 60).catch(() => []),
      api.searchContents(query, 30).catch(() => []),
    ]);

    const out = [];
    const seen = new Set();

    for (const item of local) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }

    for (const item of programs) {
      if (!isTvProgram(item)) continue;
      const id = `${PROGRAM_PREFIX}${item.id}`;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(programPreview(item));
    }

    // Si la búsqueda devuelve episodios sueltos, añade también su programa.
    for (const item of contents) {
      const program = item.programInfo;
      if (!program?.id) continue;
      if (!String(program.htmlUrl || '').includes('/play/videos/')) continue;

      const id = `${PROGRAM_PREFIX}${program.id}`;
      if (seen.has(id)) continue;

      seen.add(id);
      out.push({
        id,
        type: 'series',
        name: clean(program.title),
        poster: posterOfVideo(item),
        posterShape: 'landscape',
        description: truncate(
          item.shortDescription || plainText(item.description),
          300
        ),
        releaseInfo: itemYear(item),
        genres: genresOf(item),
      });
    }

    return out.slice(0, 60);
  }

  return [];
}

// ---------------------------------------------------------------------------
// Metadatos
// ---------------------------------------------------------------------------

function videoMeta(item, type = 'movie') {
  return {
    id: `${VIDEO_PREFIX}${item.id}`,
    type,
    name: clean(item.title || item.longTitle),
    poster: posterOfVideo(item),
    posterShape: 'landscape',
    background: backgroundOfVideo(item),
    description:
      plainText(item.description) ||
      clean(item.shortDescription) ||
      undefined,
    genres: genresOf(item),
    releaseInfo: itemYear(item),
    runtime: runtimeOf(item.duration),
    cast: splitList(item.casting || item.castingIds),
    director: splitList(item.director || item.directorIds),
    website: item.htmlUrl || `${WEBSITE}v/${item.id}`,
    links: [
      {
        name: 'Abrir en RTVE Play',
        category: 'RTVE Play',
        url: item.htmlUrl || `${WEBSITE}v/${item.id}`,
      },
    ],
  };
}

async function getMovieMeta(id) {
  const item = await api.getVideo(id);
  return item ? videoMeta(item, 'movie') : null;
}

async function getSeriesMeta(id) {
  const program = await api.getProgram(id);
  if (!program) return null;

  const seasons = Array.isArray(program.seasons)
    ? [...program.seasons].sort((a, b) => Number(a.orden) - Number(b.orden))
    : [];
  const selectedSeasons = seasons.slice(0, MAX_SEASONS);

  const groups = await mapLimit(
    selectedSeasons,
    4,
    async (season, index) => {
      const items = await api
        .getSeasonVideos(program.id, season.id, 2)
        .catch(() => []);
      return { season, index, items };
    }
  );

  const videos = [];
  const seen = new Set();

  for (const { season, index, items } of groups) {
    const seasonNumber = Number(season.orden) || index + 1;
    const sorted = sortEpisodes(items);

    sorted.forEach((item, itemIndex) => {
      const videoId = `${EPISODE_PREFIX}${item.id}`;
      if (seen.has(videoId)) return;
      seen.add(videoId);

      videos.push({
        id: videoId,
        title: clean(item.title) || `Episodio ${itemIndex + 1}`,
        season: seasonNumber,
        episode: Number(item.episode) || itemIndex + 1,
        released: isoDate(item.dateOfEmission || item.publicationDate),
        thumbnail: posterOfVideo(item),
        overview: truncate(
          item.shortDescription || plainText(item.description),
          1200
        ),
      });
    });
  }

  // Programas sin temporadas (películas de TV, especiales, etc.).
  if (videos.length === 0) {
    const items = await api.getProgramVideos(program.id, 2).catch(() => []);
    const sorted = sortEpisodes(items);

    sorted.forEach((item, index) => {
      const videoId = `${EPISODE_PREFIX}${item.id}`;
      if (seen.has(videoId)) return;
      seen.add(videoId);

      videos.push({
        id: videoId,
        title: clean(item.title) || `Episodio ${index + 1}`,
        season: 1,
        episode: Number(item.episode) || index + 1,
        released: isoDate(item.dateOfEmission || item.publicationDate),
        thumbnail: posterOfVideo(item),
        overview: truncate(
          item.shortDescription || plainText(item.description),
          1200
        ),
      });
    });
  }

  videos.sort(
    (a, b) => a.season - b.season || a.episode - b.episode
  );

  const years = [
    ...new Set(
      videos
        .map((video) =>
          video.released ? new Date(video.released).getUTCFullYear() : null
        )
        .filter((year) => Number.isFinite(year))
    ),
  ].sort((a, b) => a - b);

  let releaseInfo = yearOf(program.publicationDate || program.emission);
  if (years.length > 0) {
    const first = years[0];
    const last = years[years.length - 1];
    releaseInfo = first === last ? String(first) : `${first}-${last}`;
  }

  return {
    id: `${PROGRAM_PREFIX}${program.id}`,
    type: 'series',
    name: clean(program.name || program.longTitle),
    poster: posterOfProgram(program),
    posterShape: 'landscape',
    background: backgroundOfProgram(program),
    description:
      decodeEntities(clean(program.description)) ||
      plainText(program.longDescription) ||
      undefined,
    genres: genresOf(program),
    releaseInfo,
    cast: splitList(program.casting || program.castingIds),
    director: splitList(program.director || program.directorIds),
    website: program.htmlUrl || `${WEBSITE}`,
    videos: videos.slice(0, MAX_EPISODES),
    links: [
      {
        name: 'Abrir en RTVE Play',
        category: 'RTVE Play',
        url: program.htmlUrl || WEBSITE,
      },
    ],
  };
}

async function getSeriesMetaForEpisode(id) {
  const item = await api.getVideo(id);
  if (!item) return null;

  if (item.programInfo?.id) {
    return getSeriesMeta(item.programInfo.id);
  }

  return {
    id: `${PROGRAM_PREFIX}${item.id}`,
    type: 'series',
    name: clean(item.title || item.longTitle),
    poster: posterOfVideo(item),
    posterShape: 'landscape',
    background: backgroundOfVideo(item),
    description: plainText(item.description) || clean(item.shortDescription),
    genres: genresOf(item),
    releaseInfo: itemYear(item),
    videos: [
      {
        id: `${EPISODE_PREFIX}${item.id}`,
        title: clean(item.title) || 'Episodio 1',
        season: 1,
        episode: 1,
        released: isoDate(item.dateOfEmission || item.publicationDate),
        thumbnail: posterOfVideo(item),
        overview: truncate(
          item.shortDescription || plainText(item.description),
          1200
        ),
      },
    ],
  };
}

function getChannelMeta(id) {
  const channel = LIVE_CHANNELS.find((item) => item.id === id);
  if (!channel) return null;

  return {
    id: `${LIVE_PREFIX}${channel.id}`,
    type: 'channel',
    name: channel.name,
    poster: channel.poster,
    posterShape: 'landscape',
    background: channel.poster,
    description: channel.description,
    website: channel.website,
    links: [
      {
        name: 'Abrir en RTVE Play',
        category: 'RTVE Play',
        url: channel.website,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Streams
// ---------------------------------------------------------------------------

function externalStream(item, reason) {
  const hasDrm = item?.hasDRM === true;
  const paid = item?.paidContent === true;

  return {
    name: 'RTVE Play',
    title: paid
      ? 'RTVE Play+ · Abrir en RTVE Play (navegador)'
      : hasDrm
        ? 'DRM · Abrir en RTVE Play (navegador)'
        : 'Abrir en RTVE Play (navegador)',
    description:
      reason ||
      (paid
        ? 'Contenido de RTVE Play+. Stremio no puede acceder a la suscripción; ábrelo en RTVE Play.'
        : 'Stremio no puede reproducir este contenido. Ábrelo en el reproductor oficial de RTVE Play.'),
    externalUrl: item?.htmlUrl || `${WEBSITE}v/${item?.id ?? ''}`,
  };
}

async function getStreamsForVideo(videoId, type) {
  const item = await api.getVideo(videoId);
  if (!item) return [];

  const hasDrm = item.hasDRM === true;
  const paid = item.paidContent === true;
  const streams = [];

  if (!paid && !(hasDrm && DRM_FALLBACK === 'never')) {
    try {
      const urls = await png.resolveStreamUrls(item.id);
      const picked = png.pickStreamUrl(urls);

      if (picked) {
        const hints = { notWebReady: false };
        if (type === 'series') hints.bingeGroup = 'rtveplay-series';
        else if (type === 'movie') hints.bingeGroup = 'rtveplay-movies';

        streams.push({
          name: 'RTVE Play',
          title: picked.type === 'hls' ? 'HLS' : picked.type.toUpperCase(),
          description: hasDrm
            ? 'Variante HLS pública de RTVE Play.'
            : undefined,
          url: picked.url,
          behaviorHints: hints,
        });
      }
    } catch (error) {
      console.error(
        `[rtveplay] no se pudo resolver el stream de ${item.id}:`,
        error.message
      );
    }
  }

  if (streams.length === 0) {
    streams.push(
      externalStream(
        item,
        paid
          ? 'Contenido de RTVE Play+. Stremio no puede acceder a la suscripción; ábrelo en RTVE Play.'
          : hasDrm && DRM_FALLBACK === 'never'
            ? 'Contenido marcado como DRM. Stremio no puede reproducirlo; ábrelo en RTVE Play.'
            : 'No se pudo resolver el stream público. Ábrelo en RTVE Play.'
      )
    );
  }

  return streams;
}

function getChannelStreams(id) {
  const channel = LIVE_CHANNELS.find((item) => item.id === id);
  if (!channel) return [];

  return [
    {
      name: 'RTVE Play',
      title: `${channel.name} · En directo`,
      url: channel.url,
      behaviorHints: {
        notWebReady: false,
        bingeGroup: 'rtveplay-live',
      },
    },
  ];
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

builder.defineCatalogHandler(async ({ type, id, extra }) => {
  const search =
    typeof extra?.search === 'string' ? extra.search.trim().slice(0, 100) : '';

  try {
    if (search) {
      if (search.length < 2) return { metas: [], cacheMaxAge: 60 };
      const metas = await searchByType(type, search);
      return { metas, cacheMaxAge: 300 };
    }

    if (id.startsWith('rtveplay-search-')) return { metas: [] };

    const definition = CATALOG_DEFS.find(
      (catalog) => catalog.id === id && catalog.type === type
    );
    if (!definition) return { metas: [] };

    const skip = Math.max(
      0,
      Number.parseInt(String(extra?.skip ?? '0'), 10) || 0
    );
    const items = await getCatalogItems(definition);

    return {
      metas: items.slice(skip, skip + 100),
      cacheMaxAge: 300,
    };
  } catch (error) {
    console.error('[rtveplay] error en el catálogo', type, id, error.message);
    return { metas: [], cacheMaxAge: 60 };
  }
});

builder.defineMetaHandler(async ({ type, id }) => {
  try {
    if (type === 'movie' && id.startsWith(VIDEO_PREFIX)) {
      return {
        meta: await getMovieMeta(id.slice(VIDEO_PREFIX.length)),
        cacheMaxAge: 3600,
      };
    }

    if (type === 'series' && id.startsWith(PROGRAM_PREFIX)) {
      return {
        meta: await getSeriesMeta(id.slice(PROGRAM_PREFIX.length)),
        cacheMaxAge: 3600,
      };
    }

    if (type === 'series' && id.startsWith(EPISODE_PREFIX)) {
      return {
        meta: await getSeriesMetaForEpisode(
          id.slice(EPISODE_PREFIX.length)
        ),
        cacheMaxAge: 3600,
      };
    }

    if (type === 'channel' && id.startsWith(LIVE_PREFIX)) {
      return {
        meta: getChannelMeta(id.slice(LIVE_PREFIX.length)),
        cacheMaxAge: 3600,
      };
    }

    return { meta: null };
  } catch (error) {
    console.error('[rtveplay] error en los metadatos', type, id, error.message);
    return { meta: null };
  }
});

builder.defineStreamHandler(async ({ type, id }) => {
  try {
    if (/^tt\d{5,}(?::\d+:\d+)?$/.test(id)) {
      const mapped = await resolveImdbStream(type, id);
      if (!mapped) return { streams: [], cacheMaxAge: 60 };

      return {
        streams: await getStreamsForVideo(
          mapped.videoId,
          type === 'series' ? 'series' : 'movie'
        ),
        cacheMaxAge: 300,
      };
    }

    if (type === 'channel' && id.startsWith(LIVE_PREFIX)) {
      return {
        streams: getChannelStreams(id.slice(LIVE_PREFIX.length)),
        cacheMaxAge: 300,
      };
    }

    if (id.startsWith(EPISODE_PREFIX)) {
      return {
        streams: await getStreamsForVideo(
          id.slice(EPISODE_PREFIX.length),
          'series'
        ),
        cacheMaxAge: 300,
      };
    }

    if (id.startsWith(VIDEO_PREFIX)) {
      return {
        streams: await getStreamsForVideo(
          id.slice(VIDEO_PREFIX.length),
          'movie'
        ),
        cacheMaxAge: 300,
      };
    }

    if (id.startsWith(PROGRAM_PREFIX)) {
      const meta = await getSeriesMeta(id.slice(PROGRAM_PREFIX.length));
      const first = meta?.videos?.[0]?.id;
      if (!first?.startsWith(EPISODE_PREFIX)) return { streams: [] };

      return {
        streams: await getStreamsForVideo(
          first.slice(EPISODE_PREFIX.length),
          'series'
        ),
        cacheMaxAge: 300,
      };
    }

    if (/^\d+$/.test(id)) {
      return {
        streams: await getStreamsForVideo(id, 'movie'),
        cacheMaxAge: 300,
      };
    }

    return { streams: [] };
  } catch (error) {
    console.error('[rtveplay] error en los streams', type, id, error.message);
    return { streams: [], cacheMaxAge: 60 };
  }
});

module.exports = builder;
