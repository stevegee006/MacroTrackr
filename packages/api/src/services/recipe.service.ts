import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { recipeFood, type CreateRecipeInput } from '@macrotracker/shared';
import { NotFoundError, ValidationError } from '../utils/errors.js';

// A recipe owns a private FoodItem (source RECIPE) holding its nutrition per
// 100g of the dish, with one serving as its serving size. Logging, search,
// recents and favorites then treat it like any other food. Past log entries
// keep their stored totals when the recipe changes.

type Tx = Prisma.TransactionClient;

const INCLUDE = {
  foodItem: true,
  ingredients: { include: { foodItem: true }, orderBy: { position: 'asc' } },
} satisfies Prisma.RecipeInclude;

/** Ingredients must be foods this user can see: shared ones, or their own (not a recipe). */
async function loadIngredientFoods(db: Tx, userId: string, ids: string[]) {
  const foods = await db.foodItem.findMany({ where: { id: { in: [...new Set(ids)] } } });
  const byId = new Map(foods.map((f) => [f.id, f]));
  for (const id of ids) {
    const food = byId.get(id);
    if (!food || (food.ownerId && food.ownerId !== userId)) throw new NotFoundError('Ingredient food');
    if (food.source === 'RECIPE') throw new ValidationError('A recipe cannot be an ingredient of another recipe');
  }
  return byId;
}

function nutrition(input: CreateRecipeInput, foods: Map<string, Parameters<typeof recipeFood>[0][number]['food']>) {
  return recipeFood(
    input.ingredients.map((i) => ({ grams: i.grams, food: foods.get(i.foodItemId)! })),
    input.servings,
  );
}

export async function listRecipes(fastify: FastifyInstance, userId: string) {
  return fastify.prisma.recipe.findMany({ where: { userId }, include: INCLUDE, orderBy: { name: 'asc' } });
}

export async function getRecipe(fastify: FastifyInstance, userId: string, id: string) {
  const recipe = await fastify.prisma.recipe.findFirst({ where: { id, userId }, include: INCLUDE });
  if (!recipe) throw new NotFoundError('Recipe');
  return recipe;
}

export async function createRecipe(fastify: FastifyInstance, userId: string, input: CreateRecipeInput) {
  return fastify.prisma.$transaction(async (tx) => {
    const foods = await loadIngredientFoods(tx, userId, input.ingredients.map((i) => i.foodItemId));
    const food = await tx.foodItem.create({
      data: { name: input.name, servingUnit: 'serving', source: 'RECIPE', ownerId: userId, ...nutrition(input, foods) },
    });
    return tx.recipe.create({
      data: {
        userId,
        foodItemId: food.id,
        name: input.name,
        servings: input.servings,
        notes: input.notes ?? null,
        ingredients: { create: input.ingredients.map((i, position) => ({ foodItemId: i.foodItemId, grams: i.grams, position })) },
      },
      include: INCLUDE,
    });
  });
}

export async function updateRecipe(fastify: FastifyInstance, userId: string, id: string, input: CreateRecipeInput) {
  return fastify.prisma.$transaction(async (tx) => {
    const existing = await tx.recipe.findFirst({ where: { id, userId } });
    if (!existing) throw new NotFoundError('Recipe');
    const foods = await loadIngredientFoods(tx, userId, input.ingredients.map((i) => i.foodItemId));
    await tx.foodItem.update({ where: { id: existing.foodItemId }, data: { name: input.name, ...nutrition(input, foods) } });
    await tx.recipeIngredient.deleteMany({ where: { recipeId: id } });
    return tx.recipe.update({
      where: { id },
      data: {
        name: input.name,
        servings: input.servings,
        notes: input.notes ?? null,
        ingredients: { create: input.ingredients.map((i, position) => ({ foodItemId: i.foodItemId, grams: i.grams, position })) },
      },
      include: INCLUDE,
    });
  });
}

/**
 * Deletes the recipe and its food. Days it was logged on keep their entries:
 * they become named entries with their stored totals, like a quick add.
 */
export async function deleteRecipe(fastify: FastifyInstance, userId: string, id: string) {
  await fastify.prisma.$transaction(async (tx) => {
    const recipe = await tx.recipe.findFirst({ where: { id, userId } });
    if (!recipe) throw new NotFoundError('Recipe');
    await tx.foodLog.updateMany({ where: { foodItemId: recipe.foodItemId }, data: { foodItemId: null, name: recipe.name } });
    // Cascades to the recipe, its ingredients and any favorite.
    await tx.foodItem.delete({ where: { id: recipe.foodItemId } });
  });
}

/** Recipes with any of `foodIds` as an ingredient. Look these up before deleting a food. */
export async function recipeIdsUsing(db: Tx, foodIds: string[]): Promise<string[]> {
  const rows = await db.recipeIngredient.findMany({
    where: { foodItemId: { in: foodIds } },
    select: { recipeId: true },
    distinct: ['recipeId'],
  });
  return rows.map((r) => r.recipeId);
}

/**
 * Re-derives each recipe's nutrition from its ingredients, after one of them
 * changed or was removed (admin edit or delete, duplicate merge).
 */
export async function refreshRecipes(db: Tx, recipeIds: string[]) {
  if (!recipeIds.length) return;
  const recipes = await db.recipe.findMany({
    where: { id: { in: recipeIds } },
    include: { ingredients: { include: { foodItem: true } } },
  });
  for (const r of recipes) {
    const lines = r.ingredients.map((i) => ({ grams: i.grams, food: i.foodItem }));
    await db.foodItem.update({ where: { id: r.foodItemId }, data: recipeFood(lines, r.servings) });
  }
}
