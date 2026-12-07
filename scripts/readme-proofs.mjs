// Rewrites the PROOFS:START..END blocks in README.md and
// docs/checkpoint2-submission.md from src/proofs.js.
import { readFileSync, writeFileSync } from 'node:fs';
import { PROOFS } from '../src/proofs.js';

const link = (p) => (p?.txHash ? `[\`${p.txHash.slice(0, 10)}…${p.txHash.slice(-8)}\`](https://sepolia.basescan.org/tx/${p.txHash})` : '_pending_');
const block = (p) => (p?.baseSepoliaBlock ? ` · block ${p.baseSepoliaBlock}` : '');
const how = (p) => (p?.execution === 'smart-account' ? ' · sent from a MetaMask smart account, memo nested in its execute() call' : '');
const s = PROOFS.settle;
const b = PROOFS.block;

const readme = `| | Transaction | Calldata memo | Finney anchor |
|---|---|---|---|
| **Settlement with Bittensor consensus** (APPROVED, score ${s?.record.score}) | ${link(s)}${block(s)} | \`${s?.memo}\` | #${s?.record.anchor.block} |
| **Blocked payment audit log** (BLOCKED, score ${b?.record.score}) | ${link(b)}${block(b)} | \`${b?.memo}\` | #${b?.record.anchor.block} |

Settlement: 0.000001 ETH to the demo merchant \`${s?.to}\`${how(s)}. Audit log: 0 ETH to the oracle audit sink \`${b?.to}\`${how(b)}.`;

const doc = `- Settlement carrying \`bittensor_consensus_sha256\` = \`${s?.digest}\`: ${s?.txHash ? `https://sepolia.basescan.org/tx/${s.txHash}` : '_pending_'}
- Blocked payment audit log, \`audit_sha256\` = \`${b?.digest}\`: ${b?.txHash ? `https://sepolia.basescan.org/tx/${b.txHash}` : '_pending_'}
- Both verdicts anchored to Bittensor Finney block #${s?.record.anchor.block}; the full records are in \`src/proofs.js\` and re-hash to the memo digests.`;

for (const [file, text] of [['README.md', readme], ['docs/checkpoint2-submission.md', doc]]) {
  const url = new URL(`../${file}`, import.meta.url);
  const src = readFileSync(url, 'utf8');
  const out = src.replace(/<!-- PROOFS:START -->[\s\S]*?<!-- PROOFS:END -->/, `<!-- PROOFS:START -->\n${text}\n<!-- PROOFS:END -->`);
  writeFileSync(url, out);
  console.log(`${file}: ${out === src ? 'unchanged' : 'updated'}`);
}
