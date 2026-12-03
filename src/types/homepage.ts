// Configurazione dello sfondo homepage, salvata su Bunny in /config/homepage.json

export type HomeMediaType = 'image' | 'video';
export type HomeBgMode = 'image' | 'video' | 'slideshow';

export interface HomeMediaItem {
  id: string;
  type: HomeMediaType;
  /** Link Bunny del file (https://radioamble-cdn.b-cdn.net/...) */
  url: string;
  /** Solo video: immagine mostrata mentre il video carica o se l'autoplay è bloccato */
  poster?: string;
  /**
   * Secondi di permanenza nello slideshow.
   * Immagini: se assente usa imageDuration. Video: se assente il video gira fino alla fine.
   */
  duration?: number;
}

export type TickerMode = 'sponsor' | 'amble' | 'messages';
export type TickerStyle = 'solid' | 'outline';

export interface TickerAmbleItem {
  text: string;
  author?: string;
}

export interface HomeTicker {
  enabled: boolean;
  mode: TickerMode;
  style: TickerStyle;
  /** Velocità costante in pixel al secondo (30–120) */
  speed: number;
  sponsorItems: string[];
  sponsorLink?: string;
  ambleItems: TickerAmbleItem[];
}

export interface HomepageConfig {
  version: 1;
  updatedAt: string;
  /** Cosa è attivo adesso in homepage */
  mode: HomeBgMode;
  /** Le tre impostazioni restano salvate tutte: cambiando modalità non si perde nulla */
  image?: HomeMediaItem;
  video?: HomeMediaItem;
  slides: HomeMediaItem[];
  /** Secondi di default per ogni immagine nello slideshow */
  imageDuration: number;
  /** Scurimento sopra lo sfondo, da 0 a 0.9 */
  overlay: number;
  /** Sponsor mostrato nel player della homepage (se assente: Disclaimer, come oggi) */
  sponsor?: HomeSponsor;
  /** Striscia scorrevole sopra il player della homepage */
  ticker?: HomeTicker;
}

export interface HomeSponsor {
  /** false = il player non mostra nessuno sponsor */
  enabled: boolean;
  /** Testo piccolo sopra il logo, es. "sponsored by" */
  label: string;
  /** Nome dello sponsor (testo alternativo del logo e tooltip) */
  name: string;
  /** Logo su Bunny, meglio PNG/SVG trasparente e chiaro (il player è scuro) */
  logoUrl: string;
  /** Sito dello sponsor (facoltativo) */
  link?: string;
  /** Dimensione del logo, da 0.5 a 2 (1 = standard) */
  scale: number;
}

export const DEFAULT_SPONSOR: HomeSponsor = {
  enabled: true,
  label: 'sponsored by',
  name: 'Disclaimer Official',
  logoUrl:
    'https://radioamble-cdn.b-cdn.net/Phoenix/Disclaimer/Immagini/disclaimer/Screenshot_2026-06-15_11.39.16-removebg-preview.png',
  link: 'https://disclaimerofficial.com/',
  // il PNG Disclaimer ha molto margine trasparente: leggermente più grande
  scale: 1.3,
};

export const DEFAULT_TICKER: HomeTicker = {
  enabled: true,
  mode: 'sponsor',
  style: 'solid',
  speed: 60,
  sponsorItems: [
    'Creatività urbana, stile senza compromessi. Esprimi la tua identità con DISCLAIMER',
    'VISITA IL SITO: WWW.DISCLAIMEROFFICIAL.COM',
    '"Non chiedere il permesso di essere te stesso."',
    'Chi si veste DISCLAIMER non ha niente da spiegare.',
  ],
  sponsorLink: 'https://disclaimerofficial.com/',
  ambleItems: [],
};

export function resolveTicker(ticker?: Partial<HomeTicker> | null): HomeTicker {
  if (!ticker || typeof ticker !== 'object') return DEFAULT_TICKER;
  const mode: TickerMode =
    ticker.mode === 'sponsor' || ticker.mode === 'amble' || ticker.mode === 'messages'
      ? ticker.mode
      : DEFAULT_TICKER.mode;
  const style: TickerStyle =
    ticker.style === 'solid' || ticker.style === 'outline' ? ticker.style : DEFAULT_TICKER.style;
  const rawSpeed = Number(ticker.speed);
  const speed = Number.isFinite(rawSpeed) ? Math.min(Math.max(rawSpeed, 30), 120) : DEFAULT_TICKER.speed;
  const sponsorItems = Array.isArray(ticker.sponsorItems)
    ? ticker.sponsorItems.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    : DEFAULT_TICKER.sponsorItems;
  const sponsorLink =
    typeof ticker.sponsorLink === 'string'
      ? ticker.sponsorLink.trim() || undefined
      : ticker.sponsorLink === undefined
        ? DEFAULT_TICKER.sponsorLink
        : undefined;
  const ambleItems = Array.isArray(ticker.ambleItems)
    ? ticker.ambleItems
        .filter((it): it is TickerAmbleItem => !!it && typeof it === 'object' && typeof it.text === 'string' && it.text.trim().length > 0)
        .map((it) => ({
          text: it.text.trim(),
          ...(typeof it.author === 'string' && it.author.trim() ? { author: it.author.trim() } : {}),
        }))
    : DEFAULT_TICKER.ambleItems;

  return {
    enabled: ticker.enabled !== false,
    mode,
    style,
    speed,
    sponsorItems,
    ...(sponsorLink ? { sponsorLink } : {}),
    ambleItems,
  };
}

export const CDN_BASE = 'https://radioamble-cdn.b-cdn.net';
export const HOMEPAGE_CONFIG_URL = `${CDN_BASE}/config/homepage.json`;

export function detectMediaType(url: string): HomeMediaType {
  return /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(url) ? 'video' : 'image';
}

/** Gli elementi effettivamente mostrati in base alla modalità scelta */
export function activeItems(config: HomepageConfig): HomeMediaItem[] {
  if (config.mode === 'image') return config.image ? [config.image] : [];
  if (config.mode === 'video') return config.video ? [config.video] : [];
  return config.slides ?? [];
}

function isItem(i: unknown): i is HomeMediaItem {
  if (!i || typeof i !== 'object') return false;
  const it = i as HomeMediaItem;
  return typeof it.url === 'string' && (it.type === 'image' || it.type === 'video');
}

/** Controllo che il JSON scaricato abbia la forma giusta e mostri almeno qualcosa */
export function isHomepageConfig(value: unknown): value is HomepageConfig {
  if (!value || typeof value !== 'object') return false;
  const v = value as HomepageConfig;
  if (!(v.mode === 'image' || v.mode === 'video' || v.mode === 'slideshow')) return false;
  if (v.image !== undefined && !isItem(v.image)) return false;
  if (v.video !== undefined && !isItem(v.video)) return false;
  if (!Array.isArray(v.slides) || !v.slides.every(isItem)) return false;
  if (v.sponsor !== undefined && (typeof v.sponsor !== 'object' || typeof v.sponsor.logoUrl !== 'string')) return false;
  if (v.ticker !== undefined && (typeof v.ticker !== 'object' || v.ticker === null)) return false;
  return activeItems(v).length > 0;
}
