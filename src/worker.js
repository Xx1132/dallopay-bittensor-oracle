// Cloudflare Worker: judge dashboard, JSON API and MCP endpoint.

import { evaluate } from './pipeline.js';
import { handleMcp } from './mcp.js';
import { verifyTx } from './verify.js';
import { PRESETS, presetList } from './presets.js';
import { PROOFS } from './proofs.js';
import { SUBNETS, NETUIDS } from './subnets/registry.js';
import { finneySnapshot } from './finney.js';
import { chutesModels } from './subnets/sn64-chutes.js';
import { attempt } from './subnets/common.js';
import { dashboardHtml, anchorHtml } from './dashboard.js';

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'access-control-allow-origin': '*',
  'cache-control': 'no-store',
};
const json = (data, status = 200) => new Response(JSON.stringify(data, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2), { status, headers: JSON_HEADERS });

// Which live adapters are configured (booleans only, never values).
export function liveConfig(env) {
  return {
    sn64: Boolean(env.CHUTES_API_KEY),
    sn22: Boolean(env.DESEARCH_API_KEY),
    sn62: Boolean(env.RIDGES_ENDPOINT && env.RIDGES_API_KEY),
    sn8: Boolean(env.TAOSHI_ENDPOINT && env.TAOSHI_API_KEY),
    sn34: Boolean(env.BITMIND_ENDPOINT && env.BITMIND_API_KEY),
  };
}

async function readBody(request) {
  const text = await request.text();
  if (text.length > 64 * 1024) throw Object.assign(new Error('Body too large'), { status: 413 });
  try { return text ? JSON.parse(text) : {}; } catch { throw Object.assign(new Error('Body is not JSON'), { status: 400 }); }
}

async function subnetMatrix(env) {
  const [finney, chutes] = await Promise.all([
    attempt('finney:state_queryStorageAt', () => finneySnapshot({ fetch, url: env.FINNEY_RPC_URL, netuids: NETUIDS })),
    attempt('chutes:/v1/models', () => chutesModels({ fetch, env })),
  ]);
  const config = liveConfig(env);
  return {
    anchor: finney.value?.anchor ?? null,
    finney: { ok: finney.ok, ms: finney.ms, error: finney.error, cached: finney.value?.cached ?? false },
    chutes: { ok: chutes.ok, ms: chutes.ms, error: chutes.error, teeModels: chutes.value?.teeModels ?? null, model: chutes.value?.model ?? null },
    subnets: SUBNETS.map((s) => ({ ...s, liveConfigured: config[s.key], chain: finney.value?.subnets?.[s.netuid] ?? null })),
    checkedAt: new Date().toISOString(),
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    try {
      if (request.method === 'OPTIONS') return new Response(null, { headers: { ...JSON_HEADERS, 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type, authorization, mcp-protocol-version' } });

      if (pathname === '/' && request.method === 'GET') {
        return new Response(dashboardHtml(), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'" } });
      }
      if (pathname === '/anchor' && request.method === 'GET') {
        return new Response(anchorHtml(), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'" } });
      }
      if (pathname === '/healthz') return json({ ok: true, service: 'dallopay-bittensor-oracle', version: '0.2.0' });
      if (pathname === '/api/presets') return json({ presets: presetList(), invoices: Object.fromEntries(Object.entries(PRESETS).map(([k, v]) => [k, v.invoice])) });
      if (pathname === '/api/subnets') return json(await subnetMatrix(env));
      if (pathname === '/api/proofs') return json({ proofs: PROOFS });

      if (pathname === '/api/evaluate' && request.method === 'POST') {
        const body = await readBody(request);
        const invoice = body.invoice || PRESETS[body.preset]?.invoice;
        if (!invoice || typeof invoice !== 'object') return json({ error: 'Pass `invoice` or a known `preset`' }, 400);
        return json(await evaluate(invoice, { fetch, env, requireLive: Boolean(body.requireLive) }));
      }

      if (pathname === '/api/verify') {
        const tx = url.searchParams.get('tx');
        return json(await verifyTx({ fetch, rpc: env.BASE_SEPOLIA_RPC_URL, txHash: tx, expected: url.searchParams.get('expected') }));
      }

      if (pathname === '/mcp') {
        if (request.method === 'GET') return new Response('Use POST with JSON-RPC 2.0 (MCP Streamable HTTP, JSON responses).', { status: 405, headers: { allow: 'POST' } });
        if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
        const body = await readBody(request);
        const deps = { fetch, env };
        if (Array.isArray(body)) {
          const out = (await Promise.all(body.map((m) => handleMcp(m, deps)))).filter(Boolean);
          return out.length ? json(out) : new Response(null, { status: 202 });
        }
        const out = await handleMcp(body, deps);
        return out ? json(out) : new Response(null, { status: 202 });
      }

      return json({ error: 'Not found' }, 404);
    } catch (error) {
      return json({ error: error.message || 'Internal error' }, error.status || 500);
    }
  },
};
