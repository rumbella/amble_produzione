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

interface BgDebugCounters {
  renderCount: number;
  loadCalls: number;
  srcSetCount: number;
  mountCount: number;
}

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

function serializeBgItems(items: HomeMediaItem[]): string {
  return JSON.stringify(
    items.map((i) => ({
      type: i.type,
      url: i.url,
      poster: i.poster ?? '',
      duration: i.duration ?? null,
    })),
  );
}

interface BgVideoProps {
  url: string;
  poster: string;
  loop: boolean;
  deferAutoplay: boolean;
  onEnded: () => void;
  onUserActivated: () => void;
  activeVideoRef: React.MutableRefObject<HTMLVideoElement | null>;
  lastPlayRef: React.MutableRefObject<string>;
  countersRef: React.MutableRefObject<BgDebugCounters>;
}

const BgVideo = React.memo(function BgVideo({
  url,
  poster,
  loop,
  deferAutoplay,
  onEnded,
  onUserActivated,
  activeVideoRef,
  lastPlayRef,
  countersRef,
}: BgVideoProps) {
  const localRef = useRef<HTMLVideoElement | null>(null);
  // Inizializzato all'URL già passato come attributo src sul <video>: evita load() al primo mount
  const loadedUrlRef = useRef<string>(url);
  const deferAutoplayRef = useRef(deferAutoplay);
  const onUserActivatedRef = useRef(onUserActivated);
  const playingInFlightRef = useRef(false);

  deferAutoplayRef.current = deferAutoplay;
  onUserActivatedRef.current = onUserActivated;

  const setVideoRef = useCallback(
    (el: HTMLVideoElement | null) => {
      if (el && el !== localRef.current) {
        countersRef.current.mountCount += 1;
        countersRef.current.srcSetCount += 1;
      }
      if (localRef.current && activeVideoRef.current === localRef.current && el === null) {
        activeVideoRef.current = null;
      }
      localRef.current = el;
      if (el) {
        activeVideoRef.current = el;
      }
    },
    [activeVideoRef, countersRef],
  );

  // Dipende SOLO dalla stringa url: mai da oggetti di configurazione o stati del parent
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
          if (v.paused) {
            attemptPlay(false);
          }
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

    // Obbligatorio prima di play() su Android Chrome e iOS Safari
    applyMutedAttributes(v);

    // Chiama video.load() SOLO se la stringa URL cambia davvero sullo stesso elemento già montato
    // (mai al primo mount: evita di interrompere la pipeline avviata da <video src={url} autoPlay>)
    if (loadedUrlRef.current !== url) {
      loadedUrlRef.current = url;
      v.src = url;
      countersRef.current.srcSetCount += 1;
      countersRef.current.loadCalls += 1;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  // Gestione non distruttiva: lascia che il browser riempia il buffer
  const handleBufferingEvent = useCallback(() => {
    // intenzionalmente non distruttivo
  }, []);

  return (
    <video
      key={url}
      ref={setVideoRef}
      src={url}
      poster={poster || undefined}
      muted
      playsInline
      autoPlay={!deferAutoplay}
      loop={loop}
      preload={deferAutoplay ? (poster ? 'none' : 'metadata') : 'auto'}
      disablePictureInPicture
      controls={false}
      onEnded={onEnded}
      onStalled={handleBufferingEvent}
      onWaiting={handleBufferingEvent}
      className="absolute inset-0 w-full h-full object-cover"
    />
  );
});

interface DebugOverlayProps {
  activeVideoRef: React.MutableRefObject<HTMLVideoElement | null>;
  lastPlayRef: React.MutableRefObject<string>;
  countersRef: React.MutableRefObject<BgDebugCounters>;
  fallbackSrcRef: React.MutableRefObject<string>;
  branchRef: React.MutableRefObject<DebugBranch>;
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
  renderCount: number;
  loadCalls: number;
  srcSetCount: number;
  mountCount: number;
}

// Stato strettamente locale: il tick da 1s aggiorna solo questo riquadro, mai HomeBackground o <video>
const HomeBackgroundDebugOverlay = React.memo(function HomeBackgroundDebugOverlay({
  activeVideoRef,
  lastPlayRef,
  countersRef,
  fallbackSrcRef,
  branchRef,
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

    const counters = countersRef.current;

    return {
      src: v?.currentSrc || v?.getAttribute('src') || fallbackSrcRef.current || '-',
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
      branch: branchRef.current,
      renderCount: counters.renderCount,
      loadCalls: counters.loadCalls,
      srcSetCount: counters.srcSetCount,
      mountCount: counters.mountCount,
    };
  }, [activeVideoRef, lastPlayRef, countersRef, fallbackSrcRef, branchRef]);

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
      <div>
        render: {metrics.renderCount} | load() calls: {metrics.loadCalls} | src set: {metrics.srcSetCount} | mount: {metrics.mountCount}
      </div>
    </div>,
    document.body,
  );
});

interface HomeBackgroundPrimitiveProps {
  itemsJson: string;
  imageDuration: number;
  overlay: number;
}

const HomeBackgroundInner = React.memo(function HomeBackgroundInner({
  itemsJson,
  imageDuration,
  overlay,
}: HomeBackgroundPrimitiveProps) {
  const countersRef = useRef<BgDebugCounters>({
    renderCount: 0,
    loadCalls: 0,
    srcSetCount: 0,
    mountCount: 0,
  });
  countersRef.current.renderCount += 1;

  const items = useMemo<HomeMediaItem[]>(() => {
    try {
      const parsed = JSON.parse(itemsJson) as Array<{
        type: 'image' | 'video';
        url: string;
        poster: string;
        duration: number | null;
      }>;
      return parsed.map((p, idx) => ({
        id: `${p.url}-${idx}`,
        type: p.type,
        url: p.url,
        poster: p.poster || undefined,
        duration: p.duration ?? undefined,
      }));
    } catch {
      return [];
    }
  }, [itemsJson]);

  // Solo booleano dataSaver: variazioni di downlink/rtt su 4G non causano re-render
  const [dataSaver, setDataSaver] = useState<boolean>(() => isDataSaverNetwork(readNetworkInfo()));
  const [userActivated, setUserActivated] = useState(false);
  const [index, setIndex] = useState(0);

  const activeVideoRef = useRef<HTMLVideoElement | null>(null);
  const lastPlayRef = useRef<string>('idle');
  const fallbackSrcRef = useRef<string>('');
  const branchRef = useRef<DebugBranch>('poster');
  const debugEnabled = useMemo(isDebugBgEnabled, []);
  const isAdmin = useMemo(isAdminPreviewRoute, []);

  // Aggiorna stato risparmio dati solo se cambia davvero il booleano
  useEffect(() => {
    const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
    if (!conn?.addEventListener) return;
    const onChange = () => {
      const nextSaver = isDataSaverNetwork(readNetworkInfo());
      setDataSaver((prev) => (prev === nextSaver ? prev : nextSaver));
    };
    conn.addEventListener('change', onChange);
    return () => conn.removeEventListener?.('change', onChange);
  }, []);

  // Reset indice solo quando cambiano davvero i media attivi (stringa primitiva)
  useEffect(() => {
    setIndex(0);
  }, [itemsJson]);

  const count = items.length;
  const current = items[index % Math.max(count, 1)];
  const isSlideshow = count > 1;
  const slideKey = current ? (isSlideshow ? `${current.url}-${index}` : current.url) : 'empty';
  const allImages = items.every((i) => i.type === 'image');
  const useWebGL = isSlideshow && allImages;

  const next = useCallback(() => {
    if (count > 1) setIndex((i) => (i + 1) % count);
  }, [count]);

  const handleUserActivated = useCallback(() => {
    setUserActivated(true);
  }, []);

  const isVideo = current?.type === 'video';
  const deferAutoplay = isVideo && dataSaver && !userActivated;

  const branch: DebugBranch = !isVideo
    ? 'poster'
    : deferAutoplay
      ? current?.poster
        ? 'poster'
        : 'risparmio dati'
      : 'autoplay';

  fallbackSrcRef.current = current?.url ?? '';
  branchRef.current = branch;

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

  const currentUrl = current?.url ?? '';
  const currentDuration = current?.duration;

  // Timer dello slideshow (dipende solo da valori primitivi)
  useEffect(() => {
    if (!currentUrl || !isSlideshow) return;

    const seconds = !isVideo || deferAutoplay ? (currentDuration ?? imageDuration) : (currentDuration ?? VIDEO_SAFETY_CAP_S);
    const t = window.setTimeout(next, Math.max(seconds, 2) * 1000);
    return () => window.clearTimeout(t);
  }, [slideKey, currentUrl, currentDuration, isSlideshow, isVideo, deferAutoplay, imageDuration, next]);

  // Precarica la prossima immagine (i video no: consumerebbero dati su mobile)
  useEffect(() => {
    if (!isSlideshow || count <= 1) return;
    const upcoming = items[(index + 1) % count];
    const src = upcoming?.type === 'image' ? upcoming.url : upcoming?.poster;
    if (src) {
      const img = new Image();
      img.src = src;
    }
  }, [index, itemsJson, count, isSlideshow, items]);

  const clampedOverlay = Math.min(Math.max(overlay ?? 0.55, 0), 0.9);
  const showDataSaverButton = !isAdmin && isVideo && deferAutoplay && typeof document !== 'undefined';

  return (
    <div className="absolute inset-0 w-full h-full">
      {useWebGL ? (
        // Solo immagini: si mantiene la transizione "liquida" WebGL già esistente
        <WebGLBackground images={items.map((i) => i.url)} currentIndex={index} />
      ) : !isSlideshow && isVideo && current ? (
        // Video singolo: nessun AnimatePresence/motion.div sul layer video, key stabile sull'URL
        <div className="absolute inset-0">
          <BgVideo
            key={current.url}
            url={current.url}
            poster={current.poster ?? ''}
            loop
            deferAutoplay={deferAutoplay}
            onEnded={next}
            onUserActivated={handleUserActivated}
            activeVideoRef={activeVideoRef}
            lastPlayRef={lastPlayRef}
            countersRef={countersRef}
          />
        </div>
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
                  key={current.url}
                  url={current.url}
                  poster={current.poster ?? ''}
                  loop={false}
                  deferAutoplay={deferAutoplay}
                  onEnded={next}
                  onUserActivated={handleUserActivated}
                  activeVideoRef={activeVideoRef}
                  lastPlayRef={lastPlayRef}
                  countersRef={countersRef}
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      )}

      {/* Stessi filtri colore di prima; lo scurimento ora si regola dalla dashboard */}
      <div className="absolute inset-0 bg-red-950/20 mix-blend-multiply pointer-events-none" />
      <div className="absolute inset-0 bg-black pointer-events-none" style={{ opacity: clampedOverlay }} />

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
          countersRef={countersRef}
          fallbackSrcRef={fallbackSrcRef}
          branchRef={branchRef}
        />
      )}
    </div>
  );
});

function areConfigBackgroundsEqual(
  prev: { config: HomepageConfig },
  next: { config: HomepageConfig },
): boolean {
  if (prev.config === next.config) return true;
  return (
    prev.config.mode === next.config.mode &&
    prev.config.overlay === next.config.overlay &&
    prev.config.imageDuration === next.config.imageDuration &&
    serializeBgItems(activeItems(prev.config)) === serializeBgItems(activeItems(next.config))
  );
}

export const HomeBackground = React.memo(function HomeBackground({ config }: { config: HomepageConfig }) {
  const itemsJson = serializeBgItems(activeItems(config));
  return (
    <HomeBackgroundInner
      itemsJson={itemsJson}
      imageDuration={config.imageDuration}
      overlay={config.overlay}
    />
  );
}, areConfigBackgroundsEqual);
