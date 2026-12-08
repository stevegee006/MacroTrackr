// The web container's front door (Dockerfile). Next.js's standalone server
// runs in this process on an internal port; this listens on PORT and sends
// the AI assistant paths to the MCP container, the rest to Next.js, the way
// openGym's nginx does. That puts the MCP address on the web domain
// (docs/MCP.md). Next.js middleware can't do it: it would break the iOS
// app's static export, which shares this source.
//
// Host and X-Forwarded-Proto pass through unchanged: the MCP server derives
// its issuer and resource addresses from them.

import http from 'node:http';
import { isMcpPath } from './mcp-paths.mjs';

const PORT = Number(process.env.PORT || 3000);
const NEXT_PORT = Number(process.env.NEXT_INTERNAL_PORT || 3001);
// MCP_URL= (empty) turns the forwarding off; the paths then fall to Next.js (404).
const MCP_URL = process.env.MCP_URL === undefined ? 'http://mcp:3100' : process.env.MCP_URL.trim();

const mcp = MCP_URL ? new URL(MCP_URL) : null;
if (mcp && mcp.protocol !== 'http:') throw new Error(`MCP_URL must be an http:// address inside the stack, got ${MCP_URL}`);

function forward(req, res, { hostname, port }, name) {
  const headers = { ...req.headers };
  const ip = req.socket.remoteAddress ?? '';
  headers['x-forwarded-for'] = headers['x-forwarded-for'] ? `${headers['x-forwarded-for']}, ${ip}` : ip;
  headers['x-forwarded-proto'] ??= 'http';
  headers['x-forwarded-host'] ??= headers.host ?? '';

  const upstream = http.request({ hostname, port, method: req.method, path: req.url, headers }, (up) => {
    res.writeHead(up.statusCode ?? 502, up.statusMessage, up.headers);
    up.pipe(res);
  });
  upstream.on('error', (err) => {
    if (res.headersSent) return res.destroy(err);
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        error: {
          code: name === 'mcp' ? 'MCP_UNAVAILABLE' : 'WEB_UNAVAILABLE',
          message:
            name === 'mcp'
              ? 'The AI assistant server (the mcp container) is not reachable from the web container. Check that it is running, and MCP_URL.'
              : 'The web app is starting. Try again in a moment.',
        },
      }),
    );
  });
  req.pipe(upstream);
}

const nextTarget = { hostname: '127.0.0.1', port: NEXT_PORT };
const mcpTarget = mcp ? { hostname: mcp.hostname, port: Number(mcp.port || 80) } : null;

// Start Next.js's own server on the internal port, in this process.
process.env.PORT = String(NEXT_PORT);
process.env.HOSTNAME = '127.0.0.1';
await import('./packages/web/server.js');

http
  .createServer((req, res) => {
    if (mcpTarget && isMcpPath(req.url ?? '')) forward(req, res, mcpTarget, 'mcp');
    else forward(req, res, nextTarget, 'web');
  })
  .listen(PORT, '0.0.0.0', () => {
    console.log(`web on :${PORT}${mcpTarget ? `, AI assistant paths to ${MCP_URL}` : ''}`);
  });

process.on('SIGTERM', () => process.exit(0));
