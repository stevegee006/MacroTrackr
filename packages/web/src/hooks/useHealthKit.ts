'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { todayString } from '@/lib/utils';
import { apiFetch } from '@/lib/api-client';
import {
  isHealthKitAvailable,
  getHealthKitEnabled,
  connectHealthKit,
  disconnectHealthKit,
  getTodayActiveEnergyKcal,
  getActiveEnergyForDayKcal,
  readHealthBody,
  getBodySyncedAt,
  setBodySyncedAt,
  getAddBurnToBudget,
  setAddBurnToBudget,
} from '@/lib/healthkit';

// React-level entry point for HealthKit. Wraps the lib facade in TanStack
// Query so settings pages and dashboard components get caching, loading
// states, and shared invalidation for free.
//
// - `available`     : can we talk to HealthKit at all (iOS native build)
// - `enabled`       : has the user turned it on
// - `todayKcal`     : today's ActiveEnergyBurned, null if unavailable
// - `connect`       : prompts for permissions and flips enabled on
// - `disconnect`    : flips enabled off (doesn't touch iOS permissions)

const ENABLED_QUERY_KEY = ['healthkit', 'enabled'] as const;
const TODAY_ACTIVE_KEY = ['healthkit', 'activeEnergyToday'] as const;
const ADD_BURN_KEY = ['healthkit', 'addBurnToBudget'] as const;
const ACTIVE_DAY_KEY = ['healthkit', 'activeEnergyDay'] as const;

export function useHealthKit() {
  const queryClient = useQueryClient();
  const available = isHealthKitAvailable();

  const enabledQuery = useQuery({
    queryKey: ENABLED_QUERY_KEY,
    queryFn: getHealthKitEnabled,
    enabled: available,
    staleTime: Infinity, // Only changes when the user toggles it.
  });

  const todayQuery = useQuery({
    queryKey: TODAY_ACTIVE_KEY,
    queryFn: getTodayActiveEnergyKcal,
    enabled: available && enabledQuery.data === true,
    // ActiveEnergyBurned updates in near-real-time on iOS; refetch once a
    // minute while mounted so the dashboard reflects a fresh workout.
    refetchInterval: 60_000,
    staleTime: 30_000,
  });

  const addBurnQuery = useQuery({
    queryKey: ADD_BURN_KEY,
    queryFn: getAddBurnToBudget,
    enabled: available,
    staleTime: Infinity,
  });

  const toggleAddBurnMutation = useMutation({
    mutationFn: async (next: boolean) => {
      await setAddBurnToBudget(next);
      return next;
    },
    onSuccess: (next) => {
      queryClient.setQueryData(ADD_BURN_KEY, next);
    },
  });

  const connectMutation = useMutation({
    mutationFn: connectHealthKit,
    onSuccess: (ok) => {
      queryClient.setQueryData(ENABLED_QUERY_KEY, ok);
      if (ok) {
        queryClient.invalidateQueries({ queryKey: TODAY_ACTIVE_KEY });
        queryClient.invalidateQueries({ queryKey: ACTIVE_DAY_KEY });
      }
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: disconnectHealthKit,
    onSuccess: () => {
      queryClient.setQueryData(ENABLED_QUERY_KEY, false);
      queryClient.setQueryData(TODAY_ACTIVE_KEY, null);
      queryClient.removeQueries({ queryKey: ACTIVE_DAY_KEY });
    },
  });

  return {
    available,
    enabled: enabledQuery.data === true,
    loadingEnabled: enabledQuery.isLoading,
    todayKcal: todayQuery.data ?? null,
    addBurnToBudget: addBurnQuery.data === true,
    setAddBurnToBudget: toggleAddBurnMutation.mutateAsync,
    connect: connectMutation.mutateAsync,
    connecting: connectMutation.isPending,
    disconnect: disconnectMutation.mutateAsync,
  };
}

/**
 * Active-energy kcal from Apple Health for one day: today's value refreshes
 * every minute, a past day's is fixed. null when HealthKit is unavailable,
 * off, or the read failed.
 */
export function useActiveEnergyForDay(date: string) {
  const available = isHealthKitAvailable();
  const enabledQuery = useQuery({
    queryKey: ENABLED_QUERY_KEY,
    queryFn: getHealthKitEnabled,
    enabled: available,
    staleTime: Infinity,
  });
  const isToday = date === todayString();
  const query = useQuery({
    queryKey: [...ACTIVE_DAY_KEY, date],
    queryFn: () => getActiveEnergyForDayKcal(date),
    enabled: available && enabledQuery.data === true,
    refetchInterval: isToday ? 60_000 : false,
    staleTime: isToday ? 30_000 : 10 * 60_000,
  });
  return query.data ?? null;
}

const BODY_SYNC_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * Imports weight, body fat and lean mass from Apple Health into Body
 * measurements (the API only fills empty fields, so entries made in the
 * app win). Runs on mount at most every 6 hours when `auto` is set, and on
 * demand via sync(). The first import reads 90 days, later ones 14.
 */
export function useHealthBodySync({ auto = false }: { auto?: boolean } = {}) {
  const queryClient = useQueryClient();
  const available = isHealthKitAvailable();
  const enabledQuery = useQuery({
    queryKey: ENABLED_QUERY_KEY,
    queryFn: getHealthKitEnabled,
    enabled: available,
    staleTime: Infinity,
  });
  const enabled = available && enabledQuery.data === true;
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<{ created: number; updated: number; read: number } | null>(null);
  const running = useRef(false);

  const sync = useCallback(
    async (force = true) => {
      if (!enabled || running.current) return null;
      const last = await getBodySyncedAt();
      if (!force && last && Date.now() - last < BODY_SYNC_EVERY_MS) return null;
      running.current = true;
      setSyncing(true);
      try {
        const records = await readHealthBody(last ? 14 : 90);
        if (records === null) return null;
        let res = { created: 0, updated: 0 };
        if (records.length > 0) {
          const out = await apiFetch<{ data: { created: number; updated: number } }>('/measurements/import', {
            method: 'POST',
            body: JSON.stringify({ records }),
          });
          res = out.data;
          if (res.created || res.updated) {
            queryClient.invalidateQueries({ queryKey: ['measurements-range'] });
            queryClient.invalidateQueries({ queryKey: ['measurements'] });
            queryClient.invalidateQueries({ queryKey: ['profile'] });
          }
        }
        await setBodySyncedAt(Date.now());
        const summary = { ...res, read: records.length };
        setResult(summary);
        return summary;
      } catch {
        return null;
      } finally {
        running.current = false;
        setSyncing(false);
      }
    },
    [enabled, queryClient],
  );

  useEffect(() => {
    if (auto && enabled) void sync(false);
  }, [auto, enabled, sync]);

  return { available: enabled, syncing, result, sync };
}
