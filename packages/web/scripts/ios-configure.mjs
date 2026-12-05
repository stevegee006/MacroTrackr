#!/usr/bin/env node
// Patches the generated iOS project so our native dependencies (MLKit) work.
// Idempotent — safe to run after every `cap sync`.
//
// Changes applied:
// 1. Bump the Podfile's iOS platform target to IOS_MIN so GoogleMLKit can
//    resolve. Capacitor's default is 14.0 which is too low for MLKit >= 6.
// 2. Bump every IPHONEOS_DEPLOYMENT_TARGET in the Xcode pbxproj so the app
//    target matches the Podfile (Xcode would otherwise warn and fail to link).
// 3. Add NSCameraUsageDescription to Info.plist so the barcode scanner is
//    allowed to open the camera. Without this iOS silently blocks the request.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const iosDir = resolve(__dirname, '..', 'ios', 'App');
const podfile = resolve(iosDir, 'Podfile');
const infoPlist = resolve(iosDir, 'App', 'Info.plist');
const pbxproj = resolve(iosDir, 'App.xcodeproj', 'project.pbxproj');
const entitlements = resolve(iosDir, 'App', 'App.entitlements');
const appDelegate = resolve(iosDir, 'App', 'AppDelegate.swift');
const sceneDelegate = resolve(iosDir, 'App', 'SceneDelegate.swift');

const CAMERA_USAGE = 'MacroTrackr uses the camera to scan food barcodes.';
const HEALTH_SHARE_USAGE =
  'MacroTrackr reads workout calories to show your daily activity next to your macros.';
const HEALTH_UPDATE_USAGE =
  'MacroTrackr writes your logged meals to Apple Health so your nutrition shows up alongside your other health data.';
// GoogleMLKit 7.x / 8.x transitive deps (MLKit* frameworks) advertise deployment
// targets that CocoaPods reports as too high even when the online podspecs
// claim 15.5. 17.0 is the empirical floor that gets pod install to succeed.
const IOS_MIN = '17.0';

let changed = false;

// --- Podfile -----------------------------------------------------------------
if (existsSync(podfile)) {
  const before = readFileSync(podfile, 'utf8');
  let after = before.replace(
    /platform :ios, '[\d.]+'/,
    `platform :ios, '${IOS_MIN}'`,
  );
  // If the Podfile doesn't have a platform line at all, add one at the top.
  if (!/platform :ios,/.test(after)) {
    after = `platform :ios, '${IOS_MIN}'\n` + after;
  }
  if (after !== before) {
    writeFileSync(podfile, after);
    console.log(`  Podfile: platform :ios set to ${IOS_MIN}`);
    changed = true;
  }
} else {
  console.warn(`  [skip] ${podfile} does not exist — did you run \`cap add ios\`?`);
}

// --- Xcode project (pbxproj) -------------------------------------------------
// Every build config in the pbxproj has an IPHONEOS_DEPLOYMENT_TARGET key.
// Bulk-replace them to IOS_MIN so Xcode and CocoaPods agree.
if (existsSync(pbxproj)) {
  const before = readFileSync(pbxproj, 'utf8');
  const after = before.replace(
    /IPHONEOS_DEPLOYMENT_TARGET = [\d.]+;/g,
    `IPHONEOS_DEPLOYMENT_TARGET = ${IOS_MIN};`,
  );
  if (after !== before) {
    writeFileSync(pbxproj, after);
    console.log(`  pbxproj: IPHONEOS_DEPLOYMENT_TARGET bumped to ${IOS_MIN}`);
    changed = true;
  }
} else {
  console.warn(`  [skip] ${pbxproj} does not exist — did you run \`cap add ios\`?`);
}

// --- Info.plist --------------------------------------------------------------
// Entries we want to add if missing. Order matters only aesthetically.
const plistAdditions = [
  {
    key: 'NSCameraUsageDescription',
    value: `<string>${CAMERA_USAGE}</string>`,
  },
  {
    key: 'NSHealthShareUsageDescription',
    value: `<string>${HEALTH_SHARE_USAGE}</string>`,
  },
  {
    key: 'NSHealthUpdateUsageDescription',
    value: `<string>${HEALTH_UPDATE_USAGE}</string>`,
  },
  {
    // Status bar text/icons should be white because the app's dark background
    // extends under the status bar (contentInset: 'never' in capacitor.config).
    key: 'UIStatusBarStyle',
    value: '<string>UIStatusBarStyleLightContent</string>',
  },
  {
    // Let Info.plist drive the status bar, not each view controller.
    key: 'UIViewControllerBasedStatusBarAppearance',
    value: '<false/>',
  },
];

// Home-screen quick actions. iOS shows these when the user long-presses the
// app icon. The type string is read by AppDelegate.swift (patched below) to
// know which action was tapped. The icon type picks from iOS's built-in
// symbol set — CapturePhoto reads as a camera, which matches barcode scan.
const SHORTCUT_ITEMS_XML = `	<key>UIApplicationShortcutItems</key>
	<array>
		<dict>
			<key>UIApplicationShortcutItemType</key>
			<string>com.geehive.macrotrackr.scan</string>
			<key>UIApplicationShortcutItemTitle</key>
			<string>Scan Barcode</string>
			<key>UIApplicationShortcutItemSubtitle</key>
			<string>Quick food log</string>
			<key>UIApplicationShortcutItemIconType</key>
			<string>UIApplicationShortcutIconTypeCapturePhoto</string>
		</dict>
	</array>
`;

// Keys we want to ensure are NOT present. Earlier revisions of this script set
// UIUserInterfaceStyle = Dark to force the whole app dark, but that global
// appearance trait leaks into every native view controller the app presents —
// including @capacitor-mlkit/barcode-scanning's camera UI, where it hides the
// AVCaptureVideoPreviewLayer so the user sees only the scan reticle on a black
// background. The native container behind the WKWebView is already dark via
// backgroundColor: '#030712' in capacitor.config.ts, which is enough to avoid
// white flashes without forcing appearance on presented view controllers.
const plistRemovals = ['UIUserInterfaceStyle'];

if (existsSync(infoPlist)) {
  let plist = readFileSync(infoPlist, 'utf8');
  for (const { key, value } of plistAdditions) {
    if (!plist.includes(`<key>${key}</key>`)) {
      plist = plist.replace(
        /<\/dict>\s*<\/plist>\s*$/,
        `	<key>${key}</key>\n	${value}\n</dict>\n</plist>\n`,
      );
      console.log(`  Info.plist: ${key} added`);
      changed = true;
    }
  }
  for (const key of plistRemovals) {
    // Match the key tag plus the value tag that follows it (single-line like
    // <string>Dark</string> or self-closing like <true/>) and any surrounding
    // whitespace, so the file stays well-formed.
    const pattern = new RegExp(
      `[\\t ]*<key>${key}</key>\\s*<[^>]+>[^<]*</[^>]+>\\s*|[\\t ]*<key>${key}</key>\\s*<[^/>]+/>\\s*`,
      'g',
    );
    if (pattern.test(plist)) {
      plist = plist.replace(pattern, '');
      console.log(`  Info.plist: ${key} removed`);
      changed = true;
    }
  }
  // UIApplicationShortcutItems is an array, not a single key/value pair, so
  // it gets its own insertion block rather than going through plistAdditions.
  if (!plist.includes('<key>UIApplicationShortcutItems</key>')) {
    plist = plist.replace(
      /<\/dict>\s*<\/plist>\s*$/,
      `${SHORTCUT_ITEMS_XML}</dict>\n</plist>\n`,
    );
    console.log(`  Info.plist: UIApplicationShortcutItems added`);
    changed = true;
  }
  writeFileSync(infoPlist, plist);
} else {
  console.warn(`  [skip] ${infoPlist} does not exist — did you run \`cap add ios\`?`);
}

// --- App.entitlements --------------------------------------------------------
// HealthKit requires BOTH an entitlement in App.entitlements AND a
// CODE_SIGN_ENTITLEMENTS build setting pointing at it. Without the latter,
// Xcode ignores the entitlement file entirely and the HealthKit prompt
// never appears. We create the file if missing and ensure the pbxproj
// references it.
const ENTITLEMENT_FILE_CONTENTS = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>com.apple.developer.healthkit</key>
	<true/>
	<key>com.apple.developer.healthkit.access</key>
	<array/>
</dict>
</plist>
`;

if (existsSync(iosDir)) {
  if (!existsSync(entitlements)) {
    writeFileSync(entitlements, ENTITLEMENT_FILE_CONTENTS);
    console.log(`  App.entitlements: created with HealthKit entitlement`);
    changed = true;
  } else {
    let ent = readFileSync(entitlements, 'utf8');
    if (!ent.includes('com.apple.developer.healthkit')) {
      ent = ent.replace(
        /<\/dict>\s*<\/plist>\s*$/,
        `	<key>com.apple.developer.healthkit</key>\n	<true/>\n	<key>com.apple.developer.healthkit.access</key>\n	<array/>\n</dict>\n</plist>\n`,
      );
      writeFileSync(entitlements, ent);
      console.log(`  App.entitlements: HealthKit entitlement added`);
      changed = true;
    }
  }

  // Ensure CODE_SIGN_ENTITLEMENTS points at our file in every build config.
  // Capacitor's generated pbxproj doesn't set this by default, so Xcode
  // silently ignores App.entitlements until we add it.
  if (existsSync(pbxproj)) {
    let proj = readFileSync(pbxproj, 'utf8');
    const entitlementPath = 'App/App.entitlements';
    if (!proj.includes('CODE_SIGN_ENTITLEMENTS')) {
      // Inject CODE_SIGN_ENTITLEMENTS next to every CODE_SIGN_STYLE line.
      // Capacitor's pbxproj always has CODE_SIGN_STYLE in each build config,
      // so this reliably hits all of them (Debug + Release × App target).
      proj = proj.replace(
        /CODE_SIGN_STYLE = Automatic;/g,
        `CODE_SIGN_ENTITLEMENTS = ${entitlementPath};\n\t\t\t\tCODE_SIGN_STYLE = Automatic;`,
      );
      writeFileSync(pbxproj, proj);
      console.log(`  pbxproj: CODE_SIGN_ENTITLEMENTS set to ${entitlementPath}`);
      changed = true;
    }
  }
}

// --- SceneDelegate.swift: home-screen quick-action handler -------------------
// Capacitor 8 uses scene-based lifecycle (UIApplicationSceneManifest in
// Info.plist → UIWindowSceneDelegate). That means the AppDelegate's
// `application(_:performActionFor:)` is NEVER called on warm resume, and
// launchOptions[.shortcutItem] is empty on cold launch — the shortcut
// goes to the scene delegate instead. So we patch SceneDelegate.swift.
//
// Two paths to cover:
//   - Warm resume: `windowScene(_:performActionFor:completionHandler:)`
//   - Cold launch: inspect `connectionOptions.shortcutItem` in
//     `scene(_:willConnectTo:options:)`
//
// Both paths write "scan" to UserDefaults so @capacitor/preferences can
// read it on the next appStateChange tick on the JS side.
//
// We ALSO strip any previous AppDelegate patches — they did nothing in a
// scene-based app, and leaving dead Swift confuses future greps.
const QUICK_ACTION_MARKER = '// MacroTrackrQuickActions';
const QUICK_ACTION_SHORTCUT_TYPE = 'com.geehive.macrotrackr.scan';
// @capacitor/preferences prepends `_cap_` to every key it stores. Writing
// to `pendingQuickAction` in Swift means Preferences.get({key:
// 'pendingQuickAction'}) in JS looks for `_cap_pendingQuickAction` and
// finds nothing. Writing the same value to BOTH keys is defensive — works
// regardless of whether the plugin's config overrides the prefix.
const QUICK_ACTION_PREF_KEY = 'pendingQuickAction';

// Strip any older patches from AppDelegate.swift. Earlier revisions of this
// script wrote `performActionFor` + cold-launch branch there, but neither
// method is called when the app uses scenes. Leaving them in place is
// harmless at runtime but noisy in grep output.
if (existsSync(appDelegate)) {
  let swift = readFileSync(appDelegate, 'utf8');
  const before = swift;
  swift = swift.replace(
    /\n\s*\/\/ MacroTrackrQuickActions(?! cold-launch)[\s\S]*?completionHandler\(true\)\s*\}\s*/,
    '\n',
  );
  swift = swift.replace(
    /\n\s*\/\/ MacroTrackrQuickActions cold-launch branch[\s\S]*?\}\s*/,
    '\n',
  );
  if (swift !== before) {
    writeFileSync(appDelegate, swift);
    console.log(`  AppDelegate.swift: stripped stale quick-action patches`);
    changed = true;
  }
}

if (!existsSync(sceneDelegate)) {
  console.warn(`  ⚠️  SceneDelegate.swift NOT FOUND at ${sceneDelegate}`);
  console.warn(`      Capacitor 8 projects should have one. Home-screen shortcuts will NOT work.`);
  console.warn(`      Open Xcode, add "SceneDelegate.swift" to the App target, then rerun cap:sync.`);
} else {
  let swift = readFileSync(sceneDelegate, 'utf8');
  const before = swift;
  // Diagnose whether the Capacitor default scene(_:willConnectTo:options:)
  // method is present before patching. If it's not, we can't inject the
  // cold-launch branch and the warm-resume handler won't help for first
  // launches.
  if (!/func scene\(_ scene: UIScene,\s*willConnectTo session: UISceneSession,\s*options connectionOptions: UIScene\.ConnectionOptions\)/.test(swift)) {
    console.warn(`  ⚠️  SceneDelegate.swift missing willConnectTo method — cold launch branch will NOT inject.`);
    console.warn(`      File signature may differ from Capacitor's template. Share the file contents so we can adjust the regex.`);
  }

  // Self-healing: always strip previous patches before re-inserting. Keeps
  // re-runs idempotent and lets us fix mistakes by just editing this
  // script and re-running cap:sync.
  swift = swift.replace(
    /\n\s*\/\/ MacroTrackrQuickActions warm-resume[\s\S]*?completionHandler\(true\)\s*\}\s*/,
    '\n',
  );
  swift = swift.replace(
    /\n\s*\/\/ MacroTrackrQuickActions cold-launch[\s\S]*?\}\s*\}\s*/,
    '\n',
  );

  // Warm resume handler — inject before the LAST `}` (closes the
  // SceneDelegate class).
  const warmHandler = `
    ${QUICK_ACTION_MARKER} warm-resume
    func windowScene(_ windowScene: UIWindowScene,
                     performActionFor shortcutItem: UIApplicationShortcutItem,
                     completionHandler: @escaping (Bool) -> Void) {
        if shortcutItem.type == "${QUICK_ACTION_SHORTCUT_TYPE}" {
            UserDefaults.standard.set("scan", forKey: "_cap_${QUICK_ACTION_PREF_KEY}")
            UserDefaults.standard.set("scan", forKey: "${QUICK_ACTION_PREF_KEY}")
        }
        completionHandler(true)
    }
`;
  const lastBrace = swift.lastIndexOf('}');
  if (lastBrace !== -1) {
    swift = swift.slice(0, lastBrace) + warmHandler + swift.slice(lastBrace);
  }

  // Cold launch — iOS passes the selected shortcut on
  // UISceneConnectionOptions.shortcutItem. Inject near the top of
  // scene(_:willConnectTo:options:).
  swift = swift.replace(
    /(func scene\(_ scene: UIScene,\s*willConnectTo session: UISceneSession,\s*options connectionOptions: UIScene\.ConnectionOptions\)\s*\{)/,
    `$1
        ${QUICK_ACTION_MARKER} cold-launch
        if let shortcutItem = connectionOptions.shortcutItem,
           shortcutItem.type == "${QUICK_ACTION_SHORTCUT_TYPE}" {
            UserDefaults.standard.set("scan", forKey: "_cap_${QUICK_ACTION_PREF_KEY}")
            UserDefaults.standard.set("scan", forKey: "${QUICK_ACTION_PREF_KEY}")
        }`,
  );

  if (swift !== before) {
    writeFileSync(sceneDelegate, swift);
    console.log(`  SceneDelegate.swift: quick-action handlers refreshed`);
    changed = true;
  } else {
    console.warn(`  ⚠️  SceneDelegate.swift present but no changes applied — regex likely did not match. Share the file contents.`);
  }
}

if (!changed) {
  console.log('  iOS project already configured — nothing to do.');
}
