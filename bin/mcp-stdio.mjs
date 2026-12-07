#!/usr/bin/env node
// stdio transport for the same MCP tools the Worker serves at POST /mcp.
// Newline-delimited JSON-RPC on stdin/stdout; logs go to stderr.
import { createInterface } from 'node:readline';
import { handleMcp } from '../src/mcp.js';

const env = { ...process.env };
const rl = createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let message;
  try { message = JSON.parse(line); } catch {
    process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`);
    return;
  }
  const out = await handleMcp(message, { fetch, env });
  if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
});
process.stderr.write('dallopay-bittensor-oracle MCP (stdio) ready\n');
