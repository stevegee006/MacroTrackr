'use client';

import { Suspense, useCallback, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Check, Flame, Share2, ShieldCheck, X } from 'lucide-react';
import type { DailySummary, FoodLogEntry, MacroTotals, MealType, UserProfile } from '@macrotracker/shared';
import { apiFetch } from '@/lib/api-client';
import { todayString, addDays, parseDateLocal } from '@/lib/utils';
import { isDateString, longDate } from '@/lib/dates';
import { useActiveEnergyForDay, useHealthKit } from '@/hooks/useHealthKit';
import type { MacroKey } from '@/components/dashboard/rings';
import { MacroBreakdownModal } from '@/components/log/MacroBreakdownModal';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { useDefaultMeal, useTrack, useTrackViewedDate } from '@/components/track/TrackProvider';
import { NestedRings } from '@/components/dashboard/NestedRings';
import { WeekStrip } from '@/components/dashboard/WeekStrip';
import { MonthCalendar } from '@/components/dashboard/MonthCalendar';
import { MealGroups } from '@/components/dashboard/MealGroups';
import { EditEntrySheet } from '@/components/dashboard/EditEntrySheet';
import { usePendingDeletes } from '@/components/dashboard/use-pending-deletes';
import { useStreak } from '@/lib/use-streak';
import { generateShareImage, shareMacrosImage } from '@/components/dashboard/share-image';

const RESTORE_DISMISS_KEY = 'macrotrackr-restore-dismissed';

function getSmartGreeting(
  profile: UserProfile | undefined,
  totals: DailySummary['totals'] | undefined,
  targets: DailySummary['targets'] | undefined,
  streak: number,
  logCount: number,
): { emoji: string; message: string } {
  const hour = new Date().getHours();

  // Birthday check
  if (profile?.birthDate) {
    const bd = profile.birthDate.slice(5, 10); // "MM-DD"
    const todayMD = new Date().toISOString().slice(5, 10);
    if (bd === todayMD) {
      return { emoji: '\ud83c\udf82', message: 'Happy Birthday! Enjoy your day \u2014 you deserve it!' };
    }
  }

  // If we have macro data, give contextual feedback
  if (totals && targets && targets.calories > 0 && logCount > 0) {
    const calPct = totals.calories / targets.calories;
    const protPct = targets.proteinG > 0 ? totals.proteinG / targets.proteinG : 0;
    const protRemaining = Math.round(targets.proteinG - totals.proteinG);
    const calRemaining = Math.round(targets.calories - totals.calories);

    // Nailed it — both calories and protein within 95-105%
    if (calPct >= 0.95 && calPct <= 1.05 && protPct >= 0.95) {
      return { emoji: '\ud83c\udf1f', message: 'Nailed it! Calories and protein are spot on.' };
    }

    // Protein on point (95%+) even if calories aren't perfect
    if (protPct >= 0.95 && protPct <= 1.1) {
      if (calPct <= 1.05) {
        return { emoji: '\ud83d\udcaa', message: `Protein on point at ${Math.round(totals.proteinG)}g! Great job.` };
      }
      return { emoji: '\ud83d\udcaa', message: `Protein locked in at ${Math.round(totals.proteinG)}g \u2014 watch the calories though.` };
    }

    // Protein goal exceeded
    if (protPct > 1.1 && calPct <= 1.05) {
      return { emoji: '\ud83e\udd47', message: 'Protein goal smashed! You went above and beyond today.' };
    }

    // Over on calories significantly
    if (calPct > 1.15) {
      if (protPct >= 0.85) {
        return { emoji: '\ud83d\ude4c', message: "Over on calories but protein's solid \u2014 not a bad trade-off!" };
      }
      return { emoji: '\ud83d\ude4c', message: "Over your calorie target \u2014 no stress, tomorrow's a fresh start!" };
    }

    // Close to protein (85-95%) — give specific encouragement
    if (protPct >= 0.85 && protPct < 0.95 && protRemaining > 0) {
      return { emoji: '\ud83c\udfaf', message: `Only ${protRemaining}g of protein to go \u2014 you're so close!` };
    }

    // Close to calorie target (85-100%)
    if (calPct >= 0.85 && calPct <= 1.0 && calRemaining > 0) {
      return { emoji: '\ud83c\udfaf', message: `${calRemaining} calories left to hit your target. Almost there!` };
    }

    // Slightly over calories (100-115%)
    if (calPct > 1.0 && calPct <= 1.15) {
      return { emoji: '\ud83d\udc4d', message: `Slightly over on calories \u2014 you're still in a good range.` };
    }

    // Low protein warning
    if (calPct > 0.5 && protPct < 0.4) {
      return { emoji: '\ud83e\udd69', message: 'Protein is running low \u2014 try a high-protein snack!' };
    }

    // Halfway through the day, barely logged
    if (hour >= 14 && calPct < 0.3) {
      return { emoji: '\u23f0', message: "It's afternoon \u2014 don't forget to log your meals!" };
    }
  }

  // Streak celebrations
  if (streak >= 30) {
    return { emoji: '\ud83d\udd25', message: `${streak}-day streak! You're an absolute machine.` };
  }
  if (streak >= 14) {
    return { emoji: '\ud83d\ude80', message: `${streak} days in a row! Incredible consistency.` };
  }
  if (streak >= 7) {
    return { emoji: '\u2b50', message: `${streak}-day streak! A full week of tracking \u2014 keep it up!` };
  }
  if (streak >= 3) {
    return { emoji: '\ud83d\udcaa', message: `${streak}-day streak! You're building a great habit.` };
  }

  // Time-of-day defaults
  if (hour < 12) {
    return { emoji: '\u2600\ufe0f', message: "Good morning! Let's make today count." };
  }
  if (hour < 17) {
    return { emoji: '\ud83d\udc4b', message: "Here's your nutrition for today" };
  }
  return { emoji: '\ud83c\udf19', message: 'Good evening! How did your nutrition look today?' };
}


// The Dashboard is the home screen and the day view (it replaced /log):
// week strip (or month calendar), nested rings for the selected day and its
// entries grouped by meal. The day lives in the URL (?date=YYYY-MM-DD), so
// it is linkable and survives refresh; no param means today.
// useSearchParams needs a Suspense boundary for the static export.
export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="flex justify-center py-12"><Spinner /></div>}>
      <Dashboard />
    </Suspense>
  );
}

function Dashboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const today = todayString();
  const param = searchParams.get('date');
  const date = isDateString(param) && param <= today ? param : today;
  const isToday = date === today;

  const selectDate = useCallback(
    (d: string) => {
      router.replace(d === todayString() ? '/dashboard' : `/dashboard?date=${d}`, { scroll: false });
    },
    [router],
  );

  const { openTrack } = useTrack();
  useTrackViewedDate(date);
  const defaultMeal = useDefaultMeal();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [shared, setShared] = useState(false);
  const [activeMacro, setActiveMacro] = useState<MacroKey | null>(null);
  const [editing, setEditing] = useState<FoodLogEntry | null>(null);
  const { hidden, remove } = usePendingDeletes();

  const { data: summary, isLoading: summaryLoading } = useQuery({
    queryKey: ['food-log-summary', date],
    queryFn: () => apiFetch<{ data: DailySummary }>(`/food-log/summary?date=${date}`),
    placeholderData: (prev) => prev,
  });

  const { data: entries, isLoading: entriesLoading } = useQuery({
    queryKey: ['food-log', date],
    queryFn: () => apiFetch<{ data: FoodLogEntry[] }>(`/food-log?date=${date}`),
    placeholderData: (prev) => prev,
  });

  const { data: profileData } = useQuery({
    queryKey: ['profile'],
    queryFn: () => apiFetch<{ data: UserProfile }>('/users/me/profile'),
  });

  // Days in a row with food logged (today counts once logged; it doesn't
  // break the streak until it's over). Recovery tokens can cover a missed day.
  const { data: streakStatus } = useStreak();
  const streak = streakStatus?.current ?? 0;
  const openStreak = () => openTrack({ view: 'streak' });
  // The "Missed a day?" banner can be dismissed for that gap; the offer
  // stays in the Streak view, and a new gap shows the banner again.
  const restoreKey = streakStatus?.restore?.dates.join(',') ?? '';
  const [dismissedRestore, setDismissedRestore] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : localStorage.getItem(RESTORE_DISMISS_KEY),
  );
  const restoreDismissed = !!restoreKey && dismissedRestore === restoreKey;
  const dismissRestore = () => {
    localStorage.setItem(RESTORE_DISMISS_KEY, restoreKey);
    setDismissedRestore(restoreKey);
  };

  if ((summaryLoading && !summary) || (entriesLoading && !entries)) {
    return (
      <div className="flex justify-center py-12">
        <Spinner />
      </div>
    );
  }

  const s = summary?.data;
  // Entries being deleted (Undo still possible) are hidden and taken out of
  // the totals straight away.
  const logs = (entries?.data ?? []).filter((e) => !hidden.has(e.id));
  const totals: MacroTotals | undefined = s && subtractHidden(s.totals, [...hidden.values()], date);
  const greeting = isToday ? getSmartGreeting(profileData?.data, totals, s?.targets, streak, logs.length) : null;

  async function share() {
    if (!s || !totals) return;
    try {
      const title = isToday ? 'Today’s Macros' : `Macros · ${longDate(date)}`;
      const blob = await generateShareImage(totals, s.targets, isToday ? streak : 0, title);
      const result = await shareMacrosImage(blob);
      if (result === 'downloaded') {
        setShared(true);
        setTimeout(() => setShared(false), 2000);
      }
    } catch {
      // Nothing useful to show; the share sheet reports its own errors.
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm font-medium text-emerald-600 dark:text-emerald-400">
            {isToday ? `Today · ${longDate(date)}` : longDate(date)}
          </p>
          {/* Always one line here, so the week strip doesn't jump between today and other days. */}
          <p className="mt-0.5 truncate text-sm text-gray-500 dark:text-gray-400">
            {greeting ? `${greeting.emoji} ${greeting.message}` : relativeDay(date, today)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
        {!isToday && (
          <button
            type="button"
            onClick={() => {
              selectDate(today);
              setCalendarOpen(false);
            }}
            className="flex h-11 items-center rounded-full border border-emerald-500 px-4 text-sm font-semibold text-emerald-600 transition-colors hover:bg-emerald-500/10 dark:text-emerald-400"
          >
            Today
          </button>
        )}
        <button
          type="button"
          onClick={() => setCalendarOpen((o) => !o)}
          aria-label={calendarOpen ? 'Close calendar' : 'Open calendar'}
          aria-expanded={calendarOpen}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors ${
            calendarOpen
              ? 'border-emerald-500 bg-emerald-500 text-gray-950'
              : 'border-gray-200 text-gray-600 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800'
          }`}
        >
          {calendarOpen ? <X className="h-5 w-5" /> : <CalendarDays className="h-5 w-5" />}
        </button>
        </div>
      </header>

      {calendarOpen ? (
        <MonthCalendar selected={date} onSelect={selectDate} />
      ) : (
        <WeekStrip selected={date} onSelect={selectDate} />
      )}

      {isToday && streakStatus?.restore && !restoreDismissed && (
        <div className="flex items-center rounded-2xl border-2 border-sky-300 bg-sky-50 dark:border-sky-800 dark:bg-sky-950/40">
          <button
            type="button"
            onClick={openStreak}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-3 text-left active:scale-[0.99]"
          >
            <ShieldCheck className="h-6 w-6 shrink-0 text-sky-500" aria-hidden />
            <span className="text-sm text-gray-800 dark:text-gray-100">
              <span className="font-semibold">Missed a day?</span> Use a recovery token to keep your{' '}
              {streakStatus.restore.streakAfter}-day streak.
            </span>
          </button>
          <button
            type="button"
            onClick={dismissRestore}
            aria-label="Dismiss"
            className="mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-sky-100 dark:text-gray-400 dark:hover:bg-sky-900/40"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
      )}

      {s && totals && (
        <Card className="relative overflow-hidden">
          <button
            type="button"
            onClick={() => void share()}
            className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
            aria-label="Share macros"
          >
            {shared ? <Check className="h-5 w-5 text-emerald-500" /> : <Share2 className="h-5 w-5" />}
          </button>
          <NestedRings
            totals={totals}
            targets={s.targets}
            streak={isToday ? streak : undefined}
            tokens={streakStatus?.tokens}
            onStreak={openStreak}
            onOpen={setActiveMacro}
          />
          <HealthKitBurnRow date={date} eatenCalories={totals.calories} targetCalories={s.targets.calories} />
        </Card>
      )}

      {logs.length === 0 ? (
        <Card className="py-8 text-center">
          <p className="font-semibold text-gray-700 dark:text-gray-200">Nothing logged {isToday ? 'yet' : 'this day'}</p>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {isToday ? 'Start tracking to hit your goals today' : 'Track food to fill in this day'}
          </p>
          <button
            type="button"
            onClick={() => openTrack({ date })}
            className="mt-4 inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-emerald-500 px-5 text-[15px] font-bold text-gray-950 active:scale-95"
          >
            + Track food
          </button>
        </Card>
      ) : (
        <MealGroups
          entries={logs}
          fallbackMeal={isToday ? defaultMeal() : 'BREAKFAST'}
          onEdit={setEditing}
          onDelete={remove}
          onAdd={(meal: MealType) => openTrack({ date, meal })}
        />
      )}

      <EditEntrySheet entry={editing} onClose={() => setEditing(null)} onDelete={remove} />

      {s && totals && (
        <MacroBreakdownModal
          macro={activeMacro}
          entries={logs}
          totals={totals}
          targets={s.targets}
          onClose={() => setActiveMacro(null)}
        />
      )}
    </div>
  );
}

/** "Yesterday", "3 days ago", "Tomorrow", "In 2 days" for a day that isn't today. */
function relativeDay(date: string, today: string): string {
  const days = Math.round((parseDateLocal(date).getTime() - parseDateLocal(today).getTime()) / 86_400_000);
  if (days === 0) return '\u00a0'; // keeps the line's height
  if (days === -1) return 'Yesterday';
  if (days === 1) return 'Tomorrow';
  return days < 0 ? `${-days} days ago` : `In ${days} days`;
}

/** Totals minus entries pending deletion on `date`. */
function subtractHidden(totals: MacroTotals, hidden: FoodLogEntry[], date: string): MacroTotals {
  const out = { ...totals };
  for (const e of hidden) {
    if (e.logDate.slice(0, 10) !== date) continue;
    out.calories = Math.max(0, Math.round(out.calories - e.totalCalories));
    out.proteinG = Math.max(0, Math.round(out.proteinG - e.totalProteinG));
    out.carbsG = Math.max(0, Math.round(out.carbsG - e.totalCarbsG));
    out.fatG = Math.max(0, Math.round(out.fatG - e.totalFatG));
    out.fiberG = Math.max(0, Math.round(out.fiberG - (e.totalFiberG ?? 0)));
    out.sugarG = Math.max(0, Math.round(out.sugarG - (e.totalSugarG ?? 0)));
  }
  return out;
}

// Thin row beneath the rings with the selected day's active-energy burn
// (exercise) from Apple Health, iOS only. Copy switches based on the
// "count as deficit" preference:
//   - Off: awareness only ("+X cal from activity")
//   - On:  reframed as a deficit — "−X cal from activity · Y cal deficit
//          from target" — the target itself is untouched, so the ring stays
//          honest and activity reads as part of a combined deficit rather
//          than as licence to eat more
function HealthKitBurnRow({
  date,
  eatenCalories,
  targetCalories,
}: {
  date: string;
  eatenCalories: number;
  targetCalories: number;
}) {
  const hk = useHealthKit();
  const kcal = useActiveEnergyForDay(date);
  if (!hk.available || !hk.enabled) return null;
  if (kcal === null || kcal <= 0) return null;
  const when = date === todayString() ? 'today' : 'this day';

  if (hk.addBurnToBudget) {
    // Clamp at 0 so an over-target day still shows the activity without
    // a negative gap.
    const underTarget = Math.max(0, targetCalories - eatenCalories);
    const combinedDeficit = underTarget + kcal;
    return (
      <div className="mt-3 flex flex-col items-center gap-0.5 text-xs text-gray-500 dark:text-gray-400">
        <div className="flex items-center gap-1.5">
          <Flame className="h-3.5 w-3.5 text-orange-500" />
          <span>
            −<span className="font-semibold text-gray-700 dark:text-gray-200">{kcal}</span> cal from activity {when}
          </span>
        </div>
        <div className="text-[11px] text-gray-400 dark:text-gray-500">
          <span className="font-semibold text-emerald-600 dark:text-emerald-400">{combinedDeficit}</span> cal deficit
          from target
        </div>
      </div>
    );
  }

  return (
    <div className="mt-3 flex items-center justify-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
      <Flame className="h-3.5 w-3.5 text-orange-500" />
      <span>
        +<span className="font-semibold text-gray-700 dark:text-gray-200">{kcal}</span> cal from activity {when}
      </span>
    </div>
  );
}
