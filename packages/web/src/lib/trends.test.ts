import { describe, expect, it } from 'vitest';
import type { DayTotals, MacroTotals } from '@macrotracker/shared';
import { chartMax, macroHit, macroStatus, percentOfTarget, rangeStart, trendPoints, trendSummary } from './trends';

const T: MacroTotals = { calories: 2000, proteinG: 150, carbsG: 200, fatG: 60, fiberG: 30, sugarG: 50 };
const day = (date: string, calories: number, proteinG = 150, targets = T): DayTotals => ({
  date,
  totals: { ...T, calories, proteinG },
  targets,
  entries: 3,
});
const map = (days: DayTotals[]) => new Map(days.map((d) => [d.date, d]));

// 2026-12-05 is a Saturday.
const TODAY = '2026-12-05';

describe('rangeStart', () => {
  it('7D starts six days back; longer ranges start on a Sunday', () => {
    expect(rangeStart(7, TODAY)).toBe('2026-11-29');
    expect(rangeStart(30, TODAY)).toBe('2026-11-01'); // Nov 6 is a Friday -> Sunday Nov 1
  });
});

describe('trendPoints', () => {
  it('7D gives one point per day with today in progress', () => {
    const pts = trendPoints(7, TODAY, map([day('2026-12-01', 2300), day(TODAY, 900)]), T);
    expect(pts).toHaveLength(7);
    expect(pts.find((p) => p.from === '2026-12-01')?.bucket).toBe('over');
    expect(pts.find((p) => p.from === '2026-11-30')?.totals).toBeNull();
    expect(pts[6].inProgress).toBe(true);
    expect(pts[5].inProgress).toBe(false);
  });

  it('30D averages each week over its logged days only', () => {
    const pts = trendPoints(30, TODAY, map([day('2026-11-23', 1800), day('2026-11-25', 2200)]), T);
    expect(pts).toHaveLength(5);
    const wk = pts.find((p) => p.from === '2026-11-22')!;
    expect(wk.loggedDays).toBe(2);
    expect(wk.totals?.calories).toBe(2000);
    expect(wk.bucket).toBe('on-target');
    expect(pts[pts.length - 1].inProgress).toBe(true);
  });

  it('uses each day’s stored target', () => {
    const low = { ...T, calories: 1500 };
    const pts = trendPoints(7, TODAY, map([day('2026-12-02', 1700, 150, low)]), T);
    expect(pts.find((p) => p.from === '2026-12-02')?.bucket).toBe('over');
  });
});

describe('chartMax', () => {
  it('is 120% of target, or the max value if higher, rounded up', () => {
    expect(chartMax([1500], 2000)).toBe(2500);
    expect(chartMax([3100], 2000)).toBe(3500);
    expect(chartMax([], 150)).toBe(200);
  });
});

describe('macroHit', () => {
  it('is within 10% either side', () => {
    expect(macroHit(135, 150)).toBe(true);
    expect(macroHit(165, 150)).toBe(true);
    expect(macroHit(134, 150)).toBe(false);
    expect(macroHit(10, 0)).toBe(false);
  });
});

describe('trendSummary', () => {
  it('averages logged days and counts them against the range', () => {
    const s = trendSummary(7, TODAY, map([day('2026-12-01', 1800, 140), day('2026-12-02', 2200, 160)]), T);
    expect(s).toMatchObject({ avgCalories: 2000, avgProtein: 150, daysLogged: 2, totalDays: 7, calorieTarget: 2000 });
  });
  it('is empty with no logs', () => {
    expect(trendSummary(30, TODAY, new Map(), T)).toMatchObject({ avgCalories: null, daysLogged: 0, totalDays: 30 });
  });
});

describe('percentOfTarget', () => {
  it('reads as words', () => {
    expect(percentOfTarget(1840, 2000)).toBe('92% of target');
    expect(percentOfTarget(2160, 2000)).toBe('8% over target');
  });
});

describe('macroStatus', () => {
  it('matches the calorie chart buckets', () => {
    expect(macroStatus(150, 150)).toBe('hit');
    expect(macroStatus(166, 150)).toBe('over');
    expect(macroStatus(120, 150)).toBe('close'); // exactly 80%
    expect(macroStatus(134, 150)).toBe('close');
    expect(macroStatus(119, 150)).toBe('under');
  });
});
