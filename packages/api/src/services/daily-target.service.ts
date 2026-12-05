import type { FastifyInstance } from 'fastify';
import { dateInZone, type MacroTotals } from '@macrotracker/shared';

// Fiber and sugar targets aren't part of a plan yet; they are fixed.
const FIBER_TARGET_G = 30;
const SUGAR_TARGET_G = 50;

/** The user's targets right now (from the active plan, via the profile). */
export async function currentTargets(fastify: FastifyInstance, userId: string): Promise<MacroTotals> {
  const profile = await fastify.prisma.userProfile.findUnique({ where: { userId } });
  return {
    calories: profile?.targetCalories ?? 2000,
    proteinG: profile?.targetProteinG ?? 150,
    carbsG: profile?.targetCarbsG ?? 250,
    fatG: profile?.targetFatG ?? 65,
    fiberG: FIBER_TARGET_G,
    sugarG: SUGAR_TARGET_G,
  };
}

/** Today as YYYY-MM-DD in the user's timezone setting (UTC if unset). */
export async function userToday(fastify: FastifyInstance, userId: string): Promise<string> {
  const settings = await fastify.prisma.userSettings.findUnique({
    where: { userId },
    select: { timezone: true },
  });
  return dateInZone(new Date(), settings?.timezone ?? 'UTC');
}

/**
 * Record the current targets for `dates` (days food was just logged to).
 * Today and future days are kept in step with the current plan; a past day
 * keeps whatever it already has, and only gets the current targets if it has
 * no row yet.
 */
export async function snapshotTargets(fastify: FastifyInstance, userId: string, dates: string[]) {
  const unique = [...new Set(dates)];
  if (unique.length === 0) return;
  const [targets, today] = await Promise.all([currentTargets(fastify, userId), userToday(fastify, userId)]);
  const values = {
    calories: targets.calories,
    proteinG: targets.proteinG,
    carbsG: targets.carbsG,
    fatG: targets.fatG,
  };

  const pastDates = unique.filter((d) => d < today);
  const currentDates = unique.filter((d) => d >= today);

  await Promise.all([
    pastDates.length > 0
      ? fastify.prisma.dailyTarget.createMany({
          data: pastDates.map((d) => ({ userId, date: new Date(d), ...values })),
          skipDuplicates: true,
        })
      : null,
    ...currentDates.map((d) =>
      fastify.prisma.dailyTarget.upsert({
        where: { userId_date: { userId, date: new Date(d) } },
        create: { userId, date: new Date(d), ...values },
        update: values,
      }),
    ),
  ]);
}

/**
 * Targets for each day from `from` to `to`: a past day uses its snapshot (or
 * the current targets if it has none); today onwards uses the current
 * targets, so a plan change shows up straight away.
 */
export async function targetsForRange(
  fastify: FastifyInstance,
  userId: string,
  from: string,
  to: string,
): Promise<(date: string) => MacroTotals> {
  const [current, today, rows] = await Promise.all([
    currentTargets(fastify, userId),
    userToday(fastify, userId),
    fastify.prisma.dailyTarget.findMany({
      where: { userId, date: { gte: new Date(from), lte: new Date(to) } },
    }),
  ]);
  const byDate = new Map(rows.map((r) => [r.date.toISOString().slice(0, 10), r]));

  return (date: string) => {
    const row = date < today ? byDate.get(date) : undefined;
    if (!row) return current;
    return {
      calories: row.calories,
      proteinG: row.proteinG,
      carbsG: row.carbsG,
      fatG: row.fatG,
      fiberG: FIBER_TARGET_G,
      sugarG: SUGAR_TARGET_G,
    };
  };
}
