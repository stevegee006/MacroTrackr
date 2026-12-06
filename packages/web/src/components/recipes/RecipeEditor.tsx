'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { recipePerServing, type FoodItem, type Recipe } from '@macrotracker/shared';
import { apiFetch } from '@/lib/api-client';
import { Input } from '@/components/ui/Input';
import { IngredientPicker, Stat } from './IngredientPicker';

interface Line {
  /** Stable key while editing. */
  key: number;
  food: FoodItem;
  grams: number;
}

let nextKey = 1;

/** Create or edit a recipe. Its nutrition is worked out from the ingredients. */
export function RecipeEditor({ recipe, onDone }: { recipe?: Recipe; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(recipe?.name ?? '');
  const [servings, setServings] = useState(recipe ? String(recipe.servings) : '1');
  const [notes, setNotes] = useState(recipe?.notes ?? '');
  const [lines, setLines] = useState<Line[]>(
    () => recipe?.ingredients.map((i) => ({ key: nextKey++, food: i.foodItem, grams: i.grams })) ?? [],
  );
  // 'add' picks a new ingredient; a number edits that line's amount.
  const [picking, setPicking] = useState<'add' | number | null>(null);

  const servingCount = parseFloat(servings) || 0;
  const per = recipePerServing(
    lines.map((l) => ({ grams: l.grams, food: l.food })),
    servingCount > 0 ? servingCount : 1,
  );

  const refresh = () => {
    for (const key of [['recipes'], ['foodSearch'], ['favorites'], ['track-recent'], ['track-frequent']]) {
      queryClient.invalidateQueries({ queryKey: key });
    }
  };

  const save = useMutation({
    mutationFn: () => {
      const body = JSON.stringify({
        name: name.trim(),
        servings: servingCount,
        notes: notes.trim() || null,
        ingredients: lines.map((l) => ({ foodItemId: l.food.id, grams: l.grams })),
      });
      return recipe
        ? apiFetch<{ data: Recipe }>(`/recipes/${recipe.id}`, { method: 'PUT', body })
        : apiFetch<{ data: Recipe }>('/recipes', { method: 'POST', body });
    },
    onSuccess: () => {
      refresh();
      onDone();
    },
  });

  const remove = useMutation({
    mutationFn: () => apiFetch(`/recipes/${recipe!.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      refresh();
      onDone();
    },
  });

  if (picking !== null) {
    const editing = typeof picking === 'number' ? lines.find((l) => l.key === picking) : undefined;
    return (
      <IngredientPicker
        initial={editing ? { food: editing.food, grams: editing.grams } : undefined}
        onCancel={() => setPicking(null)}
        onPick={(food, grams) => {
          setLines((ls) =>
            editing ? ls.map((l) => (l.key === editing.key ? { ...l, grams } : l)) : [...ls, { key: nextKey++, food, grams }],
          );
          setPicking(null);
        }}
      />
    );
  }

  const canSave = name.trim().length > 0 && servingCount > 0 && lines.length > 0;

  return (
    <form
      className="space-y-5 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) save.mutate();
      }}
    >
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chicken rice bowl" maxLength={255} />
        <Input
          label="Servings"
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={servings}
          onChange={(e) => setServings(e.target.value)}
        />
      </div>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold">Ingredients</h3>
          <span className="text-sm text-gray-600 dark:text-gray-300">
            {lines.length ? `${Math.round(lines.reduce((s, l) => s + l.grams, 0))}g total` : ''}
          </span>
        </div>
        {lines.length > 0 && (
          <ul className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200 bg-white dark:divide-gray-700/60 dark:border-gray-700/60 dark:bg-gray-900/80">
            {lines.map((l) => (
              <li key={l.key} className="flex items-center gap-2 pl-4">
                <button type="button" onClick={() => setPicking(l.key)} className="min-h-[56px] min-w-0 flex-1 py-2 text-left">
                  <span className="block truncate text-[15px] font-semibold text-gray-900 dark:text-gray-100">{l.food.name}</span>
                  <span className="block text-sm text-gray-600 dark:text-gray-300">
                    {l.grams}g · {Math.round((l.food.caloriesPer100g * l.grams) / 100)} kcal
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                  aria-label={`Remove ${l.food.name}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center text-gray-600 hover:text-red-500 dark:text-gray-300"
                >
                  <X className="h-5 w-5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          onClick={() => setPicking('add')}
          className="flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-gray-300 text-[15px] font-semibold text-emerald-700 dark:border-gray-600 dark:text-emerald-400"
        >
          <Plus className="h-5 w-5" aria-hidden /> Add ingredient
        </button>
      </section>

      {lines.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-lg font-semibold">
            Per serving <span className="text-sm font-normal text-gray-600 dark:text-gray-300">· {per.weightG}g</span>
          </h3>
          <div className="grid grid-cols-4 gap-2 rounded-2xl border border-gray-200 bg-white p-3 text-center dark:border-gray-700/60 dark:bg-gray-900/80">
            <Stat value={String(per.calories)} label="kcal" />
            <Stat value={`${per.proteinG}g`} label="Protein" color="text-red-500" />
            <Stat value={`${per.carbsG}g`} label="Carbs" color="text-orange-500" />
            <Stat value={`${per.fatG}g`} label="Fat" color="text-blue-500" />
          </div>
        </section>
      )}

      <div>
        <label htmlFor="recipe-notes" className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
          Notes (optional)
        </label>
        <textarea
          id="recipe-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          maxLength={5000}
          placeholder="Steps, swaps, where it's from"
          className="block w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 outline-none focus:border-emerald-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
        />
      </div>

      <button
        type="submit"
        disabled={!canSave || save.isPending}
        className="min-h-[48px] w-full rounded-2xl bg-emerald-500 text-[15px] font-bold text-gray-950 disabled:opacity-50"
      >
        {save.isPending ? 'Saving…' : recipe ? 'Save recipe' : 'Create recipe'}
      </button>
      {!canSave && (
        <p className="text-center text-xs text-gray-600 dark:text-gray-300">Add a name, servings and at least one ingredient.</p>
      )}
      {save.isError && <p className="text-center text-sm text-red-600">{(save.error as Error)?.message || 'Could not save the recipe.'}</p>}

      {recipe && (
        <button
          type="button"
          disabled={remove.isPending}
          onClick={() => {
            if (window.confirm(`Delete "${recipe.name}"? Days you logged it keep their entries.`)) remove.mutate();
          }}
          className="min-h-[44px] w-full text-[15px] font-semibold text-red-600 dark:text-red-400"
        >
          Delete recipe
        </button>
      )}
    </form>
  );
}
