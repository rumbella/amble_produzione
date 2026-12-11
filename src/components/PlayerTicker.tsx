import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { HomeTicker, resolveTicker } from '../types/homepage';

export interface TickerDisplayItem {
  text: string;
  author?: string;
}

export type TickerExternalItem = string | TickerDisplayItem;

export interface PlayerTickerProps {
  /** Configurazione da homepage.json (se omessa usa i default) */
  config?: Partial<HomeTicker> | null;
  /** Punto di aggancio per i futuri messaggi in diretta (modalità 'messages') */
  items?: TickerExternalItem[];
  /** Margini del segnaposto sopra il player (default 7px) */
  className?: string;
  /** Se true renderizza inline ridotto dentro un contenitore (es. anteprima telefono in /admin) */
  contained?: boolean;
  /** Se true renderizza nel normale flusso a dimensione piena (senza portal), per le pagine elenco */
  inline?: boolean;
  /** Classi z-index personalizzate per il layer portal (default: z-[15] se cliccabile, z-[5] altrimenti) */
  layerClassName?: string;
  /** Se false nasconde il layer portaled (es. durante uscita pagina) mantenendo il segnaposto */
  active?: boolean;
}

const MESSAGES_PLACEHOLDER: TickerDisplayItem[] = [{ text: 'Messaggi in diretta in arrivo' }];
const REDUCED_MOTION_INTERVAL_MS = 6000;

function isSafeHttpsUrl(url?: string): url is string {
  return typeof url === 'string' && /^https:\/\/[^\s]+$/.test(url.trim());
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

function normalizeExternalItems(items?: TickerExternalItem[]): TickerDisplayItem[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const out: TickerDisplayItem[] = [];
  for (const it of items) {
    if (typeof it === 'string') {
      const t = it.trim();
      if (t) out.push({ text: t });
    } else if (it && typeof it === 'object' && typeof it.text === 'string') {
      const t = it.text.trim();
      if (!t) continue;
      const a = typeof it.author === 'string' ? it.author.trim() : '';
      out.push(a ? { text: t, author: a } : { text: t });
    }
  }
  return out;
}

const TickerItemSegment: React.FC<{
  item: TickerDisplayItem;
  isOutline: boolean;
  contained: boolean;
}> = ({ item, isOutline, contained }) => (
  <span className="inline-flex items-baseline whitespace-nowrap">
    <span className="font-black">{item.text}</span>
    {item.author && (
      <>
        <span className="font-normal mx-[0.25em] opacity-85" aria-hidden="true">
          —
        </span>
        <span className={isOutline && !contained ? 'font-medium opacity-90' : 'font-medium opacity-85'}>
          {item.author}
        </span>
      </>
    )}
    <span
      className="mx-[0.45em] inline-block text-[#ff2e55]"
      style={{
        WebkitTextStroke: '0px',
        textShadow: '0 2px 10px rgba(0, 0, 0, 0.55)',
        fontSize: '0.62em',
        verticalAlign: '0.12em',
      }}
      aria-hidden="true"
    >
      ✦
    </span>
  </span>
);

export const PlayerTicker: React.FC<PlayerTickerProps> = ({
  config,
  items,
  className = 'mb-[7px]',
  contained = false,
  inline = false,
  layerClassName,
  active = true,
}) => {
  const ticker = useMemo(() => resolveTicker(config), [config]);
  const reducedMotion = usePrefersReducedMotion();
  const isPresent = useIsPresent();
  const portalActive = active && isPresent;

  const displayItems = useMemo<TickerDisplayItem[]>(() => {
    if (!ticker.enabled) return [];
    if (ticker.mode === 'sponsor') {
      return ticker.sponsorItems.map((text) => ({ text }));
    }
    if (ticker.mode === 'amble') {
      return ticker.ambleItems;
    }
    const liveMessages = normalizeExternalItems(items);
    return liveMessages.length > 0 ? liveMessages : MESSAGES_PLACEHOLDER;
  }, [ticker.enabled, ticker.mode, ticker.sponsorItems, ticker.ambleItems, items]);

  const anchorRef = useRef<HTMLDivElement | null>(null);
  const unitRef = useRef<HTMLDivElement | null>(null);

  const [rect, setRect] = useState<{ top: number; height: number } | null>(null);
  const [unitWidth, setUnitWidth] = useState<number>(0);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 390,
  );
  const [fadeIndex, setFadeIndex] = useState<number>(0);

  const hasContent = ticker.enabled && displayItems.length > 0;
  const isInFlow = contained || inline;

  // Reset fade index when content changes
  useEffect(() => {
    setFadeIndex(0);
  }, [displayItems]);

  // Reduced-motion: 1 frase alla volta con dissolvenza ogni 6s
  useEffect(() => {
    if (!hasContent || !reducedMotion || displayItems.length <= 1) return;
    const id = window.setInterval(() => {
      setFadeIndex((i) => (i + 1) % displayItems.length);
    }, REDUCED_MOTION_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [hasContent, reducedMotion, displayItems.length]);

  const measureAnchor = useCallback(() => {
    const el = anchorRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (isInFlow) {
      if (r.width > 0) {
        setViewportWidth((prev) => (Math.abs(prev - r.width) > 0.5 ? r.width : prev));
      }
      return;
    }
    setViewportWidth(window.innerWidth);
    if (r.height > 0) {
      setRect((prev) =>
        prev && Math.abs(prev.top - r.top) < 0.5 && Math.abs(prev.height - r.height) < 0.5
          ? prev
          : { top: r.top, height: r.height },
      );
    }
  }, [isInFlow]);

  const measureUnit = useCallback(() => {
    const u = unitRef.current;
    if (!u) return;
    const w = u.getBoundingClientRect().width;
    if (w > 0) {
      setUnitWidth((prev) => (Math.abs(prev - w) > 0.5 ? w : prev));
    }
  }, []);

  // Sincronizza larghezza (inline/contained) oppure posizione verticale del layer fixed (portal)
  useLayoutEffect(() => {
    if (!hasContent) return;
    measureAnchor();
    const rafId = window.requestAnimationFrame(measureAnchor);

    const el = anchorRef.current;
    const observers: ResizeObserver[] = [];
    if (typeof ResizeObserver !== 'undefined' && el) {
      const ro = new ResizeObserver(measureAnchor);
      ro.observe(el);
      if (!isInFlow) {
        if (el.parentElement) ro.observe(el.parentElement);
        if (el.parentElement?.parentElement) ro.observe(el.parentElement.parentElement);
      }
      observers.push(ro);
    }

    const homeMain = !isInFlow ? el?.closest('.home-main') : null;
    const onTransitionEnd = () => measureAnchor();
    homeMain?.addEventListener('transitionend', onTransitionEnd);

    window.addEventListener('resize', measureAnchor, { passive: true });
    if (!isInFlow) {
      window.addEventListener('orientationchange', measureAnchor, { passive: true });
      window.visualViewport?.addEventListener('resize', measureAnchor, { passive: true });
      window.visualViewport?.addEventListener('scroll', measureAnchor, { passive: true });
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      observers.forEach((o) => o.disconnect());
      homeMain?.removeEventListener('transitionend', onTransitionEnd);
      window.removeEventListener('resize', measureAnchor);
      if (!isInFlow) {
        window.removeEventListener('orientationchange', measureAnchor);
        window.visualViewport?.removeEventListener('resize', measureAnchor);
        window.visualViewport?.removeEventListener('scroll', measureAnchor);
      }
    };
  }, [hasContent, isInFlow, measureAnchor]);

  const portalReady = isInFlow || (portalActive && rect !== null);

  // Misura larghezza unità testo per mantenere velocità costante in px/s
  useLayoutEffect(() => {
    if (!hasContent || reducedMotion || !portalReady) return;
    measureUnit();
    const rafId = window.requestAnimationFrame(measureUnit);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && unitRef.current) {
      ro = new ResizeObserver(measureUnit);
      ro.observe(unitRef.current);
    }

    let cancelled = false;
    if (typeof document !== 'undefined' && 'fonts' in document && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) {
          measureUnit();
          measureAnchor();
        }
      });
    }

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [hasContent, reducedMotion, portalReady, displayItems, ticker.style, contained, inline, viewportWidth, measureUnit, measureAnchor]);

  if (!hasContent) return null;

  const isOutline = ticker.style === 'outline';
  const sponsorHref = ticker.mode === 'sponsor' && isSafeHttpsUrl(ticker.sponsorLink) ? ticker.sponsorLink.trim() : null;
  const isClickable = !contained && Boolean(sponsorHref);

  // Quante copie servono perché metà nastro sia almeno larga quanto lo schermo (zero vuoti)
  const effectiveContainerW = Math.max(viewportWidth, contained ? 280 : 320);
  const copiesPerHalf =
    unitWidth > 0 ? Math.min(24, Math.max(1, Math.ceil(effectiveContainerW / unitWidth))) : 2;
  const halfWidth = unitWidth > 0 ? unitWidth * copiesPerHalf : effectiveContainerW;
  const speedPxPerSec = Math.min(Math.max(ticker.speed, 30), 120);
  const durationSec = Math.max(1, halfWidth / speedPxPerSec);

  const fontSizeClass = contained
    ? 'text-[22px]'
    : 'text-[clamp(28px,8vw,56px)]';
  const slotHeightClass = contained
    ? 'h-[28px]'
    : 'h-[clamp(34px,8.8vw,64px)]';
  const textStyleClass = isOutline
    ? contained
      ? 'ticker-text-outline-sm'
      : 'ticker-text-outline'
    : 'ticker-text-solid';

  const renderUnit = (measure: boolean, keyPrefix: string) => (
    <div
      key={keyPrefix}
      ref={measure ? unitRef : undefined}
      className="flex items-center shrink-0 whitespace-nowrap"
    >
      {displayItems.map((item, idx) => (
        <TickerItemSegment
          key={`${keyPrefix}-${idx}`}
          item={item}
          isOutline={isOutline}
          contained={contained}
        />
      ))}
    </div>
  );

  const renderHalf = (halfKey: 'a' | 'b', ariaHidden: boolean) => (
    <div
      className="flex items-center shrink-0 whitespace-nowrap"
      aria-hidden={ariaHidden || undefined}
    >
      {Array.from({ length: copiesPerHalf }, (_, copyIdx) =>
        renderUnit(halfKey === 'a' && copyIdx === 0, `${halfKey}-${copyIdx}`),
      )}
    </div>
  );

  const currentReducedItem = displayItems[fadeIndex % displayItems.length];

  const stripContent = (
    <div
      className={`w-full h-full overflow-hidden flex items-center select-none font-space uppercase leading-none tracking-[0.04em] ${fontSizeClass} ${textStyleClass}`}
    >
      {reducedMotion ? (
        <div
          className={`w-full flex items-center justify-center overflow-hidden ${
            contained ? 'px-2' : inline ? 'px-4 md:px-6' : 'px-4 md:pl-[92px] md:pr-6'
          }`}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${fadeIndex}-${currentReducedItem.text}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.45, ease: 'easeInOut' }}
              className="truncate max-w-full text-center"
            >
              <span className="font-black">{currentReducedItem.text}</span>
              {currentReducedItem.author && (
                <>
                  <span className="font-normal mx-[0.25em] opacity-85" aria-hidden="true">
                    —
                  </span>
                  <span className="font-medium opacity-85">{currentReducedItem.author}</span>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      ) : (
        <div
          className="ticker-track"
          style={
            {
              '--ticker-duration': `${durationSec.toFixed(3)}s`,
            } as React.CSSProperties
          }
        >
          {renderHalf('a', false)}
          {renderHalf('b', true)}
        </div>
      )}
    </div>
  );

  // Modalità contenuta (anteprima telefono in /admin)
  if (contained) {
    return (
      <div
        ref={anchorRef}
        className={`w-full shrink-0 overflow-hidden pointer-events-none ${slotHeightClass} ${className}`}
        aria-label="Anteprima striscia"
      >
        {stripContent}
      </div>
    );
  }

  // Modalità inline a dimensione piena (pagine elenco scorrevoli)
  if (inline) {
    return (
      <div
        ref={anchorRef}
        className={`w-full shrink-0 overflow-hidden ${slotHeightClass} ${className}`}
      >
        {isClickable && sponsorHref ? (
          <a
            href={sponsorHref}
            target="_blank"
            rel="noopener noreferrer sponsored"
            title={`Visita ${sponsorHref.replace(/^https:\/\/(www\.)?/i, '').replace(/\/$/, '')}`}
            className="w-full h-full pointer-events-auto cursor-pointer overflow-hidden flex items-center"
          >
            {stripContent}
          </a>
        ) : (
          <div className="w-full h-full pointer-events-none overflow-hidden flex items-center">
            {stripContent}
          </div>
        )}
      </div>
    );
  }

  // Modalità full-bleed (100vw via portal su document.body)
  const clickableZClass = layerClassName ?? 'z-[15]';
  const staticZClass = layerClassName ?? 'z-[5]';

  const portalLayer =
    portalActive && rect && typeof document !== 'undefined'
      ? createPortal(
          isClickable && sponsorHref ? (
            <a
              href={sponsorHref}
              target="_blank"
              rel="noopener noreferrer sponsored"
              title={`Visita ${sponsorHref.replace(/^https:\/\/(www\.)?/i, '').replace(/\/$/, '')}`}
              style={{
                top: `${rect.top}px`,
                height: `${rect.height}px`,
              }}
              className={`fixed left-0 w-screen ${clickableZClass} pointer-events-auto cursor-pointer overflow-hidden flex items-center`}
            >
              {stripContent}
            </a>
          ) : (
            <div
              style={{
                top: `${rect.top}px`,
                height: `${rect.height}px`,
              }}
              className={`fixed left-0 w-screen ${staticZClass} pointer-events-none overflow-hidden flex items-center`}
              aria-live={ticker.mode === 'messages' ? 'polite' : undefined}
            >
              {stripContent}
            </div>
          ),
          document.body,
        )
      : null;

  return (
    <>
      {/* Segnaposto nel flusso del player: riserva esattamente l'altezza e la distanza di 6–8px */}
      <div
        ref={anchorRef}
        className={`w-full shrink-0 pointer-events-none ${slotHeightClass} ${className}`}
        aria-hidden="true"
      />
      {portalLayer}
    </>
  );
};

export default PlayerTicker;
