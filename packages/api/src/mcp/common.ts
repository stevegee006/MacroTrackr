import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { TokenArea } from '@macrotracker/shared';
import { addDaysIso } from '@macrotracker/shared';
import { userToday } from '../services/daily-target.service.js';
import { ValidationError } from '../utils/errors.js';

/** What a tool runs with: the signed-in user behind the token. */
export interface ToolContext {
  fastify: FastifyInstance;
  userId: string;
}

export interface McpTool {
  name: string;
  title: string;
  description: string;
  /** The token area and level the tool needs; it isn't listed without them. */
  need: [TokenArea, 'view' | 'change'];
  /** Changes data (false: read-only). */
  write?: boolean;
  /** Deletes something. */
  destructive?: boolean;
  schema: z.ZodRawShape;
  handler: (ctx: ToolContext, args: any) => Promise<unknown>;
}

/** Typed helper: the handler sees the schema's parsed arguments. */
export function tool<S extends z.ZodRawShape>(def: {
  name: string;
  title: string;
  description: string;
  need: [TokenArea, 'view' | 'change'];
  write?: boolean;
  destructive?: boolean;
  schema: S;
  handler: (ctx: ToolContext, args: z.objectOutputType<S, z.ZodTypeAny>) => Promise<unknown>;
}): McpTool {
  return def as McpTool;
}

// ─── Shared argument shapes ──────────────────────────────────────

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
export const optDate = (what = 'Day') =>
  isoDate.optional().describe(`${what}, YYYY-MM-DD. Default: today in the user's time zone.`);

export const MEALS = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'] as const;
export const mealArg = z
  .preprocess((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v), z.enum(MEALS))
  .describe('breakfast, lunch, dinner or snack');

export const dryRun = z
  .boolean()
  .optional()
  .describe('true: check and show what would be saved, without saving. Use it when you had to guess anything.');

/** The date argument, or the user's today. */
export async function dayOr(ctx: ToolContext, date: string | undefined) {
  return date ?? (await userToday(ctx.fastify, ctx.userId));
}

/** A from/to window: defaults to the `days` ending today, capped at `max` days. */
export async function windowOr(
  ctx: ToolContext,
  from: string | undefined,
  to: string | undefined,
  days: number,
  max: number,
) {
  const end = to ?? (await userToday(ctx.fastify, ctx.userId));
  const start = from ?? addDaysIso(end, -(days - 1));
  if (start > end) throw new ValidationError('`from` is after `to`.');
  const span = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;
  if (span > max) throw new ValidationError(`At most ${max} days at a time.`);
  return { from: start, to: end, days: span };
}

export const r1 = (n: number | null | undefined) => (n == null ? null : Math.round(n * 10) / 10);
export const r0 = (n: number | null | undefined) => (n == null ? null : Math.round(n));
export const dateKey = (d: Date) => d.toISOString().slice(0, 10);
export const KG_PER_LB = 0.45359237;
