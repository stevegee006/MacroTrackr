'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, ScanBarcode, ScanLine } from 'lucide-react';

type ActionKey = 'search' | 'barcode' | 'label';

interface Action {
  key: ActionKey;
  label: string;
  Icon: typeof Search;
  // Tailwind gradient utility classes — the tile background is a two-stop
  // gradient per the openNutrition reference the user sent.
  gradient: string;
}

const ACTIONS: Action[] = [
  { key: 'search',  label: 'Search',  Icon: Search,      gradient: 'from-blue-500 to-blue-600' },
  { key: 'barcode', label: 'Scan',    Icon: ScanBarcode, gradient: 'from-orange-500 to-orange-600' },
  { key: 'label',   label: 'Label',   Icon: ScanLine,    gradient: 'from-purple-500 to-purple-600' },
];

interface QuickActionMenuProps {
  open: boolean;
  onClose: () => void;
  onPick: (tab: ActionKey) => void;
}

// Slide-up bottom sheet triggered by long-pressing the Home button in the
// bottom nav. Three tiles — Search / Scan / Label — each routes to the Scan
// page with the matching tab pre-selected. Styled to match the "Track"
// mockup the user referenced: rounded tiles, bold colored gradients, a drag
// handle at the top. Backdrop click or tap-outside closes it; so does Esc.
export function QuickActionMenu({ open, onClose, onPick }: QuickActionMenuProps) {
  // Portal mount — only enable after React has mounted (document is available)
  // so this still works under Next's static export without an SSR mismatch.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  // Temporary diagnostic so we can confirm whether the component is at
  // least receiving `open=true`. If this log never appears in the Safari
  // devtools when you long-press, the bottom nav isn't actually firing
  // onLongPress.
  useEffect(() => {
    // eslint-disable-next-line no-console
    console.log('[QuickActionMenu]', { open, mounted });
  }, [open, mounted]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    // Lock body scroll while sheet is open — otherwise a tap on a tile could
    // briefly scroll the page under the sheet before the handler runs.
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  // Portal to body — this is critical. BottomNav uses `transform:
  // translateZ(0)` (to isolate the GPU layer and stop the splash wordmark
  // from jiggling). A CSS transform creates a containing block for every
  // `position: fixed` descendant, so rendering the sheet inside the nav's
  // subtree makes it "fixed" to the nav's box instead of the viewport —
  // which parks it below the visible area. Mounting into document.body
  // sidesteps that entirely.
  //
  // We ALSO give our outer container its own `translateZ(0)` + a very high
  // z-index. iOS Safari promotes transformed elements to their own
  // compositor layer, which can paint above non-transformed siblings
  // regardless of z-index. The BottomNav is already a compositor layer,
  // so our sheet needs to match or it loses the race.
  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-end justify-center"
      style={{ transform: 'translateZ(0)' }}
      aria-modal="true"
      role="dialog"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close quick actions"
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Sheet */}
      <div
        className="relative w-full max-w-md rounded-t-3xl bg-white dark:bg-gray-900 shadow-2xl px-6 pt-3 pb-8 pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle */}
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-gray-300 dark:bg-gray-700" />

        <h2 className="mb-4 text-lg font-bold text-gray-900 dark:text-gray-100">
          Add Food
        </h2>

        <div className="grid grid-cols-3 gap-3">
          {ACTIONS.map(({ key, label, Icon, gradient }) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                onPick(key);
                onClose();
              }}
              className="flex flex-col items-center gap-2 rounded-2xl bg-gray-50 dark:bg-gray-800 p-4 transition-transform active:scale-95"
            >
              <span
                className={`flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br ${gradient} shadow-lg`}
              >
                <Icon className="h-7 w-7 text-white" />
              </span>
              <span className="text-xs font-medium text-gray-700 dark:text-gray-200">
                {label}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
