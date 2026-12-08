import crypto from 'crypto';
import type { FastifyInstance } from 'fastify';
import {
  API_TOKEN_PREFIX,
  API_TOKEN_RE,
  MAX_API_TOKENS,
  normalizeScopes,
  scopesEmpty,
  type TokenScopes,
} from '@macrotracker/shared';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';

// Tokens an AI assistant uses at /mcp (docs/MCP.md). A MANUAL token is made
// in Settings and lives until it expires or is revoked. An OAUTH token is one
// connector's connection: its access token lasts a day and is renewed with a
// refresh token that rotates on every use, on the same row. Revoking deletes
// the row, so every check is just "does a row with this hash exist".

export const OAUTH_ACCESS_TTL_S = 24 * 60 * 60;
/** A rotated-out refresh token used again within this is a race, not a theft. */
const REFRESH_GRACE_MS = 60_000;
const TOUCH_EVERY_MS = 60_000;

export const hashToken = (raw: string) => crypto.createHash('sha256').update(raw).digest('hex');
export const newRawToken = () => API_TOKEN_PREFIX + crypto.randomBytes(32).toString('base64url');

export interface ResolvedToken {
  tokenId: string;
  userId: string;
  scopes: TokenScopes;
}

export interface TokenSummary {
  id: string;
  name: string;
  kind: 'MANUAL' | 'OAUTH';
  scopes: TokenScopes;
  clientName: string | null;
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  createdAt: Date;
}

const now = () => new Date();

/** Active rows: not expired (an OAuth row's access token may be; its connection decides). */
function activeWhere(userId: string) {
  const t = now();
  return {
    userId,
    OR: [
      { kind: 'MANUAL' as const, OR: [{ expiresAt: null }, { expiresAt: { gt: t } }] },
      { kind: 'OAUTH' as const, OR: [{ connectionExpiresAt: null }, { connectionExpiresAt: { gt: t } }] },
    ],
  };
}

export async function listTokens(fastify: FastifyInstance, userId: string): Promise<TokenSummary[]> {
  const rows = await fastify.prisma.apiToken.findMany({
    where: activeWhere(userId),
    orderBy: { createdAt: 'desc' },
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    kind: r.kind,
    scopes: normalizeScopes(r.scopes),
    clientName: r.clientName,
    expiresAt: r.kind === 'OAUTH' ? r.connectionExpiresAt : r.expiresAt,
    lastUsedAt: r.lastUsedAt,
    createdAt: r.createdAt,
  }));
}

/**
 * Room for one more token. Expired rows go first; then, at the limit, the
 * connector used longest ago, so reconnecting Claude a few times never ends
 * at a consent screen that can't say yes. Hand-made tokens are never dropped.
 */
async function makeRoom(fastify: FastifyInstance, userId: string, forConnector: boolean) {
  const t = now();
  await fastify.prisma.apiToken.deleteMany({
    where: {
      userId,
      OR: [
        { kind: 'MANUAL', expiresAt: { lte: t } },
        { kind: 'OAUTH', connectionExpiresAt: { lte: t } },
      ],
    },
  });
  const count = await fastify.prisma.apiToken.count({ where: { userId } });
  if (count < MAX_API_TOKENS) return;
  const oldest = await fastify.prisma.apiToken.findFirst({
    where: { userId, kind: 'OAUTH' },
    orderBy: [{ lastUsedAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
  });
  if (!oldest) {
    throw new ConflictError(
      forConnector
        ? `You already have ${MAX_API_TOKENS} API tokens. Revoke one in Settings, then connect again.`
        : `You already have ${MAX_API_TOKENS} API tokens. Revoke one first.`,
    );
  }
  await fastify.prisma.apiToken.delete({ where: { id: oldest.id } });
}

export async function createManualToken(
  fastify: FastifyInstance,
  userId: string,
  input: { name: string; scopes: unknown; expiresInDays?: number | null },
): Promise<{ token: string; summary: TokenSummary }> {
  const scopes = normalizeScopes(input.scopes);
  if (scopesEmpty(scopes)) throw new ValidationError('Pick at least one area the token may see.');
  await makeRoom(fastify, userId, false);
  const token = newRawToken();
  const row = await fastify.prisma.apiToken.create({
    data: {
      userId,
      name: input.name,
      kind: 'MANUAL',
      tokenHash: hashToken(token),
      scopes,
      expiresAt: input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 86_400_000) : null,
    },
  });
  return {
    token,
    summary: {
      id: row.id,
      name: row.name,
      kind: row.kind,
      scopes,
      clientName: null,
      expiresAt: row.expiresAt,
      lastUsedAt: null,
      createdAt: row.createdAt,
    },
  };
}

export async function revokeToken(fastify: FastifyInstance, userId: string, id: string) {
  const { count } = await fastify.prisma.apiToken.deleteMany({ where: { id, userId } });
  if (!count) throw new NotFoundError('Token');
}

/** The user and scopes behind a raw access token, or null. */
export async function resolveToken(fastify: FastifyInstance, raw: string): Promise<ResolvedToken | null> {
  if (!API_TOKEN_RE.test(raw)) return null;
  const row = await fastify.prisma.apiToken.findUnique({ where: { tokenHash: hashToken(raw) } });
  if (!row) return null;
  const t = Date.now();
  if (row.expiresAt && row.expiresAt.getTime() <= t) return null;
  if (row.connectionExpiresAt && row.connectionExpiresAt.getTime() <= t) return null;
  if (!row.lastUsedAt || t - row.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
    await fastify.prisma.apiToken
      .update({ where: { id: row.id }, data: { lastUsedAt: new Date(t) } })
      .catch(() => {});
  }
  return { tokenId: row.id, userId: row.userId, scopes: normalizeScopes(row.scopes) };
}

// ─── OAuth connections ───────────────────────────────────────────

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresIn: number;
  scopes: TokenScopes;
}

/** A new connector connection, from an approved sign-in. */
export async function createOAuthConnection(
  fastify: FastifyInstance,
  input: {
    userId: string;
    clientId: string;
    clientName: string;
    scopes: TokenScopes;
    connectionDays: number | null;
    withRefresh: boolean;
  },
): Promise<IssuedTokens> {
  await makeRoom(fastify, input.userId, true);
  const accessToken = newRawToken();
  const refreshToken = input.withRefresh ? newRawToken() : null;
  const t = Date.now();
  const accessEnd = t + OAUTH_ACCESS_TTL_S * 1000;
  const connectionEnd = input.connectionDays ? t + input.connectionDays * 86_400_000 : null;
  await fastify.prisma.apiToken.create({
    data: {
      userId: input.userId,
      name: input.clientName,
      kind: 'OAUTH',
      tokenHash: hashToken(accessToken),
      scopes: input.scopes,
      clientId: input.clientId,
      clientName: input.clientName,
      refreshHash: refreshToken ? hashToken(refreshToken) : null,
      // Without a refresh token the connection is the access token.
      expiresAt: new Date(connectionEnd ? Math.min(accessEnd, connectionEnd) : accessEnd),
      connectionExpiresAt: refreshToken ? (connectionEnd ? new Date(connectionEnd) : null) : new Date(accessEnd),
    },
  });
  return { accessToken, refreshToken, expiresIn: OAUTH_ACCESS_TTL_S, scopes: input.scopes };
}

export type RefreshOutcome =
  | { ok: true; tokens: IssuedTokens }
  | { ok: false; reason: 'invalid' | 'reused' };

/** Swaps a refresh token for a new pair, on the same connection. */
export async function refreshOAuthConnection(
  fastify: FastifyInstance,
  rawRefresh: string,
  clientId: string,
): Promise<RefreshOutcome> {
  if (!API_TOKEN_RE.test(rawRefresh)) return { ok: false, reason: 'invalid' };
  const h = hashToken(rawRefresh);
  const row = await fastify.prisma.apiToken.findUnique({ where: { refreshHash: h } });
  const t = Date.now();
  if (!row) {
    // A rotated-out token. Within the grace minute two requests raced; after
    // it, someone holds a stolen copy, so the connection ends.
    const prev = await fastify.prisma.apiToken.findFirst({ where: { prevRefreshHash: h } });
    if (prev) {
      const rotated = prev.refreshRotatedAt?.getTime() ?? 0;
      if (t - rotated > REFRESH_GRACE_MS) {
        await fastify.prisma.apiToken.delete({ where: { id: prev.id } }).catch(() => {});
        return { ok: false, reason: 'reused' };
      }
    }
    return { ok: false, reason: 'invalid' };
  }
  if (row.kind !== 'OAUTH' || row.clientId !== clientId) return { ok: false, reason: 'invalid' };
  if (row.connectionExpiresAt && row.connectionExpiresAt.getTime() <= t) {
    await fastify.prisma.apiToken.delete({ where: { id: row.id } }).catch(() => {});
    return { ok: false, reason: 'invalid' };
  }
  const accessToken = newRawToken();
  const refreshToken = newRawToken();
  const accessEnd = t + OAUTH_ACCESS_TTL_S * 1000;
  const connEnd = row.connectionExpiresAt?.getTime();
  // Only the row still holding this refresh token may rotate it (two racing
  // requests: one wins, the other is "invalid" and retries with the new one).
  const { count } = await fastify.prisma.apiToken.updateMany({
    where: { id: row.id, refreshHash: h },
    data: {
      tokenHash: hashToken(accessToken),
      refreshHash: hashToken(refreshToken),
      prevRefreshHash: h,
      refreshRotatedAt: new Date(t),
      expiresAt: new Date(connEnd ? Math.min(accessEnd, connEnd) : accessEnd),
    },
  });
  if (!count) return { ok: false, reason: 'invalid' };
  const left = connEnd ? Math.max(1, Math.floor((Math.min(accessEnd, connEnd) - t) / 1000)) : OAUTH_ACCESS_TTL_S;
  return { ok: true, tokens: { accessToken, refreshToken, expiresIn: left, scopes: normalizeScopes(row.scopes) } };
}

/** RFC 7009: ends the connection a token (access or refresh) belongs to. Unknown tokens are fine. */
export async function revokeByRawToken(fastify: FastifyInstance, raw: string, clientId?: string) {
  if (!API_TOKEN_RE.test(raw)) return;
  const h = hashToken(raw);
  await fastify.prisma.apiToken.deleteMany({
    where: {
      kind: 'OAUTH',
      OR: [{ tokenHash: h }, { refreshHash: h }],
      ...(clientId ? { clientId } : {}),
    },
  });
}
