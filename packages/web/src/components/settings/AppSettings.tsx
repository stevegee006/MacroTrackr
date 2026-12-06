'use client';

import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { TimezoneCombobox } from '@/components/ui/TimezoneCombobox';
import { getBrowserTimezone, formatTimezoneLabel } from '@/lib/timezones';
import type { UserSettings, AiProvider } from '@macrotracker/shared';
import { HelpCircle, ExternalLink } from 'lucide-react';

// ─── Settings Tab ──────────────────────────────────────────────

export const AI_PROVIDERS: { value: AiProvider; label: string }[] = [
  { value: 'OPENAI', label: 'OpenAI' },
  { value: 'ANTHROPIC', label: 'Anthropic' },
  { value: 'GEMINI', label: 'Google Gemini' },
];

const AI_KEY_LINKS: { provider: string; url: string; label: string }[] = [
  { provider: 'OpenAI', url: 'https://platform.openai.com/api-keys', label: 'Get OpenAI API key' },
  { provider: 'Anthropic', url: 'https://console.anthropic.com/settings/keys', label: 'Get Anthropic API key' },
  { provider: 'Google Gemini', url: 'https://aistudio.google.com/apikey', label: 'Get Gemini API key' },
];

function AiProviderInfoPopover() {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="-my-2 flex h-11 w-11 items-center justify-center text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-gray-100 transition-colors"
        aria-label="How to get API keys"
      >
        <HelpCircle className="h-4 w-4" />
      </button>
      {open && (
        <>
          {/* Backdrop */}
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          {/* Popover */}
          <div className="absolute left-0 top-8 z-50 w-72 rounded-lg border border-gray-200 bg-white p-3 shadow-lg dark:border-gray-700 dark:bg-gray-800">
            <p className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">
              AI features require your own API key (BYOAI). Get one from your preferred provider:
            </p>
            <div className="space-y-1.5">
              {AI_KEY_LINKS.map(({ provider, url, label }) => (
                <a
                  key={provider}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-gray-700 transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  {label}
                </a>
              ))}
            </div>
            <p className="mt-2 text-xs text-gray-600 dark:text-gray-300">
              Keys are encrypted with AES-256-GCM and stored securely on the server.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

/** One part of Settings, opened from its row on /profile/settings. */
export type SettingsSection = 'ai' | 'units' | 'mealie';

export function SettingsTab({ section }: { section: SettingsSection }) {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ data: UserSettings }>('/users/me/settings'),
  });

  const [aiProvider, setAiProvider] = useState<AiProvider>('OPENAI');
  const [openaiKey, setOpenaiKey] = useState('');
  const [anthropicKey, setAnthropicKey] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const [preferredUnits, setPreferredUnits] = useState('METRIC');
  const [timezone, setTimezone] = useState<string | null>(null);
  const [location, setLocation] = useState('');
  const [mealieUrl, setMealieUrl] = useState('');
  const [mealieApiKey, setMealieApiKey] = useState('');
  const [tzAutoDetected, setTzAutoDetected] = useState(false);

  useEffect(() => {
    if (data?.data) {
      setPreferredUnits(data.data.preferredUnits);
      setTimezone(data.data.timezone);
      setLocation(data.data.location ?? '');
      setAiProvider(data.data.aiProvider ?? 'OPENAI');
    }
  }, [data]);

  // Auto-detect timezone on first load if not set
  useEffect(() => {
    if (data?.data && data.data.timezone === null && !tzAutoDetected) {
      const detected = getBrowserTimezone();
      setTimezone(detected);
      setTzAutoDetected(true);
      mutation.mutate({ timezone: detected });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, tzAutoDetected]);

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch('/users/me/settings', { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
  });

  function handleSaveAiKey(provider: AiProvider, key: string) {
    if (!key.trim()) return;
    const keyMap: Record<AiProvider, string> = {
      OPENAI: 'openaiApiKey',
      ANTHROPIC: 'anthropicApiKey',
      GEMINI: 'geminiApiKey',
    };
    mutation.mutate({ [keyMap[provider]]: key.trim() });
    if (provider === 'OPENAI') setOpenaiKey('');
    if (provider === 'ANTHROPIC') setAnthropicKey('');
    if (provider === 'GEMINI') setGeminiKey('');
  }

  function handleSwitchProvider(provider: AiProvider) {
    setAiProvider(provider);
    mutation.mutate({ aiProvider: provider });
  }

  function handleSaveUnits(unit: 'METRIC' | 'IMPERIAL') {
    setPreferredUnits(unit);
    mutation.mutate({ preferredUnits: unit });
  }

  const mealieMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch('/users/me/settings', { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      setMealieApiKey('');
    },
  });

  function handleSaveMealie(e: React.FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = {};
    if (mealieUrl.trim()) body.mealieUrl = mealieUrl.trim();
    if (mealieApiKey.trim()) body.mealieApiKey = mealieApiKey.trim();
    if (Object.keys(body).length > 0) {
      mealieMutation.mutate(body);
    }
  }

  if (isLoading) {
    return <div className="flex justify-center py-12"><Spinner /></div>;
  }

  return (
    <div className="space-y-6">
      {section === 'ai' && (
      <Card className="space-y-4">
        <div className="flex items-center gap-1.5">
          <h2 className="font-semibold">AI Provider</h2>
          <AiProviderInfoPopover />
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          Choose your AI provider for macro plans, meal plans, and label scanning. Bring your own API key (BYOAI).
        </p>

        <div className="flex gap-1.5 flex-wrap">
          {AI_PROVIDERS.map(({ value, label }) => (
            <button
              key={value}
              onClick={() => handleSwitchProvider(value)}
              className={`min-h-[44px] rounded-full px-4 text-sm font-medium transition-colors ${
                aiProvider === value
                  ? 'bg-emerald-600 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          {/* OpenAI */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">OpenAI</span>
              {data?.data.hasOpenaiKey && <span className="text-xs text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-1.5 py-0.5 rounded">Configured</span>}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); handleSaveAiKey('OPENAI', openaiKey); }} className="flex gap-2">
              <Input
                placeholder={data?.data.hasOpenaiKey ? 'Enter new key to replace' : 'sk-...'}
                type="password"
                value={openaiKey}
                autoComplete="off"
                onChange={(e) => setOpenaiKey(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" className="min-h-[44px]" isLoading={mutation.isPending} disabled={!openaiKey.trim()}>
                Save
              </Button>
            </form>
          </div>

          {/* Anthropic */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">Anthropic</span>
              {data?.data.hasAnthropicKey && <span className="text-xs text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-1.5 py-0.5 rounded">Configured</span>}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); handleSaveAiKey('ANTHROPIC', anthropicKey); }} className="flex gap-2">
              <Input
                placeholder={data?.data.hasAnthropicKey ? 'Enter new key to replace' : 'sk-ant-...'}
                type="password"
                value={anthropicKey}
                autoComplete="off"
                onChange={(e) => setAnthropicKey(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" className="min-h-[44px]" isLoading={mutation.isPending} disabled={!anthropicKey.trim()}>
                Save
              </Button>
            </form>
          </div>

          {/* Gemini */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">Google Gemini</span>
              {data?.data.hasGeminiKey && <span className="text-xs text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-1.5 py-0.5 rounded">Configured</span>}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); handleSaveAiKey('GEMINI', geminiKey); }} className="flex gap-2">
              <Input
                placeholder={data?.data.hasGeminiKey ? 'Enter new key to replace' : 'AI...'}
                type="password"
                value={geminiKey}
                autoComplete="off"
                onChange={(e) => setGeminiKey(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" className="min-h-[44px]" isLoading={mutation.isPending} disabled={!geminiKey.trim()}>
                Save
              </Button>
            </form>
          </div>
        </div>
      </Card>
      )}

      {section === 'units' && (
      <>
      <Card className="space-y-4">
        <h2 className="font-semibold">Units</h2>
        <div className="flex gap-2" role="radiogroup" aria-label="Units">
          {(['METRIC', 'IMPERIAL'] as const).map((unit) => (
            <button
              key={unit}
              type="button"
              role="radio"
              aria-checked={preferredUnits === unit}
              onClick={() => handleSaveUnits(unit)}
              className={`min-h-[44px] rounded-full px-4 text-sm font-medium transition-colors ${
                preferredUnits === unit
                  ? 'bg-emerald-600 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700'
              }`}
            >
              {unit === 'METRIC' ? 'Metric (kg, cm)' : 'Imperial (lbs, in)'}
            </button>
          ))}
        </div>
        <p className="text-xs text-gray-600 dark:text-gray-300">Saved as soon as you pick one.</p>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-semibold">Timezone & Location</h2>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          Set your timezone for accurate date handling. Location is optional.
        </p>
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Timezone
            </label>
            <TimezoneCombobox value={timezone} onChange={setTimezone} />
            {timezone && (
              <p className="mt-1 text-xs text-gray-600 dark:text-gray-300">
                Current: {formatTimezoneLabel(timezone)}
              </p>
            )}
          </div>
          <Input
            label="Location"
            placeholder="e.g. New York, NY"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </div>
        <Button
          variant="outline"
          className="min-h-[44px]"
          onClick={() => {
            const body: Record<string, unknown> = {};
            if (timezone) body.timezone = timezone;
            body.location = location.trim() || null;
            mutation.mutate(body);
          }}
        >
          Save Timezone & Location
        </Button>
      </Card>
      </>
      )}

      {section === 'mealie' && (
      <Card className="space-y-4">
        <h2 className="font-semibold">Mealie Integration</h2>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          Connect your Mealie instance to import recipes into meal plans. Your API key is encrypted and stored securely.
        </p>
        {data?.data.hasMealieConfig ? (
          <p className="text-sm text-emerald-600">Mealie is configured.</p>
        ) : (
          <p className="text-sm text-gray-600 dark:text-gray-300">Not configured.</p>
        )}
        <form onSubmit={handleSaveMealie} className="space-y-3">
          <Input
            label="Mealie URL"
            placeholder="https://mealie.example.com"
            type="url"
            value={mealieUrl}
            onChange={(e) => setMealieUrl(e.target.value)}
          />
          <Input
            label="Mealie API Key"
            placeholder={data?.data.hasMealieConfig ? 'Enter new key to replace' : 'API key from Mealie'}
            type="password"
            value={mealieApiKey}
                autoComplete="off"
            onChange={(e) => setMealieApiKey(e.target.value)}
          />
          <Button
            type="submit"
            isLoading={mealieMutation.isPending}
            disabled={!mealieUrl.trim() && !mealieApiKey.trim()}
          >
            Save Mealie Config
          </Button>
        </form>
        {mealieMutation.isError && (
          <p className="text-sm text-red-600">
            {(mealieMutation.error as any)?.message || 'Failed to save Mealie configuration'}
          </p>
        )}
        {mealieMutation.isSuccess && (
          <p className="text-sm text-emerald-600">Mealie configuration saved!</p>
        )}
      </Card>

      )}

      {mutation.isSuccess && (
        <p className="text-sm text-emerald-600 text-center">Settings saved!</p>
      )}

    </div>
  );
}

