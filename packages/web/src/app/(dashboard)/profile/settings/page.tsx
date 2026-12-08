'use client';

import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UserSettings } from '@macrotracker/shared';
import {
  Activity,
  BookOpen,
  Bot,
  Download,
  GraduationCap,
  MessageSquare,
  Moon,
  Ruler,
  Server,
  Shield,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { useHealthKit } from '@/hooks/useHealthKit';
import { useAppServerHost } from '@/lib/server';
import { Sheet } from '@/components/ui/Sheet';
import { Row, RowGroup } from '@/components/ui/RowGroup';
import { SecurityTab } from '@/components/settings/SecuritySettings';
import { AI_PROVIDERS, SettingsTab } from '@/components/settings/AppSettings';
import { ExportCard, FEEDBACK_URL, restartTutorial } from '@/components/settings/DataCards';
import { AppleHealthCard } from '@/components/health/AppleHealthCard';
import { AiAssistantsPanel } from '@/components/settings/AiAssistants';
import { BackLink, SwipeBack } from '@/components/layout/SwipeBack';

type Panel = 'security' | 'ai' | 'assistants' | 'units' | 'health' | 'mealie' | 'export';

const PANEL_TITLES: Record<Panel, string> = {
  security: 'Security',
  ai: 'AI provider and keys',
  assistants: 'AI assistants',
  units: 'Units and timezone',
  health: 'Apple Health',
  mealie: 'Mealie',
  export: 'Export',
};

const ICON = 'h-5 w-5';

export default function SettingsPage() {
  const { user, switchServer } = useAuth();
  const { isDark, toggle } = useTheme();
  const health = useHealthKit();
  const serverHost = useAppServerHost();
  const queryClient = useQueryClient();
  const [panel, setPanel] = useState<Panel | null>(null);

  // Current values on the rows, e.g. "Anthropic", "Imperial · Denver".
  const { data: settingsRes } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ data: UserSettings }>('/users/me/settings'),
  });
  const settings = settingsRes?.data;
  const providerName = AI_PROVIDERS.find((p) => p.value === settings?.aiProvider)?.label;
  const unitsValue = settings
    ? [
        settings.preferredUnits === 'IMPERIAL' ? 'Imperial' : 'Metric',
        settings.timezone ? settings.timezone.split('/').pop()!.replace(/_/g, ' ') : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : undefined;

  const darkMode = useMutation({
    mutationFn: (dark: boolean) => apiFetch('/users/me/settings', { method: 'PUT', body: JSON.stringify({ darkMode: dark }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['settings'] }),
  });

  function toggleDark() {
    const next = !isDark;
    toggle();
    darkMode.mutate(next);
  }

  function confirmSwitchServer() {
    if (window.confirm('Sign out and connect to a different server?')) void switchServer();
  }

  return (
    <SwipeBack to="/profile">
    <div className="space-y-6">
      <div>
        <BackLink href="/profile" label="Profile" />
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-300">Account, data and app preferences</p>
      </div>

      <RowGroup title="Account">
        <Row icon={<Shield className={ICON} />} label="Security" note="Password and sign-in methods" onClick={() => setPanel('security')} />
        <Row icon={<Sparkles className={ICON} />} label="AI provider and keys" value={providerName} onClick={() => setPanel('ai')} />
        <Row icon={<Bot className={ICON} />} label="AI assistants" note="Claude, ChatGPT and other MCP clients" onClick={() => setPanel('assistants')} />
        <Row icon={<Ruler className={ICON} />} label="Units and timezone" value={unitsValue} onClick={() => setPanel('units')} />
        <Row
          icon={<Moon className={ICON} />}
          label="Dark mode"
          trailing={<Switch checked={isDark} onChange={toggleDark} label="Dark mode" />}
        />
        {health.available && <Row icon={<Activity className={ICON} />} label="Apple Health" onClick={() => setPanel('health')} />}
        {serverHost && (
          <Row icon={<Server className={ICON} />} label="Server" value={serverHost} note="Use another server" onClick={confirmSwitchServer} />
        )}
      </RowGroup>

      <RowGroup title="Data" tutorialKey="settings-data">
        <Row icon={<BookOpen className={ICON} />} label="Mealie" note="Import recipes into meal plans" onClick={() => setPanel('mealie')} />
        <Row icon={<Download className={ICON} />} label="Export" note="Download your food log" onClick={() => setPanel('export')} />
        <Row icon={<GraduationCap className={ICON} />} label="App tutorial" note="Take the tour again" onClick={restartTutorial} />
        <ExternalRow href={FEEDBACK_URL} icon={<MessageSquare className={ICON} />} label="Send feedback" note="Report a bug or request a feature" />
      </RowGroup>

      {user?.isAdmin && (
        <RowGroup>
          <Row icon={<ShieldCheck className={ICON} />} label="Admin" href="/admin" />
        </RowGroup>
      )}

      <Sheet
        open={panel != null}
        onClose={() => setPanel(null)}
        label={panel ? PANEL_TITLES[panel] : 'Settings'}
        title={panel ? PANEL_TITLES[panel] : ''}
      >
        <div className="pb-2">
          {panel === 'security' && <SecurityTab />}
          {(panel === 'ai' || panel === 'units' || panel === 'mealie') && <SettingsTab section={panel} />}
          {panel === 'health' && <AppleHealthCard />}
          {panel === 'export' && <ExportCard />}
          {panel === 'assistants' && <AiAssistantsPanel />}
        </div>
      </Sheet>
    </div>
    </SwipeBack>
  );
}

function ExternalRow({ href, icon, label, note }: { href: string; icon: ReactNode; label: string; note: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-800/70"
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className="shrink-0 text-gray-600 dark:text-gray-300">{icon}</span>
        <span className="min-w-0">
          <span className="block text-[15px] text-gray-900 dark:text-gray-100">{label}</span>
          <span className="block truncate text-xs text-gray-600 dark:text-gray-300">{note}</span>
        </span>
      </span>
    </a>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className="flex h-11 shrink-0 items-center"
    >
      <span
        className={`relative inline-block h-[31px] w-[51px] rounded-full transition-colors ${checked ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-gray-600'}`}
      >
        <span
          className={`absolute left-0 top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-[22px]' : 'translate-x-[2px]'}`}
        />
      </span>
    </button>
  );
}
