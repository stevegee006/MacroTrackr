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

// Bottom nav (option B, "refined, compact"): five equal grid columns, 62px
// tall plus whatever the home indicator needs (--nav-h in globals.css).
// Only the active tab is green; Track is the raised circle in the middle
// and never shows as active. Labels share one baseline: every column is
// 52px tall and lays out from the bottom.

const LABEL = 'text-[12px] leading-[14px]';

export function BottomNav() {
  const pathname = usePathname();
  const { openTrack, isOpen } = useTrack();
  const half = navItems.length / 2;

  const link = ({ href, label, icon: Icon, badge }: (typeof navItems)[number]) => {
    // /log is reached from the Dashboard until Phase 2 merges them.
    const isActive =
      pathname === href || pathname.startsWith(href + '/') || (href === '/dashboard' && pathname.startsWith('/log'));
    return (
      <Link
        key={href}
        href={href}
        data-tutorial={`nav-${label.toLowerCase()}`}
        aria-current={isActive ? 'page' : undefined}
        className="group flex h-[52px] flex-col items-center justify-end gap-0.5 pb-1 outline-none"
      >
        <span
          className={cn(
            'relative flex h-7 w-14 items-center justify-center rounded-[14px] outline-offset-2 outline-emerald-600 group-focus-visible:outline-2 dark:outline-emerald-400',
            'motion-safe:transition-colors motion-safe:duration-150',
            isActive
              ? 'bg-emerald-600/[0.12] dark:bg-emerald-400/[0.16]'
              : 'group-active:bg-black/[0.06] dark:group-active:bg-white/[0.06]',
          )}
        >
          <Icon
            aria-hidden="true"
            className={cn(
              'h-[22px] w-[22px]',
              isActive
                ? 'fill-emerald-600/20 text-emerald-600 dark:fill-emerald-400/25 dark:text-emerald-400'
                : 'text-gray-500 dark:text-gray-400',
            )}
            strokeWidth={isActive ? 2.25 : 2}
          />
          {badge && (
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#F5B23D]"
              style={{ boxShadow: '0 0 0 2px var(--nav-ring)' }}
            />
          )}
        </span>
        <span
          className={cn(
            LABEL,
            isActive ? 'font-semibold text-emerald-600 dark:text-emerald-400' : 'font-medium text-gray-500 dark:text-gray-400',
          )}
        >
          {label}
        </span>
      </Link>
    );
  };

  return (
    <nav
      aria-label="Main"
      style={{
        transform: 'translateZ(0)',
        // Hide the nav while the Track sheet is open: iOS Safari's compositor
        // paints the nav above the sheet regardless of z-index (the nav's
        // transform promotes it to its own layer). Step back in on close.
        opacity: isOpen ? 0 : 1,
        pointerEvents: isOpen ? 'none' : 'auto',
        transition: 'opacity 150ms ease-out',
        paddingBottom: 'var(--nav-pad-bottom)',
      }}
      className={cn(
        'fixed bottom-0 left-0 right-0 z-50 pt-1',
        // The colour the Track circle's ring and badge rings cut out with.
        '[--nav-ring:#ffffff] dark:[--nav-ring:rgb(11,17,28)]',
        // Top hairline as an inset shadow so it doesn't add to the 62px height.
        'shadow-[inset_0_1px_0_rgba(0,0,0,0.06)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]',
        'bg-white dark:bg-[rgb(11,17,28)]',
        'supports-[backdrop-filter:blur(0px)]:bg-white/[0.88] supports-[backdrop-filter:blur(0px)]:backdrop-blur-[16px]',
        'dark:supports-[backdrop-filter:blur(0px)]:bg-[rgba(11,17,28,0.88)]',
      )}
    >
      {/* Content fades out above the bar instead of cutting off hard. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-full h-10 bg-gradient-to-b from-transparent to-[rgba(249,250,251,0.9)] dark:to-[rgba(7,11,18,0.9)]"
      />
      {/* relative z-10: paint above the fade, which would otherwise cover the raised Track circle. */}
      <div className="relative z-10 mx-auto grid max-w-[480px] grid-cols-5">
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
      className="flex h-[52px] flex-col items-center justify-end gap-0.5 pb-1 outline-none"
    >
      <span
        className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[26px] bg-emerald-500 outline-offset-2 outline-emerald-600 motion-safe:transition-transform active:scale-95 dark:outline-emerald-400 [button:focus-visible_&]:outline-2"
        // No ring in the bar colour: the bar is translucent, so a solid ring
        // showed as a dark halo. Just the green glow.
        style={{ boxShadow: '0 6px 16px rgba(16, 185, 129, 0.35)' }}
      >
        <Plus aria-hidden="true" className="h-[26px] w-[26px] text-[#04140E]" strokeWidth={2.6} />
      </span>
      <span className={`${LABEL} shrink-0 font-semibold text-gray-500 dark:text-gray-400`}>Track</span>
    </button>
  );
}
