/**
 * Modulo centralizzato lato client per gli URL di storage/CDN dei media e delle configurazioni.
 * Nessun'altra parte del client deve costruire a mano URL base del CDN o validare domini storage.
 */

export const LEGACY_CDN_BASE = 'https://radioamble-cdn.b-cdn.net';
export const NEW_CDN_BASE = 'https://cdn.radioamble.live';

export const DEFAULT_CDN_ALLOWED_BASES: readonly string[] = [
  LEGACY_CDN_BASE,
  NEW_CDN_BASE,
];

function normalizeHttpsBase(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed || /\s/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname) return null;
    const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

function readEnvCdnBase(): string {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  return normalizeHttpsBase(env?.VITE_CDN_BASE) ?? LEGACY_CDN_BASE;
}

function readEnvAllowedBases(primaryBase: string): readonly string[] {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  const rawList = env?.VITE_CDN_ALLOWED_BASES;
  const fromEnv = rawList
    ? rawList
        .split(',')
        .map(normalizeHttpsBase)
        .filter((v): v is string => Boolean(v))
    : [];

  const combined = [
    ...(fromEnv.length > 0 ? fromEnv : DEFAULT_CDN_ALLOWED_BASES),
    primaryBase,
  ];
  return Array.from(new Set(combined));
}

/** Base CDN attiva lato client (da VITE_CDN_BASE, default https://radioamble-cdn.b-cdn.net). */
export const CDN_BASE: string = readEnvCdnBase();

/** Elenco delle basi CDN ammesse per i link media (vecchio + nuovo dominio convivono). */
export const CDN_ALLOWED_BASES: readonly string[] = readEnvAllowedBases(CDN_BASE);

/** Costruisce un URL media relativo alla base CDN attiva. Se riceve un URL https:// assoluto lo restituisce invariato. */
export function mediaUrl(path: string, base: string = CDN_BASE): string {
  const trimmed = path.trim();
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  const cleanBase = normalizeHttpsBase(base) ?? CDN_BASE;
  const cleanPath = trimmed.replace(/^\/+/, '');
  return `${cleanBase}/${cleanPath}`;
}

/** Costruisce l'URL di un file JSON dentro /config/ sul CDN attivo. */
export function configUrl(filename: string, base: string = CDN_BASE): string {
  const cleanName = filename.trim().replace(/^\/+/, '').replace(/^config\/+/, '');
  return mediaUrl(`config/${cleanName}`, base);
}

export const HOMEPAGE_CONFIG_URL = configUrl('homepage.json');
export const SPONSORSHIPS_CONFIG_URL = configUrl('sponsorships.json');

/** Normalizza spazi non codificati nei link incollati nei form della dashboard. */
export function cleanMediaInputUrl(raw: string): string {
  return raw.trim().replace(/ /g, '%20');
}

/**
 * Verifica che un URL appartenga a una delle basi CDN ammesse (https://, origine esatta,
 * percorso non vuoto e privo di "..").
 */
export function isAllowedMediaUrl(
  url: unknown,
  allowedBases: readonly string[] = CDN_ALLOWED_BASES,
): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 500 || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.pathname.length <= 1 || parsed.pathname.includes('..')) {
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

/** Testo leggibile delle basi ammesse per i messaggi di validazione in dashboard. */
export function formatAllowedBasesHint(allowedBases: readonly string[] = CDN_ALLOWED_BASES): string {
  return allowedBases.map((b) => `${b}/…`).join(' oppure ');
}
