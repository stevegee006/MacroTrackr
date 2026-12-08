import type { FastifyInstance } from 'fastify';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { scopeAllows, type TokenScopes } from '@macrotracker/shared';
import { AppError } from '../utils/errors.js';
import { ZodError } from 'zod';
import type { McpTool } from './common.js';
import { FOOD_TOOLS } from './tools/food.js';
import { BODY_TOOLS } from './tools/body.js';
import { PLAN_TOOLS } from './tools/plans.js';

export const MCP_VERSION = '1.0.0';
export const ALL_TOOLS: McpTool[] = [...FOOD_TOOLS, ...BODY_TOOLS, ...PLAN_TOOLS];

/** What the assistant reads once when it connects: how the tools fit together. */
export const INSTRUCTIONS = [
  "MacroTrackr is the user's own food and macro tracker: what they ate, their daily targets, weight and body measurements.",
  'Read before you advise: get_day for a day (every item, totals, targets, what is left), review_period for a week or a month (averages, days on target, which foods carried the calories, protein and sugar), get_targets for their plan, get_weight for the trend.',
  'When asked for feedback, be specific: name the foods and meals behind a number, compare with their targets, and suggest swaps from foods they already eat (list_recent_foods).',
  'To log what they ate: find each food with search_foods (or list_recent_foods for usuals), then log_food with its food_id and grams or servings. Use quick_add only when nothing fits, like a restaurant meal with only calories. If you had to guess a food or an amount, call with dry_run: true, show the user, and save once they agree.',
  "Dates are YYYY-MM-DD in the user's time zone and default to today. Food amounts are grams; weight follows the user's unit.",
  'Delete only after the user says yes. A tool that is missing was not granted: the user picks what you may see and change when they connect MacroTrackr.',
].join(' ');

/** An MCP server for one user, with the tools their token's scopes allow. */
export function buildMcpServer(fastify: FastifyInstance, userId: string, scopes: TokenScopes) {
  const server = new McpServer(
    { name: 'macrotrackr', title: 'MacroTrackr', version: MCP_VERSION },
    { instructions: INSTRUCTIONS },
  );
  for (const t of ALL_TOOLS) {
    if (!scopeAllows(scopes, t.need[0], t.need[1])) continue;
    server.registerTool(
      t.name,
      {
        title: t.title,
        description: t.description,
        inputSchema: t.schema,
        annotations: {
          title: t.title,
          readOnlyHint: !t.write,
          destructiveHint: !!t.destructive,
          idempotentHint: !t.write,
          openWorldHint: t.name === 'search_foods',
        },
      },
      async (args: unknown) => {
        try {
          const result = await t.handler({ fastify, userId }, args ?? {});
          return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
        } catch (err) {
          const message =
            err instanceof AppError
              ? `${err.code}: ${err.message}`
              : err instanceof ZodError
                ? `VALIDATION_ERROR: ${err.errors.map((e) => `${e.path.join('.')} ${e.message}`).join('; ')}`
                : 'INTERNAL_ERROR: something went wrong on the MacroTrackr server';
          if (!(err instanceof AppError) && !(err instanceof ZodError)) fastify.log.error({ err, tool: t.name }, 'mcp tool failed');
          return { isError: true, content: [{ type: 'text' as const, text: message }] };
        }
      },
    );
  }
  return server;
}
