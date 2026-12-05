'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ADHERENCE_COLORS } from '@macrotracker/shared';
import { WEEKDAY_INITIALS, weekDays, weekStart } from '@/lib/dates';
import { addDays, parseDateLocal, todayString } from '@/lib/utils';
import { dayAriaLabel, dayBucket, useDayTotals } from './use-day-totals';
import { useHorizontalSwipe } from './use-swipe';

/**
 * Sun to Sat for the week containing `selected`, with an adherence dot under
 * each logged day. Swipe (or the arrows) for the previous/next week; the
 * selection moves by 7 days so the strip always shows the selected day.
 * Weeks after the current one are not reachable.
 */
export function WeekStrip({ selected, onSelect }: { selected: string; onSelect: (date: string) => void }) {
  const today = todayString();
  const start = weekStart(selected);
  const days = weekDays(start);
  const isCurrentWeek = start >= weekStart(today);
  const { byDate } = useDayTotals(start, days[6]);

  const goWeek = (offset: number) => {
    if (offset > 0 && isCurrentWeek) return;
    const next = addDays(selected, offset * 7);
    onSelect(next > today ? today : next);
  };

  const swipe = useHorizontalSwipe(goWeek);

  return (
    <div
      className="flex items-center gap-1"
      data-tutorial="week-strip"
      {...swipe}
    >
      <button
        type="button"
        onClick={() => goWeek(-1)}
        aria-label="Previous week"
        className="hidden h-11 w-8 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 sm:flex dark:text-gray-400 dark:hover:bg-gray-800"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>
      <div className="grid flex-1 grid-cols-7 gap-1" role="group" aria-label="Week">
        {days.map((d, i) => {
          const day = byDate.get(d);
          const bucket = dayBucket(day, d);
          const isSelected = d === selected;
          const isToday = d === today;
          const future = d > today;
          return (
            <button
              key={d}
              type="button"
              onClick={() => onSelect(d)}
              aria-label={dayAriaLabel(d, day)}
              aria-pressed={isSelected}
              disabled={future}
              className={`flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-2xl transition-colors disabled:opacity-40 ${
                isSelected
                  ? 'bg-emerald-500 text-gray-950'
                  : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'
              }`}
            >
              <span className={`text-xs font-medium ${isSelected ? 'text-gray-900' : 'text-gray-500 dark:text-gray-400'}`}>
                {WEEKDAY_INITIALS[i]}
              </span>
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full text-[15px] font-semibold tabular-nums ${
                  isToday && !isSelected ? 'ring-1 ring-emerald-500' : ''
                }`}
              >
                {parseDateLocal(d).getDate()}
              </span>
              <span
                aria-hidden
                className="h-1.5 w-1.5 rounded-full"
                style={{
                  background: bucket === 'none' ? 'transparent' : ADHERENCE_COLORS[bucket],
                  boxShadow: isSelected && bucket !== 'none' ? '0 0 0 1.5px #030712' : undefined,
                }}
              />
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => goWeek(1)}
        disabled={isCurrentWeek}
        aria-label="Next week"
        className="hidden h-11 w-8 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 disabled:opacity-30 sm:flex dark:text-gray-400 dark:hover:bg-gray-800"
      >
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  );
}
