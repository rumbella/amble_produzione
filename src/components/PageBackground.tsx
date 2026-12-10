import React, { useMemo } from 'react';
import { HomeBackground } from './HomeBackground';
import { Background, backgroundToHomeConfig, hasBackgroundMedia } from '../types/sponsorships';

export interface PageBackgroundProps {
  /** Sfondo configurato da campagna sponsor o sfondo editoriale */
  background?: Background;
  /** Immagine di default del contenuto (copertina/foto DJ) quando non c'è uno sfondo personalizzato */
  fallbackImage?: string;
  /** Scurimento per il fallback immagine (default 0.6) */
  overlayOpacity?: number;
  /** Se true renderizza absolute nel contenitore padre (usato nell'anteprima telefono in /admin) */
  contained?: boolean;
  className?: string;
}

/**
 * Sfondo full-page riutilizzabile per le pagine di contenuto.
 * Quando è presente un `background` (campagna o editoriale), usa esattamente
 * lo stesso motore `HomeBackground` della homepage (video affidabile su mobile,
 * poster, risparmio dati, nessun load() al primo mount, WebGL slideshow).
 */
export const PageBackground = React.memo(function PageBackground({
  background,
  fallbackImage,
  overlayOpacity = 0.6,
  contained = false,
  className = '',
}: PageBackgroundProps) {
  const bgSignature = hasBackgroundMedia(background) ? JSON.stringify(background) : '';

  const homeConfig = useMemo(() => {
    if (!bgSignature || !background) return null;
    return backgroundToHomeConfig(background);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bgSignature]);

  const wrapperCls = contained
    ? `absolute inset-0 w-full h-full pointer-events-none overflow-hidden select-none bg-[#0a0a0a] ${className}`
    : `fixed inset-0 w-full -z-10 pointer-events-none overflow-hidden select-none bg-[#0a0a0a] ${className}`;

  const wrapperStyle = contained ? undefined : { height: 'var(--app-height, 100dvh)' };

  if (homeConfig) {
    return (
      <div className={wrapperCls} style={wrapperStyle} aria-hidden="true">
        <HomeBackground config={homeConfig} />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0a] via-transparent to-black/50 pointer-events-none" />
      </div>
    );
  }

  if (fallbackImage) {
    return (
      <div className={wrapperCls} style={wrapperStyle} aria-hidden="true">
        <img
          src={fallbackImage}
          alt=""
          className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-red-950/25 mix-blend-multiply pointer-events-none" />
        <div
          className="absolute inset-0 bg-black pointer-events-none transition-opacity duration-300"
          style={{ opacity: overlayOpacity }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0a] via-transparent to-black/60 pointer-events-none" />
      </div>
    );
  }

  return <div className={wrapperCls} style={wrapperStyle} aria-hidden="true" />;
});

export default PageBackground;
