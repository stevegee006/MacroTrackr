'use client';

import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { writeNutritionSample } from '@/lib/healthkit';
import { parseDateLocal, todayString } from '@/lib/utils';
import { createUndoWindow, UNDO_MS } from '@/lib/undo-window';
import { useToast } from '@/providers/ToastProvider';
import { MEAL_TYPE_LABELS, type FoodItem, type FoodLogEntry, type MealType } from '@macrotracker/shared';

export interface LogTarget {
  date: string;
  meal: MealType;
}

interface Macros {
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/** Every query that shows log data or the Track lists. */
export const LOG_QUERY_KEYS = [
  ['food-log'],
  ['food-log-summary'],
  ['food-log-range'],
  ['track-recent'],
  ['track-frequent'],
  ['favorites'],
  ['streak'],
] as const;

/**
 * Logging from the Track sheet: save the entry, refresh totals, show
 * "{Food} added to {Meal}" with Undo. Undo deletes the entry. The Apple
 * Health write waits until the Undo window closes, because a Health sample
 * can't be taken back.
 */
export function useTrackLogger() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const refresh = useCallback(() => {
    for (const key of LOG_QUERY_KEYS) queryClient.invalidateQueries({ queryKey: [...key] });
  }, [queryClient]);

  const afterCreate = useCallback(
    (entry: FoodLogEntry, label: string, target: LogTarget, macros: Macros) => {
      refresh();
      const timestamp =
        target.date === todayString()
          ? new Date()
          : (() => {
              // Noon of the logged day, so back-dated entries land on the
              // right day in Health without midnight timezone edge cases.
              const d = parseDateLocal(target.date);
              d.setHours(12, 0, 0, 0);
              return d;
            })();
      const health = createUndoWindow(() => {
        void writeNutritionSample({ ...macros, timestamp });
      }, UNDO_MS);
      showToast({
        message: `${label} added to ${MEAL_TYPE_LABELS[target.meal]}`,
        actionLabel: 'Undo',
        durationMs: UNDO_MS,
        hold: health,
        onAction: () => {
          health.undo();
          void apiFetch(`/food-log/${entry.id}`, { method: 'DELETE' })
            .then(() => {
              refresh();
              showToast({ message: `Removed ${label}`, durationMs: 2500 });
            })
            .catch(() => showToast({ message: `Couldn't undo. Delete ${label} from the log.`, durationMs: 4000 }));
        },
      });
    },
    [refresh, showToast],
  );

  const logFood = useCallback(
    async (food: FoodItem, serving: { servingSizeG: number; servingQty: number }, target: LogTarget) => {
      const res = await apiFetch<{ data: FoodLogEntry }>('/food-log', {
        method: 'POST',
        body: JSON.stringify({
          foodItemId: food.id,
          logDate: target.date,
          mealType: target.meal,
          servingQty: serving.servingQty,
          servingSizeG: serving.servingSizeG,
        }),
      });
      const factor = (serving.servingSizeG * serving.servingQty) / 100;
      afterCreate(res.data, food.name, target, {
        energyKcal: food.caloriesPer100g * factor,
        proteinG: food.proteinPer100g * factor,
        carbsG: food.carbsPer100g * factor,
        fatG: food.fatPer100g * factor,
      });
      return res.data;
    },
    [afterCreate],
  );

  const logQuick = useCallback(
    async (
      quick: { name: string; calories: number; proteinG?: number; carbsG?: number; fatG?: number },
      target: LogTarget,
    ) => {
      const res = await apiFetch<{ data: FoodLogEntry }>('/food-log', {
        method: 'POST',
        body: JSON.stringify({ ...quick, logDate: target.date, mealType: target.meal }),
      });
      afterCreate(res.data, quick.name, target, {
        energyKcal: quick.calories,
        proteinG: quick.proteinG ?? 0,
        carbsG: quick.carbsG ?? 0,
        fatG: quick.fatG ?? 0,
      });
      return res.data;
    },
    [afterCreate],
  );

  return { logFood, logQuick };
}
