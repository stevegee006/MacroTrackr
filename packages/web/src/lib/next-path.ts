// Where to go after signing in, when sign-in interrupted something: an AI
// assistant's connector sign-in lands on /authorize, which needs a session.
// Kept in sessionStorage rather than the URL so it survives Google and SSO
// round trips.

const KEY = 'macrotrackr-next';

/** Only pages of this app: "/authorize/?request=…", never "//evil.example". */
export function safeNextPath(p: string | null | undefined): string | null {
  return p && p.startsWith('/') && !p.startsWith('//') && !p.startsWith('/login') ? p : null;
}

export function rememberNext(path: string) {
  const safe = safeNextPath(path);
  try {
    if (safe) sessionStorage.setItem(KEY, safe);
  } catch {}
}

/** The remembered page (once), or `fallback`. */
export function takeNext(fallback = '/dashboard'): string {
  try {
    const p = safeNextPath(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
    return p ?? fallback;
  } catch {
    return fallback;
  }
}
