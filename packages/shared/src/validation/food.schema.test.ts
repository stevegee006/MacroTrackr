import { describe, expect, it } from 'vitest';
import { importOffFoodSchema } from './food.schema';

const hit = {
  code: '0074904040110',
  name: 'Banana',
  brand: 'Test Brand',
  servingSizeG: 126,
  caloriesPer100g: 89,
  proteinPer100g: 1.1,
  carbsPer100g: 22.8,
  fatPer100g: 0.3,
  fiberPer100g: 2.6,
  sugarPer100g: 12.2,
  sodiumPer100g: 0,
  imageUrl: null,
};

describe('importOffFoodSchema categories', () => {
  it('joins a list (search-a-licious hits) into text', () => {
    expect(importOffFoodSchema.parse({ ...hit, categories: ['Fruits', 'Bananas'] }).categories).toBe('Fruits, Bananas');
  });
  it('keeps text, null and a missing value', () => {
    expect(importOffFoodSchema.parse({ ...hit, categories: 'Fruits' }).categories).toBe('Fruits');
    expect(importOffFoodSchema.parse({ ...hit, categories: null }).categories).toBeNull();
    expect(importOffFoodSchema.parse(hit).categories).toBeUndefined();
  });
});
