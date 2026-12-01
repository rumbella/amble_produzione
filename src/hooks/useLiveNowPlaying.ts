import { useEffect, useState } from 'react';

export interface LiveTrack {
  title: string | null;
  artist: string | null;
  artwork: string | null;
  listeners: number | null;
  live: boolean;
}

const EMPTY: LiveTrack = { title: null, artist: null, artwork: null, listeners: null, live: true };
const POLL_MS = 15_000;

/**
 * Brano in onda sulla diretta, aggiornato ogni 15 secondi.
 * Si ferma quando la pagina non è visibile (schermo spento, altra app), così non consuma dati e batteria.
 * enabled=false: nessuna richiesta.
 */
export function useLiveNowPlaying(enabled: boolean): LiveTrack {
  const [track, setTrack] = useState<LiveTrack>(EMPTY);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: number | undefined;

    const load = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const r = await fetch('/api/now-playing', { cache: 'no-store' });
        if (!r.ok) return;
        const d = (await r.json()) as LiveTrack;
        if (!stopped)
          setTrack((prev) =>
            prev.title === d.title && prev.artist === d.artist && prev.artwork === d.artwork && prev.listeners === d.listeners
              ? prev
              : d,
          );
      } catch {
        /* rete assente: si riprova al prossimo giro */
      }
    };

    const loop = () => {
      load();
      timer = window.setTimeout(loop, POLL_MS);
    };
    loop();

    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled]);

  return track;
}
