'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { todayString } from '@/lib/utils';
import { Sheet, SAFE_BOTTOM_PAD } from '@/components/ui/Sheet';
import { TrackContent, type TrackStartView } from './TrackContent';
import { SheetFooterContext } from './SheetFooter';
import { defaultMealForTime, type FoodItem, type MealType, type UserSettings } from '@macrotracker/shared';

export interface TrackOptions {
  date?: string;
  meal?: MealType;
  view?: TrackStartView;
  /** Open on this food's serving step (e.g. Log on a recipe). */
  food?: FoodItem;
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
  const [start, setStart] = useState<Required<Omit<TrackOptions, 'food'>> & { food: FoodItem | null }>({
    date: todayString(),
    meal: 'BREAKFAST',
    view: 'home',
    food: null,
  });
  const [viewedDate, setViewedDate] = useState<string | null>(null);
  const defaultMeal = useDefaultMeal();

  const openTrack = useCallback(
    (opts: TrackOptions = {}) => {
      setStart({
        date: opts.date ?? viewedDate ?? todayString(),
        meal: opts.meal ?? defaultMeal(),
        view: opts.view ?? 'home',
        food: opts.food ?? null,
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
      <Sheet open={open} onClose={closeTrack} label="Track food" size="tall" scrollBody={false}>
        <TrackContent
          key={session}
          initialDate={start.date}
          initialMeal={start.meal}
          initialView={start.view}
          initialFood={start.food}
          autoFocusSearch={isDesktopPointer()}
          onClose={closeTrack}
        >
          {(header, body) => <SheetFrame header={header} body={body} />}
        </TrackContent>
      </Sheet>
    </TrackContext.Provider>
  );
}

// TrackContent owns both the header and the body, so the Sheet's body slot
// is non-scrolling (scrollBody={false}) and this frame splits it: the header
// is a fixed row and only the body scrolls. Not a sticky header: iOS WebKit
// updates sticky late during momentum scrolling and rows show through it.
// Once the list scrolls, a short fade under the header softens the edge
// where rows disappear (hidden at rest so the first row isn't dimmed).
// With a pinned footer, the bottom edge fades the same way while there is
// more to scroll, softening where content meets the button.
const FADE = 24;
function fadeMask(top: boolean, bottom: boolean): CSSProperties | null {
  if (!top && !bottom) return null;
  const g = `linear-gradient(to bottom, ${top ? 'transparent 0, ' : ''}#000 ${top ? FADE : 0}px, #000 calc(100% - ${
    bottom ? FADE : 0
  }px)${bottom ? ', transparent 100%' : ''})`;
  return { maskImage: g, WebkitMaskImage: g };
}

function SheetFrame({ header, body }: { header: ReactNode; body: ReactNode }) {
  const [scrolled, setScrolled] = useState(false);
  const [moreBelow, setMoreBelow] = useState(false);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const measure = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setScrolled(el.scrollTop > 2);
    setMoreBelow(el.scrollHeight - el.clientHeight - el.scrollTop > 2);
  }, []);
  // Content height changes (steps, details opening) without a scroll event.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const child of Array.from(el.children)) ro.observe(child);
    const mo = new MutationObserver(measure);
    mo.observe(el, { childList: true, subtree: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [measure]);
  // Footer slot for a step's primary button (see SheetFooter): a fixed row
  // under the scroller, so the button never sits on top of content.
  const [footerEl, setFooterEl] = useState<HTMLDivElement | null>(null);
  const [footerActive, setFooterActive] = useState(false);
  const footer = useMemo(() => ({ el: footerEl, setActive: setFooterActive }), [footerEl]);
  return (
    <SheetFooterContext.Provider value={footer}>
      <div className="shrink-0 px-[18px]">{header}</div>
      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* Once scrolled, the top 24px of the content fades out under the
            header. A mask on the scroller fades the content itself, so
            there is no overlay to fall behind the scroll layer or mismatch
            the sheet colour. */}
        <div
          ref={scrollerRef}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[18px]"
          style={{
            paddingBottom: footerActive ? 16 : SAFE_BOTTOM_PAD,
            ...fadeMask(scrolled, footerActive && moreBelow),
          }}
          onScroll={measure}
        >
          {body}
        </div>
      </div>
      <div
        ref={setFooterEl}
        className={footerActive ? 'shrink-0 px-[18px] pt-2' : 'hidden'}
        style={footerActive ? { paddingBottom: SAFE_BOTTOM_PAD } : undefined}
      />
    </SheetFooterContext.Provider>
  );
}
