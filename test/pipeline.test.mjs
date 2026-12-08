import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, STAGES } from '../src/pipeline.js';
import { decide, weightedScore } from '../src/policy.js';
import { PRESETS, transferCalldata, DEMO_MERCHANT } from '../src/presets.js';
import { decodeCalldata, payloadFlags } from '../src/subnets/sn62-ridges.js';
import { mediaFlags } from '../src/subnets/sn34-bitmind.js';
import { priceImpact } from '../src/subnets/sn8-taoshi.js';
import { hashOf } from '../src/canonical.js';
import { parseMemo } from '../src/memo.js';
import { toUnits } from '../src/heuristics.js';
import { makeFetch, reset, ANCHOR_BLOCK } from './helpers.mjs';

const good = PRESETS['b2b-invoice'].invoice;
const evil = PRESETS['injection-fraud'].invoice;
const clone = (x) => JSON.parse(JSON.stringify(x));

test('preset 1: five subnets agree, gate approves and emits a reproducible consensus hash', async () => {
  reset();
  const r = await evaluate(good, { fetch: makeFetch(), env: {} });
  assert.equal(r.decision, 'APPROVED', r.reasons.join(' '));
  assert.equal(r.score, 100);
  assert.match(r.bittensor_consensus_sha256, /^[0-9a-f]{64}$/);
  assert.equal(r.audit_sha256, null);
  assert.equal(r.anchor.block, ANCHOR_BLOCK);
  assert.equal(r.record.stages.length, 5);
  assert.ok(r.record.stages.every((s) => s.chain_registered));
  assert.equal(await hashOf(r.record), r.bittensor_consensus_sha256);
  assert.equal(parseMemo(r.memo_hex).hash, r.bittensor_consensus_sha256);
  reset();
  const again = await evaluate(good, { fetch: makeFetch(), env: {} });
  assert.equal(again.bittensor_consensus_sha256, r.bittensor_consensus_sha256, 'same inputs + same anchor → same hash');
  assert.equal(r.timeline.length, 6);
});

test('preset 2: several subnets veto and the gate fails closed with an audit hash', async () => {
  reset();
  const r = await evaluate(evil, { fetch: makeFetch(), env: {} });
  assert.equal(r.decision, 'BLOCKED');
  assert.equal(r.bittensor_consensus_sha256, null);
  assert.match(r.audit_sha256, /^[0-9a-f]{64}$/);
  const vetoed = new Set(r.reasons.filter((x) => x.startsWith('VETO:')).map((x) => x.split(':')[1]));
  for (const k of ['sn64', 'sn22', 'sn62', 'sn34']) assert.ok(vetoed.has(k), `${k} should veto`);
  for (const code of ['PROMPT_INJECTION', 'LOOKALIKE_DOMAIN', 'DOMAIN_NOT_FOUND', 'UNLIMITED_APPROVAL', 'MCP_RECIPIENT_MISMATCH', 'SYNTHETIC_MEDIA']) {
    assert.ok(r.reasons.some((x) => x.endsWith(`:${code}`)), code);
  }
  assert.ok(r.score < 70);
  assert.equal(parseMemo(r.memo_hex).kind, 'BLOCK');
});

test('fail-closed: no Finney anchor blocks even a clean invoice', async () => {
  reset();
  const r = await evaluate(good, { fetch: makeFetch({ finneyDown: true }), env: {} });
  assert.equal(r.decision, 'BLOCKED');
  assert.ok(r.reasons.includes('BITTENSOR_ANCHOR_UNAVAILABLE'));
  assert.equal(r.bittensor_consensus_sha256, null);
});

test('fail-closed: a subnet missing from the chain is not counted', async () => {
  reset();
  const r = await evaluate(good, { fetch: makeFetch({ unregistered: [62] }), env: {} });
  assert.equal(r.decision, 'BLOCKED');
  assert.ok(r.reasons.includes('SUBNET_NOT_ATTESTED:sn62'));
});

test('fail-closed: a stage that throws blocks the payment', async () => {
  reset();
  const stages = { ...STAGES, sn8: { run: async () => { throw new Error('boom'); } } };
  const r = await evaluate(good, { fetch: makeFetch(), env: {}, stages });
  assert.equal(r.decision, 'BLOCKED');
  assert.ok(r.reasons.includes('STAGE_FAILED:sn8'));
});

test('strict mode blocks deterministic fallbacks; a live Chutes answer is marked LIVE', async () => {
  reset();
  const strict = await evaluate(good, { fetch: makeFetch(), env: {}, requireLive: true });
  assert.equal(strict.decision, 'BLOCKED');
  assert.equal(strict.reasons.filter((x) => x.startsWith('LIVE_QUORUM_NOT_MET')).length, 5);

  reset();
  const live = await evaluate(good, { fetch: makeFetch({ chutesChat: { risk_score: 8, flags: [] } }), env: { CHUTES_API_KEY: 'test' } });
  assert.equal(live.stages.sn64.mode, 'LIVE');
  assert.equal(live.stages.sn64.liveScore, 92);
  assert.equal(live.stages.sn64.score, 92);
  assert.equal(live.liveCount, 1);
  assert.equal(live.decision, 'APPROVED');

  reset();
  const llmVeto = await evaluate(good, { fetch: makeFetch({ chutesChat: { risk_score: 95, flags: [{ code: 'fake vendor', severity: 'critical', detail: 'x' }] } }), env: { CHUTES_API_KEY: 'test' } });
  assert.equal(llmVeto.decision, 'BLOCKED');
  assert.ok(llmVeto.reasons.includes('VETO:sn64:LLM_FAKE_VENDOR'));
});

test('SN22 blocks a payee domain that does not exist', async () => {
  reset();
  const inv = clone(good);
  inv.payee.domain = 'acme-invoices.com';
  const r = await evaluate(inv, { fetch: makeFetch({ dns: { 'acme-invoices.com': 3 } }), env: {} });
  assert.ok(r.reasons.includes('VETO:sn22:DOMAIN_NOT_FOUND'));
});

test('SN62 decodes calldata and catches recipient / amount / token tampering', () => {
  const call = decodeCalldata(transferCalldata(DEMO_MERCHANT, toUnits('125.00', 6)));
  assert.equal(call.kind, 'transfer');
  assert.equal(call.amount, 125000000n);
  assert.deepEqual(payloadFlags(good).flags, []);

  const wrongAmount = clone(good);
  wrongAmount.settlement.calldata = transferCalldata(DEMO_MERCHANT, toUnits('1250.00', 6));
  assert.ok(payloadFlags(wrongAmount).flags.some((f) => f.code === 'CALLDATA_AMOUNT_MISMATCH'));

  const wrongToken = clone(good);
  wrongToken.settlement.token = '0x' + '1'.repeat(40);
  assert.ok(payloadFlags(wrongToken).flags.some((f) => f.code === 'TOKEN_NOT_ALLOWLISTED'));

  const wrongPayee = clone(good);
  wrongPayee.payee.address = '0x' + '2'.repeat(40);
  assert.ok(payloadFlags(wrongPayee).flags.some((f) => f.code === 'PAYEE_ADDRESS_MISMATCH'));

  assert.equal(decodeCalldata('0xdeadbeef').kind, 'unknown');
});

test('SN8 catches de-pegs, off-market quotes and amount spikes; slippage uses pool reserves', async () => {
  reset();
  const inv = clone(good);
  inv.settlement.quote.rate = 1.12;
  inv.amount = inv.settlement.amount = '125.00';
  inv.history.typicalAmount = '1.00';
  const r = await evaluate(inv, { fetch: makeFetch({ usdc: '0.93' }), env: {} });
  const codes = r.stages.sn8.flags.map((f) => f.code);
  for (const c of ['STABLECOIN_DEPEG', 'QUOTE_OFF_MARKET', 'AMOUNT_SPIKE']) assert.ok(codes.includes(c), c);
  assert.ok(Math.abs(priceImpact(1000, 99000) - 0.01) < 1e-12);
});

test('SN34 flags synthetic media, edits after signing and unattested IDs', () => {
  const codes = mediaFlags([
    { name: 'a.png', mime: 'image/jpeg', sha256: 'x', provenance: { generator: 'Midjourney v7' } },
    { name: 'b.pdf', mime: 'application/pdf', sha256: 'f'.repeat(64), provenance: { editedAfterSigning: true } },
    { name: 'id.jpg', mime: 'image/jpeg', kind: 'identity', sha256: 'f'.repeat(64) },
  ]).map((f) => f.code);
  for (const c of ['MIME_MISMATCH', 'MISSING_HASH', 'SYNTHETIC_MEDIA', 'EDITED_AFTER_SIGNING', 'UNATTESTED_IDENTITY']) assert.ok(codes.includes(c), c);
});

test('policy: weights sum to 1 and the threshold is enforced', () => {
  const all = (score) => Object.fromEntries(['sn64', 'sn22', 'sn62', 'sn8', 'sn34'].map((k) => [k, { score, flags: [], mode: 'FALLBACK', chain: { registered: true } }]));
  assert.equal(weightedScore(all(100)), 100);
  assert.equal(decide({ stages: all(80), anchor: { block: 1 } }).decision, 'APPROVED');
  const low = decide({ stages: all(60), anchor: { block: 1 } });
  assert.equal(low.decision, 'BLOCKED');
  assert.ok(low.reasons[0].startsWith('SCORE_BELOW_THRESHOLD'));
});

test('live adapters use the real API shapes: SN8 validator keyless, Desearch /search, BitMind /detect-image', async () => {
  const sn8 = { allowed: [{ trade_pair_id: 'BTCUSDC', trade_pair_category: 'crypto' }, { trade_pair_id: 'TAOUSDC', trade_pair_category: 'crypto' }], disabled: [] };
  reset();
  const keyless = await evaluate(good, { fetch: makeFetch({ sn8 }), env: {} });
  assert.equal(keyless.stages.sn8.mode, 'LIVE');
  assert.equal(keyless.stages.sn8.live.provider, 'taoshi:trade-pairs');
  assert.equal(keyless.decision, 'APPROVED');

  reset();
  const withKey = await evaluate(good, { fetch: makeFetch({ sn8 }), env: { TAOSHI_API_KEY: 'k' } });
  assert.ok(withKey.stages.sn8.probes.some((p) => p.provider === 'taoshi:statistics' && p.ok));

  reset();
  const noUsdc = await evaluate(good, { fetch: makeFetch({ sn8: { allowed: [{ trade_pair_id: 'BTCUSD', trade_pair_category: 'crypto' }] } }), env: {} });
  assert.ok(noUsdc.stages.sn8.flags.some((f) => f.code === 'NO_USDC_MARKET'));

  reset();
  const clean = await evaluate(good, { fetch: makeFetch({ desearch: { results: [{ title: 'DalloPay docs', url: 'https://dallopay.com', highlights: ['payment links'] }] } }), env: { DESEARCH_API_KEY: 'k' } });
  assert.equal(clean.stages.sn22.mode, 'LIVE');
  assert.equal(clean.stages.sn22.evidence.liveMentions, 0);

  reset();
  const reported = await evaluate(good, { fetch: makeFetch({ desearch: { results: [{ title: 'dallopay.com scam', url: 'https://x.test', highlights: ['dallopay.com fraud and phishing'] }] } }), env: { DESEARCH_API_KEY: 'k' } });
  assert.ok(reported.reasons.includes('VETO:sn22:SCAM_REPORTS'));

  reset();
  const bad = clone(good);
  bad.attachments = [{ name: 'id.png', mime: 'image/png', url: 'https://example.test/id.png', sha256: 'a'.repeat(64) }];
  let sent;
  const media = await evaluate(bad, { fetch: makeFetch({ bitmind: (b) => { sent = b; return { isAI: true, confidence: 0.97 }; } }), env: { BITMIND_API_KEY: 'k' } });
  assert.equal(sent.image, 'https://example.test/id.png');
  assert.equal(media.stages.sn34.mode, 'LIVE');
  assert.ok(media.reasons.includes('VETO:sn34:BITMIND_SYNTHETIC'));
});

test('a subnet API that accepts the key but answers 402 is REACHED, not LIVE, and strict mode still blocks', async () => {
  reset();
  const r = await evaluate(good, { fetch: makeFetch({ desearch402: true }), env: { DESEARCH_API_KEY: 'k' } });
  assert.equal(r.stages.sn22.mode, 'REACHED');
  assert.equal(r.reachedCount, 1);
  assert.equal(r.decision, 'APPROVED');
  reset();
  const strict = await evaluate(good, { fetch: makeFetch({ desearch402: true }), env: { DESEARCH_API_KEY: 'k' }, requireLive: true });
  assert.ok(strict.reasons.includes('LIVE_QUORUM_NOT_MET:sn22'));
});
