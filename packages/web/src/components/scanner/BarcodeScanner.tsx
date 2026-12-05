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
  onError?: (error: string) => void;
  // When true, start the scanner immediately on mount. Used when the user
  // arrives from the quick-action sheet with intent to scan right now.
  autoStart?: boolean;
}

// Barcode scanner tile. On a Capacitor-native build the native plugin
// (MacroTrackerBarcodeScannerPlugin.swift) takes over: it presents a
// fullscreen UIViewController with AVFoundation, so the camera actually
// fills the screen and the reticle sits over a live preview — not an
// html5-qrcode letterboxed video clipped inside the WKWebView.
//
// On web (desktop browsers, Next dev) the native plugin isn't registered,
// and we fall back to html5-qrcode in a portaled overlay.
export function BarcodeScanner({ onScan, onError, autoStart = false }: BarcodeScannerProps) {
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
      if (result?.code) {
        onScan(result.code);
      }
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

  // Auto-open on mount when the user arrived from the quick-action sheet.
  // Fires once; the `autoStart` prop is derived from the initial query
  // param and doesn't change.
  useEffect(() => {
    if (useNative && autoStart) {
      void startNative();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, useNative]);

  if (useNative) {
    return (
      <div className="space-y-3">
        <div className="rounded-2xl bg-gray-50 dark:bg-gray-800 p-6">
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-orange-600 shadow-lg">
              <ScanBarcode className="h-7 w-7 text-white" />
            </div>
            <Button onClick={() => void startNative()} className="min-w-[160px]" disabled={nativeBusy}>
              {nativeBusy ? 'Scanning…' : 'Start camera'}
            </Button>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Point the camera at a product barcode.
            </p>
          </div>
        </div>

        {permissionDenied && (
          <p className="text-sm text-red-600 dark:text-red-400">
            Camera access was denied. Enable camera permission in Settings → MacroTrackr, then try again.
          </p>
        )}
      </div>
    );
  }

  return <WebBarcodeScanner onScan={onScan} onError={onError} autoStart={autoStart} />;
}

// --- Web fallback -----------------------------------------------------------
// html5-qrcode + getUserMedia for desktop browsers and Next dev. Portaled
// to body so the fullscreen overlay escapes the dashboard layout's
// containing block.
function WebBarcodeScanner({ onScan, onError, autoStart = false }: BarcodeScannerProps) {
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

  useEffect(() => {
    if (autoStart) {
      void startScanning();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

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
          onClick={() => void stopScanning()}
          className="absolute left-4 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm active:scale-95"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 1rem)' }}
        >
          <X className="h-5 w-5" />
        </button>
        {torchSupported && (
          <button
            type="button"
            aria-label={torchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
            onClick={() => void toggleTorch()}
            className="absolute left-1/2 -translate-x-1/2 flex h-12 w-12 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm active:scale-95"
            style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 2rem)' }}
          >
            {torchOn ? <Flashlight className="h-5 w-5" /> : <FlashlightOff className="h-5 w-5" />}
          </button>
        )}
      </div>,
      document.body,
    );
  }

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-gray-50 dark:bg-gray-800 p-6">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-orange-600 shadow-lg">
            <ScanBarcode className="h-7 w-7 text-white" />
          </div>
          <Button onClick={() => void startScanning()} className="min-w-[160px]">
            Start camera
          </Button>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Point the camera at a product barcode.
          </p>
        </div>
      </div>

      {permissionDenied && (
        <p className="text-sm text-red-600 dark:text-red-400">
          Camera access was denied. Enable camera permission in Settings → MacroTrackr, then try again.
        </p>
      )}
    </div>
  );
}
