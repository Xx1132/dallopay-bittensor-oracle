// Alternative to the /anchor page: sends the pending memos in src/proofs.js
// from a local demo key (.settler.json, see `npm run key`) instead of a
// browser wallet, then fills in the transaction hashes.
//   npm run prepare-proofs   → freeze the two records
//   npm run settle           → this script
import { readFileSync } from 'node:fs';
import { createPublicClient, createWalletClient, http, formatEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { baseSepolia } from 'viem/chains';
import { PROOFS } from '../src/proofs.js';
import { verifyTx } from '../src/verify.js';
import { writeProofs } from './proof-file.mjs';

const keys = JSON.parse(readFileSync(new URL('../.settler.json', import.meta.url), 'utf8'));
const rpc = process.env.BASE_SEPOLIA_RPC_URL || 'https://sepolia.base.org';
const account = privateKeyToAccount(keys.settler.privateKey);
const pub = createPublicClient({ chain: baseSepolia, transport: http(rpc) });
const wallet = createWalletClient({ account, chain: baseSepolia, transport: http(rpc) });

const balance = await pub.getBalance({ address: account.address });
console.log(`sender ${account.address} balance ${formatEther(balance)} ETH`);
if (balance < 20000000000000n) { console.error('Fund the sender with a little Base Sepolia ETH first.'); process.exit(2); }

const next = structuredClone(PROOFS);
for (const [key, entry] of Object.entries(next)) {
  if (!entry || entry.txHash) continue;
  const hash = await wallet.sendTransaction({ to: entry.to, value: BigInt(entry.valueWei), data: entry.memoHex });
  await pub.waitForTransactionReceipt({ hash, confirmations: 1 });
  const v = await verifyTx({ fetch, rpc, txHash: hash, expected: entry.digest });
  if (!v.verified) throw new Error(`${key} ${hash} did not verify: ${JSON.stringify(v.checks)}`);
  Object.assign(entry, { txHash: hash, baseSepoliaBlock: v.block, from: v.from });
  console.log(`${key}: ${hash} block ${v.block}`);
}
writeProofs(next);
