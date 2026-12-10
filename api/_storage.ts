/**
 * Modulo centralizzato lato server per tutte le operazioni di storage e cache CDN
 * (upload, backup, lettura, purge e validazione URL media).
 *
 * Usato dalle funzioni Vercel (api/*.ts) e Netlify (netlify/functions/*.mts).
 * Il prefisso "_" impedisce a Vercel di esporre questo file come endpoint HTTP.
 *
 * Variabili d'ambiente:
 *   BUNNY_STORAGE_ZONE   nome della storage zone
 *   BUNNY_STORAGE_KEY    access key della storage zone (solo server)
 *   BUNNY_STORAGE_HOST   host API storage (default: storage.bunnycdn.com)
 *   BUNNY_API_KEY        API key account per il purge cache (solo server, opzionale)
 *   BUNNY_CDN_BASE       base URL per i nuovi file e il purge (default: https://radioamble-cdn.b-cdn.net)
 *   CDN_ALLOWED_BASES    elenco separato da virgole delle basi URL media ammesse
 *                        (default: https://radioamble-cdn.b-cdn.net,https://cdn.radioamble.live)
 */

export const DEFAULT_CDN_BASE = 'https://radioamble-cdn.b-cdn.net';
export const DEFAULT_CDN_ALLOWED_BASES: readonly string[] = [
  'https://radioamble-cdn.b-cdn.net',
  'https://cdn.radioamble.live',
];
export const DEFAULT_STORAGE_HOST = 'storage.bunnycdn.com';

const STORAGE_HOST_RE = /^[a-zA-Z0-9.-]+$/;

function isDisallowedHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h === '127.0.0.1' || h === '::1' || h === '0.0.0.0' || h === '169.254.169.254') return true;
  if (/^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  return false;
}

function normalizeHttpsBase(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed || /\s/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname || isDisallowedHost(parsed.hostname)) {
      return null;
    }
    const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

function cleanStoragePath(rawPath: string): string {
  const cleaned = rawPath.trim().replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('..') || cleaned.includes('\\') || /[\s\r\n\0]/.test(cleaned)) {
    throw new Error('Percorso storage non valido');
  }
  return cleaned;
}

function getStorageConfig() {
  const host = (process.env.BUNNY_STORAGE_HOST || DEFAULT_STORAGE_HOST).trim();
  const zone = (process.env.BUNNY_STORAGE_ZONE || '').trim();
  const key = (process.env.BUNNY_STORAGE_KEY || '').trim();

  if (!zone || !key) {
    throw new Error('Variabili storage mancanti sul server');
  }
  if (!STORAGE_HOST_RE.test(host) || host.includes('..') || isDisallowedHost(host)) {
    throw new Error('Host storage non valido');
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(zone)) {
    throw new Error('Storage zone non valida');
  }
  return { host, zone, key };
}

/** Verifica che le credenziali minime di storage siano configurate sul server. */
export function isStorageConfigured(): boolean {
  return Boolean(process.env.BUNNY_STORAGE_ZONE?.trim() && process.env.BUNNY_STORAGE_KEY?.trim());
}

/** Base CDN attiva per costruire gli URL pubblici dei nuovi file e svuotare la cache. */
export function getCdnBase(): string {
  return normalizeHttpsBase(process.env.BUNNY_CDN_BASE) ?? DEFAULT_CDN_BASE;
}

/**
 * Restituisce l'elenco normalizzato delle basi CDN ammesse (da CDN_ALLOWED_BASES,
 * oppure le due basi di default se la variabile manca). Include sempre getCdnBase().
 */
export function getAllowedCdnBases(): string[] {
  const raw = process.env.CDN_ALLOWED_BASES;
  const fromEnv = raw
    ? raw
        .split(',')
        .map(normalizeHttpsBase)
        .filter((v): v is string => Boolean(v))
    : [];

  const bases = fromEnv.length > 0 ? [...fromEnv] : [...DEFAULT_CDN_ALLOWED_BASES];
  const primary = getCdnBase();
  if (!bases.includes(primary)) {
    bases.unshift(primary);
  }
  return Array.from(new Set(bases));
}

/**
 * Valida che un URL media inizi con una qualsiasi base in CDN_ALLOWED_BASES
 * (solo https://, origine esatta, percorso non vuoto, nessun traversal "..").
 */
export function isAllowedMediaUrl(
  value: unknown,
  allowedBases: readonly string[] = getAllowedCdnBases(),
): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500 || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol !== 'https:' ||
      !parsed.hostname ||
      isDisallowedHost(parsed.hostname) ||
      parsed.pathname.length <= 1 ||
      parsed.pathname.includes('..')
    ) {
      return false;
    }
    return allowedBases.some((base) => {
      try {
        const b = new URL(base);
        if (b.protocol !== 'https:' || parsed.origin !== b.origin) return false;
        const basePath = b.pathname === '/' ? '' : b.pathname.replace(/\/+$/, '');
        return parsed.pathname.startsWith(`${basePath}/`) && parsed.pathname.length > basePath.length + 1;
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

/** Formatta l'elenco delle basi ammesse per i messaggi di errore. */
export function formatAllowedBasesHint(allowedBases: readonly string[] = getAllowedCdnBases()): string {
  return allowedBases.map((b) => `${b}/…`).join(' oppure ');
}

/** Costruisce l'URL pubblico di un file nello storage usando BUNNY_CDN_BASE (o una base specifica). */
export function publicUrl(path: string, cdnBase: string = getCdnBase()): string {
  const safePath = cleanStoragePath(path);
  const cleanBase = normalizeHttpsBase(cdnBase) ?? getCdnBase();
  return `${cleanBase}/${safePath}`;
}

/** Carica un file sullo storage remoto. */
export async function uploadFile(
  path: string,
  body: string | Uint8Array,
  contentType = 'application/octet-stream',
): Promise<void> {
  const { host, zone, key } = getStorageConfig();
  const safePath = cleanStoragePath(path);
  const res = await fetch(`https://${host}/${zone}/${safePath}`, {
    method: 'PUT',
    headers: {
      AccessKey: key,
      'Content-Type': contentType,
    },
    body,
  });
  if (!res.ok) {
    throw new Error(`Storage ha risposto ${res.status}`);
  }
}

/** Carica un oggetto JSON formattato sullo storage remoto e restituisce il testo serializzato. */
export async function uploadJson(path: string, data: unknown): Promise<string> {
  const text = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
  await uploadFile(path, text, 'application/json');
  return text;
}

/** Salva una copia di backup datata in config/backup/<name>-<timestamp>.json. */
export async function backupJson(
  name: string,
  data: unknown,
  timestampIso: string = new Date().toISOString(),
): Promise<string> {
  const safeName = name.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeName) throw new Error('Nome backup non valido');
  const stamp = timestampIso.replace(/[:.]/g, '-').replace(/[^a-zA-Z0-9_-]/g, '');
  const backupPath = `config/backup/${safeName}-${stamp}.json`;
  await uploadJson(backupPath, data);
  return backupPath;
}

/** Legge un file dallo storage remoto. Restituisce null se non esiste (404). */
export async function readFile(path: string): Promise<string | null> {
  const { host, zone, key } = getStorageConfig();
  const safePath = cleanStoragePath(path);
  const res = await fetch(`https://${host}/${zone}/${safePath}`, {
    method: 'GET',
    headers: {
      AccessKey: key,
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Storage ha risposto ${res.status}`);
  }
  return res.text();
}

/** Legge e decodifica un file JSON dallo storage remoto. Restituisce null se non esiste. */
export async function readJson<T = unknown>(path: string): Promise<T | null> {
  const text = await readFile(path);
  if (text === null) return null;
  return JSON.parse(text) as T;
}

async function purgeSingleUrl(targetUrl: string, apiKey: string): Promise<boolean> {
  if (!isAllowedMediaUrl(targetUrl)) {
    console.error(`[storage] Purge ignorato: URL non ammesso (${targetUrl})`);
    return false;
  }
  try {
    const res = await fetch(`https://api.bunny.net/purge?url=${encodeURIComponent(targetUrl)}&async=false`, {
      method: 'POST',
      headers: { AccessKey: apiKey },
    });
    if (!res.ok) {
      console.error(`[storage] Purge fallito (${res.status}) per ${targetUrl}`);
      return false;
    }
    return true;
  } catch (err) {
    console.error(`[storage] Errore purge per ${targetUrl}:`, err);
    return false;
  }
}

function extractRelativePathFromAllowedUrl(url: string, allowedBases: readonly string[]): string | null {
  try {
    const parsed = new URL(url.trim());
    for (const base of allowedBases) {
      try {
        const b = new URL(base);
        if (b.protocol !== 'https:' || parsed.origin !== b.origin) continue;
        const basePath = b.pathname === '/' ? '' : b.pathname.replace(/\/+$/, '');
        if (parsed.pathname.startsWith(`${basePath}/`) && parsed.pathname.length > basePath.length + 1) {
          return parsed.pathname.slice(basePath.length + 1);
        }
      } catch {
        continue;
      }
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Svuota la cache CDN per lo stesso percorso su OGNI base presente in CDN_ALLOWED_BASES.
 * Un errore su una base viene registrato nei log e non blocca le altre basi né il salvataggio.
 */
export async function purgePath(path: string): Promise<boolean> {
  const key = process.env.BUNNY_API_KEY?.trim();
  if (!key) return false;

  let safePath: string;
  try {
    safePath = cleanStoragePath(path);
  } catch (err) {
    console.error(`[storage] Percorso purge non valido (${path}):`, err);
    return false;
  }

  const bases = getAllowedCdnBases();
  const results = await Promise.all(
    bases.map((base) => purgeSingleUrl(publicUrl(safePath, base), key)),
  );
  return results.some(Boolean);
}

/**
 * Svuota la cache CDN per il percorso di un URL ammesso su OGNI base presente in CDN_ALLOWED_BASES.
 * Un errore su una base viene registrato nei log e non blocca le altre basi né il salvataggio.
 */
export async function purgeUrl(url: string): Promise<boolean> {
  const bases = getAllowedCdnBases();
  if (!isAllowedMediaUrl(url, bases)) {
    console.error(`[storage] Purge ignorato: URL non ammesso (${url})`);
    return false;
  }
  const relativePath = extractRelativePathFromAllowedUrl(url, bases);
  if (!relativePath) {
    console.error(`[storage] Purge ignorato: impossibile ricavare il percorso da ${url}`);
    return false;
  }
  return purgePath(relativePath);
}
