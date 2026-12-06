'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { recipePerServing, type Recipe } from '@macrotracker/shared';
import { apiFetch } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { Sheet } from '@/components/ui/Sheet';
import { useTrack } from '@/components/track/TrackProvider';
import { RecipeEditor } from '@/components/recipes/RecipeEditor';

/** Past this many recipes, show a search box and only the first few until "Show all". */
const COLLAPSED = 5;

const CARD = 'rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-700/60 dark:bg-gray-900/80';

/** Plans → Recipes: build dishes from foods; each logs like any food. */
export default function RecipesContent() {
  const { openTrack } = useTrack();
  // null: closed; 'new'; or the recipe being edited.
  const [editing, setEditing] = useState<'new' | Recipe | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['recipes'],
    queryFn: () => apiFetch<{ data: Recipe[] }>('/recipes'),
  });
  const recipes = data?.data ?? [];
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);

  const long = recipes.length > COLLAPSED;
  const q = query.trim().toLowerCase();
  const matches = q ? recipes.filter((r) => r.name.toLowerCase().includes(q)) : recipes;
  // Searching shows every match; otherwise a long list starts collapsed.
  const shown = q || showAll ? matches : matches.slice(0, COLLAPSED);

  return (
    <section className="space-y-3" data-tutorial="recipes">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Recipes</h2>
        <Button size="sm" className="min-h-[44px]" onClick={() => setEditing('new')}>
          <Plus className="mr-1 h-4 w-4" aria-hidden /> New recipe
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      ) : isError ? (
        <p className="text-sm text-red-600">Couldn&apos;t load your recipes.</p>
      ) : recipes.length === 0 ? (
        <div className={`${CARD} p-6 text-center text-sm text-gray-600 dark:text-gray-300`}>
          No recipes yet. Make one from foods you search for or scan, then log a serving from Track like any food.
        </div>
      ) : (
        <>
          {long && (
            <label className="relative block">
              <span className="sr-only">Search recipes</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500 dark:text-gray-400" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${recipes.length} recipes`}
                className="block min-h-[44px] w-full rounded-xl border border-gray-300 bg-white pl-9 pr-3 text-base text-gray-900 outline-none focus:border-emerald-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
              />
            </label>
          )}
          {q && matches.length === 0 && (
            <p className="py-2 text-center text-sm text-gray-600 dark:text-gray-300">No recipes match &ldquo;{query.trim()}&rdquo;.</p>
          )}
          <ul className="space-y-3">
            {shown.map((r) => {
              const per = recipePerServing(
                r.ingredients.map((i) => ({ grams: i.grams, food: i.foodItem })),
                r.servings,
              );
              return (
                <li key={r.id} className={`${CARD} flex items-center gap-3 p-4`}>
                  <button type="button" onClick={() => setEditing(r)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-[15px] font-semibold text-gray-900 dark:text-gray-100">{r.name}</span>
                    <span className="block text-sm text-gray-600 dark:text-gray-300">
                      {per.calories} kcal per serving · {formatServings(r.servings)}
                    </span>
                    <span className="mt-0.5 block text-sm font-medium">
                      <span className="text-red-500">P {per.proteinG}g</span>
                      <span className="text-gray-400"> · </span>
                      <span className="text-orange-500">C {per.carbsG}g</span>
                      <span className="text-gray-400"> · </span>
                      <span className="text-blue-500">F {per.fatG}g</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openTrack({ food: r.foodItem })}
                    className="min-h-[44px] shrink-0 rounded-full bg-emerald-500 px-4 text-sm font-bold text-gray-950"
                  >
                    Log
                  </button>
                </li>
              );
            })}
          </ul>
          {long && !q && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="min-h-[44px] w-full text-[15px] font-semibold text-emerald-700 dark:text-emerald-400"
            >
              {showAll ? 'Show fewer' : `Show all ${recipes.length} recipes`}
            </button>
          )}
        </>
      )}

      <Sheet
        open={editing != null}
        onClose={() => setEditing(null)}
        label={editing === 'new' ? 'New recipe' : 'Edit recipe'}
        size="tall"
        header={
          <h2 className="pb-3 text-xl font-bold text-gray-900 dark:text-gray-100">{editing === 'new' ? 'New recipe' : 'Edit recipe'}</h2>
        }
      >
        {editing != null && (
          <RecipeEditor
            key={editing === 'new' ? 'new' : editing.id}
            recipe={editing === 'new' ? undefined : editing}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </section>
  );
}

function formatServings(n: number) {
  const v = Math.round(n * 100) / 100;
  return `${v} serving${v === 1 ? '' : 's'}`;
}
