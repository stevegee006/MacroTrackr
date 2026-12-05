import { useCallback, useRef, useState, type CSSProperties, type TouchEvent } from 'react';

const DURATION = 180;

type Phase = 'idle' | 'drag' | 'out' | 'enter' | 'in';

/**
 * Animated horizontal paging. The content follows the finger; a mostly
 * horizontal drag of 50px or more (or a quarter of the width) slides it out,
 * calls onSwipe(1) for a swipe left (forward) or onSwipe(-1) for a swipe
 * right (back), and slides the new content in from the other side. When
 * canGo(direction) is false the drag rubber-bands and springs back.
 * Vertical drags are left alone so the page still scrolls.
 *
 * Put `handlers` on the touch area and `ref` + `style` on the element that
 * moves. `go(direction)` runs the same animation for arrow buttons.
 */
export function useHorizontalSwipe(
  onSwipe: (direction: -1 | 1) => void,
  canGo: (direction: -1 | 1) => boolean = () => true,
) {
  const onSwipeRef = useRef(onSwipe);
  onSwipeRef.current = onSwipe;
  const canGoRef = useRef(canGo);
  canGoRef.current = canGo;

  const el = useRef<HTMLElement | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const axis = useRef<'x' | 'y' | null>(null);
  const busy = useRef(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [dx, setDx] = useState(0);

  const ref = useCallback((node: HTMLElement | null) => {
    el.current = node;
  }, []);

  const go = useCallback((dir: -1 | 1) => {
    if (busy.current) return;
    if (!canGoRef.current(dir)) {
      setPhase('in');
      setDx(0);
      return;
    }
    const reduced =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      onSwipeRef.current(dir);
      return;
    }
    const w = el.current?.offsetWidth || 320;
    busy.current = true;
    setPhase('out');
    setDx(dir === 1 ? -w : w);
    window.setTimeout(() => {
      onSwipeRef.current(dir);
      // Jump to the far side without a transition, then slide in.
      setPhase('enter');
      setDx(dir === 1 ? w : -w);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          setPhase('in');
          setDx(0);
          window.setTimeout(() => {
            busy.current = false;
            setPhase('idle');
          }, DURATION);
        }),
      );
    }, DURATION);
  }, []);

  const handlers = {
    onTouchStart: (e: TouchEvent) => {
      if (busy.current) return;
      const t = e.touches[0];
      start.current = { x: t.clientX, y: t.clientY };
      axis.current = null;
    },
    onTouchMove: (e: TouchEvent) => {
      const s = start.current;
      if (!s || busy.current) return;
      const t = e.touches[0];
      const mx = t.clientX - s.x;
      const my = t.clientY - s.y;
      if (!axis.current && (Math.abs(mx) > 8 || Math.abs(my) > 8)) {
        axis.current = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
      }
      if (axis.current !== 'x') return;
      const dir: -1 | 1 = mx < 0 ? 1 : -1;
      setPhase('drag');
      setDx(canGoRef.current(dir) ? mx : mx * 0.25);
    },
    onTouchEnd: (e: TouchEvent) => {
      const s = start.current;
      start.current = null;
      if (!s || busy.current || axis.current !== 'x') return;
      const mx = e.changedTouches[0].clientX - s.x;
      const w = el.current?.offsetWidth || 320;
      const dir: -1 | 1 = mx < 0 ? 1 : -1;
      if (Math.abs(mx) >= Math.min(50, w / 4) && canGoRef.current(dir)) {
        go(dir);
      } else {
        setPhase('in');
        setDx(0);
      }
    },
    onTouchCancel: () => {
      start.current = null;
      if (busy.current) return;
      setPhase('in');
      setDx(0);
    },
  };

  const animated = phase === 'out' || phase === 'in';
  const style: CSSProperties = {
    transform: dx ? `translateX(${dx}px)` : undefined,
    transition: animated ? `transform ${DURATION}ms ease-out, opacity ${DURATION}ms ease-out` : 'none',
    opacity: phase === 'out' || phase === 'enter' ? 0 : 1,
    touchAction: 'pan-y',
  };

  return { handlers, ref, style, go };
}
