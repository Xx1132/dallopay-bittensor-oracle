// The five Bittensor subnets the settlement gate depends on. Each one owns a
// distinct stage of the payment pipeline; weights sum to 1.

export const SUBNETS = [
  {
    netuid: 64,
    key: 'sn64',
    name: 'Chutes',
    stage: 'Invoice & context risk inference',
    role: 'LLM reads the invoice, merchant request and agent instructions as data and scores fraud and prompt-injection risk.',
    weight: 0.3,
    liveVia: 'Chutes OpenAI-compatible API (llm.chutes.ai, CHUTES_API_KEY)',
    code: 'src/subnets/sn64-chutes.js',
  },
  {
    netuid: 22,
    key: 'sn22',
    name: 'Desearch',
    stage: 'Web / reputation / OSINT verification',
    role: 'Checks that the payee domain and X handle exist and searches the live web for recent scam reports.',
    weight: 0.2,
    liveVia: 'Desearch POST /search (api.desearch.ai, DESEARCH_API_KEY) + DNS-over-HTTPS',
    code: 'src/subnets/sn22-desearch.js',
  },
  {
    netuid: 62,
    key: 'sn62',
    name: 'Ridges',
    stage: 'Code, contract & MCP payload integrity',
    role: 'Decodes the settlement calldata and MCP tool payload and proves they move exactly the invoiced amount to the invoiced payee.',
    weight: 0.2,
    liveVia: 'Your Ridges agent (RIDGES_ENDPOINT; Ridges has no public review API) + Base Sepolia eth_getCode',
    code: 'src/subnets/sn62-ridges.js',
  },
  {
    netuid: 8,
    key: 'sn8',
    name: 'Taoshi (Proprietary Trading Network)',
    stage: 'Market price, slippage & liquidity risk',
    role: 'Flags stablecoin de-pegs, off-market quotes, and slippage on alpha-pool settlement using live Finney pool reserves.',
    weight: 0.15,
    liveVia: 'SN8 validator REST (validator.mainnet.vantatrading.io /trade-pairs keyless, /statistics with TAOSHI_API_KEY) + Finney pool reserves',
    code: 'src/subnets/sn8-taoshi.js',
  },
  {
    netuid: 34,
    key: 'sn34',
    name: 'BitMind',
    stage: 'Deepfake / media & identity authenticity',
    role: 'Scores attached invoices, IDs and screenshots for synthetic or manipulated media.',
    weight: 0.15,
    liveVia: 'BitMind POST /detect-image (BITMIND_API_KEY; BitMind closed new keys, API retires 2027-01-01)',
    code: 'src/subnets/sn34-bitmind.js',
  },
];

export const NETUIDS = SUBNETS.map((s) => s.netuid);
export const byKey = Object.fromEntries(SUBNETS.map((s) => [s.key, s]));
