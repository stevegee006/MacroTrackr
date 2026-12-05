'use client';

import { createContext, useContext, useLayoutEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * The Track sheet's footer slot: a fixed row below the scrolling body. A
 * step's primary button goes here so it never covers the content above it
 * (a sticky button overlaps whatever sits at the bottom of the view).
 */
export interface SheetFooterSlot {
  el: HTMLElement | null;
  /** Lets the frame drop the scroller's safe-area padding while a footer shows. */
  setActive: (active: boolean) => void;
}

export const SheetFooterContext = createContext<SheetFooterSlot | null>(null);

/** Renders children in the sheet's footer; inline when there is no sheet (e.g. /scan). */
export function SheetFooter({ children }: { children: ReactNode }) {
  const slot = useContext(SheetFooterContext);
  const el = slot?.el ?? null;
  const setActive = slot?.setActive;

  useLayoutEffect(() => {
    if (!el || !setActive) return;
    setActive(true);
    return () => setActive(false);
  }, [el, setActive]);

  if (!slot) return <div className="pt-2">{children}</div>;
  return el ? createPortal(children, el) : null;
}
