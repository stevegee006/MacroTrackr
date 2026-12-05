'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { useToast } from '@/providers/ToastProvider';
import { dayLabel } from './ContextChip';
import type { UserSettings } from '@macrotracker/shared';

const LB_PER_KG = 2.20462;

/** Writes a measurement record (weight only) for the chip's date. */
export function LogWeightForm({ date, onBack, onDone }: { date: string; onBack: () => void; onDone: () => void }) {
  const [value, setValue] = useState('');
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { data: settings } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ data: UserSettings }>('/users/me/settings'),
  });
  const imperial = settings?.data?.preferredUnits === 'IMPERIAL';
  const unit = imperial ? 'lbs' : 'kg';
  const n = parseFloat(value);
  const valid = Number.isFinite(n) && n > 0 && n < (imperial ? 1100 : 500);

  const save = useMutation({
    mutationFn: () =>
      apiFetch('/measurements', {
        method: 'POST',
        body: JSON.stringify({
          measuredAt: date,
          weightKg: Math.round((imperial ? n / LB_PER_KG : n) * 100) / 100,
        }),
      }),
    onSuccess: () => {
      for (const key of ['measurements', 'measurements-range', 'profile']) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
      showToast({ message: `Weight logged: ${n} ${unit}`, durationMs: 3000 });
      onDone();
    },
  });

  return (
    <form
      className="space-y-4 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) save.mutate();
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
        <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100">Log weight</h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          For {dayLabel(date).toLowerCase() === 'today' ? 'today' : dayLabel(date)}. Shows up in Trends and your profile.
        </p>
      </div>
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold text-gray-600 dark:text-gray-300">Weight</span>
        <span className="flex h-12 items-center rounded-2xl border border-gray-300 bg-white px-3 dark:border-gray-700 dark:bg-gray-900">
          <input
            inputMode="decimal"
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="w-full min-w-0 bg-transparent text-lg font-bold text-gray-900 outline-none dark:text-gray-100"
          />
          <span className="text-gray-500">{unit}</span>
        </span>
      </label>
      <button
        type="submit"
        disabled={!valid || save.isPending}
        className="h-14 w-full rounded-2xl bg-emerald-500 text-lg font-bold text-gray-950 disabled:opacity-50"
      >
        {save.isPending ? 'Saving…' : 'Save weight'}
      </button>
      {save.isError && <p role="alert" className="text-sm text-red-500">{(save.error as Error)?.message || 'Could not save.'}</p>}
    </form>
  );
}
