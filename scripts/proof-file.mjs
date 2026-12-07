import { writeFileSync } from 'node:fs';

// The BLOCK audit memo is written in a zero-value transaction to this
// DalloPay demo address (the oracle's audit sink), so it is easy to find.
export const AUDIT_SINK = '0x78E35473d0580560F104639dAB3F0Eb65DE86e28';
export const SETTLE_VALUE_WEI = '1000000000000'; // 0.000001 ETH

export function writeProofs(proofs) {
  writeFileSync(new URL('../src/proofs.js', import.meta.url), `// Written by scripts/prepare-proofs.mjs (records) and scripts/attach-proofs.mjs
// (transaction hashes). Each entry keeps the exact evaluation record whose
// SHA-256 is in the transaction memo, so anyone can re-hash it
// (test/interfaces.test.mjs does).
export const PROOFS = ${JSON.stringify(proofs, null, 2)};
`);
}
