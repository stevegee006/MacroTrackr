import { z } from 'zod';
import type { FoodItem, FoodLog } from '@prisma/client';
import { adherenceBucket, ADHERENCE_LABELS, recipeFood, type MacroTotals } from '@macrotracker/shared';
import * as foodLog from '../../services/food-log.service.js';
import * as food from '../../services/food.service.js';
import * as recipes from '../../services/recipe.service.js';
import { getStreak } from '../../services/streak.service.js';
import { targetsForRange } from '../../services/daily-target.service.js';
import { NotFoundError, ValidationError } from '../../utils/errors.js';
import {
  dateKey,
  dayOr,
  dryRun,
  isoDate,
  mealArg,
  optDate,
  r0,
  r1,
  tool,
  windowOr,
  type ToolContext,
} from '../common.js';
import { addDaysIso } from '@macrotracker/shared';

// ─── Shapes the assistant sees ───────────────────────────────────

type LogWithFood = FoodLog & { foodItem: Pick<FoodItem, 'name' | 'brand'> | null };

function entryOut(e: LogWithFood) {
  const grams = e.servingSizeG > 0 ? r0(e.servingSizeG * e.servingQty) : null;
  return {
    entry_id: e.id,
    meal: e.mealType.toLowerCase(),
    name: e.foodItem?.name ?? e.name ?? 'Quick add',
    brand: e.foodItem?.brand ?? null,
    quick_add: !e.foodItemId,
    servings: e.servingSizeG > 0 ? e.servingQty : null,
    serving_g: e.servingSizeG > 0 ? r1(e.servingSizeG) : null,
    grams,
    calories: r0(e.totalCalories),
    protein_g: r1(e.totalProteinG),
    carbs_g: r1(e.totalCarbsG),
    fat_g: r1(e.totalFatG),
    fiber_g: r1(e.totalFiberG),
    sugar_g: r1(e.totalSugarG),
    notes: e.notes ?? undefined,
  };
}

function foodOut(f: FoodItem) {
  return {
    food_id: f.id,
    name: f.name,
    brand: f.brand,
    source: f.source,
    is_recipe: f.source === 'RECIPE',
    serving_g: r1(f.servingSizeG),
    per_100g: {
      calories: r0(f.caloriesPer100g),
      protein_g: r1(f.proteinPer100g),
      carbs_g: r1(f.carbsPer100g),
      fat_g: r1(f.fatPer100g),
      fiber_g: r1(f.fiberPer100g),
      sugar_g: r1(f.sugarPer100g),
    },
    per_serving: macrosFor(f, f.servingSizeG),
  };
}

function macrosFor(f: Pick<FoodItem, 'caloriesPer100g' | 'proteinPer100g' | 'carbsPer100g' | 'fatPer100g' | 'fiberPer100g' | 'sugarPer100g'>, grams: number) {
  const k = grams / 100;
  return {
    calories: r0(f.caloriesPer100g * k),
    protein_g: r1(f.proteinPer100g * k),
    carbs_g: r1(f.carbsPer100g * k),
    fat_g: r1(f.fatPer100g * k),
    fiber_g: f.fiberPer100g == null ? null : r1(f.fiberPer100g * k),
    sugar_g: f.sugarPer100g == null ? null : r1(f.sugarPer100g * k),
  };
}

const totalsOut = (t: MacroTotals) => ({
  calories: r0(t.calories),
  protein_g: r0(t.proteinG),
  carbs_g: r0(t.carbsG),
  fat_g: r0(t.fatG),
  fiber_g: r0(t.fiberG),
  sugar_g: r0(t.sugarG),
});

function remainingOut(totals: MacroTotals, targets: MacroTotals) {
  const left = (a: number, b: number) => r0(b - a);
  return {
    calories: left(totals.calories, targets.calories),
    protein_g: left(totals.proteinG, targets.proteinG),
    carbs_g: left(totals.carbsG, targets.carbsG),
    fat_g: left(totals.fatG, targets.fatG),
    fiber_g: left(totals.fiberG, targets.fiberG),
    sugar_g: left(totals.sugarG, targets.sugarG),
  };
}

// ─── Foods from OpenFoodFacts / USDA ─────────────────────────────
// search_foods remembers external results for a few hours, so log_food and
// create_recipe can take their ids ("off:…", "usda:…") and import on use.

const EXT_TTL_S = 6 * 60 * 60;
const extKey = (id: string) => `mcp:ext:${id}`;

async function rememberExternal(ctx: ToolContext, results: food.ExternalSearchResult[]) {
  const pipe = ctx.fastify.redis.pipeline();
  for (const r of results) pipe.set(extKey(externalId(r)), JSON.stringify(r), 'EX', EXT_TTL_S);
  await pipe.exec();
}

const externalId = (r: food.ExternalSearchResult) => `${r.source === 'USDA' ? 'usda' : 'off'}:${r.id}`;

/** A food the user may log, by our id or a remembered external id (imported on first use). */
async function resolveFood(ctx: ToolContext, id: string): Promise<FoodItem> {
  if (/^(off|usda):/.test(id)) {
    const raw = await ctx.fastify.redis.get(extKey(id));
    if (!raw) throw new ValidationError(`Unknown or expired food id ${id}. Search for it again with search_foods.`);
    const r = JSON.parse(raw) as food.ExternalSearchResult;
    if (r.source === 'USDA') {
      return food.importUsdaFood(ctx.fastify, { ...r, fdcId: Number(r.id), dataType: 'mcp' } as any) as Promise<FoodItem>;
    }
    return food.importOffFood(ctx.fastify, { ...r, code: r.id, imageUrl: null } as any) as Promise<FoodItem>;
  }
  if (!z.string().uuid().safeParse(id).success) throw new ValidationError(`Not a food id: ${id}. Use search_foods.`);
  return food.getFoodById(ctx.fastify, ctx.userId, id) as Promise<FoodItem>;
}

/** Serving from the arguments: total grams, or servings of `serving_g` (default: the food's serving). */
function servingFrom(f: FoodItem, args: { grams?: number; servings?: number; serving_g?: number }) {
  if (args.grams != null) return { servingQty: 1, servingSizeG: args.grams };
  return { servingQty: args.servings ?? 1, servingSizeG: args.serving_g ?? f.servingSizeG };
}

// ─── Tools ───────────────────────────────────────────────────────

const getDay = tool({
  name: 'get_day',
  title: 'Day of food',
  description:
    "Everything logged on one day, by meal (each item's serving and macros, with entry ids), the day's totals, the targets and what's left. Use it to give feedback on a day or before changing an entry.",
  need: ['food', 'view'],
  schema: { date: optDate() },
  handler: async (ctx, { date }) => {
    const day = await dayOr(ctx, date);
    const [entries, summary] = await Promise.all([
      foodLog.getLogByDate(ctx.fastify, ctx.userId, day),
      foodLog.getDailySummary(ctx.fastify, ctx.userId, day),
    ]);
    const meals: Record<string, ReturnType<typeof entryOut>[]> = { breakfast: [], lunch: [], dinner: [], snack: [] };
    for (const e of entries) meals[e.mealType.toLowerCase()].push(entryOut(e));
    return {
      date: day,
      totals: totalsOut(summary.totals),
      targets: totalsOut(summary.targets),
      remaining: remainingOut(summary.totals, summary.targets),
      day_rating: ADHERENCE_LABELS[adherenceBucket(summary.totals.calories, summary.targets.calories, summary.entries)],
      meals,
    };
  },
});

const reviewPeriod = tool({
  name: 'review_period',
  title: 'Review a period',
  description:
    'How eating went over a stretch of days (default the last 7, at most 92): each day against its targets, averages over logged days, days on target, which foods supplied the most calories, protein and sugar, and calories by meal. Set include_entries for every item (at most 14 days). Use it for "how did I do this week" and for advice.',
  need: ['food', 'view'],
  schema: {
    from: isoDate.optional().describe('First day, YYYY-MM-DD.'),
    to: isoDate.optional().describe("Last day, YYYY-MM-DD. Default: today."),
    include_entries: z.boolean().optional().describe('Also list every logged item per day (14 days at most).'),
  },
  handler: async (ctx, { from, to, include_entries }) => {
    const w = await windowOr(ctx, from, to, 7, 92);
    if (include_entries && w.days > 14) throw new ValidationError('include_entries covers 14 days at most.');
    const [entries, targetsFor] = await Promise.all([
      foodLog.getLogEntriesForExport(ctx.fastify, ctx.userId, w.from, w.to),
      targetsForRange(ctx.fastify, ctx.userId, w.from, w.to),
    ]);

    const byDay = new Map<string, LogWithFood[]>();
    for (const e of entries) {
      const k = dateKey(e.logDate);
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k)!.push(e as LogWithFood);
    }

    const zero = (): MacroTotals => ({ calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, sugarG: 0 });
    const add = (t: MacroTotals, e: FoodLog) => {
      t.calories += e.totalCalories;
      t.proteinG += e.totalProteinG;
      t.carbsG += e.totalCarbsG;
      t.fatG += e.totalFatG;
      t.fiberG += e.totalFiberG ?? 0;
      t.sugarG += e.totalSugarG ?? 0;
    };

    const days = [];
    const sum = zero();
    const targetSum = zero();
    const ratings: Record<string, number> = {};
    let logged = 0;
    for (let d = w.from; d <= w.to; d = addDaysIso(d, 1)) {
      const list = byDay.get(d) ?? [];
      const t = zero();
      list.forEach((e) => add(t, e));
      const targets = targetsFor(d);
      const rating = ADHERENCE_LABELS[adherenceBucket(t.calories, targets.calories, list.length)];
      if (list.length) {
        logged++;
        (Object.keys(sum) as (keyof MacroTotals)[]).forEach((k) => {
          sum[k] += t[k];
          targetSum[k] += targets[k];
        });
        ratings[rating] = (ratings[rating] ?? 0) + 1;
      }
      days.push({
        date: d,
        logged: list.length > 0,
        items: list.length,
        totals: totalsOut(t),
        targets: totalsOut(targets),
        rating,
        ...(include_entries ? { entries: list.map(entryOut) } : {}),
      });
    }

    // Which foods carried the period.
    const foods = new Map<string, { name: string; times: number; calories: number; protein_g: number; sugar_g: number }>();
    const byMeal: Record<string, number> = { breakfast: 0, lunch: 0, dinner: 0, snack: 0 };
    for (const e of entries as LogWithFood[]) {
      const name = e.foodItem?.name ?? e.name ?? 'Quick add';
      const f = foods.get(name) ?? { name, times: 0, calories: 0, protein_g: 0, sugar_g: 0 };
      f.times++;
      f.calories += e.totalCalories;
      f.protein_g += e.totalProteinG;
      f.sugar_g += e.totalSugarG ?? 0;
      foods.set(name, f);
      byMeal[e.mealType.toLowerCase()] += e.totalCalories;
    }
    const top = (key: 'calories' | 'protein_g' | 'sugar_g', n: number) =>
      [...foods.values()]
        .filter((f) => f[key] > 0)
        .sort((a, b) => b[key] - a[key])
        .slice(0, n)
        .map((f) => ({ name: f.name, times: f.times, calories: r0(f.calories), protein_g: r0(f.protein_g), sugar_g: r0(f.sugar_g) }));
    const avg = (t: MacroTotals) =>
      logged ? totalsOut(Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v / logged])) as unknown as MacroTotals) : null;

    return {
      from: w.from,
      to: w.to,
      days_in_period: w.days,
      days_logged: logged,
      average_per_logged_day: avg(sum),
      average_target: avg(targetSum),
      day_ratings: ratings,
      average_calories_by_meal: logged
        ? Object.fromEntries(Object.entries(byMeal).map(([m, c]) => [m, r0(c / logged)]))
        : null,
      top_foods_by_calories: top('calories', 10),
      top_foods_by_protein: top('protein_g', 5),
      top_foods_by_sugar: top('sugar_g', 5),
      days,
    };
  },
});

const listRecentFoods = tool({
  name: 'list_recent_foods',
  title: 'Recent and frequent foods',
  description:
    "Foods the user logged lately and most often (last 30 days), with the serving they usually have. Check here first when they name something they eat a lot: \"my usual oats\".",
  need: ['food', 'view'],
  schema: { limit: z.number().int().min(1).max(30).optional().describe('How many of each (default 15).') },
  handler: async (ctx, { limit }) => {
    const n = limit ?? 15;
    const [recent, frequent] = await Promise.all([
      foodLog.getRecentFoods(ctx.fastify, ctx.userId, n),
      foodLog.getFrequentFoods(ctx.fastify, ctx.userId, undefined, 30, n),
    ]);
    return {
      recent: recent.map((r) => ({ ...foodOut(r.foodItem as FoodItem), last_servings: r.servingQty, last_serving_g: r1(r.servingSizeG) })),
      frequent,
    };
  },
});

const searchFoods = tool({
  name: 'search_foods',
  title: 'Search foods',
  description:
    'Find foods by name or brand: the user\'s own foods and recipes and this server\'s library first, then OpenFoodFacts and USDA when there are few matches. Returns food ids for log_food and create_recipe, with nutrition per 100 g and per serving. External ids ("off:…", "usda:…") work for a few hours.',
  need: ['food', 'view'],
  schema: {
    query: z.string().trim().min(1).max(200),
    limit: z.number().int().min(1).max(25).optional().describe('Default 10.'),
    include_external: z.boolean().optional().describe('Search OpenFoodFacts/USDA too when local matches are few (default true).'),
  },
  handler: async (ctx, { query, limit, include_external }) => {
    const n = limit ?? 10;
    const local = await food.searchFood(ctx.fastify, ctx.userId, query, 1, n);
    const out: { local: ReturnType<typeof foodOut>[]; external?: unknown[] } = {
      local: (local.data as FoodItem[]).map(foodOut),
    };
    if (include_external !== false && local.data.length < 5) {
      const ext = await food.searchExternalFoods(ctx.fastify, query, n).catch(() => []);
      await rememberExternal(ctx, ext);
      out.external = ext.map((r) => ({
        food_id: externalId(r),
        name: r.name,
        brand: r.brand,
        source: r.source,
        serving_g: r1(r.servingSizeG),
        per_100g: {
          calories: r0(r.caloriesPer100g),
          protein_g: r1(r.proteinPer100g),
          carbs_g: r1(r.carbsPer100g),
          fat_g: r1(r.fatPer100g),
          fiber_g: r1(r.fiberPer100g),
          sugar_g: r1(r.sugarPer100g),
        },
        per_serving: macrosFor(r, r.servingSizeG),
      }));
    }
    return out;
  },
});

const getFood = tool({
  name: 'get_food',
  title: 'Food details',
  description: 'One food by its id, with nutrition per 100 g and per serving.',
  need: ['food', 'view'],
  schema: { food_id: z.string().min(1) },
  handler: async (ctx, { food_id }) => {
    if (/^(off|usda):/.test(food_id)) {
      const raw = await ctx.fastify.redis.get(extKey(food_id));
      if (!raw) throw new NotFoundError('Food');
      return { food_id, ...JSON.parse(raw) };
    }
    return foodOut(await resolveFood(ctx, food_id));
  },
});

function recipeOut(r: Awaited<ReturnType<typeof recipes.getRecipe>>) {
  return {
    recipe_id: r.id,
    food_id: r.foodItemId,
    name: r.name,
    servings: r.servings,
    notes: r.notes,
    per_serving: macrosFor(r.foodItem, r.foodItem.servingSizeG),
    serving_g: r1(r.foodItem.servingSizeG),
    ingredients: r.ingredients.map((i) => ({ food_id: i.foodItemId, name: i.foodItem.name, grams: r1(i.grams) })),
  };
}

const listRecipes = tool({
  name: 'list_recipes',
  title: 'Recipes',
  description: "The user's recipes with nutrition per serving. A recipe's food_id logs one serving with log_food.",
  need: ['food', 'view'],
  schema: {},
  handler: async (ctx) => (await recipes.listRecipes(ctx.fastify, ctx.userId)).map((r) => recipeOut(r as any)),
});

const getRecipe = tool({
  name: 'get_recipe',
  title: 'Recipe details',
  description: 'One recipe with its ingredients and nutrition per serving.',
  need: ['food', 'view'],
  schema: { recipe_id: z.string().uuid() },
  handler: async (ctx, { recipe_id }) => recipeOut(await recipes.getRecipe(ctx.fastify, ctx.userId, recipe_id)),
});

const getStreakTool = tool({
  name: 'get_streak',
  title: 'Logging streak',
  description:
    'Days in a row with food logged, whether today is logged yet, recovery tokens (one per 21 days) and a missed day a token could still cover.',
  need: ['food', 'view'],
  schema: {},
  handler: async (ctx) => getStreak(ctx.fastify, ctx.userId, await dayOr(ctx, undefined)),
});

// ─── Writes ──────────────────────────────────────────────────────

const logFood = tool({
  name: 'log_food',
  title: 'Log a food',
  description:
    'Log a food from search_foods, list_recent_foods or a recipe to a meal. Give grams (total eaten), or servings (default 1) of serving_g (default the food\'s serving). Returns the entry and the day\'s new totals. Use dry_run: true to preview.',
  need: ['food', 'change'],
  write: true,
  schema: {
    food_id: z.string().min(1).describe('From search_foods, list_recent_foods or list_recipes.'),
    meal: mealArg,
    date: optDate(),
    grams: z.number().positive().max(10000).optional().describe('Total grams eaten (instead of servings).'),
    servings: z.number().positive().max(100).optional(),
    serving_g: z.number().positive().max(10000).optional().describe("Grams in one serving (default: the food's)."),
    notes: z.string().max(500).optional(),
    dry_run: dryRun,
  },
  handler: async (ctx, args) => {
    const day = await dayOr(ctx, args.date);
    const f = await resolveFood(ctx, args.food_id);
    const serving = servingFrom(f, args);
    const grams = serving.servingQty * serving.servingSizeG;
    if (args.dry_run) {
      return {
        dry_run: true,
        would_log: { date: day, meal: args.meal.toLowerCase(), name: f.name, brand: f.brand, grams: r0(grams), ...macrosFor(f, grams) },
      };
    }
    const entry = await foodLog.createLogEntry(ctx.fastify, ctx.userId, {
      foodItemId: f.id,
      logDate: day,
      mealType: args.meal,
      ...serving,
      notes: args.notes,
    });
    ctx.fastify.log.info({ mcp: 'log_food', userId: ctx.userId, entryId: entry.id }, 'mcp write');
    const summary = await foodLog.getDailySummary(ctx.fastify, ctx.userId, day);
    return { logged: entryOut(entry), day_totals: totalsOut(summary.totals), remaining: remainingOut(summary.totals, summary.targets) };
  },
});

const quickAdd = tool({
  name: 'quick_add',
  title: 'Quick add',
  description:
    'Log calories (and optionally protein, carbs, fat) with a name, without a saved food: a restaurant meal, or something search_foods can\'t find. Prefer log_food when the food exists.',
  need: ['food', 'change'],
  write: true,
  schema: {
    name: z.string().trim().min(1).max(255),
    calories: z.number().nonnegative().max(20000),
    protein_g: z.number().nonnegative().max(2000).optional(),
    carbs_g: z.number().nonnegative().max(2000).optional(),
    fat_g: z.number().nonnegative().max(2000).optional(),
    meal: mealArg,
    date: optDate(),
    notes: z.string().max(500).optional(),
    dry_run: dryRun,
  },
  handler: async (ctx, a) => {
    const day = await dayOr(ctx, a.date);
    const input = {
      name: a.name,
      logDate: day,
      mealType: a.meal,
      calories: a.calories,
      proteinG: a.protein_g,
      carbsG: a.carbs_g,
      fatG: a.fat_g,
      notes: a.notes,
    };
    if (a.dry_run) return { dry_run: true, would_log: { ...input, mealType: a.meal.toLowerCase() } };
    const entry = await foodLog.createLogEntry(ctx.fastify, ctx.userId, input);
    ctx.fastify.log.info({ mcp: 'quick_add', userId: ctx.userId, entryId: entry.id }, 'mcp write');
    const summary = await foodLog.getDailySummary(ctx.fastify, ctx.userId, day);
    return { logged: entryOut(entry), day_totals: totalsOut(summary.totals), remaining: remainingOut(summary.totals, summary.targets) };
  },
});

const updateEntry = tool({
  name: 'update_log_entry',
  title: 'Change a logged item',
  description:
    'Change one logged item (entry_id from get_day): move it to another meal or day, change the amount, or the notes. A quick add can also get a new name and macros.',
  need: ['food', 'change'],
  write: true,
  schema: {
    entry_id: z.string().uuid(),
    meal: mealArg.optional(),
    date: isoDate.optional(),
    grams: z.number().positive().max(10000).optional().describe('New total grams.'),
    servings: z.number().positive().max(100).optional(),
    notes: z.string().max(500).nullable().optional(),
    name: z.string().trim().min(1).max(255).optional().describe('Quick adds only.'),
    calories: z.number().nonnegative().max(20000).optional().describe('Quick adds only.'),
    protein_g: z.number().nonnegative().max(2000).optional(),
    carbs_g: z.number().nonnegative().max(2000).optional(),
    fat_g: z.number().nonnegative().max(2000).optional(),
  },
  handler: async (ctx, a) => {
    const entry = await foodLog.updateLogEntry(ctx.fastify, ctx.userId, a.entry_id, {
      mealType: a.meal,
      logDate: a.date,
      ...(a.grams != null ? { servingQty: 1, servingSizeG: a.grams } : {}),
      ...(a.servings != null ? { servingQty: a.servings } : {}),
      notes: a.notes,
      name: a.name,
      totalCalories: a.calories,
      totalProteinG: a.protein_g,
      totalCarbsG: a.carbs_g,
      totalFatG: a.fat_g,
    });
    ctx.fastify.log.info({ mcp: 'update_log_entry', userId: ctx.userId, entryId: entry.id }, 'mcp write');
    return { updated: entryOut(entry) };
  },
});

const deleteEntry = tool({
  name: 'delete_log_entry',
  title: 'Delete a logged item',
  description: 'Delete one logged item (entry_id from get_day). Only after the user has said yes; pass confirm: true.',
  need: ['food', 'change'],
  write: true,
  destructive: true,
  schema: {
    entry_id: z.string().uuid(),
    confirm: z.literal(true).describe('true, once the user agreed.'),
  },
  handler: async (ctx, { entry_id }) => {
    await foodLog.deleteLogEntry(ctx.fastify, ctx.userId, entry_id);
    ctx.fastify.log.info({ mcp: 'delete_log_entry', userId: ctx.userId, entryId: entry_id }, 'mcp write');
    return { deleted: entry_id };
  },
});

const createFood = tool({
  name: 'create_food',
  title: 'Create a food',
  description:
    'Add a food to the library when search_foods has nothing close, from a label or the user\'s numbers. Give nutrition per 100 g, or per serving with per: "serving". Returns its food_id for log_food.',
  need: ['food', 'change'],
  write: true,
  schema: {
    name: z.string().trim().min(1).max(255),
    brand: z.string().max(255).optional(),
    serving_g: z.number().positive().max(10000).describe('Grams in one serving.'),
    per: z.enum(['100g', 'serving']).optional().describe('What the numbers below are for (default 100g).'),
    calories: z.number().nonnegative().max(20000),
    protein_g: z.number().nonnegative().max(2000),
    carbs_g: z.number().nonnegative().max(2000),
    fat_g: z.number().nonnegative().max(2000),
    fiber_g: z.number().nonnegative().max(2000).optional(),
    sugar_g: z.number().nonnegative().max(2000).optional(),
    dry_run: dryRun,
  },
  handler: async (ctx, a) => {
    const k = a.per === 'serving' ? 100 / a.serving_g : 1;
    const per100 = (n: number | undefined) => (n == null ? null : Math.round(n * k * 10) / 10);
    const data = {
      name: a.name,
      brand: a.brand,
      servingSizeG: a.serving_g,
      servingUnit: 'g',
      caloriesPer100g: per100(a.calories)!,
      proteinPer100g: per100(a.protein_g)!,
      carbsPer100g: per100(a.carbs_g)!,
      fatPer100g: per100(a.fat_g)!,
      fiberPer100g: per100(a.fiber_g),
      sugarPer100g: per100(a.sugar_g),
    };
    if (a.dry_run) return { dry_run: true, would_create: data };
    const f = (await food.createFoodItem(ctx.fastify, data)) as FoodItem;
    ctx.fastify.log.info({ mcp: 'create_food', userId: ctx.userId, foodId: f.id }, 'mcp write');
    return { created: foodOut(f) };
  },
});

const createRecipe = tool({
  name: 'create_recipe',
  title: 'Create a recipe',
  description:
    'Save a recipe from foods (ids from search_foods) in grams, and how many servings it makes. Its nutrition per serving is worked out from the ingredients; log it afterwards with log_food and its food_id.',
  need: ['food', 'change'],
  write: true,
  schema: {
    name: z.string().trim().min(1).max(255),
    servings: z.number().positive().max(1000),
    ingredients: z
      .array(z.object({ food_id: z.string().min(1), grams: z.number().positive().max(100000) }))
      .min(1)
      .max(100),
    notes: z.string().max(5000).optional(),
    dry_run: dryRun,
  },
  handler: async (ctx, a) => {
    const foods = await Promise.all(a.ingredients.map((i) => resolveFood(ctx, i.food_id)));
    if (a.dry_run) {
      const dish = recipeFood(
        a.ingredients.map((i, n) => ({ grams: i.grams, food: foods[n] })),
        a.servings,
      );
      return {
        dry_run: true,
        would_create: {
          name: a.name,
          servings: a.servings,
          ingredients: a.ingredients.map((i, n) => ({ name: foods[n].name, grams: i.grams })),
          per_serving: macrosFor(dish, dish.servingSizeG),
        },
      };
    }
    const r = await recipes.createRecipe(ctx.fastify, ctx.userId, {
      name: a.name,
      servings: a.servings,
      notes: a.notes ?? null,
      ingredients: a.ingredients.map((i, n) => ({ foodItemId: foods[n].id, grams: i.grams })),
    });
    ctx.fastify.log.info({ mcp: 'create_recipe', userId: ctx.userId, recipeId: r.id }, 'mcp write');
    return { created: recipeOut(r as any) };
  },
});

export const FOOD_TOOLS = [
  getDay,
  reviewPeriod,
  listRecentFoods,
  searchFoods,
  getFood,
  listRecipes,
  getRecipe,
  getStreakTool,
  logFood,
  quickAdd,
  updateEntry,
  deleteEntry,
  createFood,
  createRecipe,
];
