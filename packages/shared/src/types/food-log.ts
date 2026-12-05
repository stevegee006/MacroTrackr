import type { FoodItem } from './food.js';

export type MealType = 'BREAKFAST' | 'LUNCH' | 'DINNER' | 'SNACK';

export interface FoodLogEntry {
  id: string;
  userId: string;
  /** Null for a quick add, which carries its own `name` instead. */
  foodItemId: string | null;
  name: string | null;
  logDate: string;
  mealType: MealType;
  servingQty: number;
  servingSizeG: number;
  totalCalories: number;
  totalProteinG: number;
  totalCarbsG: number;
  totalFatG: number;
  totalFiberG: number | null;
  totalSugarG: number | null;
  notes: string | null;
  createdAt: string;
  foodItem?: FoodItem | null;
}

export interface DailySummary {
  date: string;
  totals: MacroTotals;
  targets: MacroTotals;
  entries: number;
}

export interface MacroTotals {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sugarG: number;
}

/** A food with the serving the user last logged it at (Track sheet lists). */
export interface FoodWithLastServing {
  foodItem: FoodItem;
  servingSizeG: number;
  servingQty: number;
  /** Times logged in the lookback window (frequent only). */
  count?: number;
}
