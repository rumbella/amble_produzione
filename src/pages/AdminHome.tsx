import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowDown,
  ArrowUp,
  Image as ImageIcon,
  Film,
  Layers,
  Plus,
  Trash2,
  Save,
  LogOut,
  BarChart3,
  Copy,
  Check,
  RefreshCw,
  MessageSquare,
  ShieldAlert,
  Shield,
} from 'lucide-react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import {
  AdminRecord,
  AdminResolutionResult,
  hasAdminPerm,
  resolveOrActivateAdmin,
} from '../lib/adminAuth';
import { getLikedItemDetails } from '../lib/itemDetails';
import { HomeBackground } from '../components/HomeBackground';
import { PlayerSponsor } from '../components/PlayerSponsor';
import { PlayerTicker } from '../components/PlayerTicker';
import { AdminSponsorships } from '../components/admin/AdminSponsorships';
import { AdminAccessManager } from '../components/admin/AdminAccessManager';
import { AdminAuditLog } from '../components/admin/AdminAuditLog';
import { FALLBACK_CONFIG, fetchHomepageConfig } from '../hooks/useHomepageConfig';
import {
  CDN_BASE,
  cleanMediaInputUrl,
  formatAllowedBasesHint,
  isAllowedMediaUrl,
} from '../lib/storage';
import {
  DEFAULT_SPONSOR,
  detectMediaType,
  HomeSponsor,
  HomeBgMode,
  HomeMediaItem,
  HomeMediaType,
  HomepageConfig,
  HomeTicker,
  resolveTicker,
  TickerAmbleItem,
  TickerMode,
  TickerStyle,
} from '../types/homepage';

const newId = () => Math.random().toString(36).slice(2, 10);

const cleanUrl = cleanMediaInputUrl;

class ApiAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function callHomepageApi(
  getIdToken: (forceRefresh?: boolean) => Promise<string>,
  body: unknown,
) {
  const send = async (forceRefresh: boolean) => {
    const token = await getIdToken(forceRefresh);
    return fetch('/api/homepage', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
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
  return data;
}

/* ---------- Accesso Google & Accesso riservato ---------- */

function AdminGoogleLogin({ onSignIn }: { onSignIn: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async () => {
    setBusy(true);
    setError('');
    try {
      await onSignIn();
    } catch (err) {
      setError((err as Error).message || 'Impossibile completare l’accesso con Google.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-[#0a0a0a] p-6">
      <div className="w-full max-w-sm rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-5 text-center">
        <div className="space-y-1.5">
          <h1 className="font-space text-white text-xl font-bold tracking-widest">RADIOAMBLÈ · ADMIN</h1>
          <p className="text-xs text-white/55">
            Accedi con il tuo account Google personale autorizzato per gestire la dashboard.
          </p>
        </div>

        {error && <p className="text-red-400 text-xs">{error}</p>}

        <button
          type="button"
          onClick={handleLogin}
          disabled={busy}
          className="w-full rounded-lg bg-white text-black font-bold py-3 px-4 text-sm hover:bg-white/90 disabled:opacity-40 transition cursor-pointer"
        >
          {busy ? 'Accesso in corso…' : 'Accedi con Google'}
        </button>
      </div>
    </div>
  );
}

function AccessDeniedScreen({
  email,
  reason,
  onRetry,
  onLogout,
}: {
  email: string;
  reason: 'suspended' | 'unverified_invite' | 'denied';
  onRetry: () => void;
  onLogout: () => Promise<void>;
}) {
  const message =
    reason === 'suspended'
      ? 'Questo account gestore è attualmente sospeso. Contatta un amministratore super per riattivarlo.'
      : reason === 'unverified_invite'
        ? 'Esiste un invito per questo indirizzo, ma l’email del tuo account non risulta verificata. Accedi con Google per completare l’attivazione.'
        : 'Questo account Google non è autorizzato ad accedere alla dashboard. Chiedi a un amministratore super di invitare il tuo indirizzo email.';

  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-[#0a0a0a] p-6">
      <div className="w-full max-w-md rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-5 text-center">
        <div className="mx-auto w-11 h-11 rounded-full bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-300">
          <ShieldAlert size={20} />
        </div>
        <div className="space-y-2">
          <h1 className="font-space text-white text-lg font-bold tracking-widest uppercase">
            Accesso riservato
          </h1>
          <p className="text-xs text-white/65 leading-relaxed">{message}</p>
          {email && (
            <p className="text-xs font-mono text-white/50 bg-white/5 border border-white/10 rounded-md px-3 py-1.5 inline-block">
              {email}
            </p>
          )}
        </div>

        <div className="flex items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg border border-white/20 px-4 py-2 text-xs font-medium text-white/85 hover:text-white hover:border-white/40 cursor-pointer"
          >
            Riprova verifica
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-1.5 rounded-lg bg-white text-black font-bold px-4 py-2 text-xs hover:bg-white/90 cursor-pointer"
          >
            <LogOut size={14} /> Esci
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Campi riutilizzabili ---------- */

const inputCls =
  'w-full rounded-md bg-white/5 border border-white/15 px-3 py-2 text-sm text-white outline-none focus:border-white/40 placeholder:text-white/30';

function Thumb({ item }: { item: HomeMediaItem }) {
  if (!item.url) return <div className="w-16 h-24 rounded bg-white/5 shrink-0" />;
  return item.type === 'video' ? (
    <video src={item.url} poster={item.poster} muted playsInline preload="metadata" className="w-16 h-24 object-cover rounded shrink-0 bg-white/5" />
  ) : (
    <img src={item.url} alt="" className="w-16 h-24 object-cover rounded shrink-0 bg-white/5" />
  );
}

function ItemFields({
  item,
  onChange,
  fixedType,
  showDuration,
}: {
  item: HomeMediaItem;
  onChange: (next: HomeMediaItem) => void;
  fixedType?: HomeMediaType;
  showDuration?: boolean;
}) {
  const set = (patch: Partial<HomeMediaItem>) => onChange({ ...item, ...patch });
  const wrongBase = Boolean(item.url && !isAllowedMediaUrl(item.url));
  const wrongPoster = Boolean(item.poster && !isAllowedMediaUrl(item.poster));

  return (
    <div className="flex gap-3 items-start">
      <Thumb item={item} />
      <div className="flex-1 space-y-2 min-w-0">
        <input
          className={inputCls}
          value={item.url}
          placeholder={`${CDN_BASE}/cartella/file.${item.type === 'video' ? 'mp4' : 'jpg'}`}
          onChange={(e) => {
            const url = cleanUrl(e.target.value);
            set(fixedType ? { url } : { url, type: url ? detectMediaType(url) : item.type });
          }}
        />
        {wrongBase && (
          <p className="text-amber-400 text-xs">Il link deve iniziare con {formatAllowedBasesHint()}</p>
        )}

        <div className="flex flex-wrap gap-2 items-center">
          {!fixedType && (
            <select
              className="rounded-md bg-white/5 border border-white/15 px-2 py-1.5 text-xs text-white"
              value={item.type}
              onChange={(e) => set({ type: e.target.value as HomeMediaType })}
            >
              <option value="image">Immagine</option>
              <option value="video">Video</option>
            </select>
          )}
          {showDuration && (
            <label className="flex items-center gap-1 text-xs text-white/60">
              Secondi
              <input
                type="number"
                min={2}
                max={600}
                className="w-16 rounded-md bg-white/5 border border-white/15 px-2 py-1.5 text-xs text-white"
                value={item.duration ?? ''}
                placeholder={item.type === 'video' ? 'fine' : 'auto'}
                onChange={(e) => set({ duration: e.target.value ? Number(e.target.value) : undefined })}
              />
            </label>
          )}
        </div>

        {item.type === 'video' && (
          <>
            <input
              className={inputCls}
              value={item.poster ?? ''}
              placeholder="Poster (immagine CDN) — consigliato per mobile"
              onChange={(e) => set({ poster: cleanUrl(e.target.value) || undefined })}
            />
            {wrongPoster && (
              <p className="text-amber-400 text-xs">
                Anche il poster deve iniziare con {formatAllowedBasesHint()}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- Sponsor del player ---------- */

function SponsorFields({ sponsor, onChange }: { sponsor: HomeSponsor; onChange: (s: HomeSponsor) => void }) {
  const set = (patch: Partial<HomeSponsor>) => onChange({ ...sponsor, ...patch });
  const wrongLogo = Boolean(sponsor.logoUrl && !isAllowedMediaUrl(sponsor.logoUrl));
  const wrongLink = sponsor.link && !/^https:\/\//.test(sponsor.link);

  return (
    <div className="space-y-3 rounded-lg border border-white/10 p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xs uppercase tracking-widest text-white/50">Sponsor nel player</h2>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={sponsor.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
          {sponsor.enabled ? 'Visibile' : 'Nascosto'}
        </label>
      </div>

      {sponsor.enabled && (
        <>
          <div className="flex gap-3 items-start">
            <div className="w-24 h-16 rounded bg-[#0c0c0e] border border-white/10 flex items-center justify-center shrink-0 overflow-hidden">
              {sponsor.logoUrl && <img src={sponsor.logoUrl} alt="" className="max-w-full max-h-full object-contain" />}
            </div>
            <div className="flex-1 space-y-2 min-w-0">
              <input
                className={inputCls}
                value={sponsor.logoUrl}
                placeholder={`${CDN_BASE}/sponsor/logo.png`}
                onChange={(e) => set({ logoUrl: cleanUrl(e.target.value) })}
              />
              {wrongLogo && (
                <p className="text-amber-400 text-xs">Il logo deve iniziare con {formatAllowedBasesHint()}</p>
              )}
              <p className="text-xs text-white/40">Meglio PNG o SVG con sfondo trasparente e logo chiaro: il player è scuro.</p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-2">
            <input
              className={inputCls}
              value={sponsor.name}
              placeholder="Nome sponsor"
              maxLength={60}
              onChange={(e) => set({ name: e.target.value })}
            />
            <input
              className={inputCls}
              value={sponsor.label}
              placeholder="Testo sopra il logo (es. sponsored by)"
              maxLength={40}
              onChange={(e) => set({ label: e.target.value })}
            />
          </div>

          <input
            className={inputCls}
            value={sponsor.link ?? ''}
            placeholder="https://sito-dello-sponsor.com (facoltativo)"
            onChange={(e) => set({ link: e.target.value.trim() || undefined })}
          />
          {wrongLink && <p className="text-amber-400 text-xs">Il link deve iniziare con https://</p>}

          <label className="block text-xs text-white/60">
            Dimensione logo · {Math.round(sponsor.scale * 100)}%
            <input
              type="range"
              min={0.5}
              max={2}
              step={0.05}
              value={sponsor.scale}
              onChange={(e) => set({ scale: Number(e.target.value) })}
              className="w-full mt-1"
            />
          </label>
        </>
      )}
    </div>
  );
}

/* ---------- Striscia homepage (PlayerTicker) ---------- */

const TICKER_MODES: { id: TickerMode; label: string }[] = [
  { id: 'sponsor', label: 'Sponsor' },
  { id: 'amble', label: 'Testi Amblè' },
  { id: 'messages', label: 'Messaggi ascoltatori' },
];

const TICKER_STYLES: { id: TickerStyle; label: string }[] = [
  { id: 'solid', label: 'Pieno' },
  { id: 'outline', label: 'Contorno' },
];

function serializeSponsorLines(items: string[]): string {
  return items.join('\n');
}

function parseSponsorLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function serializeAmbleLines(items: TickerAmbleItem[]): string {
  return items.map((it) => (it.author ? `${it.text} | ${it.author}` : it.text)).join('\n');
}

function parseAmbleLines(raw: string): TickerAmbleItem[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const sep = line.indexOf('|');
      if (sep === -1) return { text: line };
      const text = line.slice(0, sep).trim();
      const author = line.slice(sep + 1).trim();
      return author ? { text, author } : { text };
    })
    .filter((it) => it.text.length > 0);
}

function TickerFields({ ticker, onChange }: { ticker: HomeTicker; onChange: (t: HomeTicker) => void }) {
  const [sponsorText, setSponsorText] = useState(() => serializeSponsorLines(ticker.sponsorItems));
  const [ambleText, setAmbleText] = useState(() => serializeAmbleLines(ticker.ambleItems));

  // Riallinea i textarea se la configurazione viene ricaricata/salvata esternamente
  const sponsorSig = useMemo(() => serializeSponsorLines(ticker.sponsorItems), [ticker.sponsorItems]);
  const ambleSig = useMemo(() => serializeAmbleLines(ticker.ambleItems), [ticker.ambleItems]);

  useEffect(() => {
    setSponsorText((prev) => (serializeSponsorLines(parseSponsorLines(prev)) === sponsorSig ? prev : sponsorSig));
  }, [sponsorSig]);

  useEffect(() => {
    setAmbleText((prev) => (serializeAmbleLines(parseAmbleLines(prev)) === ambleSig ? prev : ambleSig));
  }, [ambleSig]);

  const set = (patch: Partial<HomeTicker>) => onChange({ ...ticker, ...patch });

  const wrongLink = Boolean(ticker.sponsorLink && !/^https:\/\/[^\s]+$/.test(ticker.sponsorLink));
  const sponsorTooMany = ticker.sponsorItems.length > 30;
  const sponsorTooLongIdx = ticker.sponsorItems.findIndex((s) => s.length > 200);
  const ambleTooMany = ticker.ambleItems.length > 30;
  const ambleTooLongIdx = ticker.ambleItems.findIndex(
    (it) => it.text.length > 200 || (it.author ? it.author.length > 200 : false),
  );

  return (
    <div className="space-y-4 rounded-lg border border-white/10 p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xs uppercase tracking-widest text-white/50">Striscia homepage</h2>
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={ticker.enabled}
            onChange={(e) => set({ enabled: e.target.checked })}
          />
          {ticker.enabled ? 'Attiva' : 'Disattiva'}
        </label>
      </div>

      {ticker.enabled && (
        <>
          {/* Modalità */}
          <div>
            <p className="text-xs text-white/50 mb-1.5">Modalità</p>
            <div className="grid grid-cols-3 gap-2">
              {TICKER_MODES.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => set({ mode: id })}
                  className={`rounded-lg border px-2 py-2 text-xs font-medium transition ${
                    ticker.mode === id
                      ? 'border-white bg-white/10 text-white'
                      : 'border-white/15 text-white/60 hover:border-white/40'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Stile e velocità */}
          <div className="grid sm:grid-cols-2 gap-4 items-end">
            <div>
              <p className="text-xs text-white/50 mb-1.5">Stile testo</p>
              <div className="grid grid-cols-2 gap-2">
                {TICKER_STYLES.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => set({ style: id })}
                    className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                      ticker.style === id
                        ? 'border-white bg-white/10 text-white'
                        : 'border-white/15 text-white/60 hover:border-white/40'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <label className="block text-xs text-white/60">
              Velocità · {ticker.speed} px/s
              <input
                type="range"
                min={30}
                max={120}
                step={5}
                value={ticker.speed}
                onChange={(e) => set({ speed: Number(e.target.value) })}
                className="w-full mt-2"
              />
            </label>
          </div>

          {/* Campi Sponsor */}
          <div className={`space-y-2 ${ticker.mode !== 'sponsor' ? 'opacity-65' : ''}`}>
            <div className="flex items-center justify-between">
              <label className="text-xs text-white/60">
                Frasi sponsor (una per riga, max 30 · max 200 caratteri)
              </label>
              <span className="text-[11px] text-white/40">{ticker.sponsorItems.length}/30</span>
            </div>
            <textarea
              rows={4}
              value={sponsorText}
              onChange={(e) => {
                const raw = e.target.value;
                setSponsorText(raw);
                set({ sponsorItems: parseSponsorLines(raw) });
              }}
              placeholder="Inserisci una frase per riga…"
              className={inputCls}
            />
            {sponsorTooMany && <p className="text-amber-400 text-xs">Massimo 30 frasi sponsor consentite.</p>}
            {sponsorTooLongIdx !== -1 && (
              <p className="text-amber-400 text-xs">
                La frase sponsor #{sponsorTooLongIdx + 1} supera i 200 caratteri.
              </p>
            )}

            <input
              className={inputCls}
              value={ticker.sponsorLink ?? ''}
              placeholder="https://sito-dello-sponsor.com"
              onChange={(e) => set({ sponsorLink: e.target.value.trim() || undefined })}
            />
            {wrongLink && <p className="text-amber-400 text-xs">Il link sponsor deve iniziare con https://</p>}
          </div>

          {/* Campi Testi Amblè */}
          <div className={`space-y-2 ${ticker.mode !== 'amble' ? 'opacity-65' : ''}`}>
            <div className="flex items-center justify-between">
              <label className="text-xs text-white/60">
                Testi Amblè (formato: <span className="text-white/80">testo | autore</span>, autore facoltativo)
              </label>
              <span className="text-[11px] text-white/40">{ticker.ambleItems.length}/30</span>
            </div>
            <textarea
              rows={4}
              value={ambleText}
              onChange={(e) => {
                const raw = e.target.value;
                setAmbleText(raw);
                set({ ambleItems: parseAmbleLines(raw) });
              }}
              placeholder={'La musica è il silenzio tra le note | Claude Debussy\nRadio Amblè, in diretta da Firenze'}
              className={inputCls}
            />
            {ambleTooMany && <p className="text-amber-400 text-xs">Massimo 30 testi Amblè consentiti.</p>}
            {ambleTooLongIdx !== -1 && (
              <p className="text-amber-400 text-xs">
                Il testo Amblè #{ambleTooLongIdx + 1} supera i 200 caratteri.
              </p>
            )}
          </div>

          {ticker.mode === 'messages' && (
            <p className="text-xs text-white/50 rounded-md bg-white/5 border border-white/10 px-3 py-2">
              Modalità messaggi ascoltatori: per ora la striscia mostra “Messaggi in diretta in arrivo” in attesa
              della funzione messaggi live.
            </p>
          )}
        </>
      )}
    </div>
  );
}

/* ---------- Statistiche contenuti (sola lettura) ---------- */

interface StatRow {
  id: string;
  title: string;
  typeLabel: string;
  likes: number;
  shares: number;
}

function csvEscape(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function ContentStatsSection() {
  const [rows, setRows] = useState<StatRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sortBy, setSortBy] = useState<'likes' | 'shares'>('likes');
  const [copiedCsv, setCopiedCsv] = useState(false);

  const loadStats = async () => {
    setLoading(true);
    setError('');
    try {
      const snap = await getDocs(collection(db, 'stats'));
      const list: StatRow[] = snap.docs.map((d) => {
        const data = d.data();
        const details = getLikedItemDetails(d.id);
        return {
          id: d.id,
          title: details ? details.title : d.id,
          typeLabel: details ? details.typeLabel : 'ALTRO',
          likes: typeof data.likes === 'number' ? data.likes : 0,
          shares: typeof data.shares === 'number' ? data.shares : 0,
        };
      });
      setRows(list);
    } catch (err) {
      console.error('Failed to load stats collection:', err);
      setError('Impossibile caricare le statistiche da Firestore.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStats();
  }, []);

  const sortedRows = useMemo(() => {
    return [...rows].sort((a, b) => {
      if (sortBy === 'likes') {
        return b.likes - a.likes || b.shares - a.shares || a.title.localeCompare(b.title);
      }
      return b.shares - a.shares || b.likes - a.likes || a.title.localeCompare(b.title);
    });
  }, [rows, sortBy]);

  const totalLikes = useMemo(() => rows.reduce((sum, r) => sum + r.likes, 0), [rows]);
  const totalShares = useMemo(() => rows.reduce((sum, r) => sum + r.shares, 0), [rows]);

  const handleCopyCsv = async () => {
    const header = ['Titolo', 'Tipo', 'Like', 'Condivisioni'];
    const lines = [
      header.map(csvEscape).join(','),
      ...sortedRows.map((r) => [r.title, r.typeLabel, r.likes, r.shares].map(csvEscape).join(',')),
    ];
    const csv = lines.join('\n');

    let ok = false;
    try {
      await navigator.clipboard.writeText(csv);
      ok = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = csv;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch {
        ok = false;
      }
    }

    if (ok) {
      setCopiedCsv(true);
      window.setTimeout(() => setCopiedCsv(false), 2000);
    }
  };

  return (
    <div className="space-y-4 rounded-lg border border-white/10 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BarChart3 size={16} className="text-white/60" />
          <h2 className="text-xs uppercase tracking-widest text-white/70 font-semibold">
            Statistiche contenuti
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadStats}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-md border border-white/15 px-2.5 py-1.5 text-xs text-white/70 hover:text-white hover:border-white/30 disabled:opacity-40 cursor-pointer"
            title="Aggiorna statistiche"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            Aggiorna
          </button>
          <button
            type="button"
            onClick={handleCopyCsv}
            disabled={sortedRows.length === 0}
            className="flex items-center gap-1.5 rounded-md bg-white/10 hover:bg-white/15 border border-white/15 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-30 cursor-pointer"
          >
            {copiedCsv ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
            {copiedCsv ? 'CSV copiato' : 'Copia CSV'}
          </button>
        </div>
      </div>

      {/* Totali in cima */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-md bg-white/[0.04] border border-white/10 px-3 py-2.5">
          <p className="text-[10px] uppercase tracking-wider text-white/45">Totale Like</p>
          <p className="text-xl font-space font-bold text-white mt-0.5">{totalLikes}</p>
        </div>
        <div className="rounded-md bg-white/[0.04] border border-white/10 px-3 py-2.5">
          <p className="text-[10px] uppercase tracking-wider text-white/45">Totale Condivisioni</p>
          <p className="text-xl font-space font-bold text-white mt-0.5">{totalShares}</p>
        </div>
        <div className="rounded-md bg-white/[0.04] border border-white/10 px-3 py-2.5">
          <p className="text-[10px] uppercase tracking-wider text-white/45">Contenuti</p>
          <p className="text-xl font-space font-bold text-white mt-0.5">{rows.length}</p>
        </div>
      </div>

      {/* Ordinamento */}
      <div className="flex items-center gap-2 text-xs">
        <span className="text-white/45">Ordina per:</span>
        <button
          type="button"
          onClick={() => setSortBy('likes')}
          className={`px-2.5 py-1 rounded border transition-colors cursor-pointer ${
            sortBy === 'likes'
              ? 'bg-white text-black border-white font-semibold'
              : 'bg-white/5 text-white/70 border-white/15 hover:text-white'
          }`}
        >
          Like ↓
        </button>
        <button
          type="button"
          onClick={() => setSortBy('shares')}
          className={`px-2.5 py-1 rounded border transition-colors cursor-pointer ${
            sortBy === 'shares'
              ? 'bg-white text-black border-white font-semibold'
              : 'bg-white/5 text-white/70 border-white/15 hover:text-white'
          }`}
        >
          Condivisioni ↓
        </button>
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}

      {loading ? (
        <p className="text-xs text-white/45 py-4">Caricamento statistiche…</p>
      ) : sortedRows.length === 0 ? (
        <p className="text-xs text-white/45 py-4">Nessuna statistica registrata finora.</p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-white/10">
          <table className="w-full text-left text-xs">
            <thead className="bg-white/[0.04] text-white/50 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="px-3 py-2.5 font-medium">Titolo</th>
                <th className="px-3 py-2.5 font-medium">Tipo</th>
                <th className="px-3 py-2.5 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => setSortBy('likes')}
                    className={`uppercase cursor-pointer ${sortBy === 'likes' ? 'text-white font-bold' : 'hover:text-white'}`}
                  >
                    Like {sortBy === 'likes' ? '↓' : ''}
                  </button>
                </th>
                <th className="px-3 py-2.5 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => setSortBy('shares')}
                    className={`uppercase cursor-pointer ${sortBy === 'shares' ? 'text-white font-bold' : 'hover:text-white'}`}
                  >
                    Condivisioni {sortBy === 'shares' ? '↓' : ''}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {sortedRows.map((row) => (
                <tr key={row.id} className="hover:bg-white/[0.02]">
                  <td className="px-3 py-2.5 text-white font-medium max-w-[260px] truncate" title={row.title}>
                    {row.title}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="text-[10px] font-space tracking-wider text-white/60 bg-white/5 border border-white/10 px-2 py-0.5 rounded uppercase whitespace-nowrap">
                      {row.typeLabel}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-white/90">{row.likes}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-white/90">{row.shares}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ---------- Pagina ---------- */

const MODES: { id: HomeBgMode; label: string; Icon: typeof Film }[] = [
  { id: 'video', label: 'Video', Icon: Film },
  { id: 'image', label: 'Immagine', Icon: ImageIcon },
  { id: 'slideshow', label: 'Slideshow', Icon: Layers },
];

type AdminSection = 'homepage' | 'sponsorships' | 'messages' | 'stats' | 'accessi' | 'registro';

function MessagesPlaceholderSection() {
  return (
    <div className="max-w-3xl mx-auto p-5">
      <div className="rounded-lg border border-white/10 bg-white/[0.02] p-6 space-y-2">
        <div className="flex items-center gap-2 text-white/75">
          <MessageSquare size={16} />
          <h2 className="text-xs uppercase tracking-widest font-semibold">Messaggi in diretta</h2>
        </div>
        <p className="text-sm text-white/55">
          La moderazione dei messaggi in diretta sarà disponibile qui non appena la funzione live verrà attivata.
        </p>
      </div>
    </div>
  );
}

function Editor({
  user,
  admin,
  justActivated,
  onLogout,
  onUnauthorized,
}: {
  user: User;
  admin: AdminRecord;
  justActivated?: boolean;
  onLogout: () => Promise<void>;
  onUnauthorized: () => void;
}) {
  const availableSections = useMemo<{ id: AdminSection; label: string }[]>(() => {
    const tabs: { id: AdminSection; label: string }[] = [];
    if (hasAdminPerm(admin, 'home')) tabs.push({ id: 'homepage', label: 'Homepage' });
    if (hasAdminPerm(admin, 'sponsorships')) tabs.push({ id: 'sponsorships', label: 'Sponsorizzazioni' });
    if (hasAdminPerm(admin, 'messages')) tabs.push({ id: 'messages', label: 'Messaggi' });
    if (hasAdminPerm(admin, 'stats')) tabs.push({ id: 'stats', label: 'Statistiche' });
    if (admin.role === 'super') {
      tabs.push({ id: 'accessi', label: 'Accessi' });
      tabs.push({ id: 'registro', label: 'Registro' });
    }
    return tabs;
  }, [admin]);

  const [section, setSection] = useState<AdminSection>(() => availableSections[0]?.id ?? 'homepage');
  const [draft, setDraft] = useState<HomepageConfig | null>(null);
  const [bulk, setBulk] = useState('');
  const [status, setStatus] = useState<{ kind: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const canHome = hasAdminPerm(admin, 'home');

  useEffect(() => {
    if (availableSections.length > 0 && !availableSections.some((t) => t.id === section)) {
      setSection(availableSections[0].id);
    }
  }, [availableSections, section]);

  useEffect(() => {
    if (!canHome) return;
    let cancelled = false;
    fetchHomepageConfig().then((c) => {
      if (!cancelled) setDraft(c ?? FALLBACK_CONFIG);
    });
    return () => {
      cancelled = true;
    };
  }, [canHome]);

  const getIdToken = useCallback(
    (forceRefresh = false) => user.getIdToken(forceRefresh),
    [user],
  );

  const update = (patch: Partial<HomepageConfig>) => {
    if (!draft) return;
    setDraft({ ...draft, ...patch });
    setStatus(null);
  };

  const slides = draft?.slides ?? [];
  const setSlide = (i: number, item: HomeMediaItem) => update({ slides: slides.map((s, j) => (j === i ? item : s)) });
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= slides.length) return;
    const copy = [...slides];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    update({ slides: copy });
  };
  const remove = (i: number) => update({ slides: slides.filter((_, j) => j !== i) });

  const addBulk = () => {
    const links = bulk
      .split(/\r?\n/)
      .map(cleanUrl)
      .filter(Boolean);
    if (!links.length) return;
    update({
      slides: [...slides, ...links.map((url) => ({ id: newId(), type: detectMediaType(url), url }))],
    });
    setBulk('');
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setStatus(null);
    try {
      const res = await callHomepageApi(getIdToken, draft);
      setDraft(res.config);
      setStatus(
        res.purged
          ? { kind: 'ok', text: 'Salvato. La homepage è aggiornata.' }
          : { kind: 'warn', text: 'Salvato, ma la cache Bunny non è stata svuotata: il cambio può richiedere qualche minuto.' },
      );
    } catch (err) {
      const msg = (err as Error).message;
      if (err instanceof ApiAuthError) {
        onUnauthorized();
      }
      setStatus({ kind: 'error', text: msg });
    } finally {
      setSaving(false);
    }
  };

  const previewReady = Boolean(
    draft &&
      ((draft.mode === 'image' && draft.image?.url) ||
        (draft.mode === 'video' && draft.video?.url) ||
        (draft.mode === 'slideshow' && slides.some((s) => s.url))),
  );

  return (
    <div className="h-[100dvh] overflow-y-auto overscroll-contain bg-[#0a0a0a] text-white">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-white/10 bg-[#0a0a0a]/90 backdrop-blur">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-space font-bold tracking-widest text-sm">RADIOAMBLÈ · ADMIN</h1>
          {availableSections.length > 0 && (
            <nav className="flex flex-wrap items-center gap-1 rounded-lg bg-white/5 p-1 border border-white/10">
              {availableSections.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSection(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-space font-bold uppercase tracking-wider transition cursor-pointer ${
                    section === tab.id ? 'bg-white text-black' : 'text-white/65 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {section === 'homepage' && canHome && (
            <button
              type="button"
              onClick={save}
              disabled={saving || !draft}
              className="flex items-center gap-2 rounded-md bg-white text-black text-sm font-bold px-4 py-2 disabled:opacity-40 cursor-pointer"
            >
              <Save size={16} /> {saving ? 'Salvo…' : 'Salva e pubblica'}
            </button>
          )}

          <div className="hidden sm:flex items-center gap-2 rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs">
            <span className="text-white/75 max-w-[180px] truncate">{admin.email || user.email}</span>
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-space uppercase ${
                admin.role === 'super'
                  ? 'bg-[#ff2e55]/20 text-[#ff8aa0]'
                  : 'bg-white/10 text-white/75'
              }`}
            >
              {admin.role === 'super' && <Shield size={10} />}
              {admin.role}
            </span>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="p-2 text-white/50 hover:text-white cursor-pointer"
            aria-label="Esci"
            title="Esci"
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {justActivated && (
        <div className="mx-5 mt-4 rounded-md bg-emerald-500/15 border border-emerald-500/30 px-4 py-3 text-xs text-emerald-200">
          Benvenuto! Il tuo invito è stato attivato sul tuo account Google ({admin.email}).
        </div>
      )}

      {availableSections.length === 0 ? (
        <div className="max-w-xl mx-auto p-8 text-center space-y-2">
          <p className="text-sm text-white/80 font-medium">Nessuna sezione abilitata</p>
          <p className="text-xs text-white/50">
            Il tuo account gestore è attivo, ma non ha ancora permessi assegnati. Contatta un amministratore super.
          </p>
        </div>
      ) : section === 'sponsorships' ? (
        <AdminSponsorships getIdToken={getIdToken} onUnauthorized={onUnauthorized} />
      ) : section === 'messages' ? (
        <MessagesPlaceholderSection />
      ) : section === 'stats' ? (
        <div className="max-w-5xl mx-auto p-5">
          <ContentStatsSection />
        </div>
      ) : section === 'accessi' && admin.role === 'super' ? (
        <AdminAccessManager currentUser={user} currentAdmin={admin} />
      ) : section === 'registro' && admin.role === 'super' ? (
        <AdminAuditLog />
      ) : !draft ? (
        <div className="text-white/60 p-8 text-sm">Carico la configurazione…</div>
      ) : (
        <>
          {status && (
            <div
              className={`mx-5 mt-4 rounded-md px-4 py-3 text-sm ${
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

          <div className="grid md:grid-cols-[1fr_320px] gap-8 p-5">
            <section className="space-y-6 min-w-0">
              {/* Modalità */}
              <div>
                <h2 className="text-xs uppercase tracking-widest text-white/50 mb-2">Sfondo attivo</h2>
                <div className="grid grid-cols-3 gap-2">
                  {MODES.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      onClick={() => update({ mode: id })}
                      className={`flex flex-col items-center gap-1 rounded-lg border py-3 text-sm ${
                        draft.mode === id ? 'border-white bg-white/10' : 'border-white/15 text-white/60 hover:border-white/40'
                      }`}
                    >
                      <Icon size={20} />
                      {label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-white/40 mt-2">
                  Le tre impostazioni restano salvate: puoi preparare lo slideshow e attivarlo quando vuoi.
                </p>
              </div>

              {draft.mode === 'video' && (
                <div className="space-y-2">
                  <h2 className="text-xs uppercase tracking-widest text-white/50">Video in loop</h2>
                  <ItemFields
                    fixedType="video"
                    item={draft.video ?? { id: newId(), type: 'video', url: '' }}
                    onChange={(video) => update({ video: video.url ? video : undefined })}
                  />
                </div>
              )}

              {draft.mode === 'image' && (
                <div className="space-y-2">
                  <h2 className="text-xs uppercase tracking-widest text-white/50">Immagine fissa</h2>
                  <ItemFields
                    fixedType="image"
                    item={draft.image ?? { id: newId(), type: 'image', url: '' }}
                    onChange={(image) => update({ image: image.url ? image : undefined })}
                  />
                </div>
              )}

              {draft.mode === 'slideshow' && (
                <div className="space-y-4">
                  <div className="flex items-end gap-4 flex-wrap">
                    <label className="text-xs text-white/60">
                      Secondi per immagine
                      <input
                        type="number"
                        min={3}
                        max={120}
                        value={draft.imageDuration}
                        onChange={(e) => update({ imageDuration: Number(e.target.value) || 10 })}
                        className="block mt-1 w-24 rounded-md bg-white/5 border border-white/15 px-3 py-2 text-sm text-white"
                      />
                    </label>
                    <p className="text-xs text-white/40 flex-1 min-w-[200px]">
                      I video passano alla slide successiva quando finiscono, oppure dopo i secondi che imposti.
                      Solo immagini = transizione "liquida" attuale; con video = dissolvenza.
                    </p>
                  </div>

                  <ol className="space-y-3">
                    {slides.map((s, i) => (
                      <li key={s.id} className="rounded-lg border border-white/10 p-3">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs text-white/40">#{i + 1}</span>
                          <div className="flex gap-1">
                            <button onClick={() => move(i, -1)} disabled={i === 0} className="p-1.5 text-white/60 disabled:opacity-20" aria-label="Su">
                              <ArrowUp size={16} />
                            </button>
                            <button onClick={() => move(i, 1)} disabled={i === slides.length - 1} className="p-1.5 text-white/60 disabled:opacity-20" aria-label="Giù">
                              <ArrowDown size={16} />
                            </button>
                            <button onClick={() => remove(i)} className="p-1.5 text-red-400/80" aria-label="Elimina">
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                        <ItemFields item={s} onChange={(next) => setSlide(i, next)} showDuration />
                      </li>
                    ))}
                  </ol>

                  <div className="space-y-2">
                    <textarea
                      value={bulk}
                      onChange={(e) => setBulk(e.target.value)}
                      rows={3}
                      placeholder="Incolla uno o più link Bunny (uno per riga): immagini e video, il tipo si riconosce da solo"
                      className={inputCls}
                    />
                    <button
                      onClick={addBulk}
                      disabled={!bulk.trim()}
                      className="flex items-center gap-2 rounded-md border border-white/20 px-3 py-2 text-sm disabled:opacity-30"
                    >
                      <Plus size={16} /> Aggiungi allo slideshow
                    </button>
                  </div>
                </div>
              )}

              {/* Scurimento */}
              <div>
                <h2 className="text-xs uppercase tracking-widest text-white/50 mb-2">
                  Scurimento sfondo · {Math.round(draft.overlay * 100)}%
                </h2>
                <input
                  type="range"
                  min={0}
                  max={0.9}
                  step={0.05}
                  value={draft.overlay}
                  onChange={(e) => update({ overlay: Number(e.target.value) })}
                  className="w-full"
                />
                <p className="text-xs text-white/40 mt-1">Alza se testi e player si leggono male sopra lo sfondo.</p>
              </div>

              <SponsorFields
                sponsor={draft.sponsor ?? DEFAULT_SPONSOR}
                onChange={(sponsor) => update({ sponsor })}
              />

              <TickerFields
                ticker={resolveTicker(draft.ticker)}
                onChange={(ticker) => update({ ticker })}
              />

              {draft.updatedAt && (
                <p className="text-xs text-white/30">Ultimo salvataggio: {new Date(draft.updatedAt).toLocaleString('it-IT')}</p>
              )}
            </section>

            {/* Anteprima telefono */}
            <aside className="md:sticky md:top-20 self-start">
              <h2 className="text-xs uppercase tracking-widest text-white/50 mb-2">Anteprima (non ancora pubblicata)</h2>
              <div className="relative w-full max-w-[300px] aspect-[9/19] rounded-[28px] overflow-hidden border border-white/15 bg-black">
                {previewReady ? (
                  <HomeBackground config={draft} />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center text-xs text-white/30 p-6 text-center">
                    Inserisci un link per vedere l'anteprima
                  </div>
                )}
                {/* Striscia edge-to-edge + player semplificato sopra lo sfondo */}
                <div className="absolute inset-x-0 bottom-7 flex flex-col items-center">
                  <PlayerTicker config={resolveTicker(draft.ticker)} contained className="mb-1.5" />
                  <div className="w-[calc(100%-24px)] rounded-xl bg-[#0c0c0e]/45 backdrop-blur-md border border-white/15 px-3 py-3 flex flex-col items-center text-center">
                    <PlayerSponsor sponsor={draft.sponsor ?? DEFAULT_SPONSOR} />
                    <div className="mt-2 w-9 h-9 rounded-full bg-white" />
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

export default function AdminHome() {
  const { user, loading: authLoading, signIn, logOut } = useAuth();
  const [checkingRole, setCheckingRole] = useState(false);
  const [resolution, setResolution] = useState<AdminResolutionResult | null>(null);
  const [checkError, setCheckError] = useState('');
  const [recheckNonce, setRecheckNonce] = useState(0);

  const triggerRecheck = useCallback(() => {
    setRecheckNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setResolution(null);
      setCheckError('');
      setCheckingRole(false);
      return;
    }

    let cancelled = false;
    setCheckingRole(true);
    setCheckError('');

    resolveOrActivateAdmin(user)
      .then((res) => {
        if (!cancelled) setResolution(res);
      })
      .catch((err) => {
        console.error('[AdminHome] Errore verifica ruolo admin:', err);
        if (!cancelled) {
          setResolution(null);
          setCheckError('Impossibile verificare i permessi su Firestore. Riprova tra poco.');
        }
      })
      .finally(() => {
        if (!cancelled) setCheckingRole(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user, authLoading, recheckNonce]);

  if (authLoading || (user && checkingRole && !resolution)) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-[#0a0a0a] text-white/60 text-sm">
        Verifico accesso…
      </div>
    );
  }

  if (!user) {
    return <AdminGoogleLogin onSignIn={signIn} />;
  }

  if (checkError) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-[#0a0a0a] p-6">
        <div className="w-full max-w-sm rounded-xl border border-white/10 bg-white/[0.02] p-6 space-y-4 text-center">
          <p className="text-sm text-red-300">{checkError}</p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={triggerRecheck}
              className="rounded-lg border border-white/20 px-4 py-2 text-xs text-white cursor-pointer"
            >
              Riprova
            </button>
            <button
              type="button"
              onClick={logOut}
              className="rounded-lg bg-white text-black font-bold px-4 py-2 text-xs cursor-pointer"
            >
              Esci
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!resolution || resolution.status !== 'authorized') {
    const reason =
      resolution?.status === 'suspended'
        ? 'suspended'
        : resolution?.status === 'unverified_invite'
          ? 'unverified_invite'
          : 'denied';
    return (
      <AccessDeniedScreen
        email={user.email || ''}
        reason={reason}
        onRetry={triggerRecheck}
        onLogout={logOut}
      />
    );
  }

  return (
    <Editor
      user={user}
      admin={resolution.admin}
      justActivated={resolution.justActivated}
      onLogout={logOut}
      onUnauthorized={triggerRecheck}
    />
  );
}
