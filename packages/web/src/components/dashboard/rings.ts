import type { MacroTotals } from '@macrotracker/shared';

// The Dashboard's nested rings, shared by the on-screen SVG and the share
// PNG so they always match: calories outermost, then protein, carbs, fat.

export type MacroKey = 'calories' | 'protein' | 'carbs' | 'fat';

export const OVER_COLOR = '#ef4444';

export interface RingSpec {
  key: MacroKey;
  label: string;
  unit: string;
  color: string;
  eaten: number;
  target: number;
}

export function ringSpecs(totals: MacroTotals, targets: MacroTotals): RingSpec[] {
  return [
    { key: 'calories', label: 'Calories', unit: 'kcal', color: '#10b981', eaten: totals.calories, target: targets.calories },
    { key: 'protein', label: 'Protein', unit: 'g', color: '#ef4444', eaten: totals.proteinG, target: targets.proteinG },
    { key: 'carbs', label: 'Carbs', unit: 'g', color: '#f59e0b', eaten: totals.carbsG, target: targets.carbsG },
    { key: 'fat', label: 'Fat', unit: 'g', color: '#3b82f6', eaten: totals.fatG, target: targets.fatG },
  ];
}

/** Fraction of the ring to fill, 0 to 1. */
export function ringProgress(eaten: number, target: number): number {
  return target > 0 ? Math.max(0, Math.min(eaten / target, 1)) : 0;
}

/**
 * Radius and stroke for ring `index` (0 = outermost) in a `size` box. The
 * calorie ring is thicker; the macro rings are evenly spaced inside it.
 */
export function ringLayout(size: number, index: number): { r: number; stroke: number } {
  const outerStroke = size * 0.075;
  const innerStroke = size * 0.05;
  const gap = size * 0.02;
  if (index === 0) return { r: size / 2 - outerStroke / 2, stroke: outerStroke };
  const r0 = size / 2 - outerStroke - gap - innerStroke / 2;
  return { r: r0 - (index - 1) * (innerStroke + gap), stroke: innerStroke };
}

/** "1,980 kcal left" / "120 kcal over" for the centre. */
export function centerText(eaten: number, target: number): { value: string; caption: string; over: boolean } {
  const diff = Math.round(target - eaten);
  const over = diff < 0;
  return { value: Math.abs(diff).toLocaleString('en-US'), caption: over ? 'kcal over' : 'kcal left', over };
}
