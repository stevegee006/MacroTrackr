'use client';

import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { THEME_KEY } from '@/lib/theme';

interface ThemeContextType {
  isDark: boolean;
  toggle: () => void;
  setDark: (dark: boolean) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  isDark: false,
  toggle: () => {},
  setDark: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

function readDark(): boolean {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored !== null) return stored === 'true';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

function apply(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [isDark, setIsDark] = useState(false);

  // Read the saved choice once. Nothing is written here: the choice is saved
  // only when the user changes it. Saving from an effect used to store
  // "false" on the first render, before this read had taken effect, and a
  // page that reloads at once (the iOS app restarting on another page,
  // app/page.tsx) never got the second render that put "true" back.
  useEffect(() => {
    const dark = readDark();
    setIsDark(dark);
    apply(dark);
  }, []);

  const setDark = useCallback((dark: boolean) => {
    setIsDark(dark);
    apply(dark);
    try {
      localStorage.setItem(THEME_KEY, dark ? 'true' : 'false');
    } catch {}
  }, []);

  const toggle = useCallback(() => setDark(!document.documentElement.classList.contains('dark')), [setDark]);

  return <ThemeContext.Provider value={{ isDark, toggle, setDark }}>{children}</ThemeContext.Provider>;
}
