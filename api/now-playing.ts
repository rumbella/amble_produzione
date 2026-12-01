// Brano in onda sulla diretta: legge i dati dallo Shoutcast e cerca la copertina su iTunes.
// Su Netlify la usa netlify/functions/now-playing.mts; su Vercel funziona da sola come /api/now-playing.

const STATS_URL = 'https://mqugxowc-lbmedia.radioca.st/stats?sid=1&json=1';

// Titoli che NON sono un brano (jingle, nome radio, programma): in quel caso il player mostra solo "In diretta".
const NOT_A_SONG = /^(radio\s*amb|mb\s*studio|jingle|spot|pubblicit|unknown|$)/i;

export interface NowPlayingLive {
  title: string | null; // titolo del brano
  artist: string | null;
  raw: string | null; // testo originale dello stream
  artwork: string | null; // copertina (se trovata)
  listeners: number | null;
  live: boolean; // lo stream è attivo
}

const LIVE_CACHE_TTL_MS = 10_000;
const ART_CACHE_TTL_MS = 60 * 60 * 1000; // 1 ora

// Prefissi di lato/traccia: "A2. ", "B1 - ", "A1) ", "01. ", "03 - ", "A1 ", "01 "
const TRACK_PREFIX = /^(?:(?:[A-D]\d{1,2}|\d{1,2})\s*[\.\)\-][\.\)\-\s]*|(?:[A-D]\d{1,2}|0\d)\s+)/i;

let cache: { at: number; data: NowPlayingLive } | null = null;
const artCache = new Map<string, { at: number; artwork: string | null }>();

function normalizeSpacesLower(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

function stripTrackPrefix(value: string): string {
  let out = value.replace(/\s+/g, ' ').trim();
  let prev = '';
  while (out && out !== prev) {
    prev = out;
    out = out.replace(TRACK_PREFIX, '').trim();
  }
  return out;
}

function normalizeForMatch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripParentheticals(value: string): string {
  return value
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitTitle(raw: string): { artist: string | null; title: string | null } {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean || NOT_A_SONG.test(clean)) return { artist: null, title: null };

  const strippedWhole = stripTrackPrefix(clean);
  if (!strippedWhole || NOT_A_SONG.test(strippedWhole)) return { artist: null, title: null };

  const i = strippedWhole.indexOf(' - ');
  if (i === -1) return { artist: null, title: strippedWhole };

  let artist: string | null = stripTrackPrefix(strippedWhole.slice(0, i)) || null;
  let title: string | null = stripTrackPrefix(strippedWhole.slice(i + 3)) || null;

  if (!title && artist) {
    title = artist;
    artist = null;
  }
  if (!title || NOT_A_SONG.test(title)) return { artist: null, title: null };

  if (artist && normalizeSpacesLower(artist) === normalizeSpacesLower(title)) {
    artist = null;
  }

  return { artist, title };
}

interface ItunesTrackResult {
  artistName?: string;
  trackName?: string;
  artworkUrl100?: string;
}

function isReliableItunesMatch(
  reqArtistNorm: string,
  reqTitleCoreNorm: string,
  item: ItunesTrackResult,
): boolean {
  const resArtist = normalizeForMatch(item.artistName ?? '');
  const resTrack = normalizeForMatch(item.trackName ?? '');
  if (!reqArtistNorm || !reqTitleCoreNorm || !resArtist || !resTrack) return false;

  const artistMatches = resArtist.includes(reqArtistNorm) || reqArtistNorm.includes(resArtist);
  if (!artistMatches) return false;

  return resTrack.includes(reqTitleCoreNorm);
}

async function findArtwork(artist: string | null, title: string | null): Promise<string | null> {
  if (!artist || !title) return null;

  const key = `${normalizeSpacesLower(artist)}|${normalizeSpacesLower(title)}`;
  const now = Date.now();
  const cached = artCache.get(key);
  if (cached && now - cached.at < ART_CACHE_TTL_MS) {
    return cached.artwork;
  }

  const reqArtistNorm = normalizeForMatch(artist);
  const reqTitleCoreNorm = normalizeForMatch(stripParentheticals(title)) || normalizeForMatch(title);

  let art: string | null = null;
  if (reqArtistNorm && reqTitleCoreNorm) {
    try {
      const term = encodeURIComponent(`${artist} ${title}`);
      const r = await fetch(`https://itunes.apple.com/search?term=${term}&entity=song&limit=5&country=IT`, {
        signal: AbortSignal.timeout(3000),
      });
      if (r.ok) {
        const j = (await r.json()) as { results?: ItunesTrackResult[] };
        const match = (j.results ?? []).find(
          (item) => Boolean(item.artworkUrl100) && isReliableItunesMatch(reqArtistNorm, reqTitleCoreNorm, item),
        );
        art = match?.artworkUrl100 ? match.artworkUrl100.replace('100x100bb', '600x600bb') : null;
      }
    } catch {
      art = null;
    }
  }

  if (artCache.size >= 500) {
    for (const [k, entry] of artCache) {
      if (now - entry.at >= ART_CACHE_TTL_MS) artCache.delete(k);
    }
    if (artCache.size >= 500) artCache.clear();
  }
  artCache.set(key, { at: now, artwork: art });
  return art;
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      // CDN di Netlify/Vercel: 10 secondi, così anche con molti ascoltatori lo Shoutcast riceve poche richieste
      'Cache-Control': 'public, max-age=0, s-maxage=10, stale-while-revalidate=20',
      'Netlify-CDN-Cache-Control': 'public, max-age=10, stale-while-revalidate=20',
    },
  });
}

export async function GET(): Promise<Response> {
  if (cache && Date.now() - cache.at < LIVE_CACHE_TTL_MS) return json(200, cache.data);
  try {
    const r = await fetch(STATS_URL, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error(String(r.status));
    const s = (await r.json()) as { songtitle?: string; currentlisteners?: number; streamstatus?: number };
    const raw = typeof s.songtitle === 'string' ? s.songtitle : null;
    const { artist, title } = splitTitle(raw ?? '');
    const data: NowPlayingLive = {
      title,
      artist,
      raw,
      artwork: await findArtwork(artist, title),
      listeners: typeof s.currentlisteners === 'number' ? s.currentlisteners : null,
      live: s.streamstatus === 1,
    };
    cache = { at: Date.now(), data };
    return json(200, data);
  } catch {
    // se lo Shoutcast non risponde, il player mostra solo "In diretta"
    return json(200, cache?.data ?? { title: null, artist: null, raw: null, artwork: null, listeners: null, live: true });
  }
}
