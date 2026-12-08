import crypto from 'crypto';
import net from 'net';

// Pure pieces of the connector sign-in (routes/oauth-server), kept apart so
// they can be tested without a server.

/** RFC 7636: S256 only. The verifier is 43–128 unreserved characters. */
export function verifyPkce(verifier: string | undefined, challenge: string): boolean {
  if (!verifier || !/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
  const computed = crypto.createHash('sha256').update(verifier).digest('base64url');
  const a = Buffer.from(computed);
  const b = Buffer.from(challenge);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function parse(uri: string): URL | null {
  try {
    return new URL(uri);
  } catch {
    return null;
  }
}

export function isLoopbackUri(uri: string): boolean {
  const u = parse(uri);
  return !!u && u.protocol === 'http:' && LOOPBACK_HOSTS.has(u.hostname);
}

/** A redirect a client may register: https anywhere, or http on this computer (Claude Code). */
export function acceptableRedirect(uri: string): boolean {
  const u = parse(uri);
  if (!u || u.hash || u.username || u.password) return false;
  if (u.protocol === 'https:') return true;
  return isLoopbackUri(uri);
}

/**
 * Whether `given` is one of `registered`: exactly, or, for a loopback
 * redirect, the same but on any port (RFC 8252 7.3: native apps pick a free
 * port each time).
 */
export function redirectMatches(registered: string[], given: string): boolean {
  if (registered.includes(given)) return true;
  if (!isLoopbackUri(given)) return false;
  const g = parse(given)!;
  return registered.some((r) => {
    if (!isLoopbackUri(r)) return false;
    const u = parse(r)!;
    return u.hostname === g.hostname && u.pathname === g.pathname && u.search === g.search;
  });
}

/** The same resource, ignoring a trailing slash. */
export function sameResource(a: string, b: string): boolean {
  const norm = (s: string) => s.replace(/\/+$/, '');
  return norm(a) === norm(b);
}

/**
 * Whether a client's metadata lets it sign in as a public client (no
 * client authentication, PKCE only), the only kind this server takes.
 * ChatGPT's document prefers private_key_jwt in the singular field but
 * lists "none" in token_endpoint_auth_methods_supported, and uses "none"
 * when that's all the server offers. Neither field means "none".
 */
export function allowsPublicClient(doc: Record<string, unknown>): boolean {
  const list = doc.token_endpoint_auth_methods_supported;
  if (Array.isArray(list) && list.includes('none')) return true;
  return (doc.token_endpoint_auth_method ?? 'none') === 'none';
}

/**
 * Addresses a Client ID Metadata Document may not be fetched from: this
 * machine, the LAN, and anything else that isn't the public internet.
 */
export function isPrivateAddress(ip: string): boolean {
  const v = net.isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (v === 6) {
    const s = ip.toLowerCase();
    if (s === '::' || s === '::1') return true;
    const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(s);
  }
  return true;
}

/** RFC 6749 error body. */
export const oauthError = (error: string, description?: string) => ({
  error,
  ...(description ? { error_description: description } : {}),
});
