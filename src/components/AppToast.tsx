import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, Check, Info } from 'lucide-react';

export type ToastTone = 'default' | 'error' | 'success';

interface ToastPayload {
  id: number;
  message: string;
  tone: ToastTone;
}

type ToastListener = (payload: ToastPayload) => void;

const listeners = new Set<ToastListener>();
let nextToastId = 1;

export function showToast(message: string, tone: ToastTone = 'default') {
  const payload: ToastPayload = {
    id: nextToastId++,
    message,
    tone,
  };
  listeners.forEach((listener) => listener(payload));
}

export function AppToastHost() {
  const [toast, setToast] = useState<ToastPayload | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    const handleToast: ToastListener = (payload) => {
      setToast(payload);
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setToast((current) => (current?.id === payload.id ? null : current));
      }, 3200);
    };

    listeners.add(handleToast);
    return () => {
      listeners.delete(handleToast);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast.id}
          className={`fixed z-[85] left-1/2 -translate-x-1/2 rounded-full text-xs font-semibold px-4 py-2.5 flex items-center gap-2 shadow-xl max-w-[90vw] whitespace-nowrap ${
            toast.tone === 'error'
              ? 'bg-red-600 text-white border border-red-400/40'
              : toast.tone === 'success'
              ? 'bg-emerald-500 text-black'
              : 'bg-white text-black'
          }`}
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -20, opacity: 0 }}
          transition={{ duration: 0.2 }}
          role="status"
          aria-live="polite"
        >
          {toast.tone === 'error' ? (
            <AlertCircle size={14} className="shrink-0" />
          ) : toast.tone === 'success' ? (
            <Check size={14} className="shrink-0" />
          ) : (
            <Info size={14} className="shrink-0" />
          )}
          <span className="truncate">{toast.message}</span>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
