'use client';

import { Plus } from 'lucide-react';
import {
  MEAL_ORDER,
  MEAL_TYPE_LABELS,
  foodLogEntryName,
  nextMealAfter,
  type FoodLogEntry,
  type MealType,
} from '@macrotracker/shared';
import { SwipeToDelete } from './SwipeToDelete';

const MEAL_ACCENT: Record<MealType, string> = {
  BREAKFAST: 'bg-amber-500',
  LUNCH: 'bg-blue-500',
  DINNER: 'bg-purple-500',
  SNACK: 'bg-rose-400',
};

function servingLine(entry: FoodLogEntry): string {
  if (!entry.foodItemId) return 'Quick add';
  const grams = Math.round(entry.servingQty * entry.servingSizeG);
  return entry.servingQty === 1 ? `${grams}g` : `${entry.servingQty} × ${entry.servingSizeG}g`;
}

/**
 * The day's entries grouped by meal with kcal subtotals. Each entry shows
 * name, serving and kcal once; tap to edit, swipe left to delete. Ends with
 * a dashed "+ Add to {next meal}" row.
 */
export function MealGroups({
  entries,
  fallbackMeal,
  onEdit,
  onDelete,
  onAdd,
}: {
  entries: FoodLogEntry[];
  /** "+ Add to" meal when nothing is logged yet. */
  fallbackMeal: MealType;
  onEdit: (entry: FoodLogEntry) => void;
  onDelete: (entry: FoodLogEntry) => void;
  onAdd: (meal: MealType) => void;
}) {
  const groups = MEAL_ORDER.map((meal) => ({
    meal,
    items: entries.filter((e) => e.mealType === meal),
  })).filter((g) => g.items.length > 0);
  const next = nextMealAfter(
    groups.map((g) => g.meal),
    fallbackMeal,
  );

  return (
    <div className="space-y-4" data-tutorial="log-entries">
      {groups.map(({ meal, items }) => {
        const kcal = Math.round(items.reduce((s, e) => s + e.totalCalories, 0));
        return (
          <section key={meal} aria-label={`${MEAL_TYPE_LABELS[meal]}, ${kcal} kcal`}>
            <div className="mb-1.5 flex items-center justify-between px-1">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200">
                <span className={`h-2.5 w-2.5 rounded-full ${MEAL_ACCENT[meal]}`} aria-hidden />
                {MEAL_TYPE_LABELS[meal]}
              </h3>
              <span className="text-sm font-semibold tabular-nums text-gray-600 dark:text-gray-300">
                {kcal.toLocaleString('en-US')} kcal
              </span>
            </div>
            <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900">
              {items.map((entry) => (
                <li key={entry.id}>
                  <SwipeToDelete onDelete={() => onDelete(entry)}>
                    <button
                      type="button"
                      onClick={() => onEdit(entry)}
                      className="flex min-h-[56px] w-full items-center gap-3 bg-white px-4 py-2.5 text-left transition-colors hover:bg-gray-50 dark:bg-gray-900 dark:hover:bg-gray-800/60"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium text-gray-900 dark:text-gray-100">
                          {foodLogEntryName(entry)}
                        </span>
                        <span className="block text-sm text-gray-500 dark:text-gray-400">{servingLine(entry)}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-[15px] font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                          {Math.round(entry.totalCalories)}
                        </span>
                        <span className="block text-xs text-gray-500 dark:text-gray-400">kcal</span>
                      </span>
                    </button>
                  </SwipeToDelete>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <button
        type="button"
        onClick={() => onAdd(next)}
        className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-gray-300 text-[15px] font-semibold text-gray-600 transition-colors hover:border-emerald-500 hover:text-emerald-600 dark:border-gray-700 dark:text-gray-300 dark:hover:border-emerald-500 dark:hover:text-emerald-400"
      >
        <Plus className="h-5 w-5" aria-hidden />
        Add to {MEAL_TYPE_LABELS[next]}
      </button>
    </div>
  );
}
