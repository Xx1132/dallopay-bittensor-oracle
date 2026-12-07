// Step 2 of the wallet-signed proof flow.
// Finds the Base Sepolia transactions that carry each pending memo (by
// scanning the destination address on Blockscout, or from hashes passed as
// `settle=0x… block=0x…`), verifies them with the same code as the
// settled_with_subnet_proof MCP tool, and writes txHash into src/proofs.js.
import { PROOFS } from '../src/proofs.js';
import { verifyTx } from '../src/verify.js';
import { writeProofs } from './proof-file.mjs';

const RPC = process.env.BASE_SEPOLIA_RPC_URL || 'https://sepolia.base.org';
const given = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));

async function find(entry) {
  const url = `https://base-sepolia.blockscout.com/api/v2/addresses/${entry.to}/transactions?filter=to`;
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`blockscout ${res.status}`);
  const { items = [] } = await res.json();
  const hit = items.find((t) => String(t.raw_input || '').toLowerCase() === entry.memoHex.toLowerCase() && t.status === 'ok');
  return hit?.hash || null;
}

const next = structuredClone(PROOFS);
for (const [key, entry] of Object.entries(next)) {
  if (!entry || entry.txHash) continue;
  const txHash = given[key] || await find(entry);
  if (!txHash) { console.log(`${key}: no transaction found yet`); continue; }
  const v = await verifyTx({ fetch, rpc: RPC, txHash, expected: entry.digest, proof: entry });
  if (!v.verified || v.kind !== entry.kind) {
    console.log(`${key}: ${txHash} does not verify`, JSON.stringify(v.checks));
    continue;
  }
  Object.assign(entry, { txHash, baseSepoliaBlock: v.block, from: v.from, execution: v.execution, txTo: v.to });
  console.log(`${key}: ${txHash} block ${v.block} from ${v.from}`);
}
writeProofs(next);
