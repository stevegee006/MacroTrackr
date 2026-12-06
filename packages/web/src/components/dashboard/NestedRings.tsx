'use client';

import { Flame, ShieldCheck } from 'lucide-react';
import type { MacroTotals } from '@macrotracker/shared';
import { useTheme } from '@/providers/ThemeProvider';
import { centerText, OVER_COLOR, ringLayout, ringProgress, ringSpecs, type MacroKey } from './rings';

// Big enough that the centre text clears the inner (fat) ring.
const SIZE = 208;

/**
 * Concentric rings (calories outside, then protein, carbs, fat) with the
 * calories left in the centre, the per-macro numbers underneath, then fiber,
 * sugar and the streak. Tapping the rings opens the calories breakdown;
 * each macro label opens its own.
 */
export function NestedRings({
  totals,
  targets,
  streak,
  tokens,
  onStreak,
  onOpen,
}: {
  totals: MacroTotals;
  targets: MacroTotals;
  streak?: number;
  /** Streak recovery tokens, shown beside the streak. */
  tokens?: number;
  /** Tapping the streak chip (opens the streak view). */
  onStreak?: () => void;
  onOpen?: (macro: MacroKey) => void;
}) {
  const { isDark } = useTheme();
  const specs = ringSpecs(totals, targets);
  const cal = specs[0];
  const center = centerText(cal.eaten, cal.target);
  const ringsLabel = `${Math.round(cal.eaten)} of ${Math.round(cal.target)} kcal eaten, ${center.value} ${center.caption}. ${specs
    .slice(1)
    .map((s) => `${s.label} ${Math.round(s.eaten)} of ${Math.round(s.target)} grams`)
    .join(', ')}.`;

  return (
    <div className="flex flex-col items-center" data-tutorial="macro-rings">
      <button
        type="button"
        onClick={() => onOpen?.('calories')}
        aria-label={`${ringsLabel} Show breakdown by meal.`}
        className="relative rounded-full transition-transform active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        style={{ width: SIZE, height: SIZE }}
      >
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden>
          <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
            {specs.map((s, i) => {
              const { r, stroke } = ringLayout(SIZE, i);
              const c = 2 * Math.PI * r;
              const p = ringProgress(s.eaten, s.target);
              const over = s.target > 0 && s.eaten > s.target;
              return (
                <g key={s.key}>
                  <circle
                    cx={SIZE / 2}
                    cy={SIZE / 2}
                    r={r}
                    fill="none"
                    stroke={s.color}
                    strokeOpacity={isDark ? 0.18 : 0.15}
                    strokeWidth={stroke}
                  />
                  {p > 0 && (
                    <circle
                      cx={SIZE / 2}
                      cy={SIZE / 2}
                      r={r}
                      fill="none"
                      stroke={i === 0 && over ? OVER_COLOR : s.color}
                      strokeWidth={stroke}
                      strokeDasharray={c}
                      strokeDashoffset={c * (1 - p)}
                      strokeLinecap="round"
                      className="transition-[stroke-dashoffset] duration-500"
                    />
                  )}
                </g>
              );
            })}
          </g>
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className={`text-2xl font-bold leading-none tabular-nums ${
              center.over ? 'text-red-500' : 'text-gray-900 dark:text-gray-100'
            }`}
          >
            {center.value}
          </span>
          <span className={`mt-1 text-xs font-medium ${center.over ? 'text-red-500' : 'text-gray-500 dark:text-gray-400'}`}>
            {center.caption}
          </span>
        </span>
      </button>

      <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
        <span className="font-semibold tabular-nums text-gray-900 dark:text-gray-100">
          {Math.round(cal.eaten).toLocaleString('en-US')}
        </span>{' '}
        of {Math.round(cal.target).toLocaleString('en-US')} kcal eaten
      </p>

      <div className="mt-3 grid w-full grid-cols-3 gap-2">
        {specs.slice(1).map((s) => {
          const over = s.target > 0 && s.eaten > s.target;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => onOpen?.(s.key)}
              aria-label={`${s.label}: ${Math.round(s.eaten)} of ${Math.round(s.target)} grams. Show breakdown by meal.`}
              className="flex min-h-[48px] flex-col items-center justify-center rounded-xl transition-colors hover:bg-gray-100 active:scale-95 dark:hover:bg-gray-800"
            >
              <span className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: s.color }}>
                <span className="h-2 w-2 rounded-full" style={{ background: s.color }} aria-hidden />
                {s.label}
              </span>
              <span className="mt-0.5 text-sm tabular-nums">
                <span className={`font-semibold ${over ? 'text-red-500' : 'text-gray-900 dark:text-gray-100'}`}>
                  {Math.round(s.eaten)}
                </span>
                <span className="text-gray-500 dark:text-gray-400"> / {Math.round(s.target)}g</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex w-full flex-wrap justify-center gap-2 border-t border-gray-100 pt-3 dark:border-gray-800">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-green-100 bg-green-50 px-2.5 py-1 text-xs dark:border-green-800/40 dark:bg-green-950/40">
          <span className="h-1.5 w-1.5 rounded-full bg-green-500" aria-hidden />
          <span className="font-medium text-green-700 dark:text-green-400">Fiber</span>
          <span className="text-gray-600 dark:text-gray-300">
            {totals.fiberG}/{targets.fiberG}g
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-100 bg-purple-50 px-2.5 py-1 text-xs dark:border-purple-800/40 dark:bg-purple-950/40">
          <span className="h-1.5 w-1.5 rounded-full bg-purple-500" aria-hidden />
          <span className="font-medium text-purple-700 dark:text-purple-400">Sugar</span>
          <span className="text-gray-600 dark:text-gray-300">
            {totals.sugarG}/{targets.sugarG}g
          </span>
        </span>
        {streak != null && streak > 0 && (
          <button
            type="button"
            onClick={onStreak}
            disabled={!onStreak}
            className="inline-flex items-center gap-1 rounded-full border border-orange-100 bg-orange-50 px-2.5 py-1 text-xs active:scale-95 disabled:active:scale-100 dark:border-orange-800/40 dark:bg-orange-950/40"
          >
            <Flame className="h-3 w-3 text-orange-500" aria-hidden />
            <span className="font-medium text-orange-700 dark:text-orange-400">{streak} day streak</span>
            {tokens != null && tokens > 0 && (
              <>
                <ShieldCheck className="ml-1 h-3 w-3 text-sky-500" aria-hidden />
                <span className="font-medium text-sky-700 dark:text-sky-400">{tokens}</span>
                <span className="sr-only">{tokens === 1 ? 'recovery token' : 'recovery tokens'}</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
