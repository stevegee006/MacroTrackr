'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Minus, Plus, Star } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { useTrackLogger, type LogTarget } from '@/lib/use-track-logger';
import { NutritionLabel } from '@/components/food/NutritionLabel';
import { LabelScanner } from '@/components/scanner/LabelScanner';
import { MealChips } from './ContextChip';
import { SheetFooter } from './SheetFooter';
import { selectAllOnFocus } from '@/lib/select-on-focus';
import {
  MEAL_TYPE_LABELS,
  quickAddServing,
  type DailySummary,
  type FoodItem,
  type LastServing,
  type MealType,
} from '@macrotracker/shared';

const QUICK_PICKS = [
  { label: '½', value: 0.5 },
  { label: '1', value: 1 },
  { label: '1½', value: 1.5 },
  { label: '2', value: 2 },
];

function round(n: number, places = 2) {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

interface ServingStepProps {
  food: FoodItem;
  lastServing?: LastServing | null;
  target: LogTarget;
  onMeal: (m: MealType) => void;
  onBack: () => void;
  onAdded: () => void;
}

/** Serving, meal and impact on one card, inside the Track sheet. */
export function ServingStep({ food: initialFood, lastServing, target, onMeal, onBack, onAdded }: ServingStepProps) {
  const [food, setFood] = useState(initialFood);
  const start = quickAddServing(food, lastServing);
  // The basis is one serving of this size; the stepper counts servings and
  // the grams box is servings x basis, kept in sync both ways.
  const basisG = start.servingSizeG;
  const [qtyText, setQtyText] = useState(String(start.servingQty));
  const [gramsText, setGramsText] = useState(String(round(start.servingQty * basisG, 1)));
  const qty = parseFloat(qtyText) || 0;
  const { logFood } = useTrackLogger();
  const queryClient = useQueryClient();

  function setQty(n: number) {
    const q = Math.max(0, round(n));
    setQtyText(String(q));
    setGramsText(String(round(q * basisG, 1)));
  }

  function setGrams(text: string) {
    setGramsText(text);
    const g = parseFloat(text);
    if (Number.isFinite(g) && basisG > 0) setQtyText(String(round(g / basisG)));
  }

  const { data: favIds } = useQuery({
    queryKey: ['favorite-ids'],
    queryFn: () => apiFetch<{ data: string[] }>('/favorites/ids'),
  });
  const isFavorite = favIds?.data.includes(food.id) ?? false;
  const favMutation = useMutation({
    mutationFn: () => apiFetch(`/favorites/${food.id}`, { method: isFavorite ? 'DELETE' : 'PUT' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['favorite-ids'] });
      queryClient.invalidateQueries({ queryKey: ['favorites'] });
    },
  });

  const { data: summaryRes } = useQuery({
    queryKey: ['food-log-summary', target.date],
    queryFn: () => apiFetch<{ data: DailySummary }>(`/food-log/summary?date=${target.date}`),
  });
  const summary = summaryRes?.data;

  const add = useMutation({
    mutationFn: () => logFood(food, { servingSizeG: basisG, servingQty: qty }, target),
    onSuccess: onAdded,
  });

  const factor = (basisG * qty) / 100;
  const adds = {
    kcal: Math.round(food.caloriesPer100g * factor),
    p: Math.round(food.proteinPer100g * factor),
    c: Math.round(food.carbsPer100g * factor),
    f: Math.round(food.fatPer100g * factor),
  };

  return (
    <div className="space-y-5 pb-2">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="-ml-2 flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-[15px] text-gray-600 dark:text-gray-300"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden /> Back
        </button>
        <button
          type="button"
          onClick={() => favMutation.mutate()}
          aria-pressed={isFavorite}
          aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          className="flex h-11 w-11 items-center justify-center rounded-full text-amber-500"
        >
          <Star className="h-6 w-6" fill={isFavorite ? 'currentColor' : 'none'} />
        </button>
      </div>

      <div>
        <h3 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{food.name}</h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          {food.brand ? `${food.brand} · ` : ''}per serving ({round(basisG, 1)}g)
        </p>
      </div>

      <div className="grid grid-cols-[1fr_auto] gap-3">
        <div>
          <span className="mb-1.5 block text-sm font-semibold text-gray-600 dark:text-gray-300">Servings</span>
          <div className="flex items-center rounded-2xl border border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-900">
            <button
              type="button"
              aria-label="One less serving"
              onClick={() => setQty(Math.max(0.5, qty - 0.5))}
              className="flex h-12 w-12 items-center justify-center text-gray-700 dark:text-gray-200"
            >
              <Minus className="h-5 w-5" />
            </button>
            <input
              inputMode="decimal"
              aria-label="Servings"
              value={qtyText}
              onFocus={selectAllOnFocus}
              onChange={(e) => {
                setQtyText(e.target.value);
                const n = parseFloat(e.target.value);
                if (Number.isFinite(n)) setGramsText(String(round(n * basisG, 1)));
              }}
              className="w-full min-w-0 bg-transparent text-center text-lg font-bold text-gray-900 outline-none dark:text-gray-100"
            />
            <button
              type="button"
              aria-label="One more serving"
              onClick={() => setQty(qty + 0.5)}
              className="flex h-12 w-12 items-center justify-center text-gray-700 dark:text-gray-200"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
        </div>
        <label className="block w-32">
          <span className="mb-1.5 block text-sm font-semibold text-gray-600 dark:text-gray-300">Amount</span>
          <span className="flex h-12 items-center rounded-2xl border border-gray-300 bg-white px-3 dark:border-gray-700 dark:bg-gray-900">
            <input
              inputMode="decimal"
              aria-label="Amount in grams"
              value={gramsText}
              onFocus={selectAllOnFocus}
              onChange={(e) => setGrams(e.target.value)}
              className="w-full min-w-0 bg-transparent text-lg font-bold text-gray-900 outline-none dark:text-gray-100"
            />
            <span className="text-gray-500">g</span>
          </span>
        </label>
      </div>

      <div className="flex gap-2">
        {QUICK_PICKS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => setQty(p.value)}
            aria-label={`${p.value} serving${p.value === 1 ? '' : 's'}`}
            className={`h-11 min-w-[52px] rounded-full px-3 text-[15px] font-bold ${
              qty === p.value
                ? 'bg-emerald-500 text-gray-950'
                : 'bg-gray-200 text-gray-800 dark:bg-gray-800 dark:text-gray-100'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div>
        <span className="mb-1.5 block text-sm font-semibold text-gray-600 dark:text-gray-300">Meal</span>
        <MealChips value={target.meal} onChange={onMeal} />
      </div>

      <ImpactCard adds={adds} summary={summary} />

      <details className="rounded-2xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-900">
        <summary className="min-h-[28px] cursor-pointer text-sm font-semibold text-gray-700 dark:text-gray-200">
          Per 100g values
        </summary>
        <div className="mt-3 space-y-3">
          <NutritionLabel food={food} onUpdated={setFood} />
          {food.barcode && <LabelScanner existingFoodId={food.id} onResult={setFood} />}
        </div>
      </details>

      <SheetFooter>
        <button
          type="button"
          onClick={() => add.mutate()}
          disabled={add.isPending || qty <= 0}
          className="h-14 w-full rounded-2xl bg-emerald-500 text-lg font-bold text-gray-950 transition-transform active:scale-[0.99] disabled:opacity-50"
        >
          {add.isPending ? 'Adding…' : `Add to ${MEAL_TYPE_LABELS[target.meal]}`}
        </button>
        {add.isError && (
          <p role="alert" className="mt-2 text-sm text-red-500">
            {(add.error as Error)?.message || 'Could not add. Try again.'}
          </p>
        )}
      </SheetFooter>
    </div>
  );
}

const BARS = [
  { key: 'p', label: 'P', name: 'Protein', total: 'proteinG', color: '#f87171', dim: 'rgba(248,113,113,0.45)' },
  { key: 'c', label: 'C', name: 'Carbs', total: 'carbsG', color: '#fb923c', dim: 'rgba(251,146,60,0.45)' },
  { key: 'f', label: 'F', name: 'Fat', total: 'fatG', color: '#60a5fa', dim: 'rgba(96,165,250,0.45)' },
] as const;

/** What this entry adds to the day, against target, before committing. */
function ImpactCard({
  adds,
  summary,
}: {
  adds: { kcal: number; p: number; c: number; f: number };
  summary?: DailySummary;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
      <div className="flex items-baseline justify-between">
        <span className="text-sm text-gray-600 dark:text-gray-300">This adds</span>
        <span className="text-xl font-bold text-gray-900 dark:text-gray-100">{adds.kcal} kcal</span>
      </div>
      {summary && (
        <p className="mt-0.5 text-right text-xs text-gray-500 dark:text-gray-400">
          {summary.totals.calories + adds.kcal} of {summary.targets.calories} kcal for the day
        </p>
      )}
      <div className="mt-3 space-y-3">
        {BARS.map((b) => {
          const add = adds[b.key];
          const have = summary ? summary.totals[b.total] : 0;
          const target = summary ? summary.targets[b.total] : 0;
          const scale = Math.max(target, have + add, 1);
          return (
            <div key={b.key}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold" style={{ color: b.color }}>
                  {b.name}
                </span>
                <span className="tabular-nums text-gray-600 dark:text-gray-300">
                  +{add}g{summary ? ` → ${have + add} / ${target}g` : ''}
                </span>
              </div>
              <div
                className="mt-1 flex h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800"
                role="img"
                aria-label={`${b.name}: ${have}g eaten plus ${add}g${summary ? ` of ${target}g` : ''}`}
              >
                <span style={{ width: `${(have / scale) * 100}%`, background: b.dim }} />
                <span style={{ width: `${(add / scale) * 100}%`, background: b.color }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
