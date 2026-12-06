import type { FastifyInstance } from 'fastify';
import {
  barcodesCompatible,
  findDuplicateGroups,
  foodIdentityKey,
  isExactFoodMatch,
  type DedupeFood,
  type MergeDuplicatesInput,
} from '@macrotracker/shared';
import { ValidationError } from '../utils/errors.js';

// Admin duplicate checker for the shared food table. The dry run lists
// exact groups (safe to merge) and near groups (review only); merge moves
// log entries and favorites onto the kept food and deletes the copies, all
// in one transaction. Log entries keep their stored totals, so nobody's
// history changes.

const FOOD_SELECT = {
  id: true,
  barcode: true,
  name: true,
  brand: true,
  servingSizeG: true,
  servingUnit: true,
  caloriesPer100g: true,
  proteinPer100g: true,
  carbsPer100g: true,
  fatPer100g: true,
  fiberPer100g: true,
  sugarPer100g: true,
  sodiumPer100g: true,
  imageUrl: true,
  source: true,
  createdAt: true,
  _count: { select: { foodLogs: true, favorites: true } },
} as const;

type DedupeRow = DedupeFood & { imageUrl: string | null; source: string };

async function loadFoods(fastify: FastifyInstance, ids?: string[]): Promise<DedupeRow[]> {
  const rows = await fastify.prisma.foodItem.findMany({
    where: ids ? { id: { in: ids }, ownerId: null } : { ownerId: null },
    select: FOOD_SELECT,
  });
  return rows.map(({ _count, ...f }) => ({ ...f, logCount: _count.foodLogs, favoriteCount: _count.favorites }));
}

/** Dry run: nothing is changed. */
export async function findDuplicates(fastify: FastifyInstance) {
  const foods = await loadFoods(fastify);
  const { exact, near } = findDuplicateGroups(foods);
  const moved = (g: { remove: DedupeFood[] }) => g.remove.reduce((n, f) => n + f.logCount, 0);
  return {
    scanned: foods.length,
    exact,
    near,
    summary: {
      exactGroups: exact.length,
      foodsToRemove: exact.reduce((n, g) => n + g.remove.length, 0),
      logEntriesToMove: exact.reduce((n, g) => n + moved(g), 0),
      nearGroups: near.length,
    },
  };
}

/**
 * Merge each group into its keeper. Every food in a group must share the
 * keeper's name, brand and serving, and no two may carry different
 * barcodes. All groups merge in one transaction, or none do.
 */
export async function mergeDuplicates(fastify: FastifyInstance, input: MergeDuplicatesInput) {
  const allIds = input.groups.flatMap((g) => [g.keepId, ...g.removeIds]);
  if (new Set(allIds).size !== allIds.length) {
    throw new ValidationError('A food appears in more than one group or twice in a group');
  }
  const foods = new Map((await loadFoods(fastify, allIds)).map((f) => [f.id, f]));

  const plans = input.groups.map((g) => {
    const keep = foods.get(g.keepId);
    if (!keep) throw new ValidationError(`Food ${g.keepId} no longer exists; run the check again`);
    const remove = g.removeIds.map((id) => {
      const f = foods.get(id);
      if (!f) throw new ValidationError(`Food ${id} no longer exists; run the check again`);
      if (foodIdentityKey(f) !== foodIdentityKey(keep)) {
        throw new ValidationError(`"${f.name}" doesn't match "${keep.name}" (name, brand or serving)`);
      }
      if (!barcodesCompatible(f, keep)) {
        throw new ValidationError(`"${f.name}" has a different barcode from the food it would merge into`);
      }
      return f;
    });
    const barcodes = new Set(remove.map((f) => f.barcode).filter(Boolean));
    if (barcodes.size > 1) throw new ValidationError(`"${keep.name}" group has foods with different barcodes`);
    return { keep, remove };
  });

  let logsMoved = 0;
  let favoritesMoved = 0;
  await fastify.prisma.$transaction(async (tx) => {
    for (const { keep, remove } of plans) {
      const removeIds = remove.map((f) => f.id);
      const logs = await tx.foodLog.updateMany({
        where: { foodItemId: { in: removeIds } },
        data: { foodItemId: keep.id },
      });
      logsMoved += logs.count;

      // Recipes that used a copy now use the kept food.
      await tx.recipeIngredient.updateMany({
        where: { foodItemId: { in: removeIds } },
        data: { foodItemId: keep.id },
      });

      // A user who starred a copy keeps a star on the kept food.
      const favs = await tx.favoriteFood.findMany({ where: { foodItemId: { in: removeIds } } });
      const users = [...new Set(favs.map((f) => f.userId))];
      if (users.length) {
        const created = await tx.favoriteFood.createMany({
          data: users.map((userId) => ({ userId, foodItemId: keep.id })),
          skipDuplicates: true,
        });
        favoritesMoved += created.count;
      }

      // Carry over a barcode or image the keeper lacks (after the copies
      // are gone, since barcodes are unique).
      const barcode = keep.barcode ?? remove.find((f) => f.barcode)?.barcode ?? null;
      const imageUrl = keep.imageUrl ?? remove.find((f) => f.imageUrl)?.imageUrl ?? null;
      await tx.foodItem.deleteMany({ where: { id: { in: removeIds } } });
      if (barcode !== keep.barcode || imageUrl !== keep.imageUrl) {
        await tx.foodItem.update({ where: { id: keep.id }, data: { barcode, imageUrl } });
      }
    }
  });

  return {
    groups: plans.length,
    foodsRemoved: plans.reduce((n, p) => n + p.remove.length, 0),
    logEntriesMoved: logsMoved,
    favoritesMoved,
  };
}

/**
 * An existing food that exactly matches `data` (name, brand, serving and
 * every nutrient), so creating a food reuses it instead of adding a copy.
 */
export async function findExactFood(
  fastify: FastifyInstance,
  data: Omit<DedupeFood, 'id' | 'barcode' | 'createdAt' | 'logCount' | 'favoriteCount' | 'servingUnit'> & {
    servingUnit?: string;
  },
) {
  const candidate = { ...data, servingUnit: data.servingUnit ?? 'g' };
  const rows = await fastify.prisma.foodItem.findMany({
    where: {
      name: { equals: data.name.trim(), mode: 'insensitive' },
      servingSizeG: data.servingSizeG,
      ownerId: null,
    },
    orderBy: { createdAt: 'asc' },
    take: 20,
  });
  return rows.find((r) => isExactFoodMatch(r, candidate)) ?? null;
}
