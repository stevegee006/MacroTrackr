'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ScanBarcode, X, Flashlight, FlashlightOff } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  isNativeScannerAvailable,
  scanBarcodeNative,
} from '@/lib/native-barcode';

interface BarcodeScannerProps {
  onScan: (barcode: string) => void;
  /** The user closed the camera without scanning (✕). */
  onCancel: () => void;
  onError?: (error: string) => void;
}

// Opens the camera as soon as it mounts; there is no idle "Start camera"
// page. It renders nothing while the camera is up (native) or renders the
// fullscreen overlay (web); the only visible fallback is the camera
// permission message with a retry button.
//
// Barcode scanner. On a Capacitor-native build the native plugin
// (MacroTrackerBarcodeScannerPlugin.swift) takes over: it presents a
// fullscreen UIViewController with AVFoundation, so the camera actually
// fills the screen and the reticle sits over a live preview — not an
// html5-qrcode letterboxed video clipped inside the WKWebView.
//
// On web (desktop browsers, Next dev) the native plugin isn't registered,
// and we fall back to html5-qrcode in a portaled overlay.
export function BarcodeScanner({ onScan, onCancel, onError }: BarcodeScannerProps) {
  const useNative = isNativeScannerAvailable();

  // --- Native path ----------------------------------------------------------
  // Just call the plugin. The native UI owns the screen; we only render the
  // idle tile here (for the "Start camera" button) and a transient message
  // while the modal is up.
  const [nativeBusy, setNativeBusy] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);

  async function startNative() {
    if (nativeBusy) return;
    setNativeBusy(true);
    setPermissionDenied(false);
    // Hide the HTML BottomNav while the native scanner is up. The native
    // overlay UIWindow should cover it but on some iOS 26 devices the
    // webview's composited layer still pokes through — belt-and-suspenders.
    document.body.classList.add('scanner-active');
    try {
      const result = await scanBarcodeNative();
      // null means the user tapped ✕ (scanBarcodeNative maps "scan canceled").
      if (result?.code) onScan(result.code);
      else onCancel();
    } catch (e: any) {
      const msg = String(e?.message ?? e ?? '');
      if (/permission/i.test(msg)) {
        setPermissionDenied(true);
      } else {
        onError?.(msg || 'Scan failed');
      }
    } finally {
      document.body.classList.remove('scanner-active');
      setNativeBusy(false);
    }
  }

  // Open the camera once on mount.
  useEffect(() => {
    if (useNative) void startNative();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useNative]);

  if (useNative) {
    return permissionDenied ? <PermissionDenied onRetry={() => void startNative()} onBack={onCancel} /> : null;
  }

  return <WebBarcodeScanner onScan={onScan} onCancel={onCancel} onError={onError} />;
}

function PermissionDenied({ onRetry, onBack }: { onRetry: () => void; onBack: () => void }) {
  return (
    <div className="space-y-3 rounded-2xl bg-gray-50 p-6 text-center dark:bg-gray-800">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-500 shadow-lg">
        <ScanBarcode className="h-7 w-7 text-white" />
      </div>
      <p className="text-sm text-red-600 dark:text-red-400">
        Camera access was denied. Enable camera permission in Settings → MacroTrackr, then try again.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[48px] rounded-2xl border border-gray-300 text-[15px] font-semibold text-gray-800 dark:border-gray-600 dark:text-gray-100"
        >
          Back
        </button>
        <Button onClick={onRetry} className="min-h-[48px]">
          Try again
        </Button>
      </div>
    </div>
  );
}

// --- Web fallback -----------------------------------------------------------
// html5-qrcode + getUserMedia for desktop browsers and Next dev. Portaled
// to body so the fullscreen overlay escapes the dashboard layout's
// containing block.
function WebBarcodeScanner({ onScan, onCancel, onError }: BarcodeScannerProps) {
  const html5QrCodeRef = useRef<any>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  async function startScanning() {
    setPermissionDenied(false);
    setIsScanning(true);
    await new Promise((r) => setTimeout(r, 0));

    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode');

      const scanner = new Html5Qrcode('barcode-scanner', {
        formatsToSupport: [
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
        ],
        verbose: false,
      });
      html5QrCodeRef.current = scanner;

      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 280, height: 180 } },
        (decodedText) => {
          onScan(decodedText);
          void stopScanning();
        },
        () => {},
      );

      try {
        const caps = (scanner as any).getRunningTrackCameraCapabilities?.();
        setTorchSupported(Boolean(caps?.torchFeature?.()?.isSupported?.()));
      } catch {
        setTorchSupported(false);
      }
    } catch (err: any) {
      setIsScanning(false);
      const msg = String(err?.message ?? err ?? '').toLowerCase();
      if (msg.includes('permission') || msg.includes('denied') || msg.includes('notallowed')) {
        setPermissionDenied(true);
      } else {
        onError?.(err?.message || 'Failed to start camera');
      }
    }
  }

  async function stopScanning() {
    if (html5QrCodeRef.current) {
      try {
        await html5QrCodeRef.current.stop();
        html5QrCodeRef.current.clear();
      } catch {}
      html5QrCodeRef.current = null;
    }
    setIsScanning(false);
    setTorchOn(false);
    setTorchSupported(false);
  }

  async function toggleTorch() {
    const scanner = html5QrCodeRef.current;
    if (!scanner) return;
    try {
      const caps = scanner.getRunningTrackCameraCapabilities?.();
      const torch = caps?.torchFeature?.();
      if (torch?.isSupported?.()) {
        const next = !torchOn;
        await torch.apply(next);
        setTorchOn(next);
      }
    } catch {}
  }

  useEffect(() => {
    return () => { void stopScanning(); };
  }, []);

  // Open the camera once on mount.
  useEffect(() => {
    void startScanning();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (isScanning && mounted) {
    return createPortal(
      <div className="fixed inset-0 z-[10001] bg-black" style={{ transform: 'translateZ(0)' }}>
        <style>{`
          #barcode-scanner { position: absolute; inset: 0; overflow: hidden; }
          #barcode-scanner, #barcode-scanner > * {
            width: 100% !important;
            height: 100% !important;
          }
          #barcode-scanner video {
            width: 100% !important;
            height: 100% !important;
            object-fit: cover !important;
          }
        `}</style>
        <div id="barcode-scanner" />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-[180px] w-[280px] rounded-2xl border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
        </div>
        <button
          type="button"
          aria-label="Close scanner"
          onClick={() => {
            void stopScanning();
            onCancel();
          }}
          // Close and torch sit at the bottom for one-handed use, like the native scanner.
          className="absolute left-6 flex h-14 w-14 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm active:scale-95"
          style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.5rem)' }}
        >
          <X className="h-6 w-6" aria-hidden />
        </button>
        {torchSupported && (
          <button
            type="button"
            aria-label={torchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
            onClick={() => void toggleTorch()}
            className="absolute right-6 flex h-14 w-14 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm active:scale-95"
            style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.5rem)' }}
          >
            {torchOn ? <Flashlight className="h-6 w-6" aria-hidden /> : <FlashlightOff className="h-6 w-6" aria-hidden />}
          </button>
        )}
      </div>,
      document.body,
    );
  }

  return permissionDenied ? <PermissionDenied onRetry={() => void startScanning()} onBack={onCancel} /> : null;
}
