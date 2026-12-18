// Hosted entry points: https://mcp.modern-web-starter.com/mcp (the MCP server)
// and /starter.zip (the downloads get_starter links to).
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
import { buildStarter, decodeSite, starterFolder, starterZip } from '../core/starter.js';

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

  const server = createServer({ fileAccess: false, origin: new URL(request.url).origin });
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

/**
 * GET /starter.zip?site=…: the new project get_starter described, as a zip.
 * The link holds every detail, so any instance can build it.
 */
export async function handleStarterRequest(request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed. Open this link in a browser, or download it with curl.\n', { status: 405, headers: { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  try {
    const site = decodeSite(new URL(request.url).searchParams.get('site'));
    const body = starterZip(site, buildStarter(site));
    return new Response(request.method === 'HEAD' ? null : new Blob([body as Uint8Array<ArrayBuffer>]), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Length': String(body.length),
        'Content-Disposition': `attachment; filename="${starterFolder(site.siteName)}.zip"`,
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (error) {
    return new Response(`${(error as Error).message}\n`, { status: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' } });
  }
}
