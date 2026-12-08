#!/usr/bin/env node
// Store subnet API keys as Cloudflare Worker secrets, one prompt at a time.
//   npm run keys                    → asks about every key, Enter skips
//   npm run keys -- CHUTES_API_KEY  → only the keys you name
// The value is typed into wrangler's own hidden prompt: this script never
// sees, prints or writes it. Works from any folder.
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WORKER = 'dallopay-bittensor-oracle';
const KEYS = [
  ['CHUTES_API_KEY', 'SN64 Chutes   – https://chutes.ai (API keys)'],
  ['DESEARCH_API_KEY', 'SN22 Desearch – https://console.desearch.ai'],
  ['TAOSHI_API_KEY', 'SN8 Taoshi    – optional, SN8 is live without it (Request Network key from Taoshi)'],
  ['BITMIND_API_KEY', 'SN34 BitMind  – only an existing key: BitMind no longer issues new ones'],
  ['RIDGES_ENDPOINT', 'SN62 Ridges   – URL of a Ridges agent you run (no public Ridges API)'],
  ['RIDGES_API_KEY', 'SN62 Ridges   – optional key for that endpoint'],
];

const wrangler = (args, opts = {}) => spawnSync('npx', ['wrangler', ...args, '--name', WORKER], { cwd: ROOT, shell: process.platform === 'win32', ...opts });

const listed = wrangler(['secret', 'list'], { encoding: 'utf8' });
const present = new Set((listed.stdout?.match(/"name":\s*"([A-Z0-9_]+)"/g) || []).map((m) => m.match(/"([A-Z0-9_]+)"$/)[1]));

const wanted = process.argv.slice(2).map((k) => k.toUpperCase());
const todo = wanted.length ? KEYS.filter(([k]) => wanted.includes(k)) : KEYS;
if (wanted.length && !todo.length) { console.error(`Unknown key. Choose from: ${KEYS.map(([k]) => k).join(', ')}`); process.exit(1); }

const rl = createInterface({ input: process.stdin, output: process.stdout });
for (const [name, about] of todo) {
  const state = present.has(name) ? 'set' : 'not set';
  const answer = wanted.length ? 'y' : (await rl.question(`${name} (${state}) · ${about}\n  Set it now? [y/N] `)).trim().toLowerCase();
  if (answer !== 'y') continue;
  rl.pause();
  console.log(`  Paste the value at wrangler's prompt (it is hidden), then Enter.`);
  const r = wrangler(['secret', 'put', name], { stdio: 'inherit' });
  rl.resume();
  console.log(r.status === 0 ? `  ✓ ${name} stored` : `  ✗ ${name} not stored (wrangler exit ${r.status})`);
}
rl.close();
console.log(`\nSecrets apply to the live Worker at once. Check: https://${WORKER}.nanna5934.workers.dev/api/subnets`);
