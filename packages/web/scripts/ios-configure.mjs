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
const scannerPlugin = resolve(iosDir, 'App', 'MacroTrackerBarcodeScannerPlugin.swift');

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

// Always write the whole file from a known-good template. Earlier revisions
// tried to strip-and-reinsert with regex, which chewed through the rest of
// the file on re-runs (greedy brace matching ate the scene body + class
// close). Overwriting is safer AND makes the file trivially idempotent: the
// bytes are the same every run, so there's nothing to drift.
const SCENE_DELEGATE_TEMPLATE = `import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        ${QUICK_ACTION_MARKER} cold-launch
        NSLog("[MacroTrackr] scene willConnectTo — shortcutItem=\\(String(describing: connectionOptions.shortcutItem?.type))")
        if let shortcutItem = connectionOptions.shortcutItem,
           shortcutItem.type == "${QUICK_ACTION_SHORTCUT_TYPE}" {
            // @capacitor/preferences v8 uses UserDefaults(suiteName: "CapacitorStorage").
            // Writing to UserDefaults.standard was reading back as null on the JS side.
            if let suite = UserDefaults(suiteName: "CapacitorStorage") {
                suite.set("scan", forKey: "${QUICK_ACTION_PREF_KEY}")
                suite.synchronize()
            }
            NSLog("[MacroTrackr] cold-launch: wrote 'scan' to CapacitorStorage")
        }

        guard let _ = (scene as? UIWindowScene) else { return }
    }

    func sceneDidDisconnect(_ scene: UIScene) {
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
    }

    func sceneWillResignActive(_ scene: UIScene) {
    }

    func sceneWillEnterForeground(_ scene: UIScene) {
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
    }

    ${QUICK_ACTION_MARKER} warm-resume
    func windowScene(_ windowScene: UIWindowScene,
                     performActionFor shortcutItem: UIApplicationShortcutItem,
                     completionHandler: @escaping (Bool) -> Void) {
        NSLog("[MacroTrackr] windowScene performActionFor — type=\\(shortcutItem.type)")
        if shortcutItem.type == "${QUICK_ACTION_SHORTCUT_TYPE}" {
            // @capacitor/preferences v8 uses the "CapacitorStorage" suite, NOT
            // UserDefaults.standard with a _cap_ prefix. The earlier wiring
            // wrote to the wrong store and the JS pref read came back null.
            if let suite = UserDefaults(suiteName: "CapacitorStorage") {
                suite.set("scan", forKey: "${QUICK_ACTION_PREF_KEY}")
                suite.synchronize()
            }
            NSLog("[MacroTrackr] warm-resume: wrote 'scan' to CapacitorStorage")
        }
        completionHandler(true)
    }
}
`;

if (!existsSync(sceneDelegate)) {
  console.warn(`  ⚠️  SceneDelegate.swift NOT FOUND at ${sceneDelegate}`);
  console.warn(`      Writing fresh template with quick-action patches.`);
  writeFileSync(sceneDelegate, SCENE_DELEGATE_TEMPLATE);
  console.log(`  SceneDelegate.swift: created from template with quick-action handlers`);
  changed = true;
} else {
  const current = readFileSync(sceneDelegate, 'utf8');
  if (current !== SCENE_DELEGATE_TEMPLATE) {
    writeFileSync(sceneDelegate, SCENE_DELEGATE_TEMPLATE);
    console.log(`  SceneDelegate.swift: rewritten from template (quick-action handlers in place)`);
    changed = true;
  }
}

// --- Native barcode scanner plugin ------------------------------------------
// Ports openNutrition's OnScanPlugin pattern: a Capacitor plugin written in
// pure Swift using AVFoundation. Presents a fullscreen UIViewController with
// a camera preview and reticle, reads EAN/UPC codes via
// AVCaptureMetadataOutput, and resolves back to JS. No third-party pods, no
// MLKit (which was broken on iOS 26 with the Fig err=-12710 issue).
//
// The file is written on every cap:sync so edits here flow through, but
// adding it to the Xcode target's Compile Sources is a ONE-TIME manual step
// the first time around — pbxproj editing by hand is fragile and would
// break on a Capacitor project regeneration. The instructions after the
// write tell the user what to do.
const BARCODE_PLUGIN_SOURCE = `import AVFoundation
import Capacitor
import UIKit

// MacroTracker native barcode scanner. Ported from openNutrition's
// OnScanPlugin — pure AVFoundation, no MLKit, no third-party pods. Exposed
// to JS as the Capacitor plugin "NativeBarcodeScanner" with methods:
//
//   scan({ formats?: string[] }) ->
//       { barcodes: [{ rawValue, displayValue, format }] }
//   isSupported() -> { supported: bool }
//
// Cancellation rejects with "scan canceled" — JS matches /cancel/i to treat
// that as a no-op rather than an error popup.
@objc(MacroTrackerBarcodeScannerPlugin)
public class MacroTrackerBarcodeScannerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MacroTrackerBarcodeScannerPlugin"
    public let jsName = "NativeBarcodeScanner"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "scan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
    ]

    static let foodFormats = ["EAN_13", "EAN_8", "UPC_A", "UPC_E"]

    // Strong reference to the scanner's dedicated UIWindow. Presenting a
    // view controller from the Capacitor bridge VC left the WKWebView's
    // BottomNav visible on this device (two UIScreen instances were
    // showing up in logs, suggesting Capacitor's bridge wasn't in the key
    // window). An overlay UIWindow at .alert+100 level sits above
    // EVERYTHING — the webview, every CSS layer, the status bar — with no
    // ambiguity.
    private var scannerWindow: UIWindow?

    @objc func isSupported(_ call: CAPPluginCall) {
        call.resolve(["supported": AVCaptureDevice.default(for: .video) != nil])
    }

    @objc func scan(_ call: CAPPluginCall) {
        let asked = (call.getArray("formats") as? [String] ?? [])
            .filter { Self.foodFormats.contains($0) }
        let formats = Set(asked.isEmpty ? Self.foodFormats : asked)
        let open = { [weak self] in
            DispatchQueue.main.async {
                guard let self = self else {
                    call.reject("plugin released")
                    return
                }
                // Pick the active foreground scene. Falls back to any
                // window scene if nothing is in the foreground state —
                // shouldn't happen when the user just tapped our button,
                // but belt-and-suspenders.
                let scene = UIApplication.shared.connectedScenes
                    .compactMap({ $0 as? UIWindowScene })
                    .first { $0.activationState == .foregroundActive }
                    ?? UIApplication.shared.connectedScenes
                        .compactMap({ $0 as? UIWindowScene })
                        .first
                guard let windowScene = scene else {
                    call.reject("camera not available")
                    return
                }
                let vc = MacroTrackerScanViewController(formats: formats) { [weak self] value, format, error in
                    // Tear down the overlay window — releasing it releases
                    // the VC which releases the capture session.
                    self?.scannerWindow?.isHidden = true
                    self?.scannerWindow?.rootViewController = nil
                    self?.scannerWindow = nil
                    if let value = value {
                        call.resolve([
                            "barcodes": [[
                                "rawValue": value,
                                "displayValue": value,
                                "format": format ?? "UNKNOWN",
                            ]],
                        ])
                    } else {
                        call.reject(error ?? "scan canceled")
                    }
                }
                let window = UIWindow(windowScene: windowScene)
                window.rootViewController = vc
                window.windowLevel = UIWindow.Level.alert + 100
                window.makeKeyAndVisible()
                self.scannerWindow = window
            }
        }
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            open()
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { granted in
                if granted { open() } else { call.reject("camera permission denied") }
            }
        default:
            call.reject("camera permission denied")
        }
    }
}

final class MacroTrackerScanViewController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    private let formats: Set<String>
    private var answer: ((String?, String?, String?) -> Void)?
    private let session = AVCaptureSession()
    private let queue = DispatchQueue(label: "macrotracker.scan")
    private var previewLayer: AVCaptureVideoPreviewLayer?
    private let aim = CAShapeLayer()
    private let shade = CAShapeLayer()
    private var failure: String?

    init(formats: Set<String>, answer: @escaping (String?, String?, String?) -> Void) {
        self.formats = formats
        self.answer = answer
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("not from a storyboard") }

    override var prefersStatusBarHidden: Bool { false }
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        // Belt-and-suspenders: force the view to the window's full bounds
        // so no safe-area insets from the presenter can shrink us.
        if let window = view.window ?? UIApplication.shared.connectedScenes
            .compactMap({ $0 as? UIWindowScene })
            .flatMap({ $0.windows })
            .first(where: { $0.isKeyWindow }) {
            view.frame = window.bounds
        }
        edgesForExtendedLayout = .all
        extendedLayoutIncludesOpaqueBars = true

        guard let camera = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back) ?? AVCaptureDevice.default(for: .video),
              let input = try? AVCaptureDeviceInput(device: camera), session.canAddInput(input)
        else {
            failure = "camera not available"
            return
        }
        session.beginConfiguration()
        session.sessionPreset = .hd1280x720
        session.addInput(input)
        let output = AVCaptureMetadataOutput()
        guard session.canAddOutput(output) else {
            session.commitConfiguration()
            failure = "camera not available"
            return
        }
        session.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: .main)
        var types: [AVMetadataObject.ObjectType] = []
        // UPC-A arrives as EAN-13 with a leading zero on iOS.
        if formats.contains("EAN_13") || formats.contains("UPC_A") { types.append(.ean13) }
        if formats.contains("EAN_8") { types.append(.ean8) }
        if formats.contains("UPC_E") { types.append(.upce) }
        output.metadataObjectTypes = types.filter { output.availableMetadataObjectTypes.contains($0) }
        session.commitConfiguration()
        // Lock autofocus to near range — food barcodes are usually close up.
        if (try? camera.lockForConfiguration()) != nil {
            if camera.isAutoFocusRangeRestrictionSupported { camera.autoFocusRangeRestriction = .near }
            camera.unlockForConfiguration()
        }

        let layer = AVCaptureVideoPreviewLayer(session: session)
        layer.videoGravity = .resizeAspectFill
        view.layer.addSublayer(layer)
        previewLayer = layer

        shade.fillRule = .evenOdd
        shade.fillColor = UIColor.black.withAlphaComponent(0.6).cgColor
        view.layer.addSublayer(shade)
        aim.fillColor = UIColor.clear.cgColor
        // Emerald-500 — matches the app's primary accent color.
        aim.strokeColor = UIColor(red: 16.0 / 255.0, green: 185.0 / 255.0, blue: 129.0 / 255.0, alpha: 1).cgColor
        aim.lineWidth = 3
        view.layer.addSublayer(aim)

        let close = UIButton(type: .system)
        close.setTitle("✕", for: .normal)
        close.setTitleColor(.white, for: .normal)
        close.titleLabel?.font = .systemFont(ofSize: 24)
        close.accessibilityLabel = NSLocalizedString("Cancel", comment: "")
        close.addTarget(self, action: #selector(cancel), for: .touchUpInside)
        close.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(close)
        NSLayoutConstraint.activate([
            close.widthAnchor.constraint(equalToConstant: 48),
            close.heightAnchor.constraint(equalToConstant: 48),
            close.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 8),
            close.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 8),
        ])
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        let b = view.bounds
        previewLayer?.frame = b
        let w = min(b.width, b.height) * 0.82
        let h = w * 0.56
        let window = CGRect(x: (b.width - w) / 2, y: (b.height - h) / 2, width: w, height: h)
        let round = UIBezierPath(roundedRect: window, cornerRadius: 18)
        let outside = UIBezierPath(rect: b)
        outside.append(round)
        shade.frame = b
        shade.path = outside.cgPath
        aim.frame = b
        aim.path = round.cgPath
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        queue.async { [session] in if !session.isRunning { session.startRunning() } }
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if let failure = failure { done(nil, nil, failure) }
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        queue.async { [session] in if session.isRunning { session.stopRunning() } }
    }

    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
        for case let code as AVMetadataMachineReadableCodeObject in objects {
            guard var value = code.stringValue, !value.isEmpty else { continue }
            var format: String
            switch code.type {
            case .ean8: format = "EAN_8"
            case .upce: format = "UPC_E"
            default:
                format = "EAN_13"
                if value.count == 13, value.hasPrefix("0"), formats.contains("UPC_A") {
                    value.removeFirst()
                    format = "UPC_A"
                } else if !formats.contains("EAN_13") {
                    continue
                }
            }
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            done(value, format, nil)
            return
        }
    }

    @objc private func cancel() {
        done(nil, nil, nil)
    }

    private func done(_ value: String?, _ format: String?, _ error: String?) {
        guard let answer = answer else { return }
        self.answer = nil
        queue.async { [session] in if session.isRunning { session.stopRunning() } }
        // Fade the overlay window out — the plugin's callback tears down
        // the window, which releases this VC and the capture session.
        UIView.animate(withDuration: 0.2, animations: {
            self.view.window?.alpha = 0
        }) { _ in
            answer(value, format, error)
        }
    }
}
`;

if (existsSync(iosDir)) {
  const pluginExisted = existsSync(scannerPlugin);
  const pluginCurrent = pluginExisted ? readFileSync(scannerPlugin, 'utf8') : '';
  if (pluginCurrent !== BARCODE_PLUGIN_SOURCE) {
    writeFileSync(scannerPlugin, BARCODE_PLUGIN_SOURCE);
    console.log(
      pluginExisted
        ? `  MacroTrackerBarcodeScannerPlugin.swift: refreshed`
        : `  MacroTrackerBarcodeScannerPlugin.swift: created`,
    );
    changed = true;
  }

  // Check whether the pbxproj already references the plugin file. If not,
  // tell the user to add it in Xcode once. We DON'T try to auto-patch the
  // pbxproj because Capacitor projects can be regenerated and silently
  // corrupting it is worse than one-time instructions.
  if (existsSync(pbxproj)) {
    const proj = readFileSync(pbxproj, 'utf8');
    if (!proj.includes('MacroTrackerBarcodeScannerPlugin.swift')) {
      console.log('');
      console.log('  ⚠️  ONE-TIME SETUP NEEDED:');
      console.log('     In Xcode, drag MacroTrackerBarcodeScannerPlugin.swift');
      console.log('     from Finder (ios/App/App/) into the "App" group in the');
      console.log('     Project navigator. Check "Copy items if needed" is OFF,');
      console.log('     and ensure the "App" target is checked. Then rebuild.');
      console.log('     After that, future cap:sync runs will update the file');
      console.log('     in place without needing any Xcode steps.');
      console.log('');
    }
  }
}

if (!changed) {
  console.log('  iOS project already configured — nothing to do.');
}
