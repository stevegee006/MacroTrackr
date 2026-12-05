import type { MealType } from '../types/food-log.js';

/**
 * Meal windows by local time of day, in minutes after midnight. One source of
 * truth for the Track sheet's default meal, the add form, and
 * GET /food-log/frequent. Before 10:30 is breakfast, 10:30 to 15:00 lunch,
 * 15:00 to 17:00 snack, 17:00 onwards dinner.
 */
export const MEAL_WINDOWS: { meal: MealType; startsAt: number }[] = [
  { meal: 'BREAKFAST', startsAt: 0 },
  { meal: 'LUNCH', startsAt: 10 * 60 + 30 },
  { meal: 'SNACK', startsAt: 15 * 60 },
  { meal: 'DINNER', startsAt: 17 * 60 },
];

/** Minutes after local midnight for `date`, in `timeZone` if given and valid. */
export function minutesInZone(date: Date, timeZone?: string | null): number {
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        hour: 'numeric',
        minute: 'numeric',
        hourCycle: 'h23',
      }).formatToParts(date);
      const hour = Number(parts.find((p) => p.type === 'hour')?.value);
      const minute = Number(parts.find((p) => p.type === 'minute')?.value);
      if (Number.isFinite(hour) && Number.isFinite(minute)) return (hour % 24) * 60 + minute;
    } catch {
      // Unknown timezone string: fall back to the device's local time.
    }
  }
  return date.getHours() * 60 + date.getMinutes();
}

/** The meal a new entry should default to at `date` (default: now). */
export function defaultMealForTime(date: Date = new Date(), timeZone?: string | null): MealType {
  const minutes = minutesInZone(date, timeZone);
  let meal: MealType = 'BREAKFAST';
  for (const w of MEAL_WINDOWS) if (minutes >= w.startsAt) meal = w.meal;
  return meal;
}

/** Order meals appear in through the day (for "next meal" and grouping). */
export const MEAL_ORDER: MealType[] = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'];
