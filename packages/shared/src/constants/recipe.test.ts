import { describe, expect, it } from 'vitest';
import { recipeFood, recipePerServing, recipeTotals, type RecipeNutrientSource } from './recipe.js';

const food = (kcal: number, p: number, c: number, f: number, extra: Partial<RecipeNutrientSource> = {}): RecipeNutrientSource => ({
  caloriesPer100g: kcal,
  proteinPer100g: p,
  carbsPer100g: c,
  fatPer100g: f,
  fiberPer100g: null,
  sugarPer100g: null,
  sodiumPer100g: null,
  ...extra,
});

// 200g chicken (165 kcal, 31P, 0C, 3.6F per 100g) + 150g rice (130 kcal, 2.7P, 28C, 0.3F).
const lines = [
  { grams: 200, food: food(165, 31, 0, 3.6) },
  { grams: 150, food: food(130, 2.7, 28, 0.3, { fiberPer100g: 0.4 }) },
];

describe('recipeTotals', () => {
  it('sums each ingredient by weight', () => {
    const t = recipeTotals(lines);
    expect(t.weightG).toBe(350);
    expect(t.calories).toBeCloseTo(525);
    expect(t.proteinG).toBeCloseTo(66.05);
    expect(t.carbsG).toBeCloseTo(42);
    expect(t.fatG).toBeCloseTo(7.65);
  });

  it('reports an optional nutrient only when some ingredient has it', () => {
    const t = recipeTotals(lines);
    expect(t.fiberG).toBeCloseTo(0.6);
    expect(t.sugarG).toBeNull();
  });
});

describe('recipeFood', () => {
  it('stores per-100g of the dish and one serving as the serving size', () => {
    const f = recipeFood(lines, 2);
    expect(f.servingSizeG).toBe(175);
    expect(f.caloriesPer100g).toBe(150);
    // Logging one serving gives half the recipe.
    expect((f.caloriesPer100g * f.servingSizeG) / 100).toBeCloseTo(262.5);
  });

  it('is all zeros for an empty recipe instead of dividing by zero', () => {
    expect(recipeFood([], 1).caloriesPer100g).toBe(0);
  });
});

describe('recipePerServing', () => {
  it('splits the totals by servings', () => {
    expect(recipePerServing(lines, 2)).toEqual({ weightG: 175, calories: 263, proteinG: 33, carbsG: 21, fatG: 3.8 });
  });
});
