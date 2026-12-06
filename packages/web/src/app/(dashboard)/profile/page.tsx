'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Settings } from 'lucide-react';
import { ACTIVITY_LABELS, GOAL_LABELS } from '@macrotracker/shared';
import type { ActivityLevel, MacroPlan, UserProfile, UserSettings } from '@macrotracker/shared';
import { apiFetch } from '@/lib/api-client';
import { cmToFeetInches, kgToLbs } from '@/lib/units';
import { useAuth } from '@/providers/AuthProvider';
import { useTrack } from '@/components/track/TrackProvider';
import { Sheet } from '@/components/ui/Sheet';
import { Spinner } from '@/components/ui/Spinner';
import { Row, RowGroup, SheetTitle } from '@/components/ui/RowGroup';
import { BodyDetailsForm } from '@/components/profile/BodyDetailsForm';

const SEX_LABELS: Record<string, string> = { MALE: 'Male', FEMALE: 'Female', OTHER: 'Other' };

function ageOf(profile: UserProfile): number | null {
  if (profile.birthDate) {
    return Math.floor((Date.now() - new Date(profile.birthDate).getTime()) / (365.25 * 24 * 60 * 60 * 1000));
  }
  return profile.age ?? null;
}

function heightLabel(cm: number | null | undefined, imperial: boolean): string | null {
  if (!cm) return null;
  if (!imperial) return `${Math.round(cm)} cm`;
  const { feet, inches } = cmToFeetInches(cm);
  return `${feet}′${inches}″`;
}

export default function ProfilePage() {
  const { user, logout } = useAuth();
  const { openTrack } = useTrack();
  const [sheet, setSheet] = useState<'body' | 'activity' | null>(null);

  const { data: profileRes, isLoading } = useQuery({
    queryKey: ['profile'],
    queryFn: () => apiFetch<{ data: UserProfile }>('/users/me/profile'),
  });
  const { data: settingsRes } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ data: UserSettings }>('/users/me/settings'),
  });
  const { data: plansRes } = useQuery({
    queryKey: ['macro-plans'],
    queryFn: () => apiFetch<{ data: MacroPlan[] }>('/macro-plan'),
  });

  const profile = profileRes?.data;
  const imperial = settingsRes?.data?.preferredUnits === 'IMPERIAL';
  const activePlan = plansRes?.data?.find((p) => p.isActive);
  const goal = activePlan?.goal ?? profile?.goal ?? null;

  const bodySummary = profile
    ? [heightLabel(profile.heightCm, imperial), ageOf(profile) != null ? `${ageOf(profile)} yrs` : null, profile.sex ? SEX_LABELS[profile.sex] : null]
        .filter(Boolean)
        .join(' · ')
    : '';

  const weight = profile?.weightKg
    ? imperial
      ? `${kgToLbs(profile.weightKg)} lb`
      : `${Math.round(profile.weightKg * 10) / 10} kg`
    : null;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">Profile</h1>
          <p className="truncate text-sm text-gray-600 dark:text-gray-300">{user?.email}</p>
        </div>
        <Link
          href="/profile/settings"
          aria-label="Settings"
          data-tutorial="profile-settings-link"
          className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800"
        >
          <Settings className="h-6 w-6" aria-hidden />
        </Link>
      </div>

      {isLoading || !profile ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : (
        <RowGroup title="About you" tutorialKey="profile-about">
          <Row label="Body details" value={bodySummary || 'Add height, age and sex'} onClick={() => setSheet('body')} />
          <Row
            label="Activity level"
            value={profile.activityLevel ? shortActivity(profile.activityLevel) : 'Not set'}
            onClick={() => setSheet('activity')}
          />
          <Row label="Goal" value={goal ? GOAL_LABELS[goal] : 'Not set'} href="/plans" note={activePlan ? 'From your active plan' : 'Set it in Plans'} />
          <div className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-2">
            <div className="min-w-0">
              <p className="text-[15px] text-gray-900 dark:text-gray-100">Weight</p>
              <p className="text-xs text-gray-600 dark:text-gray-300">{weight ?? 'No weigh-ins yet'} · latest measurement</p>
            </div>
            <button
              type="button"
              onClick={() => openTrack({ view: 'weight' })}
              className="min-h-[44px] shrink-0 rounded-full px-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
            >
              Log weight
            </button>
          </div>
        </RowGroup>
      )}

      <button
        type="button"
        onClick={logout}
        className="min-h-[48px] w-full rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-700/60 dark:bg-gray-900/80 text-[15px] font-semibold text-red-600 hover:bg-gray-50 dark:text-red-400 dark:hover:bg-gray-800/70"
      >
        Sign out
      </button>

      {profile && (
        <>
          <Sheet open={sheet === 'body'} onClose={() => setSheet(null)} label="Body details" header={<SheetTitle>Body details</SheetTitle>}>
            <div>
              <BodyDetailsForm key={profile.heightCm + ':' + profile.age + ':' + profile.birthDate} profile={profile} imperial={imperial} onSaved={() => setSheet(null)} />
            </div>
          </Sheet>
          <Sheet open={sheet === 'activity'} onClose={() => setSheet(null)} label="Activity level" header={<SheetTitle>Activity level</SheetTitle>}>
            <ActivityPicker current={profile.activityLevel ?? null} onDone={() => setSheet(null)} />
          </Sheet>
        </>
      )}
    </div>
  );
}

function shortActivity(level: ActivityLevel): string {
  return ACTIVITY_LABELS[level].replace(/\s*\(.*\)$/, '');
}

function ActivityPicker({ current, onDone }: { current: ActivityLevel | null; onDone: () => void }) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (activityLevel: ActivityLevel) =>
      apiFetch('/users/me/profile', { method: 'PUT', body: JSON.stringify({ activityLevel }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      onDone();
    },
  });

  return (
    <div className="pb-2">
      <div role="radiogroup" aria-label="Activity level" className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-700/60 dark:bg-gray-900/80 dark:divide-gray-700/60">
        {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((level) => {
          const selected = (save.isPending ? save.variables : current) === level;
          const detail = ACTIVITY_LABELS[level].match(/\((.*)\)$/)?.[1];
          return (
            <button
              key={level}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={save.isPending}
              onClick={() => save.mutate(level)}
              className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-800/70"
            >
              <span className="min-w-0">
                <span className="block text-[15px] text-gray-900 dark:text-gray-100">{shortActivity(level)}</span>
                {detail && <span className="block text-xs text-gray-600 dark:text-gray-300">{detail}</span>}
              </span>
              {selected && <Check className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />}
            </button>
          );
        })}
      </div>
      {save.isError && <p className="mt-2 text-sm text-red-600">Could not save. Try again.</p>}
    </div>
  );
}
