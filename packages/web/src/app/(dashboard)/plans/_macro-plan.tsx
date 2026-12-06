'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { Sheet } from '@/components/ui/Sheet';
import { GOAL_LABELS } from '@macrotracker/shared';
import type { MacroPlan, Goal } from '@macrotracker/shared';
import { Check, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';

// Plans (UX redesign Phase 4): the active plan pinned on top, other plans
// below with Activate, and "+ New plan" opening the Manual / AI forms in a
// sheet. The active plan is the source of truth for the user's goal and
// daily targets.

type CreateTab = 'manual' | 'ai';

const MACROS = [
  { key: 'targetProteinG', label: 'Protein', color: 'text-red-500' },
  { key: 'targetCarbsG', label: 'Carbs', color: 'text-orange-500' },
  { key: 'targetFatG', label: 'Fat', color: 'text-blue-500' },
] as const;

const isManual = (plan: MacroPlan) => plan.aiModel === 'manual';

function invalidatePlans(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ['macro-plans'] });
  queryClient.invalidateQueries({ queryKey: ['profile'] });
  queryClient.invalidateQueries({ queryKey: ['food-log-summary'] });
}

export default function MacroPlanContent() {
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { data: plans, isLoading } = useQuery({
    queryKey: ['macro-plans'],
    queryFn: () => apiFetch<{ data: MacroPlan[] }>('/macro-plan'),
  });

  const activateMutation = useMutation({
    mutationFn: (id: string) => {
      setActivatingId(id);
      return apiFetch(`/macro-plan/${id}/activate`, { method: 'POST', body: JSON.stringify({}) });
    },
    onSuccess: () => invalidatePlans(queryClient),
    onSettled: () => setActivatingId(null),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => {
      setDeletingId(id);
      return apiFetch(`/macro-plan/${id}`, { method: 'DELETE' });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['macro-plans'] }),
    onSettled: () => setDeletingId(null),
  });

  const all = plans?.data ?? [];
  const active = all.find((p) => p.isActive) ?? null;
  const others = all.filter((p) => !p.isActive);

  return (
    <section className="space-y-3">
      {isLoading ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : active ? (
        editingId === active.id ? (
          <PlanEditor plan={active} onDone={() => setEditingId(null)} />
        ) : (
          <ActivePlanCard plan={active} onEdit={() => setEditingId(active.id)} />
        )
      ) : (
        <Card className="py-6 text-center">
          <p className="font-semibold">No active plan</p>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
            {all.length ? 'Activate one of your plans below, or create a new one.' : 'Create a plan to set your daily targets.'}
          </p>
        </Card>
      )}

      <Button onClick={() => setCreating(true)} variant="outline" className="w-full">
        <Plus className="mr-1 h-4 w-4" aria-hidden /> New plan
      </Button>

      {others.length > 0 && (
        <div className="space-y-2 pt-2">
          <h2 className="text-lg font-semibold">Other plans</h2>
          {others.map((plan) =>
            editingId === plan.id ? (
              <PlanEditor key={plan.id} plan={plan} onDone={() => setEditingId(null)} />
            ) : (
              <Card key={plan.id} className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{plan.name}</p>
                    <p className="text-xs text-gray-600 dark:text-gray-300">
                      {GOAL_LABELS[plan.goal]} · {plan.targetCalories} kcal · P {plan.targetProteinG} · C {plan.targetCarbsG} · F{' '}
                      {plan.targetFatG}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center">
                    <button
                      type="button"
                      onClick={() => setEditingId(plan.id)}
                      aria-label={`Edit ${plan.name}`}
                      className="flex h-11 w-11 items-center justify-center rounded-lg text-gray-500 hover:text-emerald-600 dark:text-gray-400"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm(`Delete "${plan.name}"?`)) deleteMutation.mutate(plan.id);
                      }}
                      disabled={deletingId === plan.id}
                      aria-label={`Delete ${plan.name}`}
                      className="flex h-11 w-11 items-center justify-center rounded-lg text-gray-500 hover:text-red-500 dark:text-gray-400"
                    >
                      {deletingId === plan.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  onClick={() => activateMutation.mutate(plan.id)}
                  isLoading={activatingId === plan.id}
                  disabled={activatingId !== null}
                >
                  Activate
                </Button>
              </Card>
            ),
          )}
          {activateMutation.isError && <p className="text-sm text-red-600">Could not activate that plan. Try again.</p>}
        </div>
      )}

      <Sheet
        open={creating}
        onClose={() => setCreating(false)}
        label="New plan"
        header={<h2 className="pb-3 text-xl font-bold text-gray-900 dark:text-gray-100">New plan</h2>}
      >
        <NewPlanForms onCreated={() => setCreating(false)} />
      </Sheet>
    </section>
  );
}

function ActivePlanCard({ plan, onEdit }: { plan: MacroPlan; onEdit: () => void }) {
  return (
    <Card className="space-y-4 ring-2 ring-emerald-500" data-tutorial="active-plan">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
            <Check className="h-3.5 w-3.5" aria-hidden /> Active plan
          </p>
          <h2 className="mt-1 truncate text-xl font-bold">{plan.name}</h2>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            {GOAL_LABELS[plan.goal]} · since {new Date(plan.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 text-center">
        <div>
          <p className="text-lg font-bold">{plan.targetCalories}</p>
          <p className="text-xs text-gray-600 dark:text-gray-300">kcal</p>
        </div>
        {MACROS.map((m) => (
          <div key={m.key}>
            <p className={`text-lg font-bold ${m.color}`}>{plan[m.key]}g</p>
            <p className="text-xs text-gray-600 dark:text-gray-300">{m.label}</p>
          </div>
        ))}
      </div>

      <Button variant="secondary" className="w-full" onClick={onEdit}>
        <Pencil className="mr-1.5 h-4 w-4" aria-hidden /> Edit targets
      </Button>

      {plan.reasoning && !isManual(plan) && (
        <details className="group">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center text-sm font-semibold text-emerald-600 dark:text-emerald-400">
            Why these numbers?
          </summary>
          <p className="whitespace-pre-wrap text-sm text-gray-700 dark:text-gray-300">{plan.reasoning}</p>
        </details>
      )}
    </Card>
  );
}

function GoalChips({ value, onChange }: { value: Goal; onChange: (g: Goal) => void }) {
  return (
    <div>
      <span className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Goal</span>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Goal">
        {(Object.entries(GOAL_LABELS) as [Goal, string][]).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={value === key}
            onClick={() => onChange(key)}
            className={`min-h-[44px] rounded-full px-4 text-sm font-medium transition-colors ${
              value === key
                ? 'bg-emerald-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

interface Targets {
  calories: string;
  protein: string;
  carbs: string;
  fat: string;
}

function TargetInputs({ value, onChange }: { value: Targets; onChange: (t: Targets) => void }) {
  const field = (key: keyof Targets, label: string, placeholder: string) => (
    <Input
      label={label}
      type="number"
      min={0}
      placeholder={placeholder}
      value={value[key]}
      onChange={(e) => onChange({ ...value, [key]: e.target.value })}
    />
  );
  return (
    <div className="grid grid-cols-2 gap-3">
      {field('calories', 'Calories', '2000')}
      {field('protein', 'Protein (g)', '150')}
      {field('carbs', 'Carbs (g)', '200')}
      {field('fat', 'Fat (g)', '65')}
    </div>
  );
}

const toBody = (t: Targets) => ({
  targetCalories: parseInt(t.calories) || 0,
  targetProteinG: parseInt(t.protein) || 0,
  targetCarbsG: parseInt(t.carbs) || 0,
  targetFatG: parseInt(t.fat) || 0,
});

function PlanEditor({ plan, onDone }: { plan: MacroPlan; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(plan.name);
  const [goal, setGoal] = useState<Goal>(plan.goal);
  const [targets, setTargets] = useState<Targets>({
    calories: String(plan.targetCalories),
    protein: String(plan.targetProteinG),
    carbs: String(plan.targetCarbsG),
    fat: String(plan.targetFatG),
  });
  const save = useMutation({
    mutationFn: () =>
      apiFetch(`/macro-plan/${plan.id}`, { method: 'PATCH', body: JSON.stringify({ name, goal, ...toBody(targets) }) }),
    onSuccess: () => {
      invalidatePlans(queryClient);
      onDone();
    },
  });

  return (
    <Card className="space-y-4">
      <h2 className="font-semibold">Edit {plan.isActive ? 'targets' : 'plan'}</h2>
      <Input label="Plan name" value={name} onChange={(e) => setName(e.target.value)} />
      <GoalChips value={goal} onChange={setGoal} />
      <TargetInputs value={targets} onChange={setTargets} />
      <div className="flex gap-2">
        <Button onClick={() => save.mutate()} isLoading={save.isPending} disabled={!name.trim()} className="flex-1">
          Save
        </Button>
        <Button variant="secondary" onClick={onDone} className="flex-1">
          Cancel
        </Button>
      </div>
      {save.isError && <p className="text-sm text-red-600">Could not save the plan. Try again.</p>}
    </Card>
  );
}

function NewPlanForms({ onCreated }: { onCreated: () => void }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<CreateTab>('manual');
  const [goal, setGoal] = useState<Goal>('MAINTAIN');
  const [name, setName] = useState('');
  const [targets, setTargets] = useState<Targets>({ calories: '', protein: '', carbs: '', fat: '' });
  const [notes, setNotes] = useState('');

  const done = () => {
    queryClient.invalidateQueries({ queryKey: ['macro-plans'] });
    setName('');
    setTargets({ calories: '', protein: '', carbs: '', fat: '' });
    setNotes('');
    onCreated();
  };

  const manual = useMutation({
    mutationFn: () =>
      apiFetch<{ data: MacroPlan }>('/macro-plan', { method: 'POST', body: JSON.stringify({ name, goal, ...toBody(targets) }) }),
    onSuccess: done,
  });
  const generate = useMutation({
    mutationFn: () =>
      apiFetch<{ data: MacroPlan }>('/macro-plan/generate', {
        method: 'POST',
        body: JSON.stringify({ goal, customNotes: notes || undefined }),
      }),
    onSuccess: done,
  });

  return (
    <div className="space-y-4 pb-2">
      <div className="grid grid-cols-2 rounded-2xl border border-gray-200 p-1 dark:border-gray-700" role="tablist">
        {(
          [
            ['manual', 'Manual'],
            ['ai', 'AI Generate'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-[44px] rounded-xl text-[15px] font-semibold ${
              tab === key ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-800 dark:text-gray-100' : 'text-gray-500 dark:text-gray-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'manual' ? (
        <>
          <p className="text-sm text-gray-600 dark:text-gray-300">Set your own daily targets.</p>
          <Input label="Plan name" placeholder="e.g., Cut phase 1" value={name} onChange={(e) => setName(e.target.value)} />
          <GoalChips value={goal} onChange={setGoal} />
          <TargetInputs value={targets} onChange={setTargets} />
          <Button
            onClick={() => manual.mutate()}
            isLoading={manual.isPending}
            disabled={!name.trim() || !(parseInt(targets.calories) > 0)}
            className="w-full"
          >
            Create plan
          </Button>
          {manual.isError && <p className="text-sm text-red-600">{(manual.error as Error)?.message || 'Could not create the plan.'}</p>}
        </>
      ) : (
        <>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Calculates targets from your profile with your AI provider (set it up in Settings).
          </p>
          <GoalChips value={goal} onChange={setGoal} />
          <Input
            label="Notes (optional)"
            placeholder="e.g., high protein, low carb"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <Button onClick={() => generate.mutate()} isLoading={generate.isPending} className="w-full">
            Generate plan
          </Button>
          {generate.isError && (
            <p className="text-sm text-red-600">
              {(generate.error as Error)?.message || 'Could not generate a plan. Check your profile is complete and an AI key is set.'}
            </p>
          )}
        </>
      )}
    </div>
  );
}
