import { describe, expect, it } from 'vitest';
import { foodLogEntryName, quickAddServing, servingCalories } from './food-log.js';
import { createFoodLogSchema } from '../validation/food-log.schema.js';

describe('quickAddServing (one-tap + in the Track sheet)', () => {
  const food = { servingSizeG: 32 };

  it('uses the last serving the user logged', () => {
    expect(quickAddServing(food, { servingSizeG: 150, servingQty: 2 })).toEqual({ servingSizeG: 150, servingQty: 2 });
  });

  it('falls back to one default serving when never logged', () => {
    expect(quickAddServing(food)).toEqual({ servingSizeG: 32, servingQty: 1 });
    expect(quickAddServing(food, null)).toEqual({ servingSizeG: 32, servingQty: 1 });
  });

  it('ignores a broken last serving', () => {
    expect(quickAddServing(food, { servingSizeG: 0, servingQty: 1 })).toEqual({ servingSizeG: 32, servingQty: 1 });
  });

  it('uses 100g when the food has no serving size', () => {
    expect(quickAddServing({ servingSizeG: 0 })).toEqual({ servingSizeG: 100, servingQty: 1 });
  });

  it('computes kcal for the serving from per-100g values', () => {
    expect(servingCalories({ caloriesPer100g: 317 }, { servingSizeG: 32, servingQty: 1 })).toBe(101);
  });
});

describe('createFoodLogSchema', () => {
  const base = { logDate: '2026-12-05', mealType: 'LUNCH' };

  it('accepts a saved-food entry', () => {
    const r = createFoodLogSchema.parse({
      ...base,
      foodItemId: '5b0f6c1e-1c1a-4c3e-9a55-0d6f4f1d2a11',
      servingQty: 1,
      servingSizeG: 32,
    });
    expect('foodItemId' in r).toBe(true);
  });

  it('accepts a quick add with only a name and calories', () => {
    const r = createFoodLogSchema.parse({ ...base, name: ' Restaurant lunch ', calories: 800 });
    expect(r).toMatchObject({ name: 'Restaurant lunch', calories: 800 });
    expect('foodItemId' in r).toBe(false);
  });

  it('rejects a quick add without a name or calories', () => {
    expect(() => createFoodLogSchema.parse({ ...base, calories: 800 })).toThrow();
    expect(() => createFoodLogSchema.parse({ ...base, name: 'x' })).toThrow();
    expect(() => createFoodLogSchema.parse({ ...base, name: '  ', calories: 1 })).toThrow();
  });
});

describe('foodLogEntryName', () => {
  it('prefers the food name, then the quick-add name', () => {
    expect(foodLogEntryName({ foodItem: { name: 'Beef stick' }, name: null })).toBe('Beef stick');
    expect(foodLogEntryName({ foodItem: null, name: 'Restaurant lunch' })).toBe('Restaurant lunch');
    expect(foodLogEntryName({})).toBe('Quick add');
  });
});
