// A fake network for tests: Finney JSON-RPC, Chutes, DoH, Base Sepolia, Coinbase.
import { storageKey, clearFinneyCache } from '../src/finney.js';
import { clearChutesCache } from '../src/subnets/sn64-chutes.js';
import { NETUIDS } from '../src/subnets/registry.js';

export const ANCHOR_HASH = '0x' + 'ab'.repeat(32);
export const ANCHOR_BLOCK = 9671595;

const u64 = (n) => '0x' + BigInt(n).toString(16).padStart(16, '0').match(/../g).reverse().join('');
const u128 = (n) => '0x' + BigInt(n).toString(16).padStart(32, '0').match(/../g).reverse().join('');

// Values recorded from the live chain on 2026-12-08 (SN8 shown), reused for every subnet.
export function chainValues(netuid, { registered = true } = {}) {
  return {
    NetworksAdded: registered ? '0x01' : null,
    SubnetworkN: '0x0001',
    SubnetTAO: u64(94644462600719n),
    SubnetAlphaIn: u64(2531692347696221n),
    SubnetMovingPrice: u128(160725550n),
    TokenSymbol: '0x08ceb8',
    NetworkRegisteredAt: u64(1477264 + netuid),
    Tempo: '0x6801',
  };
}

export function reset() { clearFinneyCache(); clearChutesCache(); }

export function makeFetch(opts = {}) {
  const calls = [];
  const {
    finneyDown = false,
    unregistered = [],
    dns = {},
    chutesChat = null,
    tokenCode = '0x6080604052',
    usdc = '1.0001',
    tx = null,
    balances = {},
    sn8 = null,
    desearch = null,
    desearch402 = false,
    bitmind = null,
  } = opts;
  const respond = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const impl = async (url, init = {}) => {
    const u = String(url);
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url: u, method: body?.method });
    if (u.includes('opentensor')) {
      if (finneyDown) throw new TypeError('fetch failed');
      if (body.method === 'chain_getFinalizedHead') return respond({ jsonrpc: '2.0', id: 1, result: ANCHOR_HASH });
      if (body.method === 'chain_getHeader') return respond({ jsonrpc: '2.0', id: 1, result: { number: '0x' + ANCHOR_BLOCK.toString(16) } });
      if (body.method === 'state_queryStorageAt') {
        const changes = [];
        for (const n of NETUIDS) for (const [item, v] of Object.entries(chainValues(n, { registered: !unregistered.includes(n) }))) changes.push([storageKey(item, n), v]);
        return respond({ jsonrpc: '2.0', id: 1, result: [{ block: ANCHOR_HASH, changes }] });
      }
    }
    if (u.endsWith('/models')) return respond({ object: 'list', data: [{ id: 'Qwen/Qwen3.8-27B-TEE', supported_features: ['json_mode'] }, { id: 'other' }] });
    if (u.endsWith('/chat/completions')) {
      if (!chutesChat) return respond({ error: 'unauthorized' }, 401);
      return respond({ choices: [{ message: { content: JSON.stringify(chutesChat) } }] });
    }
    if (u.includes('cloudflare-dns.com')) {
      const name = new URL(u).searchParams.get('name');
      const status = dns[name] ?? (name.endsWith('.xyz') ? 3 : 0);
      return respond({ Status: status, Answer: status === 0 ? [{ data: '1.2.3.4' }] : undefined });
    }
    if (u.includes('vantatrading.io/trade-pairs') && sn8) return respond(sn8);
    if (u.includes('vantatrading.io/statistics')) return respond(init.headers?.authorization ? { data: [{}, {}, {}] } : { error: 'Unauthorized access' }, init.headers?.authorization ? 200 : 401);
    if (u.endsWith('api.desearch.ai/search') && desearch402) return respond({ detail: 'Insufficient credits' }, 402);
    if (u.endsWith('api.desearch.ai/search') && desearch) return init.headers?.authorization ? respond(desearch) : respond({ detail: 'Unauthorized' }, 401);
    if (u.endsWith('api.bitmind.ai/detect-image') && bitmind) return respond(bitmind(body));
    if (u.includes('api.coinbase.com')) return respond({ data: { amount: usdc } });
    if (u.includes('sepolia.base.org') || u.includes('base-sepolia')) {
      if (body.method === 'eth_getCode') return respond({ jsonrpc: '2.0', id: 1, result: tokenCode });
      if (body.method === 'eth_getBalance') return respond({ jsonrpc: '2.0', id: 1, result: balances[body.params[1]] ?? '0x0' });
      if (body.method === 'eth_blockNumber') return respond({ jsonrpc: '2.0', id: 1, result: '0x100' });
      if (body.method === 'eth_getTransactionByHash') return respond({ jsonrpc: '2.0', id: 1, result: tx?.tx ?? null });
      if (body.method === 'eth_getTransactionReceipt') return respond({ jsonrpc: '2.0', id: 1, result: tx?.receipt ?? null });
    }
    return respond({ error: 'unexpected ' + u }, 599);
  };
  impl.calls = calls;
  return impl;
}
