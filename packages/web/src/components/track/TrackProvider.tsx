'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { todayString } from '@/lib/utils';
import { Sheet } from '@/components/ui/Sheet';
import { TrackContent, type TrackStartView } from './TrackContent';
import { defaultMealForTime, type MealType, type UserSettings } from '@macrotracker/shared';

export interface TrackOptions {
  date?: string;
  meal?: MealType;
  view?: TrackStartView;
}

interface TrackContextValue {
  openTrack: (opts?: TrackOptions) => void;
  closeTrack: () => void;
  isOpen: boolean;
  /**
   * Pages showing a day (Dashboard, Log) register it, so Track logs to the
   * day being viewed. Pass null on unmount.
   */
  setViewedDate: (date: string | null) => void;
}

const TrackContext = createContext<TrackContextValue | null>(null);

export function useTrack() {
  const ctx = useContext(TrackContext);
  if (!ctx) throw new Error('useTrack must be used inside TrackProvider');
  return ctx;
}

/** Register the day a page is showing as Track's default date. */
export function useTrackViewedDate(date: string) {
  const { setViewedDate } = useTrack();
  useEffect(() => {
    setViewedDate(date);
    return () => setViewedDate(null);
  }, [date, setViewedDate]);
}

/** The meal Track should default to right now, in the user's timezone. */
export function useDefaultMeal() {
  const { data: settings } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ data: UserSettings }>('/users/me/settings'),
    staleTime: 5 * 60 * 1000,
  });
  const tz = settings?.data?.timezone ?? null;
  return useCallback(() => defaultMealForTime(new Date(), tz), [tz]);
}

function isDesktopPointer() {
  return typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

export function TrackProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  // Bumped on each open so the sheet content starts fresh every time.
  const [session, setSession] = useState(0);
  const [start, setStart] = useState<Required<TrackOptions>>({ date: todayString(), meal: 'BREAKFAST', view: 'home' });
  const [viewedDate, setViewedDate] = useState<string | null>(null);
  const defaultMeal = useDefaultMeal();

  const openTrack = useCallback(
    (opts: TrackOptions = {}) => {
      setStart({
        date: opts.date ?? viewedDate ?? todayString(),
        meal: opts.meal ?? defaultMeal(),
        view: opts.view ?? 'home',
      });
      setSession((s) => s + 1);
      setOpen(true);
    },
    [viewedDate, defaultMeal],
  );
  const closeTrack = useCallback(() => setOpen(false), []);

  const value = useMemo(
    () => ({ openTrack, closeTrack, isOpen: open, setViewedDate }),
    [openTrack, closeTrack, open],
  );

  return (
    <TrackContext.Provider value={value}>
      {children}
      <Sheet open={open} onClose={closeTrack} label="Track food" size="tall">
        <TrackContent
          key={session}
          initialDate={start.date}
          initialMeal={start.meal}
          initialView={start.view}
          autoFocusSearch={isDesktopPointer()}
          onClose={closeTrack}
        >
          {(header, body) => <SheetFrame header={header} body={body} />}
        </TrackContent>
      </Sheet>
    </TrackContext.Provider>
  );
}

// The Sheet takes header and body as separate slots, but TrackContent owns
// both. This frame is rendered as the Sheet's body and portals nothing: the
// header simply sits at the top of the scroll area, kept visible with sticky.
function SheetFrame({ header, body }: { header: ReactNode; body: ReactNode }) {
  return (
    <>
      <div className="sticky top-0 z-10 -mx-[18px] px-[18px]" style={{ background: 'var(--sheet-bg)' }}>
        {header}
      </div>
      {body}
    </>
  );
}
