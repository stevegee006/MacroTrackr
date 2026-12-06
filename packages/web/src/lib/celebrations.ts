import type { MacroTotals } from '@macrotracker/shared';

/**
 * Goal celebrations. Protein and fiber celebrate reaching the target.
 * Calories, carbs, fat and sugar are limits: they celebrate landing within
 * CELEBRATE_BAND under the target (90 to 100%), which is as close as you
 * can get without going over.
 */
export type CelebrationKind = 'protein' | 'calories' | 'carbs' | 'fat' | 'sugar' | 'fiber';

export const CELEBRATE_BAND = 0.1;

interface KindInfo {
  key: keyof MacroTotals;
  /** 'reach': at or over the target. 'limit': within the band under it. */
  mode: 'reach' | 'limit';
  emojis: string[];
  message: string;
}

export const CELEBRATIONS: Record<CelebrationKind, KindInfo> = {
  protein: { key: 'proteinG', mode: 'reach', emojis: ['💪', '🏋️', '🏆', '🥇', '⚡'], message: 'Protein goal hit!' },
  calories: { key: 'calories', mode: 'limit', emojis: ['🍔', '🍕', '🌮', '🍣', '🥗', '🍝'], message: 'Calories right on target!' },
  carbs: { key: 'carbsG', mode: 'limit', emojis: ['🍞', '🥐', '🍝', '🍚', '🥯'], message: 'Carbs right on target!' },
  fat: { key: 'fatG', mode: 'limit', emojis: ['🧈', '🧈', '🥑', '🧀'], message: 'Fat right on target!' },
  sugar: { key: 'sugarG', mode: 'limit', emojis: ['🍬', '🍭', '🍫', '🧁', '🍩'], message: 'Sugar right on target!' },
  fiber: { key: 'fiberG', mode: 'reach', emojis: ['🥦', '🥕', '🥬', '🌽', '🫑'], message: 'Fiber goal hit!' },
};

const ORDER: CelebrationKind[] = ['protein', 'calories', 'carbs', 'fat', 'sugar', 'fiber'];

function met(kind: CelebrationKind, totals: MacroTotals, targets: MacroTotals): boolean {
  const { key, mode } = CELEBRATIONS[kind];
  const value = totals[key];
  const target = targets[key];
  if (!target || target <= 0) return false;
  if (mode === 'reach') return value >= target;
  return value >= target * (1 - CELEBRATE_BAND) && value <= target;
}

/**
 * Goals newly met going from `prev` to `next` (the same day's totals).
 * Limits only count when rising into the band, not when coming back down
 * from over the target.
 */
export function newlyMet(prev: MacroTotals, next: MacroTotals, targets: MacroTotals): CelebrationKind[] {
  return ORDER.filter((kind) => {
    if (!met(kind, next, targets) || met(kind, prev, targets)) return false;
    const { key, mode } = CELEBRATIONS[kind];
    return mode === 'reach' || prev[key] < next[key];
  });
}
