import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.geehive.macrotrackr',
  appName: 'MacroTrackr',
  // `NEXT_MOBILE=1 pnpm build` writes a static export to `out/`
  webDir: 'out',
  backgroundColor: '#030712',
  ios: {
    allowsLinkPreview: false,
    // 'never' lets the webview extend under the status bar and home indicator.
    // The app's own CSS (pt-safe-6 on main, pb-safe on BottomNav, viewportFit
    // 'cover' in metadata) already handles the safe-area insets properly, so
    // we want the dark #030712 background visible edge-to-edge rather than
    // iOS's native white view peeking around the webview. 'always' was
    // leaving ~30px white strips at both ends of every screen.
    contentInset: 'never',
  },
  // No server here: one App Store build talks to every self-hosted server,
  // picked on first launch (lib/server.ts). The app keeps Capacitor's
  // default origin, capacitor://localhost, which every MacroTrackr API
  // accepts (api/src/config/cors.ts).
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      // We hide the native SplashScreen manually from AppSplash.tsx as soon
      // as React mounts, so our HTML ignite animation can actually be seen
      // instead of playing behind a static native cover.
      launchShowDuration: 3000, // upper bound; AppSplash dismisses sooner
      launchAutoHide: false,
      launchFadeOutDuration: 200,
      backgroundColor: '#030712',
      showSpinner: false,
    },
  },
};

export default config;
