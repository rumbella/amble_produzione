// Configurazione sponsorizzazioni e sfondi editoriali, salvata su Bunny in /config/sponsorships.json

import { HomeMediaItem, HomepageConfig } from './homepage';
import { CDN_ALLOWED_BASES, isAllowedMediaUrl, SPONSORSHIPS_CONFIG_URL } from '../lib/storage';

export { SPONSORSHIPS_CONFIG_URL };

export type BackgroundMode = 'video' | 'image' | 'slideshow';

export interface BackgroundItem {
  url: string;
  type: 'video' | 'image';
  poster?: string;
  duration?: number;
}

export interface Background {
  mode: BackgroundMode;
  items: BackgroundItem[];
  imageDuration?: number;
  overlay?: number;
}

export interface CampaignSponsor {
  name: string;
  logoUrl?: string;
  link?: string;
  label: string;
  /** 0.5–2, default 1 — vale solo per il logo nella testata della pagina programma */
  logoScale?: number;
}

export const SPONSOR_LOGO_SCALE_MIN = 0.5;
export const SPONSOR_LOGO_SCALE_MAX = 2;

export function normalizeSponsorLogoScale(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  const clamped = Math.min(Math.max(value, SPONSOR_LOGO_SCALE_MIN), SPONSOR_LOGO_SCALE_MAX);
  return Math.round(clamped * 100) / 100;
}

export interface Campaign {
  id: string;
  active: boolean;
  name: string;
  sponsor: CampaignSponsor;
  /** 'djset:<id>' | 'playlist:<id>' | 'podcast:<id>' | 'musiktalk' | 'all:djset' | 'all:playlist' | 'all:podcast' | 'all' */
  targets: string[];
  background?: Background;
  marquee?: { items: string[] };
  /** ISO string, fuso Europe/Rome */
  startsAt?: string;
  /** ISO string, fuso Europe/Rome */
  endsAt?: string;
  updatedAt?: string;
}

export interface PageBackground {
  id: string;
  active: boolean;
  name: string;
  targets: string[];
  background: Background;
  updatedAt?: string;
}

export interface SponsorshipsConfig {
  version: 1;
  updatedAt: string;
  campaigns: Campaign[];
  backgrounds: PageBackground[];
}

export const EMPTY_SPONSORSHIPS_CONFIG: SponsorshipsConfig = {
  version: 1,
  updatedAt: '',
  campaigns: [],
  backgrounds: [],
};

export const TARGET_PATTERN = /^(all|all:(djset|playlist|podcast)|musiktalk|(djset|playlist|podcast):[1-9]\d*)$/;

export function isValidTarget(target: unknown): target is string {
  return typeof target === 'string' && TARGET_PATTERN.test(target);
}

export function isSafeHttpsUrl(url?: string): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isBunnyMediaUrl(
  url?: string,
  allowedBases: readonly string[] | string = CDN_ALLOWED_BASES,
): url is string {
  const list = typeof allowedBases === 'string' ? [allowedBases] : allowedBases;
  return isAllowedMediaUrl(url, list);
}

export function hasBackgroundMedia(bg?: Background | null): bg is Background {
  return Boolean(bg && Array.isArray(bg.items) && bg.items.some((it) => Boolean(it && it.url)));
}

/** Converte un Background di pagina nel formato HomepageConfig usato da HomeBackground */
export function backgroundToHomeConfig(bg: Background): HomepageConfig {
  const validItems: HomeMediaItem[] = (bg.items ?? [])
    .filter((it) => Boolean(it && it.url))
    .map((it, idx) => ({
      id: `bg-${idx}-${it.url.slice(-16)}`,
      type: it.type,
      url: it.url,
      ...(it.poster ? { poster: it.poster } : {}),
      ...(it.duration !== undefined ? { duration: it.duration } : {}),
    }));

  const mode =
    bg.mode === 'image' && validItems.length > 0
      ? 'image'
      : bg.mode === 'video' && validItems.length > 0
        ? 'video'
        : 'slideshow';

  return {
    version: 1,
    updatedAt: '',
    mode,
    ...(mode === 'image' ? { image: { ...validItems[0], type: 'image' } } : {}),
    ...(mode === 'video' ? { video: { ...validItems[0], type: 'video' } } : {}),
    slides: validItems,
    imageDuration: bg.imageDuration ?? 8,
    overlay: bg.overlay ?? 0.6,
  };
}

export type CampaignStatus = 'active' | 'paused' | 'scheduled' | 'expired';

export function getCampaignStatus(campaign: Campaign, now: Date = new Date()): CampaignStatus {
  if (!campaign.active) return 'paused';
  const nowMs = now.getTime();
  if (campaign.startsAt) {
    const startMs = Date.parse(campaign.startsAt);
    if (!Number.isNaN(startMs) && nowMs < startMs) return 'scheduled';
  }
  if (campaign.endsAt) {
    const endMs = Date.parse(campaign.endsAt);
    if (!Number.isNaN(endMs) && nowMs > endMs) return 'expired';
  }
  return 'active';
}

export function isCampaignActiveNow(campaign: Campaign, now: Date = new Date()): boolean {
  return getCampaignStatus(campaign, now) === 'active';
}

/** Categoria di appartenenza di un targetId specifico */
export function getTargetCategory(targetId: string): 'all:djset' | 'all:playlist' | 'all:podcast' | null {
  if (targetId.startsWith('djset:')) return 'all:djset';
  if (targetId.startsWith('playlist:')) return 'all:playlist';
  if (targetId.startsWith('podcast:') || targetId === 'musiktalk') return 'all:podcast';
  if (targetId === 'all:djset' || targetId === 'all:playlist' || targetId === 'all:podcast') {
    return targetId;
  }
  return null;
}

/**
 * Priorità di corrispondenza:
 * 3 = target specifico ('djset:2', 'musiktalk', ecc.)
 * 2 = categoria ('all:djset', 'all:playlist', 'all:podcast')
 * 1 = globale ('all')
 * 0 = nessuna corrispondenza
 */
export function getTargetMatchRank(targets: string[], targetId: string): 3 | 2 | 1 | 0 {
  if (!targetId || !Array.isArray(targets) || targets.length === 0) return 0;
  if (targets.includes(targetId)) {
    if (targetId === 'all') return 1;
    if (targetId.startsWith('all:')) return 2;
    return 3;
  }
  const cat = getTargetCategory(targetId);
  if (cat && targets.includes(cat)) return 2;
  if (targets.includes('all')) return 1;
  return 0;
}

function recencyTimestamp(item: { updatedAt?: string; startsAt?: string }): number {
  if (item.updatedAt) {
    const ms = Date.parse(item.updatedAt);
    if (!Number.isNaN(ms)) return ms;
  }
  if (item.startsAt) {
    const ms = Date.parse(item.startsAt);
    if (!Number.isNaN(ms)) return ms;
  }
  return 0;
}

function compareByPriorityAndRecency<T extends { updatedAt?: string; startsAt?: string }>(
  a: { item: T; rank: number; index: number },
  b: { item: T; rank: number; index: number },
): number {
  if (b.rank !== a.rank) return b.rank - a.rank;
  const timeDiff = recencyTimestamp(b.item) - recencyTimestamp(a.item);
  if (timeDiff !== 0) return timeDiff;
  return b.index - a.index;
}

export type BackgroundSource = 'campaign' | 'editorial' | 'default';

export type PageKind = 'player' | 'list';

export interface PageDressingResult {
  campaign?: Campaign;
  editorialBackground?: PageBackground;
  background?: Background;
  backgroundSource: BackgroundSource;
  /** Tutte le campagne attive che coprono questo targetId, ordinate dalla vincente in giù */
  matchingCampaigns: Campaign[];
}

/**
 * Risolve campagna e sfondo vincente per un dato targetId.
 * La campagna attiva (`campaign`) viene sempre restituita in entrambe le modalità
 * (per striscia sponsor e logo), con priorità: specifico > categoria > all; a parità, la più recente.
 *
 * Priorità dello sfondo in base a `options.pageKind`:
 * - `'player'` (default, pagine di ascolto di singoli episodi/tracce/brani):
 *   1) sfondo della campagna sponsor attiva (se presente)
 *   2) sfondo editoriale con target specifico
 *   3) sfondo editoriale di categoria
 *   4) sfondo editoriale 'all'
 *   5) undefined (default: copertina del contenuto sfocata)
 * - `'list'` (pagine principali dei programmi/elenchi):
 *   lo sfondo della campagna viene ignorato; priorità:
 *   1) sfondo editoriale con target specifico
 *   2) sfondo editoriale di categoria
 *   3) sfondo editoriale 'all'
 *   4) undefined (default: copertina del contenuto sfocata)
 */
export function resolvePageDressing(
  config: SponsorshipsConfig,
  targetId: string,
  now: Date = new Date(),
  options: { pageKind?: PageKind } = {},
): PageDressingResult {
  if (!targetId) {
    return { backgroundSource: 'default', matchingCampaigns: [] };
  }

  const pageKind: PageKind = options.pageKind ?? 'player';

  const rankedCampaigns = (config.campaigns ?? [])
    .map((item, index) => ({
      item,
      index,
      rank: isCampaignActiveNow(item, now) ? getTargetMatchRank(item.targets, targetId) : 0,
    }))
    .filter((entry) => entry.rank > 0)
    .sort(compareByPriorityAndRecency);

  const matchingCampaigns = rankedCampaigns.map((e) => e.item);
  const campaign = matchingCampaigns[0];

  const rankedBackgrounds = (config.backgrounds ?? [])
    .map((item, index) => ({
      item,
      index,
      rank:
        item.active && hasBackgroundMedia(item.background)
          ? getTargetMatchRank(item.targets, targetId)
          : 0,
    }))
    .filter((entry) => entry.rank > 0)
    .sort(compareByPriorityAndRecency);

  const editorialBackground = rankedBackgrounds[0]?.item;

  if (pageKind === 'player' && campaign && hasBackgroundMedia(campaign.background)) {
    return {
      campaign,
      editorialBackground,
      background: campaign.background,
      backgroundSource: 'campaign',
      matchingCampaigns,
    };
  }

  if (editorialBackground && hasBackgroundMedia(editorialBackground.background)) {
    return {
      campaign,
      editorialBackground,
      background: editorialBackground.background,
      backgroundSource: 'editorial',
      matchingCampaigns,
    };
  }

  return {
    campaign,
    editorialBackground: undefined,
    background: undefined,
    backgroundSource: 'default',
    matchingCampaigns,
  };
}

function isBackgroundItem(v: unknown): v is BackgroundItem {
  if (!v || typeof v !== 'object') return false;
  const it = v as BackgroundItem;
  return (
    typeof it.url === 'string' &&
    it.url.length > 0 &&
    (it.type === 'image' || it.type === 'video') &&
    (it.poster === undefined || typeof it.poster === 'string')
  );
}

function isBackground(v: unknown): v is Background {
  if (!v || typeof v !== 'object') return false;
  const bg = v as Background;
  return (
    (bg.mode === 'video' || bg.mode === 'image' || bg.mode === 'slideshow') &&
    Array.isArray(bg.items) &&
    bg.items.every(isBackgroundItem)
  );
}

function isCampaign(v: unknown): v is Campaign {
  if (!v || typeof v !== 'object') return false;
  const c = v as Campaign;
  if (typeof c.id !== 'string' || typeof c.active !== 'boolean' || typeof c.name !== 'string') return false;
  if (!c.sponsor || typeof c.sponsor !== 'object' || typeof c.sponsor.name !== 'string') return false;
  if (!Array.isArray(c.targets) || !c.targets.every((t) => typeof t === 'string')) return false;
  if (c.background !== undefined && !isBackground(c.background)) return false;
  return true;
}

function isPageBackgroundEntry(v: unknown): v is PageBackground {
  if (!v || typeof v !== 'object') return false;
  const b = v as PageBackground;
  if (typeof b.id !== 'string' || typeof b.active !== 'boolean' || typeof b.name !== 'string') return false;
  if (!Array.isArray(b.targets) || !b.targets.every((t) => typeof t === 'string')) return false;
  return isBackground(b.background);
}

export function isSponsorshipsConfig(value: unknown): value is SponsorshipsConfig {
  if (!value || typeof value !== 'object') return false;
  const v = value as SponsorshipsConfig;
  if (!Array.isArray(v.campaigns) || !v.campaigns.every(isCampaign)) return false;
  if (!Array.isArray(v.backgrounds) || !v.backgrounds.every(isPageBackgroundEntry)) return false;
  return true;
}

export function normalizeSponsorshipsConfig(config: SponsorshipsConfig): SponsorshipsConfig {
  return {
    ...config,
    campaigns: config.campaigns.map((c) => ({
      ...c,
      sponsor: {
        ...c.sponsor,
        logoScale: normalizeSponsorLogoScale(c.sponsor.logoScale),
      },
    })),
  };
}

/**
 * Configurazione iniziale migrata dagli esempi Disclaimer già presenti nel codice
 * (Scheggia Impazzita -> podcast:5). Nessun elemento Heineken; backgrounds vuoto.
 */
export const INITIAL_SPONSORSHIPS_CONFIG: SponsorshipsConfig = {
  version: 1,
  updatedAt: '2026-12-04T00:00:00.000Z',
  campaigns: [
    {
      id: 'disclaimer-scheggia-impazzita',
      active: true,
      name: 'Disclaimer Official × Scheggia Impazzita',
      sponsor: {
        name: 'Disclaimer Official',
        logoUrl:
          'https://radioamble-cdn.b-cdn.net/Phoenix/Disclaimer/Immagini/disclaimer/Screenshot_2026-06-15_11.39.16-removebg-preview.png',
        link: 'https://disclaimerofficial.com/',
        label: 'sponsored by',
      },
      targets: ['podcast:5'],
      background: {
        mode: 'slideshow',
        items: [
          {
            url: 'https://radioamble-cdn.b-cdn.net/Phoenix/Disclaimer/Immagini/disclaimer/6P9A1302.jpg',
            type: 'image',
          },
          {
            url: 'https://radioamble-cdn.b-cdn.net/Phoenix/Disclaimer/Immagini/disclaimer/6P9A0466.jpg',
            type: 'image',
          },
          {
            url: 'https://radioamble-cdn.b-cdn.net/Phoenix/Disclaimer/Immagini/disclaimer/6P9A1066.jpg',
            type: 'image',
          },
          {
            url: 'https://radioamble-cdn.b-cdn.net/Phoenix/Disclaimer/Immagini/disclaimer/6P9A1321.jpg',
            type: 'image',
          },
          {
            url: 'https://radioamble-cdn.b-cdn.net/Phoenix/Disclaimer/Immagini/disclaimer/6P9A1781.jpg',
            type: 'image',
          },
        ],
        imageDuration: 5,
        overlay: 0.6,
      },
      marquee: {
        items: ['OFFERTO DA DISCLAIMER OFFICIAL', 'URBAN STREETWEAR & SOUND CULTURE'],
      },
      updatedAt: '2026-12-04T00:00:00.000Z',
    },
  ],
  backgrounds: [],
};
