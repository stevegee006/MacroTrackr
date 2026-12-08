import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import { acceptableRedirect, allowsPublicClient, isPrivateAddress, redirectMatches, sameResource, verifyPkce } from './oauth-core';

describe('verifyPkce', () => {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');

  it('accepts the verifier behind the challenge', () => {
    expect(verifyPkce(verifier, challenge)).toBe(true);
  });
  it('refuses another verifier, a missing one, and a short one', () => {
    expect(verifyPkce(crypto.randomBytes(32).toString('base64url'), challenge)).toBe(false);
    expect(verifyPkce(undefined, challenge)).toBe(false);
    expect(verifyPkce('short', challenge)).toBe(false);
  });
});

describe('redirects', () => {
  it('takes https anywhere and http only on loopback', () => {
    expect(acceptableRedirect('https://claude.ai/api/mcp/auth_callback')).toBe(true);
    expect(acceptableRedirect('http://localhost:53682/callback')).toBe(true);
    expect(acceptableRedirect('http://127.0.0.1:9000/cb')).toBe(true);
    expect(acceptableRedirect('http://evil.example.com/cb')).toBe(false);
    expect(acceptableRedirect('https://claude.ai/cb#frag')).toBe(false);
    expect(acceptableRedirect('javascript:alert(1)')).toBe(false);
    expect(acceptableRedirect('not a url')).toBe(false);
  });

  it('matches exactly, or a loopback redirect on any port', () => {
    const reg = ['https://claude.ai/api/mcp/auth_callback', 'http://localhost:3334/callback'];
    expect(redirectMatches(reg, 'https://claude.ai/api/mcp/auth_callback')).toBe(true);
    expect(redirectMatches(reg, 'https://claude.ai/api/mcp/auth_callback/')).toBe(false);
    expect(redirectMatches(reg, 'http://localhost:61234/callback')).toBe(true);
    expect(redirectMatches(reg, 'http://localhost:61234/other')).toBe(false);
    expect(redirectMatches(reg, 'http://127.0.0.1:61234/callback')).toBe(false);
    expect(redirectMatches(['https://a.example/cb'], 'http://localhost:1/cb')).toBe(false);
  });

  it('compares resources ignoring a trailing slash', () => {
    expect(sameResource('https://api.example.com/mcp/', 'https://api.example.com/mcp')).toBe(true);
    expect(sameResource('https://api.example.com/mcp', 'https://other.example.com/mcp')).toBe(false);
  });
});

describe('isPrivateAddress', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', 'nonsense'])(
    'refuses %s',
    (ip) => expect(isPrivateAddress(ip)).toBe(true),
  );
  it.each(['1.1.1.1', '160.79.104.10', '2606:4700::1111', '::ffff:8.8.8.8'])('allows %s', (ip) =>
    expect(isPrivateAddress(ip)).toBe(false),
  );
});

describe('allowsPublicClient', () => {
  it("takes ChatGPT's document: prefers private_key_jwt, lists none", () => {
    expect(
      allowsPublicClient({
        client_id: 'https://chatgpt.com/oauth/client.json',
        token_endpoint_auth_method: 'private_key_jwt',
        token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
      }),
    ).toBe(true);
  });
  it('takes none, or no method at all', () => {
    expect(allowsPublicClient({ token_endpoint_auth_method: 'none' })).toBe(true);
    expect(allowsPublicClient({})).toBe(true);
  });
  it('refuses a client that can only authenticate', () => {
    expect(allowsPublicClient({ token_endpoint_auth_method: 'private_key_jwt' })).toBe(false);
    expect(allowsPublicClient({ token_endpoint_auth_method: 'client_secret_basic', token_endpoint_auth_methods_supported: ['client_secret_basic'] })).toBe(false);
  });
});
