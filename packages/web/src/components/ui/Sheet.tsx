'use client';

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// Bottom sheet primitive. Motion values mirror openNutrition's Sheet:
// system grouped background, 22px top corners, 36x5 grabber, 0.4 scrim with
// 2px blur, drag engages after 6px, dismiss on >120px or a >0.5px/ms flick
// past 30px. Drag only starts on the grabber/header zone so the body can
// scroll normally.
//
// Colours are inline styles, not Tailwind classes: on-device WebKit once
// rendered sheet tiles white even though the compiled CSS was correct.

const PALETTE = {
  light: { sheet: '#f2f2f7', grab: 'rgba(60,60,67,0.16)' },
  dark: { sheet: '#1c1c1e', grab: 'rgba(235,235,245,0.18)' },
};

const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const OPEN_MS = 340;
const SETTLE_MS = 260;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// How many sheets are open, so the toast can stay clear of them.
let openSheets = 0;
const sheetListeners = new Set<() => void>();
function setOpenSheets(n: number) {
  openSheets = n;
  sheetListeners.forEach((l) => l());
}

/** True while any sheet is open. */
export function useAnySheetOpen(): boolean {
  return useSyncExternalStore(
    (l) => {
      sheetListeners.add(l);
      return () => sheetListeners.delete(l);
    },
    () => openSheets > 0,
    () => false,
  );
}

type EscapeHandler = () => boolean;
const EscapeContext = createContext<MutableRefObject<EscapeHandler | null> | null>(null);

/**
 * Lets a sheet's content handle Escape first: return true when it did
 * something (went back a screen), and the sheet stays open. Return false
 * to let Escape close the sheet as usual.
 */
export function useSheetEscape(handler: EscapeHandler) {
  const ref = useContext(EscapeContext);
  useEffect(() => {
    if (!ref) return;
    ref.current = handler;
    return () => {
      if (ref.current === handler) ref.current = null;
    };
  });
}

const TEXT_FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea, select';

/** The focused text field inside `root`, if any: the keyboard is (or is about to be) up. */
function typingIn(root: HTMLElement | null): HTMLElement | null {
  const el = document.activeElement;
  return root && el instanceof HTMLElement && root.contains(el) && el.matches(TEXT_FIELD) ? el : null;
}

/** The nearest scrolling ancestor of `el` inside `root`. */
function scrollerOf(el: HTMLElement, root: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== root; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/**
 * Scrolls the focused field (and the label above it) into the part of its
 * scroller that's still showing. When the iOS keyboard opens, the web view
 * shrinks and so does the sheet's scroll area, but WebKit doesn't scroll an
 * inner scroller to the field, so it sat under the Track footer's button.
 */
function revealFocused(root: HTMLElement | null) {
  const el = typingIn(root);
  if (!el || !root) return;
  const scroller = scrollerOf(el, root);
  if (!scroller) return;
  const s = scroller.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const top = r.top - 32; // room for the field's label
  const bottom = r.bottom + 12;
  if (bottom > s.bottom) scroller.scrollTop += Math.min(bottom - s.bottom, r.top - 4 - s.top);
  else if (top < s.top) scroller.scrollTop -= s.top - top;
}

/** Bottom padding for a sheet's scroll area: clears the home indicator. */
export const SAFE_BOTTOM_PAD = 'calc(20px + env(safe-area-inset-bottom, 0px))';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** Accessible name for the dialog. */
  label: string;
  /** The sheet's title, shown with a close button (the usual header). */
  title?: ReactNode;
  /** A custom header instead of title (Track draws its own). */
  header?: ReactNode;
  children: ReactNode;
  /** 'tall' fixes the height so switching views inside doesn't jump. */
  size?: 'auto' | 'tall';
  /**
   * false: the body slot doesn't scroll; children lay out their own fixed
   * header and scroll area (flex column, full height). Avoids sticky
   * headers, which iOS WebKit repaints late during momentum scrolling.
   */
  scrollBody?: boolean;
}

export function Sheet({ open, onClose, label, title, header, children, size = 'auto', scrollBody = true }: SheetProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  const sheetRef = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState(false);
  // null = parked below the screen (translateY(100%)); number = px offset.
  const [offset, setOffset] = useState<number | null>(null);
  const [durationMs, setDurationMs] = useState(OPEN_MS);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ y0: number; t0: number; engaged: boolean; typing: boolean } | null>(null);
  // Whether a field had the keyboard up when the scrim was pressed.
  const typingAtPress = useRef(false);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const escapeRef = useRef<EscapeHandler | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    if (open) {
      restoreFocus.current = document.activeElement as HTMLElement | null;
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
    const t = setTimeout(() => {
      setRendered(false);
      restoreFocus.current?.focus?.();
    }, SETTLE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setOpenSheets(openSheets + 1);
    return () => setOpenSheets(openSheets - 1);
  }, [open]);

  // Escape closes; Tab is trapped inside the sheet; page scroll is locked.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (escapeRef.current?.()) return;
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !sheetRef.current) return;
      const items = Array.from(sheetRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null,
      );
      if (items.length === 0) { e.preventDefault(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !sheetRef.current.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !sheetRef.current.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Move focus into the sheet unless something inside already took it
    // (e.g. an autofocused search box).
    const t = setTimeout(() => {
      if (sheetRef.current && !sheetRef.current.contains(document.activeElement)) {
        sheetRef.current.focus();
      }
    }, 50);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  // Keep the field being typed in visible as the keyboard opens and the
  // sheet shrinks (revealFocused). Again after the keyboard animation, and
  // on every viewport resize while a field is focused.
  useEffect(() => {
    if (!open) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = () => {
      timers.splice(0).forEach(clearTimeout);
      for (const ms of [0, 120, 350, 700]) timers.push(setTimeout(() => revealFocused(sheetRef.current), ms));
    };
    const onFocusIn = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement && e.target.matches(TEXT_FIELD)) later();
    };
    const onResize = () => {
      if (typingIn(sheetRef.current)) later();
    };
    document.addEventListener('focusin', onFocusIn);
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, [open]);

  /** Tapping outside or swiping down while typing puts the keyboard away;
   *  only the next one closes. The number keypad has no Done key, so that
   *  tap is how people dismiss it, and it used to throw the entry away. */
  function dismissKeyboard() {
    typingIn(sheetRef.current)?.blur();
  }

  function onTouchStart(e: React.TouchEvent) {
    drag.current = { y0: e.touches[0].clientY, t0: Date.now(), engaged: false, typing: !!typingIn(sheetRef.current) };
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
    if (!d?.engaged) return; // a tap: let click handlers run
    const dy = offset ?? 0;
    const v = dy / Math.max(Date.now() - d.t0, 1);
    setDragging(false);
    setDurationMs(SETTLE_MS);
    if (dy > 120 || (v > 0.5 && dy > 30)) {
      if (d.typing) {
        dismissKeyboard();
        setOffset(0);
        return;
      }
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
  const maxH = 'calc(100dvh - env(safe-area-inset-top, 0px) - 16px)';

  return createPortal(
    <div
      data-sheet
      className="fixed inset-0 z-[9999] flex items-end justify-center"
      style={{ transform: 'translateZ(0)' }}
    >
      <button
        type="button"
        aria-label="Close"
        tabIndex={-1}
        className="absolute inset-0 bg-black/40"
        style={{
          backdropFilter: 'blur(2px)',
          WebkitBackdropFilter: 'blur(2px)',
          opacity: scrimOpacity,
          transition: dragging ? 'none' : `opacity 220ms ${EASE}`,
          touchAction: 'none',
        }}
        onPointerDown={() => {
          typingAtPress.current = !!typingIn(sheetRef.current);
        }}
        onClick={() => {
          const wasTyping = typingAtPress.current;
          typingAtPress.current = false;
          if (wasTyping) {
            // iOS may already have blurred the field by now; either way this
            // tap was for the keyboard, not the sheet.
            dismissKeyboard();
            return;
          }
          onClose();
        }}
      />

      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="relative flex w-full flex-col outline-none"
        style={{
          maxWidth: 640,
          maxHeight: maxH,
          height: size === 'tall' ? `min(65dvh, ${maxH})` : undefined,
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          background: c.sheet,
          // Sticky footers inside the sheet paint with this.
          ['--sheet-bg' as string]: c.sheet,
          transform: translate,
          transition: dragging ? 'none' : `transform ${durationMs}ms ${EASE}`,
        }}
      >
        <div
          // Opaque and above the scroll area: iOS WebKit can paint a
          // scroller's content outside its clip inside a transformed parent.
          className="relative z-20 shrink-0 px-[18px] pt-2"
          style={{ touchAction: 'none', background: c.sheet, borderTopLeftRadius: 22, borderTopRightRadius: 22 }}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onTouchCancel={onTouchEnd}
        >
          <div style={{ width: 36, height: 5, borderRadius: 99, background: c.grab, margin: '6px auto 12px' }} />
          {title != null ? (
            <div className="flex items-start justify-between gap-3 pb-3">
              <h2 className="min-w-0 pt-1.5 text-xl font-bold text-gray-900 dark:text-gray-100">{title}</h2>
              <SheetClose onClose={onClose} />
            </div>
          ) : (
            header
          )}
        </div>
        <div
          className={
            scrollBody
              ? 'relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain px-[18px]'
              : 'relative z-10 flex min-h-0 flex-1 flex-col'
          }
          style={scrollBody ? { paddingBottom: SAFE_BOTTOM_PAD } : undefined}
        >
          <EscapeContext.Provider value={escapeRef}>{children}</EscapeContext.Provider>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The sheet close button: same look and place in every sheet header. */
export function SheetClose({ onClose, className = '' }: { onClose: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label="Close"
      className={`-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-200 dark:text-gray-400 dark:hover:bg-gray-800 ${className}`}
    >
      <X className="h-5 w-5" aria-hidden />
    </button>
  );
}
