import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { TOKEN_AREAS } from '@macrotracker/shared';
import { env } from '../../config/env.js';
import * as tokenService from '../../services/api-token.service.js';

const level = z.enum(['off', 'view', 'change']);
const createSchema = z.object({
  name: z.string().trim().min(1).max(100),
  scopes: z.object(Object.fromEntries(TOKEN_AREAS.map((a) => [a, level])) as Record<(typeof TOKEN_AREAS)[number], typeof level>),
  expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
});

/** Settings → AI assistants: tokens and connected assistants. */
export default async function apiTokenRoutes(fastify: FastifyInstance) {
  fastify.addHook('onRequest', fastify.authenticate);

  fastify.get('/api-tokens', async (request) => ({
    data: await tokenService.listTokens(fastify, request.user.sub),
    // The MCP container is reached through the web domain (docs/MCP.md).
    // From here rather than the page's own address: in the iOS app that is
    // capacitor://localhost.
    meta: { mcpUrl: `${env.FRONTEND_URL.replace(/\/+$/, '')}/mcp` },
  }));

  fastify.post('/api-tokens', async (request, reply) => {
    const input = createSchema.parse(request.body);
    const { token, summary } = await tokenService.createManualToken(fastify, request.user.sub, input);
    return reply.status(201).send({ data: { token, ...summary } });
  });

  fastify.delete('/api-tokens/:id', async (request, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    await tokenService.revokeToken(fastify, request.user.sub, id);
    return reply.status(204).send();
  });
}
