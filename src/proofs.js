// Written by scripts/settle-onchain.mjs after it broadcasts the two proof
// transactions on Base Sepolia. Each entry keeps the exact evaluation record
// whose SHA-256 is in the transaction memo, so the hash can be recomputed.
export const PROOFS = { settle: null, block: null };
