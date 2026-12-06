'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import type { DailySummary, MacroTotals } from '@macrotracker/shared';
import { apiFetch } from '@/lib/api-client';
import { todayString } from '@/lib/utils';
import { CELEBRATIONS, newlyMet, type CelebrationKind } from '@/lib/celebrations';

export interface CelebrationBurst {
  emojis: string[];
  messages: string[];
}

const EVENT = 'macrotrackr:celebrate';

/** Fire a burst of emojis and confetti from anywhere. */
export function celebrate(burst: CelebrationBurst) {
  window.dispatchEvent(new CustomEvent<CelebrationBurst>(EVENT, { detail: burst }));
}

export function celebrateGoals(kinds: CelebrationKind[]) {
  celebrate({
    emojis: kinds.flatMap((k) => CELEBRATIONS[k].emojis),
    messages: kinds.map((k) => `${CELEBRATIONS[k].emojis[0]} ${CELEBRATIONS[k].message}`),
  });
}

const firedKey = (date: string) => `macrotrackr-celebrated-${date}`;

/** Goals already celebrated today, so each fires once a day. */
function takeUnfired(date: string, kinds: CelebrationKind[]): CelebrationKind[] {
  try {
    const fired: string[] = JSON.parse(localStorage.getItem(firedKey(date)) ?? '[]');
    const fresh = kinds.filter((k) => !fired.includes(k));
    if (fresh.length) {
      localStorage.setItem(firedKey(date), JSON.stringify([...fired, ...fresh]));
      // Drop other days' keys.
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key?.startsWith('macrotrackr-celebrated-') && key !== firedKey(date)) localStorage.removeItem(key);
      }
    }
    return fresh;
  } catch {
    return kinds;
  }
}

/**
 * Watches today's totals and celebrates goals as they're met. Only changes
 * seen while the app is open count: opening the app with a goal already met
 * does nothing.
 */
export function Celebrations() {
  const today = todayString();
  const { data } = useQuery({
    queryKey: ['food-log-summary', today],
    queryFn: () => apiFetch<{ data: DailySummary }>(`/food-log/summary?date=${today}`),
  });
  const prev = useRef<{ date: string; totals: MacroTotals } | null>(null);

  useEffect(() => {
    const s = data?.data;
    if (!s) return;
    const before = prev.current;
    prev.current = { date: today, totals: s.totals };
    if (!before || before.date !== today) return;
    const kinds = takeUnfired(today, newlyMet(before.totals, s.totals, s.targets));
    if (kinds.length) celebrateGoals(kinds);
  }, [data, today]);

  return <BurstLayer />;
}

const CONFETTI_COLORS = ['#10b981', '#ef4444', '#f59e0b', '#3b82f6', '#a855f7', '#facc15', '#ec4899'];
const rand = (min: number, max: number) => min + Math.random() * (max - min);

function BurstLayer() {
  const [bursts, setBursts] = useState<(CelebrationBurst & { id: number })[]>([]);
  const nextId = useRef(0);

  useEffect(() => {
    const onBurst = (e: Event) => {
      const burst = (e as CustomEvent<CelebrationBurst>).detail;
      const id = ++nextId.current;
      setBursts((b) => [...b, { ...burst, id }]);
      setTimeout(() => setBursts((b) => b.filter((x) => x.id !== id)), 3600);
      (async () => {
        try {
          const { Haptics, NotificationType } = await import('@capacitor/haptics');
          await Haptics.notification({ type: NotificationType.Success });
        } catch {}
      })();
    };
    window.addEventListener(EVENT, onBurst);
    return () => window.removeEventListener(EVENT, onBurst);
  }, []);

  if (bursts.length === 0) return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[10001] overflow-hidden">
      {bursts.map((b) => (
        <Burst key={b.id} burst={b} />
      ))}
    </div>,
    document.body,
  );
}

function Burst({ burst }: { burst: CelebrationBurst }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pieces: HTMLElement[] = [];

    const launch = (el: HTMLElement, size: number) => {
      el.style.position = 'absolute';
      el.style.zIndex = '0';
      el.style.left = '0';
      el.style.top = '0';
      root.appendChild(el);
      pieces.push(el);
      const x0 = rand(0.15, 0.85) * w;
      const y0 = h + size;
      const x1 = x0 + rand(-140, 140);
      const y1 = rand(0.1, 0.5) * h;
      const x2 = x1 + rand(-80, 80);
      const y2 = h + size * 2;
      const spin = rand(-540, 540);
      const duration = rand(2200, 3200);
      el.animate(
        [
          { transform: `translate(${x0}px, ${y0}px) rotate(0deg)`, opacity: 1, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
          { transform: `translate(${x1}px, ${y1}px) rotate(${spin / 2}deg)`, opacity: 1, offset: 0.4, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
          { transform: `translate(${x2}px, ${y2}px) rotate(${spin}deg)`, opacity: 0.6 },
        ],
        { duration, delay: rand(0, 350), fill: 'both' },
      );
    };

    const emojis = burst.emojis.length ? burst.emojis : ['🎉'];
    const emojiCount = Math.min(36, 10 + emojis.length * 3);
    for (let i = 0; i < emojiCount; i++) {
      const el = document.createElement('span');
      const size = rand(26, 42);
      el.textContent = emojis[i % emojis.length];
      el.style.fontSize = `${size}px`;
      el.style.lineHeight = '1';
      launch(el, size);
    }
    for (let i = 0; i < 80; i++) {
      const el = document.createElement('span');
      const wide = Math.random() < 0.5;
      el.style.width = `${wide ? 10 : 6}px`;
      el.style.height = `${wide ? 6 : 12}px`;
      el.style.borderRadius = Math.random() < 0.3 ? '50%' : '2px';
      el.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      launch(el, 12);
    }
    return () => pieces.forEach((p) => p.remove());
  }, [burst]);

  return (
    <div ref={ref}>
      <div
        role="status"
        className="absolute inset-x-0 z-10 flex flex-col items-center gap-2 px-4"
        // Below where the toast sits while a sheet is open, so they never overlap.
        style={{ top: 'calc(env(safe-area-inset-top, 0px) + 22vh)' }}
      >
        {burst.messages.map((m, i) => (
          <p
            key={m}
            className="animate-[celebrate-in_3.4s_ease-out_both] rounded-full bg-gray-900/90 px-4 py-2 text-[15px] font-bold text-white shadow-lg dark:bg-white/95 dark:text-gray-900"
            style={{ animationDelay: `${i * 120}ms` }}
          >
            {m}
          </p>
        ))}
      </div>
    </div>
  );
}
