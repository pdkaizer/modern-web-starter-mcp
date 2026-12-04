#!/usr/bin/env node
// Local entry point: the npm package. Runs the server over stdio, with tools
// that may read and write the reader's files.
//
// stdout carries the MCP protocol, so never console.log here: use console.error.

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from '../core/server.js';

const server = createServer({ fileAccess: true });
await server.connect(new StdioServerTransport());
console.error('Modern Web Starter MCP server running (stdio).');
