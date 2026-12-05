'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { foodLogEntryName, type FoodLogEntry, type MealType } from '@macrotracker/shared';
import { apiFetch } from '@/lib/api-client';
import { LOG_QUERY_KEYS } from '@/lib/use-track-logger';
import { addDays, todayString } from '@/lib/utils';
import { Sheet } from '@/components/ui/Sheet';
import { MealChips } from '@/components/track/ContextChip';
import {
  MACRO_LABEL_COLOR,
  TRACK_ERROR,
  TRACK_FIELD,
  TRACK_LABEL,
  TRACK_LABEL_BASE,
  TRACK_PRIMARY,
} from '@/components/track/styles';

interface Form {
  logDate: string;
  servingQty: string;
  servingSizeG: string;
  mealType: MealType;
  /** Edit totals directly (always on for a quick add). */
  overrides: boolean;
  calories: string;
  protein: string;
  carbs: string;
  fat: string;
  fiber: string;
  sugar: string;
}

function toForm(entry: FoodLogEntry): Form {
  const r = (n: number) => String(Math.round(n));
  return {
    logDate: entry.logDate.slice(0, 10),
    servingQty: String(entry.servingQty),
    servingSizeG: String(entry.servingSizeG),
    mealType: entry.mealType,
    overrides: !entry.foodItemId,
    calories: r(entry.totalCalories),
    protein: r(entry.totalProteinG),
    carbs: r(entry.totalCarbsG),
    fat: r(entry.totalFatG),
    fiber: entry.totalFiberG != null ? r(entry.totalFiberG) : '',
    sugar: entry.totalSugarG != null ? r(entry.totalSugarG) : '',
  };
}

const num = (s: string) => {
  const n = parseFloat(s);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

/**
 * Edit a log entry: date, servings (or totals for a quick add), meal. Delete
 * lives here too so it works without swiping (desktop).
 */
export function EditEntrySheet({
  entry,
  onClose,
  onDelete,
}: {
  entry: FoodLogEntry | null;
  onClose: () => void;
  onDelete: (entry: FoodLogEntry) => void;
}) {
  // Keep the last entry so the sheet can animate closed with its content.
  const [shown, setShown] = useState<FoodLogEntry | null>(entry);
  const [form, setForm] = useState<Form | null>(entry ? toForm(entry) : null);
  useEffect(() => {
    if (entry) {
      setShown(entry);
      setForm(toForm(entry));
    }
  }, [entry]);

  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      apiFetch(`/food-log/${shown!.id}`, { method: 'PATCH', body: JSON.stringify(data) }),
    onSuccess: () => {
      for (const key of LOG_QUERY_KEYS) queryClient.invalidateQueries({ queryKey: [...key] });
      onClose();
    },
  });

  const isQuick = !shown?.foodItemId;
  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));

  function submit() {
    if (!form || !shown) return;
    const data: Record<string, unknown> = { logDate: form.logDate, mealType: form.mealType };
    if (!isQuick) {
      data.servingQty = num(form.servingQty) || 1;
      data.servingSizeG = num(form.servingSizeG) || 100;
    }
    if (form.overrides) {
      data.totalCalories = num(form.calories);
      data.totalProteinG = num(form.protein);
      data.totalCarbsG = num(form.carbs);
      data.totalFatG = num(form.fat);
      data.totalFiberG = form.fiber ? num(form.fiber) : null;
      data.totalSugarG = form.sugar ? num(form.sugar) : null;
    }
    save.mutate(data);
  }

  // Live preview of what the serving works out to (saved foods only).
  const fi = shown?.foodItem;
  const factor = form ? (num(form.servingSizeG) * num(form.servingQty)) / 100 : 0;

  return (
    <Sheet open={entry !== null} onClose={onClose} label="Edit entry">
      {shown && form && (
        <form
          className="space-y-4 pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div>
            <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">{foodLogEntryName(shown)}</h2>
            {fi?.brand && <p className="text-sm text-gray-500 dark:text-gray-400">{fi.brand}</p>}
          </div>

          {!isQuick && (
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className={TRACK_LABEL}>Servings</span>
                <input
                  className={TRACK_FIELD}
                  inputMode="decimal"
                  value={form.servingQty}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => set({ servingQty: e.target.value })}
                />
              </label>
              <label className="block">
                <span className={TRACK_LABEL}>Serving size (g)</span>
                <input
                  className={TRACK_FIELD}
                  inputMode="decimal"
                  value={form.servingSizeG}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => set({ servingSizeG: e.target.value })}
                />
              </label>
            </div>
          )}

          {!form.overrides && fi && (
            <p className="rounded-2xl bg-gray-100 px-3 py-2.5 text-sm dark:bg-gray-800">
              <span className="font-semibold">{Math.round(fi.caloriesPer100g * factor)} kcal</span>
              <span className="text-gray-500 dark:text-gray-400"> · </span>
              <span className="text-red-500">P {Math.round(fi.proteinPer100g * factor)}g</span>{' '}
              <span className="text-orange-500">C {Math.round(fi.carbsPer100g * factor)}g</span>{' '}
              <span className="text-blue-500">F {Math.round(fi.fatPer100g * factor)}g</span>
            </p>
          )}

          <div>
            <span className={TRACK_LABEL}>Meal</span>
            <MealChips value={form.mealType} onChange={(m) => set({ mealType: m })} />
          </div>

          <label className="block">
            <span className={TRACK_LABEL}>Date</span>
            <input
              type="date"
              className={`${TRACK_FIELD} appearance-none [-webkit-appearance:none] [&::-webkit-date-and-time-value]:text-left`}
              value={form.logDate}
              max={addDays(todayString(), 7)}
              onChange={(e) => e.target.value && set({ logDate: e.target.value })}
            />
          </label>

          {!isQuick && (
            <button
              type="button"
              onClick={() => set({ overrides: !form.overrides })}
              className="flex min-h-[44px] items-center text-sm font-semibold text-emerald-600 dark:text-emerald-400"
            >
              {form.overrides ? '− Use serving values' : '+ Edit totals directly'}
            </button>
          )}

          {form.overrides && (
            <div className="space-y-2">
              <label className="block">
                <span className={TRACK_LABEL}>Calories</span>
                <input className={TRACK_FIELD} inputMode="decimal" value={form.calories} onChange={(e) => set({ calories: e.target.value })} />
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['protein', 'Protein (g)', MACRO_LABEL_COLOR.protein],
                    ['carbs', 'Carbs (g)', MACRO_LABEL_COLOR.carbs],
                    ['fat', 'Fat (g)', MACRO_LABEL_COLOR.fat],
                  ] as const
                ).map(([k, label, color]) => (
                  <label key={k} className="block">
                    <span className={`${TRACK_LABEL_BASE} ${color}`}>{label}</span>
                    <input className={TRACK_FIELD} inputMode="decimal" value={form[k]} onChange={(e) => set({ [k]: e.target.value })} />
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className={TRACK_LABEL}>Fiber (g)</span>
                  <input className={TRACK_FIELD} inputMode="decimal" placeholder="optional" value={form.fiber} onChange={(e) => set({ fiber: e.target.value })} />
                </label>
                <label className="block">
                  <span className={TRACK_LABEL}>Sugar (g)</span>
                  <input className={TRACK_FIELD} inputMode="decimal" placeholder="optional" value={form.sugar} onChange={(e) => set({ sugar: e.target.value })} />
                </label>
              </div>
              {!isQuick && (
                <p className="text-xs text-gray-500 dark:text-gray-400">These totals are saved as typed.</p>
              )}
            </div>
          )}

          <button type="submit" disabled={save.isPending} className={TRACK_PRIMARY}>
            {save.isPending ? 'Saving…' : 'Save'}
          </button>
          <button
            type="button"
            onClick={() => {
              onDelete(shown);
              onClose();
            }}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-red-300 text-[15px] font-semibold text-red-600 dark:border-red-900 dark:text-red-400"
          >
            <Trash2 className="h-4 w-4" aria-hidden /> Delete
          </button>
          {save.isError && (
            <p role="alert" className={TRACK_ERROR}>
              {(save.error as Error)?.message || 'Could not save.'}
            </p>
          )}
        </form>
      )}
    </Sheet>
  );
}
