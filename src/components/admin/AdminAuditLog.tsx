import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { Check, Copy, History, RefreshCw } from 'lucide-react';
import { db } from '../../lib/firebase';
import {
  AuditLogEntry,
  copyTextToClipboard,
  csvEscape,
  formatRomeDateTime,
  timestampToDate,
} from '../../lib/adminAuth';

export function AdminAuditLog() {
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterEmail, setFilterEmail] = useState('');
  const [filterSection, setFilterSection] = useState('');
  const [copiedCsv, setCopiedCsv] = useState(false);

  const loadLog = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const q = query(collection(db, 'auditLog'), orderBy('at', 'desc'), limit(200));
      const snap = await getDocs(q);
      const list: AuditLogEntry[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          uid: typeof data.uid === 'string' ? data.uid : '',
          email: typeof data.email === 'string' ? data.email : '',
          section: typeof data.section === 'string' ? data.section : '',
          action: typeof data.action === 'string' ? data.action : '',
          detail: typeof data.detail === 'string' ? data.detail : undefined,
          at: timestampToDate(data.at),
        };
      });
      setEntries(list);
    } catch (err) {
      console.error('[AdminAuditLog] Errore lettura registro:', err);
      setError('Impossibile caricare il registro attività da Firestore.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLog();
  }, [loadLog]);

  const emails = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      if (e.email) set.add(e.email);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [entries]);

  const sections = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      if (e.section) set.add(e.section);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [entries]);

  const filtered = useMemo(() => {
    return entries.filter((e) => {
      if (filterEmail && e.email !== filterEmail) return false;
      if (filterSection && e.section !== filterSection) return false;
      return true;
    });
  }, [entries, filterEmail, filterSection]);

  const handleCopyCsv = async () => {
    const header = ['Data/ora (Europe/Rome)', 'Chi', 'Sezione', 'Azione', 'Dettaglio'];
    const lines = [
      header.map(csvEscape).join(','),
      ...filtered.map((row) =>
        [
          formatRomeDateTime(row.at),
          row.email || row.uid,
          row.section,
          row.action,
          row.detail || '',
        ]
          .map(csvEscape)
          .join(','),
      ),
    ];
    const ok = await copyTextToClipboard(lines.join('\n'));
    if (ok) {
      setCopiedCsv(true);
      window.setTimeout(() => setCopiedCsv(false), 2000);
    }
  };

  return (
    <div className="max-w-6xl mx-auto p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xs uppercase tracking-widest text-white/50 flex items-center gap-2">
            <History size={15} /> Registro attività (ultime 200 voci)
          </h2>
          <p className="text-xs text-white/45 mt-1">
            Traccia in sola lettura di modifiche a homepage, sponsorizzazioni e gestione accessi.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadLog}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-md border border-white/15 px-2.5 py-1.5 text-xs text-white/75 hover:text-white hover:border-white/35 disabled:opacity-40 cursor-pointer"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            Aggiorna
          </button>
          <button
            type="button"
            onClick={handleCopyCsv}
            disabled={filtered.length === 0}
            className="flex items-center gap-1.5 rounded-md bg-white/10 hover:bg-white/15 border border-white/15 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-30 cursor-pointer"
          >
            {copiedCsv ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
            {copiedCsv ? 'CSV copiato' : 'Copia CSV'}
          </button>
        </div>
      </div>

      {/* Filtri */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-white/10 bg-white/[0.02] p-3">
        <label className="flex items-center gap-2 text-xs text-white/60">
          Persona
          <select
            value={filterEmail}
            onChange={(e) => setFilterEmail(e.target.value)}
            className="rounded-md bg-[#111] border border-white/15 px-2.5 py-1.5 text-xs text-white outline-none focus:border-white/40"
          >
            <option value="">Tutte ({emails.length})</option>
            {emails.map((email) => (
              <option key={email} value={email}>
                {email}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-2 text-xs text-white/60">
          Sezione
          <select
            value={filterSection}
            onChange={(e) => setFilterSection(e.target.value)}
            className="rounded-md bg-[#111] border border-white/15 px-2.5 py-1.5 text-xs text-white outline-none focus:border-white/40"
          >
            <option value="">Tutte ({sections.length})</option>
            {sections.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>
        </label>

        {(filterEmail || filterSection) && (
          <button
            type="button"
            onClick={() => {
              setFilterEmail('');
              setFilterSection('');
            }}
            className="text-xs text-white/60 hover:text-white underline cursor-pointer"
          >
            Azzera filtri
          </button>
        )}

        <span className="ml-auto text-[11px] text-white/40">
          {filtered.length} di {entries.length} voci
        </span>
      </div>

      {error && (
        <div className="rounded-md bg-red-500/15 border border-red-500/25 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-white/45 py-6">Caricamento registro…</p>
      ) : filtered.length === 0 ? (
        <p className="text-xs text-white/45 py-6">Nessuna voce nel registro con i filtri selezionati.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-white/10">
          <table className="w-full text-left text-xs">
            <thead className="bg-white/[0.04] text-white/50 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="px-3 py-2.5 font-medium whitespace-nowrap">Data / ora</th>
                <th className="px-3 py-2.5 font-medium">Chi</th>
                <th className="px-3 py-2.5 font-medium">Sezione</th>
                <th className="px-3 py-2.5 font-medium">Azione</th>
                <th className="px-3 py-2.5 font-medium">Dettaglio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filtered.map((row) => (
                <tr key={row.id} className="hover:bg-white/[0.02]">
                  <td className="px-3 py-2.5 font-mono text-[11px] text-white/65 whitespace-nowrap">
                    {formatRomeDateTime(row.at)}
                  </td>
                  <td className="px-3 py-2.5 text-white/90 whitespace-nowrap">{row.email || row.uid}</td>
                  <td className="px-3 py-2.5">
                    <span className="text-[10px] font-space tracking-wider text-white/75 bg-white/5 border border-white/10 px-2 py-0.5 rounded uppercase whitespace-nowrap">
                      {row.section || '—'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-white font-medium whitespace-nowrap">{row.action}</td>
                  <td className="px-3 py-2.5 text-white/65 max-w-[360px] break-words">{row.detail || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
