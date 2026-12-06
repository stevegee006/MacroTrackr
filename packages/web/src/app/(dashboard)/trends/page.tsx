'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Loader2, RefreshCw, Ruler, TrendingUp } from 'lucide-react';
import type { BodyMeasurement, MacroPlan, MacroTotals } from '@macrotracker/shared';
import { apiFetch } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { addDays, todayString } from '@/lib/utils';
import { dateOnly } from '@/lib/dates';
import {
  TREND_RANGES,
  percentOfTarget,
  rangeStart,
  trendPoints,
  trendSummary,
  type TrendRange,
} from '@/lib/trends';
import { useDayTotals } from '@/components/dashboard/use-day-totals';
import { CalorieChart } from '@/components/trends/CalorieChart';
import { MacroGrid } from '@/components/trends/MacroGrid';
import { LineChart } from '@/components/trends/LineChart';
import { useHealthBodySync } from '@/hooks/useHealthKit';
import { useTrack } from '@/components/track/TrackProvider';
import { MeasurementsTab } from '@/components/body/Measurements';
import { PhotosTab } from '@/components/body/ProgressPhotos';

type TrendsTab = 'nutrition' | 'measurements';

// Used only when no day in the range has a stored target and there is no
// active plan.
const DEFAULT_TARGETS: MacroTotals = { calories: 2050, proteinG: 180, carbsG: 205, fatG: 55, fiberG: 30, sugarG: 50 };

const LB_PER_KG = 2.20462;
const IN_PER_CM = 1 / 2.54;

const TILE_LABEL = 'mb-1 text-xs text-gray-600 dark:text-gray-300';
const TILE_VALUE = 'text-lg font-bold text-gray-900 dark:text-gray-100';
const TILE_NOTE = 'mt-0.5 text-xs text-gray-600 dark:text-gray-300';

export default function TrendsPage() {
  const [tab, setTab] = useState<TrendsTab>('nutrition');
  const [range, setRange] = useState<TrendRange>(7);
  const today = todayString();
  const from = rangeStart(range, today);
  const bodyFrom = addDays(today, -(range - 1));

  const { byDate, isLoading: rangeLoading } = useDayTotals(from, today);

  const { data: plansRes } = useQuery({
    queryKey: ['macro-plans'],
    queryFn: () => apiFetch<{ data: MacroPlan[] }>('/macro-plan'),
  });

  const { data: measureRes, isLoading: measureLoading } = useQuery({
    queryKey: ['measurements-range', bodyFrom, today],
    queryFn: () => apiFetch<{ data: BodyMeasurement[] }>(`/measurements/range?from=${bodyFrom}&to=${today}`),
    enabled: tab === 'measurements',
  });

  // Latest measurement of all time, so "Current weight" shows even when the
  // last weigh-in is older than the range.
  const { data: latestRes } = useQuery({
    queryKey: ['measurements', 'latest'],
    queryFn: () => apiFetch<{ data: BodyMeasurement[] }>('/measurements?page=1&limit=20'),
    enabled: tab === 'measurements',
  });

  const { data: settingsData } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ data: { preferredUnits: string } }>('/users/me/settings'),
  });
  const isImperial = settingsData?.data?.preferredUnits === 'IMPERIAL';

  const health = useHealthBodySync();
  const { openTrack } = useTrack();

  const activePlan = plansRes?.data?.find((p) => p.isActive);
  const fallback: MacroTotals = activePlan
    ? {
        calories: activePlan.targetCalories,
        proteinG: activePlan.targetProteinG,
        carbsG: activePlan.targetCarbsG,
        fatG: activePlan.targetFatG,
        fiberG: DEFAULT_TARGETS.fiberG,
        sugarG: DEFAULT_TARGETS.sugarG,
      }
    : DEFAULT_TARGETS;

  const points = trendPoints(range, today, byDate, fallback);
  const summary = trendSummary(range, today, byDate, fallback);

  // ── Body ──
  const measurements = measureRes?.data ?? [];
  const dateOf = (m: BodyMeasurement) => dateOnly(m.measuredAt);
  function series(key: keyof BodyMeasurement, convert?: (v: number) => number) {
    return measurements
      .filter((m) => m[key] != null)
      .map((m) => ({ date: dateOf(m), value: convert ? convert(m[key] as number) : (m[key] as number) }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  const toIn = isImperial ? (v: number) => Math.round(v * IN_PER_CM * 10) / 10 : undefined;
  const toLbs = isImperial ? (v: number) => Math.round(v * LB_PER_KG * 10) / 10 : undefined;
  const lenUnit = isImperial ? 'in' : 'cm';
  const wtUnit = isImperial ? 'lbs' : 'kg';

  const weightData = series('weightKg', toLbs);
  const bfData = series('bodyFatPct');
  const leanData = series('leanMassKg', toLbs);

  const latestAll = latestRes?.data ?? [];
  const latestWeighed = latestAll.find((m) => m.weightKg != null);
  const latestFat = latestAll.find((m) => m.bodyFatPct != null);
  const currentWeight = latestWeighed?.weightKg != null ? (toLbs ? toLbs(latestWeighed.weightKg) : latestWeighed.weightKg) : null;
  const weightChange =
    weightData.length > 1 ? weightData[weightData.length - 1].value - weightData[0].value : null;

  const circumCharts = [
    { key: 'waist' as const, label: 'Waist', color: '#3b82f6' },
    { key: 'hip' as const, label: 'Hip', color: '#a855f7' },
    { key: 'chest' as const, label: 'Chest', color: '#ef4444' },
    { key: 'abdomen' as const, label: 'Abdomen', color: '#f97316' },
    { key: 'neck' as const, label: 'Neck', color: '#06b6d4' },
    { key: 'shoulder' as const, label: 'Shoulder', color: '#8b5cf6' },
    { key: 'thighR' as const, label: 'Thigh R', color: '#ec4899' },
    { key: 'thighL' as const, label: 'Thigh L', color: '#f43f5e' },
    { key: 'bicepR' as const, label: 'Bicep R', color: '#14b8a6' },
    { key: 'bicepL' as const, label: 'Bicep L', color: '#0d9488' },
    { key: 'calfR' as const, label: 'Calf R', color: '#64748b' },
    { key: 'calfL' as const, label: 'Calf L', color: '#475569' },
  ]
    .map((c) => ({ ...c, data: series(c.key, toIn) }))
    .filter((c) => c.data.length > 0);

  const loading = tab === 'nutrition' ? rangeLoading && byDate.size === 0 : measureLoading;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Trends</h1>
        <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-300">Your progress over time</p>
      </div>

      <div className="flex rounded-xl bg-gray-100 p-1 dark:bg-gray-800" data-tutorial="trends-tabs">
        {[
          { key: 'nutrition' as const, label: 'Nutrition', icon: TrendingUp },
          { key: 'measurements' as const, label: 'Body', icon: Ruler },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            aria-pressed={tab === key}
            className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors ${
              tab === key
                ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-gray-100'
                : 'text-gray-600 hover:text-gray-800 dark:text-gray-300 dark:hover:text-gray-100'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      <div className="flex gap-2" role="group" aria-label="Range">
        {TREND_RANGES.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRange(r)}
            aria-pressed={range === r}
            className={`min-h-[40px] flex-1 rounded-full border text-sm font-semibold transition-colors ${
              range === r
                ? 'border-emerald-500 bg-emerald-500 text-gray-950'
                : 'border-gray-300 text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800'
            }`}
          >
            {r}D
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : tab === 'nutrition' ? (
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-3">
            <Card className="px-3 py-3">
              <p className={TILE_LABEL}>Avg calories</p>
              <p className={TILE_VALUE}>{summary.avgCalories != null ? summary.avgCalories.toLocaleString('en-US') : '—'}</p>
              <p className={TILE_NOTE}>
                {summary.avgCalories != null ? percentOfTarget(summary.avgCalories, summary.calorieTarget) : 'No data'}
              </p>
            </Card>
            <Card className="px-3 py-3">
              <p className={TILE_LABEL}>Avg protein</p>
              <p className={TILE_VALUE}>{summary.avgProtein != null ? `${summary.avgProtein}g` : '—'}</p>
              <p className={TILE_NOTE}>
                {summary.avgProtein != null ? percentOfTarget(summary.avgProtein, summary.proteinTarget) : 'No data'}
              </p>
            </Card>
            <Card className="px-3 py-3">
              <p className={TILE_LABEL}>Days logged</p>
              <p className={TILE_VALUE}>
                {summary.daysLogged}
                <span className="text-sm font-semibold text-gray-500 dark:text-gray-400"> of {summary.totalDays}</span>
              </p>
              <p className={TILE_NOTE}>{Math.round((summary.daysLogged / summary.totalDays) * 100)}% of days</p>
            </Card>
          </div>

          <CalorieChart points={points} weekly={range !== 7} />
          <MacroGrid points={points} />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-3">
            <Card className="px-3 py-3">
              <p className={TILE_LABEL}>Current weight</p>
              <p className={TILE_VALUE}>{currentWeight != null ? currentWeight.toFixed(1) : '—'}</p>
              <p className={TILE_NOTE}>{currentWeight != null ? wtUnit : 'No data'}</p>
            </Card>
            <Card className="px-3 py-3">
              <p className={TILE_LABEL}>{range}-day change</p>
              <p
                className={`text-lg font-bold ${
                  weightChange == null
                    ? 'text-gray-900 dark:text-gray-100'
                    : weightChange <= 0
                      ? 'text-emerald-500'
                      : 'text-red-400'
                }`}
              >
                {weightChange != null ? `${weightChange > 0 ? '+' : ''}${weightChange.toFixed(1)}` : '—'}
              </p>
              <p className={TILE_NOTE}>
                {weightChange != null ? `${wtUnit} ${weightChange > 0 ? 'gained' : 'lost'}` : 'Need 2 weigh-ins'}
              </p>
            </Card>
            <Card className="px-3 py-3">
              <p className={TILE_LABEL}>Body fat</p>
              <p className={TILE_VALUE}>{latestFat?.bodyFatPct != null ? `${latestFat.bodyFatPct.toFixed(1)}%` : '—'}</p>
              <p className={TILE_NOTE}>{latestFat?.bodyFatPct != null ? 'Latest' : 'No data'}</p>
            </Card>
          </div>

          {health.available && (
            <button
              type="button"
              onClick={() => void health.sync(true)}
              disabled={health.syncing}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-gray-300 text-sm font-semibold text-gray-800 disabled:opacity-60 dark:border-gray-700 dark:text-gray-100"
            >
              {health.syncing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
              {health.syncing ? 'Syncing…' : 'Sync from Apple Health'}
            </button>
          )}
          {health.result && (
            <p className="text-center text-xs text-gray-600 dark:text-gray-300" role="status">
              {health.result.created + health.result.updated > 0
                ? `Added ${health.result.created} day${health.result.created === 1 ? '' : 's'}, filled in ${health.result.updated} from Apple Health`
                : health.result.read > 0
                  ? 'Already up to date with Apple Health'
                  : 'No weight or body fat found in Apple Health'}
            </p>
          )}

          <LineChart
            data={weightData}
            label={`Weight (${wtUnit})`}
            color="#10b981"
            unit={wtUnit}
            emptyText={`No weigh-ins in the last ${range} days`}
            emptyAction={{ label: 'Log weight', onClick: () => openTrack({ view: 'weight' }) }}
          />
          <LineChart
            data={bfData}
            label="Body Fat (%)"
            color="#f59e0b"
            unit="%"
            emptyText={`No body fat readings in the last ${range} days`}
          />
          <LineChart
            data={leanData}
            label={`Lean Mass (${wtUnit})`}
            color="#06b6d4"
            unit={wtUnit}
            emptyText={`No lean mass readings in the last ${range} days`}
          />

          {circumCharts.length > 0 && (
            <>
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-300">Measurements</p>
              {circumCharts.map((c) => (
                <LineChart key={c.key} data={c.data} label={`${c.label} (${lenUnit})`} color={c.color} unit={lenUnit} />
              ))}
            </>
          )}

          <BodySection title="Measurement log" note="Weigh-ins, body fat and circumferences">
            <MeasurementsTab />
          </BodySection>
          <BodySection title="Progress photos">
            <PhotosTab />
          </BodySection>
        </div>
      )}
    </div>
  );
}

/** Collapsible block under the Body charts; closed so the charts stay first. */
function BodySection({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-700/60 dark:bg-gray-900/80 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-[15px] font-semibold text-gray-900 dark:text-gray-100">{title}</span>
          {note && <span className="block text-xs text-gray-600 dark:text-gray-300">{note}</span>}
        </span>
        <ChevronDown className="h-5 w-5 shrink-0 text-gray-500 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="mt-3 space-y-4">{children}</div>
    </details>
  );
}
