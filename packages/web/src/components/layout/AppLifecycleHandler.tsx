'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { installAppLifecycleHandlers } from '@/lib/app-lifecycle';

// Mounts the native lifecycle listeners once, at the root layout level,
// so they run regardless of which route is active. Renders nothing.
//
// - Reacts to home-screen quick actions by routing to /scan
// - Hard-reloads the webview on resume after a long background period to
//   recover from iOS killing the web content process
export function AppLifecycleHandler() {
  const router = useRouter();

  useEffect(() => {
    const cleanup = installAppLifecycleHandlers((path) => {
      router.push(path);
    });
    return cleanup;
  }, [router]);

  return null;
}
