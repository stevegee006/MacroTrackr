'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Spinner } from '@/components/ui/Spinner';
import { logRedirectTarget } from '@/lib/dates';

// The Log page merged into the Dashboard (UX redesign Phase 2). Old links,
// bookmarks and the PWA keep working: /log?date=YYYY-MM-DD goes to the same
// day on the Dashboard. Client-side because the iOS static export has no
// server redirects.
export default function LogRedirect() {
  return (
    <Suspense fallback={<Loading />}>
      <Redirect />
    </Suspense>
  );
}

function Redirect() {
  const router = useRouter();
  const date = useSearchParams().get('date');
  useEffect(() => {
    router.replace(logRedirectTarget(date));
  }, [router, date]);
  return <Loading />;
}

function Loading() {
  return (
    <div className="flex justify-center py-12">
      <Spinner />
    </div>
  );
}
