// Verifies an on-chain settlement (or block audit) transaction against the
// recorded consensus: reads the tx + receipt from Base Sepolia, decodes the
// DPBT1 memo, and — when we hold the evaluation record — re-hashes it.

import { jsonRpc } from './http.js';
import { parseMemo } from './memo.js';
import { hashOf } from './canonical.js';
import { PROOFS } from './proofs.js';

export const EXPLORER = 'https://sepolia.basescan.org/tx/';

export function recordFor(txHash) {
  const h = String(txHash || '').toLowerCase();
  return Object.values(PROOFS).find((p) => p && p.txHash?.toLowerCase() === h) || null;
}

export async function verifyTx({ fetch: fetchImpl, rpc, txHash, expected = null }) {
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
  const confirmations = mined ? parseInt(head.result, 16) - parseInt(receipt.result.blockNumber, 16) + 1 : 0;
  const proof = recordFor(txHash);
  const rehash = proof?.record ? await hashOf(proof.record) : null;
  const checks = {
    mined,
    success,
    memo_found: Boolean(memo),
    memo_kind: memo?.kind ?? null,
    matches_expected: expected ? memo?.hash === String(expected).toLowerCase() : null,
    record_rehash_matches: rehash ? rehash === memo?.hash : null,
  };
  const verified = mined && success && Boolean(memo)
    && checks.matches_expected !== false && checks.record_rehash_matches !== false;
  return {
    verified,
    kind: memo?.kind ?? null,
    txHash,
    chain: 'base-sepolia',
    chainId: 84532,
    block: mined ? parseInt(receipt.result.blockNumber, 16) : null,
    confirmations,
    from: tx.result.from,
    to: tx.result.to,
    valueWei: BigInt(tx.result.value || '0x0').toString(),
    memo,
    consensus_sha256: memo?.kind === 'SETTLE' ? memo.hash : null,
    audit_sha256: memo?.kind === 'BLOCK' ? memo.hash : null,
    checks,
    record: proof?.record ?? null,
    explorer: EXPLORER + txHash,
  };
}
