import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import * as favoriteService from '../../services/favorite.service.js';

const paramsSchema = z.object({ foodId: z.string().uuid() });

export default async function favoriteRoutes(fastify: FastifyInstance) {
  fastify.addHook('onRequest', fastify.authenticate);

  fastify.get('/favorites', async (request) => {
    const data = await favoriteService.listFavorites(fastify, request.user.sub);
    return { data };
  });

  fastify.get('/favorites/ids', async (request) => {
    const data = await favoriteService.listFavoriteIds(fastify, request.user.sub);
    return { data };
  });

  fastify.put('/favorites/:foodId', async (request, reply) => {
    const { foodId } = paramsSchema.parse(request.params);
    await favoriteService.addFavorite(fastify, request.user.sub, foodId);
    reply.code(204).send();
  });

  fastify.delete('/favorites/:foodId', async (request, reply) => {
    const { foodId } = paramsSchema.parse(request.params);
    await favoriteService.removeFavorite(fastify, request.user.sub, foodId);
    reply.code(204).send();
  });
}
