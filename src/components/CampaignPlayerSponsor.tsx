import React from 'react';
import { CampaignSponsor, isSafeHttpsUrl } from '../types/sponsorships';

export interface CampaignPlayerSponsorProps {
  sponsor: CampaignSponsor;
  compact?: boolean;
  className?: string;
}

/**
 * Blocco sponsor (label + logo/nome + link opzionale) mostrato nei player
 * dei contenuti quando una campagna sponsor è attiva.
 */
export function CampaignPlayerSponsor({
  sponsor,
  compact = false,
  className = '',
}: CampaignPlayerSponsorProps) {
  if (!sponsor?.name && !sponsor?.logoUrl) return null;

  const safeLink = isSafeHttpsUrl(sponsor.link) ? sponsor.link.trim() : null;

  const visual = sponsor.logoUrl ? (
    <img
      src={sponsor.logoUrl}
      alt={sponsor.name || 'Sponsor'}
      className={`block w-auto object-contain select-none pointer-events-none ${
        compact ? 'max-w-[130px] max-h-[28px]' : 'max-w-[190px] max-h-[40px] sm:max-h-[46px]'
      }`}
      referrerPolicy="no-referrer"
    />
  ) : (
    <span
      className={`font-space font-bold uppercase tracking-[0.16em] text-white/90 ${
        compact ? 'text-[10px]' : 'text-xs'
      }`}
    >
      {sponsor.name}
    </span>
  );

  return (
    <div className={`flex flex-col items-center ${className}`}>
      {sponsor.label && (
        <span className="text-[9px] leading-none tracking-wider text-white/45 font-sans mb-1">
          {sponsor.label}
        </span>
      )}
      {safeLink ? (
        <a
          href={safeLink}
          target="_blank"
          rel="noopener noreferrer sponsored"
          className="inline-flex items-center justify-center cursor-pointer transition-transform duration-200 hover:scale-105"
          title={`Visita ${sponsor.name || safeLink.replace(/^https?:\/\/(www\.)?/, '')}`}
        >
          {visual}
        </a>
      ) : (
        <div className="inline-flex items-center justify-center">{visual}</div>
      )}
    </div>
  );
}

export default CampaignPlayerSponsor;
