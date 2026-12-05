import { adherenceBucket, type AdherenceBucket, type DayTotals, type MacroTotals } from '@macrotracker/shared';
import { addDays } from './utils';
import { shortDate, weekStart } from './dates';

// Trends: 7D shows one point per day; 30D and 90D show weekly averages.
// A point's totals are the average over the days that were logged (a
// skipped day doesn't drag the average down), compared with the average
// target of those days.

export type TrendRange = 7 | 30 | 90;
export const TREND_RANGES: TrendRange[] = [7, 30, 90];

export interface TrendPoint {
  key: string;
  /** Axis label: weekday for days, "Nov 23" (week start) for weeks. */
  label: string;
  from: string;
  to: string;
  /** Average per logged day, or null when nothing was logged. */
  totals: MacroTotals | null;
  targets: MacroTotals;
  loggedDays: number;
  /** Today, or the week containing today: shown muted as "in progress". */
  inProgress: boolean;
  bucket: AdherenceBucket;
}

const ZERO: MacroTotals = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, sugarG: 0 };
const KEYS = Object.keys(ZERO) as (keyof MacroTotals)[];

/** First day shown: 6 days back for 7D, else the Sunday starting the range. */
export function rangeStart(range: TrendRange, today: string): string {
  return range === 7 ? addDays(today, -6) : weekStart(addDays(today, -(range - 1)));
}

function average(list: MacroTotals[]): MacroTotals {
  const out = { ...ZERO };
  if (list.length === 0) return out;
  for (const t of list) for (const k of KEYS) out[k] += t[k] ?? 0;
  for (const k of KEYS) out[k] = Math.round(out[k] / list.length);
  return out;
}

function point(
  key: string,
  label: string,
  dates: string[],
  byDate: Map<string, DayTotals>,
  fallback: MacroTotals,
  today: string,
): TrendPoint {
  const logged = dates.map((d) => byDate.get(d)).filter((d): d is DayTotals => !!d && d.entries > 0);
  const totals = logged.length ? average(logged.map((d) => d.totals)) : null;
  const targets = logged.length ? average(logged.map((d) => d.targets)) : fallback;
  return {
    key,
    label,
    from: dates[0],
    to: dates[dates.length - 1],
    totals,
    targets,
    loggedDays: logged.length,
    inProgress: dates.includes(today),
    bucket: totals ? adherenceBucket(totals.calories, targets.calories, logged.length) : 'none',
  };
}

/** Every date from `from` to `to`, inclusive. */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Points for the range ending today (days for 7D, weeks otherwise). */
export function trendPoints(
  range: TrendRange,
  today: string,
  byDate: Map<string, DayTotals>,
  fallback: MacroTotals,
): TrendPoint[] {
  const from = rangeStart(range, today);
  const dates = datesBetween(from, today);
  if (range === 7) {
    return dates.map((d) =>
      point(d, new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' }), [d], byDate, fallback, today),
    );
  }
  const weeks: TrendPoint[] = [];
  for (let i = 0; i < dates.length; i += 7) {
    const week = dates.slice(i, i + 7);
    weeks.push(point(week[0], shortDate(week[0]), week, byDate, fallback, today));
  }
  return weeks;
}

/** Fixed y-axis top: 120% of the target, or the largest value if higher, rounded up. */
export function chartMax(values: number[], target: number): number {
  const top = Math.max(target * 1.2, ...values, 1);
  const step = top > 2000 ? 500 : top > 500 ? 100 : top > 100 ? 25 : 5;
  return Math.ceil(top / step) * step;
}

/** Within 10% of the target (either side). */
export function macroHit(eaten: number, target: number): boolean {
  return target > 0 && Math.abs(eaten / target - 1) <= 0.1 + 1e-9;
}

export type MacroStatus = 'hit' | 'over' | 'close' | 'under';

/**
 * Macro grid cell, coloured like the calorie chart: within 10% is on
 * target, more than 10% over is over, 80% up to 90% is close, below 80% is
 * under.
 */
export function macroStatus(eaten: number, target: number): MacroStatus {
  if (macroHit(eaten, target)) return 'hit';
  if (target <= 0 || eaten > target) return 'over';
  return eaten / target >= 0.8 - 1e-9 ? 'close' : 'under';
}

export interface TrendSummary {
  avgCalories: number | null;
  avgProtein: number | null;
  calorieTarget: number;
  proteinTarget: number;
  daysLogged: number;
  totalDays: number;
}

/** Averages over the logged days of the whole range (daily, not weekly). */
export function trendSummary(
  range: TrendRange,
  today: string,
  byDate: Map<string, DayTotals>,
  fallback: MacroTotals,
): TrendSummary {
  const dates = datesBetween(addDays(today, -(range - 1)), today);
  const logged = dates.map((d) => byDate.get(d)).filter((d): d is DayTotals => !!d && d.entries > 0);
  const totals = average(logged.map((d) => d.totals));
  const targets = logged.length ? average(logged.map((d) => d.targets)) : fallback;
  return {
    avgCalories: logged.length ? totals.calories : null,
    avgProtein: logged.length ? totals.proteinG : null,
    calorieTarget: targets.calories,
    proteinTarget: targets.proteinG,
    daysLogged: logged.length,
    totalDays: dates.length,
  };
}

/** "92% of target" / "8% over target", rounded. */
export function percentOfTarget(value: number, target: number): string {
  if (target <= 0) return '';
  const pct = Math.round((value / target) * 100);
  return pct > 100 ? `${pct - 100}% over target` : `${pct}% of target`;
}
