'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import {
  MACRO_LABEL_COLOR,
  TRACK_ERROR,
  TRACK_FIELD,
  TRACK_LABEL,
  TRACK_LABEL_BASE,
  TRACK_PRIMARY,
} from '@/components/track/styles';
import { SheetFooter } from '@/components/track/SheetFooter';
import { useTrackLogger, type LogTarget } from '@/lib/use-track-logger';
import { MEAL_TYPE_LABELS, type FoodItem } from '@macrotracker/shared';

interface ManualFoodFormProps {
  /** Day and meal the food is logged to once saved. */
  target: LogTarget;
  onAdded: () => void;
}

const FORM_ID = 'manual-food-form';

type Field = 'name' | 'brand' | 'servingSizeG' | 'calories' | 'protein' | 'carbs' | 'fat' | 'fiber' | 'sugar';

/** Track sheet → Manual. The title and explanation come from MethodView. */
export function ManualFoodForm({ target, onAdded }: ManualFoodFormProps) {
  const { logFood } = useTrackLogger();
  const [inputMode, setInputMode] = useState<'serving' | '100g'>('serving');
  const [form, setForm] = useState<Record<Field, string>>({
    name: '',
    brand: '',
    servingSizeG: '100',
    calories: '',
    protein: '',
    carbs: '',
    fat: '',
    fiber: '',
    sugar: '',
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const servingSizeG = parseFloat(form.servingSizeG) || 100;
      const factor = inputMode === 'serving' ? 100 / servingSizeG : 1;

      const body = {
        name: form.name,
        brand: form.brand || undefined,
        servingSizeG,
        caloriesPer100g: (parseFloat(form.calories) || 0) * factor,
        proteinPer100g: (parseFloat(form.protein) || 0) * factor,
        carbsPer100g: (parseFloat(form.carbs) || 0) * factor,
        fatPer100g: (parseFloat(form.fat) || 0) * factor,
        fiberPer100g: form.fiber ? (parseFloat(form.fiber) || 0) * factor : null,
        sugarPer100g: form.sugar ? (parseFloat(form.sugar) || 0) * factor : null,
      };

      // Save to the user's foods, then log one serving. A retry after a
      // failed log doesn't duplicate the food: the API reuses an exact match.
      const res = await apiFetch<{ data: FoodItem }>('/food', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      await logFood(res.data, { servingSizeG, servingQty: 1 }, target);
    },
    onSuccess: onAdded,
  });

  function updateField(field: Field, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  const isValid = form.name.trim().length > 0 && parseFloat(form.servingSizeG) > 0;

  const numberInput = (field: Field, label: string, labelClass = '', placeholder = '0') => (
    <label className="block">
      <span className={labelClass ? `${TRACK_LABEL_BASE} ${labelClass}` : TRACK_LABEL}>{label}</span>
      <input
        className={TRACK_FIELD}
        inputMode="decimal"
        placeholder={placeholder}
        value={form[field]}
        onFocus={(e) => e.target.select()}
        onChange={(e) => updateField(field, e.target.value)}
      />
    </label>
  );

  return (
    <form
      id={FORM_ID}
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (isValid && !createMutation.isPending) createMutation.mutate();
      }}
    >
      <label className="block">
        <span className={TRACK_LABEL}>Food name</span>
        <input
          className={TRACK_FIELD}
          placeholder="e.g. Oatmeal, Greek yogurt"
          value={form.name}
          onChange={(e) => updateField('name', e.target.value)}
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className={TRACK_LABEL}>Brand (optional)</span>
          <input
            className={TRACK_FIELD}
            placeholder="e.g. Quaker"
            value={form.brand}
            onChange={(e) => updateField('brand', e.target.value)}
          />
        </label>
        {numberInput('servingSizeG', 'Serving (g)', '', '100')}
      </div>

      {/* Same segmented control as Recent / Frequent / Favorites. */}
      <div>
        <span className={TRACK_LABEL}>Values are</span>
        <div className="grid grid-cols-2 rounded-2xl border border-gray-200 p-1 dark:border-gray-700" role="radiogroup">
          {(
            [
              ['serving', 'Per serving'],
              ['100g', 'Per 100g'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={inputMode === mode}
              onClick={() => setInputMode(mode)}
              className={`min-h-[44px] rounded-xl text-[15px] font-semibold ${
                inputMode === mode
                  ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-800 dark:text-gray-100'
                  : 'text-gray-500 dark:text-gray-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {numberInput('calories', 'Calories')}
      <div className="grid grid-cols-3 gap-2">
        {numberInput('protein', 'Protein (g)', MACRO_LABEL_COLOR.protein)}
        {numberInput('carbs', 'Carbs (g)', MACRO_LABEL_COLOR.carbs)}
        {numberInput('fat', 'Fat (g)', MACRO_LABEL_COLOR.fat)}
      </div>

      <details className="group">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center text-sm font-semibold text-emerald-600 dark:text-emerald-400">
          <span className="group-open:hidden">+ Fiber & sugar (optional)</span>
          <span className="hidden group-open:inline">− Fiber & sugar</span>
        </summary>
        <div className="grid grid-cols-2 gap-2 pt-1">
          {numberInput('fiber', 'Fiber (g)', '', 'optional')}
          {numberInput('sugar', 'Sugar (g)', '', 'optional')}
        </div>
      </details>

      {/* Pinned under the sheet's scroller, outside the form: form= submits it. */}
      <SheetFooter>
        <button type="submit" form={FORM_ID} disabled={!isValid || createMutation.isPending} className={TRACK_PRIMARY}>
          {createMutation.isPending ? 'Saving…' : `Save and add to ${MEAL_TYPE_LABELS[target.meal]}`}
        </button>
        {createMutation.isError && (
          <p role="alert" className={TRACK_ERROR}>
            {(createMutation.error as any)?.message || 'Could not save this food.'}
          </p>
        )}
      </SheetFooter>
    </form>
  );
}
