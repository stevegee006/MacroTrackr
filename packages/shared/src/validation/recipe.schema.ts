import { z } from 'zod';

export const recipeIngredientInputSchema = z.object({
  foodItemId: z.string().uuid(),
  grams: z.number().positive().max(100000),
});

export const createRecipeSchema = z.object({
  name: z.string().trim().min(1).max(255),
  servings: z.number().positive().max(1000),
  notes: z.string().max(5000).nullable().optional(),
  ingredients: z.array(recipeIngredientInputSchema).min(1).max(100),
});

export const updateRecipeSchema = createRecipeSchema;

export type CreateRecipeInput = z.infer<typeof createRecipeSchema>;
