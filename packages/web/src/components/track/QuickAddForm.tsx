'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import { useTrackLogger, type LogTarget } from '@/lib/use-track-logger';
import { MEAL_TYPE_LABELS } from '@macrotracker/shared';

import { MACRO_LABEL_COLOR, TRACK_ERROR, TRACK_FIELD as FIELD, TRACK_LABEL, TRACK_LABEL_BASE, TRACK_PRIMARY, TRACK_SUBTITLE } from './styles';

/** Calories (and optional macros) with no saved food. */
export function QuickAddForm({ target, onBack, onAdded }: { target: LogTarget; onBack: () => void; onAdded: () => void }) {
  const [name, setName] = useState('');
  const [kcal, setKcal] = useState('');
  const [p, setP] = useState('');
  const [c, setC] = useState('');
  const [f, setF] = useState('');
  const { logQuick } = useTrackLogger();

  const num = (s: string) => {
    const n = parseFloat(s);
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  };
  const calories = num(kcal);

  const add = useMutation({
    mutationFn: () =>
      logQuick(
        { name: name.trim() || 'Quick add', calories: calories ?? 0, proteinG: num(p), carbsG: num(c), fatG: num(f) },
        target,
      ),
    onSuccess: onAdded,
  });

  return (
    <form
      className="space-y-4 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (calories !== undefined) add.mutate();
      }}
    >
      <button
        type="button"
        onClick={onBack}
        className="-ml-2 flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-[15px] text-gray-600 dark:text-gray-300"
      >
        <ChevronLeft className="h-5 w-5" aria-hidden /> Back
      </button>
      <div>
        <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100">Quick add</h3>
        <p className={TRACK_SUBTITLE}>Just the numbers. Nothing is saved to your foods.</p>
      </div>
      <label className="block">
        <span className={TRACK_LABEL}>Name (optional)</span>
        <input className={FIELD} value={name} onChange={(e) => setName(e.target.value)} placeholder="Quick add" maxLength={255} />
      </label>
      <label className="block">
        <span className={TRACK_LABEL}>Calories</span>
        <input className={FIELD} inputMode="decimal" required value={kcal} onChange={(e) => setKcal(e.target.value)} placeholder="kcal" />
      </label>
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: 'Protein', value: p, set: setP, color: MACRO_LABEL_COLOR.protein },
          { label: 'Carbs', value: c, set: setC, color: MACRO_LABEL_COLOR.carbs },
          { label: 'Fat', value: f, set: setF, color: MACRO_LABEL_COLOR.fat },
        ].map((m) => (
          <label key={m.label} className="block">
            <span className={`${TRACK_LABEL_BASE} ${m.color}`}>{m.label} (g)</span>
            <input className={FIELD} inputMode="decimal" value={m.value} onChange={(e) => m.set(e.target.value)} placeholder="optional" />
          </label>
        ))}
      </div>
      <button
        type="submit"
        disabled={calories === undefined || add.isPending}
        className={TRACK_PRIMARY}
      >
        {add.isPending ? 'Adding…' : `Add to ${MEAL_TYPE_LABELS[target.meal]}`}
      </button>
      {add.isError && <p role="alert" className={TRACK_ERROR}>{(add.error as Error)?.message || 'Could not add.'}</p>}
    </form>
  );
}
