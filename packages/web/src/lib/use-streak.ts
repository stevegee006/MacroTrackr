'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { StreakStatus } from '@macrotracker/shared';
import { apiFetch } from '@/lib/api-client';
import { todayString } from '@/lib/utils';

/** The tracking streak and recovery tokens (see computeStreak in shared). */
export function useStreak() {
  const today = todayString();
  return useQuery({
    queryKey: ['streak', today],
    queryFn: () => apiFetch<{ data: StreakStatus }>(`/streak?today=${today}`),
    select: (r) => r.data,
    placeholderData: (prev) => prev,
  });
}

/** Spend tokens on the missed days the streak offers to cover. */
export function useRestoreStreak() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiFetch<{ data: StreakStatus }>('/streak/restore', {
        method: 'POST',
        body: JSON.stringify({ today: todayString() }),
      }),
    onSuccess: (r) => queryClient.setQueryData(['streak', todayString()], r),
  });
}
