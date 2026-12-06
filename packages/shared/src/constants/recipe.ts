// Recipe nutrition: the API stores it on the recipe's food, and the builder
// previews it while you add ingredients, so both use this.

export interface RecipeNutrientSource {
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g: number | null;
  sugarPer100g: number | null;
  sodiumPer100g: number | null;
}

export interface RecipeLine {
  grams: number;
  food: RecipeNutrientSource;
}

export interface RecipeTotals {
  weightG: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** Null when no ingredient reports it. */
  fiberG: number | null;
  sugarG: number | null;
  sodium: number | null;
}

/** Whole-recipe totals, in the same units as the per-100g values. */
export function recipeTotals(lines: RecipeLine[]): RecipeTotals {
  const sum = (key: keyof RecipeNutrientSource) =>
    lines.reduce((s, l) => s + ((l.food[key] ?? 0) * l.grams) / 100, 0);
  const optional = (key: 'fiberPer100g' | 'sugarPer100g' | 'sodiumPer100g') =>
    lines.some((l) => l.food[key] != null) ? sum(key) : null;
  return {
    weightG: lines.reduce((s, l) => s + l.grams, 0),
    calories: sum('caloriesPer100g'),
    proteinG: sum('proteinPer100g'),
    carbsG: sum('carbsPer100g'),
    fatG: sum('fatPer100g'),
    fiberG: optional('fiberPer100g'),
    sugarG: optional('sugarPer100g'),
    sodium: optional('sodiumPer100g'),
  };
}

const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places;

/**
 * The recipe's food: nutrients per 100g of the finished dish, and one
 * serving's weight as its serving size.
 */
export function recipeFood(lines: RecipeLine[], servings: number) {
  const t = recipeTotals(lines);
  const per100 = (v: number) => (t.weightG > 0 ? round((v / t.weightG) * 100) : 0);
  const per100Optional = (v: number | null) => (v == null ? null : per100(v));
  return {
    servingSizeG: round(t.weightG / servings, 1),
    caloriesPer100g: per100(t.calories),
    proteinPer100g: per100(t.proteinG),
    carbsPer100g: per100(t.carbsG),
    fatPer100g: per100(t.fatG),
    fiberPer100g: per100Optional(t.fiberG),
    sugarPer100g: per100Optional(t.sugarG),
    sodiumPer100g: per100Optional(t.sodium),
  };
}

/** Per-serving macros for display. */
export function recipePerServing(lines: RecipeLine[], servings: number) {
  const t = recipeTotals(lines);
  const s = servings > 0 ? servings : 1;
  return {
    weightG: Math.round(t.weightG / s),
    calories: Math.round(t.calories / s),
    proteinG: round(t.proteinG / s, 1),
    carbsG: round(t.carbsG / s, 1),
    fatG: round(t.fatG / s, 1),
  };
}
