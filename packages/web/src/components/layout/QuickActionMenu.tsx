'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, ScanBarcode, ScanLine } from 'lucide-react';

type ActionKey = 'search' | 'barcode' | 'label';

interface Action {
  key: ActionKey;
  label: string;
  Icon: typeof Search;
  // Tailwind gradient utility classes — the tile background is a two-stop
  // gradient per the openNutrition reference the user sent.
  gradient: string;
}

const ACTIONS: Action[] = [
  { key: 'search',  label: 'Search',  Icon: Search,      gradient: 'from-blue-500 to-blue-600' },
  { key: 'barcode', label: 'Scan',    Icon: ScanBarcode, gradient: 'from-orange-500 to-orange-600' },
  { key: 'label',   label: 'Label',   Icon: ScanLine,    gradient: 'from-purple-500 to-purple-600' },
];

interface QuickActionMenuProps {
  open: boolean;
  onClose: () => void;
  onPick: (tab: ActionKey) => void;
}

// Slide-up bottom sheet triggered by long-pressing the Home button in the
// bottom nav. Three tiles — Search / Scan / Label — each routes to the Scan
// page with the matching tab pre-selected. Styled to match the "Track"
// mockup the user referenced: rounded tiles, bold colored gradients, a drag
// handle at the top. Backdrop click or tap-outside closes it; so does Esc.
export function QuickActionMenu({ open, onClose, onPick }: QuickActionMenuProps) {
  // Portal mount — only enable after React has mounted (document is available)
  // so this still works under Next's static export without an SSR mismatch.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  // Two phases:
  //   `rendered`  — in the DOM (so the browser can paint the initial
  //                 translateY(100%) state and then transition to 0)
  //   `shown`     — animation complete, actively visible (triggers the
  //                 "slide up" by flipping translateY to 0)
  // On close, we flip `shown` back to false to animate down, then wait
  // for the transitionend before unmounting.
  const [rendered, setRendered] = useState(false);
  const [shown, setShown] = useState(false);
  const closingRef = useRef(false);

  useEffect(() => {
    if (open) {
      closingRef.current = false;
      setRendered(true);
      // Next frame → flip to shown so CSS transition runs from the
      // initial translateY(100%) state.
      const raf = requestAnimationFrame(() => setShown(true));
      return () => cancelAnimationFrame(raf);
    } else if (rendered) {
      closingRef.current = true;
      setShown(false);
      // After the slide-down animation, remove from DOM.
      const t = setTimeout(() => {
        if (closingRef.current) setRendered(false);
      }, 250);
      return () => clearTimeout(t);
    }
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  // Swipe-down-to-dismiss, modeled on openNutrition's Sheet primitive:
  //  - Drag only engages after 6px of movement (prevents accidental grabs)
  //  - Dismiss when distance > 120px OR (velocity > 0.5 px/ms AND > 30px)
  //  - Backdrop opacity follows drag linearly: max(0, 1 - y/400)
  //  - Haptic feedback on dismiss confirmation
  const [dragY, setDragY] = useState(0);
  const dragStartY = useRef<number | null>(null);
  const dragStartT = useRef<number>(0);
  const dragEngaged = useRef(false);

  function onTouchStart(e: React.TouchEvent) {
    dragStartY.current = e.touches[0].clientY;
    dragStartT.current = Date.now();
    dragEngaged.current = false;
  }
  function onTouchMove(e: React.TouchEvent) {
    if (dragStartY.current === null) return;
    const dy = e.touches[0].clientY - dragStartY.current;
    // Engage only after 6px of downward movement.
    if (!dragEngaged.current && dy > 6) dragEngaged.current = true;
    if (!dragEngaged.current) return;
    setDragY(Math.max(0, dy));
  }
  function onTouchEnd() {
    if (dragStartY.current === null) return;
    const dt = Date.now() - dragStartT.current;
    const v = dragY / Math.max(dt, 1);
    const shouldClose = dragY > 120 || (v > 0.5 && dragY > 30);
    dragStartY.current = null;
    dragEngaged.current = false;
    if (shouldClose) {
      // Haptic to confirm the dismiss. Fire-and-forget; silence errors.
      (async () => {
        try {
          const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
          await Haptics.impact({ style: ImpactStyle.Light });
        } catch {}
      })();
      onClose();
    }
    setDragY(0);
  }

  if (!rendered || !mounted) return null;

  // Backdrop opacity follows the drag linearly (openNutrition formula).
  const backdropOpacity = shown
    ? Math.max(0, 1 - dragY / 400)
    : 0;

  // Portal to body — this is critical. BottomNav uses `transform:
  // translateZ(0)` (to isolate the GPU layer and stop the splash wordmark
  // from jiggling). A CSS transform creates a containing block for every
  // `position: fixed` descendant, so rendering the sheet inside the nav's
  // subtree makes it "fixed" to the nav's box instead of the viewport —
  // which parks it below the visible area. Mounting into document.body
  // sidesteps that entirely.
  //
  // We ALSO give our outer container its own `translateZ(0)` + a very high
  // z-index. iOS Safari promotes transformed elements to their own
  // compositor layer, which can paint above non-transformed siblings
  // regardless of z-index. The BottomNav is already a compositor layer,
  // so our sheet needs to match or it loses the race.
  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-end justify-center"
      style={{ transform: 'translateZ(0)' }}
      aria-modal="true"
      role="dialog"
    >
      {/* Backdrop — opacity tracks drag distance so letting go halfway
          feels alive. transition kicks in only when not dragging. */}
      <button
        type="button"
        aria-label="Close quick actions"
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        style={{
          opacity: backdropOpacity,
          transition: dragY > 0 ? 'none' : 'opacity 250ms ease-out',
        }}
        onClick={onClose}
      />

      {/* Sheet — slides up from below, swipe down to dismiss */}
      <div
        className="relative w-full max-w-md rounded-t-3xl bg-white dark:bg-gray-900 shadow-2xl px-6 pt-3 pb-8 pb-safe"
        style={{
          transform: shown
            ? `translateY(${dragY}px)`
            : 'translateY(100%)',
          // No transition while actively dragging — the finger owns it.
          transition: dragY > 0
            ? 'none'
            : 'transform 300ms cubic-bezier(0.32, 0.72, 0, 1)',
          touchAction: 'none',
        }}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      >
        {/* Drag handle */}
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-gray-300 dark:bg-gray-700" />

        <h2 className="mb-4 text-lg font-bold text-gray-900 dark:text-gray-100">
          Add Food
        </h2>

        <div className="grid grid-cols-3 gap-3">
          {ACTIONS.map(({ key, label, Icon, gradient }) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                onPick(key);
                onClose();
              }}
              className="flex flex-col items-center gap-2 rounded-2xl bg-gray-50 dark:bg-gray-800 p-4 transition-transform active:scale-95"
            >
              <span
                className={`flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br ${gradient} shadow-lg`}
              >
                <Icon className="h-7 w-7 text-white" />
              </span>
              <span className="text-xs font-medium text-gray-700 dark:text-gray-200">
                {label}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
