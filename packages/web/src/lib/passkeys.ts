import { useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { browserSupportsWebAuthn } from '@simplewebauthn/browser';

/**
 * Passkeys work in browsers, not in the iOS app: a web view may only use
 * passkeys for domains the app itself lists (Associated Domains), and a
 * self-hosted server is never one of them. The app signs in with a
 * password instead, which Apple Passwords and 1Password fill.
 */
export function passkeysSupported(): boolean {
  return typeof window !== 'undefined' && !Capacitor.isNativePlatform() && browserSupportsWebAuthn();
}

const noSubscribe = () => () => {};

/** passkeysSupported() for rendering; assumes yes while prerendering. */
export function usePasskeysSupported(): boolean {
  return useSyncExternalStore(noSubscribe, passkeysSupported, () => true);
}
