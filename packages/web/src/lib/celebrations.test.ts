import { describe, expect, it } from 'vitest';
import type { MacroTotals } from '@macrotracker/shared';
import { newlyMet } from './celebrations';

const TARGETS: MacroTotals = { calories: 2000, proteinG: 150, carbsG: 200, fatG: 70, fiberG: 30, sugarG: 50 };
const zero: MacroTotals = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, sugarG: 0 };
const t = (o: Partial<MacroTotals>): MacroTotals => ({ ...zero, ...o });

describe('newlyMet', () => {
  it('celebrates reaching protein and fiber, including going past them', () => {
    expect(newlyMet(t({ proteinG: 140 }), t({ proteinG: 150 }), TARGETS)).toEqual(['protein']);
    expect(newlyMet(t({ fiberG: 20 }), t({ fiberG: 41 }), TARGETS)).toEqual(['fiber']);
  });

  it('celebrates limits only within 10% under the target', () => {
    expect(newlyMet(t({ calories: 1700 }), t({ calories: 1850 }), TARGETS)).toEqual(['calories']);
    expect(newlyMet(t({ calories: 1700 }), t({ calories: 2001 }), TARGETS)).toEqual([]);
    expect(newlyMet(t({ calories: 1500 }), t({ calories: 1790 }), TARGETS)).toEqual([]);
  });

  it("doesn't celebrate coming back down from over a limit", () => {
    expect(newlyMet(t({ fatG: 80 }), t({ fatG: 68 }), TARGETS)).toEqual([]);
  });

  it("doesn't repeat a goal already met", () => {
    expect(newlyMet(t({ proteinG: 150 }), t({ proteinG: 170 }), TARGETS)).toEqual([]);
    expect(newlyMet(t({ sugarG: 46 }), t({ sugarG: 48 }), TARGETS)).toEqual([]);
  });

  it('reports several goals at once, in a fixed order', () => {
    const prev = t({ calories: 1600, proteinG: 120, carbsG: 150, fatG: 50, fiberG: 20, sugarG: 30 });
    const next = t({ calories: 1900, proteinG: 155, carbsG: 185, fatG: 66, fiberG: 31, sugarG: 47 });
    expect(newlyMet(prev, next, TARGETS)).toEqual(['protein', 'calories', 'carbs', 'fat', 'sugar', 'fiber']);
  });

  it('ignores a missing target', () => {
    expect(newlyMet(zero, t({ fiberG: 40 }), { ...TARGETS, fiberG: 0 })).toEqual([]);
  });
});
