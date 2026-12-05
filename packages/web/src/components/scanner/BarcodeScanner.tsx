'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ScanBarcode, X, Flashlight, FlashlightOff } from 'lucide-react';
import { Button } from '@/components/ui/Button';

interface BarcodeScannerProps {
  onScan: (barcode: string) => void;
  onError?: (error: string) => void;
  // When true, start the fullscreen camera immediately on mount rather than
  // showing the idle "Start camera" tile. Used when the user arrives from
  // the quick-action sheet (which routes to /scan?tab=barcode with intent
  // to scan right now).
  autoStart?: boolean;
}

// Full-screen barcode scanner UI modeled on the openNutrition reference the
// user sent: dark background, camera preview filling the viewport, a
// centered rounded-rect viewfinder reticle, close X top-left and a torch
// toggle at the bottom. Idle state is a tile with a "Start camera" button.
//
// We only use the html5-qrcode web path — iOS 26 broke MLKit's native
// scanner (Fig err=-12710) and the webview's getUserMedia works fine once
// the user grants permission. No manual barcode entry fallback; if the
// camera is blocked the user can switch tabs to Manual or AI Estimate.
export function BarcodeScanner({ onScan, onError, autoStart = false }: BarcodeScannerProps) {
  const html5QrCodeRef = useRef<any>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  // Portal mount — only enable after mount so SSR/static-export doesn't trip
  // on document. Needed because the /scan page lives inside the dashboard
  // layout's `<main class="max-w-lg px-4 pb-...">` wrapper whose parents
  // form a non-viewport containing block for `position: fixed`. Without a
  // portal the "fullscreen" overlay gets clipped to that wrapper.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  async function startScanning() {
    setPermissionDenied(false);
    setIsScanning(true);

    // Wait a tick so the #barcode-scanner element is in the DOM before
    // html5-qrcode tries to attach to it.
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
        {
          fps: 10,
          // Reticle is purely visual; html5-qrcode's qrbox scales its own
          // sampling window to match. Match the visible reticle's aspect.
          qrbox: { width: 280, height: 180 },
        },
        (decodedText) => {
          onScan(decodedText);
          void stopScanning();
        },
        () => {
          // Per-frame scan miss — ignore, this fires constantly.
        },
      );

      // Probe for torch capability on the resolved track. Not all cameras
      // support torch (front cameras, desktops), so we hide the button if
      // the capability isn't exposed.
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
      } catch {
        // Scanner may already be stopped — ignore.
      }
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
    } catch {
      // Device said no — leave the state alone.
    }
  }

  // Tear down on unmount so switching tabs or leaving the page releases
  // the camera stream. Without this the green camera dot stays on.
  useEffect(() => {
    return () => {
      void stopScanning();
    };
  }, []);

  // Auto-open the camera when the user lands here from the quick-action
  // sheet. We defer by a tick so the idle UI never flashes.
  useEffect(() => {
    if (autoStart) {
      void startScanning();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  if (isScanning && mounted) {
    return createPortal(
      <div
        className="fixed inset-0 z-[9998] bg-black"
        style={{ transform: 'translateZ(0)' }}
      >
        {/* html5-qrcode injects a <video> here with its own inline styles
            (width:100%, height:auto) which letterboxes on phone screens.
            Force it to cover the full overlay with object-fit:cover. */}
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

        {/* Rectangular reticle overlay — pure visual guide. Pointer-events
            off so taps fall through to any underlying video controls. */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-[180px] w-[280px] rounded-2xl border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
        </div>

        {/* Close button — top-left, with a safe-area inset so it clears
            the Dynamic Island on newer iPhones. */}
        <button
          type="button"
          aria-label="Close scanner"
          onClick={() => void stopScanning()}
          className="absolute left-4 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm active:scale-95"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 1rem)' }}
        >
          <X className="h-5 w-5" />
        </button>

        {/* Torch toggle — bottom-center, only if the device supports it. */}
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

  // Idle state — the user taps Start Camera to open the fullscreen scanner.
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
