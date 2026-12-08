import { z } from 'zod';
import type { BodyMeasurement } from '@prisma/client';
import * as measurements from '../../services/measurement.service.js';
import { dateKey, dayOr, dryRun, isoDate, KG_PER_LB, optDate, r1, tool, windowOr, type ToolContext } from '../common.js';

const CM_FIELDS = ['waist', 'hip', 'abdomen', 'chest', 'neck', 'shoulder', 'thighR', 'thighL', 'bicepR', 'bicepL', 'calfR', 'calfL'] as const;

async function prefersPounds(ctx: ToolContext) {
  const s = await ctx.fastify.prisma.userSettings.findUnique({ where: { userId: ctx.userId }, select: { preferredUnits: true } });
  return s?.preferredUnits === 'IMPERIAL';
}

const weightOut = (kg: number, lb: boolean) => (lb ? { kg: r1(kg), lb: r1(kg / KG_PER_LB) } : { kg: r1(kg) });

const getWeight = tool({
  name: 'get_weight',
  title: 'Weight',
  description:
    'Weigh-ins over a period (default the last 90 days, at most 730), the latest, and the change over the period and per week. In kg, and lb too when the user uses imperial units.',
  need: ['body', 'view'],
  schema: { from: isoDate.optional(), to: isoDate.optional() },
  handler: async (ctx, { from, to }) => {
    const w = await windowOr(ctx, from, to, 90, 730);
    const [rows, lb, profile] = await Promise.all([
      measurements.getMeasurementRange(ctx.fastify, ctx.userId, w.from, w.to),
      prefersPounds(ctx),
      ctx.fastify.prisma.userProfile.findUnique({ where: { userId: ctx.userId }, select: { goal: true, weightKg: true } }),
    ]);
    // One value per day: the last one recorded.
    const byDay = new Map<string, number>();
    for (const m of rows) if (m.weightKg != null) byDay.set(dateKey(m.measuredAt), m.weightKg);
    const days = [...byDay.entries()].map(([date, kg]) => ({ date, ...weightOut(kg, lb) }));
    const first = days[0];
    const last = days.at(-1);
    const spanWeeks = first && last ? (Date.parse(last.date) - Date.parse(first.date)) / (7 * 86_400_000) : 0;
    const change = first && last ? last.kg! - first.kg! : null;
    return {
      from: w.from,
      to: w.to,
      units: lb ? 'imperial' : 'metric',
      goal: profile?.goal ?? null,
      latest: last ?? (profile?.weightKg ? { date: null, ...weightOut(profile.weightKg, lb) } : null),
      change_over_period: change == null ? null : weightOut(change, lb),
      change_per_week: change != null && spanWeeks >= 1 ? weightOut(change / spanWeeks, lb) : null,
      weigh_ins: days,
    };
  },
});

function measurementOut(m: BodyMeasurement) {
  const out: Record<string, unknown> = { date: dateKey(m.measuredAt) };
  for (const f of CM_FIELDS) if (m[f] != null) out[`${f}_cm`] = r1(m[f]);
  if (m.weightKg != null) out.weight_kg = r1(m.weightKg);
  if (m.bodyFatPct != null) out.body_fat_pct = r1(m.bodyFatPct);
  if (m.leanMassKg != null) out.lean_mass_kg = r1(m.leanMassKg);
  if (m.notes) out.notes = m.notes;
  return out;
}

const getMeasurements = tool({
  name: 'get_measurements',
  title: 'Body measurements',
  description: 'Body measurements (waist, hip, chest… in cm, body fat %, lean mass) over a period (default 180 days, at most 730).',
  need: ['body', 'view'],
  schema: { from: isoDate.optional(), to: isoDate.optional() },
  handler: async (ctx, { from, to }) => {
    const w = await windowOr(ctx, from, to, 180, 730);
    const rows = await measurements.getMeasurementRange(ctx.fastify, ctx.userId, w.from, w.to);
    return { from: w.from, to: w.to, measurements: rows.map(measurementOut).filter((m) => Object.keys(m).length > 1) };
  },
});

const logWeight = tool({
  name: 'log_weight',
  title: 'Log a weigh-in',
  description: "Record body weight for a day (replaces that day's weight). Unit defaults to the user's preferred one.",
  need: ['body', 'change'],
  write: true,
  schema: {
    weight: z.number().positive().max(1500),
    unit: z.enum(['kg', 'lb']).optional(),
    date: optDate(),
    dry_run: dryRun,
  },
  handler: async (ctx, a) => {
    const day = await dayOr(ctx, a.date);
    const lb = await prefersPounds(ctx);
    const unit = a.unit ?? (lb ? 'lb' : 'kg');
    const kg = unit === 'lb' ? a.weight * KG_PER_LB : a.weight;
    if (kg < 20 || kg > 400) return { error: `${a.weight} ${unit} doesn't look like a body weight. Check the number and unit.` };
    if (a.dry_run) return { dry_run: true, would_record: { date: day, ...weightOut(kg, true) } };
    await measurements.recordWeight(ctx.fastify, ctx.userId, day, Math.round(kg * 100) / 100);
    ctx.fastify.log.info({ mcp: 'log_weight', userId: ctx.userId, date: day }, 'mcp write');
    return { recorded: { date: day, ...weightOut(kg, lb) } };
  },
});

const cm = z.number().positive().max(300).optional();
const logMeasurement = tool({
  name: 'log_measurement',
  title: 'Log body measurements',
  description: 'Record body measurements for a day, in cm (convert inches: × 2.54), and/or body fat %.',
  need: ['body', 'change'],
  write: true,
  schema: {
    date: optDate(),
    ...Object.fromEntries(CM_FIELDS.map((f) => [`${f}_cm`, cm])),
    body_fat_pct: z.number().positive().max(80).optional(),
    notes: z.string().max(500).optional(),
    dry_run: dryRun,
  } as Record<string, z.ZodTypeAny>,
  handler: async (ctx, a) => {
    const day = await dayOr(ctx, a.date as string | undefined);
    const data: Record<string, unknown> = { measuredAt: day, bodyFatPct: a.body_fat_pct, notes: a.notes };
    for (const f of CM_FIELDS) data[f] = a[`${f}_cm`];
    const given = Object.entries(data).filter(([k, v]) => v != null && k !== 'measuredAt' && k !== 'notes');
    if (!given.length) return { error: 'Give at least one measurement.' };
    if (a.dry_run) return { dry_run: true, would_record: Object.fromEntries(Object.entries(data).filter(([, v]) => v != null)) };
    const m = await measurements.createMeasurement(ctx.fastify, ctx.userId, data as any);
    ctx.fastify.log.info({ mcp: 'log_measurement', userId: ctx.userId, id: m.id }, 'mcp write');
    return { recorded: measurementOut(m) };
  },
});

export const BODY_TOOLS = [getWeight, getMeasurements, logWeight, logMeasurement];
