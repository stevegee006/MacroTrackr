// Small checks for macro plans (Plans page).

interface Targets {
  targetCalories: number;
  targetProteinG: number;
  targetCarbsG: number;
  targetFatG: number;
}

/**
 * Whether an AI plan's reasoning still describes its targets. The reasoning
 * is written once, when the plan is generated, and always works through to
 * the final numbers; if any target is missing from the text, the targets
 * were edited by hand afterwards.
 */
export function reasoningMatchesTargets(reasoning: string, plan: Targets): boolean {
  const numbers = new Set(
    (reasoning.replace(/(\d),(?=\d{3}\b)/g, '$1').match(/\d+(?:\.\d+)?/g) ?? []).map((n) => Math.round(Number(n))),
  );
  return [plan.targetCalories, plan.targetProteinG, plan.targetCarbsG, plan.targetFatG].every((n) =>
    numbers.has(Math.round(n)),
  );
}

/** Calories the macros add up to: 4 kcal/g protein and carbs, 9 kcal/g fat. */
export function macroCalories(proteinG: number, carbsG: number, fatG: number): number {
  return Math.round(proteinG * 4 + carbsG * 4 + fatG * 9);
}

/** Carbs (g) that make the macros add up to the calories, or null if protein and fat already exceed them. */
export function carbsToMatch(calories: number, proteinG: number, fatG: number): number | null {
  const carbs = Math.round((calories - proteinG * 4 - fatG * 9) / 4);
  return carbs >= 0 ? carbs : null;
}
