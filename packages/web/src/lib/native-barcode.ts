// JS wrapper around the native iOS barcode plugin
// (MacroTrackerBarcodeScannerPlugin.swift). On a Capacitor-native build the
// plugin presents a fullscreen UIViewController with AVFoundation; the user
// taps a code and we get back { code, format } or null if they cancel. On
// web — desktop browsers, Next dev — the plugin isn't registered so
// `isNativeScannerAvailable()` returns false and callers fall back to
// html5-qrcode's getUserMedia path.

import { Capacitor, registerPlugin } from '@capacitor/core';

interface NativeBarcodeScannerPlugin {
  scan(options: { formats?: string[] }): Promise<{
    barcodes: { rawValue: string; displayValue?: string; format: string }[];
  }>;
  isSupported(): Promise<{ supported: boolean }>;
}

const NativeBarcodeScanner =
  registerPlugin<NativeBarcodeScannerPlugin>('NativeBarcodeScanner');

export function isNativeScannerAvailable(): boolean {
  return (
    Capacitor.isNativePlatform() &&
    Capacitor.isPluginAvailable('NativeBarcodeScanner')
  );
}

const SUPPORTED_FORMATS = ['EAN_13', 'EAN_8', 'UPC_A', 'UPC_E'];

// Resolves with the first barcode read, or null if the user closed the
// scanner (either via the ✕ button or by swiping the modal away). Throws
// on genuine errors (camera unavailable, permission denied).
export async function scanBarcodeNative(): Promise<
  { code: string; format: string } | null
> {
  try {
    const result = await NativeBarcodeScanner.scan({ formats: SUPPORTED_FORMATS });
    const first = result.barcodes.find((b) => b.rawValue);
    return first ? { code: first.rawValue, format: first.format } : null;
  } catch (e: any) {
    const msg = String(e?.message ?? e ?? '');
    // The Swift side rejects with "scan canceled" when the user taps ✕.
    // That isn't an error worth surfacing — just return null.
    if (/cancel/i.test(msg)) return null;
    throw e;
  }
}
