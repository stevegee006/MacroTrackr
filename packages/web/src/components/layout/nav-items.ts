import { House, TrendingUp, ClipboardList, User, type LucideIcon } from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Amber dot on the tab (slot only; nothing sets it yet). */
  badge?: boolean;
}

// The center Track button sits between the 2nd and 3rd items (BottomNav).
// Phase 1 of docs/UX_REDESIGN.md: Log moves off the nav (reached from the
// Dashboard's "Full log" link until Phase 2 merges it into the Dashboard).
export const navItems: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: House },
  { href: '/trends', label: 'Trends', icon: TrendingUp },
  { href: '/plans', label: 'Plans', icon: ClipboardList },
  { href: '/profile', label: 'Profile', icon: User },
];
