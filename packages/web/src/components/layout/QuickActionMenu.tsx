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

const ACTIONS: Action[] = [
  { key: 'search',  label: 'Search', Icon: Search,      gradient: 'from-blue-500 to-blue-600' },
  { key: 'barcode', label: 'Scan',   Icon: ScanBarcode, gradient: 'from-orange-500 to-orange-600' },
  { key: 'label',   label: 'Label',  Icon: ScanLine,    gradient: 'from-purple-500 to-purple-600' },
];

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
        className="relative w-full max-w-[640px] rounded-t-[22px] bg-[#f2f2f7] dark:bg-[#0e0e10]"
        style={{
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
        <div
          className="h-[5px] w-9 rounded-full bg-[rgba(60,60,67,0.16)] dark:bg-[rgba(235,235,245,0.18)]"
          style={{ margin: '6px auto 14px' }}
        />

        <h3 className="mb-3 text-[17px] font-semibold text-black dark:text-white">Add Food</h3>

        <div className="grid grid-cols-3 gap-2.5">
          {ACTIONS.map(({ key, label, Icon, gradient }) => (
            <button
              key={key}
              type="button"
              onClick={() => { onPick(key); onClose(); }}
              className="flex flex-col items-center gap-2 rounded-2xl bg-white dark:bg-[#1c1c1e] py-4 transition-transform active:scale-95"
            >
              <span className={`flex h-12 w-12 items-center justify-center rounded-[14px] bg-gradient-to-br ${gradient}`}>
                <Icon className="h-6 w-6 text-white" />
              </span>
              <span className="text-[13px] font-medium text-black dark:text-white">{label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
