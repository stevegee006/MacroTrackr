// The paths the web container sends to the MCP container (serve.mjs):
// /mcp, the connector sign-in under /oauth/, and its discovery documents.
// Not /oauth-callback (the app's own Google sign-in page) or other
// /.well-known/ files. Tested in src/lib/mcp-paths.test.ts.

const MCP_PATH =
  /^\/(mcp([/?]|$)|oauth\/|\.well-known\/(oauth-protected-resource|oauth-authorization-server|openid-configuration)([/?]|$))/;

/** @param {string} url a request URL's path and query */
export function isMcpPath(url) {
  return MCP_PATH.test(url);
}
