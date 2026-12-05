'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Copy } from 'lucide-react';
import { ADHERENCE_COLORS, ADHERENCE_LABELS, ADHERENCE_ORDER } from '@macrotracker/shared';
import { apiFetch } from '@/lib/api-client';
import { LOG_QUERY_KEYS } from '@/lib/use-track-logger';
import { useToast } from '@/providers/ToastProvider';
import { WEEKDAY_INITIALS, addMonths, monthGrid, monthLabel, monthStart, shortDate } from '@/lib/dates';
import { todayString } from '@/lib/utils';
import { dayAriaLabel, useDayTotals } from './use-day-totals';
import { DayRing } from './DayRing';
import { useHorizontalSwipe } from './use-swipe';

/**
 * Month grid of day rings coloured by adherence, with a legend. Tapping a day selects it,
 * so the rings and meals below show that day. Swipe or the arrows page
 * months with an animation (no months after this one). A past logged day
 * can be copied to today.
 */
export function MonthCalendar({
  selected,
  onSelect,
}: {
  selected: string;
  onSelect: (date: string) => void;
}) {
  const today = todayString();
  const [month, setMonth] = useState(monthStart(selected));
  // Follow the selection when it moves to another month (e.g. Today).
  useEffect(() => {
    setMonth(monthStart(selected));
  }, [selected]);
  const rows = monthGrid(month);
  const cells = rows.flat().filter((d): d is string => d !== null);
  const { byDate } = useDayTotals(cells[0], cells[cells.length - 1]);
  const isCurrentMonth = month >= monthStart(today);
  const swipe = useHorizontalSwipe(
    (dir) => setMonth((m) => addMonths(m, dir)),
    (dir) => dir < 0 || !isCurrentMonth,
  );

  return (
    <div className="space-y-3" data-tutorial="month-calendar">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => swipe.go(-1)}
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
          onClick={() => swipe.go(1)}
          disabled={isCurrentMonth}
          aria-label="Next month"
          className="flex h-11 w-11 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 disabled:opacity-30 dark:text-gray-400 dark:hover:bg-gray-800"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      <div className="-m-1 overflow-hidden p-1" {...swipe.handlers}>
      <div
        ref={swipe.ref}
        style={swipe.style}
        className="grid grid-cols-7 gap-1 text-center"
        role="grid"
        aria-label={monthLabel(month)}
      >
        {WEEKDAY_INITIALS.map((w, i) => (
          <span key={i} className="pb-1 text-xs font-medium text-gray-500 dark:text-gray-400" aria-hidden>
            {w}
          </span>
        ))}
        {rows.flat().map((d, i) => {
          if (!d) return <span key={`blank-${i}`} aria-hidden />;
          const day = byDate.get(d);
          const future = d > today;
          return (
            <button
              key={d}
              type="button"
              disabled={future}
              onClick={() => onSelect(d)}
              aria-label={dayAriaLabel(d, day)}
              aria-pressed={d === selected}
              className="mx-auto flex h-11 w-11 items-center justify-center rounded-full transition-transform active:scale-95 disabled:opacity-30"
            >
              <DayRing date={d} day={day} selected={d === selected} size={44} />
            </button>
          );
        })}
      </div>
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

      {selected !== today && (byDate.get(selected)?.entries ?? 0) > 0 && <CopyToToday date={selected} />}
    </div>
  );
}

/** Copies a past day's entries to today. */
function CopyToToday({ date }: { date: string }) {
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

  return (
    <button
      type="button"
      onClick={() => copy.mutate()}
      disabled={copy.isPending}
      className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-gray-300 text-sm font-semibold text-gray-800 disabled:opacity-50 dark:border-gray-700 dark:text-gray-100"
    >
      <Copy className="h-4 w-4" aria-hidden />
      {copy.isPending ? 'Copying…' : `Copy ${shortDate(date)} to today`}
    </button>
  );
}
