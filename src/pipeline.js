// Orchestrates the five subnet stages in parallel around one Finney anchor.

import { finneySnapshot } from './finney.js';
import { SUBNETS, NETUIDS } from './subnets/registry.js';
import { decide, consensusRecord, DEFAULT_MIN_SCORE } from './policy.js';
import { settlementMemo, blockMemo, toHexData } from './memo.js';
import * as sn64 from './subnets/sn64-chutes.js';
import * as sn22 from './subnets/sn22-desearch.js';
import * as sn62 from './subnets/sn62-ridges.js';
import * as sn8 from './subnets/sn8-taoshi.js';
import * as sn34 from './subnets/sn34-bitmind.js';

export const STAGES = { sn64, sn22, sn62, sn8, sn34 };

export async function evaluate(invoice, { fetch: fetchImpl = fetch, env = {}, requireLive = false, stages: stageImpl = STAGES } = {}) {
  const t0 = Date.now();
  const finneyStarted = Date.now();
  const finney = finneySnapshot({ fetch: fetchImpl, url: env.FINNEY_RPC_URL || 'https://entrypoint-finney.opentensor.ai', netuids: NETUIDS, timeoutMs: 5000 });
  let finneyEnd = null;
  finney.then(() => { finneyEnd = Date.now(); }, () => { finneyEnd = Date.now(); });
  const ctx = { fetch: fetchImpl, env, finney };

  const timeline = [];
  const results = await Promise.all(SUBNETS.map(async (sub) => {
    const start = Date.now() - t0;
    let out;
    try {
      out = await stageImpl[sub.key].run(invoice, ctx);
    } catch (error) {
      out = { error: String(error?.message || error).slice(0, 160), score: 0, flags: [], mode: 'ERROR' };
    }
    timeline.push({ key: sub.key, netuid: sub.netuid, start, end: Date.now() - t0 });
    return [sub.key, out];
  }));
  const stages = Object.fromEntries(results);

  let snapshot = null;
  let finneyError = null;
  try { snapshot = await finney; } catch (error) { finneyError = error?.code || String(error?.message || error); }
  timeline.push({ key: 'finney', netuid: null, start: finneyStarted - t0, end: (finneyEnd ?? Date.now()) - t0, cached: Boolean(snapshot?.cached) });
  for (const sub of SUBNETS) {
    if (stages[sub.key]) stages[sub.key].chain = snapshot?.subnets?.[sub.netuid] || null;
  }

  const anchor = snapshot?.anchor || null;
  const verdict = decide({ stages, anchor, requireLive, minScore: Number(env.POLICY_MIN_SCORE || DEFAULT_MIN_SCORE) });
  const { record, digest } = await consensusRecord({ invoice, stages, anchor, verdict, requireLive });
  const approved = verdict.decision === 'APPROVED';
  const memo = approved ? settlementMemo(invoice.id, digest) : blockMemo(invoice.id, digest, verdict.reasons);

  return {
    decision: verdict.decision,
    score: verdict.score,
    minScore: verdict.minScore,
    reasons: verdict.reasons,
    bittensor_consensus_sha256: approved ? digest : null,
    audit_sha256: approved ? null : digest,
    memo,
    memo_hex: toHexData(memo),
    anchor,
    finney: { ok: Boolean(snapshot), error: finneyError, ms: snapshot?.ms ?? null, cached: snapshot?.cached ?? false },
    stages,
    timeline: timeline.sort((a, b) => a.start - b.start),
    liveCount: SUBNETS.filter((s) => stages[s.key]?.mode === 'LIVE').length,
    reachedCount: SUBNETS.filter((s) => stages[s.key]?.mode === 'REACHED').length,
    record,
    elapsedMs: Date.now() - t0,
  };
}
