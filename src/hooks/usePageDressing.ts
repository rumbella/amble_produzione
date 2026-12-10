import { useEffect, useMemo, useState } from 'react';
import { PageDressingResult, resolvePageDressing } from '../types/sponsorships';
import { useSponsorshipsConfig } from './useSponsorshipsConfig';

/**
 * Restituisce la campagna sponsor attiva (se presente) e lo sfondo vincente
 * per un dato targetId ('djset:2', 'playlist:12', 'podcast:5', 'musiktalk', ecc.).
 *
 * Ordine di priorità sfondo:
 * 1) campagna sponsor attiva (specifico > categoria > all; a parità, più recente)
 * 2) sfondo editoriale con target specifico
 * 3) sfondo editoriale di categoria
 * 4) sfondo editoriale 'all'
 * 5) undefined (la pagina usa il suo default: copertina o neutro)
 */
export function usePageDressing(targetId: string): PageDressingResult {
  const config = useSponsorshipsConfig();
  const [minuteTick, setMinuteTick] = useState(() => Math.floor(Date.now() / 60_000));

  const hasScheduledWindow = useMemo(
    () => config.campaigns.some((c) => c.active && (Boolean(c.startsAt) || Boolean(c.endsAt))),
    [config.campaigns],
  );

  useEffect(() => {
    if (!hasScheduledWindow) return;
    const id = window.setInterval(() => {
      setMinuteTick(Math.floor(Date.now() / 60_000));
    }, 60_000);
    return () => window.clearInterval(id);
  }, [hasScheduledWindow]);

  return useMemo(() => {
    void minuteTick;
    return resolvePageDressing(config, targetId, new Date());
  }, [config, targetId, minuteTick]);
}
