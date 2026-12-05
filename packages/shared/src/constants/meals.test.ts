import { describe, expect, it } from 'vitest';
import { dateInZone, defaultMealForTime, minutesInZone, nextMealAfter } from './meals.js';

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

describe('nextMealAfter', () => {
  it('uses the fallback when nothing is logged', () => {
    expect(nextMealAfter([], 'LUNCH')).toBe('LUNCH');
    expect(nextMealAfter([])).toBe('BREAKFAST');
  });
  it('is the meal after the latest logged meal', () => {
    expect(nextMealAfter(['BREAKFAST'])).toBe('LUNCH');
    expect(nextMealAfter(['LUNCH', 'BREAKFAST'])).toBe('DINNER');
    expect(nextMealAfter(['DINNER'])).toBe('SNACK');
  });
  it('stays on Snack after Snack', () => {
    expect(nextMealAfter(['BREAKFAST', 'SNACK'])).toBe('SNACK');
  });
});

describe('dateInZone', () => {
  // 2026-12-06 03:30 UTC is still Dec 5 in Denver (UTC-7).
  const instant = new Date(Date.UTC(2026, 11, 6, 3, 30));
  it('uses the given timezone', () => {
    expect(dateInZone(instant, 'America/Denver')).toBe('2026-12-05');
    expect(dateInZone(instant, 'UTC')).toBe('2026-12-06');
  });
  it('falls back to local time for a bad zone', () => {
    const local = new Date(2026, 0, 2, 12, 0);
    expect(dateInZone(local, 'Not/AZone')).toBe('2026-01-02');
    expect(dateInZone(local, null)).toBe('2026-01-02');
  });
});
