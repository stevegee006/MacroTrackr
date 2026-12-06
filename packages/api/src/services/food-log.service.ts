import type { FastifyInstance } from 'fastify';
import type { CreateFoodLogInput, UpdateFoodLogInput, MealType } from '@macrotracker/shared';
import { NotFoundError, ForbiddenError } from '../utils/errors.js';
import { snapshotTargets, targetsForRange } from './daily-target.service.js';

const dateKey = (d: Date) => d.toISOString().slice(0, 10);

export async function getLogByDate(fastify: FastifyInstance, userId: string, date: string) {
  return fastify.prisma.foodLog.findMany({
    where: { userId, logDate: new Date(date) },
    include: { foodItem: true },
    orderBy: [{ mealType: 'asc' }, { createdAt: 'asc' }],
  });
}

export async function getDailySummary(fastify: FastifyInstance, userId: string, date: string) {
  const logs = await fastify.prisma.foodLog.findMany({
    where: { userId, logDate: new Date(date) },
  });

  const totals = logs.reduce(
    (acc, log) => ({
      calories: acc.calories + log.totalCalories,
      proteinG: acc.proteinG + log.totalProteinG,
      carbsG: acc.carbsG + log.totalCarbsG,
      fatG: acc.fatG + log.totalFatG,
      fiberG: acc.fiberG + (log.totalFiberG ?? 0),
      sugarG: acc.sugarG + (log.totalSugarG ?? 0),
    }),
    { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, sugarG: 0 },
  );

  const targetsFor = await targetsForRange(fastify, userId, date, date);

  return {
    date,
    totals: {
      calories: Math.round(totals.calories),
      proteinG: Math.round(totals.proteinG),
      carbsG: Math.round(totals.carbsG),
      fatG: Math.round(totals.fatG),
      fiberG: Math.round(totals.fiberG),
      sugarG: Math.round(totals.sugarG),
    },
    targets: targetsFor(date),
    entries: logs.length,
  };
}

export async function getLogRange(
  fastify: FastifyInstance,
  userId: string,
  from: string,
  to: string,
) {
  const [logs, targetsFor] = await Promise.all([
    fastify.prisma.foodLog.findMany({
      where: {
        userId,
        logDate: { gte: new Date(from), lte: new Date(to) },
      },
      orderBy: { logDate: 'asc' },
    }),
    targetsForRange(fastify, userId, from, to),
  ]);

  const byDate = new Map<string, typeof logs>();
  for (const log of logs) {
    const key = dateKey(log.logDate);
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key)!.push(log);
  }

  return Array.from(byDate.entries()).map(([date, dayLogs]) => ({
    date,
    totals: {
      calories: Math.round(dayLogs.reduce((s, l) => s + l.totalCalories, 0)),
      proteinG: Math.round(dayLogs.reduce((s, l) => s + l.totalProteinG, 0)),
      carbsG: Math.round(dayLogs.reduce((s, l) => s + l.totalCarbsG, 0)),
      fatG: Math.round(dayLogs.reduce((s, l) => s + l.totalFatG, 0)),
      fiberG: Math.round(dayLogs.reduce((s, l) => s + (l.totalFiberG ?? 0), 0)),
      sugarG: Math.round(dayLogs.reduce((s, l) => s + (l.totalSugarG ?? 0), 0)),
    },
    targets: targetsFor(date),
    entries: dayLogs.length,
  }));
}

export async function getLogEntriesForExport(
  fastify: FastifyInstance,
  userId: string,
  from: string,
  to: string,
) {
  return fastify.prisma.foodLog.findMany({
    where: {
      userId,
      logDate: { gte: new Date(from), lte: new Date(to) },
    },
    include: { foodItem: { select: { name: true, brand: true } } },
    orderBy: [{ logDate: 'asc' }, { mealType: 'asc' }, { createdAt: 'asc' }],
  });
}

export async function getFrequentFoods(
  fastify: FastifyInstance,
  userId: string,
  mealType: MealType | undefined,
  days: number = 30,
  limit: number = 10,
) {
  const since = new Date();
  since.setDate(since.getDate() - days);

  // All entries with a saved food in the lookback period (optionally one
  // meal), newest first so the first one seen per food is its last serving.
  const logs = await fastify.prisma.foodLog.findMany({
    where: {
      userId,
      foodItemId: { not: null },
      ...(mealType ? { mealType } : {}),
      logDate: { gte: since },
    },
    orderBy: { createdAt: 'desc' },
    select: {
      foodItemId: true,
      servingSizeG: true,
      servingQty: true,
      foodItem: true,
    },
  });

  // Count occurrences per foodItem, keep most recent serving info
  const counts = new Map<string, { count: number; foodItem: NonNullable<typeof logs[0]['foodItem']>; servingSizeG: number; servingQty: number }>();
  for (const log of logs) {
    if (!log.foodItemId || !log.foodItem) continue;
    const existing = counts.get(log.foodItemId);
    if (existing) {
      existing.count++;
    } else {
      counts.set(log.foodItemId, {
        count: 1,
        foodItem: log.foodItem,
        servingSizeG: log.servingSizeG,
        servingQty: log.servingQty,
      });
    }
  }

  // Sort by frequency, return top N
  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
    .map((item) => ({
      foodItem: item.foodItem,
      count: item.count,
      servingSizeG: item.servingSizeG,
      servingQty: item.servingQty,
    }));
}

/**
 * The user's last `limit` distinct saved foods, newest first, each with the
 * serving it was last logged at. Quick adds (no saved food) are skipped.
 */
export async function getRecentFoods(fastify: FastifyInstance, userId: string, limit: number = 20) {
  const logs = await fastify.prisma.foodLog.findMany({
    where: { userId, foodItemId: { not: null } },
    orderBy: { createdAt: 'desc' },
    take: 300,
    select: { foodItemId: true, servingSizeG: true, servingQty: true, foodItem: true },
  });
  const seen = new Set<string>();
  const out: { foodItem: NonNullable<typeof logs[0]['foodItem']>; servingSizeG: number; servingQty: number }[] = [];
  for (const log of logs) {
    if (!log.foodItemId || !log.foodItem || seen.has(log.foodItemId)) continue;
    seen.add(log.foodItemId);
    out.push({ foodItem: log.foodItem, servingSizeG: log.servingSizeG, servingQty: log.servingQty });
    if (out.length >= limit) break;
  }
  return out;
}

export async function createLogEntry(
  fastify: FastifyInstance,
  userId: string,
  input: CreateFoodLogInput,
) {
  if (!('foodItemId' in input)) {
    // Quick add: the totals are what the user typed; there is no food to
    // scale, so servingQty 1 and servingSizeG 0 mark "no serving".
    const round1 = (n: number | undefined) => Math.round((n ?? 0) * 10) / 10;
    const quick = await fastify.prisma.foodLog.create({
      data: {
        userId,
        foodItemId: null,
        name: input.name,
        logDate: new Date(input.logDate),
        mealType: input.mealType,
        servingQty: 1,
        servingSizeG: 0,
        totalCalories: Math.round(input.calories),
        totalProteinG: round1(input.proteinG),
        totalCarbsG: round1(input.carbsG),
        totalFatG: round1(input.fatG),
        totalFiberG: null,
        totalSugarG: null,
        notes: input.notes ?? null,
      },
      include: { foodItem: true },
    });
    await snapshotTargets(fastify, userId, [input.logDate]);
    return quick;
  }

  const foodItem = await fastify.prisma.foodItem.findUnique({
    where: { id: input.foodItemId },
  });
  // Another user's private food (a recipe) is not theirs to log.
  if (!foodItem || (foodItem.ownerId && foodItem.ownerId !== userId)) throw new NotFoundError('Food item');

  const factor = (input.servingSizeG * input.servingQty) / 100;

  const entry = await fastify.prisma.foodLog.create({
    data: {
      userId,
      foodItemId: input.foodItemId,
      logDate: new Date(input.logDate),
      mealType: input.mealType,
      servingQty: input.servingQty,
      servingSizeG: input.servingSizeG,
      totalCalories: Math.round(foodItem.caloriesPer100g * factor),
      totalProteinG: Math.round(foodItem.proteinPer100g * factor * 10) / 10,
      totalCarbsG: Math.round(foodItem.carbsPer100g * factor * 10) / 10,
      totalFatG: Math.round(foodItem.fatPer100g * factor * 10) / 10,
      totalFiberG: foodItem.fiberPer100g != null
        ? Math.round(foodItem.fiberPer100g * factor * 10) / 10
        : null,
      totalSugarG: foodItem.sugarPer100g != null
        ? Math.round(foodItem.sugarPer100g * factor * 10) / 10
        : null,
      notes: input.notes ?? null,
    },
    include: { foodItem: true },
  });
  await snapshotTargets(fastify, userId, [input.logDate]);
  return entry;
}

export async function updateLogEntry(
  fastify: FastifyInstance,
  userId: string,
  logId: string,
  input: UpdateFoodLogInput,
) {
  const existing = await fastify.prisma.foodLog.findUnique({
    where: { id: logId },
    include: { foodItem: true },
  });
  if (!existing) throw new NotFoundError('Food log entry');
  if (existing.userId !== userId) throw new ForbiddenError();

  const servingQty = input.servingQty ?? existing.servingQty;
  const servingSizeG = input.servingSizeG ?? existing.servingSizeG;

  // If direct macro overrides are provided, use them instead of recalculating
  const hasOverrides = input.totalCalories !== undefined || input.totalProteinG !== undefined
    || input.totalCarbsG !== undefined || input.totalFatG !== undefined;

  let macros;
  if (hasOverrides || !existing.foodItem) {
    // A quick add has no food to recalculate from, so its totals only change
    // when new ones are sent.
    macros = {
      totalCalories: input.totalCalories ?? existing.totalCalories,
      totalProteinG: input.totalProteinG ?? existing.totalProteinG,
      totalCarbsG: input.totalCarbsG ?? existing.totalCarbsG,
      totalFatG: input.totalFatG ?? existing.totalFatG,
      totalFiberG: input.totalFiberG !== undefined ? input.totalFiberG : existing.totalFiberG,
      totalSugarG: input.totalSugarG !== undefined ? input.totalSugarG : existing.totalSugarG,
    };
  } else {
    const fi = existing.foodItem;
    const factor = (servingSizeG * servingQty) / 100;
    macros = {
      totalCalories: Math.round(fi.caloriesPer100g * factor),
      totalProteinG: Math.round(fi.proteinPer100g * factor * 10) / 10,
      totalCarbsG: Math.round(fi.carbsPer100g * factor * 10) / 10,
      totalFatG: Math.round(fi.fatPer100g * factor * 10) / 10,
      totalFiberG: fi.fiberPer100g != null
        ? Math.round(fi.fiberPer100g * factor * 10) / 10
        : null,
      totalSugarG: fi.sugarPer100g != null
        ? Math.round(fi.sugarPer100g * factor * 10) / 10
        : null,
    };
  }

  const updated = await fastify.prisma.foodLog.update({
    where: { id: logId },
    data: {
      logDate: input.logDate ? new Date(input.logDate) : existing.logDate,
      mealType: input.mealType ?? existing.mealType,
      // Only a quick add can be renamed; a saved food's name lives on the food.
      name: !existing.foodItem && input.name ? input.name : existing.name,
      servingQty,
      servingSizeG,
      ...macros,
      notes: input.notes !== undefined ? input.notes : existing.notes,
    },
    include: { foodItem: true },
  });
  // Moving an entry to another day logs food to that day.
  if (input.logDate) await snapshotTargets(fastify, userId, [input.logDate]);
  return updated;
}

/**
 * Copy every entry on `fromDate` to `toDate` (same meals, servings and
 * totals; new ids). Returns how many were copied.
 */
export async function copyDay(fastify: FastifyInstance, userId: string, fromDate: string, toDate: string) {
  const source = await fastify.prisma.foodLog.findMany({
    where: { userId, logDate: new Date(fromDate) },
    orderBy: [{ mealType: 'asc' }, { createdAt: 'asc' }],
  });
  if (source.length === 0) return { copied: 0 };

  const { count } = await fastify.prisma.foodLog.createMany({
    data: source.map((l) => ({
      userId,
      foodItemId: l.foodItemId,
      name: l.name,
      logDate: new Date(toDate),
      mealType: l.mealType,
      servingQty: l.servingQty,
      servingSizeG: l.servingSizeG,
      totalCalories: l.totalCalories,
      totalProteinG: l.totalProteinG,
      totalCarbsG: l.totalCarbsG,
      totalFatG: l.totalFatG,
      totalFiberG: l.totalFiberG,
      totalSugarG: l.totalSugarG,
      notes: l.notes,
    })),
  });
  await snapshotTargets(fastify, userId, [toDate]);
  return { copied: count };
}

export async function deleteLogEntry(fastify: FastifyInstance, userId: string, logId: string) {
  const existing = await fastify.prisma.foodLog.findUnique({ where: { id: logId } });
  if (!existing) throw new NotFoundError('Food log entry');
  if (existing.userId !== userId) throw new ForbiddenError();

  await fastify.prisma.foodLog.delete({ where: { id: logId } });
}
