// Shared look for screens inside the Track sheet (Quick add, Label, AI,
// Manual) so they match the Track home: 48px rounded-2xl fields, semibold
// labels, a 56px emerald primary button and bordered tiles.

export const TRACK_FIELD =
  'h-12 w-full rounded-2xl border border-gray-300 bg-white px-3 text-base text-gray-900 outline-none placeholder:text-gray-400 focus:border-emerald-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder:text-gray-500';

/** Label without a colour, for macro labels that bring their own. */
export const TRACK_LABEL_BASE = 'mb-1.5 block text-sm font-semibold';
export const TRACK_LABEL = `${TRACK_LABEL_BASE} text-gray-600 dark:text-gray-300`;

export const TRACK_PRIMARY =
  'flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-lg font-bold text-gray-950 transition-transform active:scale-[0.98] disabled:opacity-50';

export const TRACK_TILE =
  'flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-gray-200 bg-white text-sm font-semibold text-gray-900 transition-transform active:scale-95 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100';

export const TRACK_SUBTITLE = 'mt-1 text-sm text-gray-500 dark:text-gray-400';

export const TRACK_ERROR = 'text-sm text-red-500';

/** Same colours as the Quick add macro labels. */
export const MACRO_LABEL_COLOR = {
  protein: 'text-red-500',
  carbs: 'text-orange-500',
  fat: 'text-blue-500',
} as const;
