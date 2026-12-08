// Shared by ThemeProvider (client) and the root layout (server), so it lives
// outside the 'use client' module.

export const THEME_KEY = 'macrotracker-dark-mode';

/**
 * Runs in <head> before the first paint (app/layout.tsx), so the page never
 * flashes light for a dark-mode user. Same rule as ThemeProvider's readDark().
 */
export const THEME_BOOT_SCRIPT = `try{var s=localStorage.getItem('${THEME_KEY}');if(s==='true'||(s===null&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;
