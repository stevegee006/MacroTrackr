'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Copy } from 'lucide-react';
import {
  ADHERENCE_COLORS,
  ADHERENCE_LABELS,
  ADHERENCE_ORDER,
  adherencePercent,
  type DayTotals,
} from '@macrotracker/shared';
import { apiFetch } from '@/lib/api-client';
import { LOG_QUERY_KEYS } from '@/lib/use-track-logger';
import { useToast } from '@/providers/ToastProvider';
import { WEEKDAY_INITIALS, addMonths, longDate, monthGrid, monthLabel, monthStart } from '@/lib/dates';
import { parseDateLocal, todayString } from '@/lib/utils';
import { dayAriaLabel, dayBucket, useDayTotals } from './use-day-totals';
import { ringProgress } from './rings';
import { useHorizontalSwipe } from './use-swipe';

/**
 * Month grid coloured by adherence, with a legend. Tapping a day shows its
 * summary card (View day / Copy this day to today) without leaving the
 * calendar; View day selects it on the Dashboard.
 */
export function MonthCalendar({
  selected,
  onViewDay,
}: {
  selected: string;
  onViewDay: (date: string) => void;
}) {
  const today = todayString();
  const [month, setMonth] = useState(monthStart(selected));
  const [focus, setFocus] = useState(selected);
  const rows = monthGrid(month);
  const cells = rows.flat().filter((d): d is string => d !== null);
  const { byDate } = useDayTotals(cells[0], cells[cells.length - 1]);
  const isCurrentMonth = month >= monthStart(today);
  // Swipe the grid for the previous/next month (no months after this one).
  const swipe = useHorizontalSwipe((dir) => {
    if (dir === 1 && isCurrentMonth) return;
    setMonth(addMonths(month, dir));
  });

  return (
    <div className="space-y-3" data-tutorial="month-calendar">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setMonth(addMonths(month, -1))}
          aria-label="Previous month"
          className="flex h-11 w-11 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <h2 className="text-base font-semibold" aria-live="polite">
          {monthLabel(month)}
        </h2>
        <button
          type="button"
          onClick={() => setMonth(addMonths(month, 1))}
          disabled={isCurrentMonth}
          aria-label="Next month"
          className="flex h-11 w-11 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 disabled:opacity-30 dark:text-gray-400 dark:hover:bg-gray-800"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center" role="grid" aria-label={monthLabel(month)} {...swipe}>
        {WEEKDAY_INITIALS.map((w, i) => (
          <span key={i} className="pb-1 text-xs font-medium text-gray-500 dark:text-gray-400" aria-hidden>
            {w}
          </span>
        ))}
        {rows.flat().map((d, i) => {
          if (!d) return <span key={`blank-${i}`} aria-hidden />;
          const day = byDate.get(d);
          const bucket = dayBucket(day, d);
          const isFocus = d === focus;
          const future = d > today;
          const color = ADHERENCE_COLORS[bucket];
          return (
            <button
              key={d}
              type="button"
              disabled={future}
              onClick={() => setFocus(d)}
              aria-label={dayAriaLabel(d, day)}
              aria-pressed={isFocus}
              className={`relative mx-auto flex h-11 w-11 items-center justify-center rounded-full text-sm font-semibold tabular-nums transition-transform active:scale-95 disabled:opacity-30 ${
                isFocus ? 'ring-2 ring-emerald-500 ring-offset-2 ring-offset-white dark:ring-offset-gray-900' : ''
              } ${d === today && !isFocus ? 'ring-1 ring-gray-400' : ''}`}
              style={
                bucket === 'none'
                  ? undefined
                  : { background: `${color}33`, color: bucket === 'under' ? undefined : color }
              }
            >
              {parseDateLocal(d).getDate()}
            </button>
          );
        })}
      </div>

      <ul className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-gray-600 dark:text-gray-300" aria-label="Legend">
        {ADHERENCE_ORDER.map((b) => (
          <li key={b} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="h-2.5 w-2.5 rounded-full"
              style={
                b === 'none'
                  ? { border: '1px solid currentColor', opacity: 0.5 }
                  : { background: ADHERENCE_COLORS[b] }
              }
            />
            {ADHERENCE_LABELS[b]}
          </li>
        ))}
      </ul>

      <DaySummaryCard date={focus} day={byDate.get(focus)} onView={() => onViewDay(focus)} />
    </div>
  );
}

function DaySummaryCard({ date, day, onView }: { date: string; day: DayTotals | undefined; onView: () => void }) {
  const today = todayString();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const copy = useMutation({
    mutationFn: () =>
      apiFetch<{ data: { copied: number } }>('/food-log/copy', {
        method: 'POST',
        body: JSON.stringify({ fromDate: date, toDate: today }),
      }),
    onSuccess: (res) => {
      for (const key of LOG_QUERY_KEYS) queryClient.invalidateQueries({ queryKey: [...key] });
      const n = res.data.copied;
      showToast({ message: `Copied ${n} item${n === 1 ? '' : 's'} to today`, durationMs: 3000 });
    },
    onError: (e) => showToast({ message: (e as Error)?.message || "Couldn't copy that day", durationMs: 4000 }),
  });

  const bucket = dayBucket(day, date);
  const status = day && day.entries > 0 && bucket === 'none' ? 'In progress' : ADHERENCE_LABELS[bucket];
  const pct = day ? adherencePercent(day.totals.calories, day.targets.calories) : 0;
  const size = 56;
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  const color = bucket === 'none' ? '#6b7280' : ADHERENCE_COLORS[bucket];

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
      <div className="flex items-center gap-3">
        <div className="relative shrink-0" style={{ width: size, height: size }}>
          <svg width={size} height={size} aria-hidden>
            <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
              <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeOpacity={0.2} strokeWidth={6} />
              {day && (
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={color}
                  strokeWidth={6}
                  strokeLinecap="round"
                  strokeDasharray={c}
                  strokeDashoffset={c * (1 - ringProgress(day.totals.calories, day.targets.calories))}
                />
              )}
            </g>
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-xs font-bold tabular-nums">
            {day ? `${pct}%` : '—'}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{longDate(date)}</p>
          {day ? (
            <>
              <p className="text-sm text-gray-600 dark:text-gray-300">
                <span style={{ color }} className="font-semibold">
                  {status}
                </span>{' '}
                · {Math.round(day.totals.calories).toLocaleString('en-US')} of{' '}
                {Math.round(day.targets.calories).toLocaleString('en-US')} kcal
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                <span className="text-red-500">P {day.totals.proteinG}g</span> ·{' '}
                <span className="text-orange-500">C {day.totals.carbsG}g</span> ·{' '}
                <span className="text-blue-500">F {day.totals.fatG}g</span> · {day.entries} item
                {day.entries === 1 ? '' : 's'}
              </p>
            </>
          ) : (
            <p className="text-sm text-gray-500 dark:text-gray-400">Not logged</p>
          )}
        </div>
      </div>
      <div className={`mt-3 grid gap-2 ${day && date !== today ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <button
          type="button"
          onClick={onView}
          className="min-h-[44px] rounded-xl bg-emerald-500 text-sm font-bold text-gray-950 active:scale-[0.98]"
        >
          View day
        </button>
        {day && date !== today && (
          <button
            type="button"
            onClick={() => copy.mutate()}
            disabled={copy.isPending}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-gray-300 text-sm font-semibold text-gray-800 disabled:opacity-50 dark:border-gray-700 dark:text-gray-100"
          >
            <Copy className="h-4 w-4" aria-hidden />
            {copy.isPending ? 'Copying…' : 'Copy to today'}
          </button>
        )}
      </div>
    </div>
  );
}
