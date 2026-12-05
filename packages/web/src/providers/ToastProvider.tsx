'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';

interface ToastOptions {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

interface ToastState extends ToastOptions {
  id: number;
}

const ToastContext = createContext<{ showToast: (t: ToastOptions) => void } | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

/**
 * One toast at a time, pinned to the top (clear of the bottom sheet and the
 * nav). A new toast replaces the current one. Announced politely to screen
 * readers.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const [mounted, setMounted] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { setMounted(true); }, []);

  const dismiss = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setToast(null);
  }, []);

  const showToast = useCallback((t: ToastOptions) => {
    if (timer.current) clearTimeout(timer.current);
    const id = Date.now();
    setToast({ ...t, id });
    timer.current = setTimeout(() => setToast((cur) => (cur?.id === id ? null : cur)), t.durationMs ?? 5000);
  }, []);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {mounted &&
        createPortal(
          <div
            aria-live="polite"
            className="pointer-events-none fixed inset-x-0 top-0 z-[10000] flex justify-center px-4"
            style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
          >
            {toast && (
              <div
                key={toast.id}
                role="status"
                className="pointer-events-auto flex w-full max-w-[480px] items-center gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-950/95 px-4 py-3 text-white shadow-lg animate-[toast-in_200ms_ease-out]"
              >
                <Check className="h-5 w-5 shrink-0 text-emerald-400" aria-hidden />
                <p className="flex-1 text-sm font-medium">{toast.message}</p>
                {toast.actionLabel && toast.onAction && (
                  <button
                    type="button"
                    onClick={() => {
                      toast.onAction?.();
                      dismiss();
                    }}
                    className="-my-2 min-h-[44px] rounded-lg px-3 text-sm font-semibold text-emerald-300 hover:text-emerald-200"
                  >
                    {toast.actionLabel}
                  </button>
                )}
              </div>
            )}
          </div>,
          document.body,
        )}
    </ToastContext.Provider>
  );
}
