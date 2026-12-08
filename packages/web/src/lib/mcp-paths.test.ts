import { describe, expect, it } from 'vitest';
import { isMcpPath } from '../../mcp-paths.mjs';

describe('isMcpPath (serve.mjs forwarding)', () => {
  it.each([
    '/mcp',
    '/mcp?x=1',
    '/mcp/health',
    '/oauth/register',
    '/oauth/authorize?response_type=code',
    '/oauth/token',
    '/oauth/revoke',
    '/.well-known/oauth-protected-resource',
    '/.well-known/oauth-protected-resource/mcp',
    '/.well-known/oauth-authorization-server',
    '/.well-known/openid-configuration',
  ])('sends %s to the MCP container', (p) => expect(isMcpPath(p)).toBe(true));

  it.each([
    '/',
    '/login',
    '/mcpx',
    '/oauth-callback',
    '/oauth-callback?code=1',
    '/authorize/?request=1',
    '/.well-known/apple-app-site-association',
    '/.well-known/oauth-authorization-serverx',
    '/_next/static/chunks/main.js',
    '/dashboard',
  ])('leaves %s to Next.js', (p) => expect(isMcpPath(p)).toBe(false));
});
