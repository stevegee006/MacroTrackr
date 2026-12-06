'use client';

import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import { ADHERENCE_COLORS, ADHERENCE_LABELS, type AdherenceBucket, type MacroTotals } from '@macrotracker/shared';
import { Card } from '@/components/ui/Card';
import { macroStatus, type MacroStatus, type TrendPoint } from '@/lib/trends';

const ROWS: { key: keyof MacroTotals; label: string; color: string }[] = [
  { key: 'proteinG', label: 'Protein', color: 'text-red-500' },
  { key: 'carbsG', label: 'Carbs', color: 'text-orange-500' },
  { key: 'fatG', label: 'Fat', color: 'text-blue-500' },
  { key: 'fiberG', label: 'Fiber', color: 'text-emerald-500' },
];

/**
 * Macro adherence grid: a row per macro, a column per day (or week),
 * coloured like the calorie chart: on target (within 10%, check), over
 * (arrow up), close (80 to 90%) and under (below 80%) (arrow down). Empty
 * dashed cells were not logged.
 */
/** "Sep" from a week label like "Sep 6". */
const month = (label: string) => label.slice(0, 3);

export function MacroGrid({ points }: { points: TrendPoint[] }) {
  const cols = `4.25rem repeat(${points.length}, minmax(0, 1fr))`;
  const dense = points.length > 10;

  return (
    <Card>
      <p className="mb-3 text-sm font-semibold text-gray-800 dark:text-gray-100">Macros on target</p>
      <div className="grid items-center gap-1" style={{ gridTemplateColumns: cols }} role="table" aria-label="Macros within 10% of target">
        <span role="columnheader" />
        {points.map((p, i) => (
          <span
            key={p.key}
            role="columnheader"
            className={`text-center text-[10px] leading-tight ${dense ? '' : 'truncate'} ${
              p.inProgress ? 'font-bold text-emerald-600 dark:text-emerald-400' : 'text-gray-500 dark:text-gray-400'
            }`}
          >
            {dense ? (
              // Week columns read "6, 13, 20…": the month sits above the first column of each month.
              <>
                <span className="block whitespace-nowrap">
                  {i === 0 || month(points[i - 1].label) !== month(p.label) ? month(p.label) : ' '}
                </span>
                <span className="block">{p.label.replace(/^\w{3} /, '')}</span>
              </>
            ) : (
              p.label
            )}
          </span>
        ))}

        {ROWS.map((row) => (
          <Row key={row.key} row={row} points={points} />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-gray-100 pt-3 text-xs text-gray-600 dark:border-gray-800 dark:text-gray-300">
        {(['hit', 'close', 'over', 'under'] as MacroStatus[]).map((st) => (
          <li key={st} className="flex items-center gap-1">
            <Cell status={st} small />
            {st === 'hit' ? 'Within 10%' : ADHERENCE_LABELS[STATUS[st].bucket]}
          </li>
        ))}
      </ul>
    </Card>
  );
}

// Same colours as the calorie chart's buckets; the icon carries the meaning
// too, so colour isn't the only signal.
const STATUS: Record<MacroStatus, { bucket: AdherenceBucket; text: string; word: string }> = {
  hit: { bucket: 'on-target', text: '#030712', word: 'on target' },
  close: { bucket: 'close', text: '#030712', word: 'close' },
  over: { bucket: 'over', text: '#ffffff', word: 'over' },
  under: { bucket: 'under', text: '#ffffff', word: 'under' },
};

function Cell({ status, small = false }: { status: MacroStatus; small?: boolean }) {
  const { bucket, text } = STATUS[status];
  const icon = small ? 'h-3 w-3' : status === 'hit' ? 'h-3.5 w-3.5' : 'h-3 w-3';
  return (
    <span
      className={`flex items-center justify-center rounded ${small ? 'h-4 w-4' : 'mx-auto aspect-square w-full max-w-8'}`}
      style={{ background: ADHERENCE_COLORS[bucket], color: text }}
    >
      {status === 'hit' ? (
        <Check className={icon} aria-hidden />
      ) : status === 'over' ? (
        <ArrowUp className={icon} aria-hidden />
      ) : (
        <ArrowDown className={icon} aria-hidden />
      )}
    </span>
  );
}

function Row({ row, points }: { row: (typeof ROWS)[number]; points: TrendPoint[] }) {
  return (
    <>
      <span role="rowheader" className={`text-xs font-semibold ${row.color}`}>
        {row.label}
      </span>
      {points.map((p) => {
        if (!p.totals) {
          return (
            <span
              key={p.key}
              role="cell"
              aria-label={`${row.label}, ${p.label}: not logged`}
              className="mx-auto aspect-square w-full max-w-8 rounded border border-dashed border-gray-300 dark:border-gray-700"
            />
          );
        }
        const eaten = p.totals[row.key];
        const target = p.targets[row.key];
        const status = macroStatus(eaten, target);
        return (
          <span
            key={p.key}
            role="cell"
            aria-label={`${row.label}, ${p.label}: ${eaten}g of ${target}g, ${STATUS[status].word}${
              p.inProgress ? ' (in progress)' : ''
            }`}
            title={`${eaten}g of ${target}g`}
            className={`flex ${p.inProgress ? 'opacity-50' : ''}`}
          >
            <Cell status={status} />
          </span>
        );
      })}
    </>
  );
}
