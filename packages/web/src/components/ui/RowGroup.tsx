'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

// iOS-style grouped list: Profile and Settings.

export function RowGroup({ title, tutorialKey, children }: { title?: string; tutorialKey?: string; children: ReactNode }) {
  return (
    <section data-tutorial={tutorialKey}>
      {title && <h2 className="mb-2 text-lg font-semibold">{title}</h2>}
      <div className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-700/60 dark:bg-gray-900/80 dark:divide-gray-700/60">{children}</div>
    </section>
  );
}

export const ROW_CLASS =
  'flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-gray-50 dark:hover:bg-gray-800/70';

interface RowProps {
  label: string;
  value?: string;
  note?: string;
  icon?: ReactNode;
  href?: string;
  onClick?: () => void;
  /** Replaces the chevron, e.g. a switch. Renders a plain row. */
  trailing?: ReactNode;
  tone?: 'default' | 'danger';
}

export function Row({ label, value, note, icon, href, onClick, trailing, tone = 'default' }: RowProps) {
  const body = (
    <>
      <span className="flex min-w-0 items-center gap-3">
        {icon && (
          <span className="shrink-0 text-gray-600 dark:text-gray-300" aria-hidden>
            {icon}
          </span>
        )}
        <span className="min-w-0">
          <span className={`block text-[15px] ${tone === 'danger' ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-gray-100'}`}>
            {label}
          </span>
          {(value || note) && (
            <span className="block truncate text-xs text-gray-600 dark:text-gray-300">
              {value}
              {value && note ? ' · ' : ''}
              {note}
            </span>
          )}
        </span>
      </span>
      {trailing ?? <ChevronRight className="h-5 w-5 shrink-0 text-gray-400 dark:text-gray-500" aria-hidden />}
    </>
  );
  // Named outright: some screen readers announced these rows as just "button".
  const name = [label, value, note].filter(Boolean).join(', ');
  if (trailing) return <div className={ROW_CLASS.replace(' hover:bg-gray-50 dark:hover:bg-gray-800/70', '')}>{body}</div>;
  return href ? (
    <Link href={href} className={ROW_CLASS} aria-label={name}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={ROW_CLASS} aria-label={name}>
      {body}
    </button>
  );
}
