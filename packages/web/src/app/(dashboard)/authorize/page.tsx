'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Bot } from 'lucide-react';
import type { TokenScopes } from '@macrotracker/shared';
import { scopesEmpty } from '@macrotracker/shared';
import { apiFetch } from '@/lib/api-client';
import { useAuth } from '@/providers/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AreaLevels } from '@/components/settings/AiAssistants';

// The consent screen of an AI assistant's connector sign-in (docs/MCP.md).
// The API's /oauth/authorize checked the assistant and sent the browser
// here; approving gives the assistant a token for what's ticked, revocable
// in Settings → AI assistants.

interface PendingRequest {
  clientName: string;
  clientHost: string | null;
  redirectHost: string;
  redirectIsLocal: boolean;
  scopes: TokenScopes;
  offline: boolean;
}

const LENGTHS = [
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
  { value: null, label: 'Until I disconnect' },
] as const;

export default function AuthorizePage() {
  const { user } = useAuth();
  const [id, setId] = useState<string | null>(null);
  const [req, setReq] = useState<PendingRequest | null>(null);
  const [error, setError] = useState('');
  const [scopes, setScopes] = useState<TokenScopes | null>(null);
  const [days, setDays] = useState<number | null>(90);
  const [busy, setBusy] = useState<'approve' | 'deny' | null>(null);

  useEffect(() => {
    const requestId = new URLSearchParams(window.location.search).get('request');
    setId(requestId);
    if (!requestId) {
      setError('This page is opened by an AI assistant when you connect MacroTrackr. Start from the assistant.');
      return;
    }
    apiFetch<{ data: PendingRequest }>(`/oauth/requests/${encodeURIComponent(requestId)}`)
      .then((r) => {
        setReq(r.data);
        setScopes(r.data.scopes);
      })
      .catch((e: Error) => setError(e.message || 'This sign-in request is no longer valid. Start again from your assistant.'));
  }, []);

  async function answer(approve: boolean) {
    if (!id) return;
    setBusy(approve ? 'approve' : 'deny');
    setError('');
    try {
      const r = await apiFetch<{ data: { redirect: string } }>('/oauth/consent', {
        method: 'POST',
        body: JSON.stringify({ request: id, approve, scopes, connectionDays: days }),
      });
      window.location.assign(r.data.redirect);
    } catch (e) {
      setError((e as Error).message || 'Something went wrong. Start again from your assistant.');
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-4 py-4">
      <Card className="space-y-5 p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
            <Bot className="h-6 w-6" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100">
              {req ? `Connect ${req.clientName}` : 'Connect an AI assistant'}
            </h1>
            {user && <p className="truncate text-sm text-gray-500 dark:text-gray-400">as {user.email}</p>}
          </div>
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-500">
            {error}
          </p>
        )}

        {req && scopes && (
          <>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              <strong>{req.clientName}</strong>
              {req.clientHost ? ` (${req.clientHost})` : ''} wants to use your MacroTrackr data. Choose what it may see and
              change. You can disconnect it any time in Settings → AI assistants.
            </p>

            {req.redirectIsLocal && (
              <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                This connects a program on this computer ({req.redirectHost}), such as Claude Code. Only continue if you started it.
              </p>
            )}

            <AreaLevels value={scopes} onChange={setScopes} />

            <div>
              <p className="text-sm font-medium text-gray-700 dark:text-gray-200">Stay connected for</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {LENGTHS.map((l) => (
                  <button
                    key={l.label}
                    type="button"
                    aria-pressed={days === l.value}
                    onClick={() => setDays(l.value)}
                    className={`min-h-[40px] rounded-lg border px-3 text-sm ${
                      days === l.value
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'border-gray-300 text-gray-700 dark:border-gray-600 dark:text-gray-300'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

            <p className="text-xs text-gray-500 dark:text-gray-400">You&apos;ll be sent back to {req.redirectHost}.</p>

            <div className="flex gap-2">
              <Button
                className="flex-1"
                size="lg"
                onClick={() => answer(true)}
                isLoading={busy === 'approve'}
                disabled={busy != null || scopesEmpty(scopes)}
              >
                Allow
              </Button>
              <Button variant="outline" size="lg" onClick={() => answer(false)} isLoading={busy === 'deny'} disabled={busy != null}>
                Deny
              </Button>
            </div>
          </>
        )}

        {!req && !error && <div className="h-40 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-800" />}
      </Card>
    </div>
  );
}
