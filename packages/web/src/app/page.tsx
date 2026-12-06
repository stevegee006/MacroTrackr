'use client';

import { useAuth } from '@/providers/AuthProvider';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';

/** A same-app path to go back to, or null. */
function safePath(p: string | null): string | null {
  return p && p.startsWith('/') && !p.startsWith('//') && p !== '/' ? p : null;
}

export default function Home() {
  const { user, isLoading, connectionError } = useAuth();
  const router = useRouter();
  const resumeTo = useRef<string | null>(null);
  const misplaced = useRef(false);

  // The iOS app's file server (Capacitor's Router) answers every path with
  // no file extension with this page's HTML. So a full load anywhere but `/`
  // (the resume reload in app-lifecycle.ts, or Capacitor reloading after iOS
  // killed the web view) renders this page while the router believes it is
  // already at /dashboard/ or wherever; the redirect below then goes nowhere
  // and the screen stays black. Reload at `/` instead, remembering the page.
  useEffect(() => {
    const { pathname, search } = window.location;
    if (pathname !== '/' && pathname !== '') {
      misplaced.current = true;
      window.location.replace(`/?resume=${encodeURIComponent(pathname + search)}`);
      return;
    }
    resumeTo.current = safePath(new URLSearchParams(search).get('resume'));
  }, []);

  useEffect(() => {
    if (isLoading || misplaced.current) return;
    const signedIn = user || connectionError;
    router.replace(signedIn ? (resumeTo.current ?? '/dashboard') : '/login');
    resumeTo.current = null;
  }, [user, isLoading, router]);

  // This page is a redirect-only shell. On the web it transitions in a
  // split-second; on native iOS the Capacitor splash screen covers the
  // launch, so a loading spinner here would just end up pinned behind every
  // subsequent page under the static export (which keeps this component
  // mounted after router.replace). Render nothing — ever.
  return null;
}
