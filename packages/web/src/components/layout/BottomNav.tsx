'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTrack } from '@/components/track/TrackProvider';
import { navItems } from './nav-items';

// How long the user has to hold the center Track button before we treat it
// as a long-press and open the barcode camera. 500ms is Apple's rule
// of thumb for "deliberate hold, not a slow tap."
const LONG_PRESS_MS = 500;

export function BottomNav() {
  const pathname = usePathname();
  const { openTrack, isOpen } = useTrack();
  const half = navItems.length / 2;

  const link = ({ href, label, icon: Icon }: (typeof navItems)[number]) => {
    // /log is reached from the Dashboard until Phase 2 merges them.
    const isActive =
      pathname === href || pathname.startsWith(href + '/') || (href === '/dashboard' && pathname.startsWith('/log'));
    return (
      <Link
        key={href}
        href={href}
        data-tutorial={`nav-${label.toLowerCase()}`}
        aria-current={isActive ? 'page' : undefined}
        className={cn(
          'relative flex min-h-[48px] min-w-[56px] flex-col items-center justify-center gap-0.5 px-2 py-1 text-[11px] font-medium transition-all',
          isActive
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200',
        )}
      >
        {isActive && (
          <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 h-0.5 w-8 rounded-full bg-emerald-500" />
        )}
        <Icon className="h-5 w-5" />
        <span>{label}</span>
      </Link>
    );
  };

  return (
    <nav
      style={{
        transform: 'translateZ(0)',
        // Hide the nav while the Track sheet is open: iOS Safari's compositor
        // paints the nav above the sheet regardless of z-index (the nav's
        // transform promotes it to its own layer). Step back in on close.
        opacity: isOpen ? 0 : 1,
        pointerEvents: isOpen ? 'none' : 'auto',
        transition: 'opacity 150ms ease-out',
      }}
      className="fixed bottom-0 left-0 right-0 z-50 border-t border-gray-200 bg-white pb-safe dark:border-gray-700 dark:bg-gray-900"
    >
      <div className="mx-auto flex max-w-[640px] items-center justify-around px-2 pt-1.5 pb-1">
        {navItems.slice(0, half).map(link)}
        <TrackButton onTap={() => openTrack()} onLongPress={() => openTrack({ view: 'barcode' })} />
        {navItems.slice(half).map(link)}
      </div>
    </nav>
  );
}

// The floating green Track button. Tap opens the Track sheet. Hold for
// 500ms (with a medium haptic) to open the barcode camera directly.
//
// Uses native touch events via addEventListener rather than React's
// synthetic PointerEvent handlers. WKWebView on iOS has a long history
// of eating or reordering synthetic pointer events, especially inside
// React 19 Strict hydration; vanilla touchstart/touchend with
// { passive: false } makes the gesture reliable. Mouse events cover
// desktop, and a click with detail === 0 covers the keyboard (Enter/Space).
function TrackButton({ onTap, onLongPress }: { onTap: () => void; onLongPress: () => void }) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firedRef = useRef(false);
  const touchActiveRef = useRef(false);

  // Latest callbacks in a ref so the event listeners see them without
  // being torn down and reattached on every render.
  const onTapRef = useRef(onTap);
  const onLongPressRef = useRef(onLongPress);
  useEffect(() => {
    onTapRef.current = onTap;
    onLongPressRef.current = onLongPress;
  }, [onTap, onLongPress]);

  useEffect(() => {
    const el = btnRef.current;
    if (!el) return;

    const clearTimer = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const startHold = (e: Event) => {
      // Stop iOS starting its own gesture (scroll bounce, home-indicator
      // swipe). Needs the listener attached with { passive: false }.
      e.preventDefault();
      firedRef.current = false;
      touchActiveRef.current = true;
      clearTimer();
      timerRef.current = setTimeout(() => {
        if (!touchActiveRef.current) return;
        firedRef.current = true;
        timerRef.current = null;
        (async () => {
          try {
            const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
            await Haptics.impact({ style: ImpactStyle.Medium });
          } catch {}
        })();
        onLongPressRef.current();
      }, LONG_PRESS_MS);
    };

    const endHold = () => {
      const wasLongPress = firedRef.current;
      const wasActive = touchActiveRef.current;
      touchActiveRef.current = false;
      clearTimer();
      if (wasActive && !wasLongPress) onTapRef.current();
    };

    const cancelHold = () => {
      touchActiveRef.current = false;
      firedRef.current = false;
      clearTimer();
    };

    // Keyboard activation (Enter/Space) fires click with detail 0; mouse and
    // touch are handled above, so ignore their clicks.
    const onClick = (e: MouseEvent) => {
      if (e.detail === 0) onTapRef.current();
    };
    const onContextMenu = (e: Event) => e.preventDefault();

    el.addEventListener('touchstart', startHold, { passive: false });
    el.addEventListener('touchend', endHold, { passive: false });
    el.addEventListener('touchcancel', cancelHold);
    el.addEventListener('contextmenu', onContextMenu);

    // Desktop. On a touch device these never fire: preventDefault on
    // touchstart stops iOS synthesizing mouse events, so no double-fire.
    const onMouseDown = (e: MouseEvent) => { if (e.button === 0) startHold(new Event('mousedown')); };
    const onMouseUp = () => endHold();
    const onMouseLeave = () => cancelHold();
    el.addEventListener('mousedown', onMouseDown);
    el.addEventListener('mouseup', onMouseUp);
    el.addEventListener('mouseleave', onMouseLeave);
    el.addEventListener('click', onClick);

    return () => {
      el.removeEventListener('touchstart', startHold);
      el.removeEventListener('touchend', endHold);
      el.removeEventListener('touchcancel', cancelHold);
      el.removeEventListener('contextmenu', onContextMenu);
      el.removeEventListener('mousedown', onMouseDown);
      el.removeEventListener('mouseup', onMouseUp);
      el.removeEventListener('mouseleave', onMouseLeave);
      el.removeEventListener('click', onClick);
      clearTimer();
    };
  }, []);

  return (
    <button
      ref={btnRef}
      type="button"
      aria-label="Track food"
      title="Track food (hold to scan a barcode)"
      data-tutorial="track-button"
      // Disable every iOS gesture a hold could trigger: text selection,
      // callout menu, drag, zoom. touch-action none also stops iOS waiting
      // for a double-tap before delivering touchstart.
      style={{
        touchAction: 'none',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
      }}
      className="-mt-1 flex flex-col items-center gap-0.5 outline-none"
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500 shadow-lg shadow-emerald-500/30 transition-transform active:scale-95 [button:focus-visible_&]:ring-2 [button:focus-visible_&]:ring-emerald-300 [button:focus-visible_&]:ring-offset-2 [button:focus-visible_&]:ring-offset-gray-900">
        <Plus className="h-6 w-6 text-gray-950" strokeWidth={2.5} />
      </span>
      <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">Track</span>
    </button>
  );
}
