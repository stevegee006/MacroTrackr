import type { FastifyInstance } from 'fastify';
import { addDaysIso, computeStreak, type StreakStatus } from '@macrotracker/shared';
import { ValidationError } from '../utils/errors.js';

const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * `today` comes from the client (the user's local date). Accept it only
 * within a day either side of the server's UTC date, which covers every
 * timezone.
 */
export function checkToday(today: string) {
  const utc = iso(new Date());
  if (today < addDaysIso(utc, -1) || today > addDaysIso(utc, 1)) {
    throw new ValidationError('Invalid date for today.');
  }
}

async function load(fastify: FastifyInstance, userId: string) {
  const [logs, recoveries] = await Promise.all([
    fastify.prisma.foodLog.findMany({
      where: { userId },
      distinct: ['logDate'],
      select: { logDate: true },
    }),
    fastify.prisma.streakRecovery.findMany({ where: { userId }, select: { date: true } }),
  ]);
  return { logged: logs.map((l) => iso(l.logDate)), recovered: recoveries.map((r) => iso(r.date)) };
}

export async function getStreak(fastify: FastifyInstance, userId: string, today: string): Promise<StreakStatus> {
  checkToday(today);
  const { logged, recovered } = await load(fastify, userId);
  return computeStreak(logged, recovered, today);
}

/** Spend tokens on the gap the status offers, then return the new status. */
export async function restoreStreak(fastify: FastifyInstance, userId: string, today: string): Promise<StreakStatus> {
  checkToday(today);
  const { logged, recovered } = await load(fastify, userId);
  const offer = computeStreak(logged, recovered, today).restore;
  if (!offer) throw new ValidationError('There is no streak to restore.');
  await fastify.prisma.streakRecovery.createMany({
    data: offer.dates.map((d) => ({ userId, date: new Date(d) })),
    skipDuplicates: true,
  });
  return computeStreak(logged, [...recovered, ...offer.dates], today);
}
