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
        compact ? 'h-6 max-w-[160px]' : 'h-8 md:h-10 max-w-[240px] md:max-w-[300px]'
      }`}
      referrerPolicy="no-referrer"
    />
  ) : (
    <span
      className={`font-space font-bold uppercase tracking-[0.16em] text-white/90 ${
        compact ? 'text-[10px]' : 'text-sm md:text-base'
      }`}
    >
      {sponsor.name}
    </span>
  );

  return (
    <div className={`flex flex-col items-center ${className}`}>
      {sponsor.label && (
        <span className="text-[9px] md:text-[10px] leading-none tracking-wider text-white/55 font-sans mb-1.5">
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
