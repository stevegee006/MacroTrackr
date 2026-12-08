import { buildMcpApp } from './mcp-app.js';
import { env } from './config/env.js';

async function main() {
  const app = await buildMcpApp();
  try {
    await app.listen({ port: env.MCP_PORT, host: '0.0.0.0' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

main();
