'use client';

import { ClientRedirect } from '@/components/layout/ClientRedirect';

// Nutrition was renamed Plans (UX redesign Phase 4). Client-side because the
// iOS static export has no server redirects.
export default function NutritionRedirect() {
  return <ClientRedirect to="/plans" />;
}
