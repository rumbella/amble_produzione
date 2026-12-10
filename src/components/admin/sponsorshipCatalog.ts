import { DJSET_ITEMS } from '../../data/djsets';
import { MUSIC_PLAYLISTS, PODCAST_ITEMS } from '../../data/podcasts';

export interface CatalogContentItem {
  targetId: string;
  category: 'djset' | 'playlist' | 'podcast';
  categoryLabel: string;
  title: string;
  subtitle?: string;
  imageUrl?: string;
}

export interface GlobalTargetOption {
  targetId: 'all:djset' | 'all:podcast' | 'all:playlist' | 'all';
  label: string;
  shortLabel: string;
}

export const GLOBAL_TARGET_OPTIONS: GlobalTargetOption[] = [
  { targetId: 'all:djset', label: 'Tutti i DJ set', shortLabel: 'Tutti i DJ set' },
  { targetId: 'all:podcast', label: 'Tutti i podcast (incl. Musik & Talk)', shortLabel: 'Tutti i podcast' },
  { targetId: 'all:playlist', label: 'Tutte le playlist', shortLabel: 'Tutte le playlist' },
  { targetId: 'all', label: 'Tutto (tutti i contenuti)', shortLabel: 'Tutto' },
];

const MUSIK_TALK_COVER =
  'https://radioamble-cdn.b-cdn.net/Musik%20%26%20Talk/post%20animato%20musik%26talk%20%20(5).jpg';

export const CATALOG_CONTENT_ITEMS: CatalogContentItem[] = [
  ...DJSET_ITEMS.map((d) => ({
    targetId: `djset:${d.id}`,
    category: 'djset' as const,
    categoryLabel: 'DJ Set',
    title: d.title,
    subtitle: d.author,
    imageUrl: d.imageUrl,
  })),
  ...MUSIC_PLAYLISTS.map((p) => ({
    targetId: `playlist:${p.id}`,
    category: 'playlist' as const,
    categoryLabel: 'Playlist',
    title: p.title,
    subtitle: p.author,
    imageUrl: p.imageUrl,
  })),
  ...PODCAST_ITEMS.map((p) => ({
    targetId: `podcast:${p.id}`,
    category: 'podcast' as const,
    categoryLabel: 'Podcast',
    title: p.title,
    subtitle: p.author,
    imageUrl: p.imageUrl,
  })),
  {
    targetId: 'musiktalk',
    category: 'podcast',
    categoryLabel: 'Podcast',
    title: 'Musik & Talk',
    subtitle: 'Francesco Farfa, Ricky le Roy & guests',
    imageUrl: MUSIK_TALK_COVER,
  },
];

const CONTENT_BY_TARGET = new Map<string, CatalogContentItem>(
  CATALOG_CONTENT_ITEMS.map((it) => [it.targetId, it]),
);

const GLOBAL_BY_TARGET = new Map<string, GlobalTargetOption>(
  GLOBAL_TARGET_OPTIONS.map((it) => [it.targetId, it]),
);

export function getCatalogItem(targetId: string): CatalogContentItem | undefined {
  return CONTENT_BY_TARGET.get(targetId);
}

export function formatTargetLabel(targetId: string): string {
  const globalOpt = GLOBAL_BY_TARGET.get(targetId);
  if (globalOpt) return globalOpt.shortLabel;
  const item = CONTENT_BY_TARGET.get(targetId);
  if (item) {
    return item.targetId === 'musiktalk' ? 'Musik & Talk' : `${item.categoryLabel} · ${item.title}`;
  }
  return targetId;
}

/** Espande eventuali target di categoria/globali nei contenuti reali coperti */
export function expandTargetsToContentItems(targets: string[]): CatalogContentItem[] {
  if (!Array.isArray(targets) || targets.length === 0) return [];
  const seen = new Set<string>();
  const out: CatalogContentItem[] = [];

  const addItem = (it: CatalogContentItem) => {
    if (!seen.has(it.targetId)) {
      seen.add(it.targetId);
      out.push(it);
    }
  };

  for (const t of targets) {
    if (t === 'all') {
      CATALOG_CONTENT_ITEMS.forEach(addItem);
    } else if (t === 'all:djset') {
      CATALOG_CONTENT_ITEMS.filter((i) => i.category === 'djset').forEach(addItem);
    } else if (t === 'all:playlist') {
      CATALOG_CONTENT_ITEMS.filter((i) => i.category === 'playlist').forEach(addItem);
    } else if (t === 'all:podcast') {
      CATALOG_CONTENT_ITEMS.filter((i) => i.category === 'podcast').forEach(addItem);
    } else {
      const exact = CONTENT_BY_TARGET.get(t);
      if (exact) addItem(exact);
    }
  }

  return out;
}

/* ---------- Helper date Europe/Rome ---------- */

function getRomeOffsetMinutes(utcDate: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(utcDate);

  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const hour = get('hour') === 24 ? 0 : get('hour');
  const asUtcMs = Date.UTC(get('year'), get('month') - 1, get('day'), hour, get('minute'), get('second'));
  return Math.round((asUtcMs - utcDate.getTime()) / 60_000);
}

/** Converte "YYYY-MM-DDTHH:mm" (ora locale Europe/Rome) in ISO string con offset (+01:00 o +02:00) */
export function romeLocalToIso(localValue: string): string | undefined {
  const trimmed = localValue.trim();
  if (!trimmed) return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(trimmed);
  if (!match) return undefined;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);

  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  // Due passaggi per gestire correttamente il cambio ora legale/solare
  let offsetMin = getRomeOffsetMinutes(new Date(naiveUtcMs));
  let actualUtcMs = naiveUtcMs - offsetMin * 60_000;
  offsetMin = getRomeOffsetMinutes(new Date(actualUtcMs));
  actualUtcMs = naiveUtcMs - offsetMin * 60_000;
  void actualUtcMs;

  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const offH = String(Math.floor(abs / 60)).padStart(2, '0');
  const offM = String(abs % 60).padStart(2, '0');

  return `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:00${sign}${offH}:${offM}`;
}

/** Converte una ISO string nel formato "YYYY-MM-DDTHH:mm" in ora Europe/Rome per <input type="datetime-local"> */
export function isoToRomeLocal(iso?: string): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(ms));

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`;
}

export function formatRomeDateShort(iso?: string): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}
