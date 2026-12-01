import { showToast } from '../components/AppToast';

const MILESTONES_STORAGE_KEY = 'ra_like_milestones';

export const LIKE_MILESTONE_MESSAGES: Record<number, string> = {
  1: 'Primo preferito salvato. La tua Amblè comincia qui.',
  10: '10 preferiti: la tua Amblè sta prendendo forma.',
  25: '25 preferiti. Hai orecchio.',
  50: '50 preferiti. Ormai sei di casa.',
  100: '100 preferiti. Sei parte della radio.',
};

const CONFETTI_COLORS = ['#ff2e55', '#ff4646', '#ffffff', '#f5c542'];

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function readMilestonesMap(): Record<string, number[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(MILESTONES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, number[]>;
  } catch {
    return {};
  }
}

function writeMilestonesMap(map: Record<string, number[]>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MILESTONES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

/**
 * Festeggia un traguardo like confermato (1, 10, 25, 50, 100) una sola volta per utente.
 * Carica canvas-confetti con import dinamico solo al raggiungimento del traguardo.
 */
export async function celebrateLikeMilestone(
  uid: string,
  totalLikes: number,
  originRect?: DOMRect | null,
): Promise<void> {
  const message = LIKE_MILESTONE_MESSAGES[totalLikes];
  if (!uid || !message) return;

  const map = readMilestonesMap();
  const achieved = Array.isArray(map[uid]) ? map[uid] : [];
  if (achieved.includes(totalLikes)) return;

  map[uid] = [...achieved, totalLikes].sort((a, b) => a - b);
  writeMilestonesMap(map);

  showToast(message, 'success');

  if (prefersReducedMotion() || typeof window === 'undefined') return;

  try {
    const { default: confetti } = await import('canvas-confetti');
    const origin =
      originRect && window.innerWidth > 0 && window.innerHeight > 0
        ? {
            x: Math.min(0.95, Math.max(0.05, (originRect.left + originRect.width / 2) / window.innerWidth)),
            y: Math.min(0.95, Math.max(0.05, (originRect.top + originRect.height / 2) / window.innerHeight)),
          }
        : { x: 0.5, y: 0.5 };

    confetti({
      particleCount: 80,
      spread: 70,
      origin,
      colors: CONFETTI_COLORS,
      zIndex: 80,
      disableForReducedMotion: true,
    });
  } catch (err) {
    console.warn('Could not launch milestone confetti:', err);
  }
}
