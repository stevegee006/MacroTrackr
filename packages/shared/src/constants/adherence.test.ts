import { describe, expect, it } from 'vitest';
import { adherenceBucket, adherencePercent } from './adherence.js';

describe('adherenceBucket', () => {
  it('is none when nothing is logged', () => {
    expect(adherenceBucket(0, 2000, 0)).toBe('none');
    expect(adherenceBucket(1500, 2000, 0)).toBe('none');
  });

  it.each([
    [2101, 'over'], // 105.05%
    [2100, 'on-target'], // exactly 105%
    [2000, 'on-target'],
    [1800, 'on-target'], // exactly 90%
    [1799, 'close'],
    [1600, 'close'], // exactly 80%
    [1599, 'under'],
    [0, 'under'], // logged, but 0 kcal
  ])('%i of 2000 kcal is %s', (eaten, bucket) => {
    expect(adherenceBucket(eaten, 2000, 1)).toBe(bucket);
  });

  it('treats a missing target as on target rather than dividing by zero', () => {
    expect(adherenceBucket(500, 0, 2)).toBe('on-target');
  });
});

describe('adherencePercent', () => {
  it('rounds to a whole percent', () => {
    expect(adherencePercent(1700, 2000)).toBe(85);
    expect(adherencePercent(2223, 1980)).toBe(112);
  });
  it('is 0 without a target', () => {
    expect(adherencePercent(100, 0)).toBe(0);
  });
});
