// SN22 Desearch — web, reputation & OSINT verification of the payee.
// Live: Desearch `POST /search` (api.desearch.ai, `Authorization: <key>`) for
// scam / fraud reports about the payee domain and handle. Always: a real DNS-over-HTTPS lookup (does the
// domain exist at all?) plus deterministic look-alike / risky-TLD detectors.

import { timedJson } from '../http.js';
import { domainRisk, flag } from '../heuristics.js';
import { attempt, skipped, verdict } from './common.js';

export async function resolveDomain(ctx, domain) {
  const { json, ms } = await timedJson(ctx.fetch, `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=A`, { headers: { accept: 'application/dns-json' } }, 3500);
  return { ms, status: json.Status, answers: (json.Answer || []).length };
}

const SCAM_WORDS = /\b(scam|scammer|fraud|phishing|rug ?pull|drainer|impersonat\w*|fake)\b/gi;

// Count scam words only in results that name the payee themselves.
export function scamMentions(results, domain, handle) {
  let n = 0;
  for (const r of results) {
    const text = [r?.title, r?.url, r?.snippet, ...(Array.isArray(r?.highlights) ? r.highlights : [])].join(' ').toLowerCase();
    const names = (domain && text.includes(domain)) || (handle && text.includes(handle.toLowerCase()));
    if (names) n += (text.match(SCAM_WORDS) || []).length;
  }
  return n;
}

export async function run(invoice, ctx) {
  const domain = String(invoice.payee?.domain || '').toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const handle = String(invoice.payee?.x || '').replace(/^@/, '');
  const flags = domainRisk(domain);
  if (handle && !/^[A-Za-z0-9_]{1,15}$/.test(handle)) flags.push(flag('BAD_X_HANDLE', 'warn', `@${handle} is not a valid X handle`));
  if (handle && domainRisk(`${handle.replace(/_/g, '-')}.com`).some((f) => f.code === 'LOOKALIKE_DOMAIN')) flags.push(flag('LOOKALIKE_HANDLE', 'warn', `@${handle} imitates a known brand`));

  const probes = [];
  if (domain && !flags.some((f) => f.code === 'BAD_DOMAIN')) {
    const dns = await attempt('dns:cloudflare-doh', () => resolveDomain(ctx, domain));
    probes.push({ provider: dns.provider, ok: dns.ok, ms: dns.ms, error: dns.error, detail: dns.ok ? `status ${dns.value.status}, ${dns.value.answers} A records` : undefined });
    if (dns.ok && dns.value.status === 3) flags.push(flag('DOMAIN_NOT_FOUND', 'critical', `${domain} does not exist (NXDOMAIN)`));
    else if (dns.ok && dns.value.answers === 0) flags.push(flag('DOMAIN_NO_ADDRESS', 'warn', `${domain} has no A record`));
    else if (!dns.ok) flags.push(flag('DNS_UNCHECKED', 'info', 'DNS lookup did not answer'));
  }

  let live = skipped('desearch:search', 'DESEARCH_API_KEY not set');
  let hits = null;
  if (ctx.env.DESEARCH_API_KEY && (domain || handle)) {
    live = await attempt('desearch:search', async () => {
      const base = ctx.env.DESEARCH_BASE_URL || 'https://api.desearch.ai';
      const subject = [domain && `"${domain}"`, handle && `"@${handle}"`].filter(Boolean).join(' OR ');
      const { json } = await timedJson(ctx.fetch, `${base}/search`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: ctx.env.DESEARCH_API_KEY },
        body: JSON.stringify({ query: `${subject} scam fraud phishing`, mode: 'fast', count: 10, highlights: true }),
      }, Number(ctx.env.LIVE_TIMEOUT_MS || 9000));
      if (!Array.isArray(json?.results)) throw new Error('no results[]');
      return { results: json.results.length, mentions: scamMentions(json.results, domain, handle) };
    });
    if (live.ok) {
      hits = live.value.mentions;
      if (hits >= 3) flags.push(flag('SCAM_REPORTS', 'critical', `${hits} scam/fraud mentions next to the payee in live search`));
      else if (hits > 0) flags.push(flag('SCAM_MENTIONS', 'warn', `${hits} scam/fraud mention(s) in live search`));
    }
  }

  return verdict({
    flags,
    live,
    probes,
    evidence: { domain, handle: handle || null, detectors: flags.map((f) => f.code), liveMentions: hits, liveResults: live.ok ? live.value.results : null },
  });
}
