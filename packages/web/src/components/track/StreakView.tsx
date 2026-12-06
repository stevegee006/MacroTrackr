'use client';

import { ChevronLeft, Flame, ShieldCheck } from 'lucide-react';
import { STREAK_TOKEN_EVERY } from '@macrotracker/shared';
import { shortDate } from '@/lib/dates';
import { useRestoreStreak, useStreak } from '@/lib/use-streak';
import { celebrate } from '@/components/celebrations/Celebrations';
import { TRACK_ERROR, TRACK_PRIMARY, TRACK_SUBTITLE } from './styles';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Missed days as "Dec 3" or "Dec 3 and Dec 4". */
const dayList = (dates: string[]) => {
  const labels = dates.map(shortDate);
  return labels.length <= 2 ? labels.join(' and ') : `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`;
};

/** The streak, recovery tokens and, when a recent day was missed, the restore offer. */
export function StreakView({ onBack }: { onBack: () => void }) {
  const { data: streak, isLoading } = useStreak();
  const restore = useRestoreStreak();

  const progress = streak ? STREAK_TOKEN_EVERY - streak.daysToNextToken : 0;
  const offer = streak?.restore;

  return (
    <div className="space-y-5 pb-2">
      <button
        type="button"
        onClick={onBack}
        className="-ml-2 flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-[15px] text-gray-600 dark:text-gray-300"
      >
        <ChevronLeft className="h-5 w-5" aria-hidden /> Back
      </button>

      <div>
        <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100">Streak</h3>
        <p className={TRACK_SUBTITLE}>Days in a row with food logged.</p>
      </div>

      {isLoading || !streak ? (
        <div className="h-40 animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4 dark:border-orange-900/50 dark:bg-orange-950/30">
              <Flame className="h-6 w-6 text-orange-500" aria-hidden />
              <p className="mt-2 text-3xl font-bold tabular-nums text-gray-900 dark:text-gray-100">{streak.current}</p>
              <p className="text-sm font-medium text-orange-700 dark:text-orange-300">
                day streak
              </p>
            </div>
            <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 dark:border-sky-900/50 dark:bg-sky-950/30">
              <ShieldCheck className="h-6 w-6 text-sky-500" aria-hidden />
              <p className="mt-2 text-3xl font-bold tabular-nums text-gray-900 dark:text-gray-100">{streak.tokens}</p>
              <p className="text-sm font-medium text-sky-700 dark:text-sky-300">
                recovery {streak.tokens === 1 ? 'token' : 'tokens'}
              </p>
            </div>
          </div>

          {!streak.todayLogged && streak.current > 0 && (
            <p className="text-sm text-gray-600 dark:text-gray-300">Log something today to keep your streak going.</p>
          )}

          {offer && (
            <div className="space-y-3 rounded-2xl border-2 border-sky-300 bg-white p-4 dark:border-sky-700 dark:bg-gray-900">
              <p className="text-[15px] font-semibold text-gray-900 dark:text-gray-100">
                You missed {dayList(offer.dates)}.
              </p>
              <p className="text-sm text-gray-600 dark:text-gray-300">
                Use {plural(offer.tokens, 'token')} to cover {offer.tokens === 1 ? 'it' : 'them'} and keep your{' '}
                {offer.streakAfter}-day streak.
              </p>
              <button
                type="button"
                disabled={restore.isPending}
                onClick={() =>
                  restore.mutate(undefined, {
                    onSuccess: (r) => {
                      celebrate({ emojis: ['🔥', '🛡️', '🔥', '🎉'], messages: [`🔥 ${r.data.current}-day streak restored!`] });
                    },
                  })
                }
                className={TRACK_PRIMARY}
              >
                <ShieldCheck className="h-5 w-5" aria-hidden />
                {restore.isPending ? 'Restoring…' : `Use ${plural(offer.tokens, 'token')}`}
              </button>
              {restore.isError && (
                <p role="alert" className={TRACK_ERROR}>
                  {(restore.error as Error)?.message || 'Could not restore the streak.'}
                </p>
              )}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-baseline justify-between text-sm">
              <span className="font-semibold text-gray-700 dark:text-gray-200">Next recovery token</span>
              <span className="tabular-nums text-gray-500 dark:text-gray-400">
                {progress} of {STREAK_TOKEN_EVERY} days
              </span>
            </div>
            <div
              className="h-2.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800"
              role="progressbar"
              aria-label="Days toward the next recovery token"
              aria-valuemin={0}
              aria-valuemax={STREAK_TOKEN_EVERY}
              aria-valuenow={progress}
            >
              <div className="h-full rounded-full bg-sky-500" style={{ width: `${(progress / STREAK_TOKEN_EVERY) * 100}%` }} />
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Every {STREAK_TOKEN_EVERY} days in a row earns a token. If you miss a day, a token covers it so your streak
              carries on. You have a week to use it.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

/** "🔥 9 · 🛡 1" on the Track home; opens the streak view. Dotted when a restore is waiting. */
export function StreakButton({ onClick }: { onClick: () => void }) {
  const { data: streak } = useStreak();
  if (!streak) return null;
  const label = `Streak: ${plural(streak.current, 'day')}, ${plural(streak.tokens, 'recovery token')}${
    streak.restore ? '. A missed day can be covered.' : ''
  }`;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="relative flex min-h-[44px] items-center gap-3 rounded-full px-3 text-sm font-semibold tabular-nums text-gray-700 active:scale-95 dark:text-gray-200"
    >
      <span className="flex items-center gap-1">
        <Flame className="h-4 w-4 text-orange-500" aria-hidden /> {streak.current}
      </span>
      <span className="flex items-center gap-1">
        <ShieldCheck className="h-4 w-4 text-sky-500" aria-hidden /> {streak.tokens}
      </span>
      {streak.restore && <span className="absolute right-1 top-2 h-2 w-2 rounded-full bg-sky-500" aria-hidden />}
    </button>
  );
}
