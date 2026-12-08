import type { FastifyInstance } from 'fastify';
import { NotFoundError, ForbiddenError } from '../utils/errors.js';

export async function createMeasurement(
  fastify: FastifyInstance,
  userId: string,
  data: {
    measuredAt: string;
    waist?: number | null;
    hip?: number | null;
    abdomen?: number | null;
    chest?: number | null;
    thighR?: number | null;
    thighL?: number | null;
    bicepR?: number | null;
    bicepL?: number | null;
    neck?: number | null;
    calfR?: number | null;
    calfL?: number | null;
    shoulder?: number | null;
    weightKg?: number | null;
    bodyFatPct?: number | null;
    leanMassKg?: number | null;
    notes?: string;
  },
) {
  const entry = await fastify.prisma.bodyMeasurement.create({
    data: {
      userId,
      measuredAt: new Date(data.measuredAt + 'T00:00:00Z'),
      waist: data.waist ?? null,
      hip: data.hip ?? null,
      abdomen: data.abdomen ?? null,
      chest: data.chest ?? null,
      thighR: data.thighR ?? null,
      thighL: data.thighL ?? null,
      bicepR: data.bicepR ?? null,
      bicepL: data.bicepL ?? null,
      neck: data.neck ?? null,
      calfR: data.calfR ?? null,
      calfL: data.calfL ?? null,
      shoulder: data.shoulder ?? null,
      weightKg: data.weightKg ?? null,
      bodyFatPct: data.bodyFatPct ?? null,
      leanMassKg: data.leanMassKg ?? null,
      notes: data.notes ?? null,
    },
  });

  // Profile weight follows the latest weigh-in (a back-dated entry doesn't
  // replace a newer one).
  if (data.weightKg) await syncProfileWeight(fastify, userId);

  return entry;
}

export async function getMeasurements(
  fastify: FastifyInstance,
  userId: string,
  page: number,
  limit: number,
) {
  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    fastify.prisma.bodyMeasurement.findMany({
      where: { userId },
      orderBy: { measuredAt: 'desc' },
      skip,
      take: limit,
    }),
    fastify.prisma.bodyMeasurement.count({ where: { userId } }),
  ]);
  return { data: items, meta: { page, totalPages: Math.ceil(total / limit) || 1 } };
}

export async function getMeasurementRange(
  fastify: FastifyInstance,
  userId: string,
  from: string,
  to: string,
) {
  return fastify.prisma.bodyMeasurement.findMany({
    where: {
      userId,
      measuredAt: {
        gte: new Date(from + 'T00:00:00Z'),
        lte: new Date(to + 'T23:59:59Z'),
      },
    },
    orderBy: { measuredAt: 'asc' },
  });
}

export async function deleteMeasurement(
  fastify: FastifyInstance,
  userId: string,
  id: string,
) {
  const entry = await fastify.prisma.bodyMeasurement.findUnique({ where: { id } });
  if (!entry) throw new NotFoundError('Measurement');
  if (entry.userId !== userId) throw new ForbiddenError('Not your measurement');
  await fastify.prisma.bodyMeasurement.delete({ where: { id } });
}

type BodyFields = { weightKg?: number | null; bodyFatPct?: number | null; leanMassKg?: number | null };

/** Keep the profile's weight in step with the latest weighed measurement. */
async function syncProfileWeight(fastify: FastifyInstance, userId: string) {
  const latest = await fastify.prisma.bodyMeasurement.findFirst({
    where: { userId, weightKg: { not: null } },
    orderBy: [{ measuredAt: 'desc' }, { createdAt: 'desc' }],
  });
  if (latest?.weightKg) {
    await fastify.prisma.userProfile.updateMany({ where: { userId }, data: { weightKg: latest.weightKg } });
  }
}

/**
 * Fill the body fields of the measurement for `date` (YYYY-MM-DD), creating
 * one if the day has none. With `overwrite` false only empty fields are
 * filled, so a value the user entered is never replaced. Returns whether
 * anything changed.
 */
async function fillDay(
  fastify: FastifyInstance,
  userId: string,
  date: string,
  values: BodyFields,
  overwrite: boolean,
): Promise<'created' | 'updated' | 'unchanged'> {
  const measuredAt = new Date(date + 'T00:00:00Z');
  const existing = await fastify.prisma.bodyMeasurement.findFirst({
    where: { userId, measuredAt },
    orderBy: { createdAt: 'desc' },
  });
  if (!existing) {
    await fastify.prisma.bodyMeasurement.create({
      data: {
        userId,
        measuredAt,
        weightKg: values.weightKg ?? null,
        bodyFatPct: values.bodyFatPct ?? null,
        leanMassKg: values.leanMassKg ?? null,
      },
    });
    return 'created';
  }
  const update: BodyFields = {};
  for (const key of ['weightKg', 'bodyFatPct', 'leanMassKg'] as const) {
    const v = values[key];
    if (v == null) continue;
    if (overwrite ? existing[key] !== v : existing[key] == null) update[key] = v;
  }
  if (Object.keys(update).length === 0) return 'unchanged';
  await fastify.prisma.bodyMeasurement.update({ where: { id: existing.id }, data: update });
  return 'updated';
}

/**
 * Import body data read from Apple Health (one record per day). Only empty
 * fields are filled; the profile weight follows the latest measurement.
 */
export async function importMeasurements(
  fastify: FastifyInstance,
  userId: string,
  records: ({ date: string } & BodyFields)[],
) {
  let created = 0;
  let updated = 0;
  for (const r of records) {
    const result = await fillDay(fastify, userId, r.date, r, false);
    if (result === 'created') created++;
    else if (result === 'updated') updated++;
  }
  if (created || updated) await syncProfileWeight(fastify, userId);
  return { created, updated };
}

/** Saving weight on the Profile records it as today's measurement. */
export async function recordProfileWeight(fastify: FastifyInstance, userId: string, date: string, weightKg: number) {
  await fillDay(fastify, userId, date, { weightKg }, true);
}

/** A weigh-in for `date` (merged into that day's measurement); the profile weight follows the latest. */
export async function recordWeight(fastify: FastifyInstance, userId: string, date: string, weightKg: number) {
  const result = await fillDay(fastify, userId, date, { weightKg }, true);
  await syncProfileWeight(fastify, userId);
  return result;
}
