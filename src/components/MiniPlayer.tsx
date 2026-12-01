import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { PlayButtonIcon } from './PlayButtonIcon';
import { useSwipe } from '../hooks/useSwipe';
import { USE_VINYL_MINI } from '../config/ui';
import { ensureVinylStyle } from './VinylPlayButton';
import { LikeButton } from './LikeButton';
import { usePlayer } from '../contexts/PlayerContext';
import { getStatIdFromPath } from '../lib/itemDetails';

export interface NowPlaying {
  /** Titolo del brano / episodio / "Diretta" */
  title: string;
  /** Autore, playlist o programma */
  subtitle?: string;
  /** Copertina (URL immagine) */
  image?: string;
  /** Pagina da aprire toccando il mini player */
  href?: string;
}

interface MiniPlayerProps {
  visible: boolean;
  meta: NowPlaying | null;
  playing: boolean;
  loading: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onClose: () => void;
}

function isLikeableItemId(id?: string): id is string {
  if (!id) return false;
  return (
    id === 'radio-amble-live' ||
    id.startsWith('djset_track:') ||
    id.startsWith('playlist_song:') ||
    id.startsWith('podcast_episode:') ||
    id.startsWith('musiktalk_ep:')
  );
}

/**
 * Barra di riproduzione compatta, visibile in tutte le pagine mentre qualcosa suona.
 * Posizionamento: su mobile sopra la nav in basso (usa la variabile CSS --bottom-nav-h, default 64px),
 * su desktop centrata in basso.
 */
export function MiniPlayer({ visible, meta, playing, loading, onToggle, onOpen, onClose }: MiniPlayerProps) {
  ensureVinylStyle();
  const { userLikes, toggleLike } = usePlayer();
  const resolvedId = meta?.href ? getStatIdFromPath(meta.href) : undefined;
  const likeItemId = isLikeableItemId(resolvedId) ? resolvedId : undefined;
  const isLiked = likeItemId ? userLikes.includes(likeItemId) : false;

  const isTouch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const swipeRef = useSwipe<HTMLDivElement>(
    {
      onSwipe: (d) => {
        if (d === 'down') onClose();
        if (d === 'up') onOpen();
      },
    },
    isTouch,
  );

  return (
    <AnimatePresence>
      {visible && meta && (
        <motion.div
          key="mini-player"
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="fixed z-50 left-2 right-2 md:left-0 md:right-0 md:mx-auto md:w-[440px]"
          style={{ bottom: 'calc(var(--bottom-nav-h, 64px) + env(safe-area-inset-bottom, 0px) + 8px)' }}
        >
          <div
            ref={swipeRef}
            data-no-swipe
            className="glass-panel animated-gradient-border flex items-center gap-3 bg-[#0c0c0e]/45 backdrop-blur-md shadow-2xl p-2 pr-3"
          >
            <button
              type="button"
              onClick={onOpen}
              className="flex items-center gap-3 flex-1 min-w-0 text-left"
              aria-label={`Apri ${meta.title}`}
            >
              {meta.image ? (
                <img
                  src={meta.image}
                  alt=""
                  className={`w-11 h-11 object-cover shrink-0 bg-white/5 ${
                    USE_VINYL_MINI ? 'rounded-full ra-vinyl-disc' : 'rounded-lg'
                  }`}
                  style={USE_VINYL_MINI ? { animationPlayState: playing && !loading ? 'running' : 'paused' } : undefined}
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className={`w-11 h-11 shrink-0 bg-white/10 ${USE_VINYL_MINI ? 'rounded-full' : 'rounded-lg'}`} />
              )}
              <span className="flex flex-col min-w-0">
                <span className="font-space font-bold text-[13px] text-white truncate">{meta.title}</span>
                {(loading ||
                  (meta.subtitle &&
                    meta.subtitle.replace(/\s+/g, ' ').trim().toLowerCase() !==
                      meta.title.replace(/\s+/g, ' ').trim().toLowerCase())) && (
                  <span className="font-sans text-[11px] text-white/55 truncate">
                    {loading ? 'Connessione…' : meta.subtitle}
                  </span>
                )}
              </span>
            </button>

            {likeItemId && (
              <LikeButton
                itemId={likeItemId}
                isLiked={isLiked}
                onToggle={toggleLike}
                size={17}
                strokeWidth={isLiked ? 2.4 : 1.75}
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  isLiked ? 'text-[#ff2e55]' : 'text-white/60 hover:text-white'
                }`}
                iconClassName={isLiked ? 'fill-[#ff2e55]' : ''}
                title={isLiked ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}
                ariaLabel={isLiked ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}
              />
            )}

            <button
              type="button"
              onClick={onToggle}
              className="w-10 h-10 rounded-full bg-white flex items-center justify-center shrink-0 active:scale-95 transition-transform"
              aria-label={loading ? 'Connessione in corso' : playing ? 'Pausa' : 'Play'}
            >
              <PlayButtonIcon playing={playing} loading={loading} size={18} />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center text-white/50 hover:text-white shrink-0"
              aria-label="Ferma e chiudi"
            >
              <X size={18} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
