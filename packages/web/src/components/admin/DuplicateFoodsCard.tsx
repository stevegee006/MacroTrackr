'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, Loader2 } from 'lucide-react';
import type { DedupeFood, DuplicateGroup, MergeDuplicatesInput } from '@macrotracker/shared';
import { apiFetch } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';

interface ScanResult {
  scanned: number;
  exact: DuplicateGroup[];
  near: DuplicateGroup[];
  summary: { exactGroups: number; foodsToRemove: number; logEntriesToMove: number; nearGroups: number };
}

interface MergeResult {
  groups: number;
  foodsRemoved: number;
  logEntriesMoved: number;
  favoritesMoved: number;
}

const BTN_PRIMARY =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-gray-950 disabled:opacity-50';
const BTN_SECONDARY =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-gray-300 px-4 text-sm font-semibold text-gray-800 disabled:opacity-50 dark:border-gray-700 dark:text-gray-100';
const BTN_DANGER =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-red-500 px-4 text-sm font-bold text-white disabled:opacity-50';

function describe(f: DedupeFood) {
  return [f.brand, `${f.servingSizeG}${f.servingUnit}`].filter(Boolean).join(' · ');
}

function nutrients(f: DedupeFood) {
  const v = (x: number | null) => (x == null ? '–' : Math.round(x * 10) / 10);
  return `${v(f.caloriesPer100g)} kcal · P ${v(f.proteinPer100g)} · C ${v(f.carbsPer100g)} · F ${v(f.fatPer100g)} · fiber ${v(f.fiberPer100g)} · sugar ${v(f.sugarPer100g)} · sodium ${v(f.sodiumPer100g)} /100g`;
}

function usage(f: DedupeFood) {
  const parts = [`${f.logCount} log${f.logCount === 1 ? '' : 's'}`];
  if (f.favoriteCount) parts.push(`${f.favoriteCount} fav`);
  if (f.barcode) parts.push(`barcode ${f.barcode}`);
  return parts.join(' · ');
}

/**
 * Admin duplicate checker for the shared food table. "Check" is a dry run;
 * "Clean up" merges every exact group after a confirm step (log entries
 * and favorites move to the kept food, the copies are deleted). Near
 * duplicates (same name and serving, different nutrients) are listed for
 * review and merged one group at a time.
 */
export function DuplicateFoodsCard() {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [lastMerge, setLastMerge] = useState<MergeResult | null>(null);

  const scan = useMutation({
    mutationFn: () => apiFetch<{ data: ScanResult }>('/admin/food-items/duplicates'),
  });

  const merge = useMutation({
    mutationFn: (groups: MergeDuplicatesInput['groups']) =>
      apiFetch<{ data: MergeResult }>('/admin/food-items/duplicates/merge', {
        method: 'POST',
        body: JSON.stringify({ groups }),
      }),
    onSuccess: (res) => {
      setLastMerge(res.data);
      setConfirming(false);
      queryClient.invalidateQueries({ queryKey: ['admin-food-items'] });
      queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      scan.mutate();
    },
  });

  const result = scan.data?.data;

  return (
    <Card className="space-y-4">
      <div className="flex items-start gap-3">
        <Copy className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">Duplicate foods</h3>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Finds foods that match on every field (name, brand, serving and all nutrients). Checking changes nothing;
            Clean up moves their log entries and favorites to one kept food and deletes the copies.
          </p>
        </div>
      </div>

      <button type="button" className={BTN_SECONDARY} onClick={() => scan.mutate()} disabled={scan.isPending}>
        {scan.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {result ? 'Check again' : 'Check for duplicates'}
      </button>

      {scan.isError && <p className="text-sm text-red-500">{(scan.error as Error).message}</p>}
      {merge.isError && <p className="text-sm text-red-500">{(merge.error as Error).message}</p>}
      {lastMerge && (
        <p className="rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300" role="status">
          Merged {lastMerge.groups} group{lastMerge.groups === 1 ? '' : 's'}: removed {lastMerge.foodsRemoved} copies,
          moved {lastMerge.logEntriesMoved} log entries and {lastMerge.favoritesMoved} favorites.
        </p>
      )}

      {result && (
        <>
          <p className="text-sm text-gray-700 dark:text-gray-200">
            Scanned {result.scanned.toLocaleString('en-US')} foods.{' '}
            {result.summary.exactGroups === 0 ? (
              'No exact duplicates.'
            ) : (
              <>
                <strong>{result.summary.exactGroups}</strong> exact group{result.summary.exactGroups === 1 ? '' : 's'}:{' '}
                {result.summary.foodsToRemove} copies to remove, {result.summary.logEntriesToMove} log entries to move.
              </>
            )}
          </p>

          {result.exact.length > 0 && (
            <div className="space-y-2">
              <ul className="max-h-96 space-y-2 overflow-y-auto pr-1">
                {result.exact.map((g) => (
                  <li key={g.keep.id} className="rounded-xl border border-gray-200 p-3 text-sm dark:border-gray-800">
                    <p className="font-semibold">{g.keep.name}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">{describe(g.keep)}</p>
                    <p className="mt-1 text-xs">
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">Keep</span> · {usage(g.keep)}
                    </p>
                    {g.remove.map((f) => (
                      <p key={f.id} className="text-xs">
                        <span className="font-semibold text-red-500">Remove</span> · {usage(f)}
                      </p>
                    ))}
                  </li>
                ))}
              </ul>

              {confirming ? (
                <div className="space-y-2 rounded-xl border border-red-500/40 p-3">
                  <p className="text-sm">
                    Merge {result.summary.exactGroups} groups and delete {result.summary.foodsToRemove} foods? This
                    affects every user and can&apos;t be undone. Logged totals don&apos;t change.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={BTN_DANGER}
                      disabled={merge.isPending}
                      onClick={() =>
                        merge.mutate(result.exact.map((g) => ({ keepId: g.keep.id, removeIds: g.remove.map((f) => f.id) })))
                      }
                    >
                      {merge.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                      Merge and delete
                    </button>
                    <button type="button" className={BTN_SECONDARY} onClick={() => setConfirming(false)}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className={BTN_PRIMARY} onClick={() => setConfirming(true)}>
                  Clean up {result.summary.exactGroups} group{result.summary.exactGroups === 1 ? '' : 's'}
                </button>
              )}
            </div>
          )}

          {result.near.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-sm font-semibold">Review: same name and serving, different nutrients ({result.near.length})</h4>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Never merged automatically. Pick the food to keep and the ones to fold into it.
              </p>
              <ul className="max-h-[32rem] space-y-2 overflow-y-auto pr-1">
                {result.near.map((g) => (
                  <NearGroup
                    key={g.keep.id}
                    group={g}
                    busy={merge.isPending}
                    onMerge={(keepId, removeIds) => merge.mutate([{ keepId, removeIds }])}
                  />
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

function NearGroup({
  group,
  busy,
  onMerge,
}: {
  group: DuplicateGroup;
  busy: boolean;
  onMerge: (keepId: string, removeIds: string[]) => void;
}) {
  const foods = [group.keep, ...group.remove];
  const [keepId, setKeepId] = useState(group.keep.id);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const keep = foods.find((f) => f.id === keepId)!;
  // Two different barcodes can't be merged.
  const blocked = (f: DedupeFood) => !!f.barcode && !!keep.barcode && f.barcode !== keep.barcode;
  const removeIds = [...selected].filter((id) => id !== keepId && !blocked(foods.find((f) => f.id === id)!));

  return (
    <li className="rounded-xl border border-gray-200 p-3 text-sm dark:border-gray-800">
      <p className="font-semibold">{group.keep.name}</p>
      <p className="text-xs text-gray-500 dark:text-gray-400">{describe(group.keep)}</p>
      <ul className="mt-2 space-y-2">
        {foods.map((f) => (
          <li key={f.id} className="flex items-start gap-2 text-xs">
            <label className="flex min-h-[32px] items-center gap-1.5 font-semibold">
              <input type="radio" name={`keep-${group.keep.id}`} checked={f.id === keepId} onChange={() => setKeepId(f.id)} />
              Keep
            </label>
            <label className={`flex min-h-[32px] items-center gap-1.5 ${f.id === keepId || blocked(f) ? 'opacity-40' : ''}`}>
              <input
                type="checkbox"
                disabled={f.id === keepId || blocked(f)}
                checked={selected.has(f.id) && f.id !== keepId}
                onChange={(e) => {
                  const next = new Set(selected);
                  if (e.target.checked) next.add(f.id);
                  else next.delete(f.id);
                  setSelected(next);
                }}
              />
              Merge
            </label>
            <span className="min-w-0 flex-1 pt-1.5">
              {nutrients(f)}
              <span className="block text-gray-500 dark:text-gray-400">{usage(f)}</span>
            </span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className={`${BTN_SECONDARY} mt-2`}
        disabled={busy || removeIds.length === 0}
        onClick={() => {
          if (window.confirm(`Merge ${removeIds.length} food(s) into the kept one? This can't be undone.`)) {
            onMerge(keepId, removeIds);
          }
        }}
      >
        Merge selected
      </button>
    </li>
  );
}
