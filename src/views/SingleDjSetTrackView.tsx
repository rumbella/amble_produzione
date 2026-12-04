import React, { useEffect } from 'react';
import { useParams, useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { SkipBack, SkipForward } from 'lucide-react';
import { DJSET_ITEMS, getDjSetSongs } from '../data/djsets';
import PlayerTicker from '../components/PlayerTicker';
import { PlayButtonIcon } from '../components/PlayButtonIcon';
import { usePlayer } from '../contexts/PlayerContext';
import { usePlayerHeightObserver } from '../hooks/usePlayerHeightObserver';
import { PageBackground } from '../components/PageBackground';
import { SponsorMarquee } from '../components/SponsorMarquee';
import { SponsorSpotModal, useSponsorSpot } from '../components/SponsorSpotModal';
import { useSwipe } from '../hooks/useSwipe';
import { useHeartBurst } from '../components/HeartBurst';
import { ShareButton, useShare } from '../components/ShareButton';
import { ContentNotFound } from '../components/ContentNotFound';
import { setPath, setTrackPath } from '../lib/shareLinks';
import { VinylPlayButton } from '../components/VinylPlayButton';
import { USE_VINYL_PLAY } from '../config/ui';
import { LikeButton } from '../components/LikeButton';
import { formatSubtitle } from '../lib/formatSubtitle';

export function SingleDjSetTrackView() {
  const { isPlaying, isLoading, togglePlay, playTrack, userLikes, toggleLike, currentTrackUrl } = usePlayer();
  const playerCardRef = usePlayerHeightObserver<HTMLDivElement>();
  const { setSlug, trackSlug } = useParams();
  const navigate = useNavigate();
  const { share, toast } = useShare();
  const playlist = DJSET_ITEMS.find(p => p.slug === setSlug);
  
  const songsList = playlist ? getDjSetSongs(playlist.id) : [];
  const sIndex = songsList.findIndex(s => s.slug === trackSlug);
  const song = sIndex !== -1 ? songsList[sIndex] : undefined;

  const sponsor = song?.sponsor || playlist?.sponsor;
  const { isOpen: isSpotOpen, openSpot, closeSpot } = useSponsorSpot(sponsor);

  const songAudio = song?.audioUrl ?? '';
  const itemId = playlist && sIndex !== -1 ? `djset_track:${playlist.id}:${sIndex}` : '';
  const isLiked = userLikes?.includes(itemId) || false;
  const trackIsPlaying = isPlaying && currentTrackUrl === songAudio;
  const trackIsLoading = isLoading && currentTrackUrl === songAudio;

  const currentHref = playlist && song ? setTrackPath(playlist.slug, song.slug) : '';

  const songMeta = song && playlist ? {
    title: song.title,
    subtitle: formatSubtitle([song.author || song.artist, playlist.title, playlist.author], song.title) || undefined,
    image: song.imageUrl || playlist.imageUrl,
    href: currentHref,
  } : undefined;

  const shareTarget = song && playlist ? {
    path: currentHref,
    title: `${song.title} – ${playlist.title}`,
    text: `Ascolta ${song.title} su Radio Amblè`,
    statId: itemId,
  } : null;

  const goToPrev = () => {
    if (playlist && sIndex > 0) {
      const prevSong = songsList[sIndex - 1];
      const prevHref = setTrackPath(playlist.slug, prevSong.slug);
      playTrack(prevSong.audioUrl, {
        title: prevSong.title,
        subtitle: formatSubtitle([prevSong.author || prevSong.artist, playlist.title, playlist.author], prevSong.title) || undefined,
        image: prevSong.imageUrl || playlist.imageUrl,
        href: prevHref,
      });
      navigate(prevHref, { replace: true });
    }
  };

  const goToNext = () => {
    if (playlist && sIndex >= 0 && sIndex < songsList.length - 1) {
      const nextSong = songsList[sIndex + 1];
      const nextHref = setTrackPath(playlist.slug, nextSong.slug);
      playTrack(nextSong.audioUrl, {
        title: nextSong.title,
        subtitle: formatSubtitle([nextSong.author || nextSong.artist, playlist.title, playlist.author], nextSong.title) || undefined,
        image: nextSong.imageUrl || playlist.imageUrl,
        href: nextHref,
      });
      navigate(nextHref, { replace: true });
    }
  };

  const isTouch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const heart = useHeartBurst();
  const pageSwipeRef = useSwipe<HTMLElement>({
    onSwipe: (d) => {
      if (d === 'left') goToNext();
      if (d === 'right') goToPrev();
    },
    onDoubleTap: (x, y) => {
      if (itemId && !isLiked) toggleLike(itemId);
      heart.show(x, y);
    },
  }, isTouch);
  const playerSwipeRef = useSwipe<HTMLDivElement>({
    onLongPress: () => {
      if (shareTarget) share(shareTarget);
    },
  }, isTouch);

  useEffect(() => {
    if (songAudio && currentTrackUrl !== songAudio) {
      playTrack(songAudio, songMeta);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songAudio]);

  if (!playlist || !song || !shareTarget) {
    return (
      <ContentNotFound
        sectionPath={playlist ? setPath(playlist.slug) : '/set'}
        sectionLabel={playlist ? `Torna a ${playlist.title}` : 'Torna ai DJ Set'}
      />
    );
  }

  return (
    <motion.main
      ref={pageSwipeRef}
      className="relative z-30 w-full h-full min-h-full bg-[#0a0a0a] overflow-hidden"
    >
      {heart.layer}
      {toast}
      {/* Level 3: Scoped Full-Page Background */}
      <PageBackground 
        type={sponsor ? sponsor.backgroundType : song?.imageUrl || playlist?.imageUrl ? 'image' : 'neutral'}
        src={sponsor ? sponsor.backgroundSrc : song?.imageUrl || playlist?.imageUrl}
      />

      {/* Sponsor Marquee Bar if entity has sponsor */}
      {sponsor && (
        <div className="absolute top-[calc(var(--header-safe-pt)+42px)] md:top-[calc(env(safe-area-inset-top,0px)+3rem)] left-0 right-0 z-40 md:pl-[80px]">
          <SponsorMarquee 
            sponsor={sponsor} 
            onOpenSpot={openSpot} 
          />
        </div>
      )}

      {/* Sponsor Video Spot Modal */}
      {sponsor && (
        <SponsorSpotModal 
          sponsor={sponsor}
          isOpen={isSpotOpen}
          onClose={closeSpot}
        />
      )}

      {/* The Player Box in normal flex flow */}
      <div className={`relative z-10 w-full max-w-[500px] h-full flex flex-col justify-end items-center pb-2 md:pb-6 px-6 mx-auto pointer-events-auto ${
        sponsor ? 'pt-16 sm:pt-20' : ''
      }`}>
        <div className="flex-1 min-h-[10px]" />
        <div ref={playerCardRef} className="shrink-0 flex flex-col items-center w-full">
          <PlayerTicker />
          <div 
            ref={playerSwipeRef}
            className="glass-panel animated-gradient-border w-full px-4 sm:px-6 py-5 flex flex-col items-center shrink-0 bg-[#0c0c0e]/45 backdrop-blur-md shadow-2xl rounded-3xl"
          >
          <div className="flex items-center gap-4 w-full mb-4">
            {playlist.id === 1 ? (
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden shadow-md border border-white/10 shrink-0">
                <img 
                  src={playlist.imageUrl} 
                  alt="AID Logo" 
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
            ) : null}
            <div className={`flex-1 min-w-0 ${playlist.id !== 1 ? 'text-center' : 'text-left'}`}>
              <h2 className="font-space text-[18px] sm:text-[22px] text-white tracking-widest leading-tight truncate">
                {song.title}
              </h2>
              {(() => {
                const sub = formatSubtitle([playlist.title, playlist.author], song.title);
                return sub ? (
                  <p className="font-sans text-[9px] sm:text-[10px] tracking-[0.15em] text-white/50 uppercase mt-1.5 truncate">
                    {sub}
                  </p>
                ) : null;
              })()}
            </div>
          </div>

          <div className="grid grid-cols-[1fr_1fr_auto_1fr_1fr] place-items-center w-full max-w-[340px] mx-auto">
            <LikeButton
              itemId={itemId}
              isLiked={isLiked}
              onToggle={toggleLike}
              size={22}
              strokeWidth={isLiked ? 2.5 : 1}
              className={`w-11 h-11 transition-transform hover:scale-110 flex items-center justify-center ${isLiked ? 'text-white' : 'text-white/80'}`}
              iconClassName={isLiked ? 'fill-white' : ''}
              ariaLabel="Like"
            />

            <button 
              onClick={goToPrev}
              className={`w-11 h-11 flex items-center justify-center transition-transform ${sIndex === 0 ? 'text-white/30 cursor-not-allowed' : 'text-white hover:scale-110'}`}
              disabled={sIndex === 0}
              aria-label="Brano precedente"
            >
              <SkipBack size={24} strokeWidth={2} />
            </button>

            {USE_VINYL_PLAY ? (
              <VinylPlayButton
                artwork={song.imageUrl || playlist.imageUrl}
                playing={trackIsPlaying}
                loading={trackIsLoading}
                onClick={() => togglePlay(songAudio, songMeta)}
                size={84}
              />
            ) : (
              <button 
                onClick={() => togglePlay(songAudio, songMeta)}
                className={`w-16 h-16 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 transition-transform ${trackIsPlaying && !trackIsLoading ? 'play-pulse' : ''}`}
                aria-label={trackIsLoading ? "Connessione in corso" : trackIsPlaying ? "Pause" : "Play"}
              >
                <PlayButtonIcon playing={trackIsPlaying} loading={trackIsLoading} size={28} />
              </button>
            )}

            <button 
              onClick={goToNext}
              className={`w-11 h-11 flex items-center justify-center transition-transform ${sIndex === songsList.length - 1 ? 'text-white/30 cursor-not-allowed' : 'text-white hover:scale-110'}`}
              disabled={sIndex === songsList.length - 1}
              aria-label="Brano successivo"
            >
              <SkipForward size={24} strokeWidth={2} />
            </button>

            <ShareButton target={shareTarget} statId={itemId} className="w-11 h-11" />
          </div>
        </div>
        </div>
      </div>
    </motion.main>
  );
}

export default SingleDjSetTrackView;
