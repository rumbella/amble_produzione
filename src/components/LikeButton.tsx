import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Heart } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePlayer } from '../contexts/PlayerContext';
import { prefersReducedMotion } from '../lib/likeMilestones';
import { useFloatingHeartsBurst } from './FloatingHearts';

export interface LikeButtonProps {
  itemId: string;
  isLiked: boolean;
  onToggle?: (itemId: string, originRect?: DOMRect | null) => void | Promise<unknown>;
  size?: number;
  strokeWidth?: number;
  className?: string;
  iconClassName?: string;
  title?: string;
  ariaLabel?: string;
  stopPropagation?: boolean;
  onAfterClick?: () => void;
  children?: React.ReactNode;
}

/**
 * Pulsante cuore condiviso in tutta l'app:
 * - Quando si AGGIUNGE un like da utente loggato: pop a molla (1 -> 1.3 -> 1 in 250ms),
 *   cuori fluttuanti dal centro del pulsante e vibrazione breve (12ms) su Android.
 * - Con prefers-reduced-motion: nessuna animazione di scala né cuori fluttuanti.
 */
export function LikeButton({
  itemId,
  isLiked,
  onToggle,
  size = 18,
  strokeWidth,
  className = '',
  iconClassName = '',
  title,
  ariaLabel,
  stopPropagation = false,
  onAfterClick,
  children,
}: LikeButtonProps) {
  const { user } = useAuth();
  const { toggleLike } = usePlayer();
  const burstHearts = useFloatingHeartsBurst();
  const [popping, setPopping] = useState(false);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (stopPropagation) e.stopPropagation();

    const buttonEl = e.currentTarget;
    const originRect = buttonEl.getBoundingClientRect();
    const isAdding = Boolean(user) && !isLiked;

    if (isAdding) {
      if (!prefersReducedMotion()) {
        setPopping(true);
        burstHearts(buttonEl);
      }
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(12);
        } catch {
          // ignore vibrate errors
        }
      }
    } else if (popping) {
      setPopping(false);
    }

    if (onToggle) {
      onToggle(itemId, originRect);
    } else {
      toggleLike(itemId, originRect);
    }

    onAfterClick?.();
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={className}
      title={title}
      aria-label={ariaLabel ?? title ?? (isLiked ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti')}
      aria-pressed={isLiked}
    >
      <motion.span
        className="inline-flex items-center justify-center will-change-transform shrink-0"
        animate={popping ? { scale: [1, 1.3, 1] } : { scale: 1 }}
        transition={
          popping
            ? { duration: 0.25, times: [0, 0.45, 1], ease: [0.34, 1.56, 0.64, 1] }
            : { duration: 0 }
        }
        onAnimationComplete={() => {
          if (popping) setPopping(false);
        }}
      >
        <Heart size={size} strokeWidth={strokeWidth} className={iconClassName} />
      </motion.span>
      {children}
    </button>
  );
}
