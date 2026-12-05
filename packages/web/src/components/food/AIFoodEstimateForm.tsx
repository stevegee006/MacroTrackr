'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { Spinner } from '@/components/ui/Spinner';
import { Sparkles } from 'lucide-react';
import { TRACK_ERROR, TRACK_FIELD, TRACK_LABEL, TRACK_PRIMARY } from '@/components/track/styles';
import type { FoodItem } from '@macrotracker/shared';

interface AIFoodEstimateFormProps {
  onResult: (food: FoodItem) => void;
}

/** Track sheet → AI. The title and explanation come from MethodView. */
export function AIFoodEstimateForm({ onResult }: AIFoodEstimateFormProps) {
  const [description, setDescription] = useState('');
  const [weightG, setWeightG] = useState('');

  const estimateMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ data: FoodItem }>('/food/estimate', {
        method: 'POST',
        body: JSON.stringify({
          description,
          weightG: parseFloat(weightG),
        }),
        timeout: 150_000, // 2.5 min — AI processing on slow connections
      }),
    onSuccess: (res) => {
      onResult(res.data);
      setDescription('');
      setWeightG('');
    },
  });

  const isValid = description.trim().length > 0 && parseFloat(weightG) > 0;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (isValid && !estimateMutation.isPending) estimateMutation.mutate();
      }}
    >
      <label className="block">
        <span className={TRACK_LABEL}>What is it?</span>
        <input
          className={TRACK_FIELD}
          placeholder="e.g. grilled chicken breast, banana"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>

      <label className="block">
        <span className={TRACK_LABEL}>Weight (g)</span>
        <input
          className={TRACK_FIELD}
          inputMode="decimal"
          placeholder="e.g. 200"
          value={weightG}
          onChange={(e) => setWeightG(e.target.value)}
        />
      </label>

      {estimateMutation.isPending ? (
        <div className="flex h-14 items-center justify-center gap-2">
          <Spinner />
          <span className="text-sm text-gray-500 dark:text-gray-400">Estimating with AI…</span>
        </div>
      ) : (
        <button type="submit" disabled={!isValid} className={TRACK_PRIMARY}>
          <Sparkles className="h-5 w-5" aria-hidden />
          Estimate macros
        </button>
      )}

      {estimateMutation.isError && (
        <p role="alert" className={TRACK_ERROR}>
          {(estimateMutation.error as any)?.message || 'Could not estimate. Try a more specific description.'}
        </p>
      )}
    </form>
  );
}
