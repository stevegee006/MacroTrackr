'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, ScanBarcode, ScanLine } from 'lucide-react';

type ActionKey = 'search' | 'barcode' | 'label';

interface Action {
  key: ActionKey;
  label: string;
  Icon: typeof Search;
  gradient: string;
}

// Colours are inline styles, not Tailwind classes: on-device WebKit rendered
// the tiles white and dropped the gradients even though the compiled CSS was
// correct. Inline styles sidestep that entirely.
const ACTIONS: Action[] = [
  { key: 'search',  label: 'Search', Icon: Search,      gradient: 'linear-gradient(135deg, #3b82f6, #2563eb)' },
  { key: 'barcode', label: 'Scan',   Icon: ScanBarcode, gradient: 'linear-gradient(135deg, #f97316, #ea580c)' },
  { key: 'label',   label: 'Label',  Icon: ScanLine,    gradient: 'linear-gradient(135deg, #a855f7, #9333ea)' },
];

// iOS system grouped palette. Dark uses the elevated tier (#1c1c1e / #2c2c2e)
// because the app background is already near-black.
const PALETTE = {
  light: { sheet: '#f2f2f7', tile: '#ffffff', text: '#000000', grab: 'rgba(60,60,67,0.16)' },
  dark:  { sheet: '#1c1c1e', tile: '#2c2c2e', text: '#ffffff', grab: 'rgba(235,235,245,0.18)' },
};

// iOS sheet easing, same curve openNutrition's Sheet uses.
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const OPEN_MS = 340;
const SETTLE_MS = 260;

interface QuickActionMenuProps {
  open: boolean;
  onClose: () => void;
  onPick: (tab: ActionKey) => void;
}

// Values mirror openNutrition's Sheet primitive: system grouped background,
// 22px top corners, no shadow, 36x5 grabber, 0.4 scrim with 2px blur,
// drag engages after 6px, dismiss on >120px or a >0.5px/ms flick past 30px.
export function QuickActionMenu({ open, onClose, onPick }: QuickActionMenuProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  const sheetRef = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState(false);
  // null = parked below the screen (translateY(100%)); number = px offset.
  const [offset, setOffset] = useState<number | null>(null);
  const [durationMs, setDurationMs] = useState(OPEN_MS);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ y0: number; t0: number; engaged: boolean } | null>(null);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setOffset(null);
      setDurationMs(OPEN_MS);
      // Two frames so the parked position paints before animating to 0.
      let cancelled = false;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!cancelled) setOffset(0);
      }));
      return () => { cancelled = true; };
    }
    if (!rendered) return;
    setDurationMs(SETTLE_MS);
    setOffset((sheetRef.current?.offsetHeight ?? 400) + 40);
    const t = setTimeout(() => setRendered(false), SETTLE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  function onTouchStart(e: React.TouchEvent) {
    drag.current = { y0: e.touches[0].clientY, t0: Date.now(), engaged: false };
  }

  function onTouchMove(e: React.TouchEvent) {
    const d = drag.current;
    if (!d) return;
    const dy = e.touches[0].clientY - d.y0;
    if (!d.engaged) {
      if (dy <= 6) return;
      d.engaged = true;
      setDragging(true);
    }
    setOffset(Math.max(0, dy));
  }

  function onTouchEnd() {
    const d = drag.current;
    drag.current = null;
    if (!d?.engaged) return; // a tap — let the tile's click handler run
    const dy = offset ?? 0;
    const v = dy / Math.max(Date.now() - d.t0, 1);
    setDragging(false);
    setDurationMs(SETTLE_MS);
    if (dy > 120 || (v > 0.5 && dy > 30)) {
      void (async () => {
        try {
          const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
          await Haptics.impact({ style: ImpactStyle.Light });
        } catch {}
      })();
      onClose();
    } else {
      setOffset(0);
    }
  }

  if (!rendered || !mounted) return null;

  const translate = offset === null ? 'translateY(100%)' : `translateY(${offset}px)`;
  const scrimOpacity = !open || offset === null ? 0 : Math.max(0, 1 - offset / 400);
  const c = document.documentElement.classList.contains('dark') ? PALETTE.dark : PALETTE.light;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-end justify-center"
      style={{ transform: 'translateZ(0)' }}
      aria-modal="true"
      role="dialog"
    >
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 bg-black/40"
        style={{
          backdropFilter: 'blur(2px)',
          WebkitBackdropFilter: 'blur(2px)',
          opacity: scrimOpacity,
          transition: dragging ? 'none' : `opacity 220ms ${EASE}`,
          touchAction: 'none',
        }}
        onClick={onClose}
      />

      <div
        ref={sheetRef}
        className="relative w-full"
        style={{
          maxWidth: 640,
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          background: c.sheet,
          padding: '8px 18px calc(20px + env(safe-area-inset-bottom, 0px))',
          transform: translate,
          transition: dragging ? 'none' : `transform ${durationMs}ms ${EASE}`,
          touchAction: 'none',
        }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      >
        <div style={{ width: 36, height: 5, borderRadius: 99, background: c.grab, margin: '6px auto 14px' }} />

        <h3 className="mb-3 font-semibold" style={{ fontSize: 17, color: c.text }}>Add Food</h3>

        <div className="grid grid-cols-3 gap-2.5">
          {ACTIONS.map(({ key, label, Icon, gradient }) => (
            <button
              key={key}
              type="button"
              onClick={() => { onPick(key); onClose(); }}
              className="flex flex-col items-center gap-2 py-4 transition-transform active:scale-95"
              style={{ background: c.tile, borderRadius: 16 }}
            >
              <span
                className="flex items-center justify-center"
                style={{ width: 48, height: 48, borderRadius: 14, background: gradient }}
              >
                <Icon className="h-6 w-6" style={{ color: '#ffffff' }} />
              </span>
              <span className="font-medium" style={{ fontSize: 13, color: c.text }}>{label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
