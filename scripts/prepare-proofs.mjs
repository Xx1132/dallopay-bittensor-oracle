// Step 1 of the wallet-signed proof flow.
// Evaluates both presets LIVE (Finney + keyless probes + any subnet keys in the
// environment), checks the decisions, and freezes the exact records in
// src/proofs.js with txHash null. The /anchor page then lets a wallet
// (MetaMask) write each memo to Base Sepolia; scripts/attach-proofs.mjs finds
// the transactions and fills in txHash.
import { evaluate } from '../src/pipeline.js';
import { PRESETS, DEMO_MERCHANT } from '../src/presets.js';
import { hashOf } from '../src/canonical.js';
import { AUDIT_SINK, SETTLE_VALUE_WEI, writeProofs } from './proof-file.mjs';

async function decided(presetId, expected) {
  const r = await evaluate(PRESETS[presetId].invoice, { env: { ...process.env } });
  if (r.decision !== expected) throw new Error(`${presetId} came out ${r.decision}: ${r.reasons.join(' ')}`);
  const digest = r.bittensor_consensus_sha256 || r.audit_sha256;
  if ((await hashOf(r.record)) !== digest) throw new Error('record does not re-hash to the digest');
  console.log(`${presetId}: ${r.decision} score ${r.score} Finney #${r.anchor.block} ${digest}`);
  return r;
}

const ok = await decided('b2b-invoice', 'APPROVED');
const bad = await decided('injection-fraud', 'BLOCKED');
const entry = (r, kind, to, valueWei) => ({
  kind,
  invoiceId: r.record.invoice_id,
  memo: r.memo,
  memoHex: r.memo_hex,
  digest: r.bittensor_consensus_sha256 || r.audit_sha256,
  to,
  valueWei,
  decidedAt: new Date().toISOString(),
  liveSubnets: r.liveCount,
  txHash: null,
  baseSepoliaBlock: null,
  from: null,
  record: r.record,
});
writeProofs({ settle: entry(ok, 'SETTLE', DEMO_MERCHANT, SETTLE_VALUE_WEI), block: entry(bad, 'BLOCK', AUDIT_SINK, '0') });
console.log('wrote src/proofs.js (pending)');
