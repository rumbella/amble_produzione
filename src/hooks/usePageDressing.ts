import { useEffect, useMemo, useState } from 'react';
import { PageDressingResult, PageKind, resolvePageDressing } from '../types/sponsorships';
import { useSponsorshipsConfig } from './useSponsorshipsConfig';

/**
 * Restituisce la campagna sponsor attiva (se presente) e lo sfondo vincente
 * per un dato targetId ('djset:2', 'playlist:12', 'podcast:5', 'musiktalk', ecc.).
 *
 * Priorità sfondo:
 * - pageKind 'player' (default): sfondo campagna > sfondo editoriale (specifico > categoria > all) > default
 * - pageKind 'list': sfondo campagna ignorato; sfondo editoriale (specifico > categoria > all) > default
 * In entrambi i casi `campaign` è restituito per striscia sponsor e logo.
 */
export function usePageDressing(
  targetId: string,
  options?: { pageKind?: PageKind },
): PageDressingResult {
  const config = useSponsorshipsConfig();
  const [minuteTick, setMinuteTick] = useState(() => Math.floor(Date.now() / 60_000));
  const pageKind = options?.pageKind;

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
    return resolvePageDressing(config, targetId, new Date(), { pageKind });
  }, [config, targetId, minuteTick, pageKind]);
}
