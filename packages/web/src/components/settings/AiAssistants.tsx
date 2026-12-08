'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, KeyRound, Plug, Trash2 } from 'lucide-react';
import {
  TOKEN_AREAS,
  TOKEN_AREA_INFO,
  scopesEmpty,
  type TokenLevel,
  type TokenScopes,
} from '@macrotracker/shared';
import { apiFetch } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';

// Settings → AI assistants (docs/MCP.md): the MCP address, connecting Claude
// or ChatGPT as a custom connector, hand-made API tokens, and everything
// connected, each revocable.

export interface TokenSummary {
  id: string;
  name: string;
  kind: 'MANUAL' | 'OAUTH';
  scopes: TokenScopes;
  clientName: string | null;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

const LEVELS: { value: TokenLevel; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'view', label: 'See' },
  { value: 'change', label: 'Change' },
];

/** Off / See / Change for each area. */
export function AreaLevels({ value, onChange }: { value: TokenScopes; onChange: (v: TokenScopes) => void }) {
  return (
    <div className="space-y-3">
      {TOKEN_AREAS.map((area) => (
        <div key={area} className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[15px] font-medium text-gray-900 dark:text-gray-100">{TOKEN_AREA_INFO[area].label}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">{TOKEN_AREA_INFO[area].covers}</p>
          </div>
          <div role="radiogroup" aria-label={TOKEN_AREA_INFO[area].label} className="flex shrink-0 rounded-lg bg-gray-100 p-0.5 dark:bg-gray-800">
            {LEVELS.map((l) => {
              const on = value[area] === l.value;
              return (
                <button
                  key={l.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onChange({ ...value, [area]: l.value })}
                  className={`min-h-[36px] rounded-md px-2.5 text-sm font-medium ${
                    on ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-600 dark:text-white' : 'text-gray-500 dark:text-gray-400'
                  }`}
                >
                  {l.label}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** "Food: change · Body: see". */
export function describeScopes(s: TokenScopes) {
  return TOKEN_AREAS.filter((a) => s[a] !== 'off')
    .map((a) => `${TOKEN_AREA_INFO[a].label}: ${s[a] === 'view' ? 'see' : 'change'}`)
    .join(' · ');
}

function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 p-2 dark:border-gray-700 dark:bg-gray-800/60">
      <code className="min-w-0 flex-1 break-all text-xs text-gray-800 dark:text-gray-200">{value}</code>
      <button
        type="button"
        aria-label={`Copy ${label}`}
        onClick={async () => {
          await navigator.clipboard.writeText(value).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-gray-600 hover:bg-gray-200 dark:text-gray-300 dark:hover:bg-gray-700"
      >
        {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
      </button>
    </div>
  );
}

const ago = (iso: string | null) => {
  if (!iso) return 'never used';
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 2) return 'used just now';
  if (mins < 60) return `used ${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `used ${hours} h ago`;
  return `used ${Math.round(hours / 24)} days ago`;
};

const DEFAULT_NEW: TokenScopes = { food: 'change', body: 'view', plans: 'view' };
const EXPIRY = [
  { value: 90, label: '90 days' },
  { value: 365, label: '1 year' },
  { value: null, label: 'Never' },
] as const;

export function AiAssistantsPanel() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['api-tokens'],
    queryFn: () => apiFetch<{ data: TokenSummary[]; meta: { mcpUrl: string } }>('/api-tokens'),
  });
  // The MCP container sits behind the web domain (docs/MCP.md); the API says
  // where that is, since the iOS app's own address is capacitor://localhost.
  const url = data?.meta?.mcpUrl ?? '';
  const tokens = data?.data ?? [];

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('Claude Code');
  const [scopes, setScopes] = useState<TokenScopes>(DEFAULT_NEW);
  const [expiry, setExpiry] = useState<number | null>(90);
  const [made, setMade] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () =>
      apiFetch<{ data: TokenSummary & { token: string } }>('/api-tokens', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), scopes, expiresInDays: expiry }),
      }),
    onSuccess: (r) => {
      setMade(r.data.token);
      setCreating(false);
      void queryClient.invalidateQueries({ queryKey: ['api-tokens'] });
    },
  });

  const revoke = useMutation({
    mutationFn: (id: string) => apiFetch(`/api-tokens/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['api-tokens'] }),
  });

  function confirmRevoke(t: TokenSummary) {
    const what = t.kind === 'OAUTH' ? `Disconnect ${t.name}?` : `Revoke the token "${t.name}"?`;
    if (window.confirm(`${what} It stops working at once.`)) revoke.mutate(t.id);
  }

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <p className="text-sm text-gray-600 dark:text-gray-300">
          Let Claude, ChatGPT or another AI assistant read your food log, give you feedback and log for you. You choose what
          each one may see and change.
        </p>
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">MCP server address</p>
        {url ? (
          <CopyField value={url} label="MCP server address" />
        ) : (
          <div className="h-11 animate-pulse rounded-lg bg-gray-100 dark:bg-gray-800" />
        )}
      </section>

      <section className="space-y-2">
        <h3 className="flex items-center gap-2 text-[15px] font-semibold text-gray-900 dark:text-gray-100">
          <Plug className="h-4 w-4" aria-hidden /> Connect Claude or ChatGPT
        </h3>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-600 dark:text-gray-300">
          <li>
            <strong>Claude:</strong>{' '}
            <a className="text-emerald-600 underline dark:text-emerald-400" href="https://claude.ai/customize/connectors" target="_blank" rel="noopener noreferrer">
              Customize → Connectors
            </a>{' '}
            → Add custom connector. Name it MacroTrackr, paste the address, leave the OAuth fields empty.
          </li>
          <li>
            <strong>ChatGPT:</strong> Settings → Apps &amp; Connectors → Create (developer mode), paste the address, OAuth.
          </li>
          <li>Sign in to MacroTrackr when asked, and pick what it may see and change.</li>
        </ol>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Their servers connect to yours, so this address must be reachable from the internet over https.
        </p>
      </section>

      <section className="space-y-3">
        <h3 className="text-[15px] font-semibold text-gray-900 dark:text-gray-100">Connected and tokens</h3>
        {isLoading ? (
          <div className="h-16 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-800" />
        ) : tokens.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">Nothing connected yet.</p>
        ) : (
          <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-700">
            {tokens.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-3 py-2.5">
                <span className="shrink-0 text-gray-500 dark:text-gray-400">
                  {t.kind === 'OAUTH' ? <Plug className="h-4 w-4" aria-hidden /> : <KeyRound className="h-4 w-4" aria-hidden />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] text-gray-900 dark:text-gray-100">
                    {t.name}
                    <span className="ml-1.5 text-xs text-gray-500 dark:text-gray-400">{t.kind === 'OAUTH' ? 'connector' : 'token'}</span>
                  </p>
                  <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                    {describeScopes(t.scopes)} · {ago(t.lastUsedAt)}
                    {t.expiresAt ? ` · until ${new Date(t.expiresAt).toLocaleDateString()}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={t.kind === 'OAUTH' ? `Disconnect ${t.name}` : `Revoke ${t.name}`}
                  onClick={() => confirmRevoke(t)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {made ? (
        <section className="space-y-2 rounded-xl border-2 border-emerald-300 p-3 dark:border-emerald-700">
          <p className="text-[15px] font-semibold text-gray-900 dark:text-gray-100">Your new token</p>
          <p className="text-sm text-gray-600 dark:text-gray-300">Copy it now: it won&apos;t be shown again. Treat it like a password.</p>
          <CopyField value={made} label="token" />
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Claude Code</p>
          <CopyField
            value={`claude mcp add --transport http macrotrackr ${url} --header "Authorization: Bearer ${made}"`}
            label="Claude Code command"
          />
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Other clients: the address above with the header <code>Authorization: Bearer &lt;token&gt;</code>.
          </p>
          <Button variant="secondary" size="sm" onClick={() => setMade(null)}>
            Done
          </Button>
        </section>
      ) : creating ? (
        <section className="space-y-4 rounded-xl border border-gray-200 p-3 dark:border-gray-700">
          <label className="block">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-200">Name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-[15px] dark:border-gray-600 dark:bg-gray-800"
            />
          </label>
          <AreaLevels value={scopes} onChange={setScopes} />
          <div>
            <p className="text-sm font-medium text-gray-700 dark:text-gray-200">Expires</p>
            <div className="mt-1 flex gap-2">
              {EXPIRY.map((e) => (
                <button
                  key={e.label}
                  type="button"
                  aria-pressed={expiry === e.value}
                  onClick={() => setExpiry(e.value)}
                  className={`min-h-[40px] rounded-lg border px-3 text-sm ${
                    expiry === e.value
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'border-gray-300 text-gray-700 dark:border-gray-600 dark:text-gray-300'
                  }`}
                >
                  {e.label}
                </button>
              ))}
            </div>
          </div>
          {create.isError && <p role="alert" className="text-sm text-red-500">{(create.error as Error).message}</p>}
          <div className="flex gap-2">
            <Button onClick={() => create.mutate()} isLoading={create.isPending} disabled={!name.trim() || scopesEmpty(scopes)}>
              Create token
            </Button>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
          </div>
        </section>
      ) : (
        <section className="space-y-1">
          <Button variant="outline" onClick={() => setCreating(true)}>
            <KeyRound className="mr-2 h-4 w-4" aria-hidden /> New API token
          </Button>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            For Claude Code, Claude Desktop config files and other clients that take a header.
          </p>
        </section>
      )}
    </div>
  );
}
