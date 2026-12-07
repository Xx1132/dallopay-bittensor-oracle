// Produces the two on-chain proofs for the README:
//   1. SETTLE – preset "b2b-invoice" is evaluated live; if APPROVED, the demo
//      settler pays the demo merchant 0.000001 ETH on Base Sepolia with the
//      memo `DPBT1|SETTLE|<invoice>|<bittensor_consensus_sha256>` as calldata.
//   2. BLOCK  – preset "injection-fraud" is evaluated live; the BLOCKED audit
//      memo `DPBT1|BLOCK|<invoice>|<audit_sha256>|<reasons>` is written in a
//      zero-value self transaction. No payment is made.
// Then it writes src/proofs.js with the exact records whose hashes are on-chain.
//
// Usage: npm run key   (once)   → fund the printed settler with ~0.001 Base Sepolia ETH
//        npm run settle
import { readFileSync, writeFileSync } from 'node:fs';
import { createPublicClient, createWalletClient, http, formatEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { baseSepolia } from 'viem/chains';
import { evaluate } from '../src/pipeline.js';
import { PRESETS } from '../src/presets.js';
import { hashOf } from '../src/canonical.js';

const keys = JSON.parse(readFileSync(new URL('../.settler.json', import.meta.url), 'utf8'));
const rpc = process.env.BASE_SEPOLIA_RPC_URL || 'https://sepolia.base.org';
const account = privateKeyToAccount(keys.settler.privateKey);
const pub = createPublicClient({ chain: baseSepolia, transport: http(rpc) });
const wallet = createWalletClient({ account, chain: baseSepolia, transport: http(rpc) });
const env = { ...process.env };

const balance = await pub.getBalance({ address: account.address });
console.log(`settler ${account.address} balance ${formatEther(balance)} ETH`);
if (balance < 20000000000000n) {
  console.error('Fund the settler with a little Base Sepolia ETH first.');
  process.exit(2);
}

async function decided(presetId, expected) {
  const r = await evaluate(PRESETS[presetId].invoice, { env });
  if (r.decision !== expected) throw new Error(`${presetId} came out ${r.decision}: ${r.reasons.join(' ')}`);
  const digest = r.bittensor_consensus_sha256 || r.audit_sha256;
  if ((await hashOf(r.record)) !== digest) throw new Error('record does not re-hash to the digest');
  console.log(`${presetId}: ${r.decision} score ${r.score} anchor #${r.anchor.block} hash ${digest}`);
  return r;
}

async function send(to, value, data) {
  const hash = await wallet.sendTransaction({ to, value, data });
  const receipt = await pub.waitForTransactionReceipt({ hash, confirmations: 1 });
  if (receipt.status !== 'success') throw new Error(`tx ${hash} reverted`);
  return { hash, block: Number(receipt.blockNumber) };
}

const ok = await decided('b2b-invoice', 'APPROVED');
const bad = await decided('injection-fraud', 'BLOCKED');

const settleTx = await send(keys.merchant.address, 1000000000000n, ok.memo_hex);
console.log(`SETTLE tx ${settleTx.hash} block ${settleTx.block}`);
const blockTx = await send(account.address, 0n, bad.memo_hex);
console.log(`BLOCK  tx ${blockTx.hash} block ${blockTx.block}`);

const entry = (r, tx, kind) => ({
  kind,
  invoiceId: r.record.invoice_id,
  txHash: tx.hash,
  baseSepoliaBlock: tx.block,
  memo: r.memo,
  digest: r.bittensor_consensus_sha256 || r.audit_sha256,
  decidedAt: new Date().toISOString(),
  liveSubnets: r.liveCount,
  record: r.record,
});
const proofs = { settle: entry(ok, settleTx, 'SETTLE'), block: entry(bad, blockTx, 'BLOCK') };
writeFileSync(new URL('../src/proofs.js', import.meta.url), `// Written by scripts/settle-onchain.mjs after it broadcast these transactions on
// Base Sepolia. Each entry keeps the exact evaluation record whose SHA-256 is in
// the transaction memo, so anyone can re-hash it (see test/proofs.test.mjs).
export const PROOFS = ${JSON.stringify(proofs, null, 2)};
`);
console.log('wrote src/proofs.js');
