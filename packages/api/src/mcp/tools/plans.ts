import { z } from 'zod';
import { currentTargets } from '../../services/daily-target.service.js';
import { listMacroPlans } from '../../services/macro-plan.service.js';
import { listMealPlans } from '../../services/meal-plan.service.js';
import { updateProfile } from '../../services/user.service.js';
import { dryRun, r0, tool } from '../common.js';

const targetsOut = (t: Awaited<ReturnType<typeof currentTargets>>) => ({
  calories: r0(t.calories),
  protein_g: r0(t.proteinG),
  carbs_g: r0(t.carbsG),
  fat_g: r0(t.fatG),
  fiber_g: r0(t.fiberG),
  sugar_g: r0(t.sugarG),
});

const getTargets = tool({
  name: 'get_targets',
  title: 'Targets and plans',
  description:
    "The user's daily targets now (calories, protein, carbs, fat; fiber and sugar are fixed at 30 g and 50 g), their goal, the active macro plan and their meal plans.",
  need: ['plans', 'view'],
  schema: {},
  handler: async (ctx) => {
    const [targets, profile, macroPlans, mealPlans] = await Promise.all([
      currentTargets(ctx.fastify, ctx.userId),
      ctx.fastify.prisma.userProfile.findUnique({ where: { userId: ctx.userId }, select: { goal: true, activityLevel: true } }),
      listMacroPlans(ctx.fastify, ctx.userId),
      listMealPlans(ctx.fastify, ctx.userId),
    ]);
    const active = macroPlans.find((p) => p.isActive);
    return {
      targets: targetsOut(targets),
      goal: profile?.goal ?? null,
      activity_level: profile?.activityLevel ?? null,
      active_macro_plan: active
        ? { id: active.id, name: active.name, goal: active.goal, calories: active.targetCalories, protein_g: active.targetProteinG, carbs_g: active.targetCarbsG, fat_g: active.targetFatG, reasoning: active.reasoning }
        : null,
      meal_plans: mealPlans.map((p) => ({ id: p.id, name: p.name, created_at: p.createdAt })),
    };
  },
});

const setTargets = tool({
  name: 'set_targets',
  title: 'Change daily targets',
  description:
    'Change the daily calorie and macro targets (the same as Edit targets in the app). Only what you pass changes. Check that protein × 4 + carbs × 4 + fat × 9 roughly equals the calories, and agree the numbers with the user first.',
  need: ['plans', 'change'],
  write: true,
  schema: {
    calories: z.number().int().positive().max(10000).optional(),
    protein_g: z.number().int().nonnegative().max(1000).optional(),
    carbs_g: z.number().int().nonnegative().max(2000).optional(),
    fat_g: z.number().int().nonnegative().max(1000).optional(),
    dry_run: dryRun,
  },
  handler: async (ctx, a) => {
    const before = await currentTargets(ctx.fastify, ctx.userId);
    const update = {
      ...(a.calories != null ? { targetCalories: a.calories } : {}),
      ...(a.protein_g != null ? { targetProteinG: a.protein_g } : {}),
      ...(a.carbs_g != null ? { targetCarbsG: a.carbs_g } : {}),
      ...(a.fat_g != null ? { targetFatG: a.fat_g } : {}),
    };
    if (!Object.keys(update).length) return { error: 'Pass at least one target.' };
    const after = {
      ...before,
      calories: a.calories ?? before.calories,
      proteinG: a.protein_g ?? before.proteinG,
      carbsG: a.carbs_g ?? before.carbsG,
      fatG: a.fat_g ?? before.fatG,
    };
    const fromMacros = Math.round(after.proteinG * 4 + after.carbsG * 4 + after.fatG * 9);
    const check = { calories_from_macros: fromMacros, differs_by: fromMacros - after.calories };
    if (a.dry_run) return { dry_run: true, before: targetsOut(before), after: targetsOut(after), ...check };
    await updateProfile(ctx.fastify, ctx.userId, update);
    ctx.fastify.log.info({ mcp: 'set_targets', userId: ctx.userId }, 'mcp write');
    return { before: targetsOut(before), after: targetsOut(after), ...check };
  },
});

export const PLAN_TOOLS = [getTargets, setTargets];
