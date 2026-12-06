import { describe, expect, it } from 'vitest';
import { usdaFoodName, usdaTitleCase } from './usda-name.js';

describe('usdaTitleCase', () => {
  it('title-cases all-caps text and keeps small words lower', () => {
    expect(usdaTitleCase('GROUND BEEF WITH ONIONS 80/20')).toBe('Ground Beef with Onions 80/20');
  });
  it('leaves mixed case alone', () => {
    expect(usdaTitleCase('Classic Beef Bone Broth')).toBe('Classic Beef Bone Broth');
  });
});

describe('usdaFoodName', () => {
  it('leads a generic description with the brand name', () => {
    expect(usdaFoodName({ description: 'BEEF', brandName: 'IMPOSSIBLE' })).toBe('Impossible Beef');
    expect(usdaFoodName({ description: 'BEEF', brandName: 'CARL BUDDIG', subbrandName: 'ORIGINAL' })).toBe(
      'Carl Buddig Original Beef',
    );
  });
  it('keeps a descriptive name or one that already has the brand', () => {
    expect(usdaFoodName({ description: 'SLICED ROAST BEEF DELI MEAT', brandName: 'KEYSTONE' })).toBe(
      'Sliced Roast Beef Deli Meat',
    );
    expect(usdaFoodName({ description: 'IMPOSSIBLE BEEF', brandName: 'IMPOSSIBLE' })).toBe('Impossible Beef');
  });
  it('works without a brand', () => {
    expect(usdaFoodName({ description: 'BEEF' })).toBe('Beef');
  });
});
