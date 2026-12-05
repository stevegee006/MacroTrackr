'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Spinner } from '@/components/ui/Spinner';
import { TrackContent, type TrackStartView } from '@/components/track/TrackContent';
import { useDefaultMeal } from '@/components/track/TrackProvider';
import { todayString } from '@/lib/utils';

// /scan is the full-page fallback for the Track sheet: same content, so old
// links, PWA shortcuts and the iOS home-screen "Scan Barcode" shortcut
// (/scan?tab=barcode) keep working. Accepts ?tab=, ?date=, ?foodId=.

export default function ScanPage() {
  // useSearchParams requires a Suspense boundary for static export (NEXT_MOBILE=1)
  return (
    <Suspense fallback={<div className="flex justify-center py-12"><Spinner /></div>}>
      <KeyedScanPage />
    </Suspense>
  );
}

// The page reads its query only into initial state. When something routes
// here while /scan is already mounted (home-screen shortcut on resume), Next
// keeps the component and the new tab would be ignored. Keying on the query
// string remounts it. Callers add a `go=<timestamp>` nonce so a repeat of
// the same URL also remounts and re-opens the camera.
function KeyedScanPage() {
  const searchParams = useSearchParams();
  return <ScanPageInner key={searchParams.toString()} />;
}

const TAB_TO_VIEW: Record<string, TrackStartView> = {
  search: 'home',
  barcode: 'barcode',
  label: 'label',
  manual: 'manual',
  estimate: 'ai',
  ai: 'ai',
  quick: 'quick',
};

function ScanPageInner() {
  const searchParams = useSearchParams();
  const defaultMeal = useDefaultMeal();
  const date = searchParams.get('date');
  const validDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayString();

  return (
    <TrackContent
      initialDate={validDate}
      initialMeal={defaultMeal()}
      initialView={TAB_TO_VIEW[searchParams.get('tab') ?? ''] ?? 'home'}
      initialFoodId={searchParams.get('foodId')}
    >
      {(header, body) => (
        <div className="pt-4">
          {header}
          {body}
        </div>
      )}
    </TrackContent>
  );
}
