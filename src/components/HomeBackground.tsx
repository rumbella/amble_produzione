import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { WebGLBackground } from './WebGLBackground';
import { activeItems, HomeMediaItem, HomepageConfig } from '../types/homepage';

/** Tetto di sicurezza per un video senza durata impostata (se si blocca, lo slideshow riparte) */
const VIDEO_SAFETY_CAP_S = 120;
const STUCK_CHECK_MS = 800;
const RETRY_PLAY_DELAY_MS = 10_000;

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
  downlink?: number;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface NetworkSnapshot {
  saveData: boolean | null;
  effectiveType: string | null;
  downlink: number | null;
}

type DebugBranch = 'autoplay' | 'risparmio dati' | 'poster';

function readNetworkInfo(): NetworkSnapshot {
  try {
    const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
    if (!conn) return { saveData: null, effectiveType: null, downlink: null };
    return {
      saveData: typeof conn.saveData === 'boolean' ? conn.saveData : null,
      effectiveType: typeof conn.effectiveType === 'string' ? conn.effectiveType : null,
      downlink: typeof conn.downlink === 'number' && Number.isFinite(conn.downlink) ? conn.downlink : null,
    };
  } catch {
    return { saveData: null, effectiveType: null, downlink: null };
  }
}

function isDataSaverNetwork(net: NetworkSnapshot): boolean {
  return net.saveData === true || net.effectiveType === 'slow-2g' || net.effectiveType === '2g';
}

function isDebugBgEnabled(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('debugbg') === '1';
  } catch {
    return false;
  }
}

function isAdminPreviewRoute(): boolean {
  try {
    return window.location.pathname.startsWith('/admin');
  } catch {
    return false;
  }
}

interface BgVideoProps {
  item: HomeMediaItem;
  loop: boolean;
  deferAutoplay: boolean;
  onEnded: () => void;
  onUserActivated: () => void;
  activeVideoRef: React.MutableRefObject<HTMLVideoElement | null>;
  lastPlayRef: React.MutableRefObject<string>;
}

function BgVideo({
  item,
  loop,
  deferAutoplay,
  onEnded,
  onUserActivated,
  activeVideoRef,
  lastPlayRef,
}: BgVideoProps) {
  const localRef = useRef<HTMLVideoElement | null>(null);
  const lastLoadedSrcRef = useRef<string | null>(null);
  const deferAutoplayRef = useRef(deferAutoplay);
  const onUserActivatedRef = useRef(onUserActivated);
  const playingInFlightRef = useRef(false);

  deferAutoplayRef.current = deferAutoplay;
  onUserActivatedRef.current = onUserActivated;

  const setVideoRef = useCallback(
    (el: HTMLVideoElement | null) => {
      if (localRef.current && activeVideoRef.current === localRef.current && el === null) {
        activeVideoRef.current = null;
      }
      localRef.current = el;
      if (el) {
        activeVideoRef.current = el;
      }
    },
    [activeVideoRef],
  );

  useEffect(() => {
    const v = localRef.current;
    if (!v) return;

    let disposed = false;
    let gestureArmed = false;
    let canplayCheckTimer: number | null = null;
    let retry10sTimer: number | null = null;

    const clearCanplayTimer = () => {
      if (canplayCheckTimer !== null) {
        window.clearTimeout(canplayCheckTimer);
        canplayCheckTimer = null;
      }
    };

    const clearRetry10sTimer = () => {
      if (retry10sTimer !== null) {
        window.clearTimeout(retry10sTimer);
        retry10sTimer = null;
      }
    };

    const disarmGestureRetry = () => {
      if (!gestureArmed) return;
      gestureArmed = false;
      window.removeEventListener('pointerdown', handleUserGesture, true);
      window.removeEventListener('touchstart', handleUserGesture, true);
      window.removeEventListener('click', handleUserGesture, true);
    };

    const armGestureRetry = () => {
      if (disposed || gestureArmed) return;
      gestureArmed = true;
      const opts: AddEventListenerOptions = { once: true, passive: true, capture: true };
      window.addEventListener('pointerdown', handleUserGesture, opts);
      window.addEventListener('touchstart', handleUserGesture, opts);
      window.addEventListener('click', handleUserGesture, opts);
    };

    const applyMutedAttributes = (video: HTMLVideoElement) => {
      video.muted = true;
      video.defaultMuted = true;
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
    };

    const attemptPlay = (fromGesture = false) => {
      const video = localRef.current;
      if (!video || disposed) return;

      applyMutedAttributes(video);

      if (!video.paused && video.currentTime > 0 && !fromGesture) {
        disarmGestureRetry();
        return;
      }

      if (playingInFlightRef.current && !fromGesture) return;
      playingInFlightRef.current = true;

      try {
        const p = video.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            playingInFlightRef.current = false;
            if (disposed) return;
            lastPlayRef.current = 'ok';
            if (video.currentTime > 0 && !video.paused) {
              disarmGestureRetry();
            }
          }).catch((err: unknown) => {
            playingInFlightRef.current = false;
            if (disposed) return;
            const errName = err instanceof Error && err.name ? err.name : 'PlayError';
            lastPlayRef.current = errName;
            armGestureRetry();
          });
        } else {
          playingInFlightRef.current = false;
          lastPlayRef.current = 'ok';
        }
      } catch (err: unknown) {
        playingInFlightRef.current = false;
        const errName = err instanceof Error && err.name ? err.name : 'PlayError';
        lastPlayRef.current = errName;
        armGestureRetry();
      }
    };

    function handleUserGesture() {
      disarmGestureRetry();
      const video = localRef.current;
      if (!video || disposed) return;
      if (deferAutoplayRef.current) {
        video.preload = 'auto';
        onUserActivatedRef.current();
      }
      if (video.paused || video.currentTime === 0) {
        attemptPlay(true);
      }
    }

    const scheduleCanplayProgressCheck = () => {
      if (disposed || deferAutoplayRef.current) return;
      clearCanplayTimer();
      const t0 = v.currentTime;
      canplayCheckTimer = window.setTimeout(() => {
        if (disposed || deferAutoplayRef.current) return;
        if (v.paused || v.currentTime <= t0 + 0.01) {
          armGestureRetry();
          attemptPlay(false);
        }
      }, STUCK_CHECK_MS);
    };

    const handleCanPlay = () => {
      if (disposed || deferAutoplayRef.current) return;
      if (v.paused) {
        attemptPlay(false);
      }
      scheduleCanplayProgressCheck();
    };

    const handleTimeUpdate = () => {
      if (!v.paused && v.currentTime > 0) {
        disarmGestureRetry();
        clearCanplayTimer();
        clearRetry10sTimer();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !deferAutoplayRef.current && v.paused) {
        attemptPlay(false);
      }
    };

    // Obbligatorio prima di load()/play() su Android Chrome e iOS Safari
    applyMutedAttributes(v);

    // video.load() solo al cambio di src
    if (lastLoadedSrcRef.current !== item.url) {
      lastLoadedSrcRef.current = item.url;
      v.load();
    }

    v.addEventListener('canplay', handleCanPlay);
    v.addEventListener('timeupdate', handleTimeUpdate);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Il tocco deve sempre poter avviare il video, anche in risparmio dati o se play() resta bloccato
    armGestureRetry();

    if (!deferAutoplayRef.current) {
      attemptPlay(false);
      if (v.readyState >= 3) {
        scheduleCanplayProgressCheck();
      }
      // Dopo 10s, se currentTime è ancora 0, riprova solo video.play() senza load()
      retry10sTimer = window.setTimeout(() => {
        if (disposed || deferAutoplayRef.current) return;
        if (v.currentTime === 0) {
          armGestureRetry();
          attemptPlay(false);
        }
      }, RETRY_PLAY_DELAY_MS);
    }

    return () => {
      disposed = true;
      playingInFlightRef.current = false;
      disarmGestureRetry();
      clearCanplayTimer();
      clearRetry10sTimer();
      v.removeEventListener('canplay', handleCanPlay);
      v.removeEventListener('timeupdate', handleTimeUpdate);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [item.url, lastPlayRef]);

  // Gestione non distruttiva: lascia che il browser riempia il buffer
  const handleBufferingEvent = useCallback(() => {
    // intenzionalmente non distruttivo
  }, []);

  return (
    <video
      ref={setVideoRef}
      src={item.url}
      poster={item.poster}
      muted
      playsInline
      autoPlay={!deferAutoplay}
      loop={loop}
      preload={deferAutoplay ? (item.poster ? 'none' : 'metadata') : 'auto'}
      disablePictureInPicture
      controls={false}
      onEnded={onEnded}
      onStalled={handleBufferingEvent}
      onWaiting={handleBufferingEvent}
      className="absolute inset-0 w-full h-full object-cover"
    />
  );
}

interface DebugOverlayProps {
  activeVideoRef: React.MutableRefObject<HTMLVideoElement | null>;
  lastPlayRef: React.MutableRefObject<string>;
  fallbackSrc: string;
  branch: DebugBranch;
}

interface DebugMetrics {
  src: string;
  saveData: string;
  effectiveType: string;
  downlink: string;
  reducedMotion: string;
  readyState: string;
  networkState: string;
  paused: string;
  currentTime: string;
  buffered: string;
  error: string;
  lastPlay: string;
  branch: DebugBranch;
}

function HomeBackgroundDebugOverlay({
  activeVideoRef,
  lastPlayRef,
  fallbackSrc,
  branch,
}: DebugOverlayProps) {
  const collect = useCallback((): DebugMetrics => {
    const net = readNetworkInfo();
    const v = activeVideoRef.current;
    const reducedMotion =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'reduce'
        : 'no-preference';

    let bufferedEnd = 'n/a';
    if (v) {
      try {
        const len = v.buffered.length;
        bufferedEnd = len > 0 ? `${v.buffered.end(len - 1).toFixed(2)}s` : '0.00s';
      } catch {
        bufferedEnd = 'n/a';
      }
    }

    let errorText = 'none';
    if (v?.error) {
      errorText = `code=${v.error.code}${v.error.message ? ` (${v.error.message})` : ''}`;
    }

    return {
      src: v?.currentSrc || v?.getAttribute('src') || fallbackSrc || '-',
      saveData: net.saveData === null ? 'n/a' : String(net.saveData),
      effectiveType: net.effectiveType ?? 'n/a',
      downlink: net.downlink === null ? 'n/a' : `${net.downlink} Mbps`,
      reducedMotion,
      readyState: v ? String(v.readyState) : 'n/a',
      networkState: v ? String(v.networkState) : 'n/a',
      paused: v ? String(v.paused) : 'n/a',
      currentTime: v ? `${v.currentTime.toFixed(2)}s` : 'n/a',
      buffered: bufferedEnd,
      error: errorText,
      lastPlay: lastPlayRef.current,
      branch,
    };
  }, [activeVideoRef, lastPlayRef, fallbackSrc, branch]);

  const [metrics, setMetrics] = useState<DebugMetrics>(collect);

  useEffect(() => {
    setMetrics(collect());
    const id = window.setInterval(() => {
      setMetrics(collect());
    }, 1000);
    return () => window.clearInterval(id);
  }, [collect]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed top-2 left-2 z-[95] pointer-events-none max-w-[92vw] rounded-md bg-black/75 backdrop-blur-sm border border-white/15 px-2.5 py-2 font-mono text-[10px] leading-[1.35] text-white/90 shadow-lg"
      aria-hidden="true"
    >
      <div className="break-all">src: {metrics.src}</div>
      <div>saveData: {metrics.saveData} | effectiveType: {metrics.effectiveType} | downlink: {metrics.downlink}</div>
      <div>prefers-reduced-motion: {metrics.reducedMotion}</div>
      <div>readyState: {metrics.readyState} | networkState: {metrics.networkState} | paused: {metrics.paused}</div>
      <div>currentTime: {metrics.currentTime} | buffered: {metrics.buffered}</div>
      <div>error: {metrics.error}</div>
      <div>lastPlay: {metrics.lastPlay} | branch: {metrics.branch}</div>
    </div>,
    document.body,
  );
}

export function HomeBackground({ config }: { config: HomepageConfig }) {
  const items = useMemo(() => activeItems(config), [config]);
  const [netInfo, setNetInfo] = useState<NetworkSnapshot>(readNetworkInfo);
  const [userActivated, setUserActivated] = useState(false);
  const [index, setIndex] = useState(0);

  const activeVideoRef = useRef<HTMLVideoElement | null>(null);
  const lastPlayRef = useRef<string>('idle');
  const debugEnabled = useMemo(isDebugBgEnabled, []);
  const isAdmin = useMemo(isAdminPreviewRoute, []);

  // Aggiorna stato rete se cambia durante la sessione
  useEffect(() => {
    const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
    if (!conn?.addEventListener) return;
    const onChange = () => setNetInfo(readNetworkInfo());
    conn.addEventListener('change', onChange);
    return () => conn.removeEventListener?.('change', onChange);
  }, []);

  // Nuova configurazione => si riparte dal primo elemento
  useEffect(() => {
    setIndex(0);
  }, [items]);

  const count = items.length;
  const current = items[index % Math.max(count, 1)];
  const slideKey = current ? `${current.id}-${index}` : 'empty';
  const isSlideshow = count > 1;
  const allImages = items.every((i) => i.type === 'image');
  const useWebGL = isSlideshow && allImages;

  const next = useCallback(() => {
    if (count > 1) setIndex((i) => (i + 1) % count);
  }, [count]);

  const isVideo = current?.type === 'video';
  const dataSaver = isDataSaverNetwork(netInfo);
  const deferAutoplay = isVideo && dataSaver && !userActivated;

  const branch: DebugBranch = !isVideo
    ? 'poster'
    : deferAutoplay
      ? current?.poster
        ? 'poster'
        : 'risparmio dati'
      : 'autoplay';

  const handleManualPlayClick = useCallback(() => {
    setUserActivated(true);
    const v = activeVideoRef.current;
    if (!v) return;
    v.muted = true;
    v.defaultMuted = true;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.preload = 'auto';
    if (!v.paused) return;
    try {
      const p = v.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          lastPlayRef.current = 'ok';
        }).catch((err: unknown) => {
          lastPlayRef.current = err instanceof Error && err.name ? err.name : 'PlayError';
        });
      } else {
        lastPlayRef.current = 'ok';
      }
    } catch (err: unknown) {
      lastPlayRef.current = err instanceof Error && err.name ? err.name : 'PlayError';
    }
  }, []);

  // Timer dello slideshow
  useEffect(() => {
    if (!current || !isSlideshow) return;

    let seconds: number;
    if (!isVideo || deferAutoplay) {
      seconds = current.duration ?? config.imageDuration;
    } else {
      // Video che gira: avanza a fine video (onEnded) oppure alla durata impostata
      seconds = current.duration ?? VIDEO_SAFETY_CAP_S;
    }
    const t = window.setTimeout(next, Math.max(seconds, 2) * 1000);
    return () => window.clearTimeout(t);
  }, [slideKey, isSlideshow, isVideo, deferAutoplay, config.imageDuration, current, next]);

  // Precarica la prossima immagine (i video no: consumerebbero dati su mobile)
  useEffect(() => {
    if (!isSlideshow) return;
    const upcoming = items[(index + 1) % count];
    const src = upcoming?.type === 'image' ? upcoming.url : upcoming?.poster;
    if (src) {
      const img = new Image();
      img.src = src;
    }
  }, [index, items, count, isSlideshow]);

  const overlay = Math.min(Math.max(config.overlay ?? 0.55, 0), 0.9);
  const showDataSaverButton = !isAdmin && isVideo && deferAutoplay && typeof document !== 'undefined';

  return (
    <div className="absolute inset-0 w-full h-full">
      {useWebGL ? (
        // Solo immagini: si mantiene la transizione "liquida" WebGL già esistente
        <WebGLBackground images={items.map((i) => i.url)} currentIndex={index} />
      ) : (
        <AnimatePresence initial={false}>
          {current && (
            <motion.div
              key={slideKey}
              className="absolute inset-0"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.2, ease: 'easeInOut' }}
            >
              {!isVideo ? (
                <img
                  src={current.url}
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <BgVideo
                  item={current}
                  loop={!isSlideshow}
                  deferAutoplay={deferAutoplay}
                  onEnded={next}
                  onUserActivated={() => setUserActivated(true)}
                  activeVideoRef={activeVideoRef}
                  lastPlayRef={lastPlayRef}
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      )}

      {/* Stessi filtri colore di prima; lo scurimento ora si regola dalla dashboard */}
      <div className="absolute inset-0 bg-red-950/20 mix-blend-multiply pointer-events-none" />
      <div className="absolute inset-0 bg-black pointer-events-none" style={{ opacity: overlay }} />

      {showDataSaverButton &&
        createPortal(
          <button
            type="button"
            onClick={handleManualPlayClick}
            style={{
              bottom:
                'calc(var(--bottom-nav-h, 76px) + env(safe-area-inset-bottom, 0px) + var(--player-height, 180px) + 20px)',
            }}
            className="fixed right-4 z-30 pointer-events-auto rounded-md bg-black/55 backdrop-blur-md border border-white/15 px-2.5 py-1 text-[11px] font-sans text-white/85 hover:text-white hover:bg-black/75 active:scale-95 transition cursor-pointer select-none shadow-lg"
          >
            ▶ Sfondo animato
          </button>,
          document.body,
        )}

      {!isAdmin && debugEnabled && (
        <HomeBackgroundDebugOverlay
          activeVideoRef={activeVideoRef}
          lastPlayRef={lastPlayRef}
          fallbackSrc={current?.url ?? ''}
          branch={branch}
        />
      )}
    </div>
  );
}
