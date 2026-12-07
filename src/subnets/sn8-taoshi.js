// SN8 Taoshi (Proprietary Trading Network) — market price, slippage & liquidity.
// Always: stablecoin peg check against a public spot reference, off-market
// quote and amount-spike detectors, and — for alpha-denominated settlement —
// constant-product slippage computed from the LIVE Finney pool reserves.
// Live: a Taoshi signal endpoint scores the asset's short-horizon volatility.

import { timedJson } from '../http.js';
import { flag } from '../heuristics.js';
import { attempt, skipped, verdict } from './common.js';

const STABLES = new Set(['USDC', 'USDT', 'TUSDT']);

export async function stableSpot(ctx, symbol) {
  const pair = symbol === 'USDT' || symbol === 'TUSDT' ? 'USDT-USD' : 'USDC-USD';
  const { json, ms } = await timedJson(ctx.fetch, `https://api.coinbase.com/v2/prices/${pair}/spot`, {}, 3500);
  const price = Number(json?.data?.amount);
  if (!Number.isFinite(price)) throw new Error('no price');
  return { ms, pair, price };
}

// x TAO into a pool with reserves (tao, alpha): price impact of a constant-product swap.
export const priceImpact = (x, taoReserve) => (taoReserve > 0 ? x / (taoReserve + x) : 1);

export async function run(invoice, ctx) {
  const flags = [];
  const probes = [];
  const currency = String(invoice.currency || '').toUpperCase();
  const quote = invoice.settlement?.quote;

  if (STABLES.has(currency)) {
    const spot = await attempt('coinbase:spot', () => stableSpot(ctx, currency));
    probes.push({ provider: spot.provider, ok: spot.ok, ms: spot.ms, error: spot.error, detail: spot.ok ? `${spot.value.pair} ${spot.value.price}` : undefined });
    if (spot.ok) {
      const dev = Math.abs(spot.value.price - 1);
      if (dev > 0.05) flags.push(flag('STABLECOIN_DEPEG', 'critical', `${spot.value.pair} at ${spot.value.price}`));
      else if (dev > 0.01) flags.push(flag('STABLECOIN_WOBBLE', 'warn', `${spot.value.pair} at ${spot.value.price}`));
    } else flags.push(flag('PEG_UNCHECKED', 'info', 'Spot reference did not answer'));
    if (quote?.rate !== undefined) {
      const qd = Math.abs(Number(quote.rate) - 1);
      if (!Number.isFinite(qd) || qd > 0.05) flags.push(flag('QUOTE_OFF_MARKET', 'critical', `Quoted rate ${quote.rate} for a 1:1 stablecoin`));
      else if (qd > 0.01) flags.push(flag('QUOTE_SKEW', 'warn', `Quoted rate ${quote.rate}`));
    }
  }

  const typical = Number(invoice.history?.typicalAmount);
  const amount = Number(invoice.amount);
  if (typical > 0 && amount > 0) {
    const ratio = amount / typical;
    if (ratio > 100) flags.push(flag('AMOUNT_SPIKE', 'critical', `${ratio.toFixed(0)}x this payer's typical invoice`));
    else if (ratio > 20) flags.push(flag('AMOUNT_SPIKE', 'warn', `${ratio.toFixed(0)}x this payer's typical invoice`));
  }

  // Finney: SN8's own pool must not be in a price shock, and alpha settlement
  // gets real slippage from on-chain reserves.
  let chain = null;
  try { chain = await ctx.finney; } catch { /* anchor failure is handled by the policy */ }
  const sn8 = chain?.subnets?.[8];
  if (sn8?.priceDeviation !== null && sn8?.priceDeviation !== undefined && Math.abs(sn8.priceDeviation) > 0.15) {
    flags.push(flag('MARKET_STRESS', 'warn', `SN8 alpha spot deviates ${(sn8.priceDeviation * 100).toFixed(1)}% from its moving price`));
  }
  const alpha = /^ALPHA:(\d+)$/.exec(currency);
  let impact = null;
  if (alpha) {
    const pool = chain?.subnets?.[Number(alpha[1])];
    if (!pool) flags.push(flag('POOL_UNKNOWN', 'critical', `No Finney pool data for SN${alpha[1]}`));
    else {
      impact = priceImpact(amount * (pool.alphaPriceTao || 0), pool.taoReserve);
      if (impact > 0.1) flags.push(flag('SLIPPAGE_EXTREME', 'critical', `${(impact * 100).toFixed(2)}% price impact on SN${alpha[1]} pool`));
      else if (impact > 0.02) flags.push(flag('SLIPPAGE_HIGH', 'warn', `${(impact * 100).toFixed(2)}% price impact on SN${alpha[1]} pool`));
    }
  }

  let live = skipped('taoshi:signal', 'TAOSHI_ENDPOINT / TAOSHI_API_KEY not set');
  let liveScore = null;
  if (ctx.env.TAOSHI_ENDPOINT && ctx.env.TAOSHI_API_KEY) {
    live = await attempt('taoshi:signal', async () => {
      const { json } = await timedJson(ctx.fetch, `${ctx.env.TAOSHI_ENDPOINT}?asset=${encodeURIComponent(currency)}`, { headers: { authorization: `Bearer ${ctx.env.TAOSHI_API_KEY}` } }, Number(ctx.env.LIVE_TIMEOUT_MS || 9000));
      const vol = Number(json?.volatility ?? json?.data?.volatility);
      if (!Number.isFinite(vol)) throw new Error('no volatility');
      return { volatility: vol };
    });
    if (live.ok) {
      liveScore = Math.max(0, 100 - live.value.volatility * 400);
      if (live.value.volatility > 0.1) flags.push(flag('VOLATILITY_HIGH', 'warn', `Taoshi volatility ${live.value.volatility}`));
    }
  }

  return verdict({
    flags,
    liveScore,
    live,
    probes,
    evidence: { currency, detectors: flags.map((f) => f.code), sn8Deviation: sn8?.priceDeviation ?? null, slippage: impact },
  });
}
