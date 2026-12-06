'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { foodLogEntryName, type FoodLogEntry } from '@macrotracker/shared';
import { apiFetch } from '@/lib/api-client';
import { createUndoWindow, UNDO_MS, type UndoWindow } from '@/lib/undo-window';
import { LOG_QUERY_KEYS } from '@/lib/use-track-logger';
import { useToast } from '@/providers/ToastProvider';

/**
 * Delete with Undo: the entry is hidden at once and the DELETE is only sent
 * when the 5 s Undo window closes, so Undo needs no re-create (the entry
 * keeps its id). Pending deletes are sent straight away if the page unmounts
 * or the app goes to the background.
 */
export function usePendingDeletes() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [hidden, setHidden] = useState<Map<string, FoodLogEntry>>(new Map());
  const pending = useRef(new Map<string, UndoWindow>());

  const unhide = useCallback((id: string) => {
    setHidden((prev) => {
      const next = new Map(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const remove = useCallback(
    (entry: FoodLogEntry) => {
      const label = foodLogEntryName(entry);
      setHidden((prev) => new Map(prev).set(entry.id, entry));
      const window = createUndoWindow(() => {
        pending.current.delete(entry.id);
        void apiFetch(`/food-log/${entry.id}`, { method: 'DELETE' })
          .then(async () => {
            await Promise.all(
              LOG_QUERY_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [...key] })),
            );
          })
          .catch(() => {
            showToast({ message: `Couldn't delete ${label}`, durationMs: 4000 });
          })
          .finally(() => unhide(entry.id));
      }, UNDO_MS);
      pending.current.set(entry.id, window);
      showToast({
        message: `Removed ${label}`,
        actionLabel: 'Undo',
        durationMs: UNDO_MS,
        hold: window,
        onAction: () => {
          if (window.undo()) {
            pending.current.delete(entry.id);
            unhide(entry.id);
          }
        },
      });
    },
    [queryClient, showToast, unhide],
  );

  // Commit anything pending when leaving the page or backgrounding the app.
  useEffect(() => {
    const flushAll = () => {
      for (const w of pending.current.values()) w.flush();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushAll();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      flushAll();
    };
  }, []);

  return { hidden, remove };
}
