'use client';

import { useState } from 'react';
import { Plus, Check, Loader2 } from 'lucide-react';

interface FoodRowProps {
  name: string;
  /** Brand, last serving or serving label. */
  detail: string | null;
  kcal: number;
  badge?: string;
  onOpen: () => void;
  /** One-tap log. Resolves when logged; rejects on failure. */
  onQuickAdd: () => Promise<unknown>;
}

/** A Track list row: tap the text for the serving step, `+` to log at once. */
export function FoodRow({ name, detail, kcal, badge, onOpen, onQuickAdd }: FoodRowProps) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');

  async function add() {
    if (state === 'busy') return;
    setState('busy');
    try {
      await onQuickAdd();
      setState('done');
      setTimeout(() => setState('idle'), 1200);
    } catch {
      setState('error');
      setTimeout(() => setState('idle'), 2000);
    }
  }

  return (
    <div className="flex items-center gap-3 py-2.5">
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[15px] font-semibold text-gray-900 dark:text-gray-100">{name}</span>
          {badge && (
            <span className="shrink-0 rounded bg-gray-200 px-1 py-0.5 text-[10px] font-semibold uppercase text-gray-600 dark:bg-gray-700 dark:text-gray-300">
              {badge}
            </span>
          )}
        </span>
        {detail && <span className="block truncate text-sm text-gray-500 dark:text-gray-400">{detail}</span>}
      </button>
      <span className="shrink-0 text-right">
        <span className="block text-[15px] font-semibold tabular-nums text-gray-900 dark:text-gray-100">{kcal}</span>
        <span className="block text-xs text-gray-500 dark:text-gray-400">kcal</span>
      </span>
      <button
        type="button"
        onClick={add}
        aria-label={`Add ${name}`}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-emerald-500/50 bg-emerald-500/10 text-emerald-600 transition-transform active:scale-95 dark:text-emerald-400"
      >
        {state === 'busy' ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : state === 'done' ? (
          <Check className="h-5 w-5" />
        ) : (
          <Plus className="h-5 w-5" />
        )}
      </button>
      {state === 'error' && <span className="sr-only" role="alert">Couldn&apos;t add {name}</span>}
    </div>
  );
}
