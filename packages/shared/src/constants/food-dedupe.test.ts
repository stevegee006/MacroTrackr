import { describe, expect, it } from 'vitest';
import {
  barcodesCompatible,
  findDuplicateGroups,
  isExactFoodMatch,
  normalizeBrand,
  normalizeFoodText,
  pickKeeper,
  type DedupeFood,
} from './food-dedupe.js';

let n = 0;
function food(over: Partial<DedupeFood> = {}): DedupeFood {
  n++;
  return {
    id: `f${n}`,
    barcode: null,
    name: 'Chicken Rice Bowl',
    brand: null,
    servingSizeG: 340,
    servingUnit: 'g',
    caloriesPer100g: 153,
    proteinPer100g: 10,
    carbsPer100g: 20,
    fatPer100g: 3,
    fiberPer100g: 1,
    sugarPer100g: null,
    sodiumPer100g: null,
    createdAt: `2026-01-${String(n % 28 + 1).padStart(2, '0')}T00:00:00Z`,
    logCount: 0,
    favoriteCount: 0,
    ...over,
  };
}

describe('normalizeFoodText', () => {
  it('ignores case and extra spaces', () => {
    expect(normalizeFoodText('  Chicken   RICE bowl ')).toBe('chicken rice bowl');
    expect(normalizeFoodText(null)).toBe('');
  });
});

describe('normalizeBrand', () => {
  it('treats & as and and ignores punctuation', () => {
    expect(normalizeBrand('Kettle & Fire')).toBe('kettle and fire');
    expect(normalizeBrand('Kettle and Fire')).toBe('kettle and fire');
    expect(normalizeBrand('KETTLE-AND-FIRE.')).toBe('kettle and fire');
    expect(normalizeBrand("Bill Bailey's")).toBe('bill bailey s');
  });
  it('makes brand spellings exact duplicates', () => {
    const a = food({ name: 'Classic Beef Bone Broth', brand: 'Kettle & Fire' });
    const b = food({ name: 'Classic Beef Bone Broth', brand: 'Kettle and Fire' });
    expect(findDuplicateGroups([a, b]).exact).toHaveLength(1);
  });
});

describe('isExactFoodMatch', () => {
  it('matches on every field, with float tolerance', () => {
    expect(isExactFoodMatch(food(), food({ name: 'chicken rice  bowl', proteinPer100g: 0.1 + 9.9 }))).toBe(true);
  });
  it('treats missing and zero as different', () => {
    expect(isExactFoodMatch(food(), food({ sugarPer100g: 0 }))).toBe(false);
  });
  it('compares brand and serving', () => {
    expect(isExactFoodMatch(food(), food({ brand: 'Costco' }))).toBe(false);
    expect(isExactFoodMatch(food(), food({ servingSizeG: 300 }))).toBe(false);
  });
});

describe('barcodesCompatible', () => {
  it('allows one missing barcode but not two different ones', () => {
    expect(barcodesCompatible({ barcode: null }, { barcode: '1' })).toBe(true);
    expect(barcodesCompatible({ barcode: '1' }, { barcode: '1' })).toBe(true);
    expect(barcodesCompatible({ barcode: '1' }, { barcode: '2' })).toBe(false);
  });
});

describe('pickKeeper', () => {
  it('prefers a barcode, then most logs, then oldest', () => {
    const a = food({ logCount: 9, createdAt: '2026-01-01' });
    const b = food({ barcode: '123', logCount: 0 });
    expect(pickKeeper([a, b]).id).toBe(b.id);
    const c = food({ logCount: 2, createdAt: '2026-03-01' });
    const d = food({ logCount: 5, createdAt: '2026-04-01' });
    expect(pickKeeper([c, d]).id).toBe(d.id);
    const e = food({ createdAt: '2026-02-01' });
    const f = food({ createdAt: '2026-01-01' });
    expect(pickKeeper([e, f]).id).toBe(f.id);
  });
});

describe('findDuplicateGroups', () => {
  it('groups exact copies and keeps the barcode one', () => {
    const scanned = food({ barcode: '999' });
    const copy1 = food({ name: 'chicken rice bowl' });
    const copy2 = food();
    const other = food({ name: 'Greek yogurt' });
    const { exact, near } = findDuplicateGroups([copy1, scanned, other, copy2]);
    expect(exact).toHaveLength(1);
    expect(exact[0].keep.id).toBe(scanned.id);
    expect(exact[0].remove.map((f) => f.id).sort()).toEqual([copy1.id, copy2.id].sort());
    expect(near).toHaveLength(0);
  });

  it('never merges different barcodes, but merges the bare copies together', () => {
    const a = food({ barcode: '1' });
    const b = food({ barcode: '2' });
    const c = food();
    const d = food();
    const { exact } = findDuplicateGroups([a, b, c, d]);
    expect(exact).toHaveLength(1);
    expect(exact[0].remove.concat(exact[0].keep).map((f) => f.id).sort()).toEqual([c.id, d.id].sort());
  });

  it('lists same name and serving with different nutrients as near, not exact', () => {
    const a = food({ caloriesPer100g: 120 });
    const b = food({ caloriesPer100g: 121 });
    const { exact, near } = findDuplicateGroups([a, b]);
    expect(exact).toHaveLength(0);
    expect(near).toHaveLength(1);
    expect(near[0].remove).toHaveLength(1);
  });

  it('a food with no copies is in no group', () => {
    expect(findDuplicateGroups([food(), food({ name: 'Oatmeal' })])).toEqual({ exact: [], near: [] });
  });
});
