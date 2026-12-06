import type { FoodItem } from './food.js';

export interface RecipeIngredient {
  id: string;
  foodItemId: string;
  grams: number;
  position: number;
  foodItem: FoodItem;
}

export interface Recipe {
  id: string;
  name: string;
  servings: number;
  notes: string | null;
  /** The private food this recipe logs as: one serving is its serving size. */
  foodItemId: string;
  foodItem: FoodItem;
  ingredients: RecipeIngredient[];
  createdAt: string;
  updatedAt: string;
}
