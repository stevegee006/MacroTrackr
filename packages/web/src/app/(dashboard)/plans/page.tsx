'use client';

import MacroPlanContent from './_macro-plan';
import MealPlanContent from './_meal-plan';

/** Plans: the active macro plan and other plans, then meal plans. */
export default function PlansPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" data-tutorial="macro-plan-header">
            Plans
          </h1>
          <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-300">Your daily targets and meal plans</p>
        </div>
        <MacroPlanContent />
      </div>
      <MealPlanContent />
    </div>
  );
}
