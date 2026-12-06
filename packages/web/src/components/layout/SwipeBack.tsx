'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { isNativeApp } from '@/lib/server';

// iOS-style back for sub-pages (Settings → Profile, Admin → Settings): drag
// from the left edge and the page follows the finger; release past a third
// of the width, or flick, to go to the parent. Only in the iPhone app and
// home-screen web apps: browsers already have their own edge-swipe back.

const EDGE_PX = 24;
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

// The page shown before this one, so a swipe back to it pops history
// instead of stacking another entry.
let previousPath: string | null = null;
let currentPath: string | null = null;

/** Call once in the layout: records in-app navigation for SwipeBack. */
export function useTrackPreviousPath() {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname !== currentPath) {
      previousPath = currentPath;
      currentPath = pathname;
    }
  }, [pathname]);
}

function gestureEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  return isNativeApp() || window.matchMedia('(display-mode: standalone)').matches;
}

export function SwipeBack({ to, children }: { to: string; children: ReactNode }) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !gestureEnabled()) return;

    let start: { x: number; y: number; t: number } | null = null;
    let dragging = false;
    let dx = 0;
    // Recent moves, for the release velocity.
    let samples: { x: number; t: number }[] = [];

    const set = (x: number, ms = 0) => {
      el.style.transition = ms ? `transform ${ms}ms ${EASE}` : 'none';
      el.style.transform = x ? `translate3d(${x}px,0,0)` : '';
      el.style.boxShadow = x ? '-8px 0 24px rgba(0,0,0,0.25)' : '';
    };

    const goBack = () => {
      if (previousPath === to) router.back();
      else router.replace(to);
    };

    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (e.touches.length !== 1 || t.clientX > EDGE_PX) return;
      // Leave open sheets and dialogs alone.
      if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return;
      start = { x: t.clientX, y: t.clientY, t: e.timeStamp };
      dragging = false;
      dx = 0;
      samples = [];
    };

    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const t = e.touches[0];
      const mx = t.clientX - start.x;
      const my = t.clientY - start.y;
      if (!dragging) {
        if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) {
          start = null; // a scroll, not a swipe
          return;
        }
        if (mx < 10) return;
        dragging = true;
      }
      e.preventDefault();
      dx = Math.max(0, mx);
      samples.push({ x: dx, t: e.timeStamp });
      samples = samples.filter((p) => e.timeStamp - p.t <= 100);
      set(dx);
    };

    const onEnd = (e: TouchEvent) => {
      if (!start) return;
      const first = samples[0];
      const velocity = first && e.timeStamp - first.t > 0 ? (dx - first.x) / (e.timeStamp - first.t) : 0;
      start = null;
      if (!dragging) return;
      dragging = false;
      const width = window.innerWidth;
      if (dx > width / 3 || (velocity > 0.5 && dx > 40)) {
        set(width, 220);
        window.setTimeout(goBack, 200);
      } else {
        set(0, 260);
      }
    };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onEnd);
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
      set(0);
    };
  }, [router, to]);

  return (
    <div ref={ref}>
      {children}
    </div>
  );
}

/** "‹ Profile" above a sub-page title. */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      onClick={(e) => {
        if (previousPath === href) {
          e.preventDefault();
          window.history.back();
        }
      }}
      className="-ml-2 inline-flex min-h-[44px] items-center gap-0.5 pr-2 text-[15px] font-medium text-emerald-700 dark:text-emerald-400"
    >
      <ChevronLeft className="h-5 w-5" aria-hidden />
      {label}
    </Link>
  );
}
