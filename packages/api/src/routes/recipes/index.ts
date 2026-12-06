import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createRecipeSchema, updateRecipeSchema } from '@macrotracker/shared';
import * as recipeService from '../../services/recipe.service.js';

const paramsSchema = z.object({ id: z.string().uuid() });

export default async function recipeRoutes(fastify: FastifyInstance) {
  fastify.addHook('onRequest', fastify.authenticate);

  fastify.get('/recipes', async (request) => {
    const data = await recipeService.listRecipes(fastify, request.user.sub);
    return { data };
  });

  fastify.get('/recipes/:id', async (request) => {
    const { id } = paramsSchema.parse(request.params);
    const data = await recipeService.getRecipe(fastify, request.user.sub, id);
    return { data };
  });

  fastify.post('/recipes', async (request, reply) => {
    const body = createRecipeSchema.parse(request.body);
    const data = await recipeService.createRecipe(fastify, request.user.sub, body);
    reply.code(201).send({ data });
  });

  fastify.put('/recipes/:id', async (request) => {
    const { id } = paramsSchema.parse(request.params);
    const body = updateRecipeSchema.parse(request.body);
    const data = await recipeService.updateRecipe(fastify, request.user.sub, id, body);
    return { data };
  });

  fastify.delete('/recipes/:id', async (request, reply) => {
    const { id } = paramsSchema.parse(request.params);
    await recipeService.deleteRecipe(fastify, request.user.sub, id);
    reply.code(204).send();
  });
}
