// Vercel Routing Middleware (per quando la dev sostituirà il sito su Vercel): stessa logica della Edge Function Netlify.
import { findMeta, injectMeta, type ShareIndex } from './og/injectMeta';

export const config = { matcher: ['/live', '/set/:path*', '/playlist/:path*', '/podcast/:path*'] };

let cache: { at: number; data: ShareIndex } | null = null;

export default async function middleware(request: Request): Promise<Response | undefined> {
  const url = new URL(request.url);
  try {
    if (!cache || Date.now() - cache.at > 5 * 60_000) {
      const r = await fetch(`${url.origin}/share-index.json`);
      cache = { at: Date.now(), data: r.ok ? await r.json() : {} };
    }
    const meta = findMeta(cache.data, url.pathname);
    if (!meta) return undefined; // prosegue normalmente
    const page = await fetch(`${url.origin}/index.html`);
    const html = injectMeta(await page.text(), meta, `${url.origin}${url.pathname}`);
    return new Response(html, {
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate' },
    });
  } catch {
    return undefined;
  }
}
