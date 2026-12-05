import { beforeEach, describe, expect, it, vi } from 'vitest';

// Minimal browser globals for the client (tests run in Node).
const store = new Map<string, string>();
vi.stubGlobal('window', { location: { hostname: 'localhost', protocol: 'http:' } });
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});

const { getRefreshToken, refreshSession, setRefreshToken, getAccessToken } = await import('./api-client');

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('refreshSession', () => {
  beforeEach(() => {
    store.clear();
    setRefreshToken('old');
  });

  it('shares one request between concurrent callers', async () => {
    const fetchMock = vi.fn(async () => json(200, { data: { accessToken: 'A2', refreshToken: 'new' } }));
    vi.stubGlobal('fetch', fetchMock);
    const results = await Promise.all([refreshSession(), refreshSession(), refreshSession()]);
    expect(results).toEqual(['ok', 'ok', 'ok']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getRefreshToken()).toBe('new');
    expect(getAccessToken()).toBe('A2');
  });

  it('keeps the stored token when the server is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    expect(await refreshSession()).toBe('unreachable');
    expect(getRefreshToken()).toBe('old');
  });

  it('keeps the stored token on a server error (e.g. mid-redeploy)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(502, {})));
    expect(await refreshSession()).toBe('unreachable');
    expect(getRefreshToken()).toBe('old');
  });

  it('forgets the token only when the server rejects it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(401, { error: 'expired' })));
    expect(await refreshSession()).toBe('invalid');
    expect(getRefreshToken()).toBeNull();
  });

  it('does not wipe a token that was replaced while the rejected request was in flight', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        setRefreshToken('replaced-meanwhile');
        return json(401, {});
      }),
    );
    expect(await refreshSession()).toBe('invalid');
    expect(getRefreshToken()).toBe('replaced-meanwhile');
  });
});
