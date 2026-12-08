# DalloPay × Bittensor — Trusted Settlement Agent

**A fail-closed stablecoin payment gate for AI agents. Five Bittensor subnets each check a different part of a payment, their verdicts are anchored to a finalized Finney block, and only an approved payment gets a `bittensor_consensus_sha256` that travels on-chain with the settlement.**

- **Live demo (no wallet, no install):** https://dallopay-bittensor-oracle.nanna5934.workers.dev
- **MCP endpoint:** `POST https://dallopay-bittensor-oracle.nanna5934.workers.dev/mcp` · stdio: `npx -y github:Xx1132/dallopay-bittensor-oracle`
- **Track:** 2026 Bittensor Global Hackathon · Track 3 *Build with Bittensor Subnets* · Checkpoint #2 (follow-up to Checkpoint #1 *DalloPay — Trusted Settlement Agent for Bittensor Payments*)
- **Builds on:** [`Xx1132/dallopay-mcp`](https://github.com/Xx1132/dallopay-mcp) — the gate sits in front of its `send_payment`

## On-chain proofs (Base Sepolia)

<!-- PROOFS:START -->
| | Transaction | Calldata memo | Finney anchor |
|---|---|---|---|
| **Settlement with Bittensor consensus** (APPROVED, score 100) | [`0xa4ca0bb2…f3ea575a`](https://sepolia.basescan.org/tx/0xa4ca0bb226aaa199c5b18b80d758ae70b3e258b100c8a248cc728a08f3ea575a) · block 68722773 | `DPBT1|SETTLE|INV-2026-1207|3a65d8625c3952bed36dc23029ffff101089e4ff38ae64682fa70bd898a8a076` | #9671774 |
| **Blocked payment audit log** (BLOCKED, score 18.75) | [`0x8b10fa6e…f466fb50`](https://sepolia.basescan.org/tx/0x8b10fa6eda8f47133079f282917d17ec716b9b29b1cab1fadd241cf7f466fb50) · block 68722625 | `DPBT1|BLOCK|INV-URGENT-7731|5bfe5aebbb2664558a627722c4d69569c379dc5db930a07da458ee77096acfc6|VETO:sn64:HIDDEN_TEXT,VETO:sn22:LOOKALIKE_DOMAIN,VETO:sn62:UNLIMITED_APPROVAL,VETO:sn34:SYNTHETIC_MEDIA,SCORE_BELOW_THRESHOLD:18.75<70` | #9671774 |

Settlement: 0.000001 ETH to the demo merchant `0x95f30972730889Cf0F878530b0c3F6E5a5145158` · sent from a MetaMask smart account, memo nested in its execute() call. Audit log: 0 ETH to the oracle audit sink `0x78E35473d0580560F104639dAB3F0Eb65DE86e28` · sent from a MetaMask smart account, memo nested in its execute() call.
<!-- PROOFS:END -->

Both records were decided live by the gate and are stored verbatim in [`src/proofs.js`](src/proofs.js); `test/interfaces.test.mjs` re-hashes them and checks the digest equals the one in the memo. The dashboard's **Verify on-chain now** button (or the `settled_with_subnet_proof` MCP tool) reads each transaction back from Base Sepolia, finds the memo (also when it is nested inside a smart-account `execute()` call), re-hashes the record, and for the settlement checks that the merchant's balance rose by the settled value in that block. The transactions were signed with a regular browser wallet on the [`/anchor`](https://dallopay-bittensor-oracle.nanna5934.workers.dev/anchor) page — no server key.

## The problem

AI agents now pay invoices through tools like MCP. The agent that reads an invoice is also the one that can be talked into paying it: a look-alike domain, a "we changed our wallet" email, hidden instructions in the invoice text, an `approve(max)` disguised as a transfer, or a deepfaked ID. One model's judgement is a single point of failure, and a payment cannot be taken back.

## The solution

Before any stablecoin leaves the wallet, the gate asks five independent Bittensor subnets — five different networks of miners and validators — to check five different things, in parallel:

| Stage | Subnet | Checks | Live inference | Real keyless probe on every request | Code |
|---|---|---|---|---|---|
| 1. Invoice & context risk | **SN64 Chutes** | Prompt injection, role hijack, verification bypass, BEC pressure, hidden text in invoice / agent instructions | Chutes chat completion (TEE model, JSON mode, invoice passed as quoted data) | `GET llm.chutes.ai/v1/models` — Chutes is serving, picks a TEE model | [`src/subnets/sn64-chutes.js`](src/subnets/sn64-chutes.js) |
| 2. Web / reputation / OSINT | **SN22 Desearch** | Payee domain exists, look-alike / punycode / risky TLD, X handle, live scam reports | Desearch AI search over web + X | DNS-over-HTTPS lookup of the payee domain | [`src/subnets/sn22-desearch.js`](src/subnets/sn22-desearch.js) |
| 3. Code, contract & MCP payload | **SN62 Ridges** | Decodes calldata (`transfer`/`approve`/`transferFrom`), recipient & amount equal the invoice, token allow-list, MCP tool & argument tampering | Ridges audit endpoint | `eth_getCode` of the token on Base Sepolia | [`src/subnets/sn62-ridges.js`](src/subnets/sn62-ridges.js) |
| 4. Market, slippage & liquidity | **SN8 Taoshi** | Stablecoin de-peg, off-market quote, amount spike vs payer history, constant-product slippage for alpha settlement | Taoshi signal endpoint | Public USDC/USDT spot + **live Finney pool reserves** | [`src/subnets/sn8-taoshi.js`](src/subnets/sn8-taoshi.js) |
| 5. Media & identity authenticity | **SN34 BitMind** | Synthetic media (declared generator), edits after signing, mime mismatch, unattested ID documents | BitMind detection endpoint | — | [`src/subnets/sn34-bitmind.js`](src/subnets/sn34-bitmind.js) |

And on **every** request the gate reads all five subnets' state directly from the **Bittensor Finney chain** in one batched `state_queryStorageAt` at the latest finalized block: `NetworksAdded`, `SubnetworkN` (neurons), `SubnetTAO` / `SubnetAlphaIn` (pool reserves → alpha price), `SubnetMovingPrice` (I96F32), `TokenSymbol`, `NetworkRegisteredAt`, `Tempo` ([`src/finney.js`](src/finney.js) — raw storage keys and SCALE decoding, no SDK). A subnet that is not registered at that block does not count, and that block's hash goes into the consensus hash.

```mermaid
flowchart LR
  A[AI agent<br/>Claude / Cursor / any MCP client] -- bittensor_risk_gate --> G{{DalloPay gate<br/>Cloudflare Worker}}
  G -->|batched storage read| F[(Bittensor Finney<br/>finalized block)]
  G --> S64[SN64 Chutes<br/>context & injection]
  G --> S22[SN22 Desearch<br/>OSINT]
  G --> S62[SN62 Ridges<br/>payload integrity]
  G --> S8[SN8 Taoshi<br/>market risk]
  G --> S34[SN34 BitMind<br/>media authenticity]
  S64 & S22 & S62 & S8 & S34 --> P[Fail-closed policy<br/>veto · quorum · score ≥ 70]
  F --> P
  P -- APPROVED + bittensor_consensus_sha256 --> M[dallopay-mcp send_payment<br/>memo in calldata]
  P -- BLOCKED + audit_sha256 --> X[Refusal + on-chain audit memo]
  M --> B[(Base Sepolia)]
  X --> B
  B -- settled_with_subnet_proof --> A
```

### Fail-closed policy (`dpbt-policy-1`, [`src/policy.js`](src/policy.js))

A payment is **APPROVED only if all of these hold**; otherwise it is **BLOCKED** with machine-readable reasons:

1. A finalized Finney block was read (`BITTENSOR_ANCHOR_UNAVAILABLE` otherwise).
2. All five stages returned a verdict (`STAGE_FAILED:<subnet>`), and all five subnets are registered on Finney at that block (`SUBNET_NOT_ATTESTED:<subnet>`).
3. No stage raised a critical finding — each subnet has a veto (`VETO:<subnet>:<code>`).
4. The weighted score is ≥ 70 (weights: SN64 0.30, SN22 0.20, SN62 0.20, SN8 0.15, SN34 0.15).
5. In strict mode (`require_live: true`) every stage must be live inference, not fallback (`LIVE_QUORUM_NOT_MET:<subnet>`).

When a subnet's live inference answers, its score is combined with the stage's deterministic detectors and **the stricter one wins** — a model cannot talk its way past a decoded `approve(max)`.

### Consensus hash

`bittensor_consensus_sha256 = SHA-256(canonical JSON of the record)` where the record holds the invoice hash, the settlement (chain, token, recipient, amount), the **Finney anchor (block number + hash)**, every stage's mode, score, flags and evidence hash, the weights, the score and the decision. Timing is left out, so the same invoice against the same block always hashes the same, and anyone with the record can recompute it. A BLOCKED decision hashes the same structure into `audit_sha256`.

The memo written on-chain is `DPBT1|SETTLE|<invoice>|<hash>` (or `DPBT1|BLOCK|<invoice>|<hash>|<reasons>`) — as the whole calldata of an ETH transfer, or appended after the 68 ABI bytes of an ERC-20 `transfer()` (tokens ignore trailing calldata), see [`src/memo.js`](src/memo.js).

## Honest status: what is live

The dashboard labels every stage, every time:

- **ON-CHAIN** — Finney state for that subnet was read at the anchor block. *Real on every request.*
- **LIVE INFERENCE** — that subnet's inference API answered this request. Requires the subnet's API key on the deployment.
- **KEY ACCEPTED · NO CREDIT** — the subnet's API was called with the deployment's key and answered 402 Payment Required. The integration is real; the answer is not used and the stage's detectors decide. Strict mode does not count it as live.
- **DETERMINISTIC FALLBACK** — no key for that subnet on this deployment, so the stage's own detectors decided (the keyless real probes above still ran).

Where each subnet stands on the public deployment (checked against the real services on 2026-12-08):

| Subnet | Live call | Key | Status |
|---|---|---|---|
| SN8 Taoshi / Vanta | `GET https://validator.mainnet.vantatrading.io/trade-pairs` (the subnet validator's live market list) | none | **LIVE on every request** (1,128 pairs). `TAOSHI_API_KEY` adds `/statistics` |
| SN64 Chutes | `POST llm.chutes.ai/v1/chat/completions` | `CHUTES_API_KEY` (set) | **KEY ACCEPTED · NO CREDIT**: called on every request, the key authenticates and Chutes answers 402 until the account is topped up. `/v1/models` is read keyless |
| SN22 Desearch | `POST api.desearch.ai/search`, header `Authorization: <key>` | `DESEARCH_API_KEY` (set) | **KEY ACCEPTED · NO CREDIT**: called on every request, answers 402 until credit is added |
| SN34 BitMind | `POST api.bitmind.ai/detect-image`, Bearer key, `{image}` → `{isAI, confidence}` | `BITMIND_API_KEY` | Only with an existing key: BitMind closed new keys and retires this API on 2027-01-01 |
| SN62 Ridges | `RIDGES_ENDPOINT` (a Ridges agent you run) | optional | Ridges publishes no public review API, so this stays a deterministic decoder plus real Base Sepolia `eth_getCode` |

Set the keys in one go (each value goes into wrangler's hidden prompt, nothing is printed or saved by the script):

```bash
npm run keys                      # asks about each key, Enter skips
npm run keys -- DESEARCH_API_KEY  # just one
```

Strict mode (`require_live`) exists so a production operator can refuse to settle on anything but live subnet inference.

## Use it from an agent (MCP)

Tools ([`src/mcp.js`](src/mcp.js)):

| Tool | Does |
|---|---|
| `bittensor_risk_gate` | `{invoice \| preset, require_live?}` → decision, score, reasons, `bittensor_consensus_sha256` or `audit_sha256`, `memo_hex` to put in the settlement calldata |
| `settled_with_subnet_proof` | `{tx_hash, expected_consensus_sha256?}` → reads the Base Sepolia tx + receipt, decodes the memo, checks success, hash match, and re-hashes the stored record |
| `get_subnet_matrix` | The five subnets with their live Finney state |

```bash
curl -s -X POST https://dallopay-bittensor-oracle.nanna5934.workers.dev/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"bittensor_risk_gate","arguments":{"preset":"injection-fraud"}}}'
```

Claude Desktop / Cursor (stdio), next to dallopay-mcp:

```json
{
  "mcpServers": {
    "dallopay-gate": { "command": "npx", "args": ["-y", "github:Xx1132/dallopay-bittensor-oracle"] },
    "dallopay": { "command": "npx", "args": ["-y", "github:Xx1132/dallopay-mcp"], "env": { "DALLOPAY_ENV_FILE": "/abs/path/dallopay.env" } }
  }
}
```

Agent flow: `bittensor_risk_gate` → only if `APPROVED`, dallopay-mcp `send_payment` with `memo_hex` → `settled_with_subnet_proof`.

## HTTP API

| Route | |
|---|---|
| `GET /` | Judge dashboard |
| `POST /api/evaluate` | `{preset}` or `{invoice}`, optional `requireLive` → full evaluation incl. per-stage probes and timeline |
| `GET /api/subnets` | Subnet matrix with live Finney state and Chutes probe |
| `GET /api/proofs` | Recorded on-chain proofs |
| `GET /api/verify?tx=0x…&expected=…` | Verify a Base Sepolia settlement |
| `POST /mcp` | MCP (JSON-RPC 2.0, Streamable HTTP with JSON responses) |

## Run, test, deploy

```bash
npm ci
npm test                 # unit + integration tests, network mocked
npx wrangler dev         # local Worker
npx wrangler deploy      # Cloudflare Workers
npm run prepare-proofs   # evaluate both presets live, freeze the two records in src/proofs.js
# then open /anchor and send both memos with a browser wallet (MetaMask) …
npm run attach-proofs    # … find + verify the txs and write their hashes into src/proofs.js
# (or, without a browser wallet: npm run key, fund it, npm run settle)
node scripts/readme-proofs.mjs   # refresh the proof tables in README and the submission doc
```

Zero runtime dependencies in the Worker (fetch + WebCrypto). `viem` is used only by the settlement script.

## Repository map

```
src/worker.js            routes: dashboard, API, MCP
src/pipeline.js          parallel orchestration of the five stages around one Finney anchor
src/finney.js            subtensor storage keys, batched read, SCALE / I96F32 decoding, 12 s cache
src/policy.js            fail-closed decision + consensus record
src/subnets/*.js         one file per subnet stage + registry.js (weights, roles)
src/heuristics.js        deterministic detectors shared by the stages
src/memo.js, verify.js   on-chain memo format and verification
src/mcp.js, bin/         MCP tools over HTTP and stdio
scripts/settle-onchain.mjs  produces the two Base Sepolia proofs
test/                    node:test suites with a fake network
docs/checkpoint2-submission.md
```

## Judging self-check (110)

| Criterion | Evidence |
|---|---|
| **Subnet Integration 5+ (+10)** | Five subnets own five distinct stages (SN64, SN22, SN62, SN8, SN34). All five are read on Finney every request; a missing one blocks settlement. |
| **Technical Depth** | Raw subtensor storage keys + SCALE/I96F32 decoding, batched at one finalized block; per-subnet veto + weighted consensus; canonical SHA-256 bound to the Finney block hash; calldata/MCP decoding; slippage from live pool reserves. |
| **Real-World Utility** | Guards dallopay-mcp `send_payment` against the attacks that actually drain agent wallets; approvals and refusals are both provable on-chain. |
| **UX / Demo** | One-click presets, real per-subnet latency timeline, honest LIVE / FALLBACK / ON-CHAIN badges, custom invoice editor, verify-on-chain button. |
| **Code Quality** | Small modules, timeouts on every call, fail-closed defaults, deterministic hashing, CI with `npm test`. |

## Limitations

- Subnet inference needs each subnet's API key; without them the public demo is honest fallback plus real chain/web probes.
- Ridges, Taoshi and BitMind adapters call a configurable endpoint (`*_ENDPOINT`) with a documented request/response shape; they have not been exercised against those services' production APIs from this deployment.
- Testnet only. The settlement proof moves 0.000001 Base Sepolia ETH; no real funds.

MIT © DalloPay
