// On-chain memo format carried in the calldata of a Base Sepolia transaction.
//   DPBT1|SETTLE|<invoice id>|<bittensor_consensus_sha256>
//   DPBT1|BLOCK|<invoice id>|<audit_sha256>|<reason,reason,...>
// For a plain ETH transfer the memo is the whole calldata; for an ERC-20
// transfer() it is appended after the 68 ABI bytes (ignored by the token).

const SAFE = (s) => String(s ?? '').replace(/[^A-Za-z0-9._:<>\-]/g, '_').slice(0, 64);

export const settlementMemo = (invoiceId, hash) => `DPBT1|SETTLE|${SAFE(invoiceId)}|${hash}`;
// One reason per vetoing subnet first, so the memo shows who blocked it.
export function memoReasons(reasons = [], max = 5) {
  const seen = new Set();
  const first = [];
  const rest = [];
  for (const r of reasons) {
    const who = r.startsWith('VETO:') ? r.split(':')[1] : r;
    (seen.has(who) ? rest : first).push(r);
    seen.add(who);
  }
  return [...first, ...rest].slice(0, max);
}
export const blockMemo = (invoiceId, hash, reasons = []) => `DPBT1|BLOCK|${SAFE(invoiceId)}|${hash}|${memoReasons(reasons).map(SAFE).join(',')}`;

export const toHexData = (text) => `0x${[...new TextEncoder().encode(text)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;

export function parseMemo(data) {
  const hex = String(data || '').toLowerCase().replace(/^0x/, '');
  if (!hex || hex.length % 2) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  // latin1 keeps one char per byte, so the memo is found even when it is
  // nested inside a smart-account call (ERC-4337 / EIP-7702 execute()).
  const text = [...bytes].map((b) => String.fromCharCode(b)).join('');
  const m = /DPBT1\|(SETTLE|BLOCK)\|([A-Za-z0-9._:<>\-]{1,64})\|([0-9a-f]{64})(?:\|([A-Za-z0-9._:<>,\-]*))?/.exec(text);
  if (!m) return null;
  return { version: 'DPBT1', kind: m[1], invoiceId: m[2], hash: m[3], reasons: m[4] ? m[4].split(',') : [], nested: m.index > 0 };
}
