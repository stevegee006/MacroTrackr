import { addDays, parseDateLocal } from '@/lib/utils';

// Calendar helpers for the Dashboard week strip and month grid. Everything is
// a YYYY-MM-DD string in the device's local calendar, like the rest of the
// web app (see todayString / addDays in lib/utils).

export const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** The Sunday on or before `date`. */
export function weekStart(date: string): string {
  return addDays(date, -parseDateLocal(date).getDay());
}

/** The 7 days (Sun to Sat) of the week starting `start`. */
export function weekDays(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** First day of the month containing `date`. */
export function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** First day of the month `offset` months from the one containing `date`. */
export function addMonths(date: string, offset: number): string {
  const d = parseDateLocal(monthStart(date));
  d.setMonth(d.getMonth() + offset);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-01`;
}

/**
 * The month containing `date` as rows of 7 cells (Sun to Sat). Cells outside
 * the month are null. 4 to 6 rows.
 */
export function monthGrid(date: string): (string | null)[][] {
  const first = monthStart(date);
  const lead = parseDateLocal(first).getDay();
  const month = first.slice(0, 7);
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let d = first; d.slice(0, 7) === month; d = addDays(d, 1)) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

/** "Saturday, December 5" */
export function longDate(date: string): string {
  return parseDateLocal(date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

/** "Dec 4" */
export function shortDate(date: string): string {
  return parseDateLocal(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** "December 2026" */
export function monthLabel(date: string): string {
  return parseDateLocal(date).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

/** True for a valid YYYY-MM-DD string. */
export function isDateString(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = parseDateLocal(value);
  return !Number.isNaN(d.getTime()) && addDays(value, 0) === value;
}

/** Where the retired /log page sends you: the same day on the Dashboard. */
export function logRedirectTarget(date: string | null): string {
  return isDateString(date) ? `/dashboard?date=${date}` : '/dashboard';
}

/**
 * The calendar day of a date-only API value (a Postgres `date`, sent as
 * "2026-11-22T00:00:00.000Z"). Read the date part as written: `new Date()`
 * would shift it to the day before west of UTC.
 */
export function dateOnly(value: string | Date): string {
  return typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10);
}

/** "11/22/2026" style, in the device's locale, for a date-only API value. */
export function dateOnlyLabel(value: string | Date): string {
  return parseDateLocal(dateOnly(value)).toLocaleDateString();
}
