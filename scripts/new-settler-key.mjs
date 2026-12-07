// Creates the two Base Sepolia demo accounts used by scripts/settle-onchain.mjs
// and stores them in .settler.json (git-ignored). Prints addresses only.
//   settler  – signs the SETTLE and BLOCK transactions (needs a little Base Sepolia ETH)
//   merchant – the demo payee that receives the settlement
import { existsSync, writeFileSync } from 'node:fs';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const FILE = new URL('../.settler.json', import.meta.url);
if (existsSync(FILE)) {
  console.error('.settler.json already exists; refusing to overwrite.');
  process.exit(1);
}
const make = () => { const privateKey = generatePrivateKey(); return { address: privateKeyToAccount(privateKey).address, privateKey }; };
const data = { network: 'base-sepolia', settler: make(), merchant: make() };
writeFileSync(FILE, JSON.stringify(data, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ settler: data.settler.address, merchant: data.merchant.address }, null, 2));
