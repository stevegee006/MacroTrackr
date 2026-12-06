import { describe, expect, it } from 'vitest';
import { addDaysIso, computeStreak, STREAK_TOKEN_EVERY } from './streak.js';

const TODAY = '2026-12-05';
/** Days `from`..`to` days ago (inclusive), e.g. range(0, 2) = today and the two before. */
const range = (from: number, to: number) => {
  const out: string[] = [];
  for (let i = from; i <= to; i++) out.push(addDaysIso(TODAY, -i));
  return out;
};

describe('computeStreak', () => {
  it('counts consecutive logged days ending today', () => {
    const s = computeStreak(range(0, 4), [], TODAY);
    expect(s.current).toBe(5);
    expect(s.todayLogged).toBe(true);
  });

  it("doesn't break the streak because today isn't logged yet", () => {
    const s = computeStreak(range(1, 4), [], TODAY);
    expect(s.current).toBe(4);
    expect(s.todayLogged).toBe(false);
  });

  it('resets after a missed day', () => {
    expect(computeStreak([...range(0, 1), ...range(3, 9)], [], TODAY).current).toBe(2);
  });

  it('earns a token every 21 logged days', () => {
    const s = computeStreak(range(0, STREAK_TOKEN_EVERY * 2 + 2), [], TODAY);
    expect(s.current).toBe(45);
    expect(s.tokens).toBe(2);
    expect(s.daysToNextToken).toBe(18);
  });

  it('keeps tokens earned in an earlier streak', () => {
    const s = computeStreak([...range(0, 2), ...range(30, 30 + STREAK_TOKEN_EVERY - 1)], [], TODAY);
    expect(s.current).toBe(3);
    expect(s.tokens).toBe(1);
    expect(s.restore).toBeNull(); // the gap is too old
  });

  it('offers to cover a recent missed day', () => {
    // 21-day streak, then yesterday missed, today logged.
    const logged = [TODAY, ...range(2, 22)];
    const s = computeStreak(logged, [], TODAY);
    expect(s.current).toBe(1);
    expect(s.tokens).toBe(1);
    expect(s.restore).toEqual({ dates: [addDaysIso(TODAY, -1)], tokens: 1, streakAfter: 22 });
  });

  it('offers a restore before today is logged', () => {
    const s = computeStreak(range(2, 22), [], TODAY);
    expect(s.current).toBe(0);
    expect(s.restore).toEqual({ dates: [addDaysIso(TODAY, -1)], tokens: 1, streakAfter: 21 });
  });

  it('carries the streak across a covered day without counting it', () => {
    const missed = addDaysIso(TODAY, -1);
    const s = computeStreak([TODAY, ...range(2, 22)], [missed], TODAY);
    expect(s.current).toBe(22);
    expect(s.tokens).toBe(0);
    expect(s.restore).toBeNull();
  });

  it('needs a token per missed day', () => {
    // Two days missed, one token.
    const s = computeStreak([TODAY, ...range(3, 23)], [], TODAY);
    expect(s.tokens).toBe(1);
    expect(s.restore).toBeNull();
  });

  it('offers nothing without tokens', () => {
    expect(computeStreak([TODAY, ...range(2, 5)], [], TODAY).restore).toBeNull();
  });

  it('ignores days after today', () => {
    expect(computeStreak([...range(0, 2), addDaysIso(TODAY, 1)], [], TODAY).current).toBe(3);
  });

  it('handles no logs', () => {
    expect(computeStreak([], [], TODAY)).toEqual({
      current: 0, todayLogged: false, tokens: 0, daysToNextToken: STREAK_TOKEN_EVERY, restore: null,
    });
  });
});
