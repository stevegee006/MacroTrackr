// Duplicate detection for the shared food table (used by the Admin
// duplicate checker and by food creation, which reuses an exact match).
//
// Exact duplicates: same name and brand (case and spacing ignored; for the
// brand also "&" vs "and" and punctuation, see normalizeBrand), same
// serving size and unit, and the same value for every per-100g nutrient
// (a missing value only matches another missing value). Barcodes: two
// different barcodes are never duplicates; a food without a barcode is a
// duplicate of an otherwise identical food that has one.
//
// Near duplicates: same name, brand and serving but different nutrients.
// These are only listed for review, never merged automatically.

export interface DedupeFood {
  id: string;
  barcode: string | null;
  name: string;
  brand: string | null;
  servingSizeG: number;
  servingUnit: string;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g: number | null;
  sugarPer100g: number | null;
  sodiumPer100g: number | null;
  createdAt: string | Date;
  logCount: number;
  favoriteCount: number;
}

export interface DuplicateGroup<T extends DedupeFood = DedupeFood> {
  keep: T;
  remove: T[];
}

export const FOOD_NUTRIENT_FIELDS = [
  'caloriesPer100g',
  'proteinPer100g',
  'carbsPer100g',
  'fatPer100g',
  'fiberPer100g',
  'sugarPer100g',
  'sodiumPer100g',
] as const;

/** Lower case, Unicode-normalised, single spaces, trimmed. */
export function normalizeFoodText(s: string | null | undefined): string {
  return (s ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * A brand for comparing: "Kettle & Fire", "Kettle and Fire" and
 * "KETTLE-AND-FIRE" all become "kettle and fire".
 */
export function normalizeBrand(s: string | null | undefined): string {
  return normalizeFoodText(s)
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Floats compared to 3 decimal places so 0.1 + 0.2 still matches 0.3. */
function num(v: number | null | undefined): string {
  return v == null ? '-' : String(Math.round(v * 1000) / 1000);
}

type IdentityFields = Pick<DedupeFood, 'name' | 'brand' | 'servingSizeG' | 'servingUnit'>;
type ValueFields = Pick<DedupeFood, (typeof FOOD_NUTRIENT_FIELDS)[number]>;

/** Name, brand and serving: equal for exact and near duplicates. */
export function foodIdentityKey(f: IdentityFields): string {
  return [normalizeFoodText(f.name), normalizeBrand(f.brand), num(f.servingSizeG), normalizeFoodText(f.servingUnit)].join('|');
}

/** Every per-100g nutrient: equal only for exact duplicates. */
export function foodValuesKey(f: ValueFields): string {
  return FOOD_NUTRIENT_FIELDS.map((k) => num(f[k])).join('|');
}

/** Same identity and values (barcodes are not compared). */
export function isExactFoodMatch(a: IdentityFields & ValueFields, b: IdentityFields & ValueFields): boolean {
  return foodIdentityKey(a) === foodIdentityKey(b) && foodValuesKey(a) === foodValuesKey(b);
}

/** Two foods may be merged only if they don't carry different barcodes. */
export function barcodesCompatible(a: { barcode: string | null }, b: { barcode: string | null }): boolean {
  return !a.barcode || !b.barcode || a.barcode === b.barcode;
}

/** Keep the food with a barcode, then the most logged, then the oldest. */
export function pickKeeper<T extends DedupeFood>(foods: T[]): T {
  return [...foods].sort((a, b) => {
    if (!!a.barcode !== !!b.barcode) return a.barcode ? -1 : 1;
    if (a.logCount !== b.logCount) return b.logCount - a.logCount;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  })[0];
}

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}

function toGroup<T extends DedupeFood>(foods: T[]): DuplicateGroup<T> {
  const keep = pickKeeper(foods);
  return { keep, remove: foods.filter((f) => f.id !== keep.id) };
}

/**
 * Exact groups (safe to merge) and near groups (review only). A food is in
 * at most one exact group; near groups list every food sharing a name,
 * brand and serving whose nutrients differ.
 */
export function findDuplicateGroups<T extends DedupeFood>(
  foods: T[],
): { exact: DuplicateGroup<T>[]; near: DuplicateGroup<T>[] } {
  const exact: DuplicateGroup<T>[] = [];
  const near: DuplicateGroup<T>[] = [];

  for (const same of groupBy(foods, foodIdentityKey).values()) {
    if (same.length < 2) continue;
    const byValues = groupBy(same, foodValuesKey);

    for (const twins of byValues.values()) {
      if (twins.length < 2) continue;
      const barcodes = new Set(twins.filter((f) => f.barcode).map((f) => f.barcode));
      if (barcodes.size <= 1) {
        exact.push(toGroup(twins));
      } else {
        // Several different barcodes: those stay apart, and the copies
        // without one can't be assigned to either, so merge them together.
        const bare = twins.filter((f) => !f.barcode);
        if (bare.length >= 2) exact.push(toGroup(bare));
      }
    }

    if (byValues.size > 1) near.push(toGroup(same));
  }

  const byName = (a: DuplicateGroup<T>, b: DuplicateGroup<T>) => a.keep.name.localeCompare(b.keep.name);
  return { exact: exact.sort(byName), near: near.sort(byName) };
}
