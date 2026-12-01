// Netlify Edge Function: inserisce titolo, descrizione e copertina nelle pagine contenuto,
// così WhatsApp, Telegram, Facebook, Instagram (DM) mostrano l'anteprima giusta.
import { findMeta, injectMeta, SHARE_PATH_RE, type ShareIndex } from '../../og/injectMeta.ts';

let cache: { at: number; data: ShareIndex } | null = null;

async function loadIndex(origin: string): Promise<ShareIndex> {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.data;
  const res = await fetch(`${origin}/share-index.json`);
  const data = res.ok ? ((await res.json()) as ShareIndex) : {};
  cache = { at: Date.now(), data };
  return data;
}

export default async (request: Request, context: { next: () => Promise<Response> }) => {
  const url = new URL(request.url);
  const response = await context.next();
  if (!SHARE_PATH_RE.test(url.pathname)) return response;
  if (!(response.headers.get('content-type') || '').includes('text/html')) return response;

  try {
    const meta = findMeta(await loadIndex(url.origin), url.pathname);
    if (!meta) return response;
    const html = injectMeta(await response.text(), meta, `${url.origin}${url.pathname}`);
    const headers = new Headers(response.headers);
    headers.delete('content-length');
    headers.set('cache-control', 'public, max-age=0, must-revalidate');
    return new Response(html, { status: response.status, headers });
  } catch {
    return response; // in caso di problemi la pagina si apre comunque, solo senza anteprima personalizzata
  }
};

export const config = { path: ['/live', '/set/*', '/playlist/*', '/podcast/*'] };
