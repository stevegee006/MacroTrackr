'use client';

import { ClientRedirect } from '@/components/layout/ClientRedirect';

// Old route: plans now live on /plans. Client-side for the iOS static export.
export default function OldPlanRedirect() {
  return <ClientRedirect to="/plans" />;
}
