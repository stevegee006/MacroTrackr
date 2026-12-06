'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Spinner } from '@/components/ui/Spinner';

/**
 * Replaces the current route with `to`. For renamed pages: the iOS app is a
 * static export, where Next.js server redirects don't run.
 */
export function ClientRedirect({ to }: { to: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(to);
  }, [router, to]);
  return (
    <div className="flex justify-center py-12">
      <Spinner />
    </div>
  );
}
