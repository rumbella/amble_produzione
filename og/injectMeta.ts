// Condiviso tra la Edge Function di Netlify e il Middleware di Vercel.
export interface ShareMeta {
  title: string;
  description: string;
  image: string;
  type?: 'music.song' | 'music.playlist' | 'music.radio_station' | 'website';
}
export type ShareIndex = Record<string, ShareMeta>;

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Normalizza il percorso: niente slash finale, niente query, minuscole. */
export function normalizePath(pathname: string): string {
  const p = decodeURIComponent(pathname).toLowerCase().replace(/\/+$/, '');
  return p === '' ? '/' : p;
}

/** Trova i meta: percorso esatto, altrimenti il genitore (es. brano sconosciuto -> set). */
export function findMeta(index: ShareIndex, pathname: string): ShareMeta | null {
  let p = normalizePath(pathname);
  while (p && p !== '/') {
    if (index[p]) return index[p];
    p = p.slice(0, p.lastIndexOf('/')) || '/';
  }
  return null;
}

/** Sostituisce <title> e i meta di condivisione nell'index.html della SPA. */
export function injectMeta(html: string, meta: ShareMeta, url: string): string {
  const title = `${meta.title} · Radio Amblè`;
  const tags = [
    `<meta name="description" content="${esc(meta.description)}">`,
    `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:site_name" content="Radio Amblè">`,
    `<meta property="og:type" content="${meta.type ?? 'website'}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(meta.description)}">`,
    `<meta property="og:image" content="${esc(meta.image)}">`,
    `<meta property="og:image:alt" content="${esc(meta.title)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:locale" content="it_IT">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(meta.description)}">`,
    `<meta name="twitter:image" content="${esc(meta.image)}">`,
  ].join('\n    ');

  let out = html
    // via eventuali meta generici già presenti, per non avere duplicati
    .replace(/\s*<meta\s+(?:property|name)="(?:og:[^"]+|twitter:[^"]+|description)"[^>]*>/gi, '')
    .replace(/\s*<link\s+rel="canonical"[^>]*>/gi, '');
  out = /<title>[\s\S]*?<\/title>/i.test(out)
    ? out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(title)}</title>`)
    : out.replace(/<\/head>/i, `  <title>${esc(title)}</title>\n  </head>`);
  return out.replace(/<\/head>/i, `    ${tags}\n  </head>`);
}

/** Percorsi da gestire (pagine contenuto) */
export const SHARE_PATH_RE = /^\/(live|set|playlist|podcast)(\/|$)/i;
