'use client';

import { useAuth } from '@/providers/AuthProvider';
import { useRouter, usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { BottomNav } from '@/components/layout/BottomNav';
import { Spinner } from '@/components/ui/Spinner';
import { TutorialOverlay } from '@/components/tutorial/TutorialOverlay';
import { useTutorial } from '@/hooks/useTutorial';
import { ToastProvider } from '@/providers/ToastProvider';
import { TrackProvider } from '@/components/track/TrackProvider';
import { Celebrations } from '@/components/celebrations/Celebrations';
import { useHealthBodySync } from '@/hooks/useHealthKit';
import { currentServerHost, isNativeApp } from '@/lib/server';
import { useTrackPreviousPath } from '@/components/layout/SwipeBack';
import { rememberNext } from '@/lib/next-path';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading, connectionError, retrySession, switchServer } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const tutorial = useTutorial();
  useTrackPreviousPath();

  useEffect(() => {
    // A connection error keeps the stored session: show Retry, not login.
    if (!isLoading && !user && !connectionError) {
      // Come back here after signing in (an assistant's /authorize sign-in).
      if (window.location.pathname.startsWith('/authorize')) rememberNext(window.location.pathname + window.location.search);
      router.replace('/login');
    }
  }, [user, isLoading, connectionError, router]);

  // Retry by itself when the device comes back online.
  useEffect(() => {
    if (!connectionError || user) return;
    const onOnline = () => void retrySession();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [connectionError, user, retrySession]);

  // Scroll to top on route change to prevent stale scroll position.
  // WKWebView can open a page with a non-zero contentOffset after its own
  // viewport-fit=cover layout pass, which hides the top of the page behind
  // what looks like empty safe-area space. Reset via document.documentElement
  // (which iOS honors even when window.scrollTo races) and repeat after a
  // frame + a short timeout so the final layout sticks at 0.
  useEffect(() => {
    const reset = () => {
      try {
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
      } catch {}
      window.scrollTo(0, 0);
    };
    reset();
    const raf = requestAnimationFrame(reset);
    const t = setTimeout(reset, 50);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [pathname]);

  if (isLoading) {
    // Transparent overlay with no pointer events: Next.js App Router on
    // Capacitor's static export has been observed keeping the loading UI
    // mounted beside the ready content. A solid bg would paint a full-
    // screen curtain over the destination page's content; a transparent
    // overlay means a stale mount only contributes a small spinner ring.
    return (
      <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
        <Spinner />
      </div>
    );
  }

  if (!user && connectionError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-8 text-center">
        <p className="text-lg font-semibold">Can&apos;t reach the server</p>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          You&apos;re still signed in. Check your connection and try again.
        </p>
        {isNativeApp() && currentServerHost() && (
          <p className="text-sm text-gray-500 dark:text-gray-400">Server: {currentServerHost()}</p>
        )}
        <button
          type="button"
          onClick={() => void retrySession()}
          className="min-h-[48px] rounded-2xl bg-emerald-500 px-6 text-[15px] font-bold text-gray-950 active:scale-95"
        >
          Try again
        </button>
        {isNativeApp() && (
          <button
            type="button"
            onClick={() => void switchServer()}
            className="min-h-[44px] px-4 text-sm font-semibold text-emerald-600 dark:text-emerald-400"
          >
            Use another server
          </button>
        )}
      </div>
    );
  }

  if (!user) return null;

  return (
    <ToastProvider>
    <TrackProvider>
    <HealthBodyAutoSync />
    <Celebrations />
    <div className="min-h-screen">
      <div>
        {/*
          Bottom padding clears the fixed BottomNav: its full height (--nav-h,
          which includes the home-indicator padding) plus 1.5rem for the Track
          circle rising above the bar and a little breathing room.
        */}
        <main className="mx-auto max-w-[640px] px-4 pt-safe lg:pt-6 pb-[calc(var(--nav-h)+1.5rem)]">{children}</main>
      </div>
      <BottomNav />
      <TutorialOverlay {...tutorial} />
    </div>
    </TrackProvider>
    </ToastProvider>
  );
}

/** Imports body data from Apple Health on app open (iOS, at most every 6 h). */
function HealthBodyAutoSync() {
  useHealthBodySync({ auto: true });
  return null;
}
