'use client';

import { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { todayString, addDays } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { MEAL_TYPE_LABELS } from '@macrotracker/shared';
import type { MealType } from '@macrotracker/shared';

// ─── Export Card ───────────────────────────────────────────────

interface ExportEntry {
  logDate: string;
  foodItemId: string | null;
  name: string | null;
  mealType: MealType;
  servingQty: number;
  servingSizeG: number;
  totalCalories: number;
  totalProteinG: number;
  totalCarbsG: number;
  totalFatG: number;
  totalFiberG: number | null;
  totalSugarG: number | null;
  notes: string | null;
  foodItem?: { name: string; brand: string | null } | null;
}

export function ExportCard() {
  const [from, setFrom] = useState(addDays(todayString(), -30));
  const [to, setTo] = useState(todayString());
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  async function handleExport() {
    setExporting(true);
    setError('');
    try {
      const res = await apiFetch<{ data: ExportEntry[] }>(
        `/food-log/export?from=${from}&to=${to}`,
      );
      const entries = res.data;
      if (entries.length === 0) {
        setError('No entries found for this date range.');
        return;
      }

      const headers = ['Date', 'Meal', 'Food', 'Brand', 'Servings', 'Serving Size (g)', 'Calories', 'Protein (g)', 'Carbs (g)', 'Fat (g)', 'Fiber (g)', 'Sugar (g)', 'Notes'];
      const rows = entries.map((e) => [
        e.logDate.split('T')[0],
        MEAL_TYPE_LABELS[e.mealType] ?? e.mealType,
        e.foodItem?.name ?? e.name ?? 'Quick add',
        e.foodItem?.brand ?? '',
        e.foodItemId ? e.servingQty : '',
        e.foodItemId ? e.servingSizeG : '',
        Math.round(e.totalCalories),
        Math.round(e.totalProteinG * 10) / 10,
        Math.round(e.totalCarbsG * 10) / 10,
        Math.round(e.totalFatG * 10) / 10,
        e.totalFiberG != null ? Math.round(e.totalFiberG * 10) / 10 : '',
        e.totalSugarG != null ? Math.round(e.totalSugarG * 10) / 10 : '',
        e.notes ?? '',
      ]);

      const csvContent = [headers, ...rows]
        .map((row) =>
          row.map((cell) => {
            const str = String(cell);
            return str.includes(',') || str.includes('"') || str.includes('\n')
              ? `"${str.replace(/"/g, '""')}"`
              : str;
          }).join(','),
        )
        .join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `food-log-${from}-to-${to}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err.message || 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  return (
    <Card className="space-y-4">
      <h3 className="font-semibold">Export Food Log</h3>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        Download your food log entries as a CSV file.
      </p>
      <div className="flex gap-2 items-end overflow-hidden">
        <div className="flex-1 min-w-0">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">From</label>
          <input
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
            className="block w-full rounded-lg border border-gray-300 px-2 py-2 text-sm shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100 appearance-none [-webkit-appearance:none] [&::-webkit-date-and-time-value]:text-left"
          />
        </div>
        <div className="flex-1 min-w-0">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">To</label>
          <input
            type="date"
            value={to}
            max={todayString()}
            onChange={(e) => setTo(e.target.value)}
            className="block w-full rounded-lg border border-gray-300 px-2 py-2 text-sm shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100 appearance-none [-webkit-appearance:none] [&::-webkit-date-and-time-value]:text-left"
          />
        </div>
      </div>
      <Button
        variant="outline"
        onClick={handleExport}
        isLoading={exporting}
        className="w-full"
      >
        Export to CSV
      </Button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </Card>
  );
}

// ─── Tutorial and feedback ────────────────────────────────────

export function restartTutorial() {
  localStorage.removeItem('macrotrackr-tutorial-complete');
  window.dispatchEvent(new CustomEvent('tutorial-restart'));
}

/** Bug reports and feature requests go to the public project. */
export const FEEDBACK_URL = 'https://github.com/stevegee006/MacroTrackr/issues';
