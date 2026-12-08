import crypto from 'crypto';
import dns from 'dns';
import https from 'https';
import type { FastifyInstance } from 'fastify';
import { acceptableRedirect, isPrivateAddress } from './oauth-core.js';

// Who an assistant is. Two ways in, as Claude and ChatGPT support them:
// - Client ID Metadata Documents: the client_id is an https URL whose JSON
//   names the client and its redirects. Fetched from the public internet
//   only, small and quick, cached an hour. Nothing piles up here.
// - Dynamic Client Registration (RFC 7591): the client posts its details and
//   gets an id. Kept in Redis for 30 days from last use.
// Public clients only (no secrets): PKCE is what proves the sign-in.

export interface OAuthClient {
  clientId: string;
  name: string;
  redirectUris: string[];
}

const DCR_TTL_S = 30 * 24 * 60 * 60;
const CIMD_TTL_S = 60 * 60;
const CIMD_MAX_BYTES = 5 * 1024;
const CIMD_TIMEOUT_MS = 5000;

const dcrKey = (id: string) => `oauth:client:${id}`;
const cimdKey = (url: string) => `oauth:cimd:${crypto.createHash('sha256').update(url).digest('hex')}`;

export class ClientError extends Error {}

function cleanName(raw: unknown, fallback: string) {
  const s = typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '';
  return (s || fallback).slice(0, 100);
}

function cleanRedirects(raw: unknown): string[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 10) throw new ClientError('redirect_uris must list 1 to 10 addresses');
  const uris = raw.map(String);
  const bad = uris.find((u) => !acceptableRedirect(u));
  if (bad) throw new ClientError(`redirect_uri not allowed: ${bad} (https, or http on localhost)`);
  return uris;
}

/** RFC 7591 registration. */
export async function registerClient(fastify: FastifyInstance, body: Record<string, unknown>): Promise<OAuthClient> {
  const method = body.token_endpoint_auth_method ?? 'none';
  if (method !== 'none') throw new ClientError('Only public clients (token_endpoint_auth_method "none") are supported');
  const grants = Array.isArray(body.grant_types) ? body.grant_types.map(String) : ['authorization_code'];
  if (grants.some((g) => g !== 'authorization_code' && g !== 'refresh_token')) {
    throw new ClientError('Only the authorization_code and refresh_token grants are supported');
  }
  const client: OAuthClient = {
    clientId: 'mtc_' + crypto.randomBytes(16).toString('base64url'),
    name: cleanName(body.client_name, 'AI assistant'),
    redirectUris: cleanRedirects(body.redirect_uris),
  };
  await fastify.redis.set(dcrKey(client.clientId), JSON.stringify(client), 'EX', DCR_TTL_S);
  return client;
}

/** A lookup that refuses private addresses, so the fetch can't be pointed inside the network. */
const publicLookup: typeof dns.lookup = ((hostname: string, options: any, cb: any) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses: dns.LookupAddress[]) => {
    if (err) return cb(err);
    const list = Array.isArray(addresses) ? addresses : [];
    if (!list.length || list.some((a) => isPrivateAddress(a.address))) {
      return cb(new Error('client_id host is not on the public internet'));
    }
    if (options?.all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
}) as any;

function fetchSmallJson(url: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { lookup: publicLookup, timeout: CIMD_TIMEOUT_MS, headers: { Accept: 'application/json' } },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new ClientError(`client_id document answered ${res.statusCode}`));
        }
        let size = 0;
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => {
          size += c.length;
          if (size > CIMD_MAX_BYTES) {
            req.destroy();
            reject(new ClientError('client_id document is too large'));
          } else chunks.push(c);
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch {
            reject(new ClientError('client_id document is not JSON'));
          }
        });
      },
    );
    req.on('timeout', () => req.destroy(new ClientError('client_id document took too long')));
    req.on('error', (e) => reject(e instanceof ClientError ? e : new ClientError(e.message)));
  });
}

async function metadataClient(fastify: FastifyInstance, url: string): Promise<OAuthClient> {
  const cached = await fastify.redis.get(cimdKey(url));
  if (cached) return JSON.parse(cached);
  const u = new URL(url);
  if (u.protocol !== 'https:' || u.pathname === '/' || u.hash || u.username) throw new ClientError('client_id must be an https URL with a path');
  const doc = (await fetchSmallJson(url)) as Record<string, unknown>;
  if (!doc || doc.client_id !== url) throw new ClientError('client_id document does not name itself');
  if ((doc.token_endpoint_auth_method ?? 'none') !== 'none') throw new ClientError('Only public clients are supported');
  const client: OAuthClient = {
    clientId: url,
    name: cleanName(doc.client_name, u.hostname),
    redirectUris: cleanRedirects(doc.redirect_uris),
  };
  await fastify.redis.set(cimdKey(url), JSON.stringify(client), 'EX', CIMD_TTL_S);
  return client;
}

/** The client behind a client_id, or a ClientError saying why not. */
export async function getClient(fastify: FastifyInstance, clientId: string): Promise<OAuthClient> {
  if (!clientId) throw new ClientError('client_id is missing');
  if (clientId.startsWith('https://')) return metadataClient(fastify, clientId);
  const raw = await fastify.redis.get(dcrKey(clientId));
  if (!raw) throw new ClientError('Unknown client_id. Register again.');
  await fastify.redis.expire(dcrKey(clientId), DCR_TTL_S);
  return JSON.parse(raw);
}
