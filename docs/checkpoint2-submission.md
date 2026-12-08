# Checkpoint #2 — submission draft

Typeform opens 2026-12-14. Copy each answer into the matching field. Items in _italics_ still need you (demo video, team details).

---

**Project name**
DalloPay — Trusted Settlement Agent for Bittensor Payments

**Track**
Track 3 — Build with Bittensor Subnets

**One-line description**
A fail-closed stablecoin payment gate for AI agents: five Bittensor subnets each check a different part of a payment, their verdicts are anchored to a finalized Finney block, and only an approved payment gets a consensus hash that travels on-chain with the settlement.

**Live demo**
https://dallopay-bittensor-oracle.nanna5934.workers.dev (no wallet, no install — click Preset 1 or Preset 2)

**Source code**
https://github.com/Xx1132/dallopay-bittensor-oracle (MIT)

**Demo video**
_Add the link after recording (suggested 2 minutes: Preset 1 → Preset 2 → subnet matrix → Verify on-chain)._

**What problem does it solve?**
AI agents now pay invoices through MCP tools, and the agent that reads an invoice is the same one that can be talked into paying it: look-alike domains, "our wallet changed" messages, hidden prompt-injection in invoice text, an unlimited `approve()` disguised as a payment, deepfaked IDs. One model's judgement is a single point of failure, and a stablecoin payment cannot be reversed.

**How does it work?**
Before any stablecoin leaves the wallet, the gate runs five subnet stages in parallel and reads all five subnets' state from the Bittensor Finney chain at the latest finalized block:
1. SN64 Chutes — LLM invoice & context risk (prompt injection, role hijack, verification bypass, BEC pressure, hidden text).
2. SN22 Desearch — web/OSINT: payee domain exists, look-alike / punycode domains, live scam reports on web and X.
3. SN62 Ridges — code & payload integrity: decodes the settlement calldata and the agent's MCP tool payload and proves they move exactly the invoiced amount of an allow-listed token to the invoiced payee.
4. SN8 Taoshi — market risk: stablecoin de-peg, off-market quote, amount spikes, slippage computed from live Finney alpha-pool reserves.
5. SN34 BitMind — media & identity authenticity of attached invoices and IDs.
A fail-closed policy blocks on any critical finding (each subnet has a veto), any missing or unregistered subnet, a missing Finney anchor, or a weighted score under 70. Only an APPROVED decision produces `bittensor_consensus_sha256` — SHA-256 over a canonical record that includes the Finney block hash, every subnet's verdict and the settlement terms — which is written into the settlement calldata on Base Sepolia. A BLOCKED decision produces an `audit_sha256` that can be anchored on-chain as a refusal record.

**Which Bittensor subnets do you use, and how? (5+ for the bonus)**
- SN64 Chutes — inference for invoice/context risk (chat completion on a TEE model; model discovery is a live keyless call on every request). Code: `src/subnets/sn64-chutes.js`
- SN22 Desearch — live web + X search for scam reports about the payee. Code: `src/subnets/sn22-desearch.js`
- SN62 Ridges — payload/contract integrity review. Code: `src/subnets/sn62-ridges.js`
- SN8 Taoshi — market/volatility signal plus slippage from on-chain pool reserves. Code: `src/subnets/sn8-taoshi.js`
- SN34 BitMind — synthetic media detection. Code: `src/subnets/sn34-bitmind.js`
- Plus the Bittensor chain itself: one batched `state_queryStorageAt` per request reads `NetworksAdded`, `SubnetworkN`, `SubnetTAO`, `SubnetAlphaIn`, `SubnetMovingPrice`, `TokenSymbol`, `NetworkRegisteredAt`, `Tempo` for all five subnets (raw storage keys, SCALE and I96F32 decoding). Code: `src/finney.js`

**What is live and what is simulated? (please be precise)**
Real on every request: Finney chain reads for all five subnets and the anchor block, Chutes model discovery, DNS-over-HTTPS for the payee domain, Base Sepolia `eth_getCode` for the token, public stablecoin spot price. SN8 is live keyless: every request reads the subnet validator's live market list (validator.mainnet.vantatrading.io/trade-pairs). Chutes chat and Desearch /search are called with the deployment's keys on every request; the keys authenticate but the accounts hold no credit yet, so both answer 402 and the dashboard says KEY ACCEPTED · NO CREDIT (topping up turns them LIVE with no code change). BitMind /detect-image runs live only with an existing key (BitMind closed new keys and retires its API on 2027-01-01); Ridges publishes no public review API, so SN62 runs live only against a Ridges agent the operator points it at; otherwise the stage's deterministic detectors decide and the dashboard labels it DETERMINISTIC FALLBACK. Strict mode (`require_live`) refuses to settle unless all five answered live.

**On-chain proof**
<!-- PROOFS:START -->
- Settlement carrying `bittensor_consensus_sha256` = `3a65d8625c3952bed36dc23029ffff101089e4ff38ae64682fa70bd898a8a076`: https://sepolia.basescan.org/tx/0xa4ca0bb226aaa199c5b18b80d758ae70b3e258b100c8a248cc728a08f3ea575a
- Blocked payment audit log, `audit_sha256` = `5bfe5aebbb2664558a627722c4d69569c379dc5db930a07da458ee77096acfc6`: https://sepolia.basescan.org/tx/0x8b10fa6eda8f47133079f282917d17ec716b9b29b1cab1fadd241cf7f466fb50
- Both verdicts anchored to Bittensor Finney block #9671774; the full records are in `src/proofs.js` and re-hash to the memo digests.
<!-- PROOFS:END -->

**What did you build since Checkpoint #1?**
Checkpoint #1 described the Trusted Settlement Agent. Checkpoint #2 is the working prototype: the five-subnet pipeline, the Finney anchor, the fail-closed policy and consensus hash, two MCP tools (`bittensor_risk_gate`, `settled_with_subnet_proof`) that sit in front of our existing `dallopay-mcp` `send_payment`, a public dashboard on Cloudflare Workers, the two Base Sepolia proof transactions, and a test suite (node:test, CI on every push).

**Technical architecture**
Cloudflare Worker with zero runtime dependencies (fetch + WebCrypto). `pipeline.js` starts the Finney snapshot and the five stages concurrently with per-call timeouts; `policy.js` decides and builds the canonical record; `memo.js` encodes `DPBT1|SETTLE|…` / `DPBT1|BLOCK|…` calldata; `verify.js` reads a transaction back and re-hashes the stored record; `mcp.js` serves the tools over Streamable HTTP (`POST /mcp`) and stdio. Diagram in the README.

**Biggest challenge**
Keeping the demo honest without hiding failures: every stage reports whether its inference was live or a deterministic fallback, real probes still run without keys, and the gate fails closed instead of guessing when the chain or a subnet does not answer.

**Next steps**
1. Add Chutes and Desearch keys to the public deployment so SN64 and SN22 run live inference by default.
2. Wire Ridges, Taoshi and BitMind production endpoints and enable strict mode for real merchants.
3. Settle in stablecoins (tUSDT / USDC) with the memo appended to the ERC-20 transfer, through dallopay-mcp on Base mainnet behind the gate.
4. Weight subnet votes by their on-chain economic state (TAO reserve, neuron count) read at the anchor block.

**Team**
_Name, role, contact._
