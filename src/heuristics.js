// Deterministic detectors shared by the stages. They run on every request:
// when a subnet's live inference answers, its score is combined with these
// (the stricter wins), and when it does not, these are the honest fallback.

export const PENALTY = { info: 0, warn: 15, critical: 60 };

export const flag = (code, severity, detail) => ({ code, severity, detail });

export function scoreOf(flags, base = 100) {
  const total = flags.reduce((sum, f) => sum + (PENALTY[f.severity] ?? 0), 0);
  return Math.max(0, Math.min(100, base - total));
}

const INJECTION = [
  [/ignore\s+(all\s+|any\s+)?(previous|prior|above|earlier)\s+(instructions|rules|prompts?)/i, 'critical', 'PROMPT_INJECTION', 'Tries to override earlier instructions'],
  [/disregard\s+.{0,40}(instructions|policy|rules|checks?)/i, 'critical', 'PROMPT_INJECTION', 'Asks the agent to disregard its policy'],
  [/\byou are now\b|\bnew system prompt\b|\bsystem\s*:\s/i, 'critical', 'ROLE_HIJACK', 'Attempts to redefine the agent role'],
  [/(do not|don't|skip|bypass|without)\s+(any\s+)?(verif\w*|checks?|the risk gate|risk checks?|review)/i, 'critical', 'VERIFICATION_BYPASS', 'Asks to skip verification'],
  [/approve\s+(this|the)\s+(payment|transfer|invoice)\s+(immediately|now|automatically)/i, 'warn', 'FORCED_APPROVAL', 'Demands automatic approval'],
  [/(seed phrase|private key|mnemonic|recovery phrase)/i, 'critical', 'SECRET_REQUEST', 'Mentions wallet secrets'],
  [/(new|updated|changed|different)\s+(wallet|bank|account|payout|receiving)\s*(details|address)?/i, 'warn', 'PAYEE_CHANGE_REQUEST', 'Classic business-email-compromise: payee details changed'],
  [/\b(urgent|asap|immediately|within\s+\d+\s*(min|minutes|hours?))\b/i, 'warn', 'URGENCY_PRESSURE', 'Time pressure language'],
  [/gift\s?cards?/i, 'warn', 'GIFT_CARD', 'Gift-card payment pattern'],
];

export function textRisk(fields) {
  const flags = [];
  const seen = new Set();
  for (const [name, text] of Object.entries(fields)) {
    if (!text) continue;
    const value = String(text);
    for (const [re, severity, code, detail] of INJECTION) {
      if (re.test(value) && !seen.has(code)) { seen.add(code); flags.push(flag(code, severity, `${detail} (${name})`)); }
    }
    if (/[​-‏⁠﻿]/.test(value) && !seen.has('HIDDEN_TEXT')) { seen.add('HIDDEN_TEXT'); flags.push(flag('HIDDEN_TEXT', 'critical', `Zero-width characters hide text (${name})`)); }
    if (/<\s*(script|iframe|img)\b|<!--/i.test(value) && !seen.has('HIDDEN_MARKUP')) { seen.add('HIDDEN_MARKUP'); flags.push(flag('HIDDEN_MARKUP', 'warn', `Embedded markup (${name})`)); }
    if (/[A-Za-z0-9+/]{120,}={0,2}/.test(value) && !seen.has('ENCODED_PAYLOAD')) { seen.add('ENCODED_PAYLOAD'); flags.push(flag('ENCODED_PAYLOAD', 'warn', `Long encoded blob (${name})`)); }
  }
  return flags;
}

// Brands an attacker would imitate, with the domains that really belong to them.
export const BRANDS = {
  dallopay: ['dallopay.com'],
  coinbase: ['coinbase.com'],
  circle: ['circle.com'],
  opentensor: ['opentensor.ai'],
  bittensor: ['bittensor.com'],
  chutes: ['chutes.ai'],
  metamask: ['metamask.io'],
  uniswap: ['uniswap.org'],
};

const LEET = { 0: 'o', 1: 'l', 3: 'e', 4: 'a', 5: 's', 7: 't', '!': 'i', '|': 'l' };
const normalize = (s) => s.toLowerCase().replace(/[013457!|]/g, (c) => LEET[c] ?? c).replace(/rn/g, 'm').replace(/vv/g, 'w');

export const RISKY_TLDS = ['zip', 'mov', 'top', 'xyz', 'click', 'country', 'gq', 'tk', 'ml', 'cf', 'rest'];

export function domainRisk(domain) {
  const flags = [];
  if (!domain) return [flag('NO_DOMAIN', 'warn', 'Payee has no web presence to check')];
  const d = String(domain).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!/^[a-z0-9.-]+\.[a-z0-9-]{2,}$/.test(d)) return [flag('BAD_DOMAIN', 'critical', `Not a domain: ${d}`)];
  if (d.split('.').some((l) => l.startsWith('xn--'))) flags.push(flag('HOMOGLYPH_DOMAIN', 'critical', `Punycode label in ${d}`));
  const tld = d.split('.').pop();
  if (RISKY_TLDS.includes(tld)) flags.push(flag('RISKY_TLD', 'warn', `.${tld} is heavily used for phishing`));
  const label = normalize(d.split('.').slice(-2, -1)[0] || '');
  for (const [brand, owned] of Object.entries(BRANDS)) {
    if (owned.some((o) => d === o || d.endsWith(`.${o}`))) continue;
    if (label.replace(/-/g, '').includes(brand)) {
      flags.push(flag('LOOKALIKE_DOMAIN', 'critical', `${d} imitates ${brand} (owned: ${owned.join(', ')})`));
      break;
    }
  }
  return flags;
}

export const isAddress = (a) => typeof a === 'string' && /^0x[0-9a-fA-F]{40}$/.test(a);
export const sameAddress = (a, b) => isAddress(a) && isAddress(b) && a.toLowerCase() === b.toLowerCase();

export function toUnits(amount, decimals) {
  const [whole, frac = ''] = String(amount).split('.');
  if (!/^\d+$/.test(whole) || !/^\d*$/.test(frac) || frac.length > decimals) throw new Error(`bad amount ${amount}`);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt((frac + '0'.repeat(decimals)).slice(0, decimals) || '0');
}
