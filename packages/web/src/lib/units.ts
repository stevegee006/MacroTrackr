// Unit conversions for body measurements (stored metric).

export const CM_PER_INCH = 2.54;
export const KG_PER_LB = 0.453592;
export const LB_PER_KG = 2.20462;

export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  const totalInches = cm / CM_PER_INCH;
  let feet = Math.floor(totalInches / 12);
  let inches = Math.round(totalInches % 12);
  if (inches === 12) {
    feet += 1;
    inches = 0;
  }
  return { feet, inches };
}

export function feetInchesToCm(feet: number, inches: number): number {
  return (feet * 12 + inches) * CM_PER_INCH;
}

export const kgToLbs = (kg: number) => Math.round(kg * LB_PER_KG * 10) / 10;
export const lbsToKg = (lbs: number) => Math.round(lbs * KG_PER_LB * 100) / 100;
