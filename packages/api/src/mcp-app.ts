import Fastify from 'fastify';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import prismaPlugin from './plugins/prisma.js';
import redisPlugin from './plugins/redis.js';
import { mcpRootRoutes } from './routes/oauth-server/index.js';
import { errorHandler } from './utils/error-handler.js';
import { logger } from './utils/logger.js';

/**
 * The AI assistant server (docs/MCP.md), run as its own container: /mcp, the
 * connector sign-in at /oauth/*, and its /.well-known/ discovery documents.
 * The web container forwards those paths here, so the address people paste
 * is on the web domain. It shares the database and Redis with the API; the
 * API keeps the signed-in parts (the consent screen's calls, Settings'
 * token list).
 */
export async function buildMcpApp() {
  const app = Fastify({ loggerInstance: logger, trustProxy: true });

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(rateLimit, { global: true, max: 100, timeWindow: '1 minute' });
  await app.register(prismaPlugin);
  await app.register(redisPlugin);
  app.setErrorHandler(errorHandler);

  await app.register(mcpRootRoutes);
  return app;
}
