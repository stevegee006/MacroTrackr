'use client';

import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import {
  ADHERENCE_LABELS,
  adherenceBucket,
  adherencePercent,
  type AdherenceBucket,
  type DayTotals,
} from '@macrotracker/shared';
import { shortDate } from '@/lib/dates';
import { parseDateLocal, todayString } from '@/lib/utils';

/**
 * Per-day totals and targets for `from`..`to`, keyed by date. Uses the
 * 'food-log-range' key so logging from the Track sheet refreshes it.
 */
export function useDayTotals(from: string, to: string) {
  const query = useQuery({
    queryKey: ['food-log-range', from, to],
    queryFn: () => apiFetch<{ data: DayTotals[] }>(`/food-log/range?from=${from}&to=${to}`),
    placeholderData: (prev) => prev,
  });
  const byDate = new Map<string, DayTotals>();
  for (const d of query.data?.data ?? []) byDate.set(d.date.slice(0, 10), d);
  return { byDate, isLoading: query.isLoading };
}

/**
 * The bucket to show for a day. Today is still in progress, so being under
 * or close isn't a result yet: it shows no colour until it is on target or
 * over.
 */
export function dayBucket(day: DayTotals | undefined, date?: string): AdherenceBucket {
  if (!day) return 'none';
  const bucket = adherenceBucket(day.totals.calories, day.targets.calories, day.entries);
  if (date === todayString() && (bucket === 'under' || bucket === 'close')) return 'none';
  return bucket;
}

/** Screen-reader label for a day cell: "Thu, Dec 4, close, 85%". */
export function dayAriaLabel(date: string, day: DayTotals | undefined): string {
  const weekday = parseDateLocal(date).toLocaleDateString('en-US', { weekday: 'short' });
  const bucket = dayBucket(day, date);
  const status =
    day && day.entries > 0 && bucket === 'none' ? 'in progress' : ADHERENCE_LABELS[bucket].toLowerCase();
  const base = `${weekday}, ${shortDate(date)}, ${status}`;
  return day && day.entries > 0 ? `${base}, ${adherencePercent(day.totals.calories, day.targets.calories)}%` : base;
}
