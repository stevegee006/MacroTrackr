import { describe, expect, it } from 'vitest';
import { API_TOKEN_RE, normalizeScopes, parseScope, scopeAllows, scopeString, scopesEmpty } from './mcp';

describe('token scopes', () => {
  it('change implies view; off allows nothing', () => {
    const s = normalizeScopes({ food: 'change', body: 'view' });
    expect(scopeAllows(s, 'food', 'view')).toBe(true);
    expect(scopeAllows(s, 'food', 'change')).toBe(true);
    expect(scopeAllows(s, 'body', 'view')).toBe(true);
    expect(scopeAllows(s, 'body', 'change')).toBe(false);
    expect(scopeAllows(s, 'plans', 'view')).toBe(false);
  });

  it('normalizes junk to off', () => {
    expect(normalizeScopes({ food: 'admin', body: 3, extra: 'change' })).toEqual({ food: 'off', body: 'off', plans: 'off' });
    expect(normalizeScopes(null)).toEqual({ food: 'off', body: 'off', plans: 'off' });
    expect(scopesEmpty(normalizeScopes(null))).toBe(true);
  });

  it('round-trips OAuth scope strings, keeping the higher level and ignoring other words', () => {
    const s = parseScope('food:view offline_access food:change plans:view nope:change body:root');
    expect(s).toEqual({ food: 'change', body: 'off', plans: 'view' });
    expect(scopeString(s)).toBe('food:change plans:view');
    expect(parseScope(scopeString(s))).toEqual(s);
    expect(parseScope(undefined)).toEqual({ food: 'off', body: 'off', plans: 'off' });
  });

  it('recognises token shapes', () => {
    expect(API_TOKEN_RE.test('mtk_' + 'a'.repeat(43))).toBe(true);
    expect(API_TOKEN_RE.test('mtk_' + 'a'.repeat(42))).toBe(false);
    expect(API_TOKEN_RE.test('ogt_' + 'a'.repeat(43))).toBe(false);
  });
});
