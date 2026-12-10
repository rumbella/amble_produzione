// Salva la configurazione delle sponsorizzazioni e degli sfondi editoriali su Bunny Storage.
// Su Netlify la usa netlify/functions/sponsorships.mts; su Vercel funziona da sola come /api/sponsorships.
// Le credenziali Bunny e la password admin restano solo qui sul server.

import { createHash, timingSafeEqual } from 'node:crypto';

const CONFIG_PATH = 'config/sponsorships.json';
const MAX_CAMPAIGNS = 50;
const MAX_BACKGROUNDS = 100;
const MAX_TARGETS = 100;
const MAX_BG_ITEMS = 30;
const MAX_MARQUEE_ITEMS = 30;
const TARGET_PATTERN = /^(all|all:(djset|playlist|podcast)|musiktalk|(djset|playlist|podcast):[1-9]\d*)$/;

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function sameSecret(a: string, b: string) {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

function isBunnyUrl(value: unknown, cdnOrigin: string): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500 || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      parsed.origin === cdnOrigin &&
      parsed.pathname.length > 1 &&
      !parsed.pathname.includes('..')
    );
  } catch {
    return false;
  }
}

function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 300 || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function cleanIsoDate(value: unknown, label: string): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') throw new Error(`${label}: data non valida`);
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 40) throw new Error(`${label}: data non valida`);
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) throw new Error(`${label}: formato data ISO non valido`);
  return trimmed;
}

function cleanTargets(raw: unknown, label: string): string[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error(`${label}: seleziona almeno un contenuto`);
  }
  if (raw.length > MAX_TARGETS) {
    throw new Error(`${label}: massimo ${MAX_TARGETS} contenuti`);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const t = raw[i];
    if (typeof t !== 'string' || !TARGET_PATTERN.test(t)) {
      throw new Error(`${label}: target non valido ("${String(t)}")`);
    }
    if (!seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}

function cleanBackground(raw: unknown, label: string, cdnOrigin: string, cdnBase: string) {
  if (!raw || typeof raw !== 'object') {
    throw new Error(`${label}: sfondo mancante`);
  }
  const bg = raw as Record<string, unknown>;
  const mode = bg.mode;
  if (mode !== 'video' && mode !== 'image' && mode !== 'slideshow') {
    throw new Error(`${label}: modalità sfondo non valida`);
  }

  const rawItems = Array.isArray(bg.items) ? bg.items : [];
  if (rawItems.length === 0) {
    throw new Error(`${label}: aggiungi almeno un media allo sfondo`);
  }
  if (rawItems.length > MAX_BG_ITEMS) {
    throw new Error(`${label}: massimo ${MAX_BG_ITEMS} media nello sfondo`);
  }

  const items = rawItems.map((entry, idx) => {
    if (!entry || typeof entry !== 'object') {
      throw new Error(`${label}: media #${idx + 1} non valido`);
    }
    const it = entry as Record<string, unknown>;
    if (!isBunnyUrl(it.url, cdnOrigin)) {
      throw new Error(`${label}: il media #${idx + 1} deve essere un link Bunny (${cdnBase}/…)`);
    }
    const type = it.type;
    if (type !== 'image' && type !== 'video') {
      throw new Error(`${label}: tipo del media #${idx + 1} non valido`);
    }
    if (mode === 'image' && type !== 'image') {
      throw new Error(`${label}: in modalità immagine il media deve essere un’immagine`);
    }
    if (mode === 'video' && type !== 'video') {
      throw new Error(`${label}: in modalità video il media deve essere un video`);
    }

    let poster: string | undefined;
    if (it.poster !== undefined && it.poster !== null && it.poster !== '') {
      if (!isBunnyUrl(it.poster, cdnOrigin)) {
        throw new Error(`${label}: il poster del media #${idx + 1} deve essere un link Bunny`);
      }
      poster = it.poster.trim();
    }

    let duration: number | undefined;
    if (it.duration !== undefined && it.duration !== null && it.duration !== '') {
      const n = Number(it.duration);
      if (!Number.isFinite(n) || n < 2 || n > 600) {
        throw new Error(`${label}: la durata del media #${idx + 1} deve essere tra 2 e 600 secondi`);
      }
      duration = Math.round(n);
    }

    return {
      url: it.url.trim(),
      type,
      ...(poster ? { poster } : {}),
      ...(duration !== undefined ? { duration } : {}),
    };
  });

  let imageDuration: number | undefined;
  if (bg.imageDuration !== undefined && bg.imageDuration !== null && bg.imageDuration !== '') {
    const n = Number(bg.imageDuration);
    if (!Number.isFinite(n) || n < 3 || n > 120) {
      throw new Error(`${label}: la durata immagini deve essere tra 3 e 120 secondi`);
    }
    imageDuration = Math.round(n);
  }

  let overlay: number | undefined;
  if (bg.overlay !== undefined && bg.overlay !== null && bg.overlay !== '') {
    const n = Number(bg.overlay);
    if (!Number.isFinite(n) || n < 0 || n > 0.9) {
      throw new Error(`${label}: lo scurimento deve essere tra 0 e 0.9`);
    }
    overlay = Math.round(n * 100) / 100;
  }

  return {
    mode,
    items,
    ...(imageDuration !== undefined ? { imageDuration } : {}),
    ...(overlay !== undefined ? { overlay } : {}),
  };
}

function cleanId(raw: unknown, fallbackPrefix: string, idx: number, seen: Set<string>): string {
  const candidate =
    typeof raw === 'string' && raw.trim()
      ? raw.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 60)
      : `${fallbackPrefix}-${Date.now()}-${idx}`;
  let id = candidate || `${fallbackPrefix}-${idx}`;
  let suffix = 1;
  while (seen.has(id)) {
    id = `${candidate.slice(0, 52)}-${suffix}`;
    suffix += 1;
  }
  seen.add(id);
  return id;
}

function cleanSponsorshipsConfig(input: unknown, cdnBase: string) {
  if (!input || typeof input !== 'object') throw new Error('Dati mancanti');
  const raw = input as Record<string, unknown>;
  const cdnOrigin = new URL(cdnBase).origin;

  const rawCampaigns = Array.isArray(raw.campaigns) ? raw.campaigns : [];
  if (rawCampaigns.length > MAX_CAMPAIGNS) {
    throw new Error(`Massimo ${MAX_CAMPAIGNS} campagne consentite`);
  }

  const rawBackgrounds = Array.isArray(raw.backgrounds) ? raw.backgrounds : [];
  if (rawBackgrounds.length > MAX_BACKGROUNDS) {
    throw new Error(`Massimo ${MAX_BACKGROUNDS} sfondi editoriali consentiti`);
  }

  const nowIso = new Date().toISOString();
  const seenCampaignIds = new Set<string>();

  const campaigns = rawCampaigns.map((entry, idx) => {
    const label = `Campagna #${idx + 1}`;
    if (!entry || typeof entry !== 'object') throw new Error(`${label}: formato non valido`);
    const c = entry as Record<string, unknown>;

    const id = cleanId(c.id, 'camp', idx, seenCampaignIds);
    const active = Boolean(c.active);
    const name = typeof c.name === 'string' ? c.name.trim() : '';
    if (!name) throw new Error(`${label}: inserisci un nome interno`);
    if (name.length > 120) throw new Error(`${label}: il nome supera i 120 caratteri`);

    if (!c.sponsor || typeof c.sponsor !== 'object') {
      throw new Error(`${label}: dati sponsor mancanti`);
    }
    const sp = c.sponsor as Record<string, unknown>;
    const sponsorName = typeof sp.name === 'string' ? sp.name.trim() : '';
    if (!sponsorName) throw new Error(`${label}: inserisci il nome dello sponsor`);
    if (sponsorName.length > 80) throw new Error(`${label}: il nome sponsor supera gli 80 caratteri`);

    const sponsorLabel = typeof sp.label === 'string' ? sp.label.trim() : '';
    if (sponsorLabel.length > 40) throw new Error(`${label}: l’etichetta sponsor supera i 40 caratteri`);

    let logoUrl: string | undefined;
    if (sp.logoUrl !== undefined && sp.logoUrl !== null && sp.logoUrl !== '') {
      if (!isBunnyUrl(sp.logoUrl, cdnOrigin)) {
        throw new Error(`${label}: il logo sponsor deve essere un link Bunny (${cdnBase}/…)`);
      }
      logoUrl = sp.logoUrl.trim();
    }

    let link: string | undefined;
    if (sp.link !== undefined && sp.link !== null && sp.link !== '') {
      if (!isHttpsUrl(sp.link)) {
        throw new Error(`${label}: il link sponsor deve iniziare con https://`);
      }
      link = sp.link.trim();
    }

    const targets = cleanTargets(c.targets, label);

    let background: ReturnType<typeof cleanBackground> | undefined;
    if (c.background !== undefined && c.background !== null) {
      const maybeItems = (c.background as Record<string, unknown>).items;
      if (Array.isArray(maybeItems) && maybeItems.length > 0) {
        background = cleanBackground(c.background, label, cdnOrigin, cdnBase);
      }
    }

    let marquee: { items: string[] } | undefined;
    if (c.marquee !== undefined && c.marquee !== null) {
      if (typeof c.marquee !== 'object') throw new Error(`${label}: formato striscia non valido`);
      const m = c.marquee as Record<string, unknown>;
      const rawLines = Array.isArray(m.items) ? m.items : [];
      if (rawLines.length > MAX_MARQUEE_ITEMS) {
        throw new Error(`${label}: massimo ${MAX_MARQUEE_ITEMS} frasi nella striscia`);
      }
      const items: string[] = [];
      for (let j = 0; j < rawLines.length; j += 1) {
        const line = rawLines[j];
        if (typeof line !== 'string') throw new Error(`${label}: frase striscia #${j + 1} non valida`);
        const trimmed = line.trim();
        if (!trimmed) continue;
        if (trimmed.length > 200) {
          throw new Error(`${label}: frase striscia #${j + 1} supera i 200 caratteri`);
        }
        items.push(trimmed);
      }
      if (items.length > 0) {
        marquee = { items };
      }
    }

    const startsAt = cleanIsoDate(c.startsAt, `${label} (data inizio)`);
    const endsAt = cleanIsoDate(c.endsAt, `${label} (data fine)`);
    if (startsAt && endsAt && Date.parse(startsAt) > Date.parse(endsAt)) {
      throw new Error(`${label}: la data di inizio deve precedere la data di fine`);
    }

    const updatedAt = cleanIsoDate(c.updatedAt, `${label} (updatedAt)`) ?? nowIso;

    return {
      id,
      active,
      name,
      sponsor: {
        name: sponsorName,
        label: sponsorLabel,
        ...(logoUrl ? { logoUrl } : {}),
        ...(link ? { link } : {}),
      },
      targets,
      ...(background ? { background } : {}),
      ...(marquee ? { marquee } : {}),
      ...(startsAt ? { startsAt } : {}),
      ...(endsAt ? { endsAt } : {}),
      updatedAt,
    };
  });

  const seenBgIds = new Set<string>();
  const backgrounds = rawBackgrounds.map((entry, idx) => {
    const label = `Sfondo #${idx + 1}`;
    if (!entry || typeof entry !== 'object') throw new Error(`${label}: formato non valido`);
    const b = entry as Record<string, unknown>;

    const id = cleanId(b.id, 'bg', idx, seenBgIds);
    const active = Boolean(b.active);
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    if (!name) throw new Error(`${label}: inserisci un nome`);
    if (name.length > 120) throw new Error(`${label}: il nome supera i 120 caratteri`);

    const targets = cleanTargets(b.targets, label);
    const background = cleanBackground(b.background, label, cdnOrigin, cdnBase);
    const updatedAt = cleanIsoDate(b.updatedAt, `${label} (updatedAt)`) ?? nowIso;

    return {
      id,
      active,
      name,
      targets,
      background,
      updatedAt,
    };
  });

  return {
    version: 1 as const,
    updatedAt: nowIso,
    campaigns,
    backgrounds,
  };
}

async function putFile(path: string, body: string) {
  const host = process.env.BUNNY_STORAGE_HOST || 'storage.bunnycdn.com';
  const zone = process.env.BUNNY_STORAGE_ZONE!;
  const res = await fetch(`https://${host}/${zone}/${path}`, {
    method: 'PUT',
    headers: {
      AccessKey: process.env.BUNNY_STORAGE_KEY!,
      'Content-Type': 'application/json',
    },
    body,
  });
  if (!res.ok) throw new Error(`Bunny Storage ha risposto ${res.status}`);
}

async function purge(url: string) {
  const key = process.env.BUNNY_API_KEY;
  if (!key) return false;
  const res = await fetch(`https://api.bunny.net/purge?url=${encodeURIComponent(url)}&async=false`, {
    method: 'POST',
    headers: { AccessKey: key },
  });
  return res.ok;
}

export async function POST(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'Usa POST' });

  const { ADMIN_PASSWORD, BUNNY_STORAGE_ZONE, BUNNY_STORAGE_KEY } = process.env;
  if (!ADMIN_PASSWORD || !BUNNY_STORAGE_ZONE || !BUNNY_STORAGE_KEY) {
    return json(500, { error: 'Variabili d’ambiente mancanti sul server' });
  }

  const password = request.headers.get('x-admin-password') || '';
  if (!sameSecret(password, ADMIN_PASSWORD)) {
    return json(401, { error: 'Password errata' });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: 'JSON non leggibile' });
  }

  if (body && typeof body === 'object' && (body as { check?: boolean }).check === true) {
    return json(200, { ok: true });
  }

  const cdnBase = (process.env.BUNNY_CDN_BASE || 'https://radioamble-cdn.b-cdn.net').replace(/\/$/, '');

  let config;
  try {
    config = cleanSponsorshipsConfig(body, cdnBase);
  } catch (e) {
    return json(400, { error: (e as Error).message });
  }

  const text = JSON.stringify(config, null, 2);
  try {
    const stamp = config.updatedAt.replace(/[:.]/g, '-');
    await putFile(`config/backup/sponsorships-${stamp}.json`, text);
    await putFile(CONFIG_PATH, text);
  } catch (e) {
    return json(502, { error: (e as Error).message });
  }

  const purged = await purge(`${cdnBase}/${CONFIG_PATH}`).catch(() => false);

  return json(200, { ok: true, purged, config });
}
