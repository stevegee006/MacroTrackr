import { apiFetch } from '@/lib/api-client';
import type { FoodItem } from '@macrotracker/shared';

/** A search hit from USDA or OpenFoodFacts (not yet in our food table). */
export interface ExternalFood {
  source: 'USDA' | 'OPENFOODFACTS';
  id: string;
  name: string;
  brand: string | null;
  servingSizeG: number;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g: number | null;
  sugarPer100g: number | null;
  sodiumPer100g: number | null;
  categories?: string | null;
}

/** Save an external hit into our food table (USDA or OFF import route). */
export async function importExternalFood(food: ExternalFood): Promise<FoodItem> {
  if (food.source === 'OPENFOODFACTS') {
    const res = await apiFetch<{ data: FoodItem }>('/food/import/off', {
      method: 'POST',
      body: JSON.stringify({
        code: food.id,
        name: food.name,
        brand: food.brand,
        servingSizeG: food.servingSizeG,
        caloriesPer100g: food.caloriesPer100g,
        proteinPer100g: food.proteinPer100g,
        carbsPer100g: food.carbsPer100g,
        fatPer100g: food.fatPer100g,
        fiberPer100g: food.fiberPer100g,
        sugarPer100g: food.sugarPer100g,
        sodiumPer100g: food.sodiumPer100g,
        imageUrl: null,
        categories: food.categories ?? null,
      }),
    });
    return res.data;
  }
  const res = await apiFetch<{ data: FoodItem }>('/food/import/usda', {
    method: 'POST',
    body: JSON.stringify({
      fdcId: parseInt(food.id),
      name: food.name,
      brand: food.brand,
      servingSizeG: food.servingSizeG,
      caloriesPer100g: food.caloriesPer100g,
      proteinPer100g: food.proteinPer100g,
      carbsPer100g: food.carbsPer100g,
      fatPer100g: food.fatPer100g,
      fiberPer100g: food.fiberPer100g,
      sugarPer100g: food.sugarPer100g,
      sodiumPer100g: food.sodiumPer100g,
      dataType: 'Branded',
    }),
  });
  return res.data;
}
