'use client';

import { Calendar, ChevronDown } from 'lucide-react';
import { MEAL_ORDER, MEAL_TYPE_LABELS, type MealType } from '@macrotracker/shared';
import { addDays, parseDateLocal, todayString } from '@/lib/utils';

export function dayLabel(date: string): string {
  const today = todayString();
  if (date === today) return 'Today';
  if (date === addDays(today, -1)) return 'Yesterday';
  if (date === addDays(today, 1)) return 'Tomorrow';
  return parseDateLocal(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/** "{Date} · {Meal}" button; tapping it opens the picker below the header. */
export function ContextChip({
  date,
  meal,
  open,
  onToggle,
}: {
  date: string;
  meal: MealType;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={`Logging to ${dayLabel(date)}, ${MEAL_TYPE_LABELS[meal]}. Change`}
      className="flex min-h-[44px] items-center gap-2 rounded-full border border-gray-300 bg-white px-3.5 text-sm font-semibold text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
    >
      <Calendar className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden />
      {dayLabel(date)} · {MEAL_TYPE_LABELS[meal]}
      <ChevronDown className={`h-4 w-4 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
    </button>
  );
}

export function MealChips({ value, onChange }: { value: MealType; onChange: (m: MealType) => void }) {
  return (
    <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Meal">
      {MEAL_ORDER.map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={value === m}
          onClick={() => onChange(m)}
          className={`min-h-[44px] rounded-full px-2 text-sm font-semibold transition-colors ${
            value === m
              ? 'bg-emerald-500 text-gray-950'
              : 'bg-gray-200 text-gray-800 hover:bg-gray-300 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700'
          }`}
        >
          {MEAL_TYPE_LABELS[m]}
        </button>
      ))}
    </div>
  );
}

/** Date + meal picker shown under the header when the chip is open. */
export function ContextPicker({
  date,
  meal,
  onDate,
  onMeal,
}: {
  date: string;
  meal: MealType;
  onDate: (d: string) => void;
  onMeal: (m: MealType) => void;
}) {
  const today = todayString();
  const quick = [
    { label: 'Yesterday', value: addDays(today, -1) },
    { label: 'Today', value: today },
  ];
  return (
    <div className="mt-3 space-y-3 rounded-2xl border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
      <div className="flex items-center gap-2">
        {quick.map((q) => (
          <button
            key={q.label}
            type="button"
            onClick={() => onDate(q.value)}
            className={`min-h-[44px] rounded-full px-3 text-sm font-semibold ${
              date === q.value
                ? 'bg-emerald-500 text-gray-950'
                : 'bg-gray-200 text-gray-800 dark:bg-gray-800 dark:text-gray-100'
            }`}
          >
            {q.label}
          </button>
        ))}
        <input
          type="date"
          aria-label="Log date"
          value={date}
          max={addDays(today, 7)}
          onChange={(e) => e.target.value && onDate(e.target.value)}
          className="ml-auto min-h-[44px] rounded-lg border border-gray-300 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 appearance-none [-webkit-appearance:none]"
        />
      </div>
      <MealChips value={meal} onChange={onMeal} />
    </div>
  );
}
