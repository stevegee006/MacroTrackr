'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import { useAnySheetOpen } from '@/components/ui/Sheet';

interface ToastOptions {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
  /** Paused and resumed with the toast while a finger or pointer is on it (an Undo window). */
  hold?: { pause(): void; resume(): void };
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
 * One toast at a time, just above the bottom nav and Track button (in reach
 * of the thumb, and off the page header's buttons). While a sheet is open it
 * moves to the top, over the dimmed page, so it doesn't cover the sheet's
 * rows (e.g. the next food to add). A new toast replaces the
 * current one. Its timer stops while a finger or pointer is on it. Announced
 * politely to screen readers.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const [mounted, setMounted] = useState(false);
  const sheetOpen = useAnySheetOpen();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Time left on the current toast, and when its timer last started.
  const clock = useRef({ id: 0, remaining: 0, startedAt: 0, held: false });
  useEffect(() => { setMounted(true); }, []);

  const stopTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const startTimer = useCallback((id: number) => {
    stopTimer();
    clock.current.startedAt = Date.now();
    timer.current = setTimeout(() => setToast((cur) => (cur?.id === id ? null : cur)), clock.current.remaining);
  }, []);

  const dismiss = useCallback(() => {
    stopTimer();
    setToast(null);
  }, []);

  const showToast = useCallback(
    (t: ToastOptions) => {
      const id = Date.now();
      clock.current = { id, remaining: t.durationMs ?? 5000, startedAt: 0, held: false };
      setToast({ ...t, id });
      startTimer(id);
    },
    [startTimer],
  );

  const hold = (held: boolean) => {
    const c = clock.current;
    if (!toast || c.id !== toast.id || c.held === held) return;
    c.held = held;
    if (held) {
      stopTimer();
      c.remaining = Math.max(0, c.remaining - (Date.now() - c.startedAt));
      toast.hold?.pause();
    } else {
      // A little grace after letting go, so it doesn't vanish under the finger.
      c.remaining = Math.max(c.remaining, 1500);
      toast.hold?.resume();
      startTimer(toast.id);
    }
  };

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {mounted &&
        createPortal(
          <div
            aria-live="polite"
            className={`pointer-events-none fixed inset-x-0 z-[10000] flex justify-center px-4 ${sheetOpen ? 'top-0' : 'bottom-0'}`}
            style={
              sheetOpen
                ? { paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }
                : { paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 5.5rem)' }
            }
          >
            {toast && (
              <div
                key={toast.id}
                role="status"
                onPointerEnter={() => hold(true)}
                onPointerLeave={() => hold(false)}
                onTouchStart={() => hold(true)}
                onTouchEnd={() => hold(false)}
                onTouchCancel={() => hold(false)}
                onFocus={() => hold(true)}
                onBlur={() => hold(false)}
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
