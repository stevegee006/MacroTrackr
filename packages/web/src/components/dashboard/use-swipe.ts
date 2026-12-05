import { useRef, type TouchEvent } from 'react';

/**
 * Horizontal swipe handlers: a mostly-horizontal drag of 50px or more calls
 * onSwipe(-1) for a swipe right (go back) and onSwipe(1) for a swipe left
 * (go forward). Vertical drags are ignored so the page still scrolls.
 */
export function useHorizontalSwipe(onSwipe: (direction: -1 | 1) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      const t = e.touches[0];
      start.current = { x: t.clientX, y: t.clientY };
    },
    onTouchEnd: (e: TouchEvent) => {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.5) onSwipe(dx < 0 ? 1 : -1);
    },
  };
}
