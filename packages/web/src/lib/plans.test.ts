import { describe, expect, it } from 'vitest';
import { carbsToMatch, macroCalories, reasoningMatchesTargets } from './plans';

const reasoning =
  'BMR 1,750 × 1.55 = 2,712 TDEE, minus 450 for recomposition gives 2,250 kcal. Protein 165g, fat 80g, carbs 215g.';

describe('reasoningMatchesTargets', () => {
  it('matches the targets the AI wrote, with thousands separators', () => {
    expect(
      reasoningMatchesTargets(reasoning, { targetCalories: 2250, targetProteinG: 165, targetCarbsG: 215, targetFatG: 80 }),
    ).toBe(true);
  });
  it('spots targets edited afterwards', () => {
    expect(
      reasoningMatchesTargets(reasoning, { targetCalories: 1980, targetProteinG: 180, targetCarbsG: 205, targetFatG: 55 }),
    ).toBe(false);
  });
});

describe('macro calories', () => {
  it('adds up macros', () => {
    expect(macroCalories(180, 205, 55)).toBe(2035);
  });
  it('finds carbs that match the calories', () => {
    expect(carbsToMatch(1980, 180, 55)).toBe(191);
    expect(carbsToMatch(500, 180, 55)).toBeNull();
  });
});
