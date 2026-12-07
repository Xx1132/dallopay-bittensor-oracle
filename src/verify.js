// Verifies an on-chain settlement (or block audit) transaction against the
// recorded consensus: reads the tx + receipt from Base Sepolia, decodes the
// DPBT1 memo (directly in the calldata or nested inside a smart-account
// execute() call), and — when we hold the evaluation record — re-hashes it
// and checks that the recipient's balance rose by the settled value in that
// very block.

import { jsonRpc } from './http.js';
import { parseMemo } from './memo.js';
import { hashOf } from './canonical.js';
import { PROOFS } from './proofs.js';

export const EXPLORER = 'https://sepolia.basescan.org/tx/';

export function recordFor(txHash) {
  const h = String(txHash || '').toLowerCase();
  return Object.values(PROOFS).find((p) => p && p.txHash?.toLowerCase() === h) || null;
}

async function balanceDelta(fetchImpl, rpc, address, block) {
  const at = (n) => jsonRpc(fetchImpl, rpc, 'eth_getBalance', [address, `0x${n.toString(16)}`], 6000).then((r) => BigInt(r.result));
  const [before, after] = await Promise.all([at(block - 1), at(block)]);
  return after - before;
}

export async function verifyTx({ fetch: fetchImpl, rpc, txHash, expected = null, proof = undefined }) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(String(txHash || ''))) return { verified: false, error: 'BAD_TX_HASH' };
  const [tx, receipt, head] = await Promise.all([
    jsonRpc(fetchImpl, rpc, 'eth_getTransactionByHash', [txHash], 6000),
    jsonRpc(fetchImpl, rpc, 'eth_getTransactionReceipt', [txHash], 6000),
    jsonRpc(fetchImpl, rpc, 'eth_blockNumber', [], 6000),
  ]);
  if (!tx.result) return { verified: false, error: 'TX_NOT_FOUND', txHash };
  const memo = parseMemo(tx.result.input);
  const mined = Boolean(receipt.result);
  const success = receipt.result?.status === '0x1';
  const block = mined ? parseInt(receipt.result.blockNumber, 16) : null;
  const confirmations = mined ? parseInt(head.result, 16) - block + 1 : 0;
  const known = proof === undefined ? recordFor(txHash) : proof;
  const rehash = known?.record ? await hashOf(known.record) : null;

  const direct = known ? tx.result.to?.toLowerCase() === known.to.toLowerCase() : null;
  let received = null;
  if (mined && success && known && memo?.kind === 'SETTLE' && BigInt(known.valueWei || '0') > 0n) {
    try { received = (await balanceDelta(fetchImpl, rpc, known.to, block)) >= BigInt(known.valueWei); } catch { received = null; }
  }

  const checks = {
    mined,
    success,
    memo_found: Boolean(memo),
    memo_kind: memo?.kind ?? null,
    memo_nested_in_smart_account_call: memo ? memo.nested : null,
    matches_expected: expected ? memo?.hash === String(expected).toLowerCase() : null,
    record_rehash_matches: rehash ? rehash === memo?.hash : null,
    recipient_received_value: received,
  };
  const verified = mined && success && Boolean(memo)
    && checks.matches_expected !== false && checks.record_rehash_matches !== false && checks.recipient_received_value !== false;
  return {
    verified,
    kind: memo?.kind ?? null,
    txHash,
    chain: 'base-sepolia',
    chainId: 84532,
    block,
    confirmations,
    from: tx.result.from,
    to: tx.result.to,
    execution: direct === null ? null : direct ? 'direct' : 'smart-account',
    valueWei: BigInt(tx.result.value || '0x0').toString(),
    memo,
    consensus_sha256: memo?.kind === 'SETTLE' ? memo.hash : null,
    audit_sha256: memo?.kind === 'BLOCK' ? memo.hash : null,
    checks,
    record: known?.record ?? null,
    explorer: EXPLORER + txHash,
  };
}
