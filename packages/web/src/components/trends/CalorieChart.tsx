'use client';

import { ADHERENCE_COLORS, ADHERENCE_LABELS, type AdherenceBucket } from '@macrotracker/shared';
import { Card } from '@/components/ui/Card';
import { chartMax, type TrendPoint } from '@/lib/trends';

const IN_PROGRESS = '#9ca3af';
const LEGEND: AdherenceBucket[] = ['on-target', 'close', 'over', 'under'];

/**
 * Calories per day (7D) or weekly average (30D, 90D). Fixed y-axis (120% of
 * target, or the top value if higher), a dashed target line with its value,
 * bars coloured by adherence with the value above, and today / this week
 * muted as "in progress".
 */
export function CalorieChart({ points, weekly }: { points: TrendPoint[]; weekly: boolean }) {
  const target = points[points.length - 1]?.targets.calories ?? 0;
  const values = points.map((p) => p.totals?.calories ?? 0);
  const max = chartMax(values, target);

  const W = 360;
  const H = 200;
  const pad = { top: 18, right: 8, bottom: 26, left: 8 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const slot = plotW / Math.max(points.length, 1);
  const barW = Math.min(slot * 0.62, 34);
  const y = (v: number) => pad.top + plotH - (v / max) * plotH;
  const fontSize = points.length > 10 ? 8 : 10;

  const summary = points
    .map((p) =>
      p.totals
        ? `${p.label}: ${p.totals.calories} kcal${p.inProgress ? ' (in progress)' : `, ${ADHERENCE_LABELS[p.bucket].toLowerCase()}`}`
        : `${p.label}: not logged`,
    )
    .join('; ');

  return (
    <Card>
      <div className="mb-2 flex items-baseline justify-between">
        <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">
          Calories {weekly ? '· weekly average per logged day' : '· daily'}
        </p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Calories. Target ${target} kcal. ${summary}`}>
        {/* Baseline */}
        <line x1={pad.left} x2={W - pad.right} y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity={0.15} />

        {points.map((p, i) => {
          const cx = pad.left + slot * i + slot / 2;
          const v = p.totals?.calories ?? 0;
          const color = p.inProgress ? IN_PROGRESS : ADHERENCE_COLORS[p.bucket];
          return (
            <g key={p.key}>
              {p.totals && (
                <>
                  <rect
                    x={cx - barW / 2}
                    y={y(v)}
                    width={barW}
                    height={Math.max(y(0) - y(v), 1)}
                    rx={3}
                    fill={color}
                    fillOpacity={p.inProgress ? 0.45 : 1}
                  />
                  <text
                    x={cx}
                    y={y(v) - 4}
                    textAnchor="middle"
                    fontSize={fontSize}
                    fontWeight={600}
                    className="fill-gray-700 dark:fill-gray-200"
                  >
                    {v >= 1000 && points.length > 10 ? `${(v / 1000).toFixed(1)}k` : v.toLocaleString('en-US')}
                  </text>
                </>
              )}
              <text
                x={cx}
                y={H - 8}
                textAnchor="middle"
                fontSize={fontSize}
                className={p.inProgress ? 'fill-emerald-600 dark:fill-emerald-400' : 'fill-gray-500 dark:fill-gray-400'}
                fontWeight={p.inProgress ? 700 : 400}
              >
                {points.length > 10 && i % 2 === 1 && !p.inProgress ? '' : p.label}
              </text>
            </g>
          );
        })}

        {/* Target line, drawn over the bars */}
        {target > 0 && (
          <g>
            <line
              x1={pad.left}
              x2={W - pad.right}
              y1={y(target)}
              y2={y(target)}
              stroke="#10b981"
              strokeWidth={1.5}
              strokeDasharray="5 4"
            />
            <text x={W - pad.right} y={y(target) - 4} textAnchor="end" fontSize={10} fontWeight={700} fill="#10b981">
              Target {target.toLocaleString('en-US')}
            </text>
          </g>
        )}
      </svg>

      <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 border-t border-gray-100 pt-3 text-xs text-gray-600 dark:border-gray-800 dark:text-gray-300">
        {LEGEND.map((b) => (
          <li key={b} className="flex items-center gap-1.5">
            <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: ADHERENCE_COLORS[b] }} />
            {ADHERENCE_LABELS[b]}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-sm opacity-50" style={{ background: IN_PROGRESS }} />
          In progress
        </li>
      </ul>
    </Card>
  );
}
