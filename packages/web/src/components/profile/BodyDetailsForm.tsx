'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { todayString } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { cmToFeetInches, feetInchesToCm } from '@/lib/units';
import type { UserProfile } from '@macrotracker/shared';

const SELECT =
  'block min-h-[44px] w-full rounded-lg border border-gray-300 px-3 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100';
const LABEL = 'mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300';

/** Height, age or birthday, and sex: Profile → Body details. */
export function BodyDetailsForm({ profile, imperial, onSaved }: { profile: UserProfile; imperial: boolean; onSaved: () => void }) {
  const queryClient = useQueryClient();
  const heightCm = profile.heightCm ?? 0;
  const { feet, inches } = cmToFeetInches(heightCm);
  const [form, setForm] = useState({
    heightCm: profile.heightCm?.toString() ?? '',
    feet: heightCm ? String(feet) : '',
    inches: heightCm ? String(inches) : '',
    age: profile.age?.toString() ?? '',
    birthDate: profile.birthDate ? profile.birthDate.slice(0, 10) : '',
    useBirthDate: !!profile.birthDate,
    sex: profile.sex ?? '',
  });

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => apiFetch('/users/me/profile', { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      onSaved();
    },
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    let height: number | null;
    if (imperial) {
      const ft = parseInt(form.feet) || 0;
      const inch = parseInt(form.inches) || 0;
      height = ft || inch ? Math.round(feetInchesToCm(ft, inch) * 10) / 10 : null;
    } else {
      height = form.heightCm ? parseFloat(form.heightCm) : null;
    }
    const body: Record<string, unknown> = { heightCm: height, sex: form.sex || null };
    if (form.useBirthDate && form.birthDate) {
      body.birthDate = form.birthDate;
      body.age = null;
    } else {
      body.age = form.age ? parseInt(form.age) : null;
      body.birthDate = null;
    }
    save.mutate(body);
  }

  const ageFromBirthday = form.birthDate
    ? Math.floor((Date.now() - new Date(form.birthDate).getTime()) / (365.25 * 24 * 60 * 60 * 1000))
    : null;

  return (
    <form onSubmit={submit} className="space-y-4 pb-2">
      {imperial ? (
        <div>
          <span className="mb-1 block text-sm font-semibold text-gray-900 dark:text-gray-100">Height</span>
          <div className="grid grid-cols-2 gap-2">
            <Input label="Feet" type="number" placeholder="ft" value={form.feet} onChange={(e) => setForm({ ...form, feet: e.target.value })} />
            <Input label="Inches" type="number" placeholder="in" value={form.inches} onChange={(e) => setForm({ ...form, inches: e.target.value })} />
          </div>
        </div>
      ) : (
        <Input label="Height (cm)" type="number" value={form.heightCm} onChange={(e) => setForm({ ...form, heightCm: e.target.value })} />
      )}

      {form.useBirthDate ? (
        <div>
          <label htmlFor="birthday" className={LABEL}>
            Birthday
          </label>
          <input
            id="birthday"
            type="date"
            value={form.birthDate}
            max={todayString()}
            onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
            className={`${SELECT} appearance-none [-webkit-appearance:none] [&::-webkit-date-and-time-value]:text-left`}
          />
          {ageFromBirthday != null && <p className="mt-1 text-xs text-gray-600 dark:text-gray-300">Age {ageFromBirthday}</p>}
          <button
            type="button"
            onClick={() => setForm({ ...form, useBirthDate: false, birthDate: '' })}
            className="mt-1 min-h-[44px] text-sm font-medium text-emerald-600 dark:text-emerald-400"
          >
            Enter age instead
          </button>
        </div>
      ) : (
        <div>
          <Input label="Age" type="number" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} />
          <button
            type="button"
            onClick={() => setForm({ ...form, useBirthDate: true, age: '' })}
            className="mt-1 min-h-[44px] text-sm font-medium text-emerald-600 dark:text-emerald-400"
          >
            Use birthday instead
          </button>
        </div>
      )}

      <div>
        <label htmlFor="sex" className={LABEL}>
          Sex
        </label>
        <select id="sex" value={form.sex} onChange={(e) => setForm({ ...form, sex: e.target.value })} className={SELECT}>
          <option value="">Select</option>
          <option value="MALE">Male</option>
          <option value="FEMALE">Female</option>
          <option value="OTHER">Other</option>
        </select>
      </div>

      <Button type="submit" isLoading={save.isPending} className="w-full">
        Save
      </Button>
      {save.isError && <p className="text-sm text-red-600">Could not save. Try again.</p>}
    </form>
  );
}
