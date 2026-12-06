'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { useAuth } from '@/providers/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { startRegistration } from '@simplewebauthn/browser';
import { usePasskeysSupported } from '@/lib/passkeys';
import { Trash2 } from 'lucide-react';

// ─── Security Tab ──────────────────────────────────────────────

export function SecurityTab() {
  return (
    <div className="space-y-6">
      <PasskeySection />
      <ChangePasswordCard />
    </div>
  );
}

/** Passkeys are managed in a browser; the iOS app can't use them (see lib/passkeys). */
function PasskeySection() {
  return usePasskeysSupported() ? <PasskeyCard /> : null;
}

interface PasskeyInfo {
  id: string;
  friendlyName: string | null;
  deviceType: string | null;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

function PasskeyCard() {
  const queryClient = useQueryClient();
  const [friendlyName, setFriendlyName] = useState('');
  const [registering, setRegistering] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const { data: passkeysData, isLoading } = useQuery({
    queryKey: ['passkeys'],
    queryFn: () => apiFetch<{ data: PasskeyInfo[] }>('/auth/passkey/list'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/auth/passkey/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['passkeys'] }),
  });

  async function handleRegister() {
    setError('');
    setSuccess('');
    setRegistering(true);
    try {
      const optionsRes = await apiFetch<{ data: any }>('/auth/passkey/register/options', {
        method: 'POST',
      });
      const regResponse = await startRegistration({ optionsJSON: optionsRes.data });
      await apiFetch('/auth/passkey/register/verify', {
        method: 'POST',
        body: JSON.stringify({
          response: regResponse,
          friendlyName: friendlyName.trim() || undefined,
        }),
      });

      setSuccess('Passkey registered successfully!');
      setFriendlyName('');
      queryClient.invalidateQueries({ queryKey: ['passkeys'] });
    } catch (err: any) {
      if (err.name === 'NotAllowedError') {
        setError('Passkey registration was cancelled');
      } else {
        setError(err.message || 'Failed to register passkey');
      }
    } finally {
      setRegistering(false);
    }
  }

  const passkeys = passkeysData?.data ?? [];

  return (
    <Card className="space-y-4">
      <div>
        <h3 className="font-semibold">Passkeys</h3>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          Sign in without a password using Face ID, Touch ID, or a security key.
        </p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-4"><Spinner /></div>
      ) : passkeys.length > 0 ? (
        <div className="space-y-2">
          {passkeys.map((pk) => (
            <div key={pk.id} className="flex items-center justify-between rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">
                  {pk.friendlyName || 'Passkey'}
                  {pk.deviceType && (
                    <span className="ml-1 text-xs text-gray-600 dark:text-gray-300">({pk.deviceType})</span>
                  )}
                </p>
                <p className="text-xs text-gray-600 dark:text-gray-300">
                  Added {new Date(pk.createdAt).toLocaleDateString()}
                  {pk.lastUsedAt && ` · Last used ${new Date(pk.lastUsedAt).toLocaleDateString()}`}
                </p>
              </div>
              <button
                onClick={() => deleteMutation.mutate(pk.id)}
                disabled={deleteMutation.isPending}
                className="ml-1 flex h-11 w-11 shrink-0 items-center justify-center text-gray-600 hover:text-red-500 dark:text-gray-300 transition-colors"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-gray-600 dark:text-gray-300">No passkeys registered yet.</p>
      )}

      <div className="flex gap-2">
        <Input
          placeholder="Passkey name (optional)"
          value={friendlyName}
          onChange={(e) => setFriendlyName(e.target.value)}
          className="flex-1"
        />
        <Button
          onClick={handleRegister}
          isLoading={registering}
          className="min-h-[44px] whitespace-nowrap"
        >
          Add Passkey
        </Button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {success && <p className="text-sm text-emerald-600">{success}</p>}
    </Card>
  );
}

function ChangePasswordCard() {
  const { user } = useAuth();

  // Only show for LOCAL auth users
  if (user?.authProvider !== 'LOCAL') return null;

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const mutation = useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) =>
      apiFetch('/auth/change-password', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      setSuccess('Password changed successfully!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setError('');
    },
    onError: (err: any) => {
      setError(err.message || 'Failed to change password');
      setSuccess('');
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    mutation.mutate({ currentPassword, newPassword });
  }

  return (
    <Card className="space-y-4">
      <div>
        <h3 className="font-semibold">Change Password</h3>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          Update your account password.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <Input
          label="Current Password"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          required
        />
        <Input
          label="New Password"
          type="password"
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          required
        />
        <Input
          label="Confirm New Password"
          type="password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
        />
        <Button type="submit" isLoading={mutation.isPending} className="w-full">
          Change Password
        </Button>
      </form>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {success && <p className="text-sm text-emerald-600">{success}</p>}
    </Card>
  );
}

