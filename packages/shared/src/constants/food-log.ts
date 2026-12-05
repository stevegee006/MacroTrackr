import type { FoodItem } from '../types/food.js';

/** A previous serving of a food, as returned by recent/frequent/favorites. */
export interface LastServing {
  servingSizeG: number;
  servingQty: number;
}

/**
 * The serving the Track sheet's one-tap `+` logs: the last serving the user
 * logged for this food, or one default serving of it.
 */
export function quickAddServing(
  food: Pick<FoodItem, 'servingSizeG'>,
  last?: LastServing | null,
): LastServing {
  if (last && last.servingSizeG > 0 && last.servingQty > 0) {
    return { servingSizeG: last.servingSizeG, servingQty: last.servingQty };
  }
  return { servingSizeG: food.servingSizeG > 0 ? food.servingSizeG : 100, servingQty: 1 };
}

/** kcal for a serving of a food stored per 100g. */
export function servingCalories(
  food: Pick<FoodItem, 'caloriesPer100g'>,
  serving: LastServing,
): number {
  return Math.round((food.caloriesPer100g * serving.servingSizeG * serving.servingQty) / 100);
}

/** Display name of a log entry: its food's name, or a quick add's own name. */
export function foodLogEntryName(entry: {
  name?: string | null;
  foodItem?: { name: string } | null;
}): string {
  return entry.foodItem?.name ?? entry.name ?? 'Quick add';
}
