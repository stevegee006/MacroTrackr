'use client';

import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { navItems } from './nav-items';
import { QuickActionMenu } from './QuickActionMenu';

// How long the user has to hold the center Home button before we treat it
// as a long-press and open the quick-action sheet. 500ms is Apple's rule
// of thumb for "deliberate hold, not a slow tap."
const LONG_PRESS_MS = 500;

export function BottomNav() {
  const router = useRouter();
  const pathname = usePathname();
  const centerIndex = Math.floor(navItems.length / 2);
  const [menuOpen, setMenuOpen] = useState(false);

  // Close the quick-action sheet whenever the route changes — covers the
  // case where the user taps another nav Link (Log, Trends, etc) while
  // the sheet is open. Without this the sheet stays docked on top of the
  // new page.
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  return (
    <>
      <nav
        style={{
          transform: 'translateZ(0)',
          // Hide the nav while the quick-action sheet is open — iOS Safari's
          // compositor paints the nav above the sheet regardless of z-index
          // (the nav's transform promotes it to its own layer). Simplest fix:
          // step out of the way, step back when the sheet closes.
          opacity: menuOpen ? 0 : 1,
          pointerEvents: menuOpen ? 'none' : 'auto',
          transition: 'opacity 150ms ease-out',
        }}
        className="fixed bottom-0 left-0 right-0 z-50 border-t border-gray-200 bg-white pb-safe dark:border-gray-700 dark:bg-gray-900"
      >
        <div className="mx-auto flex max-w-[640px] items-center justify-around px-2 pt-1.5 pb-1">
          {navItems.map(({ href, label, icon: Icon }, index) => {
            const isActive = pathname === href || pathname.startsWith(href + '/');
            const isCenter = index === centerIndex;

            if (isCenter) {
              return (
                <CenterButton
                  key={href}
                  href={href}
                  isActive={isActive}
                  icon={<Icon className="h-5 w-5 text-white" />}
                  onLongPress={() => setMenuOpen(true)}
                  onTap={() => router.push(href)}
                />
              );
            }

            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  'relative flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] transition-all',
                  isActive
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300',
                )}
              >
                {isActive && (
                  <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 h-0.5 w-8 rounded-full bg-emerald-500" />
                )}
                <Icon className="h-5 w-5" />
                <span>{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <QuickActionMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onPick={(tab) => router.push(`/scan?tab=${tab}&go=${Date.now()}`)}
      />
    </>
  );
}

// The floating green center button. Normal tap navigates to its href
// (/dashboard). Hold for 500ms and we fire onLongPress, with a medium
// haptic so the user knows it registered.
//
// Uses native touch events via addEventListener rather than React's
// synthetic PointerEvent handlers. WKWebView on iOS has a long history
// of eating or reordering synthetic pointer events, especially inside
// React 19 Strict hydration — switching to vanilla touchstart/touchend
// with { passive: false } makes the gesture reliable. We also keep a
// click handler as fallback for desktop / web browsers where no touch
// events fire.
function CenterButton({
  href,
  isActive,
  icon,
  onTap,
  onLongPress,
}: {
  href: string;
  isActive: boolean;
  icon: React.ReactNode;
  onTap: () => void;
  onLongPress: () => void;
}) {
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
      // Prevent the default so iOS doesn't initiate its own gesture
      // (like scroll bounce or the home-indicator swipe-up conflict).
      // Requires the listener to be attached with { passive: false }.
      e.preventDefault();
      firedRef.current = false;
      touchActiveRef.current = true;
      clearTimer();
      timerRef.current = setTimeout(() => {
        if (!touchActiveRef.current) return;
        firedRef.current = true;
        timerRef.current = null;
        // Fire-and-forget haptic; swallow any plugin or engine errors
        // so a failed haptic never blocks the action.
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

    // Native touch listeners — attach with passive:false so preventDefault
    // on touchstart actually blocks iOS's default gesture handling.
    el.addEventListener('touchstart', startHold, { passive: false });
    el.addEventListener('touchend', endHold, { passive: false });
    el.addEventListener('touchcancel', cancelHold);
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    // Desktop fallback. On a touch device these never fire because iOS
    // only synthesizes mouse events if the page lets touch "fall through"
    // — our preventDefault on touchstart blocks that, so there's no
    // double-fire on phone.
    const onMouseDown = () => startHold(new Event('mousedown'));
    const onMouseUp = () => endHold();
    const onMouseLeave = () => cancelHold();
    el.addEventListener('mousedown', onMouseDown);
    el.addEventListener('mouseup', onMouseUp);
    el.addEventListener('mouseleave', onMouseLeave);

    return () => {
      el.removeEventListener('touchstart', startHold);
      el.removeEventListener('touchend', endHold);
      el.removeEventListener('touchcancel', cancelHold);
      el.removeEventListener('mousedown', onMouseDown);
      el.removeEventListener('mouseup', onMouseUp);
      el.removeEventListener('mouseleave', onMouseLeave);
      clearTimer();
    };
  }, []);

  return (
    <button
      ref={btnRef}
      type="button"
      aria-label="Home (hold to add food)"
      data-href={href}
      // Hard-disable every iOS touch gesture iOS might try to kick in on
      // a hold: text selection, callout menu, drag, zoom. touch-action
      // 'none' also stops iOS from waiting for a double-tap to decide
      // what gesture this is, which otherwise delays our touchstart.
      style={{
        touchAction: 'none',
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
      }}
      className={cn(
        'w-12 h-12 rounded-full flex items-center justify-center shadow-lg transition-transform active:scale-95',
        isActive
          ? 'bg-emerald-600 shadow-emerald-500/30'
          : 'bg-emerald-500 shadow-emerald-500/20',
      )}
    >
      {icon}
    </button>
  );
}
