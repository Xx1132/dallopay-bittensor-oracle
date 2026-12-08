// SN8 Taoshi (Proprietary Trading Network) — market price, slippage & liquidity.
// Always: stablecoin peg check against a public spot reference, off-market
// quote and amount-spike detectors, and — for alpha-denominated settlement —
// constant-product slippage computed from the LIVE Finney pool reserves.
// Live: SN8's validator REST server (keyless /trade-pairs; /statistics with a key).

import { timedJson } from '../http.js';
import { flag } from '../heuristics.js';
import { attempt, verdict } from './common.js';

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

  // Live: SN8's own validator REST server (Vanta / Proprietary Trading Network).
  // `/trade-pairs` is public: the subnet's live list of tradable pairs, which
  // tells us whether the settlement asset is a live market on SN8 right now.
  // With TAOSHI_API_KEY the authenticated `/statistics` is read as well.
  const validator = (ctx.env.TAOSHI_VALIDATOR_URL || 'https://validator.mainnet.vantatrading.io').replace(/\/$/, '');
  const timeout = Number(ctx.env.LIVE_TIMEOUT_MS || 9000);
  const live = await attempt('taoshi:trade-pairs', async () => {
    const { json } = await timedJson(ctx.fetch, `${validator}/trade-pairs`, {}, timeout);
    if (!Array.isArray(json?.allowed)) throw new Error('no allowed[]');
    const crypto = json.allowed.filter((p) => p.trade_pair_category === 'crypto').map((p) => p.trade_pair_id);
    const disabled = (json.disabled || []).map((p) => p?.trade_pair_id ?? p);
    return { pairs: json.allowed.length, crypto, disabled };
  });
  if (live.ok) {
    const { crypto, disabled } = live.value;
    const wanted = STABLES.has(currency) ? null : alpha || currency === 'TAO' ? 'TAOUSDC' : `${currency}USDC`;
    if (STABLES.has(currency) && !crypto.some((id) => id.endsWith('USDC'))) flags.push(flag('NO_USDC_MARKET', 'warn', 'SN8 lists no USDC-quoted market right now'));
    if (wanted && disabled.includes(wanted)) flags.push(flag('MARKET_DISABLED', 'warn', `${wanted} is disabled on SN8`));
    else if (wanted && !crypto.includes(wanted)) flags.push(flag('NO_SN8_MARKET', 'info', `${wanted} is not traded on SN8`));
  } else flags.push(flag('SN8_VALIDATOR_UNCHECKED', 'info', 'SN8 validator did not answer'));
  if (ctx.env.TAOSHI_API_KEY) {
    const stats = await attempt('taoshi:statistics', async () => {
      const { json } = await timedJson(ctx.fetch, `${validator}/statistics`, { headers: { authorization: `Bearer ${ctx.env.TAOSHI_API_KEY}` } }, timeout);
      const miners = Array.isArray(json?.data) ? json.data.length : Array.isArray(json) ? json.length : Object.keys(json || {}).length;
      return { miners };
    });
    probes.push({ provider: stats.provider, ok: stats.ok, ms: stats.ms, error: stats.error, detail: stats.ok ? `${stats.value.miners} miner records` : undefined });
  }
  const liveScore = null;

  return verdict({
    flags,
    liveScore,
    live,
    probes,
    evidence: { currency, sn8Pairs: live.ok ? live.value.pairs : null, detectors: flags.map((f) => f.code), sn8Deviation: sn8?.priceDeviation ?? null, slippage: impact },
  });
}
