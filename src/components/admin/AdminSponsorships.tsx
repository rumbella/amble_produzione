import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  Copy,
  Edit3,
  Film,
  Image as ImageIcon,
  Layers,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  CDN_BASE,
  cleanMediaInputUrl,
  formatAllowedBasesHint,
  isAllowedMediaUrl,
} from '../../lib/storage';
import { detectMediaType } from '../../types/homepage';
import {
  Background,
  BackgroundItem,
  BackgroundMode,
  Campaign,
  CampaignStatus,
  getCampaignStatus,
  hasBackgroundMedia,
  INITIAL_SPONSORSHIPS_CONFIG,
  isSafeHttpsUrl,
  normalizeSponsorLogoScale,
  PageBackground as EditorialBackground,
  resolvePageDressing,
  SPONSOR_LOGO_SCALE_MAX,
  SPONSOR_LOGO_SCALE_MIN,
  SponsorshipsConfig,
} from '../../types/sponsorships';
import {
  fetchSponsorshipsConfig,
  setLocalSponsorshipsConfig,
} from '../../hooks/useSponsorshipsConfig';
import { useHomepageConfig } from '../../hooks/useHomepageConfig';
import { buildCampaignTicker } from '../../lib/campaignTicker';
import { PageBackground } from '../PageBackground';
import { PlayerTicker } from '../PlayerTicker';
import { CampaignPlayerSponsor } from '../CampaignPlayerSponsor';
import {
  CATALOG_CONTENT_ITEMS,
  expandTargetsToContentItems,
  formatRomeDateShort,
  formatTargetLabel,
  getCatalogItem,
  GLOBAL_TARGET_OPTIONS,
  isoToRomeLocal,
  romeLocalToIso,
} from './sponsorshipCatalog';

const inputCls =
  'w-full rounded-md bg-white/5 border border-white/15 px-3 py-2 text-sm text-white outline-none focus:border-white/40 placeholder:text-white/30';

const newId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 9)}`;

const cleanUrl = cleanMediaInputUrl;

class ApiAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function saveSponsorshipsApi(
  getIdToken: (forceRefresh?: boolean) => Promise<string>,
  config: SponsorshipsConfig,
) {
  const send = async (forceRefresh: boolean) => {
    const token = await getIdToken(forceRefresh);
    return fetch('/api/sponsorships', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(config),
    });
  };

  let res = await send(false);
  if (res.status === 401) {
    res = await send(true);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.error || `Errore ${res.status}`;
    if (res.status === 401 || res.status === 403) {
      throw new ApiAuthError(msg, res.status);
    }
    throw new Error(msg);
  }
  return data as { ok: boolean; purged: boolean; config: SponsorshipsConfig };
}

function defaultEmptyBackground(mode: BackgroundMode = 'video'): Background {
  return {
    mode,
    items: [],
    imageDuration: 8,
    overlay: 0.6,
  };
}

function createEmptyCampaign(): Campaign {
  return {
    id: newId('camp'),
    active: true,
    name: '',
    sponsor: {
      name: '',
      label: 'sponsored by',
    },
    targets: [],
    background: undefined,
    marquee: undefined,
    updatedAt: new Date().toISOString(),
  };
}

function createEmptyEditorialBg(): EditorialBackground {
  return {
    id: newId('bg'),
    active: true,
    name: '',
    targets: [],
    background: defaultEmptyBackground('image'),
    updatedAt: new Date().toISOString(),
  };
}

/* ---------- Status badge ---------- */

const STATUS_META: Record<CampaignStatus, { label: string; cls: string }> = {
  active: { label: 'Attiva', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  paused: { label: 'In pausa', cls: 'bg-white/10 text-white/60 border-white/15' },
  scheduled: { label: 'Programmata', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  expired: { label: 'Scaduta', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
};

/* ---------- Editor sfondo (uguale alla home: video / immagine / slideshow, link Bunny uno per riga) ---------- */

const BG_MODES: { id: BackgroundMode; label: string; Icon: typeof Film }[] = [
  { id: 'video', label: 'Video', Icon: Film },
  { id: 'image', label: 'Immagine', Icon: ImageIcon },
  { id: 'slideshow', label: 'Slideshow', Icon: Layers },
];

function MediaThumb({ item }: { item: BackgroundItem }) {
  if (!item.url) return <div className="w-12 h-16 rounded bg-white/5 shrink-0" />;
  return item.type === 'video' ? (
    <video
      src={item.url}
      poster={item.poster}
      muted
      playsInline
      preload="metadata"
      className="w-12 h-16 object-cover rounded shrink-0 bg-white/5"
    />
  ) : (
    <img src={item.url} alt="" className="w-12 h-16 object-cover rounded shrink-0 bg-white/5" referrerPolicy="no-referrer" />
  );
}

function BackgroundEditor({
  value,
  onChange,
}: {
  value: Background;
  onChange: (next: Background) => void;
}) {
  const [bulk, setBulk] = useState('');
  const items = value.items ?? [];

  const setPatch = (patch: Partial<Background>) => onChange({ ...value, ...patch });

  const setMode = (mode: BackgroundMode) => {
    if (mode === 'image') {
      const firstImg = items.find((i) => i.type === 'image') ?? items[0];
      setPatch({
        mode,
        items: firstImg ? [{ ...firstImg, type: 'image', poster: undefined }] : [],
      });
    } else if (mode === 'video') {
      const firstVid = items.find((i) => i.type === 'video') ?? items[0];
      setPatch({
        mode,
        items: firstVid ? [{ ...firstVid, type: 'video' }] : [],
      });
    } else {
      setPatch({ mode });
    }
  };

  const singleItem: BackgroundItem = items[0] ?? {
    url: '',
    type: value.mode === 'video' ? 'video' : 'image',
  };

  const updateSingle = (nextItem: BackgroundItem) => {
    setPatch({ items: nextItem.url ? [nextItem] : [] });
  };

  const updateSlide = (idx: number, nextItem: BackgroundItem) => {
    setPatch({ items: items.map((it, i) => (i === idx ? nextItem : it)) });
  };

  const moveSlide = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= items.length) return;
    const copy = [...items];
    [copy[idx], copy[j]] = [copy[j], copy[idx]];
    setPatch({ items: copy });
  };

  const removeSlide = (idx: number) => {
    setPatch({ items: items.filter((_, i) => i !== idx) });
  };

  const addBulkLinks = () => {
    const urls = bulk
      .split(/\r?\n/)
      .map(cleanUrl)
      .filter(Boolean);
    if (!urls.length) return;
    const newItems: BackgroundItem[] = urls.map((url) => ({
      url,
      type: value.mode === 'image' ? 'image' : value.mode === 'video' ? 'video' : detectMediaType(url),
    }));
    if (value.mode === 'slideshow') {
      setPatch({ items: [...items, ...newItems].slice(0, 30) });
    } else {
      setPatch({ items: [newItems[0]] });
    }
    setBulk('');
  };

  const overlay = value.overlay ?? 0.6;
  const imageDuration = value.imageDuration ?? 8;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {BG_MODES.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setMode(id)}
            className={`flex flex-col items-center gap-1 rounded-lg border py-2.5 text-xs transition cursor-pointer ${
              value.mode === id
                ? 'border-white bg-white/10 text-white font-semibold'
                : 'border-white/15 text-white/60 hover:border-white/40'
            }`}
          >
            <Icon size={17} />
            {label}
          </button>
        ))}
      </div>

      {value.mode !== 'slideshow' ? (
        <div className="flex gap-3 items-start rounded-lg border border-white/10 p-3">
          <MediaThumb item={singleItem} />
          <div className="flex-1 space-y-2 min-w-0">
            <input
              className={inputCls}
              value={singleItem.url}
              placeholder={`${CDN_BASE}/cartella/file.${value.mode === 'video' ? 'mp4' : 'jpg'}`}
              onChange={(e) =>
                updateSingle({
                  ...singleItem,
                  type: value.mode === 'video' ? 'video' : 'image',
                  url: cleanUrl(e.target.value),
                })
              }
            />
            {singleItem.url && !isAllowedMediaUrl(singleItem.url) && (
              <p className="text-amber-400 text-xs">Il link deve iniziare con {formatAllowedBasesHint()}</p>
            )}
            {value.mode === 'video' && (
              <>
                <input
                  className={inputCls}
                  value={singleItem.poster ?? ''}
                  placeholder="Poster immagine CDN (consigliato per mobile)"
                  onChange={(e) =>
                    updateSingle({
                      ...singleItem,
                      type: 'video',
                      poster: cleanUrl(e.target.value) || undefined,
                    })
                  }
                />
                {singleItem.poster && !isAllowedMediaUrl(singleItem.poster) && (
                  <p className="text-amber-400 text-xs">
                    Anche il poster deve iniziare con {formatAllowedBasesHint()}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-end gap-4 flex-wrap">
            <label className="text-xs text-white/60">
              Secondi per immagine
              <input
                type="number"
                min={3}
                max={120}
                value={imageDuration}
                onChange={(e) => setPatch({ imageDuration: Number(e.target.value) || 8 })}
                className="block mt-1 w-24 rounded-md bg-white/5 border border-white/15 px-3 py-1.5 text-sm text-white"
              />
            </label>
            <p className="text-xs text-white/40 flex-1 min-w-[180px]">
              Incolla uno o più link Bunny (uno per riga): immagini e video riconosciuti automaticamente.
            </p>
          </div>

          {items.length > 0 && (
            <ol className="space-y-2">
              {items.map((it, idx) => (
                <li key={`${it.url}-${idx}`} className="rounded-lg border border-white/10 p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-white/40">#{idx + 1}</span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => moveSlide(idx, -1)}
                        disabled={idx === 0}
                        className="p-1 text-white/60 disabled:opacity-20 cursor-pointer"
                        aria-label="Sposta su"
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSlide(idx, 1)}
                        disabled={idx === items.length - 1}
                        className="p-1 text-white/60 disabled:opacity-20 cursor-pointer"
                        aria-label="Sposta giù"
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSlide(idx)}
                        className="p-1 text-red-400/80 hover:text-red-300 cursor-pointer"
                        aria-label="Rimuovi slide"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="flex gap-2.5 items-start">
                    <MediaThumb item={it} />
                    <div className="flex-1 space-y-1.5 min-w-0">
                      <input
                        className={inputCls}
                        value={it.url}
                        onChange={(e) => {
                          const url = cleanUrl(e.target.value);
                          updateSlide(idx, { ...it, url, type: url ? detectMediaType(url) : it.type });
                        }}
                      />
                      {it.url && !isAllowedMediaUrl(it.url) && (
                        <p className="text-amber-400 text-[11px]">
                          Il link deve iniziare con {formatAllowedBasesHint()}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2 items-center">
                        <select
                          value={it.type}
                          onChange={(e) => updateSlide(idx, { ...it, type: e.target.value as 'image' | 'video' })}
                          className="rounded-md bg-white/5 border border-white/15 px-2 py-1 text-xs text-white"
                        >
                          <option value="image">Immagine</option>
                          <option value="video">Video</option>
                        </select>
                        {it.type === 'video' && (
                          <input
                            className="flex-1 min-w-[160px] rounded-md bg-white/5 border border-white/15 px-2.5 py-1 text-xs text-white placeholder:text-white/30"
                            value={it.poster ?? ''}
                            placeholder="Poster CDN (opzionale)"
                            onChange={(e) => updateSlide(idx, { ...it, poster: cleanUrl(e.target.value) || undefined })}
                          />
                        )}
                      </div>
                      {it.type === 'video' && it.poster && !isAllowedMediaUrl(it.poster) && (
                        <p className="text-amber-400 text-[11px]">
                          Anche il poster deve iniziare con {formatAllowedBasesHint()}
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}

          <div className="space-y-2">
            <textarea
              rows={3}
              value={bulk}
              onChange={(e) => setBulk(e.target.value)}
              placeholder="Incolla uno o più link Bunny (uno per riga)…"
              className={inputCls}
            />
            <button
              type="button"
              onClick={addBulkLinks}
              disabled={!bulk.trim()}
              className="flex items-center gap-1.5 rounded-md border border-white/20 px-3 py-1.5 text-xs text-white disabled:opacity-30 cursor-pointer hover:bg-white/5"
            >
              <Plus size={14} /> Aggiungi media
            </button>
          </div>
        </div>
      )}

      <div>
        <div className="flex items-center justify-between text-xs text-white/60 mb-1">
          <span>Scurimento sfondo</span>
          <span>{Math.round(overlay * 100)}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={0.9}
          step={0.05}
          value={overlay}
          onChange={(e) => setPatch({ overlay: Number(e.target.value) })}
          className="w-full"
        />
      </div>
    </div>
  );
}

/* ---------- Scelta contenuti con ricerca + indicatore di cosa vince ---------- */

function TargetPicker({
  selected,
  onChange,
  draftConfig,
}: {
  selected: string[];
  onChange: (next: string[]) => void;
  draftConfig: SponsorshipsConfig;
}) {
  const [query, setQuery] = useState('');

  const toggleTarget = (targetId: string) => {
    if (selected.includes(targetId)) {
      onChange(selected.filter((t) => t !== targetId));
    } else {
      onChange([...selected, targetId]);
    }
  };

  const normalizedQuery = query.trim().toLowerCase();

  const filteredItems = useMemo(() => {
    if (!normalizedQuery) return CATALOG_CONTENT_ITEMS;
    return CATALOG_CONTENT_ITEMS.filter(
      (it) =>
        it.title.toLowerCase().includes(normalizedQuery) ||
        it.categoryLabel.toLowerCase().includes(normalizedQuery) ||
        (it.subtitle?.toLowerCase().includes(normalizedQuery) ?? false) ||
        it.targetId.toLowerCase().includes(normalizedQuery),
    );
  }, [normalizedQuery]);

  const grouped = useMemo(() => {
    return {
      djset: filteredItems.filter((i) => i.category === 'djset'),
      playlist: filteredItems.filter((i) => i.category === 'playlist'),
      podcast: filteredItems.filter((i) => i.category === 'podcast'),
    };
  }, [filteredItems]);

  // Risoluzione "cosa vince adesso" per ogni contenuto coperto dai target selezionati
  const coveredItems = useMemo(() => expandTargetsToContentItems(selected), [selected]);

  return (
    <div className="space-y-3 rounded-lg border border-white/10 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs uppercase tracking-widest text-white/50">Contenuti coperti</span>
        <span className="text-[11px] text-white/40">{selected.length} selezionati</span>
      </div>

      {/* Scorciatoie categorie / tutto */}
      <div className="flex flex-wrap gap-1.5">
        {GLOBAL_TARGET_OPTIONS.map((opt) => {
          const isOn = selected.includes(opt.targetId);
          return (
            <button
              key={opt.targetId}
              type="button"
              onClick={() => toggleTarget(opt.targetId)}
              className={`px-2.5 py-1 rounded-md border text-xs transition cursor-pointer ${
                isOn
                  ? 'border-[#ff2e55] bg-[#ff2e55]/15 text-white font-semibold'
                  : 'border-white/15 bg-white/[0.03] text-white/65 hover:border-white/35'
              }`}
            >
              {isOn ? '✓ ' : '+ '}
              {opt.shortLabel}
            </button>
          );
        })}
      </div>

      {/* Chip selezionati */}
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {selected.map((t) => (
            <span
              key={t}
              className="inline-flex items-center gap-1 rounded-md bg-white/10 border border-white/15 px-2 py-0.5 text-[11px] text-white"
            >
              {formatTargetLabel(t)}
              <button
                type="button"
                onClick={() => toggleTarget(t)}
                className="text-white/50 hover:text-white cursor-pointer"
                aria-label={`Rimuovi ${formatTargetLabel(t)}`}
              >
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Ricerca */}
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40 pointer-events-none" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cerca DJ set, playlist, podcast, Musik & Talk…"
          className={`${inputCls} pl-8`}
        />
      </div>

      {/* Elenco contenuti reali */}
      <div className="max-h-56 overflow-y-auto space-y-3 pr-1">
        {(
          [
            ['DJ Set', grouped.djset],
            ['Playlist', grouped.playlist],
            ['Podcast & Musik Talk', grouped.podcast],
          ] as const
        ).map(([groupTitle, list]) =>
          list.length > 0 ? (
            <div key={groupTitle} className="space-y-1">
              <p className="text-[10px] uppercase tracking-wider text-white/40 font-space">{groupTitle}</p>
              <div className="grid sm:grid-cols-2 gap-1.5">
                {list.map((item) => {
                  const checked = selected.includes(item.targetId);
                  return (
                    <button
                      key={item.targetId}
                      type="button"
                      onClick={() => toggleTarget(item.targetId)}
                      className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-left transition cursor-pointer ${
                        checked
                          ? 'border-white/60 bg-white/10 text-white'
                          : 'border-white/10 bg-white/[0.02] text-white/70 hover:border-white/25'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          checked ? 'bg-white border-white text-black' : 'border-white/25'
                        }`}
                      >
                        {checked && <Check size={11} strokeWidth={3} />}
                      </span>
                      {item.imageUrl && (
                        <img
                          src={item.imageUrl}
                          alt=""
                          className="w-6 h-6 rounded object-cover shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-medium truncate">{item.title}</span>
                        {item.subtitle && item.subtitle !== item.title && (
                          <span className="block text-[10px] text-white/40 truncate">{item.subtitle}</span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null,
        )}
        {filteredItems.length === 0 && (
          <p className="text-xs text-white/40 py-2">Nessun contenuto trovato per “{query}”.</p>
        )}
      </div>

      {/* Indicazione live di cosa vince in questo momento per ogni contenuto selezionato */}
      {coveredItems.length > 0 && (
        <div className="pt-2 border-t border-white/10 space-y-1.5">
          <p className="text-[10px] uppercase tracking-wider text-white/45 font-space">
            Cosa vince adesso sui contenuti coperti ({coveredItems.length})
          </p>
          <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
            {coveredItems.map((item) => {
              const res = resolvePageDressing(draftConfig, item.targetId, undefined, { pageKind: 'player' });
              const badge =
                res.backgroundSource === 'campaign' && res.campaign
                  ? {
                      text: `Sponsor (sfondo nei player) · ${res.campaign.name || res.campaign.sponsor.name}`,
                      cls: 'bg-[#ff2e55]/15 text-[#ff8aa0] border-[#ff2e55]/30',
                    }
                  : res.backgroundSource === 'editorial' && res.editorialBackground
                    ? {
                        text: `Editoriale · ${res.editorialBackground.name || 'Senza nome'}`,
                        cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
                      }
                    : {
                        text: 'Default (copertina)',
                        cls: 'bg-white/5 text-white/55 border-white/15',
                      };
              const campaignNoBg =
                res.campaign && res.backgroundSource !== 'campaign'
                  ? ` + Sponsor (solo fascia/logo: ${res.campaign.name || res.campaign.sponsor.name})`
                  : '';

              return (
                <div
                  key={item.targetId}
                  className="flex items-center justify-between gap-2 text-[11px] bg-white/[0.02] rounded px-2 py-1"
                >
                  <span className="text-white/75 truncate">{formatTargetLabel(item.targetId)}</span>
                  <span className={`px-2 py-0.5 rounded border text-[10px] shrink-0 max-w-[60%] truncate ${badge.cls}`}>
                    {badge.text}
                    {campaignNoBg}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Calcolo conflitti multi-campagna attiva ---------- */

interface CampaignConflict {
  targetId: string;
  targetLabel: string;
  winner: Campaign;
  competitors: Campaign[];
}

function findCampaignConflicts(config: SponsorshipsConfig, onlyForCampaignId?: string): CampaignConflict[] {
  const conflicts: CampaignConflict[] = [];
  for (const item of CATALOG_CONTENT_ITEMS) {
    const res = resolvePageDressing(config, item.targetId);
    if (res.matchingCampaigns.length > 1) {
      if (onlyForCampaignId && !res.matchingCampaigns.some((c) => c.id === onlyForCampaignId)) {
        continue;
      }
      conflicts.push({
        targetId: item.targetId,
        targetLabel: formatTargetLabel(item.targetId),
        winner: res.matchingCampaigns[0],
        competitors: res.matchingCampaigns.slice(1),
      });
    }
  }
  return conflicts;
}

/* ---------- Componente principale Sponsorizzazioni ---------- */

export function AdminSponsorships({
  getIdToken,
  onUnauthorized,
}: {
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
  onUnauthorized?: () => void;
}) {
  const homeConfig = useHomepageConfig();
  const [config, setConfig] = useState<SponsorshipsConfig | null>(null);
  const [notPublishedYet, setNotPublishedYet] = useState(false);
  const [subTab, setSubTab] = useState<'campaigns' | 'backgrounds'>('campaigns');

  // Editor modale/inline per campagna o sfondo
  const [editingCampaign, setEditingCampaign] = useState<Campaign | null>(null);
  const [editingBg, setEditingBg] = useState<EditorialBackground | null>(null);
  const [marqueeDraftText, setMarqueeDraftText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<{ kind: 'campaign' | 'bg'; id: string } | null>(null);

  // Stato anteprima telefono
  const [previewTargetId, setPreviewTargetId] = useState<string>('podcast:5');
  const [previewView, setPreviewView] = useState<'player' | 'list'>('player');

  // Stato salvataggio
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'warn' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchSponsorshipsConfig().then((remote) => {
      if (cancelled) return;
      if (remote) {
        setConfig(remote);
        setNotPublishedYet(false);
      } else {
        setConfig(INITIAL_SPONSORSHIPS_CONFIG);
        setNotPublishedYet(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Configurazione "virtuale" che include la bozza attualmente in modifica per anteprima e conflitti live
  const liveDraftConfig = useMemo<SponsorshipsConfig>(() => {
    if (!config) return INITIAL_SPONSORSHIPS_CONFIG;
    let campaigns = config.campaigns;
    let backgrounds = config.backgrounds;

    if (editingCampaign) {
      const exists = campaigns.some((c) => c.id === editingCampaign.id);
      campaigns = exists
        ? campaigns.map((c) => (c.id === editingCampaign.id ? editingCampaign : c))
        : [...campaigns, editingCampaign];
    }
    if (editingBg) {
      const exists = backgrounds.some((b) => b.id === editingBg.id);
      backgrounds = exists
        ? backgrounds.map((b) => (b.id === editingBg.id ? editingBg : b))
        : [...backgrounds, editingBg];
    }

    return { ...config, campaigns, backgrounds };
  }, [config, editingCampaign, editingBg]);

  // Allinea il contenuto mostrato nell'anteprima quando si apre un elemento da modificare
  useEffect(() => {
    const activeTargets = editingCampaign?.targets ?? editingBg?.targets ?? [];
    if (activeTargets.length === 0) return;
    const expanded = expandTargetsToContentItems(activeTargets);
    if (expanded.length > 0 && !expanded.some((it) => it.targetId === previewTargetId)) {
      setPreviewTargetId(expanded[0].targetId);
    }
  }, [editingCampaign?.id, editingCampaign?.targets, editingBg?.id, editingBg?.targets, previewTargetId]);

  const allConflicts = useMemo(() => findCampaignConflicts(liveDraftConfig), [liveDraftConfig]);
  const editingConflicts = useMemo(
    () => (editingCampaign ? findCampaignConflicts(liveDraftConfig, editingCampaign.id) : []),
    [liveDraftConfig, editingCampaign],
  );

  const previewContent = getCatalogItem(previewTargetId) ?? CATALOG_CONTENT_ITEMS[0];
  const previewPlayerDressing = useMemo(
    () => resolvePageDressing(liveDraftConfig, previewContent.targetId, undefined, { pageKind: 'player' }),
    [liveDraftConfig, previewContent.targetId],
  );
  const previewListDressing = useMemo(
    () => resolvePageDressing(liveDraftConfig, previewContent.targetId, undefined, { pageKind: 'list' }),
    [liveDraftConfig, previewContent.targetId],
  );
  const activePhoneDressing = previewView === 'player' ? previewPlayerDressing : previewListDressing;
  const previewTicker = useMemo(
    () => buildCampaignTicker(homeConfig.ticker, previewPlayerDressing.campaign),
    [homeConfig.ticker, previewPlayerDressing.campaign],
  );

  if (!config) {
    return <div className="p-8 text-white/60 text-sm">Carico sponsorizzazioni e sfondi…</div>;
  }

  /* ---------- Azioni Campagne ---------- */

  const startNewCampaign = () => {
    const fresh = createEmptyCampaign();
    setEditingBg(null);
    setEditingCampaign(fresh);
    setMarqueeDraftText('');
    setStatus(null);
  };

  const startEditCampaign = (c: Campaign) => {
    setEditingBg(null);
    setEditingCampaign(structuredClone(c));
    setMarqueeDraftText((c.marquee?.items ?? []).join('\n'));
    setStatus(null);
  };

  const duplicateCampaign = (c: Campaign) => {
    const copy: Campaign = {
      ...structuredClone(c),
      id: newId('camp'),
      name: `${c.name} (copia)`.slice(0, 120),
      active: false,
      updatedAt: new Date().toISOString(),
    };
    setConfig({ ...config, campaigns: [...config.campaigns, copy] });
    setDirty(true);
    setStatus(null);
  };

  const commitCampaign = () => {
    if (!editingCampaign) return;
    const cleanedMarquee = marqueeDraftText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const finalized: Campaign = {
      ...editingCampaign,
      name: editingCampaign.name.trim(),
      sponsor: {
        ...editingCampaign.sponsor,
        name: editingCampaign.sponsor.name.trim(),
        label: editingCampaign.sponsor.label.trim(),
        ...(editingCampaign.sponsor.logoUrl?.trim()
          ? { logoUrl: cleanUrl(editingCampaign.sponsor.logoUrl) }
          : { logoUrl: undefined }),
        ...(editingCampaign.sponsor.link?.trim()
          ? { link: editingCampaign.sponsor.link.trim() }
          : { link: undefined }),
        logoScale: normalizeSponsorLogoScale(editingCampaign.sponsor.logoScale),
      },
      background: hasBackgroundMedia(editingCampaign.background) ? editingCampaign.background : undefined,
      marquee: cleanedMarquee.length > 0 ? { items: cleanedMarquee } : undefined,
      updatedAt: new Date().toISOString(),
    };

    const exists = config.campaigns.some((c) => c.id === finalized.id);
    const nextCampaigns = exists
      ? config.campaigns.map((c) => (c.id === finalized.id ? finalized : c))
      : [...config.campaigns, finalized];

    setConfig({ ...config, campaigns: nextCampaigns });
    setEditingCampaign(null);
    setDirty(true);
    setStatus(null);
  };

  const deleteCampaign = (id: string) => {
    setConfig({ ...config, campaigns: config.campaigns.filter((c) => c.id !== id) });
    if (editingCampaign?.id === id) setEditingCampaign(null);
    setConfirmDelete(null);
    setDirty(true);
    setStatus(null);
  };

  /* ---------- Azioni Sfondi editoriali ---------- */

  const startNewBg = () => {
    setEditingCampaign(null);
    setEditingBg(createEmptyEditorialBg());
    setStatus(null);
  };

  const startEditBg = (bg: EditorialBackground) => {
    setEditingCampaign(null);
    setEditingBg(structuredClone(bg));
    setStatus(null);
  };

  const duplicateBg = (bg: EditorialBackground) => {
    const copy: EditorialBackground = {
      ...structuredClone(bg),
      id: newId('bg'),
      name: `${bg.name} (copia)`.slice(0, 120),
      active: false,
      updatedAt: new Date().toISOString(),
    };
    setConfig({ ...config, backgrounds: [...config.backgrounds, copy] });
    setDirty(true);
    setStatus(null);
  };

  const commitBg = () => {
    if (!editingBg) return;
    const finalized: EditorialBackground = {
      ...editingBg,
      name: editingBg.name.trim(),
      updatedAt: new Date().toISOString(),
    };
    const exists = config.backgrounds.some((b) => b.id === finalized.id);
    const nextBgs = exists
      ? config.backgrounds.map((b) => (b.id === finalized.id ? finalized : b))
      : [...config.backgrounds, finalized];

    setConfig({ ...config, backgrounds: nextBgs });
    setEditingBg(null);
    setDirty(true);
    setStatus(null);
  };

  const deleteBg = (id: string) => {
    setConfig({ ...config, backgrounds: config.backgrounds.filter((b) => b.id !== id) });
    if (editingBg?.id === id) setEditingBg(null);
    setConfirmDelete(null);
    setDirty(true);
    setStatus(null);
  };

  /* ---------- Salvataggio su Bunny (/api/sponsorships) ---------- */

  const publishAll = async () => {
    // Se c'è un elemento aperto in modifica, lo applichiamo automaticamente al payload
    const toSave = liveDraftConfig;
    setSaving(true);
    setStatus(null);
    try {
      const res = await saveSponsorshipsApi(getIdToken, toSave);
      setConfig(res.config);
      setLocalSponsorshipsConfig(res.config);
      setEditingCampaign(null);
      setEditingBg(null);
      setDirty(false);
      setNotPublishedYet(false);
      setStatus(
        res.purged
          ? { kind: 'ok', text: 'Sponsorizzazioni e sfondi pubblicati su Bunny.' }
          : {
              kind: 'warn',
              text: 'Salvato su Bunny, ma la cache CDN non è stata svuotata: le modifiche possono richiedere qualche minuto.',
            },
      );
    } catch (err) {
      const msg = (err as Error).message;
      if (err instanceof ApiAuthError) {
        onUnauthorized?.();
      }
      setStatus({ kind: 'error', text: msg });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 p-5">
      {/* Barra superiore sezione Sponsorizzazioni */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSubTab('campaigns');
              setEditingBg(null);
            }}
            className={`px-3.5 py-2 rounded-md text-xs font-space font-bold uppercase tracking-wider transition cursor-pointer ${
              subTab === 'campaigns'
                ? 'bg-white text-black'
                : 'bg-white/5 text-white/65 hover:text-white border border-white/10'
            }`}
          >
            Campagne sponsor ({config.campaigns.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('backgrounds');
              setEditingCampaign(null);
            }}
            className={`px-3.5 py-2 rounded-md text-xs font-space font-bold uppercase tracking-wider transition cursor-pointer ${
              subTab === 'backgrounds'
                ? 'bg-white text-black'
                : 'bg-white/5 text-white/65 hover:text-white border border-white/10'
            }`}
          >
            Sfondi senza sponsor ({config.backgrounds.length})
          </button>
        </div>

        <div className="flex items-center gap-3">
          {(dirty || notPublishedYet || editingCampaign || editingBg) && (
            <span className="text-xs text-amber-300">Modifiche non ancora pubblicate</span>
          )}
          <button
            type="button"
            onClick={publishAll}
            disabled={saving}
            className="flex items-center gap-2 rounded-md bg-white text-black text-sm font-bold px-4 py-2 disabled:opacity-40 cursor-pointer hover:bg-white/90"
          >
            <Save size={16} /> {saving ? 'Salvo…' : 'Salva e pubblica'}
          </button>
        </div>
      </div>

      {notPublishedYet && (
        <div className="rounded-md bg-sky-500/10 border border-sky-500/30 px-4 py-3 text-xs text-sky-200">
          Il file <code className="font-mono">config/sponsorships.json</code> non è ancora presente su Bunny. È stata
          precaricata la configurazione iniziale migrata (campagna Disclaimer su Scheggia Impazzita, nessuna fascia
          Heineken). Premi <strong>Salva e pubblica</strong> per scriverla su Bunny.
        </div>
      )}

      {status && (
        <div
          className={`rounded-md px-4 py-3 text-sm ${
            status.kind === 'ok'
              ? 'bg-emerald-500/15 text-emerald-300'
              : status.kind === 'warn'
                ? 'bg-amber-500/15 text-amber-300'
                : 'bg-red-500/15 text-red-300'
          }`}
        >
          {status.text}
        </div>
      )}

      <div className="grid md:grid-cols-[1fr_320px] gap-8 items-start">
        {/* Colonna sinistra: elenchi o form */}
        <section className="space-y-5 min-w-0">
          {/* ====== SCHEDA CAMPAGNE SPONSOR ====== */}
          {subTab === 'campaigns' && !editingCampaign && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-xs uppercase tracking-widest text-white/50">Campagne sponsor</h2>
                  <p className="text-xs text-white/40 mt-0.5">
                    Priorità: contenuto specifico &gt; categoria &gt; tutto (a parità vince la più recente).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={startNewCampaign}
                  disabled={config.campaigns.length >= 50}
                  className="flex items-center gap-1.5 rounded-md bg-[#ff2e55] hover:bg-[#ff2e55]/90 text-white text-xs font-bold px-3.5 py-2 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Plus size={15} /> Nuova campagna
                </button>
              </div>

              {/* Avviso conflitti globali */}
              {allConflicts.length > 0 && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3.5 space-y-2">
                  <div className="flex items-center gap-2 text-amber-300 text-xs font-semibold">
                    <AlertTriangle size={15} />
                    <span>Alcuni contenuti sono coperti da più campagne attive contemporaneamente</span>
                  </div>
                  <ul className="space-y-1 text-xs text-amber-100/85">
                    {allConflicts.map((cf) => (
                      <li key={cf.targetId}>
                        <strong>{cf.targetLabel}</strong>: vince{' '}
                        <span className="underline">{cf.winner.name || cf.winner.sponsor.name}</span> (batte{' '}
                        {cf.competitors.map((x) => x.name || x.sponsor.name).join(', ')})
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {config.campaigns.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/15 p-8 text-center text-sm text-white/45">
                  Nessuna campagna sponsor configurata. Clicca “Nuova campagna” per iniziare.
                </div>
              ) : (
                <div className="space-y-3">
                  {config.campaigns.map((c) => {
                    const st = getCampaignStatus(c);
                    const meta = STATUS_META[st];
                    const itemConflicts = allConflicts.filter(
                      (cf) => cf.winner.id === c.id || cf.competitors.some((x) => x.id === c.id),
                    );
                    const isDeleting = confirmDelete?.kind === 'campaign' && confirmDelete.id === c.id;

                    return (
                      <div
                        key={c.id}
                        className="rounded-lg border border-white/10 bg-white/[0.02] p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`px-2 py-0.5 rounded border text-[10px] font-space uppercase ${meta.cls}`}>
                                {meta.label}
                              </span>
                              <h3 className="text-sm font-bold text-white truncate">
                                {c.name || '(Senza nome)'}
                              </h3>
                            </div>
                            <p className="text-xs text-white/65">
                              Sponsor: <strong className="text-white/90">{c.sponsor.name}</strong>
                              {c.background && hasBackgroundMedia(c.background)
                                ? ` · Sfondo ${c.background.mode} (${c.background.items.length})`
                                : ' · Nessuno sfondo dedicato'}
                              {c.marquee?.items?.length ? ` · ${c.marquee.items.length} frasi striscia` : ''}
                            </p>
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {c.targets.map((t) => (
                                <span
                                  key={t}
                                  className="text-[10px] px-2 py-0.5 rounded bg-white/5 border border-white/10 text-white/75"
                                >
                                  {formatTargetLabel(t)}
                                </span>
                              ))}
                            </div>
                            {(c.startsAt || c.endsAt) && (
                              <p className="text-[11px] text-white/45 flex items-center gap-1.5 pt-0.5">
                                <Calendar size={12} />
                                {c.startsAt ? `Dal ${formatRomeDateShort(c.startsAt)}` : 'Subito'}
                                {' → '}
                                {c.endsAt ? `Al ${formatRomeDateShort(c.endsAt)}` : 'Senza scadenza'}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditCampaign(c)}
                              className="flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1.5 text-xs text-white/80 hover:text-white hover:border-white/40 cursor-pointer"
                            >
                              <Edit3 size={13} /> Modifica
                            </button>
                            <button
                              type="button"
                              onClick={() => duplicateCampaign(c)}
                              disabled={config.campaigns.length >= 50}
                              className="p-1.5 rounded-md border border-white/15 text-white/70 hover:text-white hover:border-white/40 disabled:opacity-30 cursor-pointer"
                              title="Duplica campagna"
                            >
                              <Copy size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete({ kind: 'campaign', id: c.id })}
                              className="p-1.5 rounded-md border border-red-500/25 text-red-400 hover:bg-red-500/10 cursor-pointer"
                              title="Elimina campagna"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        {itemConflicts.length > 0 && (
                          <div className="rounded bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-[11px] text-amber-200">
                            {itemConflicts.slice(0, 3).map((cf) => (
                              <div key={cf.targetId}>
                                Sovrapposizione su <strong>{cf.targetLabel}</strong>: vince{' '}
                                <strong>{cf.winner.name || cf.winner.sponsor.name}</strong>
                              </div>
                            ))}
                            {itemConflicts.length > 3 && <div>…e altri {itemConflicts.length - 3} contenuti</div>}
                          </div>
                        )}

                        {isDeleting && (
                          <div className="flex items-center justify-between gap-3 rounded-md bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs">
                            <span className="text-red-200">Eliminare questa campagna?</span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(null)}
                                className="px-2.5 py-1 rounded bg-white/10 text-white cursor-pointer"
                              >
                                Annulla
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteCampaign(c.id)}
                                className="px-2.5 py-1 rounded bg-red-500 text-white font-semibold cursor-pointer"
                              >
                                Conferma elimina
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ====== FORM CAMPAGNA SPONSOR ====== */}
          {subTab === 'campaigns' && editingCampaign && (
            <div className="space-y-5 rounded-xl border border-white/15 bg-white/[0.02] p-5">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
                <h2 className="font-space font-bold text-sm tracking-wider uppercase">
                  {config.campaigns.some((c) => c.id === editingCampaign.id)
                    ? 'Modifica campagna'
                    : 'Nuova campagna sponsor'}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingCampaign(null)}
                  className="text-xs text-white/55 hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <X size={14} /> Annulla
                </button>
              </div>

              {/* Nome interno + Attiva */}
              <div className="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
                <label className="block text-xs text-white/60">
                  Nome interno campagna *
                  <input
                    className={`${inputCls} mt-1`}
                    value={editingCampaign.name}
                    maxLength={120}
                    placeholder="es. Disclaimer × Scheggia dic 2026"
                    onChange={(e) => setEditingCampaign({ ...editingCampaign, name: e.target.value })}
                  />
                </label>
                <label className="flex items-center gap-2 rounded-md border border-white/15 px-3 py-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingCampaign.active}
                    onChange={(e) => setEditingCampaign({ ...editingCampaign, active: e.target.checked })}
                  />
                  <span>{editingCampaign.active ? 'Attiva' : 'In pausa'}</span>
                </label>
              </div>

              {/* Dati sponsor */}
              <div className="space-y-3 rounded-lg border border-white/10 p-3.5">
                <p className="text-xs uppercase tracking-widest text-white/50">Dati sponsor</p>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  <label className="block text-xs text-white/60">
                    Nome sponsor *
                    <input
                      className={`${inputCls} mt-1`}
                      value={editingCampaign.sponsor.name}
                      maxLength={80}
                      placeholder="es. Disclaimer Official"
                      onChange={(e) =>
                        setEditingCampaign({
                          ...editingCampaign,
                          sponsor: { ...editingCampaign.sponsor, name: e.target.value },
                        })
                      }
                    />
                  </label>
                  <label className="block text-xs text-white/60">
                    Etichetta nel player
                    <input
                      className={`${inputCls} mt-1`}
                      value={editingCampaign.sponsor.label}
                      maxLength={40}
                      placeholder="es. sponsored by"
                      onChange={(e) =>
                        setEditingCampaign({
                          ...editingCampaign,
                          sponsor: { ...editingCampaign.sponsor, label: e.target.value },
                        })
                      }
                    />
                  </label>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-20 h-14 rounded bg-[#0c0c0e] border border-white/10 flex items-center justify-center shrink-0 overflow-hidden">
                    {editingCampaign.sponsor.logoUrl && (
                      <img
                        src={editingCampaign.sponsor.logoUrl}
                        alt=""
                        className="max-w-full max-h-full object-contain"
                        referrerPolicy="no-referrer"
                      />
                    )}
                  </div>
                  <div className="flex-1 space-y-1.5 min-w-0">
                    <input
                      className={inputCls}
                      value={editingCampaign.sponsor.logoUrl ?? ''}
                      placeholder={`Logo CDN facoltativo (${CDN_BASE}/sponsor/logo.png)`}
                      onChange={(e) =>
                        setEditingCampaign({
                          ...editingCampaign,
                          sponsor: {
                            ...editingCampaign.sponsor,
                            logoUrl: cleanUrl(e.target.value) || undefined,
                          },
                        })
                      }
                    />
                    {editingCampaign.sponsor.logoUrl && !isAllowedMediaUrl(editingCampaign.sponsor.logoUrl) && (
                      <p className="text-amber-400 text-xs">
                        Il logo deve iniziare con {formatAllowedBasesHint()}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <input
                    className={inputCls}
                    value={editingCampaign.sponsor.link ?? ''}
                    placeholder="Link sito sponsor facoltativo (https://…)"
                    onChange={(e) =>
                      setEditingCampaign({
                        ...editingCampaign,
                        sponsor: {
                          ...editingCampaign.sponsor,
                          link: e.target.value.trim() || undefined,
                        },
                      })
                    }
                  />
                  {editingCampaign.sponsor.link && !isSafeHttpsUrl(editingCampaign.sponsor.link) && (
                    <p className="text-amber-400 text-xs mt-1">Il link deve iniziare con https://</p>
                  )}
                </div>

                {/* Dimensione logo nella pagina del programma (testata) */}
                <div className="space-y-1.5 pt-1 border-t border-white/10">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label
                      htmlFor="campaign-logo-scale"
                      className="text-white/75"
                    >
                      Dimensione logo nella pagina del programma
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="font-space font-bold text-white tabular-nums">
                        {Math.round(normalizeSponsorLogoScale(editingCampaign.sponsor.logoScale) * 100)}%
                      </span>
                      {normalizeSponsorLogoScale(editingCampaign.sponsor.logoScale) !== 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingCampaign({
                              ...editingCampaign,
                              sponsor: { ...editingCampaign.sponsor, logoScale: 1 },
                            })
                          }
                          className="text-[11px] text-white/55 hover:text-white underline cursor-pointer"
                        >
                          100%
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    id="campaign-logo-scale"
                    type="range"
                    min={SPONSOR_LOGO_SCALE_MIN}
                    max={SPONSOR_LOGO_SCALE_MAX}
                    step={0.05}
                    value={normalizeSponsorLogoScale(editingCampaign.sponsor.logoScale)}
                    onChange={(e) =>
                      setEditingCampaign({
                        ...editingCampaign,
                        sponsor: {
                          ...editingCampaign.sponsor,
                          logoScale: normalizeSponsorLogoScale(Number(e.target.value)),
                        },
                      })
                    }
                    className="w-full accent-white cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[10px] text-white/40 tabular-nums">
                    <span>50%</span>
                    <span>100%</span>
                    <span>200%</span>
                  </div>
                  <p className="text-[11px] text-white/45">
                    Regola solo il logo nella testata delle pagine programma (podcast, DJ set, playlist, Musik &amp; Talk). Nei player resta invariato.
                  </p>
                </div>
              </div>

              {/* Scelta contenuti */}
              <TargetPicker
                selected={editingCampaign.targets}
                onChange={(targets) => setEditingCampaign({ ...editingCampaign, targets })}
                draftConfig={liveDraftConfig}
              />

              {/* Avviso conflitti per questa campagna */}
              {editingConflicts.length > 0 && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 space-y-1 text-xs text-amber-200">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                    <AlertTriangle size={14} /> Sovrapposizione con altre campagne attive
                  </div>
                  {editingConflicts.map((cf) => (
                    <div key={cf.targetId}>
                      <strong>{cf.targetLabel}</strong>: vince{' '}
                      <strong>{cf.winner.name || cf.winner.sponsor.name}</strong>
                    </div>
                  ))}
                </div>
              )}

              {/* Sfondo campagna (opzionale) */}
              <div className="space-y-3 rounded-lg border border-white/10 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase tracking-widest text-white/50">Sfondo campagna</span>
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingCampaign.background)}
                      onChange={(e) =>
                        setEditingCampaign({
                          ...editingCampaign,
                          background: e.target.checked ? defaultEmptyBackground('video') : undefined,
                        })
                      }
                    />
                    <span>{editingCampaign.background ? 'Personalizzato' : 'Usa editoriale/default'}</span>
                  </label>
                </div>
                {editingCampaign.background && (
                  <BackgroundEditor
                    value={editingCampaign.background}
                    onChange={(background) => setEditingCampaign({ ...editingCampaign, background })}
                  />
                )}
                <p className="text-[11px] text-white/45">
                  Lo sfondo della campagna compare nelle pagine dei singoli episodi, tracce e brani in ascolto. Nella pagina principale del programma restano striscia e logo sponsor, con lo sfondo normale del programma.
                </p>
              </div>

              {/* Frasi della striscia sponsor (PlayerTicker) */}
              <div className="space-y-2 rounded-lg border border-white/10 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs uppercase tracking-widest text-white/50">
                    Frasi della striscia sponsor (stessa striscia della homepage)
                  </span>
                  <span className="text-[11px] text-white/40 shrink-0">
                    {marqueeDraftText.split(/\r?\n/).filter((l) => l.trim()).length}/30
                  </span>
                </div>
                <p className="text-[11px] text-white/45">
                  Stile e velocità sono quelli impostati per la striscia della homepage.
                </p>
                <textarea
                  rows={3}
                  value={marqueeDraftText}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setMarqueeDraftText(raw);
                    const lines = raw
                      .split(/\r?\n/)
                      .map((l) => l.trim())
                      .filter(Boolean);
                    setEditingCampaign({
                      ...editingCampaign,
                      marquee: lines.length > 0 ? { items: lines } : undefined,
                    });
                  }}
                  placeholder={'Una frase per riga (facoltativo, max 200 caratteri per frase)…'}
                  className={inputCls}
                />
              </div>

              {/* Date inizio/fine (Europe/Rome) */}
              <div className="grid sm:grid-cols-2 gap-3 rounded-lg border border-white/10 p-3.5">
                <label className="block text-xs text-white/60">
                  Data inizio (ora italiana, facoltativa)
                  <div className="flex gap-1.5 mt-1">
                    <input
                      type="datetime-local"
                      value={isoToRomeLocal(editingCampaign.startsAt)}
                      onChange={(e) =>
                        setEditingCampaign({
                          ...editingCampaign,
                          startsAt: romeLocalToIso(e.target.value),
                        })
                      }
                      className={inputCls}
                    />
                    {editingCampaign.startsAt && (
                      <button
                        type="button"
                        onClick={() => setEditingCampaign({ ...editingCampaign, startsAt: undefined })}
                        className="px-2 rounded border border-white/15 text-white/60 hover:text-white cursor-pointer"
                        title="Rimuovi data inizio"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </label>

                <label className="block text-xs text-white/60">
                  Data fine (ora italiana, facoltativa)
                  <div className="flex gap-1.5 mt-1">
                    <input
                      type="datetime-local"
                      value={isoToRomeLocal(editingCampaign.endsAt)}
                      onChange={(e) =>
                        setEditingCampaign({
                          ...editingCampaign,
                          endsAt: romeLocalToIso(e.target.value),
                        })
                      }
                      className={inputCls}
                    />
                    {editingCampaign.endsAt && (
                      <button
                        type="button"
                        onClick={() => setEditingCampaign({ ...editingCampaign, endsAt: undefined })}
                        className="px-2 rounded border border-white/15 text-white/60 hover:text-white cursor-pointer"
                        title="Rimuovi data fine"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingCampaign(null)}
                  className="rounded-md border border-white/20 px-4 py-2 text-xs text-white/80 hover:text-white cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  onClick={commitCampaign}
                  disabled={
                    !editingCampaign.name.trim() ||
                    !editingCampaign.sponsor.name.trim() ||
                    editingCampaign.targets.length === 0
                  }
                  className="rounded-md bg-white text-black px-4 py-2 text-xs font-bold disabled:opacity-40 cursor-pointer"
                >
                  Applica alla bozza
                </button>
              </div>
            </div>
          )}

          {/* ====== SCHEDA SFONDI SENZA SPONSOR ====== */}
          {subTab === 'backgrounds' && !editingBg && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-xs uppercase tracking-widest text-white/50">Sfondi editoriali (senza sponsor)</h2>
                  <p className="text-xs text-white/40 mt-0.5">
                    Cambiano solo lo sfondo delle pagine: nessun logo, label o striscia sponsor.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={startNewBg}
                  disabled={config.backgrounds.length >= 100}
                  className="flex items-center gap-1.5 rounded-md bg-white text-black text-xs font-bold px-3.5 py-2 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Plus size={15} /> Nuovo sfondo
                </button>
              </div>

              {config.backgrounds.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/15 p-8 text-center text-sm text-white/45">
                  Nessuno sfondo editoriale configurato. Le pagine senza sponsor usano la copertina del contenuto.
                </div>
              ) : (
                <div className="space-y-3">
                  {config.backgrounds.map((bg) => {
                    const isDeleting = confirmDelete?.kind === 'bg' && confirmDelete.id === bg.id;
                    return (
                      <div
                        key={bg.id}
                        className="rounded-lg border border-white/10 bg-white/[0.02] p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded border text-[10px] font-space uppercase ${
                                  bg.active
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                    : 'bg-white/10 text-white/60 border-white/15'
                                }`}
                              >
                                {bg.active ? 'Attivo' : 'Disattivo'}
                              </span>
                              <h3 className="text-sm font-bold text-white truncate">{bg.name}</h3>
                            </div>
                            <p className="text-xs text-white/60">
                              Modalità: <strong className="text-white/85 uppercase">{bg.background.mode}</strong> ·{' '}
                              {bg.background.items.length} media · scurimento{' '}
                              {Math.round((bg.background.overlay ?? 0.6) * 100)}%
                            </p>
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {bg.targets.map((t) => (
                                <span
                                  key={t}
                                  className="text-[10px] px-2 py-0.5 rounded bg-white/5 border border-white/10 text-white/75"
                                >
                                  {formatTargetLabel(t)}
                                </span>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditBg(bg)}
                              className="flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1.5 text-xs text-white/80 hover:text-white hover:border-white/40 cursor-pointer"
                            >
                              <Edit3 size={13} /> Modifica
                            </button>
                            <button
                              type="button"
                              onClick={() => duplicateBg(bg)}
                              disabled={config.backgrounds.length >= 100}
                              className="p-1.5 rounded-md border border-white/15 text-white/70 hover:text-white hover:border-white/40 disabled:opacity-30 cursor-pointer"
                              title="Duplica sfondo"
                            >
                              <Copy size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete({ kind: 'bg', id: bg.id })}
                              className="p-1.5 rounded-md border border-red-500/25 text-red-400 hover:bg-red-500/10 cursor-pointer"
                              title="Elimina sfondo"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        {isDeleting && (
                          <div className="flex items-center justify-between gap-3 rounded-md bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs">
                            <span className="text-red-200">Eliminare questo sfondo editoriale?</span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(null)}
                                className="px-2.5 py-1 rounded bg-white/10 text-white cursor-pointer"
                              >
                                Annulla
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteBg(bg.id)}
                                className="px-2.5 py-1 rounded bg-red-500 text-white font-semibold cursor-pointer"
                              >
                                Conferma elimina
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ====== FORM SFONDO EDITORIALE ====== */}
          {subTab === 'backgrounds' && editingBg && (
            <div className="space-y-5 rounded-xl border border-white/15 bg-white/[0.02] p-5">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
                <h2 className="font-space font-bold text-sm tracking-wider uppercase">
                  {config.backgrounds.some((b) => b.id === editingBg.id)
                    ? 'Modifica sfondo editoriale'
                    : 'Nuovo sfondo senza sponsor'}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingBg(null)}
                  className="text-xs text-white/55 hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <X size={14} /> Annulla
                </button>
              </div>

              <div className="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
                <label className="block text-xs text-white/60">
                  Nome sfondo *
                  <input
                    className={`${inputCls} mt-1`}
                    value={editingBg.name}
                    maxLength={120}
                    placeholder="es. Visual clubbing DJ Set inverno"
                    onChange={(e) => setEditingBg({ ...editingBg, name: e.target.value })}
                  />
                </label>
                <label className="flex items-center gap-2 rounded-md border border-white/15 px-3 py-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingBg.active}
                    onChange={(e) => setEditingBg({ ...editingBg, active: e.target.checked })}
                  />
                  <span>{editingBg.active ? 'Attivo' : 'Disattivo'}</span>
                </label>
              </div>

              <TargetPicker
                selected={editingBg.targets}
                onChange={(targets) => setEditingBg({ ...editingBg, targets })}
                draftConfig={liveDraftConfig}
              />

              <div className="space-y-3 rounded-lg border border-white/10 p-3.5">
                <p className="text-xs uppercase tracking-widest text-white/50">Media sfondo</p>
                <BackgroundEditor
                  value={editingBg.background}
                  onChange={(background) => setEditingBg({ ...editingBg, background })}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingBg(null)}
                  className="rounded-md border border-white/20 px-4 py-2 text-xs text-white/80 hover:text-white cursor-pointer"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  onClick={commitBg}
                  disabled={
                    !editingBg.name.trim() ||
                    editingBg.targets.length === 0 ||
                    !hasBackgroundMedia(editingBg.background)
                  }
                  className="rounded-md bg-white text-black px-4 py-2 text-xs font-bold disabled:opacity-40 cursor-pointer"
                >
                  Applica alla bozza
                </button>
              </div>
            </div>
          )}

          {config.updatedAt && (
            <p className="text-xs text-white/30">
              Ultimo salvataggio sponsorizzazioni: {formatRomeDateShort(config.updatedAt)}
            </p>
          )}
        </section>

        {/* ====== ANTEPRIMA TELEFONO (in entrambe le schede) ====== */}
        <aside className="md:sticky md:top-20 self-start space-y-3">
          <div className="space-y-2">
            <h2 className="text-xs uppercase tracking-widest text-white/50">Anteprima pagina contenuto</h2>
            <select
              value={previewContent.targetId}
              onChange={(e) => setPreviewTargetId(e.target.value)}
              className={inputCls}
            >
              {CATALOG_CONTENT_ITEMS.map((it) => (
                <option key={it.targetId} value={it.targetId} className="bg-[#121215]">
                  {formatTargetLabel(it.targetId)}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setPreviewView('player')}
                className={`py-1.5 rounded text-xs border transition cursor-pointer ${
                  previewView === 'player'
                    ? 'border-white bg-white/10 text-white font-semibold'
                    : 'border-white/15 text-white/55'
                }`}
              >
                Player brano
              </button>
              <button
                type="button"
                onClick={() => setPreviewView('list')}
                className={`py-1.5 rounded text-xs border transition cursor-pointer ${
                  previewView === 'list'
                    ? 'border-white bg-white/10 text-white font-semibold'
                    : 'border-white/15 text-white/55'
                }`}
              >
                Pagina lista
              </button>
            </div>
          </div>

          <div className="relative w-full max-w-[300px] aspect-[9/19] rounded-[28px] overflow-hidden border border-white/15 bg-[#0a0a0a]">
            <PageBackground
              background={activePhoneDressing.background}
              fallbackImage={previewContent.imageUrl}
              contained
            />

            {/* Header simulato */}
            <div className="absolute top-3 inset-x-4 z-10 flex items-center justify-between text-[10px] font-space tracking-widest text-white/80">
              <span>←</span>
              <span>RADIO AMBLÈ</span>
              <span className="w-3" />
            </div>

            {previewView === 'player' ? (
              <div className="absolute inset-x-0 bottom-7 z-10 flex flex-col items-center">
                {previewTicker && (
                  <PlayerTicker config={previewTicker} contained className="mb-1.5" />
                )}
                <div className="w-[calc(100%-24px)] rounded-2xl bg-[#0c0c0e]/50 backdrop-blur-md border border-white/15 px-3 py-3.5 flex flex-col items-center text-center">
                  {previewPlayerDressing.campaign && (
                    <CampaignPlayerSponsor
                      sponsor={previewPlayerDressing.campaign.sponsor}
                      compact
                      className="mb-2"
                    />
                  )}
                  <p className="font-space text-xs font-bold text-white truncate max-w-full">
                    {previewContent.title}
                  </p>
                  {previewContent.subtitle && (
                    <p className="text-[9px] uppercase tracking-widest text-white/55 truncate max-w-full mt-0.5">
                      {previewContent.subtitle}
                    </p>
                  )}
                  <div className="mt-3 flex items-center justify-center gap-4">
                    <span className="w-4 h-4 rounded-full bg-white/15" />
                    <span className="w-10 h-10 rounded-full bg-white" />
                    <span className="w-4 h-4 rounded-full bg-white/15" />
                  </div>
                </div>
              </div>
            ) : (
              <>
                {previewTicker && (
                  <div className="absolute top-10 inset-x-0 z-10 pointer-events-none">
                    <PlayerTicker config={previewTicker} contained className="" />
                  </div>
                )}
                <div
                  className={`absolute inset-x-4 ${
                    previewTicker ? 'top-24' : 'top-16'
                  } z-10 flex flex-col items-center text-center gap-2`}
                >
                  {previewContent.imageUrl && (
                    <img
                      src={previewContent.imageUrl}
                      alt=""
                      className="w-20 h-20 rounded-2xl object-cover border border-white/15 shadow-lg"
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <p className="font-space text-sm font-extrabold text-white leading-tight">
                    {previewContent.title}
                  </p>
                  {previewListDressing.campaign && (
                    <CampaignPlayerSponsor
                      sponsor={previewListDressing.campaign.sponsor}
                      variant="hero"
                      compact
                      className="mt-1"
                    />
                  )}
                  <div className="w-full space-y-1.5 mt-2">
                    <div className="h-8 rounded-lg bg-white/10 backdrop-blur-sm" />
                    <div className="h-8 rounded-lg bg-white/10 backdrop-blur-sm" />
                    <div className="h-8 rounded-lg bg-white/10 backdrop-blur-sm" />
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Anteprima compatta della testata pagina programma (sfondo editoriale/copertina, mai sfondo campagna) */}
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5 max-w-[300px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider font-space text-white/50">
                Testata pagina programma
              </span>
              {previewListDressing.campaign && (
                <span className="text-[10px] font-space text-white/65 tabular-nums">
                  Logo {Math.round(normalizeSponsorLogoScale(previewListDressing.campaign.sponsor.logoScale) * 100)}%
                </span>
              )}
            </div>
            <div className="relative rounded-lg border border-white/10 bg-[#0a0a0a] p-3 overflow-hidden">
              <PageBackground
                background={previewListDressing.background}
                fallbackImage={previewContent.imageUrl}
                contained
              />
              <div className="relative z-10 flex flex-col items-center text-center gap-2">
                {previewContent.imageUrl && (
                  <img
                    src={previewContent.imageUrl}
                    alt=""
                    className="w-14 h-14 rounded-xl object-cover border border-white/15 shadow"
                    referrerPolicy="no-referrer"
                  />
                )}
                <p className="font-space text-xs font-extrabold text-white leading-tight truncate max-w-full">
                  {previewContent.title}
                </p>
                {previewListDressing.campaign ? (
                  <CampaignPlayerSponsor
                    sponsor={previewListDressing.campaign.sponsor}
                    variant="hero"
                    compact
                    className="mt-1"
                  />
                ) : (
                  <span className="text-[11px] text-white/40">Nessuna campagna attiva</span>
                )}
              </div>
            </div>
          </div>

          {/* Riepilogo priorità vincente sul contenuto selezionato */}
          <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3 space-y-1.5 text-xs">
            <div className="flex items-center gap-1.5 text-white/50 text-[10px] uppercase tracking-wider font-space">
              <Sparkles size={12} /> Vince adesso su {previewContent.title}
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-white/55">Sfondo (player):</span>
              <span className="font-semibold text-white text-right truncate">
                {previewPlayerDressing.backgroundSource === 'campaign' && previewPlayerDressing.campaign
                  ? `Sponsor (${previewPlayerDressing.campaign.name || previewPlayerDressing.campaign.sponsor.name})`
                  : previewPlayerDressing.backgroundSource === 'editorial' && previewPlayerDressing.editorialBackground
                    ? `Editoriale (${previewPlayerDressing.editorialBackground.name})`
                    : 'Default (copertina)'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-white/55">Sfondo (programma):</span>
              <span className="font-semibold text-white text-right truncate">
                {previewListDressing.backgroundSource === 'editorial' && previewListDressing.editorialBackground
                  ? `Editoriale (${previewListDressing.editorialBackground.name})`
                  : 'Default (copertina)'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-white/55">Sponsor:</span>
              <span className="font-semibold text-white text-right truncate">
                {previewPlayerDressing.campaign
                  ? previewPlayerDressing.campaign.sponsor.name
                  : 'Nessuno'}
              </span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default AdminSponsorships;
