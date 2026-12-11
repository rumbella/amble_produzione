import React from 'react';
import {
  CampaignSponsor,
  isSafeHttpsUrl,
  normalizeSponsorLogoScale,
} from '../types/sponsorships';

export interface CampaignPlayerSponsorProps {
  sponsor: CampaignSponsor;
  variant?: 'player' | 'hero';
  compact?: boolean;
  className?: string;
}

/**
 * Blocco sponsor (label + logo/nome + link opzionale) mostrato nei player
 * e nella testata (variant="hero") delle pagine programma quando una campagna sponsor è attiva.
 */
export function CampaignPlayerSponsor({
  sponsor,
  variant = 'player',
  compact = false,
  className = '',
}: CampaignPlayerSponsorProps) {
  if (!sponsor?.name && !sponsor?.logoUrl) return null;

  const safeLink = isSafeHttpsUrl(sponsor.link) ? sponsor.link.trim() : null;
  const isHero = variant === 'hero';
  const heroScale = normalizeSponsorLogoScale(sponsor.logoScale);

  const visual = sponsor.logoUrl ? (
    isHero ? (
      <img
        src={sponsor.logoUrl}
        alt={sponsor.name || 'Sponsor'}
        style={{
          height: compact
            ? `calc(${heroScale} * clamp(32px, 8vw, 56px))`
            : `calc(${heroScale} * clamp(64px, 16vw, 112px))`,
        }}
        className={`block w-auto object-contain select-none pointer-events-none ${
          compact ? 'max-w-full' : 'max-w-[min(100%,320px)] md:max-w-[380px]'
        }`}
        referrerPolicy="no-referrer"
      />
    ) : (
      <img
        src={sponsor.logoUrl}
        alt={sponsor.name || 'Sponsor'}
        className={`block w-auto object-contain select-none pointer-events-none ${
          compact ? 'h-6 max-w-[160px]' : 'h-8 md:h-10 max-w-[240px] md:max-w-[300px]'
        }`}
        referrerPolicy="no-referrer"
      />
    )
  ) : (
    <span
      className={`font-space font-bold uppercase tracking-[0.16em] text-white/90 ${
        isHero
          ? compact
            ? 'text-sm'
            : 'text-lg md:text-2xl'
          : compact
            ? 'text-[10px]'
            : 'text-sm md:text-base'
      }`}
    >
      {sponsor.name}
    </span>
  );

  const containerAlign = isHero
    ? compact
      ? 'items-center'
      : 'items-center md:items-start'
    : 'items-center';

  const labelClass = isHero
    ? compact
      ? 'text-[9px] leading-none tracking-wider text-white/55 font-sans mb-1.5'
      : 'text-[10px] md:text-[11px] leading-none tracking-wider text-white/55 font-sans mb-2'
    : 'text-[9px] md:text-[10px] leading-none tracking-wider text-white/55 font-sans mb-1.5';

  return (
    <div className={`flex flex-col max-w-full ${containerAlign} ${className}`}>
      {sponsor.label && <span className={labelClass}>{sponsor.label}</span>}
      {safeLink ? (
        <a
          href={safeLink}
          target="_blank"
          rel="noopener noreferrer sponsored"
          className="inline-flex items-center justify-center max-w-full cursor-pointer transition-transform duration-200 hover:scale-105"
          title={`Visita ${sponsor.name || safeLink.replace(/^https?:\/\/(www\.)?/, '')}`}
        >
          {visual}
        </a>
      ) : (
        <div className="inline-flex items-center justify-center max-w-full">{visual}</div>
      )}
    </div>
  );
}

export default CampaignPlayerSponsor;
