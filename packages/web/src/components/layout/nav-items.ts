import { House, TrendingUp, ClipboardList, User } from 'lucide-react';

// The center Track button sits between the 2nd and 3rd items (BottomNav).
// Phase 1 of docs/UX_REDESIGN.md: Log moves off the nav (reached from the
// Dashboard's "Full log" link until Phase 2 merges it into the Dashboard).
export const navItems = [
  { href: '/dashboard', label: 'Dashboard', icon: House },
  { href: '/trends', label: 'Trends', icon: TrendingUp },
  { href: '/plans', label: 'Plans', icon: ClipboardList },
  { href: '/profile', label: 'Profile', icon: User },
];
