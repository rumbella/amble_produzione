import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Heart } from 'lucide-react';
import { prefersReducedMotion } from '../lib/likeMilestones';

const MAX_HEARTS = 30;
const BRAND_COLORS = ['#ff2e55', '#ff4646', 'rgba(255, 255, 255, 0.9)'] as const;

interface FloatingHeartItem {
  id: number;
  startX: number;
  startY: number;
  rise: number;
  duration: number;
  delay: number;
  sway: number;
  size: number;
  rotation: number;
  color: string;
}

const KEYFRAME_TIMES = [0, 0.25, 0.6, 0.8, 1];

const FloatingHeartParticle = React.memo(function FloatingHeartParticle({
  heart,
  onDone,
}: {
  key?: any;
  heart: FloatingHeartItem;
  onDone: (id: number) => void;
}) {
  const { id, startX, startY, rise, duration, delay, sway, size, rotation, color } = heart;

  // Onda sinusoidale orizzontale sui 5 keyframe (t = 0, 0.25, 0.6, 0.8, 1)
  const xFrames = [
    startX,
    startX + sway,
    startX - sway * 0.59,
    startX - sway * 0.95,
    startX,
  ];
  const yFrames = [
    startY,
    startY - rise * 0.25,
    startY - rise * 0.6,
    startY - rise * 0.8,
    startY - rise,
  ];
  const rotateFrames = [0, rotation, -rotation * 0.6, rotation * 0.8, rotation * 0.4];
  const scaleFrames = [0.65, 1.05, 1, 0.95, 0.85];
  // Opacità 1 fino al 60% del percorso, poi sfuma da 1 a 0 nell'ultimo 40%
  const opacityFrames = [1, 1, 1, 0.5, 0];

  return (
    <motion.div
      className="absolute top-0 left-0 will-change-transform"
      initial={{ x: startX, y: startY, opacity: 0, scale: 0.4, rotate: 0 }}
      animate={{
        x: xFrames,
        y: yFrames,
        rotate: rotateFrames,
        scale: scaleFrames,
        opacity: opacityFrames,
      }}
      transition={{
        duration,
        delay,
        times: KEYFRAME_TIMES,
        ease: 'easeOut',
      }}
      onAnimationComplete={() => onDone(id)}
    >
      <Heart size={size} fill={color} color={color} strokeWidth={0} />
    </motion.div>
  );
});

/**
 * Cuori fluttuanti in stile dirette Instagram/Facebook.
 * Uso: const { burst, layer } = useFloatingHearts();
 */
export function useFloatingHearts() {
  const [hearts, setHearts] = useState<FloatingHeartItem[]>([]);
  const nextIdRef = useRef(1);
  const colorCursorRef = useRef(0);

  const removeHeart = useCallback((id: number) => {
    setHearts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const burst = useCallback((originEl: HTMLElement) => {
    if (prefersReducedMotion() || !originEl) return;
    const rect = originEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    const count = 5 + Math.floor(Math.random() * 3); // 5–7 cuori
    const created: FloatingHeartItem[] = [];

    for (let i = 0; i < count; i++) {
      const size = Math.round(12 + Math.random() * 10); // 12–22px
      const rise = 120 + Math.random() * 60; // 120–180px
      const duration = 1.2 + Math.random() * 0.4; // 1.2–1.6s
      const baseDelay = count > 1 ? (i / (count - 1)) * 0.21 : 0;
      const delay = Math.min(0.25, baseDelay + Math.random() * 0.04); // 0–250ms sfalsato
      const amplitude = 12 + Math.random() * 8; // ±12–20px
      const direction = (i % 2 === 0 ? 1 : -1) * (Math.random() < 0.2 ? -1 : 1);
      const rotation = (Math.random() * 2 - 1) * 15; // ±15°
      const color = BRAND_COLORS[colorCursorRef.current % BRAND_COLORS.length];
      colorCursorRef.current += 1;

      created.push({
        id: nextIdRef.current++,
        startX: cx - size / 2,
        startY: cy - size / 2,
        rise,
        duration,
        delay,
        sway: amplitude * direction,
        size,
        rotation,
        color,
      });
    }

    setHearts((prev) => {
      const next = [...prev, ...created];
      return next.length > MAX_HEARTS ? next.slice(next.length - MAX_HEARTS) : next;
    });
  }, []);

  const layer =
    typeof document !== 'undefined'
      ? createPortal(
          <div className="fixed inset-0 z-[70] pointer-events-none overflow-hidden" aria-hidden="true">
            {hearts.map((heart) => (
              <FloatingHeartParticle key={heart.id} heart={heart} onDone={removeHeart} />
            ))}
          </div>,
          document.body,
        )
      : null;

  return { burst, layer };
}

type FloatingHeartsBurstFn = (originEl: HTMLElement) => void;

const FloatingHeartsContext = createContext<FloatingHeartsBurstFn | null>(null);

export function FloatingHeartsProvider({ children }: { children: React.ReactNode }) {
  const { burst, layer } = useFloatingHearts();

  return (
    <FloatingHeartsContext.Provider value={burst}>
      {children}
      {layer}
    </FloatingHeartsContext.Provider>
  );
}

export function useFloatingHeartsBurst(): FloatingHeartsBurstFn {
  const ctx = useContext(FloatingHeartsContext);
  return ctx ?? (() => {});
}
