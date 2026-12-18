// Netlify Function: the hosted MCP server at /mcp. The server itself is in
// src/entry/http.ts, compiled to dist/ by the build command in netlify.toml.

import { handleMcpRequest } from '../../dist/entry/http.js';

export default (request) => handleMcpRequest(request);

// Netlify reads this object when it deploys, so it must stay a plain literal.
// Rate limits for functions can only be set here, not in netlify.toml.
export const config = {
  path: '/mcp',
  rateLimit: {
    // One conversation sends a handful of requests, so 60 a minute from one
    // address is generous for people and still stops a runaway client.
    windowLimit: 60,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};
