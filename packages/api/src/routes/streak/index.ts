import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import * as streakService from '../../services/streak.service.js';

const todaySchema = z.object({ today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

export default async function streakRoutes(fastify: FastifyInstance) {
  fastify.addHook('onRequest', fastify.authenticate);

  fastify.get('/streak', async (request) => {
    const { today } = todaySchema.parse(request.query);
    return { data: await streakService.getStreak(fastify, request.user.sub, today) };
  });

  fastify.post('/streak/restore', async (request) => {
    const { today } = todaySchema.parse(request.body);
    return { data: await streakService.restoreStreak(fastify, request.user.sub, today) };
  });
}
