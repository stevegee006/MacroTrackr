'use client';

import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { Spinner } from '@/components/ui/Spinner';
import { Camera, ImagePlus, X } from 'lucide-react';
import { compressImage } from '@/lib/image-utils';
import { TRACK_ERROR, TRACK_PRIMARY, TRACK_TILE } from '@/components/track/styles';
import type { FoodItem } from '@macrotracker/shared';

interface LabelScannerProps {
  onResult: (food: FoodItem) => void;
  existingFoodId?: string;
}

export function LabelScanner({ onResult, existingFoodId }: LabelScannerProps) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);

  const scanMutation = useMutation({
    mutationFn: (image: string) => {
      const url = existingFoodId
        ? `/food/${existingFoodId}/scan-label`
        : '/food/scan-label';
      return apiFetch<{ data: FoodItem }>(url, {
        method: 'POST',
        body: JSON.stringify({ image }),
        timeout: 150_000, // 2.5 min — AI vision + slow mobile upload
      });
    },
    onSuccess: (res) => {
      onResult(res.data);
      clearPhoto();
    },
  });

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    // Show preview
    const previewUrl = URL.createObjectURL(file);
    setPreview(previewUrl);

    // Compress and convert to base64 (reduces 10MB+ phone photos to ~150-400KB)
    try {
      const compressed = await compressImage(file, 1200, 0.6);
      setImageBase64(compressed);
    } catch {
      setPreview(null);
    }

    // Reset input so same file can be re-selected
    e.target.value = '';
  }

  function clearPhoto() {
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    setImageBase64(null);
  }

  const extractLabel = existingFoodId ? 'Update from label' : 'Read label';

  if (preview && imageBase64) {
    return (
      <div className="space-y-3">
        <div className="relative">
          <img
            src={preview}
            alt="Nutrition label"
            className="max-h-64 w-full rounded-2xl border border-gray-200 bg-white object-contain dark:border-gray-700 dark:bg-gray-900"
          />
          <button
            type="button"
            onClick={clearPhoto}
            aria-label="Remove photo"
            disabled={scanMutation.isPending}
            className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {scanMutation.isPending ? (
          <div className="flex h-14 items-center justify-center gap-2">
            <Spinner />
            <span className="text-sm text-gray-500 dark:text-gray-400">Reading the label with AI…</span>
          </div>
        ) : (
          <button type="button" onClick={() => scanMutation.mutate(imageBase64)} className={TRACK_PRIMARY}>
            {extractLabel}
          </button>
        )}

        {scanMutation.isError && (
          <p role="alert" className={TRACK_ERROR}>
            {(scanMutation.error as any)?.message || 'Could not read the label. Try a clearer photo.'}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
      />
      <input
        ref={libraryRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />
      <button type="button" onClick={() => cameraRef.current?.click()} className={TRACK_TILE}>
        <Camera className="h-6 w-6 text-purple-500" aria-hidden />
        Take photo
      </button>
      <button type="button" onClick={() => libraryRef.current?.click()} className={TRACK_TILE}>
        <ImagePlus className="h-6 w-6 text-purple-500" aria-hidden />
        Choose photo
      </button>
    </div>
  );
}
