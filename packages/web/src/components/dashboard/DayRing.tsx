import { ADHERENCE_COLORS, type DayTotals } from '@macrotracker/shared';
import { parseDateLocal, todayString } from '@/lib/utils';
import { dayBucket } from './use-day-totals';
import { ringProgress, ringSpecs } from './rings';

/** Arc colour for today while it is still in progress (under or close). */
const IN_PROGRESS_COLOR = '#9ca3af';

const RING_COUNT = 4;
const MACRO_COLORS = { protein: '#ef4444', carbs: '#f59e0b', fat: '#3b82f6' };

/**
 * A day number inside the day's four rings, like the Dashboard's main card:
 * calories outermost, then protein, carbs and fat. The calorie ring takes
 * the adherence colour (today stays gray until it is on target or over) so
 * it matches the calendar legend; the macro rings use their own colours.
 * The selected day gets a filled emerald disc; today is in emerald text.
 */
export function DayRing({
  date,
  day,
  selected,
  size = 46,
}: {
  date: string;
  day: DayTotals | undefined;
  selected: boolean;
  size?: number;
}) {
  const bucket = dayBucket(day, date);
  const logged = !!day && day.entries > 0;
  const calorieColor = bucket === 'none' ? IN_PROGRESS_COLOR : ADHERENCE_COLORS[bucket];
  const specs = logged ? ringSpecs(day.totals, day.targets) : null;
  const colors = [calorieColor, MACRO_COLORS.protein, MACRO_COLORS.carbs, MACRO_COLORS.fat];
  const stroke = size * 0.05;
  const gap = size * 0.018;
  const isToday = date === todayString();
  const inner = size - 2 * RING_COUNT * (stroke + gap) - 2;

  return (
    <span className="relative flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute inset-0" aria-hidden>
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          {colors.map((color, i) => {
            const r = size / 2 - stroke / 2 - i * (stroke + gap);
            const c = 2 * Math.PI * r;
            const progress = specs ? ringProgress(specs[i].eaten, specs[i].target) : 0;
            return (
              <g key={i}>
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={logged ? color : 'currentColor'}
                  strokeOpacity={logged ? 0.22 : 0.12}
                  strokeWidth={stroke}
                />
                {progress > 0 && (
                  <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    fill="none"
                    stroke={color}
                    strokeWidth={stroke}
                    strokeLinecap="round"
                    strokeDasharray={c}
                    strokeDashoffset={c * (1 - progress)}
                  />
                )}
              </g>
            );
          })}
        </g>
      </svg>
      <span
        className={`relative flex items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${
          selected ? 'bg-emerald-500 text-gray-950' : isToday ? 'text-emerald-600 dark:text-emerald-400' : ''
        }`}
        style={{ width: inner, height: inner }}
      >
        {parseDateLocal(date).getDate()}
      </span>
    </span>
  );
}
