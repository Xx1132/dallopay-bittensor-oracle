import { scoreOf } from '../heuristics.js';
import { CallError } from '../http.js';

// Runs one live subnet call and records what happened, without throwing.
export async function attempt(provider, fn) {
  const started = Date.now();
  try {
    const value = await fn();
    return { attempted: true, ok: true, provider, ms: Date.now() - started, value };
  } catch (error) {
    return { attempted: true, ok: false, provider, ms: Date.now() - started, error: error instanceof CallError ? error.code : String(error?.message || error).slice(0, 120) };
  }
}

// The subnet API authenticated our key but refused for billing (402) or
// rate (429): the integration is real, the answer is not used.
export const REACHED_CODES = ['HTTP_402', 'HTTP_429'];
export const reachedOnly = (live) => Boolean(live?.attempted && !live.ok && REACHED_CODES.includes(live.error));

export const skipped = (provider, reason) => ({ attempted: false, ok: false, provider, reason });

// Combine deterministic flags with an optional live score: the stricter wins.
export function verdict({ flags, liveScore = null, live, probes = [], evidence = {} }) {
  const heuristicScore = scoreOf(flags);
  const score = liveScore === null ? heuristicScore : Math.min(heuristicScore, Math.max(0, Math.min(100, Math.round(liveScore))));
  const { value, ...liveMeta } = live || {};
  return {
    score,
    heuristicScore,
    liveScore,
    mode: live?.ok ? 'LIVE' : reachedOnly(live) ? 'REACHED' : 'FALLBACK',
    flags,
    live: liveMeta,
    probes,
    evidence,
  };
}

// Keep only well-formed flags from a model / API answer.
export function cleanFlags(list, prefix) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 8).map((f) => ({
    code: `${prefix}_${String(f?.code || 'FINDING').toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 40)}`,
    severity: ['info', 'warn', 'critical'].includes(f?.severity) ? f.severity : 'warn',
    detail: String(f?.detail || f?.reason || '').slice(0, 200),
  }));
}
