import { HomeTicker, resolveTicker } from '../types/homepage';
import { Campaign } from '../types/sponsorships';

/**
 * Costruisce la configurazione di PlayerTicker per una pagina con campagna sponsor attiva,
 * ereditando stile (pieno/contorno) e velocità dalla configurazione della homepage
 * e sovrascrivendo solo contenuto e link della campagna.
 */
export function buildCampaignTicker(
  homeTicker: Partial<HomeTicker> | null | undefined,
  campaign: Campaign | null | undefined,
): HomeTicker | null {
  const marqueeItems =
    campaign?.marquee?.items?.map((item) => item.trim()).filter(Boolean) ?? [];
  if (!campaign || marqueeItems.length === 0) return null;

  return {
    ...resolveTicker(homeTicker),
    enabled: true,
    mode: 'sponsor',
    sponsorItems: marqueeItems,
    sponsorLink: campaign.sponsor.link,
  };
}
