import { describe, expect, it, vi } from 'vitest';
import { apiCandidates, deriveApiHost, discoverServer, isLocalHost, parseServerInput } from './server-address';

describe('deriveApiHost', () => {
  it('adds -api to the first label, or api. to a bare domain', () => {
    expect(deriveApiHost('macros.example.com')).toBe('macros-api.example.com');
    expect(deriveApiHost('example.com')).toBe('api.example.com');
  });
});

describe('isLocalHost', () => {
  it('knows home-network addresses', () => {
    for (const h of ['localhost', '192.168.1.20', '10.0.0.5', '172.20.1.1', 'nas.local', 'nas']) expect(isLocalHost(h)).toBe(true);
    for (const h of ['macros.example.com', '8.8.8.8', '172.40.1.1']) expect(isLocalHost(h)).toBe(false);
  });
});

describe('parseServerInput', () => {
  it('adds https for internet hosts and http for local ones', () => {
    expect(parseServerInput(' macros.example.com/ ')?.origin).toBe('https://macros.example.com');
    expect(parseServerInput('192.168.1.20:3000')?.origin).toBe('http://192.168.1.20:3000');
    expect(parseServerInput('http://macros.example.com')?.origin).toBe('http://macros.example.com');
  });
  it('rejects non-addresses', () => {
    expect(parseServerInput('')).toBeNull();
    expect(parseServerInput('ftp://x.com')).toBeNull();
  });
});

describe('apiCandidates', () => {
  it('tries the address, then the -api host', () => {
    expect(apiCandidates('macros.example.com')).toEqual([
      'https://macros.example.com/api/v1',
      'https://macros-api.example.com/api/v1',
    ]);
  });
  it('tries port 4000 on a home-network host', () => {
    expect(apiCandidates('192.168.1.20:3000')).toEqual(['http://192.168.1.20:3000/api/v1', 'http://192.168.1.20:4000/api/v1']);
    expect(apiCandidates('http://192.168.1.20:4000')).toEqual(['http://192.168.1.20:4000/api/v1']);
  });
  it('accepts a typed API address', () => {
    expect(apiCandidates('https://macros-api.example.com/api/v1')[0]).toBe('https://macros-api.example.com/api/v1');
  });
});

describe('discoverServer', () => {
  const answer = (map: Record<string, unknown>) =>
    vi.fn(async (url: string) => {
      if (!(url in map)) throw new TypeError('Failed to fetch');
      return { ok: true, json: async () => map[url] };
    });

  it('returns the first address that answers as MacroTrackr', async () => {
    const fetchImpl = answer({
      'https://macros.example.com/api/v1/health': null, // the website: not JSON we know
      'https://macros-api.example.com/api/v1/health': { status: 'ok', app: 'macrotrackr' },
    });
    await expect(discoverServer('macros.example.com', fetchImpl)).resolves.toBe('https://macros-api.example.com/api/v1');
  });

  it('ignores other apps and explains when nothing is found', async () => {
    const fetchImpl = answer({ 'https://x.example.com/api/v1/health': { status: 'ok' } });
    await expect(discoverServer('x.example.com', fetchImpl)).rejects.toThrow(/Couldn’t find a MacroTrackr server at x\.example\.com/);
  });

  it('rejects an empty address', async () => {
    await expect(discoverServer('  ', answer({}))).rejects.toThrow(/Enter your server/);
  });
});
