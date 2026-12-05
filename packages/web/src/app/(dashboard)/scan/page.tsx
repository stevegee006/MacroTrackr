'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { BarcodeScanner } from '@/components/scanner/BarcodeScanner';
import { LabelScanner } from '@/components/scanner/LabelScanner';
import { ManualFoodForm } from '@/components/food/ManualFoodForm';
import { AIFoodEstimateForm } from '@/components/food/AIFoodEstimateForm';
import { FoodSearchForm } from '@/components/food/FoodSearchForm';
import { NutritionLabel } from '@/components/food/NutritionLabel';
import { AddToLogForm } from '@/components/food/AddToLogForm';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { CheckCircle } from 'lucide-react';
import type { FoodItem } from '@macrotracker/shared';

type InputMethod = 'search' | 'barcode' | 'label' | 'manual' | 'estimate';

const TABS: { key: InputMethod; label: string }[] = [
  { key: 'search', label: 'Search' },
  { key: 'barcode', label: 'Barcode' },
  { key: 'label', label: 'Label' },
  { key: 'manual', label: 'Manual' },
  { key: 'estimate', label: 'AI Estimate' },
];

export default function ScanPage() {
  // useSearchParams requires a Suspense boundary for static export (NEXT_MOBILE=1)
  return (
    <Suspense fallback={<div className="flex justify-center py-12"><Spinner /></div>}>
      <KeyedScanPage />
    </Suspense>
  );
}

// ScanPageInner reads ?tab= only into initial state. When something routes
// here while /scan is already mounted (home-screen shortcut on resume, the
// quick-action sheet opened from this page), Next keeps the component and
// the new tab would be ignored. Keying on the query string remounts it.
// Callers add a `go=<timestamp>` nonce so a repeat of the same URL also
// remounts and re-opens the camera.
function KeyedScanPage() {
  const searchParams = useSearchParams();
  return <ScanPageInner key={searchParams.toString()} />;
}

function ScanPageInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const dateParam = searchParams.get('date') ?? undefined;
  const foodIdParam = searchParams.get('foodId');
  // Tab defaults from ?tab= so the quick-action sheet and home-screen
  // shortcut can land the user directly on Barcode or Label. Only accept
  // values we know so a stray query param can't break the UI.
  const tabParam = searchParams.get('tab');
  const initialMethod: InputMethod =
    tabParam === 'barcode' || tabParam === 'label' || tabParam === 'manual' || tabParam === 'estimate'
      ? tabParam
      : 'search';
  const [method, setMethod] = useState<InputMethod>(initialMethod);
  // The initial landing method — if the user was routed here with
  // ?tab=barcode they expect the camera to pop open immediately. We only
  // auto-start on the first mount: switching tabs via the row shouldn't
  // auto-start the camera again.
  const [autoStartCamera] = useState(initialMethod === 'barcode');
  const [scannedFood, setScannedFood] = useState<FoodItem | null>(null);
  const [added, setAdded] = useState(false);

  // Pre-populate from foodId query param (quick-add from dashboard)
  const { data: prefetchedFood } = useQuery({
    queryKey: ['food', foodIdParam],
    queryFn: () => apiFetch<{ data: FoodItem }>(`/food/${foodIdParam}`),
    enabled: !!foodIdParam && !scannedFood,
  });

  useEffect(() => {
    if (prefetchedFood?.data && !scannedFood) {
      setScannedFood(prefetchedFood.data);
    }
  }, [prefetchedFood, scannedFood]);

  const lookup = useMutation({
    mutationFn: (barcode: string) =>
      apiFetch<{ data: FoodItem }>(`/food/barcode/${barcode}`),
    onSuccess: (res) => {
      setScannedFood(res.data);
      setAdded(false);
    },
  });

  function handleScan(barcode: string) {
    lookup.mutate(barcode);
  }

  function handleFoodResult(food: FoodItem) {
    setScannedFood(food);
    setAdded(false);
  }

  function resetState() {
    setScannedFood(null);
    setAdded(false);
  }

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold">Add Food</h1>

      {/* Tab selector */}
      <div className="flex rounded-lg bg-gray-100 dark:bg-gray-800 p-1" data-tutorial="scan-tab-selector">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => { setMethod(tab.key); resetState(); }}
            className={`flex-1 rounded-md py-2 text-xs font-medium transition-colors ${
              method === tab.key
                ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 shadow-sm'
                : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {method === 'search' && !scannedFood && (
        <div data-tutorial="scan-search-area">
          <FoodSearchForm onResult={handleFoodResult} />
        </div>
      )}

      {method === 'barcode' && !scannedFood && (
        <BarcodeScanner onScan={handleScan} autoStart={autoStartCamera} />
      )}

      {method === 'label' && !scannedFood && (
        <LabelScanner onResult={handleFoodResult} />
      )}

      {method === 'manual' && !scannedFood && (
        <ManualFoodForm onResult={handleFoodResult} />
      )}

      {method === 'estimate' && !scannedFood && (
        <AIFoodEstimateForm onResult={handleFoodResult} />
      )}

      {/* Loading state (barcode lookup) */}
      {lookup.isPending && (
        <div className="flex justify-center py-4">
          <Spinner />
        </div>
      )}

      {lookup.isError && (
        <Card className="bg-red-50 dark:bg-red-950 text-red-700">
          <p className="text-sm">
            {(lookup.error as any)?.message || 'Product not found. Try a different barcode.'}
          </p>
        </Card>
      )}

      {/* Result area — shown for all input methods */}
      {scannedFood && !added && (
        <div className="lg:grid lg:grid-cols-2 lg:gap-6 space-y-4 lg:space-y-0">
          <div className="space-y-4">
            <NutritionLabel food={scannedFood} onUpdated={(updated) => setScannedFood(updated)} />

            {/* Allow label rescan for barcode/label methods */}
            {(method === 'barcode' || method === 'label') && (
              <LabelScanner
                existingFoodId={scannedFood.id}
                onResult={(updated) => setScannedFood(updated)}
              />
            )}
          </div>

          <div>
            <AddToLogForm food={scannedFood} logDate={dateParam} onSuccess={() => setAdded(true)} />
          </div>
        </div>
      )}

      {/* Success dialog */}
      {added && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4" onClick={() => setAdded(false)}>
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-gray-800 p-6 shadow-xl text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <CheckCircle className="h-12 w-12 text-emerald-500 mx-auto" />
            <p className="text-lg font-semibold text-gray-900 dark:text-gray-100">Added to your food log!</p>
            <div className="flex flex-col gap-2">
              <Button
                onClick={() => {
                  setScannedFood(null);
                  setAdded(false);
                }}
                className="w-full"
              >
                Add another
              </Button>
              <button
                onClick={() => router.push('/log')}
                className="text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
              >
                Go to Food Log
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
