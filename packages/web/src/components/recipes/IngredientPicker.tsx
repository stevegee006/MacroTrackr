'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ScanBarcode, Search } from 'lucide-react';
import type { FoodItem, FoodWithLastServing } from '@macrotracker/shared';
import { apiFetch } from '@/lib/api-client';
import { importExternalFood, type ExternalFood } from '@/lib/external-food';
import { Spinner } from '@/components/ui/Spinner';
import { selectAllOnFocus } from '@/lib/select-on-focus';
import { BarcodeView } from '@/components/track/TrackContent';

// Adds one ingredient to a recipe: find a food (search, recent, brands or a
// barcode scan), then say how much went in.

const BACK = '-ml-2 flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-[15px] text-gray-600 dark:text-gray-300';
const SECTION = 'text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300';

/** Recipes can't contain recipes. */
const notRecipe = (f: FoodItem) => f.source !== 'RECIPE';

export function IngredientPicker({
  onPick,
  onCancel,
  initial,
}: {
  onPick: (food: FoodItem, grams: number) => void;
  onCancel: () => void;
  /** Edit the amount of an ingredient already in the recipe. */
  initial?: { food: FoodItem; grams: number };
}) {
  const [step, setStep] = useState<{ name: 'find' } | { name: 'scan' } | { name: 'amount'; food: FoodItem; grams?: number }>(
    initial ? { name: 'amount', food: initial.food, grams: initial.grams } : { name: 'find' },
  );
  const [query, setQuery] = useState('');

  if (step.name === 'scan') {
    return (
      <div className="space-y-3">
        <BarcodeView onBack={() => setStep({ name: 'find' })} onFood={(food) => setStep({ name: 'amount', food })} />
      </div>
    );
  }

  if (step.name === 'amount') {
    return (
      <AmountStep
        food={step.food}
        initialGrams={step.grams}
        onBack={initial ? onCancel : () => setStep({ name: 'find' })}
        onAdd={(grams) => onPick(step.food, grams)}
        editing={!!initial}
      />
    );
  }

  return (
    <div className="space-y-4 pb-2">
      <button type="button" onClick={onCancel} className={BACK}>
        <ChevronLeft className="h-5 w-5" aria-hidden /> Recipe
      </button>
      <div className="flex gap-2">
        <label className="relative block flex-1">
          <span className="sr-only">Search foods or brands</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            enterKeyHint="search"
            placeholder="Search foods or brands"
            className="h-14 w-full rounded-2xl border-2 border-gray-300 bg-white pl-12 pr-4 text-base text-gray-900 outline-none placeholder:text-gray-400 focus:border-emerald-500 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100"
          />
        </label>
        <button
          type="button"
          onClick={() => setStep({ name: 'scan' })}
          aria-label="Scan a barcode"
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-gray-200 bg-white text-orange-500 dark:border-gray-700 dark:bg-gray-900"
        >
          <ScanBarcode className="h-6 w-6" aria-hidden />
        </button>
      </div>
      <Results query={query} onFood={(food) => setStep({ name: 'amount', food })} />
    </div>
  );
}

function useDebounced(value: string, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value.trim()), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function Results({ query, onFood }: { query: string; onFood: (food: FoodItem) => void }) {
  const q = useDebounced(query);
  const recent = useQuery({
    queryKey: ['track-recent'],
    queryFn: () => apiFetch<{ data: FoodWithLastServing[] }>('/food-log/recent?limit=20'),
    enabled: !q,
  });
  const local = useQuery({
    queryKey: ['foodSearch', q],
    queryFn: () => apiFetch<{ data: FoodItem[] }>(`/food/search?q=${encodeURIComponent(q)}&limit=20`),
    enabled: !!q,
  });
  const external = useQuery({
    queryKey: ['foodSearchExternal', q],
    queryFn: () => apiFetch<{ data: ExternalFood[] }>(`/food/search/external?q=${encodeURIComponent(q)}&limit=20`),
    enabled: q.length >= 2,
  });
  const importing = useMutation({ mutationFn: importExternalFood, onSuccess: onFood });

  const localFoods = (local.data?.data ?? []).filter(notRecipe);
  const localKeys = useMemo(
    () => new Set(localFoods.map((f) => `${f.name.toLowerCase()}|${(f.brand ?? '').toLowerCase()}`)),
    [localFoods],
  );
  const externalFoods = (external.data?.data ?? []).filter(
    (f) => !localKeys.has(`${f.name.toLowerCase()}|${(f.brand ?? '').toLowerCase()}`),
  );

  if (!q) {
    const foods = (recent.data?.data ?? []).map((r) => r.foodItem).filter(notRecipe);
    return (
      <section>
        <h3 className={SECTION}>Recent foods</h3>
        {recent.isLoading ? (
          <div className="flex justify-center py-4"><Spinner /></div>
        ) : foods.length === 0 ? (
          <p className="py-3 text-sm text-gray-600 dark:text-gray-300">Search for a food, or scan its barcode.</p>
        ) : (
          <PickList foods={foods} onFood={onFood} />
        )}
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <section>
        <h3 className={SECTION}>Saved foods</h3>
        {local.isLoading ? (
          <div className="flex justify-center py-4"><Spinner /></div>
        ) : localFoods.length === 0 ? (
          <p className="py-3 text-sm text-gray-600 dark:text-gray-300">No saved foods match &ldquo;{q}&rdquo;.</p>
        ) : (
          <PickList foods={localFoods} onFood={onFood} />
        )}
      </section>
      {q.length >= 2 && (
        <section>
          <h3 className={SECTION}>Restaurant &amp; brands</h3>
          {external.isLoading ? (
            <div className="flex justify-center py-4"><Spinner /></div>
          ) : external.isError ? (
            <p className="py-3 text-sm text-red-500">Brand search failed. Try again.</p>
          ) : externalFoods.length === 0 ? (
            <p className="py-3 text-sm text-gray-600 dark:text-gray-300">No brand results.</p>
          ) : (
            <div className="divide-y divide-gray-200 dark:divide-gray-800">
              {externalFoods.map((ext) => (
                <PickRow
                  key={`${ext.source}-${ext.id}`}
                  name={ext.name}
                  detail={[ext.brand, `${Math.round(ext.caloriesPer100g)} kcal per 100g`].filter(Boolean).join(' · ')}
                  badge={ext.source === 'OPENFOODFACTS' ? 'OFF' : 'USDA'}
                  busy={importing.isPending && importing.variables === ext}
                  onClick={() => importing.mutate(ext)}
                />
              ))}
            </div>
          )}
          {importing.isError && <p role="alert" className="text-sm text-red-500">Couldn&apos;t save that food. Try again.</p>}
        </section>
      )}
    </div>
  );
}

function PickList({ foods, onFood }: { foods: FoodItem[]; onFood: (food: FoodItem) => void }) {
  return (
    <div className="divide-y divide-gray-200 dark:divide-gray-800">
      {foods.map((food) => (
        <PickRow
          key={food.id}
          name={food.name}
          detail={[food.brand, `${Math.round(food.caloriesPer100g)} kcal per 100g`].filter(Boolean).join(' · ')}
          onClick={() => onFood(food)}
        />
      ))}
    </div>
  );
}

function PickRow({ name, detail, badge, busy, onClick }: { name: string; detail: string; badge?: string; busy?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={busy} className="flex min-h-[56px] w-full items-center gap-3 py-2 text-left">
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[15px] font-semibold text-gray-900 dark:text-gray-100">{name}</span>
          {badge && (
            <span className="shrink-0 rounded bg-gray-200 px-1 py-0.5 text-[10px] font-semibold uppercase text-gray-700 dark:bg-gray-700 dark:text-gray-200">
              {badge}
            </span>
          )}
        </span>
        <span className="block truncate text-sm text-gray-600 dark:text-gray-300">{detail}</span>
      </span>
      {busy ? <Spinner /> : <ChevronRight className="h-5 w-5 shrink-0 text-gray-400" aria-hidden />}
    </button>
  );
}

function AmountStep({
  food,
  initialGrams,
  onBack,
  onAdd,
  editing,
}: {
  food: FoodItem;
  initialGrams?: number;
  onBack: () => void;
  onAdd: (grams: number) => void;
  editing: boolean;
}) {
  const serving = food.servingSizeG > 0 ? food.servingSizeG : 100;
  const [unit, setUnit] = useState<'g' | 'serving'>('g');
  const [amount, setAmount] = useState(String(initialGrams ?? Math.round(serving * 10) / 10));
  const value = parseFloat(amount) || 0;
  const grams = unit === 'g' ? value : value * serving;
  const kcal = Math.round((food.caloriesPer100g * grams) / 100);
  const macro = (per100: number) => Math.round(((per100 * grams) / 100) * 10) / 10;

  function switchUnit(next: 'g' | 'serving') {
    if (next === unit) return;
    // Keep the same weight when switching.
    setAmount(String(next === 'g' ? Math.round(grams * 10) / 10 : Math.round((grams / serving) * 100) / 100));
    setUnit(next);
  }

  return (
    <form
      className="space-y-4 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (grams > 0) onAdd(Math.round(grams * 10) / 10);
      }}
    >
      <button type="button" onClick={onBack} className={BACK}>
        <ChevronLeft className="h-5 w-5" aria-hidden /> Back
      </button>
      <div>
        <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100">{food.name}</h3>
        {food.brand && <p className="text-sm text-gray-600 dark:text-gray-300">{food.brand}</p>}
      </div>

      <div>
        <label htmlFor="ingredient-amount" className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
          How much went in?
        </label>
        <div className="flex gap-2">
          <input
            id="ingredient-amount"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={amount}
            onFocus={selectAllOnFocus}
            onChange={(e) => setAmount(e.target.value)}
            className="h-12 min-w-0 flex-1 rounded-xl border border-gray-300 bg-white px-3 text-base text-gray-900 outline-none focus:border-emerald-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
          />
          <div className="flex rounded-xl bg-gray-100 p-1 dark:bg-gray-800" role="radiogroup" aria-label="Unit">
            {(['g', 'serving'] as const).map((u) => (
              <button
                key={u}
                type="button"
                role="radio"
                aria-checked={unit === u}
                onClick={() => switchUnit(u)}
                className={`min-h-[40px] rounded-lg px-3 text-sm font-semibold ${
                  unit === u ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-gray-100' : 'text-gray-600 dark:text-gray-300'
                }`}
              >
                {u === 'g' ? 'grams' : 'servings'}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-1 text-xs text-gray-600 dark:text-gray-300">
          1 serving = {Math.round(serving * 10) / 10}g{unit === 'serving' && grams > 0 ? ` · ${Math.round(grams)}g` : ''}
        </p>
      </div>

      <div className="grid grid-cols-4 gap-2 rounded-2xl border border-gray-200 bg-white p-3 text-center dark:border-gray-700/60 dark:bg-gray-900/80">
        <Stat value={String(kcal)} label="kcal" />
        <Stat value={`${macro(food.proteinPer100g)}g`} label="Protein" color="text-red-500" />
        <Stat value={`${macro(food.carbsPer100g)}g`} label="Carbs" color="text-orange-500" />
        <Stat value={`${macro(food.fatPer100g)}g`} label="Fat" color="text-blue-500" />
      </div>

      <button
        type="submit"
        disabled={grams <= 0}
        className="min-h-[48px] w-full rounded-2xl bg-emerald-500 text-[15px] font-bold text-gray-950 disabled:opacity-50"
      >
        {editing ? 'Update amount' : 'Add to recipe'}
      </button>
    </form>
  );
}

export function Stat({ value, label, color = 'text-gray-900 dark:text-gray-100' }: { value: string; label: string; color?: string }) {
  return (
    <div>
      <p className={`text-base font-bold tabular-nums ${color}`}>{value}</p>
      <p className="text-xs text-gray-600 dark:text-gray-300">{label}</p>
    </div>
  );
}
