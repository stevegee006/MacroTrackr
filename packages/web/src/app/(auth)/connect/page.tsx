'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/providers/AuthProvider';
import { discoverServer } from '@/lib/server-address';
import { isNativeApp, saveServer } from '@/lib/server';

/**
 * iOS app, first launch (or "Use another server"): which MacroTrackr server
 * to use. The app has none built in, so one App Store build works with any
 * self-hosted server. The web has nothing to pick and goes to sign-in.
 */
export default function ConnectPage() {
  const router = useRouter();
  const { serverConnected } = useAuth();
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isNativeApp()) router.replace('/login');
  }, [router]);

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const apiUrl = await discoverServer(address, (url, init) => fetch(url, init));
      // Shown in Settings as typed, minus the scheme and trailing slash.
      await saveServer(apiUrl, address.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, ''));
      serverConnected();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not connect.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-8">
      <div className="mb-6 text-center">
        <img src="/logo.svg" alt="" className="mx-auto mb-1 h-24" />
        <h1 className="text-2xl font-bold">Connect to your server</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
          MacroTrackr runs on your own server. Enter the address you open it at in a browser.
        </p>
      </div>

      <form onSubmit={connect} className="space-y-4" noValidate>
        <Input
          label="Server address"
          type="url"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="macros.example.com"
          required
        />
        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
        <Button type="submit" isLoading={busy} disabled={!address.trim()} className="w-full">
          Connect
        </Button>
      </form>

      <p className="mt-4 text-center text-xs text-gray-500 dark:text-gray-400">
        At home on Wi-Fi, an address like 192.168.1.20:3000 works too.
      </p>
    </Card>
  );
}
