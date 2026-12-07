// Read-only Bittensor Finney (subtensor) chain access over public JSON-RPC.
//
// One batched `state_queryStorageAt` call reads, for every subnet the oracle
// relies on, the SubtensorModule storage items below at the latest FINALIZED
// block. That block (number + hash) becomes the anchor of every consensus
// hash, so a verdict is bound to a specific Bittensor chain state.
//
// Storage keys are twox128("SubtensorModule") ++ twox128(item) ++ netuid
// (Identity hasher, u16 little-endian). The prefixes were computed with
// @polkadot/util-crypto and are verified against the live chain by the
// `finney` integration check in test/finney.test.mjs (set LIVE_FINNEY=1).

import { jsonRpc, CallError } from './http.js';

export const STORAGE_PREFIX = {
  NetworksAdded: '0x658faa385070e074c85bf6b568cf05550e30450fc4d507a846032a7fa65d9a43',
  SubnetworkN: '0x658faa385070e074c85bf6b568cf0555a1048e9d244171852dfe8db314dc68ca',
  SubnetTAO: '0x658faa385070e074c85bf6b568cf05557a57dce016211512d1700561066b85a3',
  SubnetAlphaIn: '0x658faa385070e074c85bf6b568cf05552ce12f7007574647d692ac7edf8b7a53',
  SubnetMovingPrice: '0x658faa385070e074c85bf6b568cf05551abf1b0f4fd14f7b72ee50f9d91d5915',
  TokenSymbol: '0x658faa385070e074c85bf6b568cf05551d2b1576e38a35d8562cbcdfc8db1277',
  NetworkRegisteredAt: '0x658faa385070e074c85bf6b568cf0555271d29b9b717ce3d8c571f1cbc180fa2',
  Tempo: '0x658faa385070e074c85bf6b568cf05557641384bb339f3758acddfd7053d3317',
};

const ITEMS = Object.keys(STORAGE_PREFIX);

export const u16le = (n) => [n & 255, (n >> 8) & 255].map((b) => b.toString(16).padStart(2, '0')).join('');
export const storageKey = (item, netuid) => STORAGE_PREFIX[item] + u16le(netuid);

function bytes(hex) {
  const h = hex.startsWith('0x') ? hex.slice(2) : hex;
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function leUint(hex) {
  const b = bytes(hex);
  let v = 0n;
  for (let i = b.length - 1; i >= 0; i--) v = (v << 8n) | BigInt(b[i]);
  return v;
}

// SCALE Vec<u8>: compact length prefix, then bytes.
export function scaleBytes(hex) {
  const b = bytes(hex);
  if (!b.length) return new Uint8Array();
  const mode = b[0] & 3;
  let len; let offset;
  if (mode === 0) { len = b[0] >> 2; offset = 1; }
  else if (mode === 1) { len = (b[0] | (b[1] << 8)) >> 2; offset = 2; }
  else if (mode === 2) { len = (b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24)) >>> 2; offset = 4; }
  else throw new CallError('SCALE', 'big compact length');
  return b.slice(offset, offset + len);
}

const RAO = 1e9;

export function decodeSubnet(netuid, raw) {
  const has = (item) => raw[item] !== null && raw[item] !== undefined;
  const registered = has('NetworksAdded') && raw.NetworksAdded === '0x01';
  const tao = has('SubnetTAO') ? leUint(raw.SubnetTAO) : 0n;
  const alphaIn = has('SubnetAlphaIn') ? leUint(raw.SubnetAlphaIn) : 0n;
  const moving = has('SubnetMovingPrice') ? Number(leUint(raw.SubnetMovingPrice)) / 2 ** 32 : null;
  const spot = alphaIn > 0n ? Number(tao) / Number(alphaIn) : null;
  return {
    netuid,
    registered,
    neurons: has('SubnetworkN') ? Number(leUint(raw.SubnetworkN)) : 0,
    taoReserve: Number(tao) / RAO,
    alphaReserve: Number(alphaIn) / RAO,
    alphaPriceTao: spot,
    movingPriceTao: moving,
    priceDeviation: spot && moving ? (spot - moving) / moving : null,
    symbol: has('TokenSymbol') ? new TextDecoder().decode(scaleBytes(raw.TokenSymbol)) : null,
    registeredAtBlock: has('NetworkRegisteredAt') ? Number(leUint(raw.NetworkRegisteredAt)) : null,
    tempo: has('Tempo') ? Number(leUint(raw.Tempo)) : null,
  };
}

let cache = null;
const CACHE_MS = 12000; // one Finney block

export function clearFinneyCache() { cache = null; }

/**
 * Snapshot of the given subnets at the latest finalized Finney block.
 * Returns { anchor: {block, hash}, subnets: {netuid: decoded}, ms, calls }.
 */
export async function finneySnapshot({ fetch: fetchImpl, url, netuids, timeoutMs = 5000, now = Date.now }) {
  const cacheKey = netuids.join(',');
  if (cache && cache.key === cacheKey && now() - cache.at < CACHE_MS) return { ...cache.value, cached: true };
  const started = now();
  const { result: hash } = await jsonRpc(fetchImpl, url, 'chain_getFinalizedHead', [], timeoutMs);
  const [{ result: header }, { result: changes }] = await Promise.all([
    jsonRpc(fetchImpl, url, 'chain_getHeader', [hash], timeoutMs),
    jsonRpc(fetchImpl, url, 'state_queryStorageAt', [netuids.flatMap((n) => ITEMS.map((i) => storageKey(i, n))), hash], timeoutMs),
  ]);
  if (!header?.number) throw new CallError('FINNEY_HEADER', 'no header');
  const values = new Map((changes?.[0]?.changes || []).map(([k, v]) => [k.toLowerCase(), v]));
  const subnets = {};
  for (const n of netuids) {
    const raw = Object.fromEntries(ITEMS.map((i) => [i, values.get(storageKey(i, n).toLowerCase()) ?? null]));
    subnets[n] = decodeSubnet(n, raw);
  }
  const value = { anchor: { chain: 'bittensor-finney', block: parseInt(header.number, 16), hash }, subnets, ms: now() - started, calls: 3 };
  cache = { key: cacheKey, at: now(), value };
  return { ...value, cached: false };
}
