import { z } from 'zod';

const logDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const mealType = z.enum(['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK']);

/** Log a saved food at a serving. */
export const createFoodLogFromFoodSchema = z.object({
  foodItemId: z.string().uuid(),
  logDate,
  mealType,
  servingQty: z.number().positive(),
  servingSizeG: z.number().positive(),
  notes: z.string().max(500).optional(),
});

/** Quick add: calories (and optionally macros) typed in, no saved food. */
export const createQuickFoodLogSchema = z.object({
  name: z.string().trim().min(1).max(255),
  logDate,
  mealType,
  calories: z.number().nonnegative().max(20000),
  proteinG: z.number().nonnegative().max(2000).optional(),
  carbsG: z.number().nonnegative().max(2000).optional(),
  fatG: z.number().nonnegative().max(2000).optional(),
  notes: z.string().max(500).optional(),
});

export const createFoodLogSchema = z.union([createFoodLogFromFoodSchema, createQuickFoodLogSchema]);

export const updateFoodLogSchema = z.object({
  logDate: logDate.optional(),
  mealType: mealType.optional(),
  name: z.string().trim().min(1).max(255).optional(),
  servingQty: z.number().positive().optional(),
  servingSizeG: z.number().positive().optional(),
  notes: z.string().max(500).nullable().optional(),
  // Direct macro overrides (skip recalculation when provided)
  totalCalories: z.number().nonnegative().optional(),
  totalProteinG: z.number().nonnegative().optional(),
  totalCarbsG: z.number().nonnegative().optional(),
  totalFatG: z.number().nonnegative().optional(),
  totalFiberG: z.number().nonnegative().nullable().optional(),
  totalSugarG: z.number().nonnegative().nullable().optional(),
});

export const foodLogQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const foodLogRangeSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

/** POST /food-log/copy: copy every entry on `fromDate` to `toDate`. */
export const copyDaySchema = z
  .object({
    fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .refine((v) => v.fromDate !== v.toDate, { message: 'Pick a different day to copy from' });

export type CopyDayInput = z.infer<typeof copyDaySchema>;
export type CreateFoodLogInput = z.infer<typeof createFoodLogSchema>;
export type CreateQuickFoodLogInput = z.infer<typeof createQuickFoodLogSchema>;
export type UpdateFoodLogInput = z.infer<typeof updateFoodLogSchema>;
