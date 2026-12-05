// Native-app lifecycle handlers for two jobs that both live on the
// Capacitor App plugin's `appStateChange` event:
//
//   1. Home-screen quick-action pickup. The Swift AppDelegate writes
//      "scan" to UserDefaults under `pendingQuickAction` whenever the
//      user long-presses the app icon and taps the Scan Barcode item.
//      This lives in UserDefaults because the webview may not be ready
//      to receive events at the moment the shortcut fires (cold launch).
//      On every resume AND on initial mount, we read the key via
//      @capacitor/preferences, clear it, and route.
//
//   2. Blank-screen recovery. iOS kills the WKWebView's web-content
//      process when the app has been backgrounded long enough and
//      memory pressure climbs. On resume the native container still
//      exists but the webview is empty, so the user sees a blank screen
//      and has to force-quit. We work around this by reloading the
//      webview when the app resumes after a long enough absence —
//      30 minutes is the empirical sweet spot: short enough to catch
//      most kills, long enough that reloading isn't jarring during
//      normal app switching.
//
// Both are iOS-native-only; on web and Android the installer returns
// a no-op cleanup immediately.

import { Capacitor } from '@capacitor/core';

// Reload if the background duration exceeded this. iOS's actual kill
// threshold varies with device memory pressure but 30 min covers the
// common "I opened the app the next morning" scenario.
const STALE_BACKGROUND_MS = 30 * 60 * 1000;
const PENDING_ACTION_KEY = 'pendingQuickAction';

/**
 * Wire up the two handlers. Returns a cleanup that detaches the
 * Capacitor listener. On non-native platforms, returns a no-op.
 */
export function installAppLifecycleHandlers(
  onQuickAction: (path: string) => void,
): () => void {
  if (!Capacitor.isNativePlatform()) return () => {};

  let backgroundedAt: number | null = null;
  let detached = false;

  async function tryConsume(): Promise<boolean> {
    try {
      const { Preferences } = await import('@capacitor/preferences');
      const { value } = await Preferences.get({ key: PENDING_ACTION_KEY });
      // eslint-disable-next-line no-console
      console.log('[MacroTrackr] tryConsume: pendingQuickAction =', value);
      if (value === 'scan') {
        await Preferences.remove({ key: PENDING_ACTION_KEY });
        // eslint-disable-next-line no-console
        console.log('[MacroTrackr] routing to /scan');
        onQuickAction('/scan');
        return true;
      }
    } catch (e) {
      // eslint-disable-next-line no-console
      console.log('[MacroTrackr] tryConsume error:', e);
    }
    return false;
  }

  // Try several times after a trigger — `windowScene(_:performActionFor:)`
  // on the Swift side can fire AFTER JS's appStateChange event, so a single
  // immediate read races and misses. Retrying at 0/150/400/800ms covers the
  // common timing without waiting long enough to be noticeable.
  async function consumePendingQuickAction() {
    const delays = [0, 150, 400, 800];
    for (const delay of delays) {
      if (detached) return;
      if (delay > 0) await new Promise((r) => setTimeout(r, delay));
      if (await tryConsume()) return;
    }
  }

  // Cold-launch case: SceneDelegate wrote the key before React mounted.
  void consumePendingQuickAction();

  const listenerPromise = (async () => {
    const { App } = await import('@capacitor/app');
    return App.addListener('appStateChange', ({ isActive }) => {
      if (detached) return;
      if (isActive) {
        // Resuming from background.
        if (backgroundedAt !== null) {
          const away = Date.now() - backgroundedAt;
          if (away > STALE_BACKGROUND_MS) {
            // Likely webview process was killed — hard reload rather
            // than trying to detect blankness. window.location.reload()
            // kicks WKWebView to re-fetch the bundled static export, so
            // we land back at / and AuthProvider rehydrates from the
            // stored refresh token.
            window.location.reload();
            return;
          }
        }
        backgroundedAt = null;
        void consumePendingQuickAction();
      } else {
        backgroundedAt = Date.now();
      }
    });
  })();

  return () => {
    detached = true;
    void listenerPromise.then((l) => l.remove()).catch(() => {});
  };
}
