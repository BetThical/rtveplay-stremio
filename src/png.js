'use strict';

/**
 * Resolución de URLs de RTVE Play.
 *
 * El reproductor oficial pide un PNG a ztnr.rtve.es y dentro de sus chunks
 * tEXt lleva las URLs de los streams codificadas con una sustitución simple.
 * Este módulo replica ese proceso; no descifra DRM ni contenido protegido.
 */

const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0';

const TIMEOUT_MS = 15_000;

const cache = new Map(); // id -> { value, expiresAt }
const pending = new Map(); // id -> Promise

function memo(key, ttlMs, producer) {
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) return Promise.resolve(hit.value);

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

function isPng(buffer) {
  return (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
  );
}

function pngBufferFromResponse(buffer) {
  if (isPng(buffer)) return buffer;

  const text = buffer.toString('utf8').trim();

  const dataUri = text.match(/^data:image\/png;base64,([\s\S]+)$/i);
  if (dataUri) {
    const decoded = Buffer.from(dataUri[1], 'base64');
    if (isPng(decoded)) return decoded;
  }

  const decoded = Buffer.from(text, 'base64');
  if (isPng(decoded)) return decoded;

  throw new Error('RTVE devolvió un PNG con un formato inesperado');
}

function getAlphabet(data) {
  const alphabet = [];
  let e = 0;
  let d = 0;

  for (const char of data.toString('latin1')) {
    if (d === 0) {
      alphabet.push(char);
      d = e = (e + 1) % 4;
    } else {
      d -= 1;
    }
  }

  return alphabet;
}

function getUrl(alphabet, urlData) {
  let url = '';
  let f = 0;
  let e = 3;
  let b = 1;

  for (const char of urlData.toString('latin1')) {
    if (f === 0) {
      var l = Number.parseInt(char, 10) * 10;
      f = 1;
    } else if (e === 0) {
      l += Number.parseInt(char, 10);
      url += alphabet[l];
      e = (b + 3) % 4;
      f = 0;
      b += 1;
    } else {
      e -= 1;
    }
  }

  return url;
}

function decodePng(buffer) {
  const png = pngBufferFromResponse(buffer);
  const chunks = png.subarray(8);
  const urls = [];
  let offset = 0;

  while (offset + 8 <= chunks.length) {
    const length = chunks.readUInt32BE(offset);
    offset += 4;
    const type = chunks.toString('latin1', offset, offset + 4);
    offset += 4;

    if (type === 'IEND') break;

    const data = chunks.subarray(offset, offset + length);
    offset += length;

    if (type === 'tEXt') {
      const cleanData = Buffer.from([...data].filter(Boolean));
      const hash = cleanData.indexOf(0x23); // '#'
      const alphabetData = hash >= 0 ? cleanData.subarray(0, hash) : cleanData;
      const rest = hash >= 0 ? cleanData.subarray(hash + 1) : Buffer.alloc(0);
      const separator = rest.lastIndexOf('%%');
      const quality =
        separator >= 0 ? rest.subarray(0, separator).toString('latin1') : '';
      const urlData = separator >= 0 ? rest.subarray(separator + 2) : rest;

      try {
        const url = getUrl(getAlphabet(alphabetData), urlData);
        if (/^https?:\/\//i.test(url)) {
          urls.push({ quality, url });
        }
      } catch {
        // Chunk no reconocido; se ignora.
      }
    }

    offset += 4; // CRC
  }

  return urls;
}

async function fetchPng(id, manager) {
  const url = `https://ztnr.rtve.es/ztnr/movil/thumbnail/${manager}/videos/${id}.png?q=v2`;

  const response = await fetch(url, {
    headers: {
      Accept: 'image/png,image/*,*/*;q=0.8',
      'Accept-Language': 'es-ES,es;q=0.9,en;q=0.5',
      Referer: 'https://www.rtve.es/play/',
      'User-Agent': USER_AGENT,
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`RTVE ztnr HTTP ${response.status} para ${id}`);
  }

  return Buffer.from(await response.arrayBuffer());
}

async function resolveStreamUrls(id) {
  return memo(`png:${id}`, 5 * 60 * 1000, async () => {
    const managers = ['rtveplayw', 'rtveplaym', 'default'];
    let lastError = null;

    for (const manager of managers) {
      try {
        const buffer = await fetchPng(id, manager);
        const urls = decodePng(buffer);
        if (urls.length > 0) {
          const seen = new Set();
          return urls.filter(({ url }) => {
            if (seen.has(url)) return false;
            seen.add(url);
            return true;
          });
        }
      } catch (error) {
        lastError = error;
      }
    }

    throw lastError || new Error(`RTVE no devolvió streams para ${id}`);
  });
}

function pickStreamUrl(urls) {
  if (!Array.isArray(urls) || urls.length === 0) return null;

  const candidates = urls.map((entry) =>
    typeof entry === 'string' ? { quality: '', url: entry } : entry
  );

  const hls =
    candidates.find(({ url }) => /\/video\.m3u8(\?|$)/i.test(url)) ||
    candidates.find(({ url }) => /\.m3u8(\?|$)/i.test(url));

  if (hls) return { ...hls, type: 'hls' };

  const dash = candidates.find(({ url }) => /\.mpd(\?|$)/i.test(url));
  if (dash) return { ...dash, type: 'dash' };

  const mp4 = candidates.find(({ url }) => /\.mp4(\?|$)/i.test(url));
  if (mp4) return { ...mp4, type: 'mp4' };

  return null;
}

module.exports = {
  decodePng,
  pickStreamUrl,
  resolveStreamUrls,
};
