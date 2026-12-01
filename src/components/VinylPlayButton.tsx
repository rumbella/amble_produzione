import React, { useEffect, useState } from 'react';
import { PlayButtonIcon } from './PlayButtonIcon';

const FALLBACK_LABEL = 'https://radioamble-cdn.b-cdn.net/logo_radioamble.png';

// Stili una volta sola: rotazione da 33 giri (un giro ogni 3,6 s), ferma per chi ha "riduci movimento".
const STYLE_ID = 'ra-vinyl-style';
const CSS = `
@keyframes ra-vinyl-spin { to { transform: rotate(360deg); } }
.ra-vinyl-disc { animation: ra-vinyl-spin 3.6s linear infinite; }
@media (prefers-reduced-motion: reduce) { .ra-vinyl-disc { animation: none !important; } }
`;

function ensureStyle() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  document.head.appendChild(el);
}

interface VinylPlayButtonProps {
  /** Copertina del brano: stampata su tutta la superficie del disco (picture disc) */
  artwork?: string | null;
  playing: boolean;
  loading: boolean;
  onClick: () => void;
  /** Diametro in px (default 84) */
  size?: number;
  ariaLabel?: string;
}

/**
 * Pulsante play a forma di "picture disc": l'immagine occupa tutto il disco,
 * con solchi leggeri sopra. Gira mentre suona, si ferma in pausa.
 * L'icona play/pausa resta sempre visibile al centro.
 */
export function VinylPlayButton({ artwork, playing, loading, onClick, size = 84, ariaLabel }: VinylPlayButtonProps) {
  ensureStyle();
  const spinning = playing && !loading;

  // Se la copertina non si carica si passa al logo; se manca anche quello, disco scuro senza immagine
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => setFailed(null), [artwork]);
  const wanted = artwork || FALLBACK_LABEL;
  const image = failed === wanted ? (wanted === FALLBACK_LABEL ? null : FALLBACK_LABEL) : wanted;

  const iconSize = Math.round(size * 0.6); // cerchio bianco grande: il Play resta il protagonista

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel ?? (loading ? 'Connessione in corso' : playing ? 'Pausa' : 'Play')}
      className="relative rounded-full shrink-0 transition-transform hover:scale-105 active:scale-95 shadow-[0_8px_28px_rgba(0,0,0,0.55)]"
      style={{ width: size, height: size }}
    >
      {/* Disco che gira: immagine su tutta la superficie + solchi leggeri */}
      <span
        className="ra-vinyl-disc absolute inset-0 rounded-full overflow-hidden"
        style={{ animationPlayState: spinning ? 'running' : 'paused', background: '#111113' }}
        aria-hidden="true"
      >
        {image && (
          <img
            key={image}
            src={image}
            alt=""
            onError={() => setFailed(image)}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
        {/* solchi: anelli sottili semitrasparenti, l'immagine si vede attraverso */}
        <span
          className="absolute inset-0 rounded-full"
          style={{
            background:
              'repeating-radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 0px, rgba(0,0,0,0) 2px, rgba(0,0,0,0.22) 2.6px, rgba(0,0,0,0) 3.4px)',
          }}
        />
        {/* bordo esterno del disco e zona liscia vicino al centro */}
        <span
          className="absolute inset-0 rounded-full"
          style={{
            boxShadow: 'inset 0 0 0 2px rgba(0,0,0,0.55), inset 0 0 0 3px rgba(255,255,255,0.08)',
            background: 'radial-gradient(circle at 50% 50%, rgba(0,0,0,0.25) 0%, rgba(0,0,0,0) 24%)',
          }}
        />
      </span>

      {/* Riflesso fermo, come la luce su un disco vero */}
      <span
        className="absolute inset-0 rounded-full pointer-events-none"
        style={{
          background:
            'conic-gradient(from 200deg, rgba(255,255,255,0) 0deg, rgba(255,255,255,0.16) 40deg, rgba(255,255,255,0) 80deg, rgba(255,255,255,0) 180deg, rgba(255,255,255,0.10) 220deg, rgba(255,255,255,0) 260deg)',
        }}
        aria-hidden="true"
      />

      {/* Comando sempre leggibile al centro */}
      <span
        className="absolute rounded-full bg-white/90 backdrop-blur-sm flex items-center justify-center shadow-md"
        style={{
          width: iconSize,
          height: iconSize,
          left: (size - iconSize) / 2,
          top: (size - iconSize) / 2,
        }}
        aria-hidden="true"
      >
        <PlayButtonIcon playing={playing} loading={loading} size={Math.round(iconSize * 0.48)} />
      </span>
    </button>
  );
}
