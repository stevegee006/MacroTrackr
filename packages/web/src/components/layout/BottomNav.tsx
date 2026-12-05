'use client';

import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useRef } from 'react';
import { cn } from '@/lib/utils';
import { navItems } from './nav-items';

// How long the user has to hold the center Home button before we treat it
// as a long-press and route to the barcode scanner. 500ms is Apple's rule
// of thumb for "deliberate hold, not a slow tap."
const LONG_PRESS_MS = 500;

export function BottomNav() {
  const router = useRouter();
  const pathname = usePathname();
  const centerIndex = Math.floor(navItems.length / 2);

  return (
    <nav
      style={{ transform: 'translateZ(0)' }}
      className="fixed bottom-0 left-0 right-0 z-50 border-t border-gray-200 bg-white pb-safe dark:border-gray-700 dark:bg-gray-900 lg:hidden"
    >
      <div className="flex items-center justify-around px-2 pt-1.5 pb-1">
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
                onLongPress={() => router.push('/scan')}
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
  );
}

// The floating green center button. Normal tap navigates to its href
// (/dashboard). Hold for 500ms and we route to /scan instead, firing a
// medium haptic when the long-press commits so the user knows it
// registered.
//
// We swap pointer events (onPointerDown/Up/Cancel/Leave) over
// touch/click events because they handle mouse + touch + stylus
// uniformly and give us pointer capture semantics we need for
// "finger slid off while holding" cancellation. href prop kept so
// screen readers can still perceive it as a link destination.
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
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firedRef = useRef(false);

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    firedRef.current = false;
    // capture so pointer-up/cancel fires on us even if the finger drifts
    e.currentTarget.setPointerCapture(e.pointerId);
    timerRef.current = setTimeout(async () => {
      firedRef.current = true;
      timerRef.current = null;
      // Fire-and-forget haptic; ignore if plugin isn't available (web).
      try {
        const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
        void Haptics.impact({ style: ImpactStyle.Medium });
      } catch {}
      onLongPress();
    }, LONG_PRESS_MS);
  };

  const handlePointerUp = () => {
    const wasLongPress = firedRef.current;
    clearTimer();
    if (!wasLongPress) onTap();
  };

  const handlePointerCancel = () => {
    clearTimer();
    firedRef.current = false;
  };

  return (
    <button
      type="button"
      aria-label="Home (hold to scan barcode)"
      data-href={href}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      // Disable iOS's default context menu on long-press so our handler
      // owns the hold gesture outright.
      onContextMenu={(e) => e.preventDefault()}
      style={{ touchAction: 'manipulation', WebkitTouchCallout: 'none' }}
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
