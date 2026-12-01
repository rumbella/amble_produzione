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

let cache: { at: number; data: NowPlayingLive } | null = null;
const artCache = new Map<string, string | null>();

export function splitTitle(raw: string): { artist: string | null; title: string | null } {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean || NOT_A_SONG.test(clean)) return { artist: null, title: null };
  const i = clean.indexOf(' - ');
  if (i === -1) return { artist: null, title: clean };
  return { artist: clean.slice(0, i).trim() || null, title: clean.slice(i + 3).trim() || null };
}

async function findArtwork(artist: string | null, title: string | null): Promise<string | null> {
  if (!title) return null;
  const key = `${artist ?? ''}|${title}`.toLowerCase();
  if (artCache.has(key)) return artCache.get(key)!;
  let art: string | null = null;
  try {
    const term = encodeURIComponent([artist, title].filter(Boolean).join(' '));
    const r = await fetch(`https://itunes.apple.com/search?term=${term}&entity=song&limit=1&country=IT`, {
      signal: AbortSignal.timeout(3000),
    });
    if (r.ok) {
      const j = (await r.json()) as { results?: { artworkUrl100?: string }[] };
      const u = j.results?.[0]?.artworkUrl100;
      art = u ? u.replace('100x100bb', '600x600bb') : null;
    }
  } catch {
    art = null;
  }
  if (artCache.size > 500) artCache.clear();
  artCache.set(key, art);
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
  if (cache && Date.now() - cache.at < 10_000) return json(200, cache.data);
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
