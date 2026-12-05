/**
 * How close a day's calories came to its target. One source of truth for the
 * Dashboard week strip, the month calendar and (Phase 3) Trends bar colours.
 *
 * Ratio = eaten / target:
 *   over       > 1.05          (more than 5% over)
 *   on-target  0.90 to 1.05    (within 10% under, up to 5% over)
 *   close      0.80 to < 0.90  (10% to 20% under)
 *   under      < 0.80          (more than 20% under)
 *   none       nothing logged
 */
export type AdherenceBucket = 'on-target' | 'close' | 'over' | 'under' | 'none';

export const ADHERENCE_THRESHOLDS = {
  /** Above this ratio the day is "over". */
  overAbove: 1.05,
  /** At or above this ratio (and not over) the day is "on target". */
  onTargetFrom: 0.9,
  /** At or above this ratio (and below onTargetFrom) the day is "close". */
  closeFrom: 0.8,
} as const;

export const ADHERENCE_LABELS: Record<AdherenceBucket, string> = {
  'on-target': 'On target',
  close: 'Close',
  over: 'Over',
  under: 'Under',
  none: 'Not logged',
};

/** Dot / cell colours. Status is never colour alone: pair with the label. */
export const ADHERENCE_COLORS: Record<AdherenceBucket, string> = {
  'on-target': '#10b981', // emerald-500
  close: '#f59e0b', // amber-500
  over: '#ef4444', // red-500
  under: '#6b7280', // gray-500 (muted, distinct from close)
  none: 'transparent',
};

/** Legend order. */
export const ADHERENCE_ORDER: AdherenceBucket[] = ['on-target', 'close', 'over', 'under', 'none'];

/**
 * Bucket for one day. `entries` is the number of log entries; a day with
 * entries but 0 kcal (e.g. water) still counts as logged.
 */
export function adherenceBucket(eatenKcal: number, targetKcal: number, entries: number): AdherenceBucket {
  if (entries <= 0) return 'none';
  if (!(targetKcal > 0)) return 'on-target';
  const ratio = eatenKcal / targetKcal;
  if (ratio > ADHERENCE_THRESHOLDS.overAbove) return 'over';
  if (ratio >= ADHERENCE_THRESHOLDS.onTargetFrom) return 'on-target';
  if (ratio >= ADHERENCE_THRESHOLDS.closeFrom) return 'close';
  return 'under';
}

/** Eaten as a whole-number percentage of target (0 when there's no target). */
export function adherencePercent(eatenKcal: number, targetKcal: number): number {
  return targetKcal > 0 ? Math.round((eatenKcal / targetKcal) * 100) : 0;
}
