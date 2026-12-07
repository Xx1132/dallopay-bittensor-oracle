import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMcp, TOOLS } from '../src/mcp.js';
import worker from '../src/worker.js';
import { PROOFS } from '../src/proofs.js';
import { hashOf } from '../src/canonical.js';
import { parseMemo, toHexData, settlementMemo } from '../src/memo.js';
import { makeFetch, reset } from './helpers.mjs';

const call = (method, params, id = 1) => ({ jsonrpc: '2.0', id, method, params });

test('MCP: initialize, list and the risk gate tool', async () => {
  reset();
  const deps = { fetch: makeFetch(), env: {} };
  const init = await handleMcp(call('initialize', { protocolVersion: '2025-06-18' }), deps);
  assert.equal(init.result.serverInfo.name, 'dallopay-bittensor-oracle');
  const list = await handleMcp(call('tools/list'), deps);
  assert.deepEqual(list.result.tools.map((t) => t.name), ['bittensor_risk_gate', 'settled_with_subnet_proof', 'get_subnet_matrix']);
  assert.equal(TOOLS.length, 3);

  const blocked = await handleMcp(call('tools/call', { name: 'bittensor_risk_gate', arguments: { preset: 'injection-fraud' } }), deps);
  assert.equal(blocked.result.structuredContent.decision, 'BLOCKED');
  assert.match(blocked.result.structuredContent.next_step, /Do not pay/);

  reset();
  const ok = await handleMcp(call('tools/call', { name: 'bittensor_risk_gate', arguments: { preset: 'b2b-invoice' } }), deps);
  assert.equal(ok.result.structuredContent.decision, 'APPROVED');
  assert.match(ok.result.structuredContent.memo, /^DPBT1\|SETTLE\|INV-2026-1207\|[0-9a-f]{64}$/);

  assert.equal((await handleMcp(call('tools/call', { name: 'nope' }), deps)).error.code, -32602);
  assert.equal((await handleMcp(call('tools/call', { name: 'bittensor_risk_gate', arguments: {} }), deps)).error.code, -32602);
  assert.equal(await handleMcp({ jsonrpc: '2.0', method: 'notifications/initialized' }, deps), null);
  assert.equal((await handleMcp({ method: 'x' }, deps)).error.code, -32600);
  assert.equal((await handleMcp(call('unknown/method'), deps)).error.code, -32601);
});

test('MCP: settled_with_subnet_proof reads the tx and checks the memo hash', async () => {
  const h = 'c'.repeat(64);
  const txHash = '0x' + '1'.repeat(64);
  const fetch = makeFetch({ tx: { tx: { input: toHexData(settlementMemo('INV-1', h)), from: '0x' + 'a'.repeat(40), to: '0x' + 'b'.repeat(40), value: '0xe8d4a51000' }, receipt: { status: '0x1', blockNumber: '0xf0' } } });
  const out = await handleMcp(call('tools/call', { name: 'settled_with_subnet_proof', arguments: { tx_hash: txHash, expected_consensus_sha256: h } }), { fetch, env: {} });
  const v = out.result.structuredContent;
  assert.equal(v.verified, true);
  assert.equal(v.kind, 'SETTLE');
  assert.equal(v.confirmations, 17);
  assert.equal(v.valueWei, '1000000000000');

  const wrong = await handleMcp(call('tools/call', { name: 'settled_with_subnet_proof', arguments: { tx_hash: txHash, expected_consensus_sha256: 'd'.repeat(64) } }), { fetch, env: {} });
  assert.equal(wrong.result.structuredContent.verified, false);

  const missing = await handleMcp(call('tools/call', { name: 'settled_with_subnet_proof', arguments: { tx_hash: txHash } }), { fetch: makeFetch(), env: {} });
  assert.equal(missing.result.structuredContent.error, 'TX_NOT_FOUND');
});

test('verify: memo nested in a smart-account call, recipient balance checked in that block', async () => {
  const { verifyTx } = await import('../src/verify.js');
  const h = 'e'.repeat(64);
  const txHash = '0x' + '2'.repeat(64);
  const nested = '0xcef6d209' + '00'.repeat(96) + toHexData(settlementMemo('INV-9', h)).slice(2) + '00'.repeat(40);
  const proof = { to: '0x' + '9'.repeat(40), valueWei: '1000000000000', record: null };
  const tx = { tx: { input: nested, from: '0x' + 'a'.repeat(40), to: '0x' + 'd'.repeat(40), value: '0x0' }, receipt: { status: '0x1', blockNumber: '0xf0' } };
  const ok = await verifyTx({ fetch: makeFetch({ tx, balances: { '0xef': '0x0', '0xf0': '0xe8d4a51000' } }), rpc: 'https://sepolia.base.org', txHash, expected: h, proof });
  assert.equal(ok.verified, true);
  assert.equal(ok.execution, 'smart-account');
  assert.equal(ok.checks.memo_nested_in_smart_account_call, true);
  assert.equal(ok.checks.recipient_received_value, true);
  const none = await verifyTx({ fetch: makeFetch({ tx }), rpc: 'https://sepolia.base.org', txHash, expected: h, proof });
  assert.equal(none.checks.recipient_received_value, false);
  assert.equal(none.verified, false);
});

test('Worker routes: dashboard, evaluate, MCP over HTTP, 404', async () => {
  reset();
  const original = globalThis.fetch;
  globalThis.fetch = makeFetch();
  try {
    const env = { FINNEY_RPC_URL: 'https://entrypoint-finney.opentensor.ai', BASE_SEPOLIA_RPC_URL: 'https://sepolia.base.org', CHUTES_API_KEY: '' };
    const home = await worker.fetch(new Request('https://x.dev/'), env);
    const html = await home.text();
    assert.match(html, /Preset 1 · Normal B2B invoice/);
    assert.match(html, /Preset 2 · Fraud \+ prompt injection/);
    assert.match(home.headers.get('content-security-policy'), /frame-ancestors 'none'/);

    const ev = await worker.fetch(new Request('https://x.dev/api/evaluate', { method: 'POST', body: JSON.stringify({ preset: 'injection-fraud' }) }), env);
    assert.equal((await ev.json()).decision, 'BLOCKED');

    const bad = await worker.fetch(new Request('https://x.dev/api/evaluate', { method: 'POST', body: '{' }), env);
    assert.equal(bad.status, 400);

    const matrix = await (await worker.fetch(new Request('https://x.dev/api/subnets'), env)).json();
    assert.equal(matrix.subnets.length, 5);
    assert.ok(matrix.subnets.every((s) => s.chain.registered));
    assert.equal(matrix.subnets.find((s) => s.netuid === 64).liveConfigured, false);

    const mcp = await worker.fetch(new Request('https://x.dev/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/list' }) }), env);
    assert.equal((await mcp.json()).id, 7);
    const note = await worker.fetch(new Request('https://x.dev/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }), env);
    assert.equal(note.status, 202);

    assert.equal((await worker.fetch(new Request('https://x.dev/nope'), env)).status, 404);
  } finally {
    globalThis.fetch = original;
  }
});

test('recorded on-chain proofs re-hash to the digest in their memo', async (t) => {
  const entries = Object.values(PROOFS).filter(Boolean);
  if (!entries.length) return t.skip('no proof transactions recorded yet');
  for (const p of entries) {
    assert.equal(await hashOf(p.record), p.digest);
    const memo = parseMemo(toHexData(p.memo));
    assert.equal(memo.hash, p.digest);
    assert.equal(memo.kind, p.kind);
    assert.equal(p.record.decision, p.kind === 'SETTLE' ? 'APPROVED' : 'BLOCKED');
    assert.equal(p.memoHex, toHexData(p.memo));
    if (p.txHash !== null) assert.match(p.txHash, /^0x[0-9a-f]{64}$/);
  }
});

test('anchor page offers a wallet send for each frozen proof', async () => {
  const res = await worker.fetch(new Request('https://x.dev/anchor'), {});
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(html, /eth_sendTransaction/);
  assert.match(html, /0x14a34/);
  assert.doesNotMatch(html, /privateKey|eth_sign\b/);
});
