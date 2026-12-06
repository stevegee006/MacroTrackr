/**
 * Tracking streaks and recovery tokens.
 *
 * A streak is consecutive days with at least one food logged. Today doesn't
 * break it until the day is over. Every 21 logged days in one streak earns a
 * recovery token; a token covers one missed day, so the streak carries on
 * across it. A covered day keeps the streak alive but doesn't add to its
 * length.
 *
 * Only the most recent gap can be covered, and only while it is fresh (its
 * last day within RESTORE_WINDOW_DAYS of today), so old streaks can't be
 * brought back.
 */

/** Logged days in one streak per recovery token earned. */
export const STREAK_TOKEN_EVERY = 21;
/** How far back a missed day can still be covered by a token. */
export const RESTORE_WINDOW_DAYS = 7;

export interface StreakRestoreOffer {
  /** The missed days a restore would cover, oldest first (YYYY-MM-DD). */
  dates: string[];
  /** Tokens it costs: one per missed day. */
  tokens: number;
  /** The streak length after restoring. */
  streakAfter: number;
}

export interface StreakStatus {
  /** Logged days in the current streak. */
  current: number;
  /** Whether today has anything logged yet. */
  todayLogged: boolean;
  /** Recovery tokens available to spend. */
  tokens: number;
  /** Logged days still needed in this streak for the next token. */
  daysToNextToken: number;
  /** A gap that can be covered right now, or null. */
  restore: StreakRestoreOffer | null;
}

const DAY_MS = 86_400_000;
const toMs = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDaysIso = (d: string, n: number) => fromMs(toMs(d) + n * DAY_MS);

/**
 * Work out the streak from the days with food logged and the days covered by
 * tokens (both YYYY-MM-DD). `today` is the user's local date.
 */
export function computeStreak(logged: Iterable<string>, recovered: Iterable<string>, today: string): StreakStatus {
  const log = new Set([...logged].filter((d) => d <= today));
  const rec = new Set([...recovered].filter((d) => d <= today));
  const todayLogged = log.has(today);

  // Replay from the first logged day, counting tokens earned. Tokens spent
  // are simply the covered days, so the order they were spent in doesn't
  // matter.
  let run = 0;
  let earned = 0;
  const first = [...log].sort()[0];
  if (first) {
    for (let d = first; d <= today; d = addDaysIso(d, 1)) {
      if (log.has(d)) {
        run++;
        if (run % STREAK_TOKEN_EVERY === 0) earned++;
      } else if (rec.has(d) || d === today) {
        // Covered, or today and not over yet: the streak carries on.
      } else {
        run = 0;
      }
    }
  }
  const tokens = Math.max(0, earned - rec.size);

  return {
    current: run,
    todayLogged,
    tokens,
    daysToNextToken: STREAK_TOKEN_EVERY - (run % STREAK_TOKEN_EVERY),
    restore: restoreOffer(log, rec, today, tokens, run),
  };
}

function restoreOffer(
  log: Set<string>,
  rec: Set<string>,
  today: string,
  tokens: number,
  current: number,
): StreakRestoreOffer | null {
  if (tokens === 0) return null;
  const kept = (d: string) => log.has(d) || rec.has(d);
  const windowStart = addDaysIso(today, -RESTORE_WINDOW_DAYS);

  // Step back over today (if not over yet) and the current streak.
  let d = log.has(today) ? today : addDaysIso(today, -1);
  while (kept(d)) d = addDaysIso(d, -1);
  if (d < windowStart) return null;

  // Collect the gap.
  const gap: string[] = [];
  while (!kept(d) && d >= windowStart) {
    gap.push(d);
    d = addDaysIso(d, -1);
  }
  // There has to be a streak before the gap to restore, and enough tokens.
  if (!log.has(d) || gap.length > tokens) return null;

  // Length of the streak before the gap, in logged days.
  let before = 0;
  for (let e = d; kept(e); e = addDaysIso(e, -1)) {
    if (log.has(e)) before++;
  }
  return { dates: gap.reverse(), tokens: gap.length, streakAfter: before + current };
}
