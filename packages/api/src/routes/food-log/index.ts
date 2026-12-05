import type { FastifyInstance } from 'fastify';
import {
  createFoodLogSchema,
  updateFoodLogSchema,
  foodLogQuerySchema,
  foodLogRangeSchema,
  copyDaySchema,
} from '@macrotracker/shared';
import { z } from 'zod';
import * as foodLogService from '../../services/food-log.service.js';

const frequentQuerySchema = z.object({
  mealType: z.enum(['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK']).optional(),
  days: z.coerce.number().int().min(1).max(365).default(30),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

const recentQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export default async function foodLogRoutes(fastify: FastifyInstance) {
  fastify.addHook('onRequest', fastify.authenticate);

  fastify.get('/food-log', async (request) => {
    const { date } = foodLogQuerySchema.parse(request.query);
    const entries = await foodLogService.getLogByDate(fastify, request.user.sub, date);
    return { data: entries };
  });

  fastify.get('/food-log/summary', async (request) => {
    const { date } = foodLogQuerySchema.parse(request.query);
    const summary = await foodLogService.getDailySummary(fastify, request.user.sub, date);
    return { data: summary };
  });

  fastify.get('/food-log/range', async (request) => {
    const { from, to } = foodLogRangeSchema.parse(request.query);
    const range = await foodLogService.getLogRange(fastify, request.user.sub, from, to);
    return { data: range };
  });

  // Copy a whole day (Dashboard calendar: "Copy this day to today").
  fastify.post('/food-log/copy', async (request, reply) => {
    const { fromDate, toDate } = copyDaySchema.parse(request.body);
    const result = await foodLogService.copyDay(fastify, request.user.sub, fromDate, toDate);
    return reply.status(201).send({ data: result });
  });

  // mealType is optional: without it, frequency is across all meals.
  fastify.get('/food-log/frequent', async (request) => {
    const { mealType, days, limit } = frequentQuerySchema.parse(request.query);
    const data = await foodLogService.getFrequentFoods(fastify, request.user.sub, mealType, days, limit);
    return { data };
  });

  fastify.get('/food-log/recent', async (request) => {
    const { limit } = recentQuerySchema.parse(request.query);
    const data = await foodLogService.getRecentFoods(fastify, request.user.sub, limit);
    return { data };
  });

  fastify.get('/food-log/export', async (request) => {
    const { from, to } = foodLogRangeSchema.parse(request.query);
    const entries = await foodLogService.getLogEntriesForExport(fastify, request.user.sub, from, to);
    return { data: entries };
  });

  fastify.post('/food-log', async (request, reply) => {
    const body = createFoodLogSchema.parse(request.body);
    const entry = await foodLogService.createLogEntry(fastify, request.user.sub, body);
    reply.code(201).send({ data: entry });
  });

  fastify.patch('/food-log/:id', async (request) => {
    const { id } = request.params as { id: string };
    const body = updateFoodLogSchema.parse(request.body);
    const entry = await foodLogService.updateLogEntry(fastify, request.user.sub, id, body);
    return { data: entry };
  });

  fastify.delete('/food-log/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    await foodLogService.deleteLogEntry(fastify, request.user.sub, id);
    reply.code(204).send();
  });
}
