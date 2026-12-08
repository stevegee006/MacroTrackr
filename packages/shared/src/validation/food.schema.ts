import { z } from 'zod';

export const createFoodItemSchema = z.object({
  barcode: z.string().max(50).optional(),
  name: z.string().min(1).max(255),
  brand: z.string().max(255).optional(),
  servingSizeG: z.number().positive(),
  servingUnit: z.string().max(20).default('g'),
  caloriesPer100g: z.number().nonnegative(),
  proteinPer100g: z.number().nonnegative(),
  carbsPer100g: z.number().nonnegative(),
  fatPer100g: z.number().nonnegative(),
  fiberPer100g: z.number().nonnegative().nullable().optional(),
  sugarPer100g: z.number().nonnegative().nullable().optional(),
  sodiumPer100g: z.number().nonnegative().nullable().optional(),
});

export const searchFoodSchema = z.object({
  q: z.string().min(1).max(200),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20),
});

export const updateFoodItemSchema = createFoodItemSchema.partial();

export const scanLabelSchema = z.object({
  image: z.string().min(1),
});

export const labelScanResponseSchema = z.object({
  name: z.string().min(1),
  brand: z.string().nullable().optional(),
  servingSizeG: z.coerce.number().positive(),
  caloriesPer100g: z.coerce.number().nonnegative(),
  proteinPer100g: z.coerce.number().nonnegative(),
  carbsPer100g: z.coerce.number().nonnegative(),
  fatPer100g: z.coerce.number().nonnegative(),
  fiberPer100g: z.coerce.number().nonnegative().nullable().optional(),
  sugarPer100g: z.coerce.number().nonnegative().nullable().optional(),
  sodiumPer100g: z.coerce.number().nonnegative().nullable().optional(),
});

export const estimateFoodSchema = z.object({
  description: z.string().min(1).max(500),
  weightG: z.number().positive(),
});

export const externalFoodSearchSchema = z.object({
  q: z.string().min(1).max(200),
  limit: z.coerce.number().int().positive().max(25).default(10),
});

export type CreateFoodItemInput = z.infer<typeof createFoodItemSchema>;
export type UpdateFoodItemInput = z.infer<typeof updateFoodItemSchema>;
export type ScanLabelInput = z.infer<typeof scanLabelSchema>;
export type LabelScanResponse = z.infer<typeof labelScanResponseSchema>;
export type SearchFoodInput = z.infer<typeof searchFoodSchema>;
export type EstimateFoodInput = z.infer<typeof estimateFoodSchema>;
export const importUsdaFoodSchema = z.object({
  fdcId: z.number().int().positive(),
  name: z.string().min(1).max(255),
  brand: z.string().max(255).nullable(),
  servingSizeG: z.number().positive(),
  caloriesPer100g: z.number().nonnegative(),
  proteinPer100g: z.number().nonnegative(),
  carbsPer100g: z.number().nonnegative(),
  fatPer100g: z.number().nonnegative(),
  fiberPer100g: z.number().nonnegative().nullable(),
  sugarPer100g: z.number().nonnegative().nullable(),
  sodiumPer100g: z.number().nonnegative().nullable(),
  dataType: z.string().max(50),
});

export const importOffFoodSchema = z.object({
  code: z.string().min(1).max(50),
  name: z.string().min(1).max(255),
  brand: z.string().max(255).nullable(),
  servingSizeG: z.number().positive(),
  caloriesPer100g: z.number().nonnegative(),
  proteinPer100g: z.number().nonnegative(),
  carbsPer100g: z.number().nonnegative(),
  fatPer100g: z.number().nonnegative(),
  fiberPer100g: z.number().nonnegative().nullable(),
  sugarPer100g: z.number().nonnegative().nullable(),
  sodiumPer100g: z.number().nonnegative().nullable(),
  imageUrl: z.string().nullable(),
  // OpenFoodFacts' search-a-licious sends a list. Search results cached
  // before the API joined it (and apps that pass the hit on as is) still do.
  categories: z.preprocess(
    (v) => (Array.isArray(v) ? v.filter((c) => typeof c === 'string').join(', ') : v),
    z.string().nullable().optional(),
  ),
});

export type ExternalFoodSearchInput = z.infer<typeof externalFoodSearchSchema>;
export type ImportUsdaFoodInput = z.infer<typeof importUsdaFoodSchema>;
export type ImportOffFoodInput = z.infer<typeof importOffFoodSchema>;

// Admin AI Ingest
export const parsedFoodItemSchema = z.object({
  name: z.string().min(1).max(255),
  brand: z.string().max(255).nullable(),
  servingSizeG: z.number().positive(),
  caloriesPer100g: z.number().nonnegative(),
  proteinPer100g: z.number().nonnegative(),
  carbsPer100g: z.number().nonnegative(),
  fatPer100g: z.number().nonnegative(),
  fiberPer100g: z.number().nonnegative().nullable().optional(),
  sugarPer100g: z.number().nonnegative().nullable().optional(),
  sodiumPer100g: z.number().nonnegative().nullable().optional(),
});

export const ingestParseSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('pdf'), data: z.string().min(1) }),
  z.object({ type: z.literal('images'), data: z.array(z.string().min(1)).min(1).max(10) }),
  z.object({ type: z.literal('csv'), data: z.string().min(1) }),
]);

export const ingestImportSchema = z.object({
  items: z.array(parsedFoodItemSchema).min(1).max(500),
});

export type ParsedFoodItem = z.infer<typeof parsedFoodItemSchema>;
export type IngestParseInput = z.infer<typeof ingestParseSchema>;
export type IngestImportInput = z.infer<typeof ingestImportSchema>;

// Admin duplicate merge: each group keeps one food and folds the others
// into it (log entries and favorites move, then the copies are deleted).
export const mergeDuplicatesSchema = z.object({
  groups: z
    .array(
      z.object({
        keepId: z.string().uuid(),
        removeIds: z.array(z.string().uuid()).min(1).max(100),
      }),
    )
    .min(1)
    .max(1000),
});

export type MergeDuplicatesInput = z.infer<typeof mergeDuplicatesSchema>;
