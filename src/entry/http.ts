// Hosted entry point: https://mcp.modern-web-starter.com/mcp
//
// Serves the same core as the npm package over Streamable HTTP, without the
// tools that touch the reader's disk (fileAccess: false). It runs as a Netlify
// Function (netlify/functions/mcp.mjs), but takes and returns Web-standard
// Request and Response objects, so it doesn't depend on Netlify.
//
// Stateless: every request gets a fresh server and transport, and no session
// ID. Nothing is stored between requests, so any function instance can answer.
// Replies are plain JSON rather than an event stream, since no tool sends
// progress updates.
//
// Readers connect by URL, for example:
//   claude mcp add --transport http modern-web-starter https://mcp.modern-web-starter.com/mcp

import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { createServer } from '../core/server.js';

// Browser-based clients, such as the MCP Inspector, need CORS. Everything is
// public and read-only, so any origin may call.
const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, Mcp-Protocol-Version, Mcp-Session-Id, Mcp-Method, Mcp-Name, Last-Event-ID',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, Mcp-Protocol-Version',
  'Access-Control-Max-Age': '86400',
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(CORS_HEADERS)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function methodNotAllowed(): Response {
  // A stateless server has no stream to open (GET) or session to end (DELETE).
  return Response.json(
    { jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed. Send MCP requests with POST.' }, id: null },
    { status: 405, headers: { Allow: 'POST, OPTIONS' } },
  );
}

export async function handleMcpRequest(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return withCors(new Response(null, { status: 204 }));
  if (request.method !== 'POST') return withCors(methodNotAllowed());

  const server = createServer({ fileAccess: false });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  try {
    await server.connect(transport);
    return withCors(await transport.handleRequest(request));
  } catch (error) {
    console.error('MCP request failed:', error);
    return withCors(Response.json(
      { jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null },
      { status: 500 },
    ));
  } finally {
    // The JSON reply is complete once handleRequest returns, so it's safe to close.
    await server.close();
  }
}
