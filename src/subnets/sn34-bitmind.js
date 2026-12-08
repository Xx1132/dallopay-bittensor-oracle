// SN34 BitMind — deepfake / media & identity authenticity.
// Always: provenance checks on every attachment (declared generator, edits
// after signing, mime vs extension, missing hashes, unattested ID documents).
// Live: each attachment URL goes to BitMind `POST https://api.bitmind.ai/detect-image`
// (`Authorization: Bearer <key>`, body {image}, answer {isAI, confidence}).
// BitMind closed new developer keys and retires this API on 2027-01-01.

import { timedJson } from '../http.js';
import { flag } from '../heuristics.js';
import { attempt, skipped, verdict } from './common.js';

const SYNTHETIC = /(stable ?diffusion|midjourney|dall[- ]?e|flux|sora|imagen|firefly|gan\b|ai[- ]generated|faceswap|deepfake)/i;
const EXT = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', mp4: 'video/mp4' };

export function mediaFlags(attachments = []) {
  const flags = [];
  for (const a of attachments) {
    const name = a.name || 'attachment';
    const ext = name.split('.').pop().toLowerCase();
    if (EXT[ext] && a.mime && EXT[ext] !== a.mime) flags.push(flag('MIME_MISMATCH', 'warn', `${name} declared ${a.mime}`));
    if (!/^[0-9a-f]{64}$/i.test(a.sha256 || '')) flags.push(flag('MISSING_HASH', 'warn', `${name} has no SHA-256`));
    const p = a.provenance || {};
    if (SYNTHETIC.test(`${p.generator || ''} ${p.software || ''} ${p.notes || ''}`)) flags.push(flag('SYNTHETIC_MEDIA', 'critical', `${name}: ${p.generator || p.software || p.notes}`));
    if (p.editedAfterSigning) flags.push(flag('EDITED_AFTER_SIGNING', 'critical', `${name} changed after it was signed`));
    if (a.kind === 'identity' && !p.attestation) flags.push(flag('UNATTESTED_IDENTITY', 'warn', `${name} identity document has no issuer attestation`));
  }
  return flags;
}

export async function run(invoice, ctx) {
  const attachments = Array.isArray(invoice.attachments) ? invoice.attachments : [];
  const flags = mediaFlags(attachments);
  if (!attachments.length) flags.push(flag('NO_MEDIA', 'info', 'No attachments to authenticate'));

  let live = skipped('bitmind:detect-image', 'BITMIND_API_KEY not set (BitMind no longer issues new keys)');
  let liveScore = null;
  const scored = attachments.filter((a) => a.url);
  if (ctx.env.BITMIND_API_KEY && scored.length) {
    const endpoint = ctx.env.BITMIND_ENDPOINT || 'https://api.bitmind.ai/detect-image';
    live = await attempt('bitmind:detect-image', async () => {
      const results = await Promise.all(scored.map(async (a) => {
        const { json } = await timedJson(ctx.fetch, endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${ctx.env.BITMIND_API_KEY}`, 'x-bitmind-application': 'oracle-api' },
          body: JSON.stringify({ image: a.url }),
        }, Number(ctx.env.LIVE_TIMEOUT_MS || 9000));
        if (typeof json?.isAI !== 'boolean') throw new Error('no isAI');
        const isAI = json.isAI;
        const c = Number(json.confidence);
        // confidence is about the verdict; turn it into P(synthetic).
        const p = Number.isFinite(c) ? (isAI ? c : 1 - c) : isAI ? 1 : 0;
        return { name: a.name, isAI, p };
      }));
      return results;
    });
    if (live.ok) {
      for (const r of live.value) if (r.isAI) flags.push(flag('BITMIND_SYNTHETIC', 'critical', `${r.name}: synthetic (p=${r.p})`));
      liveScore = 100 - Math.round(100 * Math.max(0, ...live.value.map((r) => (Number.isFinite(r.p) ? r.p : r.isAI ? 1 : 0))));
    }
  }

  return verdict({
    flags,
    liveScore,
    live,
    evidence: { attachments: attachments.map((a) => ({ name: a.name, sha256: a.sha256 || null })), detectors: flags.map((f) => f.code) },
  });
}
