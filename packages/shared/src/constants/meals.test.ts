import { describe, expect, it } from 'vitest';
import { defaultMealForTime, minutesInZone } from './meals.js';

function at(h: number, m: number) {
  const d = new Date(2026, 11, 5, h, m);
  return d;
}

describe('defaultMealForTime (device local time)', () => {
  it.each([
    [0, 0, 'BREAKFAST'],
    [10, 29, 'BREAKFAST'],
    [10, 30, 'LUNCH'],
    [14, 59, 'LUNCH'],
    [15, 0, 'SNACK'],
    [16, 59, 'SNACK'],
    [17, 0, 'DINNER'],
    [23, 59, 'DINNER'],
  ])('%i:%i is %s', (h, m, meal) => {
    expect(defaultMealForTime(at(h, m))).toBe(meal);
  });
});

describe('defaultMealForTime with a timezone', () => {
  // 2026-12-05T18:00Z is 11:00 in Denver (UTC-7) and 03:00 next day in Tokyo.
  const instant = new Date('2026-12-05T18:00:00Z');

  it('uses the given zone, not the device', () => {
    expect(defaultMealForTime(instant, 'America/Denver')).toBe('LUNCH');
    expect(defaultMealForTime(instant, 'Asia/Tokyo')).toBe('BREAKFAST');
    expect(defaultMealForTime(instant, 'UTC')).toBe('DINNER');
  });

  it('falls back to device time for an unknown zone', () => {
    expect(minutesInZone(instant, 'Not/AZone')).toBe(instant.getHours() * 60 + instant.getMinutes());
  });
});
