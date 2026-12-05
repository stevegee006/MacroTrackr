'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';

const COMMIT_FRACTION = 0.35;

/**
 * Swipe a row left to delete it (iOS-style full swipe): past 35% of the row
 * width it deletes on release, otherwise it springs back. Vertical scrolling
 * is left to the page. Mouse users delete from the edit sheet instead.
 */
export function SwipeToDelete({
  children,
  onDelete,
}: {
  children: ReactNode;
  onDelete: () => void;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; axis: 'x' | 'y' | null } | null>(null);
  const [dx, setDx] = useState(0);
  const [settling, setSettling] = useState(false);
  // Set when a swipe happened, so the click that follows it doesn't open edit.
  const swiped = useRef(false);

  const width = () => rowRef.current?.offsetWidth ?? 320;

  return (
    <div className="relative overflow-hidden rounded-xl">
      <div
        aria-hidden
        className="absolute inset-0 flex items-center justify-end bg-red-600 pr-5 text-white"
        style={{ opacity: dx < 0 ? 1 : 0 }}
      >
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          <Trash2 className="h-4 w-4" /> Delete
        </span>
      </div>
      <div
        ref={rowRef}
        className="relative"
        style={{
          transform: `translateX(${dx}px)`,
          transition: settling ? 'transform 200ms ease-out' : 'none',
          touchAction: 'pan-y',
        }}
        onTouchStart={(e) => {
          const t = e.touches[0];
          start.current = { x: t.clientX, y: t.clientY, axis: null };
          swiped.current = false;
          setSettling(false);
        }}
        onTouchMove={(e) => {
          const s = start.current;
          if (!s) return;
          const t = e.touches[0];
          const mx = t.clientX - s.x;
          const my = t.clientY - s.y;
          if (!s.axis) {
            if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
            s.axis = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
          }
          if (s.axis !== 'x') return;
          swiped.current = true;
          setDx(Math.min(0, mx));
        }}
        onTouchEnd={() => {
          const s = start.current;
          start.current = null;
          if (!s || s.axis !== 'x') return;
          setSettling(true);
          if (-dx > width() * COMMIT_FRACTION) {
            setDx(-width());
            window.setTimeout(() => {
              onDelete();
              setSettling(false);
              setDx(0);
            }, 200);
          } else {
            setDx(0);
          }
        }}
        onClickCapture={(e) => {
          if (swiped.current) {
            e.stopPropagation();
            e.preventDefault();
            swiped.current = false;
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}
