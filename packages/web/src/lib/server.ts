import { useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { setAccessToken, setApiUrl, setRefreshToken } from './api-client';

// The iOS app's server. One App Store build serves every self-hosted
// server, so the app has none built in: the person picks theirs on first
// launch (/connect) and it's kept in Preferences (native storage, which
// outlives the web view's localStorage). On the web the API is the site's
// own, so there's nothing to pick.

const KEY = 'serverApiUrl';
/** What the person typed, for display (the API host can differ). */
const LABEL_KEY = 'serverLabel';

export const isNativeApp = () => Capacitor.isNativePlatform();

let current: string | null = null;
let label: string | null = null;

/** Loads the saved server into the API client. True when there is one (always on the web). */
export async function loadServer(): Promise<boolean> {
  if (!isNativeApp()) return true;
  if (current) return true;
  const { value } = await Preferences.get({ key: KEY });
  if (!value) return false;
  current = value;
  label = (await Preferences.get({ key: LABEL_KEY })).value;
  setApiUrl(value);
  return true;
}

export async function saveServer(apiUrl: string, typed: string): Promise<void> {
  await Preferences.set({ key: KEY, value: apiUrl });
  await Preferences.set({ key: LABEL_KEY, value: typed });
  current = apiUrl;
  label = typed;
  setApiUrl(apiUrl);
}

/** Signs out of this server and forgets it; the app goes back to the picker. */
export async function forgetServer(): Promise<void> {
  await Preferences.remove({ key: KEY });
  await Preferences.remove({ key: LABEL_KEY });
  current = null;
  label = null;
  setApiUrl(null);
  setAccessToken(null);
  setRefreshToken(null);
}

/** "macros.example.com" for display, or null. */
export function currentServerHost(): string | null {
  if (!current) return null;
  if (label) return label;
  try {
    return new URL(current).host;
  } catch {
    return current;
  }
}

const noSubscribe = () => () => {};

/** currentServerHost() in the iOS app, for rendering (null on the web and while prerendering). */
export function useAppServerHost(): string | null {
  return useSyncExternalStore(
    noSubscribe,
    () => (isNativeApp() ? currentServerHost() : null),
    () => null,
  );
}
