import { describe, expect, it } from 'vitest';
import { addMonths, dateOnly, dateOnlyLabel, isDateString, logRedirectTarget, monthGrid, monthStart, weekDays, weekStart } from './dates';

describe('weekStart / weekDays', () => {
  it('starts weeks on Sunday', () => {
    // 2026-12-05 is a Saturday; 2026-11-29 is the Sunday before.
    expect(weekStart('2026-12-05')).toBe('2026-11-29');
    expect(weekStart('2026-11-29')).toBe('2026-11-29');
  });
  it('lists Sunday to Saturday across a month boundary', () => {
    expect(weekDays('2026-11-29')).toEqual([
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
    ]);
  });
});

describe('monthGrid', () => {
  it('pads December 2026 (starts on a Tuesday) into whole weeks', () => {
    const rows = monthGrid('2026-12-17');
    expect(rows[0]).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(rows.every((r) => r.length === 7)).toBe(true);
    expect(rows.flat().filter(Boolean)).toHaveLength(31);
    expect(rows.at(-1)).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null]);
  });
  it('fits February 2026 (starts Sunday, 28 days) in 4 rows', () => {
    expect(monthGrid('2026-02-10')).toHaveLength(4);
  });
});

describe('month helpers', () => {
  it('finds the first of the month', () => {
    expect(monthStart('2026-12-17')).toBe('2026-12-01');
  });
  it('steps months across a year boundary', () => {
    expect(addMonths('2026-12-17', 1)).toBe('2027-01-01');
    expect(addMonths('2026-01-31', -1)).toBe('2025-12-01');
  });
});

describe('isDateString', () => {
  it('accepts real dates only', () => {
    expect(isDateString('2026-12-05')).toBe(true);
    expect(isDateString('2026-02-30')).toBe(false);
    expect(isDateString('2026-12-5')).toBe(false);
    expect(isDateString(null)).toBe(false);
  });
});

describe('logRedirectTarget (/log -> /dashboard)', () => {
  it('keeps a valid date', () => {
    expect(logRedirectTarget('2026-12-04')).toBe('/dashboard?date=2026-12-04');
  });
  it('drops a missing or bad date', () => {
    expect(logRedirectTarget(null)).toBe('/dashboard');
    expect(logRedirectTarget('yesterday')).toBe('/dashboard');
  });
});

describe('dateOnly', () => {
  it('keeps the stored calendar day, even on the 1st west of UTC', () => {
    expect(dateOnly('2026-11-01T00:00:00.000Z')).toBe('2026-11-01');
    expect(dateOnly(new Date('2026-11-01T00:00:00.000Z'))).toBe('2026-11-01');
    expect(dateOnlyLabel('2026-11-01T00:00:00.000Z')).toBe(new Date(2026, 10, 1).toLocaleDateString());
  });
});
