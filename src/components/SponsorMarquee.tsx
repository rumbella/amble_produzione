import React from 'react';
import { ExternalLink } from 'lucide-react';
import { isSafeHttpsUrl } from '../types/sponsorships';

export interface SponsorMarqueeProps {
  items: string[];
  sponsorName?: string;
  link?: string;
  className?: string;
}

/**
 * Striscia scorrevole sponsor in cima alle pagine coperte da una campagna attiva.
 */
export function SponsorMarquee({
  items,
  sponsorName,
  link,
  className = '',
}: SponsorMarqueeProps) {
  const cleanItems = (items ?? []).map((s) => s.trim()).filter(Boolean);
  if (cleanItems.length === 0) return null;

  const safeHref = isSafeHttpsUrl(link) ? link.trim() : null;
  const joinedText = cleanItems.join('  •  ');

  const segment = (
    <div className="flex items-center gap-5 whitespace-nowrap py-1">
      <span className="text-[10px] font-space font-bold tracking-[0.2em] text-[#ff2e55] uppercase">
        SPONSOR
      </span>
      <span className="text-xs font-sans font-medium tracking-wider text-white/90">
        {joinedText}
      </span>
      {safeHref && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-[10px] font-space text-white/90 tracking-widest uppercase">
          Scopri
          <ExternalLink size={10} />
        </span>
      )}
      <span className="text-white/25 select-none" aria-hidden="true">
        •
      </span>
    </div>
  );

  const inner = (
    <div className="w-full flex overflow-x-hidden">
      <div className="animate-marquee shrink-0 gap-5 items-center">
        {segment}
        {segment}
        {segment}
        {segment}
      </div>
    </div>
  );

  const baseCls = `block w-full overflow-hidden bg-black/45 backdrop-blur-md border-y border-white/10 ${
    safeHref ? 'cursor-pointer hover:bg-black/65 transition-colors' : ''
  } ${className}`;

  if (safeHref) {
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer sponsored"
        className={baseCls}
        aria-label={sponsorName ? `Visita sponsor ${sponsorName}` : 'Visita sito sponsor'}
      >
        {inner}
      </a>
    );
  }

  return <div className={baseCls}>{inner}</div>;
}

export default SponsorMarquee;
