// Fail-closed policy gate. A payment is APPROVED only if every rule below
// passes; otherwise it is BLOCKED with machine-readable reasons. Only an
// APPROVED decision produces `bittensor_consensus_sha256`; a BLOCKED one
// produces `audit_sha256` over the same record so the refusal is provable too.

import { hashOf } from './canonical.js';
import { SUBNETS } from './subnets/registry.js';

export const POLICY_VERSION = 'dpbt-policy-1';
export const DEFAULT_MIN_SCORE = 70;

export function weightedScore(stages) {
  let total = 0;
  for (const s of SUBNETS) total += (stages[s.key]?.score ?? 0) * s.weight;
  return Math.round(total * 100) / 100;
}

export function decide({ stages, anchor, requireLive = false, minScore = DEFAULT_MIN_SCORE }) {
  const reasons = [];
  if (!anchor) reasons.push('BITTENSOR_ANCHOR_UNAVAILABLE');
  for (const s of SUBNETS) {
    const st = stages[s.key];
    if (!st || st.error) { reasons.push(`STAGE_FAILED:${s.key}`); continue; }
    if (anchor && !st.chain?.registered) reasons.push(`SUBNET_NOT_ATTESTED:${s.key}`);
    if (requireLive && st.mode !== 'LIVE') reasons.push(`LIVE_QUORUM_NOT_MET:${s.key}`);
    for (const f of st.flags || []) if (f.severity === 'critical') reasons.push(`VETO:${s.key}:${f.code}`);
  }
  const score = weightedScore(stages);
  if (score < minScore) reasons.push(`SCORE_BELOW_THRESHOLD:${score}<${minScore}`);
  return { decision: reasons.length ? 'BLOCKED' : 'APPROVED', score, minScore, reasons: [...new Set(reasons)] };
}

// The record that is hashed. Timing and transport details are left out on
// purpose: anyone holding this record can re-hash it and compare with the memo.
export async function consensusRecord({ invoice, stages, anchor, verdict, requireLive }) {
  const s = invoice.settlement || {};
  const record = {
    v: 'DPBT1',
    policy: POLICY_VERSION,
    invoice_id: invoice.id || null,
    invoice_sha256: await hashOf(invoice),
    settlement: { chain: s.chain || 'base-sepolia', token: (s.token || '').toLowerCase(), to: (s.to || '').toLowerCase(), amount: String(s.amount ?? invoice.amount ?? '') },
    anchor: anchor ? { chain: anchor.chain, block: anchor.block, hash: anchor.hash } : null,
    require_live: Boolean(requireLive),
    stages: [],
    weights: Object.fromEntries(SUBNETS.map((x) => [x.key, x.weight])),
    score: verdict.score,
    min_score: verdict.minScore,
    decision: verdict.decision,
    reasons: verdict.reasons,
  };
  for (const sub of SUBNETS) {
    const st = stages[sub.key] || {};
    record.stages.push({
      key: sub.key,
      netuid: sub.netuid,
      mode: st.mode || 'MISSING',
      score: st.score ?? null,
      flags: (st.flags || []).map((f) => `${f.severity}:${f.code}`),
      evidence_sha256: st.evidence ? await hashOf(st.evidence) : null,
      chain_registered: Boolean(st.chain?.registered),
    });
  }
  const digest = await hashOf(record);
  return { record, digest };
}
