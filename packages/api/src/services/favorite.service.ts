import type { FastifyInstance } from 'fastify';
import { NotFoundError } from '../utils/errors.js';

/**
 * The user's starred foods, newest star first, each with the serving it was
 * last logged at (null if never logged).
 */
export async function listFavorites(fastify: FastifyInstance, userId: string) {
  const favorites = await fastify.prisma.favoriteFood.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: { foodItem: true },
  });
  if (favorites.length === 0) return [];

  const lastLogs = await fastify.prisma.foodLog.findMany({
    where: { userId, foodItemId: { in: favorites.map((f) => f.foodItemId) } },
    orderBy: { createdAt: 'desc' },
    distinct: ['foodItemId'],
    select: { foodItemId: true, servingSizeG: true, servingQty: true },
  });
  const last = new Map(lastLogs.map((l) => [l.foodItemId, l]));

  return favorites.map((f) => ({
    foodItem: f.foodItem,
    servingSizeG: last.get(f.foodItemId)?.servingSizeG ?? f.foodItem.servingSizeG,
    servingQty: last.get(f.foodItemId)?.servingQty ?? 1,
  }));
}

/** Ids of the user's starred foods (for star toggles in lists). */
export async function listFavoriteIds(fastify: FastifyInstance, userId: string) {
  const rows = await fastify.prisma.favoriteFood.findMany({
    where: { userId },
    select: { foodItemId: true },
  });
  return rows.map((r) => r.foodItemId);
}

export async function addFavorite(fastify: FastifyInstance, userId: string, foodItemId: string) {
  const food = await fastify.prisma.foodItem.findUnique({ where: { id: foodItemId }, select: { id: true, ownerId: true } });
  if (!food || (food.ownerId && food.ownerId !== userId)) throw new NotFoundError('Food item');
  await fastify.prisma.favoriteFood.upsert({
    where: { userId_foodItemId: { userId, foodItemId } },
    create: { userId, foodItemId },
    update: {},
  });
}

export async function removeFavorite(fastify: FastifyInstance, userId: string, foodItemId: string) {
  await fastify.prisma.favoriteFood.deleteMany({ where: { userId, foodItemId } });
}
