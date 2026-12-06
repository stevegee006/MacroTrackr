// Turning what someone types in the iOS app's server picker into the API
// address of their MacroTrackr server. Pure (fetch is passed in) so it's
// unit-tested; the app side is lib/server.ts.

/** The API host for a web host: macros.example.com → macros-api.example.com, example.com → api.example.com. */
export function deriveApiHost(hostname: string): string {
  const parts = hostname.split('.');
  if (parts.length >= 3) {
    // Single-level subdomain, so it stays within a wildcard certificate.
    parts[0] = `${parts[0]}-api`;
    return parts.join('.');
  }
  return `api.${hostname}`;
}

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** Home-network addresses: plain http is allowed for these, and the API usually sits on port 4000. */
export function isLocalHost(hostname: string): boolean {
  if (hostname === 'localhost' || hostname.endsWith('.local') || !hostname.includes('.')) return true;
  if (!IPV4.test(hostname)) return false;
  const [a, b] = hostname.split('.').map(Number);
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** Parses "macros.example.com", "https://…" or "192.168.1.20:3000"; null when it isn't an address. */
export function parseServerInput(input: string): URL | null {
  let text = input.trim();
  if (!text) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    const host = text.split(/[/:]/)[0];
    text = `${isLocalHost(host) ? 'http' : 'https'}://${text}`;
  }
  try {
    const url = new URL(text);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname) return null;
    return url;
  } catch {
    return null;
  }
}

/**
 * API addresses to try, most likely first: the address itself (an API
 * address, or a site that proxies /api/v1), the "-api" host the website
 * derives, and port 4000 on a home-network host.
 */
export function apiCandidates(input: string): string[] {
  const url = parseServerInput(input);
  if (!url) return [];
  const out: string[] = [];
  const add = (origin: string) => {
    const api = `${origin}/api/v1`;
    if (!out.includes(api)) out.push(api);
  };
  add(url.origin);
  if (isLocalHost(url.hostname)) {
    if (url.port !== '4000') add(`${url.protocol}//${url.hostname}:4000`);
  } else {
    add(`${url.protocol}//${deriveApiHost(url.hostname)}${url.port ? `:${url.port}` : ''}`);
  }
  return out;
}

type FetchLike = (input: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

/** The first candidate whose /health says it's MacroTrackr; throws a readable error otherwise. */
export async function discoverServer(input: string, fetchImpl: FetchLike, timeoutMs = 6000): Promise<string> {
  const url = parseServerInput(input);
  if (!url) throw new Error('Enter your server’s address, like macros.example.com');
  for (const api of apiCandidates(input)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(`${api}/health`, { signal: controller.signal });
      if (!res.ok) continue;
      const body = (await res.json()) as { app?: string } | null;
      if (body?.app === 'macrotrackr') return api;
    } catch {
      // Not reachable here; try the next one.
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(
    `Couldn’t find a MacroTrackr server at ${url.host}. Check the address, that the server is up to date, and that you can open it in Safari.`,
  );
}
