import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Share2, Check } from 'lucide-react';
import { absoluteUrl } from '../lib/shareLinks';

export interface ShareTarget {
  /** Percorso pubblico del contenuto, es. setPath('alex-neri'). MAI window.location.href */
  path: string;
  title: string;
  /** Testo breve che accompagna il link (WhatsApp, Telegram...) */
  text?: string;
}

/** Condivisione nativa del telefono; se non c'è (desktop) copia il link. */
export function useShare() {
  const [copied, setCopied] = useState(false);

  const share = async ({ path, title, text }: ShareTarget) => {
    const url = absoluteUrl(path);
    if (navigator.share) {
      try {
        await navigator.share({ title, text: text ?? `${title} su Radio Amblè`, url });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return; // l'utente ha chiuso il pannello
        // altrimenti prova la copia
      }
    }
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // vecchi browser: copia con un campo temporaneo
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const toast = createPortal(
    <AnimatePresence>
      {copied && (
        <motion.div
          className="fixed z-[80] left-1/2 -translate-x-1/2 rounded-full bg-white text-black text-xs font-bold px-4 py-2 flex items-center gap-2 shadow-lg"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -20, opacity: 0 }}
          role="status"
        >
          <Check size={14} /> Link copiato
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );

  return { share, toast };
}

/** Pulsante pronto. variant "icon" (solo icona) o "pill" (icona + testo). */
export function ShareButton({
  target,
  variant = 'icon',
  size = 22,
  className = '',
}: {
  target: ShareTarget;
  variant?: 'icon' | 'pill';
  size?: number;
  className?: string;
}) {
  const { share, toast } = useShare();
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation(); // nelle righe delle liste non deve aprire il brano
          share(target);
        }}
        aria-label={`Condividi ${target.title}`}
        className={
          variant === 'pill'
            ? `h-12 px-5 rounded-full border border-white/20 text-white flex items-center gap-2 font-bold text-sm hover:bg-white/10 transition-colors ${className}`
            : `p-2 text-white/80 hover:text-white transition-transform hover:scale-110 flex items-center justify-center ${className}`
        }
      >
        <Share2 size={variant === 'pill' ? 16 : size} strokeWidth={variant === 'pill' ? 2 : 1.5} />
        {variant === 'pill' && <span>CONDIVIDI</span>}
      </button>
      {toast}
    </>
  );
}
