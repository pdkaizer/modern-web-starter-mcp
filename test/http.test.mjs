// The hosted entry point: a real MCP client talks to handleMcpRequest over
// Streamable HTTP. The client's fetch calls the handler directly, so no port
// or network is needed. Run with `npm test` (builds first).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { handleMcpRequest } from '../dist/entry/http.js';
import handler, { config } from '../netlify/functions/mcp.mjs';

const URL_ = 'https://mcp.modern-web-starter.com/mcp';

async function connect(fetchHandler = handleMcpRequest) {
  const transport = new StreamableHTTPClientTransport(new URL(URL_), {
    fetch: (url, init) => fetchHandler(new Request(url, init)),
  });
  const client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(transport);
  return client;
}

const text = (result) => result.content.map((c) => c.text).join('\n');

test('hosted: a client connects and lists the tools without the file tools', async () => {
  const client = await connect();
  const names = (await client.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(names, ['brand_tokens', 'check_css', 'find_token', 'gallery_markup', 'get_starter', 'read_docs']);
  assert.equal(client.getServerVersion().name, 'modern-web-starter');
  assert.equal(client.getServerVersion().version, JSON.parse(readFileSync('package.json', 'utf8')).version);
  await client.close();
});

test('hosted: tools, resources and prompts work, each request standing alone', async () => {
  const client = await connect();
  assert.match(text(await client.callTool({ name: 'find_token', arguments: { query: 'subtle border' } })), /--border-subtle/);
  assert.match(text(await client.callTool({ name: 'read_docs', arguments: { page: 'layers' } })), /# Cascade Layers/);
  const conventions = await client.readResource({ uri: 'modern-web-starter://conventions' });
  assert.match(conventions.contents[0].text, /@layer reset, tokens, base, components, utilities/);
  const prompts = (await client.listPrompts()).prompts.map((p) => p.name);
  assert.ok(prompts.includes('add-component'));
  await client.close();
});

test('hosted: create_project is not callable', async () => {
  const client = await connect();
  const result = await client.callTool({ name: 'create_project', arguments: { folder: '/tmp/x' } }).catch((e) => e);
  // Either an MCP error or an error result, but never a project.
  const message = result instanceof Error ? result.message : text(result);
  assert.match(message, /create_project/i);
  assert.ok(result instanceof Error || result.isError);
  await client.close();
});

test('hosted: no session ID, so any instance can answer the next request', async () => {
  const response = await handleMcpRequest(new Request(URL_, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'raw', version: '0' } },
    }),
  }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('mcp-session-id'), null);
  assert.match(response.headers.get('content-type'), /application\/json/);
  const body = await response.json();
  assert.equal(body.result.serverInfo.name, 'modern-web-starter');
});

test('hosted: GET and DELETE are refused; OPTIONS answers CORS', async () => {
  for (const method of ['GET', 'DELETE']) {
    const response = await handleMcpRequest(new Request(URL_, { method }));
    assert.equal(response.status, 405, method);
    assert.equal(response.headers.get('allow'), 'POST, OPTIONS');
  }
  const preflight = await handleMcpRequest(new Request(URL_, { method: 'OPTIONS' }));
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
  assert.match(preflight.headers.get('access-control-allow-headers'), /Mcp-Protocol-Version/);
});

test('Netlify function: serves the handler at /mcp with a rate limit', async () => {
  assert.equal(config.path, '/mcp');
  assert.equal(config.rateLimit.windowSize, 60);
  assert.ok(config.rateLimit.windowLimit > 0);
  assert.deepEqual(config.rateLimit.aggregateBy, ['ip', 'domain']);
  const client = await connect(handler);
  assert.ok((await client.listTools()).tools.length > 0);
  await client.close();
});
