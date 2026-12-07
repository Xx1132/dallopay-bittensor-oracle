// Minimal MCP server (JSON-RPC 2.0) shared by the Worker's POST /mcp
// (Streamable HTTP, JSON responses) and bin/mcp-stdio.mjs (stdio).
// Tools are designed to sit in front of Xx1132/dallopay-mcp: an agent calls
// `bittensor_risk_gate` first, only forwards an APPROVED payment to
// dallopay-mcp's `send_payment` with the returned memo, then proves it with
// `settled_with_subnet_proof`.

import { evaluate } from './pipeline.js';
import { verifyTx } from './verify.js';
import { PRESETS } from './presets.js';
import { SUBNETS, NETUIDS } from './subnets/registry.js';
import { finneySnapshot } from './finney.js';

export const PROTOCOL_VERSION = '2025-06-18';

export const TOOLS = [
  {
    name: 'bittensor_risk_gate',
    title: 'Bittensor 5-subnet settlement risk gate',
    description: 'Scores a stablecoin payment with five Bittensor subnets (SN64 Chutes context risk, SN22 Desearch OSINT, SN62 Ridges payload integrity, SN8 Taoshi market risk, SN34 BitMind media authenticity), anchors the verdict to a finalized Finney block, and fails closed. APPROVED returns bittensor_consensus_sha256 and the memo to put in the settlement calldata; BLOCKED returns reasons and an audit_sha256. Never send a payment that this tool did not approve.',
    inputSchema: {
      type: 'object',
      properties: {
        invoice: { type: 'object', description: 'Invoice: id, payee{name,domain,x,address}, amount, currency, description, agentInstructions, settlement{chain,token,to,amount,calldata,quote}, mcp{tool,arguments}, attachments[], history{typicalAmount}' },
        preset: { type: 'string', enum: Object.keys(PRESETS), description: 'Use a demo invoice instead of passing one' },
        require_live: { type: 'boolean', description: 'Block unless all five subnets answered with live inference (no deterministic fallback)' },
      },
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'settled_with_subnet_proof',
    title: 'Verify an on-chain settlement against its Bittensor consensus',
    description: 'Reads a Base Sepolia transaction, decodes its DPBT1 memo, checks it succeeded, and confirms the memo hash equals the expected bittensor_consensus_sha256 (and the re-hashed evaluation record when this oracle holds it).',
    inputSchema: {
      type: 'object',
      required: ['tx_hash'],
      properties: {
        tx_hash: { type: 'string', pattern: '^0x[0-9a-fA-F]{64}$' },
        expected_consensus_sha256: { type: 'string', pattern: '^[0-9a-f]{64}$' },
      },
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'get_subnet_matrix',
    title: 'Subnet integration matrix',
    description: 'Lists the five subnets, their pipeline stage and weight, and their live on-chain state at the latest finalized Finney block.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
];

export function summarize(result) {
  return {
    decision: result.decision,
    score: result.score,
    min_score: result.minScore,
    reasons: result.reasons,
    bittensor_consensus_sha256: result.bittensor_consensus_sha256,
    audit_sha256: result.audit_sha256,
    memo: result.memo,
    memo_hex: result.memo_hex,
    finney_anchor: result.anchor,
    live_subnets: result.liveCount,
    subnets: Object.fromEntries(Object.entries(result.stages).map(([k, s]) => [k, { mode: s.mode, score: s.score, flags: (s.flags || []).map((f) => `${f.severity}:${f.code}`) }])),
    next_step: result.decision === 'APPROVED'
      ? 'Forward to dallopay-mcp send_payment and put `memo_hex` in the transaction data (or after the ERC-20 transfer arguments), then call settled_with_subnet_proof.'
      : 'Do not pay. Show the reasons to the user. The audit_sha256 can be anchored on-chain as a refusal record.',
  };
}

async function callTool(name, args, deps) {
  if (name === 'bittensor_risk_gate') {
    const invoice = args?.invoice || PRESETS[args?.preset]?.invoice;
    if (!invoice) throw Object.assign(new Error('Pass `invoice` or a known `preset`'), { invalid: true });
    return summarize(await evaluate(invoice, { fetch: deps.fetch, env: deps.env, requireLive: Boolean(args.require_live) }));
  }
  if (name === 'settled_with_subnet_proof') {
    return verifyTx({ fetch: deps.fetch, rpc: deps.env.BASE_SEPOLIA_RPC_URL || 'https://sepolia.base.org', txHash: args?.tx_hash, expected: args?.expected_consensus_sha256 });
  }
  if (name === 'get_subnet_matrix') {
    const snap = await finneySnapshot({ fetch: deps.fetch, url: deps.env.FINNEY_RPC_URL || 'https://entrypoint-finney.opentensor.ai', netuids: NETUIDS });
    return { anchor: snap.anchor, subnets: SUBNETS.map((s) => ({ ...s, chain: snap.subnets[s.netuid] })) };
  }
  throw Object.assign(new Error(`Unknown tool ${name}`), { invalid: true });
}

export async function handleMcp(message, deps) {
  const { id, method, params } = message || {};
  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, msg) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message: msg } });
  if (message?.jsonrpc !== '2.0' || typeof method !== 'string') return fail(-32600, 'Invalid Request');
  if (id === undefined) return null; // notification
  switch (method) {
    case 'initialize':
      return reply({ protocolVersion: PROTOCOL_VERSION, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'dallopay-bittensor-oracle', version: '0.2.0' }, instructions: 'Call bittensor_risk_gate before any payment. Only APPROVED payments may be sent; include the returned memo in the settlement.' });
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: TOOLS });
    case 'tools/call': {
      try {
        const out = await callTool(params?.name, params?.arguments || {}, deps);
        return reply({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out, isError: false });
      } catch (error) {
        if (error.invalid) return fail(-32602, error.message);
        return reply({ content: [{ type: 'text', text: `Error: ${error.message}` }], isError: true });
      }
    }
    default:
      return fail(-32601, `Method not found: ${method}`);
  }
}
