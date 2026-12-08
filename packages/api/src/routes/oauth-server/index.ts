import crypto from 'crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  DEFAULT_CONNECTOR_SCOPES,
  SCOPES_SUPPORTED,
  normalizeScopes,
  parseScope,
  scopeString,
  scopesEmpty,
  type TokenScopes,
} from '@macrotracker/shared';
import { env } from '../../config/env.js';
import * as tokens from '../../services/api-token.service.js';
import { buildMcpServer, MCP_VERSION } from '../../mcp/server.js';
import { ClientError, getClient, registerClient } from '../../mcp/oauth-clients.js';
import { acceptableRedirect, isLoopbackUri, oauthError, redirectMatches, sameResource, verifyPkce } from '../../mcp/oauth-core.js';
import { ConflictError, NotFoundError, ValidationError } from '../../utils/errors.js';

// AI assistants (docs/MCP.md): the MCP endpoint at /mcp, and the OAuth 2.1
// sign-in Claude, ChatGPT and Gemini use to add MacroTrackr as a custom
// connector. mcpRootRoutes is the MCP container (mcp-app.ts): both the
// protected resource and its authorization server, reached through the web
// container, which forwards /mcp, /oauth/ and /.well-known/oauth-* to it.
// oauthConsentRoutes stays in the API: the web app's /authorize page calls
// it, signed in. They share the pending requests and codes through Redis.
//
// Addresses are derived from the request (trustProxy is on; the web
// container's forwarder keeps Host and X-Forwarded-Proto), so the issuer and
// resource are whatever host the person pasted into their assistant.

const REQUEST_TTL_S = 10 * 60;
const CODE_TTL_S = 60;
const reqKey = (id: string) => `oauth:req:${id}`;
const codeKey = (code: string) => `oauth:code:${code}`;

const publicBase = (request: FastifyRequest) => `${request.protocol}://${request.host}`;
const resourceUrl = (request: FastifyRequest) => `${publicBase(request)}/mcp`;

interface PendingRequest {
  clientId: string;
  clientName: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
  scopes: TokenScopes;
  offline: boolean;
  resource: string;
  issuer: string;
}

interface IssuedCode {
  userId: string;
  clientId: string;
  clientName: string;
  redirectUri: string;
  codeChallenge: string;
  scopes: TokenScopes;
  offline: boolean;
  resource: string;
  connectionDays: number | null;
}

function withParams(uri: string, params: Record<string, string | null | undefined>) {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, v);
  return u.toString();
}

/** Failed sign-ins and bad tokens per client address, so /mcp can't be used to guess. */
async function tooManyRefusals(fastify: FastifyInstance, ip: string) {
  const key = `mcp:refused:${ip}`;
  const n = await fastify.redis.incr(key);
  if (n === 1) await fastify.redis.expire(key, 60);
  return n > 30;
}

/** Root-level routes: /mcp, /.well-known/*, /oauth/*. */
export async function mcpRootRoutes(fastify: FastifyInstance) {
  // The token endpoint takes form posts (RFC 6749).
  fastify.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) => {
    done(null, Object.fromEntries(new URLSearchParams(body as string)));
  });

  // ─── Discovery ─────────────────────────────────────────────────

  const protectedResource = async (request: FastifyRequest) => ({
    resource: resourceUrl(request),
    authorization_servers: [publicBase(request)],
    scopes_supported: SCOPES_SUPPORTED,
    bearer_methods_supported: ['header'],
    resource_name: 'MacroTrackr',
  });
  fastify.get('/.well-known/oauth-protected-resource', protectedResource);
  fastify.get('/.well-known/oauth-protected-resource/mcp', protectedResource);

  const serverMetadata = async (request: FastifyRequest) => {
    const base = publicBase(request);
    return {
      issuer: base,
      authorization_endpoint: `${base}/oauth/authorize`,
      token_endpoint: `${base}/oauth/token`,
      registration_endpoint: `${base}/oauth/register`,
      revocation_endpoint: `${base}/oauth/revoke`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      revocation_endpoint_auth_methods_supported: ['none'],
      scopes_supported: [...SCOPES_SUPPORTED, 'offline_access'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    };
  };
  fastify.get('/.well-known/oauth-authorization-server', serverMetadata);
  fastify.get('/.well-known/openid-configuration', serverMetadata);

  // ─── Registration ──────────────────────────────────────────────

  fastify.post('/oauth/register', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    try {
      const client = await registerClient(fastify, (request.body ?? {}) as Record<string, unknown>);
      return reply.code(201).header('Cache-Control', 'no-store').send({
        client_id: client.clientId,
        client_id_issued_at: Math.floor(Date.now() / 1000),
        client_name: client.name,
        redirect_uris: client.redirectUris,
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      });
    } catch (e) {
      if (e instanceof ClientError) return reply.code(400).send(oauthError('invalid_client_metadata', e.message));
      throw e;
    }
  });

  // ─── Sign-in ───────────────────────────────────────────────────

  fastify.get('/oauth/authorize', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    const q = request.query as Record<string, string | undefined>;
    // Until the client and redirect check out, errors are shown here: never
    // send anyone to an address we haven't verified.
    const fail = (msg: string) => reply.code(400).type('text/plain').send(`MacroTrackr sign-in: ${msg}`);
    let client;
    try {
      client = await getClient(fastify, q.client_id ?? '');
    } catch (e) {
      return fail(e instanceof ClientError ? e.message : 'could not identify the assistant');
    }
    const redirectUri = q.redirect_uri ?? (client.redirectUris.length === 1 ? client.redirectUris[0] : '');
    if (!redirectUri || !acceptableRedirect(redirectUri) || !redirectMatches(client.redirectUris, redirectUri)) {
      return fail('redirect_uri does not match the assistant\'s registration');
    }
    const issuer = publicBase(request);
    const back = (error: string, description: string) =>
      reply.redirect(withParams(redirectUri, { error, error_description: description, state: q.state, iss: issuer }));

    if (q.response_type !== 'code') return back('unsupported_response_type', 'Only response_type=code');
    if (!q.code_challenge || q.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(q.code_challenge)) {
      return back('invalid_request', 'PKCE with S256 is required');
    }
    const resource = q.resource ?? resourceUrl(request);
    if (!sameResource(resource, resourceUrl(request))) return back('invalid_target', `resource must be ${resourceUrl(request)}`);

    const requested = parseScope(q.scope);
    const pending: PendingRequest = {
      clientId: client.clientId,
      clientName: client.name,
      redirectUri,
      codeChallenge: q.code_challenge,
      state: q.state ?? null,
      scopes: scopesEmpty(requested) ? DEFAULT_CONNECTOR_SCOPES : requested,
      offline: (q.scope ?? '').split(/\s+/).includes('offline_access'),
      resource: resourceUrl(request),
      issuer,
    };
    const id = crypto.randomBytes(24).toString('base64url');
    await fastify.redis.set(reqKey(id), JSON.stringify(pending), 'EX', REQUEST_TTL_S);
    return reply.redirect(`${env.FRONTEND_URL.replace(/\/+$/, '')}/authorize/?request=${id}`);
  });

  // ─── Tokens ────────────────────────────────────────────────────

  fastify.post('/oauth/token', async (request, reply) => {
    const b = (request.body ?? {}) as Record<string, string | undefined>;
    reply.header('Cache-Control', 'no-store').header('Pragma', 'no-cache');
    const bad = (error: string, description: string, status = 400) => reply.code(status).send(oauthError(error, description));

    if (b.grant_type === 'authorization_code') {
      const raw = b.code ? await fastify.redis.getdel(codeKey(b.code)) : null;
      if (!raw) return bad('invalid_grant', 'The code is unknown, used or expired');
      const code = JSON.parse(raw) as IssuedCode;
      if (b.client_id !== code.clientId) return bad('invalid_grant', 'The code was issued to another client');
      if ((b.redirect_uri ?? code.redirectUri) !== code.redirectUri) return bad('invalid_grant', 'redirect_uri does not match');
      if (b.resource && !sameResource(b.resource, code.resource)) return bad('invalid_target', 'resource does not match');
      if (!verifyPkce(b.code_verifier, code.codeChallenge)) return bad('invalid_grant', 'PKCE verification failed');
      try {
        const t = await tokens.createOAuthConnection(fastify, {
          userId: code.userId,
          clientId: code.clientId,
          clientName: code.clientName,
          scopes: code.scopes,
          connectionDays: code.connectionDays,
          withRefresh: code.offline,
        });
        fastify.log.info({ mcp: 'oauth_connect', userId: code.userId, client: code.clientName }, 'assistant connected');
        return {
          access_token: t.accessToken,
          token_type: 'Bearer',
          expires_in: t.expiresIn,
          scope: scopeString(t.scopes),
          ...(t.refreshToken ? { refresh_token: t.refreshToken } : {}),
        };
      } catch (e) {
        if (e instanceof ConflictError) return bad('invalid_grant', e.message);
        throw e;
      }
    }

    if (b.grant_type === 'refresh_token') {
      if (!b.refresh_token || !b.client_id) return bad('invalid_request', 'refresh_token and client_id are required');
      const out = await tokens.refreshOAuthConnection(fastify, b.refresh_token, b.client_id);
      if (!out.ok) {
        return bad('invalid_grant', out.reason === 'reused' ? 'Refresh token reused; the connection has ended' : 'Refresh token is not valid');
      }
      return {
        access_token: out.tokens.accessToken,
        token_type: 'Bearer',
        expires_in: out.tokens.expiresIn,
        refresh_token: out.tokens.refreshToken,
        scope: scopeString(out.tokens.scopes),
      };
    }

    return bad('unsupported_grant_type', 'Use authorization_code or refresh_token');
  });

  fastify.post('/oauth/revoke', async (request, reply) => {
    const b = (request.body ?? {}) as Record<string, string | undefined>;
    if (b.token) await tokens.revokeByRawToken(fastify, b.token, b.client_id);
    return reply.code(200).send({});
  });

  // ─── MCP ───────────────────────────────────────────────────────

  const unauthorized = (request: FastifyRequest, reply: FastifyReply, message: string) =>
    reply
      .code(401)
      .header(
        'WWW-Authenticate',
        `Bearer realm="MacroTrackr", error="invalid_token", error_description="${message}", resource_metadata="${publicBase(request)}/.well-known/oauth-protected-resource/mcp", scope="${scopeString(DEFAULT_CONNECTOR_SCOPES)}"`,
      )
      .send({ jsonrpc: '2.0', error: { code: -32001, message }, id: null });

  fastify.get('/mcp/health', async () => ({ ok: true, version: MCP_VERSION }));

  fastify.route({
    method: ['GET', 'DELETE'],
    url: '/mcp',
    handler: async (_request, reply) =>
      reply
        .code(405)
        .header('Allow', 'POST')
        .send({ jsonrpc: '2.0', error: { code: -32000, message: 'POST only: this endpoint is stateless' }, id: null }),
  });

  fastify.post(
    '/mcp',
    {
      config: {
        // Keyed by token, not address: Anthropic's and OpenAI's servers call
        // from shared addresses on behalf of many people.
        rateLimit: {
          max: 120,
          timeWindow: '1 minute',
          keyGenerator: (request: FastifyRequest) => {
            const auth = String(request.headers.authorization ?? '');
            return auth.startsWith('Bearer ') ? 'mcp:' + tokens.hashToken(auth.slice(7).trim()) : request.ip;
          },
        },
      },
    },
    async (request, reply) => {
      // DNS rebinding: a web page on another site may not drive this.
      const origin = request.headers.origin;
      const allowed = [env.FRONTEND_URL, publicBase(request)].map((o) => o.replace(/\/+$/, ''));
      if (origin && !allowed.includes(origin.replace(/\/+$/, ''))) {
        return reply.code(403).send({ jsonrpc: '2.0', error: { code: -32000, message: 'Origin not allowed' }, id: null });
      }

      const auth = String(request.headers.authorization ?? '');
      const raw = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      const who = raw ? await tokens.resolveToken(fastify, raw) : null;
      if (!who) {
        if (await tooManyRefusals(fastify, request.ip)) {
          return reply.code(429).header('Retry-After', '60').send({ jsonrpc: '2.0', error: { code: -32000, message: 'Too many refused requests' }, id: null });
        }
        return unauthorized(
          request,
          reply,
          raw ? 'MacroTrackr did not accept this token: revoked, expired or unknown' : 'Sign in with MacroTrackr, or send an API token from Settings',
        );
      }

      const server = buildMcpServer(fastify, who.userId, who.scopes);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      reply.hijack();
      reply.raw.on('close', () => {
        transport.close().catch(() => {});
        server.close().catch(() => {});
      });
      try {
        await server.connect(transport);
        await transport.handleRequest(request.raw, reply.raw, request.body);
      } catch (err) {
        request.log.error({ err }, 'mcp request failed');
        if (!reply.raw.headersSent) {
          reply.raw.writeHead(500, { 'Content-Type': 'application/json' });
          reply.raw.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null }));
        }
      }
    },
  );
}

// ─── Consent (the web app's /authorize page), under /api/v1 ──────

const consentSchema = z.object({
  request: z.string().min(1).max(100),
  approve: z.boolean(),
  scopes: z.record(z.string(), z.string()).optional(),
  connectionDays: z.union([z.literal(30), z.literal(90), z.null()]).optional(),
});

export async function oauthConsentRoutes(fastify: FastifyInstance) {
  fastify.addHook('onRequest', fastify.authenticate);

  /** What the consent screen shows. */
  fastify.get('/oauth/requests/:id', async (request) => {
    const { id } = z.object({ id: z.string().min(1).max(100) }).parse(request.params);
    const raw = await fastify.redis.get(reqKey(id));
    if (!raw) throw new NotFoundError('Sign-in request (it may have expired; start again from your assistant)');
    const p = JSON.parse(raw) as PendingRequest;
    const redirect = new URL(p.redirectUri);
    return {
      data: {
        clientName: p.clientName,
        clientHost: p.clientId.startsWith('https://') ? new URL(p.clientId).host : null,
        redirectHost: redirect.host,
        redirectIsLocal: isLoopbackUri(p.redirectUri),
        scopes: p.scopes,
        offline: p.offline,
      },
    };
  });

  /** Approve or deny: answers with the address to send the browser back to. */
  fastify.post('/oauth/consent', async (request) => {
    const body = consentSchema.parse(request.body);
    const raw = await fastify.redis.getdel(reqKey(body.request));
    if (!raw) throw new NotFoundError('Sign-in request (it may have expired; start again from your assistant)');
    const p = JSON.parse(raw) as PendingRequest;
    if (!body.approve) {
      return {
        data: {
          redirect: withParams(p.redirectUri, { error: 'access_denied', error_description: 'The user declined', state: p.state, iss: p.issuer }),
        },
      };
    }
    // What the person ticked, never more than "change" in an area.
    const scopes = body.scopes ? normalizeScopes(body.scopes) : p.scopes;
    if (scopesEmpty(scopes)) throw new ValidationError('Allow at least one area.');
    const code = crypto.randomBytes(32).toString('base64url');
    const issued: IssuedCode = {
      userId: request.user.sub,
      clientId: p.clientId,
      clientName: p.clientName,
      redirectUri: p.redirectUri,
      codeChallenge: p.codeChallenge,
      scopes,
      offline: p.offline,
      resource: p.resource,
      connectionDays: body.connectionDays === undefined ? 90 : body.connectionDays,
    };
    await fastify.redis.set(codeKey(code), JSON.stringify(issued), 'EX', CODE_TTL_S);
    return { data: { redirect: withParams(p.redirectUri, { code, state: p.state, iss: p.issuer }) } };
  });
}
