#!/usr/bin/env node
// Source of truth for every native file we touch in the generated iOS project
// (`ios/` is not committed). Idempotent — safe to run after every `cap sync`.
//
// Changes applied:
// 1. Podfile platform + every IPHONEOS_DEPLOYMENT_TARGET in the pbxproj → IOS_MIN.
// 2. Info.plist: usage strings (camera, HealthKit), status bar style, export
//    compliance flag, home-screen quick action.
// 3. App.entitlements (HealthKit) + CODE_SIGN_ENTITLEMENTS in the pbxproj.
// 4. SceneDelegate.swift, MacroTrackerBarcodeScannerPlugin.swift and
//    Main.storyboard, written whole from templates.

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
  'MacroTrackr reads workout calories to show your daily activity next to your macros, and your weight, body fat and lean mass to chart your progress.';
const HEALTH_UPDATE_USAGE =
  'MacroTrackr writes your logged meals to Apple Health so your nutrition shows up alongside your other health data.';
// Originally 17.0 because MLKit's pods required it. MLKit is gone, so this
// could drop (Capacitor 8's floor is lower), but 17.0 is what shipped to
// TestFlight and nothing needs older devices — change only with a reason.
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
  {
    // Export compliance: the app only uses iOS-provided encryption (HTTPS,
    // passkeys), which is exempt. Declaring it here stops App Store Connect
    // asking the encryption question on every TestFlight upload.
    key: 'ITSAppUsesNonExemptEncryption',
    value: '<false/>',
  },
  {
    // The server picker accepts plain http:// for home-network servers
    // (192.168.x.x, *.local); internet servers must use HTTPS. Added only
    // when the key is missing: edit it by hand in Info.plist otherwise.
    key: 'NSAppTransportSecurity',
    value: `<dict>
		<key>NSAllowsLocalNetworking</key>
		<true/>
	</dict>`,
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
    // A key that exists with an older string value (e.g. reworded
    // permission text) is updated in place.
    const existing = new RegExp(`(<key>${key}</key>\\s*)<string>[^<]*</string>`);
    const match = plist.match(existing);
    if (match && value.startsWith('<string>') && !match[0].endsWith(value)) {
      plist = plist.replace(existing, `$1${value}`);
      console.log(`  Info.plist: ${key} updated`);
      changed = true;
      continue;
    }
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
// @capacitor/preferences stores keys in UserDefaults.standard as
// `CapacitorStorage.<key>` (see handoff sharp edge #60).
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
        if let shortcutItem = connectionOptions.shortcutItem,
           shortcutItem.type == "${QUICK_ACTION_SHORTCUT_TYPE}" {
            // @capacitor/preferences stores keys in UserDefaults.standard as "<group>.<key>".
            UserDefaults.standard.set("scan", forKey: "CapacitorStorage.${QUICK_ACTION_PREF_KEY}")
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
        if shortcutItem.type == "${QUICK_ACTION_SHORTCUT_TYPE}" {
            // @capacitor/preferences stores keys in UserDefaults.standard as "<group>.<key>".
            UserDefaults.standard.set("scan", forKey: "CapacitorStorage.${QUICK_ACTION_PREF_KEY}")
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
// The scan screen's close (bottom-left) and torch (bottom-right, when the
// camera has one) sit at the bottom, in reach of the thumb.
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

    @objc func isSupported(_ call: CAPPluginCall) {
        call.resolve(["supported": AVCaptureDevice.default(for: .video) != nil])
    }

    @objc func scan(_ call: CAPPluginCall) {
        let asked = (call.getArray("formats") as? [String] ?? [])
            .filter { Self.foodFormats.contains($0) }
        let formats = Set(asked.isEmpty ? Self.foodFormats : asked)
        let open = {
            DispatchQueue.main.async {
                guard let host = self.bridge?.viewController else {
                    call.reject("camera not available")
                    return
                }
                let screen = MacroTrackerScanViewController(formats: formats) { value, format, error in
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
                screen.modalPresentationStyle = .fullScreen
                host.present(screen, animated: true)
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
    private var camera: AVCaptureDevice?
    private let torch = UIButton(type: .system)
    // Emerald-500 — matches the app's primary accent color.
    private static let emerald = UIColor(red: 16.0 / 255.0, green: 185.0 / 255.0, blue: 129.0 / 255.0, alpha: 1)
    private let aim = CAShapeLayer()
    private let shade = CAShapeLayer()
    private var failure: String?

    init(formats: Set<String>, answer: @escaping (String?, String?, String?) -> Void) {
        self.formats = formats
        self.answer = answer
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("not from a storyboard") }

    // Prefer the multi-lens virtual camera: the plain wide lens on Pro iPhones
    // can't focus closer than ~20cm, which is where barcodes usually are.
    private static func backCamera() -> AVCaptureDevice? {
        let types: [AVCaptureDevice.DeviceType] = [.builtInTripleCamera, .builtInDualWideCamera, .builtInWideAngleCamera]
        for type in types {
            if let device = AVCaptureDevice.default(type, for: .video, position: .back) { return device }
        }
        return AVCaptureDevice.default(for: .video)
    }

    override var prefersStatusBarHidden: Bool { false }
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        guard let camera = Self.backCamera(),
              let input = try? AVCaptureDeviceInput(device: camera), session.canAddInput(input)
        else {
            failure = "camera not available"
            return
        }
        self.camera = camera
        session.beginConfiguration()
        session.sessionPreset = session.canSetSessionPreset(.hd1920x1080) ? .hd1920x1080 : .hd1280x720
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
        if (try? camera.lockForConfiguration()) != nil {
            if camera.isFocusModeSupported(.continuousAutoFocus) { camera.focusMode = .continuousAutoFocus }
            if camera.isFocusPointOfInterestSupported { camera.focusPointOfInterest = CGPoint(x: 0.5, y: 0.5) }
            if camera.isAutoFocusRangeRestrictionSupported { camera.autoFocusRangeRestriction = .near }
            // Virtual multi-lens cameras start on the ultra-wide (zoom 1.0). Zoom to
            // the wide lens for Camera-app framing; the system still switches to the
            // ultra-wide (macro) when the code is closer than the wide lens can focus.
            if let wide = camera.virtualDeviceSwitchOverVideoZoomFactors.first {
                camera.videoZoomFactor = CGFloat(truncating: wide)
            }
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
        aim.strokeColor = Self.emerald.cgColor
        aim.lineWidth = 3
        view.layer.addSublayer(aim)

        // Close and torch sit at the bottom, in reach of the thumb: close
        // bottom-left, torch bottom-right. 56pt round buttons on a dark disc
        // so they read over any camera image.
        let close = UIButton(type: .system)
        close.setImage(
            UIImage(systemName: "xmark", withConfiguration: UIImage.SymbolConfiguration(pointSize: 20, weight: .semibold)),
            for: .normal
        )
        close.tintColor = .white
        styleRoundButton(close)
        close.accessibilityLabel = NSLocalizedString("Cancel", comment: "")
        close.addTarget(self, action: #selector(cancel), for: .touchUpInside)
        close.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(close)
        NSLayoutConstraint.activate([
            close.widthAnchor.constraint(equalToConstant: 56),
            close.heightAnchor.constraint(equalToConstant: 56),
            close.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 24),
            close.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -24),
        ])

        // Torch toggle, bottom-right, mirroring the close button. Only shown
        // when the camera actually has a torch (front cameras / some iPads don't).
        if camera.hasTorch, camera.isTorchModeSupported(.on) {
            updateTorchButton(on: false)
            styleRoundButton(torch)
            torch.accessibilityLabel = NSLocalizedString("Torch", comment: "")
            torch.addTarget(self, action: #selector(toggleTorch), for: .touchUpInside)
            torch.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(torch)
            NSLayoutConstraint.activate([
                torch.widthAnchor.constraint(equalToConstant: 56),
                torch.heightAnchor.constraint(equalToConstant: 56),
                torch.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -24),
                torch.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -24),
            ])
        }
    }

    private func styleRoundButton(_ button: UIButton) {
        button.backgroundColor = UIColor.black.withAlphaComponent(0.55)
        button.layer.cornerRadius = 28
        button.clipsToBounds = true
    }

    @objc private func toggleTorch() {
        setTorch(on: camera?.torchMode != .on)
    }

    private func setTorch(on: Bool) {
        guard let camera = camera, camera.hasTorch,
              (try? camera.lockForConfiguration()) != nil
        else { return }
        camera.torchMode = on ? .on : .off
        camera.unlockForConfiguration()
        updateTorchButton(on: on)
    }

    private func updateTorchButton(on: Bool) {
        let config = UIImage.SymbolConfiguration(pointSize: 22, weight: .regular)
        let name = on ? "flashlight.on.fill" : "flashlight.off.fill"
        torch.setImage(UIImage(systemName: name, withConfiguration: config), for: .normal)
        torch.tintColor = on ? Self.emerald : .white
        torch.accessibilityValue = on ? "on" : "off"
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
        if camera?.torchMode == .on { setTorch(on: false) }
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
        if camera?.torchMode == .on { setTorch(on: false) }
        queue.async { [session] in if session.isRunning { session.stopRunning() } }
        dismiss(animated: true) { answer(value, format, error) }
    }
}

// Capacitor 8 only auto-registers plugins that ship as npm packages. A
// plugin compiled into the App target must be registered by hand, which
// is what openNutrition's MainViewController does. Main.storyboard is
// patched by ios-configure.mjs to use this class as the root controller.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(MacroTrackerBarcodeScannerPlugin())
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

  // Point the storyboard's root controller at MainViewController so the
  // plugin gets registered. Capacitor's template uses the stock
  // CAPBridgeViewController from the Capacitor module.
  const storyboard = resolve(iosDir, 'App', 'Base.lproj', 'Main.storyboard');
  if (existsSync(storyboard)) {
    const sb = readFileSync(storyboard, 'utf8');
    const patched = sb.replace(
      /customClass="CAPBridgeViewController" customModule="Capacitor"/,
      'customClass="MainViewController" customModule="App" customModuleProvider="target"',
    );
    if (patched !== sb) {
      writeFileSync(storyboard, patched);
      console.log('  Main.storyboard: root controller set to MainViewController');
      changed = true;
    } else if (!sb.includes('customClass="MainViewController"')) {
      console.warn('  ⚠️  Main.storyboard: CAPBridgeViewController not found — native scanner will not register.');
    }
  } else {
    console.warn(`  ⚠️  ${storyboard} not found — native scanner will not register.`);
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
