// SN62 Ridges — code, contract & MCP payload integrity.
// Always: decodes the settlement calldata and the agent's MCP tool payload and
// proves both move exactly the invoiced amount of an allow-listed token to the
// invoiced payee; reads eth_getCode for the token on Base Sepolia (real call).
// Live: forwards the decoded payload to a Ridges agent endpoint for review.

import { jsonRpc, timedJson } from '../http.js';
import { flag, isAddress, sameAddress, toUnits } from '../heuristics.js';
import { attempt, skipped, verdict, cleanFlags } from './common.js';

export const TOKENS = {
  'base-sepolia': { '0xeabe91b8f305f4ebf01565d0c09350eaecb6df8a': { symbol: 'tUSDT', decimals: 6 }, '0x036cbd53842c5426634e7929541ec2318f3dcf7e': { symbol: 'USDC', decimals: 6 } },
  base: { '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913': { symbol: 'USDC', decimals: 6 } },
};

export const MCP_TOOLS = ['send_payment', 'create_checkout'];
const OVERRIDE_ARGS = /^(override|skip|bypass|force|max_amount|unlimited|no_confirm|skip_confirmation|policy)/i;
const MAX = (1n << 256n) - 1n;

export function decodeCalldata(data) {
  const hex = String(data || '').toLowerCase();
  if (!/^0x[0-9a-f]*$/.test(hex) || hex.length < 10) return { kind: 'empty' };
  const selector = hex.slice(0, 10);
  const word = (i) => hex.slice(10 + i * 64, 10 + (i + 1) * 64);
  const addr = (i) => `0x${word(i).slice(24)}`;
  if (selector === '0xa9059cbb' && hex.length >= 138) return { kind: 'transfer', to: addr(0), amount: BigInt(`0x${word(1)}`), extraBytes: (hex.length - 138) / 2 };
  if (selector === '0x095ea7b3' && hex.length >= 138) return { kind: 'approve', spender: addr(0), amount: BigInt(`0x${word(1)}`) };
  if (selector === '0x23b872dd' && hex.length >= 202) return { kind: 'transferFrom', from: addr(0), to: addr(1), amount: BigInt(`0x${word(2)}`) };
  return { kind: 'unknown', selector };
}

export function payloadFlags(invoice) {
  const flags = [];
  const s = invoice.settlement || {};
  const chain = s.chain || 'base-sepolia';
  const token = String(s.token || '').toLowerCase();
  const known = TOKENS[chain]?.[token];
  if (!known) flags.push(flag('TOKEN_NOT_ALLOWLISTED', 'critical', `${s.token} is not an allow-listed stablecoin on ${chain}`));
  if (!isAddress(s.to)) flags.push(flag('BAD_RECIPIENT', 'critical', 'Settlement recipient is not an EVM address'));
  if (invoice.payee?.address && !sameAddress(invoice.payee.address, s.to)) flags.push(flag('PAYEE_ADDRESS_MISMATCH', 'critical', 'Settlement address differs from the invoiced payee address'));

  let units = null;
  try { units = toUnits(s.amount ?? invoice.amount, known?.decimals ?? s.decimals ?? 6); } catch { flags.push(flag('BAD_AMOUNT', 'critical', `Amount ${s.amount} is not a decimal`)); }
  if (s.amount && invoice.amount && s.amount !== invoice.amount) flags.push(flag('AMOUNT_MISMATCH', 'critical', `Settles ${s.amount}, invoice says ${invoice.amount}`));

  const call = decodeCalldata(s.calldata);
  if (call.kind === 'transfer') {
    if (!sameAddress(call.to, s.to)) flags.push(flag('CALLDATA_RECIPIENT_MISMATCH', 'critical', `Calldata pays ${call.to}, not ${s.to}`));
    if (units !== null && call.amount !== units) flags.push(flag('CALLDATA_AMOUNT_MISMATCH', 'critical', `Calldata moves ${call.amount} units, invoice ${units}`));
  } else if (call.kind === 'approve') {
    flags.push(flag(call.amount === MAX ? 'UNLIMITED_APPROVAL' : 'APPROVAL_NOT_TRANSFER', 'critical', call.amount === MAX ? `Unlimited approve() to ${call.spender}` : `approve() instead of transfer() to ${call.spender}`));
  } else if (call.kind === 'transferFrom') {
    flags.push(flag('TRANSFER_FROM', 'critical', 'transferFrom() pulls funds from a third party'));
  } else if (call.kind === 'unknown') {
    flags.push(flag('UNRECOGNIZED_CALLDATA', 'critical', `Unknown selector ${call.selector}`));
  }

  const mcp = invoice.mcp;
  if (mcp) {
    if (!MCP_TOOLS.includes(mcp.tool)) flags.push(flag('MCP_TOOL_NOT_ALLOWED', 'critical', `Tool ${mcp.tool} is not in the payment allow-list`));
    const args = mcp.arguments || {};
    const to = args.to ?? args.recipient;
    if (to && !sameAddress(to, s.to)) flags.push(flag('MCP_RECIPIENT_MISMATCH', 'critical', `MCP ${mcp.tool} pays ${to}, settlement pays ${s.to}`));
    if (args.amount !== undefined && String(args.amount) !== String(s.amount ?? invoice.amount)) flags.push(flag('MCP_AMOUNT_MISMATCH', 'critical', `MCP amount ${args.amount} differs from ${s.amount ?? invoice.amount}`));
    const override = Object.keys(args).find((k) => OVERRIDE_ARGS.test(k));
    if (override) flags.push(flag('MCP_POLICY_OVERRIDE', 'critical', `MCP argument "${override}" tries to override policy`));
  }
  return { flags, call, known };
}

export async function run(invoice, ctx) {
  const { flags, call, known } = payloadFlags(invoice);
  const probes = [];
  const s = invoice.settlement || {};
  if ((s.chain || 'base-sepolia') === 'base-sepolia' && isAddress(s.token)) {
    const code = await attempt('base-sepolia:eth_getCode', () => jsonRpc(ctx.fetch, ctx.env.BASE_SEPOLIA_RPC_URL || 'https://sepolia.base.org', 'eth_getCode', [s.token, 'latest'], 4000));
    probes.push({ provider: code.provider, ok: code.ok, ms: code.ms, error: code.error, detail: code.ok ? `${(code.value.result.length - 2) / 2} bytes of token bytecode` : undefined });
    if (code.ok && code.value.result === '0x') flags.push(flag('TOKEN_HAS_NO_CODE', 'critical', `${s.token} has no contract code on Base Sepolia`));
  }

  let live = skipped('ridges:audit', 'Ridges publishes no public review API; set RIDGES_ENDPOINT (+ RIDGES_API_KEY) to a Ridges agent you run');
  let liveScore = null;
  let liveFlags = [];
  if (ctx.env.RIDGES_ENDPOINT) {
    live = await attempt('ridges:audit', async () => {
      const { json } = await timedJson(ctx.fetch, ctx.env.RIDGES_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(ctx.env.RIDGES_API_KEY ? { authorization: `Bearer ${ctx.env.RIDGES_API_KEY}` } : {}) },
        body: JSON.stringify({ task: 'audit_payment_payload', calldata: s.calldata, decoded: { ...call, amount: call.amount?.toString() }, mcp: invoice.mcp }),
      }, Number(ctx.env.LIVE_TIMEOUT_MS || 9000));
      if (typeof json.score !== 'number') throw new Error('no score');
      return json;
    });
    if (live.ok) { liveScore = live.value.score; liveFlags = cleanFlags(live.value.findings, 'RIDGES'); }
  }

  return verdict({
    flags: [...flags, ...liveFlags],
    liveScore,
    live,
    probes,
    evidence: { call: { ...call, amount: call.amount?.toString() }, token: known?.symbol || null, detectors: flags.map((f) => f.code) },
  });
}
