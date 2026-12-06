'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ChevronLeft, FileText, Pencil, Scale, ScanBarcode, Search, Sparkles, Zap } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { importExternalFood, type ExternalFood } from '@/lib/external-food';
import { useTrackLogger, type LogTarget } from '@/lib/use-track-logger';
import { Spinner } from '@/components/ui/Spinner';
import { SheetClose, useSheetEscape } from '@/components/ui/Sheet';
import { BarcodeScanner } from '@/components/scanner/BarcodeScanner';
import { LabelScanner } from '@/components/scanner/LabelScanner';
import { ManualFoodForm } from '@/components/food/ManualFoodForm';
import { AIFoodEstimateForm } from '@/components/food/AIFoodEstimateForm';
import { ContextChip, ContextPicker } from './ContextChip';
import { FoodRow } from './FoodRow';
import { ServingStep } from './ServingStep';
import { QuickAddForm } from './QuickAddForm';
import { TRACK_SUBTITLE } from './styles';
import { LogWeightForm } from './LogWeightForm';
import { StreakButton, StreakView } from './StreakView';
import {
  quickAddServing,
  servingCalories,
  type FoodItem,
  type FoodWithLastServing,
  type LastServing,
  type MealType,
} from '@macrotracker/shared';

export type TrackMethod = 'barcode' | 'label' | 'ai' | 'manual' | 'quick' | 'weight' | 'streak';
export type TrackStartView = 'home' | TrackMethod;

type View =
  | { name: 'home' }
  | { name: 'serving'; food: FoodItem; last: LastServing | null; from: 'home' | TrackMethod }
  | { name: TrackMethod };

const METHODS: { key: Exclude<TrackMethod, 'weight' | 'streak'>; label: string; Icon: typeof Search; color: string }[] = [
  { key: 'barcode', label: 'Scan', Icon: ScanBarcode, color: '#f97316' },
  { key: 'label', label: 'Label', Icon: FileText, color: '#a855f7' },
  { key: 'ai', label: 'AI', Icon: Sparkles, color: '#10b981' },
  { key: 'manual', label: 'Manual', Icon: Pencil, color: '#3b82f6' },
  { key: 'quick', label: 'Quick', Icon: Zap, color: '#f59e0b' },
];

type ListTab = 'recent' | 'frequent' | 'favorites';

function servingText(s: LastServing) {
  const g = Math.round(s.servingSizeG * s.servingQty * 10) / 10;
  return s.servingQty === 1 ? `${g}g` : `${s.servingQty} × ${Math.round(s.servingSizeG * 10) / 10}g`;
}

interface TrackContentProps {
  initialDate: string;
  initialMeal: MealType;
  initialView?: TrackStartView;
  /** Open straight on the serving step for this food (e.g. /scan?foodId=). */
  initialFoodId?: string | null;
  /** Same, for a food already loaded (Log on a recipe). */
  initialFood?: FoodItem | null;
  /** Focus the search box on open (desktop sheets). */
  autoFocusSearch?: boolean;
  /** Sheet only: the X button. */
  onClose?: () => void;
  /** Lay out header and body: the sheet puts the header in its drag zone. */
  children: (header: ReactNode, body: ReactNode) => ReactNode;
}

/**
 * Everything in the Track sheet: context chip, search, the five capture
 * methods, Recent/Frequent/Favorites with one-tap add, and the serving
 * step. Also rendered full-page by /scan.
 */
export function TrackContent({
  initialDate,
  initialMeal,
  initialView = 'home',
  initialFoodId,
  initialFood,
  autoFocusSearch = false,
  onClose,
  children,
}: TrackContentProps) {
  const [date, setDate] = useState(initialDate);
  const [meal, setMeal] = useState<MealType>(initialMeal);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [view, setView] = useState<View>(
    initialFood
      ? { name: 'serving', food: initialFood, last: null, from: 'home' }
      : initialView === 'home'
        ? { name: 'home' }
        : { name: initialView },
  );
  const target: LogTarget = { date, meal };

  // Search lives here so Back from the serving step keeps the query.
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);
  const [tab, setTab] = useState<ListTab>('recent');

  const { data: prefetched } = useQuery({
    queryKey: ['food', initialFoodId],
    queryFn: () => apiFetch<{ data: FoodItem }>(`/food/${initialFoodId}`),
    enabled: !!initialFoodId,
  });
  const openedPrefetch = useRef(false);
  useEffect(() => {
    if (prefetched?.data && !openedPrefetch.current) {
      openedPrefetch.current = true;
      setView({ name: 'serving', food: prefetched.data, last: null, from: 'home' });
    }
  }, [prefetched]);

  const home = () => setView({ name: 'home' });

  // Escape matches Back: closes the date/meal picker, then steps back a
  // screen; only on the main list does it close the sheet.
  useSheetEscape(() => {
    if (pickerOpen) {
      setPickerOpen(false);
      return true;
    }
    if (view.name === 'home') return false;
    if (view.name === 'serving') setView(view.from === 'home' ? { name: 'home' } : { name: view.from });
    else home();
    return true;
  });
  const openServing = (food: FoodItem, last: LastServing | null, from: 'home' | TrackMethod = 'home') =>
    setView({ name: 'serving', food, last, from });

  const header = (
    <div className="pb-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[28px] font-bold leading-tight text-gray-900 dark:text-gray-100">Track</h2>
        <div className="flex items-center gap-1">
          {/* Weight has its own date field and no meal; the streak has neither. */}
          {view.name !== 'weight' && view.name !== 'streak' && (
            <ContextChip date={date} meal={meal} open={pickerOpen} onToggle={() => setPickerOpen((o) => !o)} />
          )}
          {onClose && <SheetClose onClose={onClose} />}
        </div>
      </div>
      {pickerOpen && view.name !== 'weight' && view.name !== 'streak' && (
        <ContextPicker
          date={date}
          meal={meal}
          onDate={setDate}
          onMeal={(m) => {
            setMeal(m);
            setPickerOpen(false);
          }}
        />
      )}
    </div>
  );

  let body: ReactNode;
  if (view.name === 'serving') {
    body = (
      <ServingStep
        key={view.food.id}
        food={view.food}
        lastServing={view.last}
        target={target}
        onMeal={setMeal}
        onBack={() => setView(view.from === 'home' ? { name: 'home' } : { name: view.from })}
        onAdded={home}
      />
    );
  } else if (view.name === 'quick') {
    body = <QuickAddForm target={target} onBack={home} onAdded={home} />;
  } else if (view.name === 'weight') {
    body = <LogWeightForm date={date} onBack={home} onDone={home} />;
  } else if (view.name === 'streak') {
    body = <StreakView onBack={home} />;
  } else if (view.name === 'home') {
    body = (
      <HomeView
        target={target}
        query={query}
        debounced={debounced}
        onQuery={setQuery}
        tab={tab}
        onTab={setTab}
        autoFocus={autoFocusSearch}
        onMethod={(m) => setView({ name: m })}
        onOpen={openServing}
      />
    );
  } else {
    body = (
      <MethodView method={view.name} target={target} onBack={home} onAdded={home} onFood={(food) =>
          // Back from a scanned food goes to the list, not into the camera again.
          openServing(food, null, view.name === 'barcode' ? 'home' : (view.name as TrackMethod))
        } />
    );
  }

  return <>{children(header, body)}</>;
}

function HomeView({
  target,
  query,
  debounced,
  onQuery,
  tab,
  onTab,
  autoFocus,
  onMethod,
  onOpen,
}: {
  target: LogTarget;
  query: string;
  debounced: string;
  onQuery: (q: string) => void;
  tab: ListTab;
  onTab: (t: ListTab) => void;
  autoFocus: boolean;
  onMethod: (m: TrackMethod) => void;
  onOpen: (food: FoodItem, last: LastServing | null) => void;
}) {
  const { logFood } = useTrackLogger();
  const searching = debounced.length > 0;

  return (
    <div className="space-y-4">
      <label className="relative block">
        <span className="sr-only">Search foods or brands</span>
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          autoFocus={autoFocus}
          enterKeyHint="search"
          placeholder="Search foods or brands"
          className="h-14 w-full rounded-2xl border-2 border-gray-300 bg-white pl-12 pr-4 text-base text-gray-900 outline-none placeholder:text-gray-400 focus:border-emerald-500 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100"
        />
      </label>

      <div className="grid grid-cols-5 gap-2">
        {METHODS.map(({ key, label, Icon, color }) => (
          <button
            key={key}
            type="button"
            onClick={() => onMethod(key)}
            className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-gray-200 bg-white text-sm font-semibold text-gray-900 transition-transform active:scale-95 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
          >
            <Icon className="h-6 w-6" style={{ color }} aria-hidden />
            {label}
          </button>
        ))}
      </div>
      <div className="-mt-1 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onMethod('weight')}
          className="flex min-h-[44px] items-center gap-2 text-sm font-semibold text-emerald-600 dark:text-emerald-400"
        >
          <Scale className="h-4 w-4" aria-hidden /> Log weight
        </button>
        <StreakButton onClick={() => onMethod('streak')} />
      </div>

      {searching ? (
        <SearchResults query={debounced} target={target} onOpen={onOpen} logFood={logFood} />
      ) : (
        <>
          <div className="grid grid-cols-3 rounded-2xl border border-gray-200 p-1 dark:border-gray-700" role="tablist">
            {(['recent', 'frequent', 'favorites'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => onTab(t)}
                className={`min-h-[44px] rounded-xl text-[15px] font-semibold capitalize ${
                  tab === t
                    ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-800 dark:text-gray-100'
                    : 'text-gray-500 dark:text-gray-400'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <SavedList tab={tab} target={target} onOpen={onOpen} logFood={logFood} />
        </>
      )}
    </div>
  );
}

const LIST_SOURCES: Record<ListTab, { key: string; url: string; empty: string }> = {
  recent: { key: 'track-recent', url: '/food-log/recent?limit=20', empty: 'Foods you log show up here.' },
  frequent: { key: 'track-frequent', url: '/food-log/frequent?days=30&limit=20', empty: 'Your most-logged foods from the last 30 days show up here.' },
  favorites: { key: 'favorites', url: '/favorites', empty: 'Star a food on its serving screen to keep it here.' },
};

function SavedList({
  tab,
  target,
  onOpen,
  logFood,
}: {
  tab: ListTab;
  target: LogTarget;
  onOpen: (food: FoodItem, last: LastServing | null) => void;
  logFood: ReturnType<typeof useTrackLogger>['logFood'];
}) {
  const src = LIST_SOURCES[tab];
  const { data, isLoading, isError } = useQuery({
    queryKey: [src.key],
    queryFn: () => apiFetch<{ data: FoodWithLastServing[] }>(src.url),
  });
  if (isLoading) return <div className="flex justify-center py-6"><Spinner /></div>;
  if (isError) return <p className="py-6 text-center text-sm text-red-500">Couldn&apos;t load this list.</p>;
  const items = data?.data ?? [];
  if (items.length === 0) return <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">{src.empty}</p>;

  return (
    <div className="divide-y divide-gray-200 dark:divide-gray-800">
      {items.map((item) => {
        const serving = quickAddServing(item.foodItem, item);
        return (
          <FoodRow
            key={item.foodItem.id}
            name={item.foodItem.name}
            badge={item.foodItem.source === 'RECIPE' ? 'Recipe' : undefined}
            detail={[item.foodItem.brand, `Last: ${servingText(serving)}`].filter(Boolean).join(' · ')}
            kcal={servingCalories(item.foodItem, serving)}
            onOpen={() => onOpen(item.foodItem, serving)}
            onQuickAdd={() => logFood(item.foodItem, serving, target)}
          />
        );
      })}
    </div>
  );
}

function SearchResults({
  query,
  target,
  onOpen,
  logFood,
}: {
  query: string;
  target: LogTarget;
  onOpen: (food: FoodItem, last: LastServing | null) => void;
  logFood: ReturnType<typeof useTrackLogger>['logFood'];
}) {
  const local = useQuery({
    queryKey: ['foodSearch', query],
    queryFn: () => apiFetch<{ data: FoodItem[] }>(`/food/search?q=${encodeURIComponent(query)}&limit=20`),
  });
  const external = useQuery({
    queryKey: ['foodSearchExternal', query],
    queryFn: () => apiFetch<{ data: ExternalFood[] }>(`/food/search/external?q=${encodeURIComponent(query)}&limit=20`),
    enabled: query.length >= 2,
  });
  const importing = useMutation({ mutationFn: importExternalFood });

  const localFoods = local.data?.data ?? [];
  // Hide brand results we already have saved (same name and brand).
  const localKeys = useMemo(
    () => new Set(localFoods.map((f) => `${f.name.toLowerCase()}|${(f.brand ?? '').toLowerCase()}`)),
    [localFoods],
  );
  const externalFoods = (external.data?.data ?? []).filter(
    (f) => !localKeys.has(`${f.name.toLowerCase()}|${(f.brand ?? '').toLowerCase()}`),
  );

  return (
    <div className="space-y-4">
      <section>
        <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">Saved foods</h3>
        {local.isLoading ? (
          <div className="flex justify-center py-4"><Spinner /></div>
        ) : localFoods.length === 0 ? (
          <p className="py-3 text-sm text-gray-500 dark:text-gray-400">No saved foods match &ldquo;{query}&rdquo;.</p>
        ) : (
          <div className="divide-y divide-gray-200 dark:divide-gray-800">
            {localFoods.map((food) => {
              const serving = quickAddServing(food);
              return (
                <FoodRow
                  key={food.id}
                  name={food.name}
                  badge={food.source === 'RECIPE' ? 'Recipe' : undefined}
                  detail={[food.brand, `1 serving (${serving.servingSizeG}g)`].filter(Boolean).join(' · ')}
                  kcal={servingCalories(food, serving)}
                  onOpen={() => onOpen(food, null)}
                  onQuickAdd={() => logFood(food, serving, target)}
                />
              );
            })}
          </div>
        )}
      </section>

      {query.length >= 2 && (
        <section>
          <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">Restaurant &amp; brands</h3>
          {external.isLoading ? (
            <div className="flex justify-center py-4"><Spinner /></div>
          ) : external.isError ? (
            <p className="py-3 text-sm text-red-500">Brand search failed. Try again.</p>
          ) : externalFoods.length === 0 ? (
            <p className="py-3 text-sm text-gray-500 dark:text-gray-400">No brand results.</p>
          ) : (
            <div className="divide-y divide-gray-200 dark:divide-gray-800">
              {externalFoods.map((ext) => {
                const serving = quickAddServing(ext);
                return (
                  <FoodRow
                    key={`${ext.source}-${ext.id}`}
                    name={ext.name}
                    badge={ext.source === 'OPENFOODFACTS' ? 'OFF' : 'USDA'}
                    detail={[ext.brand, `1 serving (${serving.servingSizeG}g)`].filter(Boolean).join(' · ')}
                    kcal={servingCalories(ext, serving)}
                    onOpen={async () => {
                      const food = await importing.mutateAsync(ext);
                      onOpen(food, null);
                    }}
                    onQuickAdd={async () => {
                      const food = await importing.mutateAsync(ext);
                      return logFood(food, quickAddServing(food), target);
                    }}
                  />
                );
              })}
            </div>
          )}
          {importing.isError && <p role="alert" className="text-sm text-red-500">Couldn&apos;t save that food. Try again.</p>}
        </section>
      )}
    </div>
  );
}

/** Scan / Label / AI / Manual: each ends on the serving step. */
function MethodView({
  method,
  target,
  onBack,
  onAdded,
  onFood,
}: {
  method: Exclude<TrackMethod, 'quick' | 'weight' | 'streak'>;
  target: LogTarget;
  onBack: () => void;
  /** Manual saves and logs in one step, then returns home. */
  onAdded: () => void;
  onFood: (food: FoodItem) => void;
}) {
  if (method === 'barcode') return <BarcodeView onBack={onBack} onFood={onFood} />;

  const copy = {
    label: { title: 'Scan a nutrition label', subtitle: 'Take or choose a photo of the label. AI reads the numbers.' },
    ai: { title: 'Describe it to AI', subtitle: 'Say what it is and how much it weighs. Best for produce, meat and home cooking.' },
    manual: { title: 'Enter manually', subtitle: 'From a label or what you know. Saved to your foods and added as one serving.' },
  }[method];

  return (
    <div className="space-y-4 pb-2">
      <button
        type="button"
        onClick={onBack}
        className="-ml-2 flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-[15px] text-gray-600 dark:text-gray-300"
      >
        <ChevronLeft className="h-5 w-5" aria-hidden /> Back
      </button>
      <div>
        <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100">{copy.title}</h3>
        <p className={TRACK_SUBTITLE}>{copy.subtitle}</p>
      </div>
      {method === 'label' && <LabelScanner onResult={onFood} />}
      {method === 'ai' && <AIFoodEstimateForm onResult={onFood} />}
      {method === 'manual' && <ManualFoodForm target={target} onAdded={onAdded} />}
    </div>
  );
}

/**
 * Scan opens the camera straight away: no intermediate page. Closing the
 * camera (✕) returns to the Track list; a scan looks the barcode up and goes
 * to the serving step. Only the lookup and its errors are shown here.
 */
export function BarcodeView({ onBack, onFood }: { onBack: () => void; onFood: (food: FoodItem) => void }) {
  // Bumped by "Scan again" to remount the scanner and reopen the camera.
  const [attempt, setAttempt] = useState(0);
  const lookup = useMutation({
    mutationFn: (barcode: string) => apiFetch<{ data: FoodItem }>(`/food/barcode/${barcode}`),
    onSuccess: (res) => onFood(res.data),
  });

  if (lookup.isPending) {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-gray-600 dark:text-gray-300">
        <Spinner />
        <p className="text-sm">Looking up barcode…</p>
      </div>
    );
  }

  if (lookup.isError) {
    return (
      <div className="space-y-4 py-4">
        <p role="alert" className="rounded-xl bg-red-950/40 p-3 text-sm text-red-300">
          {(lookup.error as Error)?.message || 'Product not found. Try a different barcode.'}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[48px] rounded-2xl border border-gray-300 text-[15px] font-semibold text-gray-800 dark:border-gray-700 dark:text-gray-100"
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => {
              lookup.reset();
              setAttempt((a) => a + 1);
            }}
            className="min-h-[48px] rounded-2xl bg-emerald-500 text-[15px] font-bold text-gray-950"
          >
            Scan again
          </button>
        </div>
      </div>
    );
  }

  return <BarcodeScanner key={attempt} onScan={(code) => lookup.mutate(code)} onCancel={onBack} />;
}
