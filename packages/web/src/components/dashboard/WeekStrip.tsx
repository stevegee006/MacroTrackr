'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { WEEKDAY_INITIALS, weekDays, weekStart } from '@/lib/dates';
import { addDays, todayString } from '@/lib/utils';
import { dayAriaLabel, useDayTotals } from './use-day-totals';
import { DayRing } from './DayRing';
import { useHorizontalSwipe } from './use-swipe';

/**
 * Sun to Sat for the week containing `selected`, each day number inside its
 * calorie ring (see DayRing). Swipe (or the arrows) for the previous/next week; the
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

  // The strip slides with the finger and pages with an animation.
  const swipe = useHorizontalSwipe(goWeek, (dir) => dir < 0 || !isCurrentWeek);

  return (
    <div className="flex items-center gap-1" data-tutorial="week-strip" {...swipe.handlers}>
      <button
        type="button"
        onClick={() => swipe.go(-1)}
        aria-label="Previous week"
        className="hidden h-11 w-8 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 sm:flex dark:text-gray-400 dark:hover:bg-gray-800"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>
      <div className="min-w-0 flex-1 overflow-hidden">
      <div ref={swipe.ref} style={swipe.style} className="grid grid-cols-7 gap-1" role="group" aria-label="Week">
        {days.map((d, i) => {
          const day = byDate.get(d);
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
              className="flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-2xl text-gray-700 transition-colors hover:bg-gray-100 disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <span
                className={`text-xs font-medium ${
                  isSelected || isToday ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-500 dark:text-gray-400'
                }`}
              >
                {WEEKDAY_INITIALS[i]}
              </span>
              <DayRing date={d} day={day} selected={isSelected} size={44} />
            </button>
          );
        })}
      </div>
      </div>
      <button
        type="button"
        onClick={() => swipe.go(1)}
        disabled={isCurrentWeek}
        aria-label="Next week"
        className="hidden h-11 w-8 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 disabled:opacity-30 sm:flex dark:text-gray-400 dark:hover:bg-gray-800"
      >
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  );
}
