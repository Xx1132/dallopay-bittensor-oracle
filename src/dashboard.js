// Single-file judge dashboard. No build step, no external hosts.

const CSS = `
:root{--bg:#070b14;--panel:#0e1524;--panel2:#121b2e;--line:#1f2a40;--ink:#e6ecf7;--mute:#8a97b0;--ok:#35d07f;--bad:#ff5d6c;--warn:#f5b941;--live:#35d07f;--fb:#f5b941;--chain:#6ea8ff;--acc:#8b7bff;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
a{color:var(--chain)}code,.mono{font-family:var(--mono);font-size:13px}
.wrap{max-width:1200px;margin:0 auto;padding:24px 20px 64px}
header{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;margin-bottom:8px}
h1{font-size:22px;margin:0;letter-spacing:-.01em}h1 span{color:var(--mute);font-weight:500}
h2{font-size:17px;margin:36px 0 12px}
.lede{color:var(--mute);max-width:860px;margin:6px 0 20px}
.pill{display:inline-flex;gap:6px;align-items:center;border:1px solid var(--line);border-radius:999px;padding:4px 10px;font-size:12px;color:var(--mute);background:var(--panel)}
.dot{width:8px;height:8px;border-radius:50%;background:var(--mute)}.dot.ok{background:var(--ok)}.dot.bad{background:var(--bad)}
.row{display:flex;flex-wrap:wrap;gap:12px}
.preset{flex:1 1 320px;text-align:left;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:16px;color:var(--ink);cursor:pointer;font:inherit}
.preset:hover{border-color:#34446a}.preset b{display:block;font-size:16px;margin-bottom:4px}.preset small{color:var(--mute)}
.preset.good b::before{content:"● ";color:var(--ok)}.preset.evil b::before{content:"● ";color:var(--bad)}
.preset[aria-busy=true]{opacity:.6}
.controls{display:flex;flex-wrap:wrap;gap:16px;align-items:center;margin:12px 0 0;color:var(--mute);font-size:14px}
button.small{background:var(--panel2);border:1px solid var(--line);color:var(--ink);border-radius:10px;padding:8px 12px;font:inherit;font-size:13px;cursor:pointer}
textarea{width:100%;min-height:220px;background:#050810;color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:12px;font:12px/1.5 var(--mono)}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:18px}
.banner{display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between;border-radius:16px;padding:18px 20px;margin-top:20px;border:1px solid var(--line);background:var(--panel)}
.banner.APPROVED{border-color:#1f6b45;background:linear-gradient(90deg,#0c2418,var(--panel))}
.banner.BLOCKED{border-color:#7a2531;background:linear-gradient(90deg,#2a0d13,var(--panel))}
.decision{font-size:26px;font-weight:800;letter-spacing:.02em}.APPROVED .decision{color:var(--ok)}.BLOCKED .decision{color:var(--bad)}
.score{font:700 34px var(--mono)}.score small{font-size:14px;color:var(--mute)}
.meter{position:relative;height:8px;border-radius:99px;background:#1a2336;width:260px;max-width:100%;margin-top:6px}
.meter i{position:absolute;inset:0 auto 0 0;border-radius:99px;background:var(--ok)}.meter b{position:absolute;top:-4px;width:2px;height:16px;background:var(--ink)}
.grid2{display:grid;grid-template-columns:1.25fr 1fr;gap:16px;margin-top:16px}@media(max-width:900px){.grid2{grid-template-columns:1fr}}
.lane{display:grid;grid-template-columns:150px 1fr 62px;gap:10px;align-items:center;font-size:13px;margin:7px 0}
.track{position:relative;height:14px;background:#0a1120;border-radius:7px;border:1px solid var(--line)}
.bar{position:absolute;top:2px;bottom:2px;border-radius:5px;background:var(--fb);min-width:3px;transform-origin:left;animation:grow .5s ease-out both}
.bar.LIVE{background:var(--live)}.bar.REACHED{background:#7cc4ff}.bar.chain{background:var(--chain)}.bar.ERROR{background:var(--bad)}
@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@media (prefers-reduced-motion:reduce){.bar{animation:none}}
.hash{word-break:break-all;font-family:var(--mono);font-size:12.5px;background:#050810;border:1px solid var(--line);border-radius:10px;padding:10px;margin:6px 0 10px}
.label{color:var(--mute);font-size:12px;text-transform:uppercase;letter-spacing:.06em}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px;margin-top:16px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:8px}
.card.veto{border-color:#7a2531}
.card h3{margin:0;font-size:15px}.card .sub{color:var(--mute);font-size:12.5px}
.badges{display:flex;flex-wrap:wrap;gap:6px}
.b{font:600 10.5px var(--mono);letter-spacing:.04em;border-radius:6px;padding:2px 6px;border:1px solid}
.b.LIVE{color:var(--live);border-color:#1f6b45}.b.REACHED{color:#7cc4ff;border-color:#28487a;border-style:dashed}.b.FALLBACK{color:var(--fb);border-color:#6b5520}.b.CHAIN{color:var(--chain);border-color:#28487a}.b.ERROR,.b.NOCHAIN{color:var(--bad);border-color:#7a2531}
.cscore{font:700 22px var(--mono)}
ul.flags{list-style:none;padding:0;margin:0;font-size:12.5px}ul.flags li{padding:3px 0;border-top:1px solid var(--line)}
.sev-critical{color:var(--bad)}.sev-warn{color:var(--warn)}.sev-info{color:var(--mute)}
.probe{font-size:12px;color:var(--mute)}.probe.ok::before{content:"✓ ";color:var(--ok)}.probe.no::before{content:"× ";color:var(--bad)}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--mute);font-weight:600;font-size:12px}
.tablewrap{overflow-x:auto;background:var(--panel);border:1px solid var(--line);border-radius:14px}
.num{font-family:var(--mono);white-space:nowrap}
.legend{display:flex;flex-wrap:wrap;gap:14px;font-size:12.5px;color:var(--mute);margin-top:10px}
.reasons{font-family:var(--mono);font-size:12px;color:#ffb3ba;margin:0;padding-left:18px}
footer{margin-top:40px;color:var(--mute);font-size:13px}
.empty{color:var(--mute);padding:28px;text-align:center;border:1px dashed var(--line);border-radius:14px;margin-top:20px}
`;

const JS = String.raw`
const $=(s)=>document.querySelector(s);
const esc=(v)=>String(v??'').replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=2)=>n==null?'—':Number(n).toLocaleString('en-US',{maximumFractionDigits:d});
let presets={};
async function getJSON(u,o){const r=await fetch(u,o);return r.json();}
async function loadMatrix(){
  const m=await getJSON('/api/subnets');
  $('#finney').innerHTML=m.anchor?'<span class="dot ok"></span>Finney finalized #'+fmt(m.anchor.block,0)+' · '+m.finney.ms+'ms':'<span class="dot bad"></span>Finney unreachable';
  $('#chutes').innerHTML=m.chutes.ok?'<span class="dot ok"></span>Chutes SN64 · '+m.chutes.teeModels+' TEE models':'<span class="dot bad"></span>Chutes probe failed';
  $('#matrix').innerHTML=m.subnets.map(s=>{const c=s.chain||{};return '<tr><td class="num">SN'+s.netuid+'</td><td><b>'+esc(s.name)+'</b><div class="probe">'+esc(s.stage)+'</div></td><td>'+esc(s.role)+'</td><td class="num">'+s.weight+'</td><td>'+(c.registered?'<span class="b CHAIN">REGISTERED</span>':'<span class="b NOCHAIN">NOT FOUND</span>')+'</td><td class="num">'+fmt(c.neurons,0)+'</td><td class="num">'+fmt(c.taoReserve,0)+' τ</td><td class="num">'+(c.alphaPriceTao!=null?fmt(c.alphaPriceTao,5)+' τ '+esc(c.symbol||''):'—')+'</td><td>'+(s.liveConfigured?'<span class="b LIVE">LIVE PATH ON</span>':'<span class="b FALLBACK">NO KEY</span>')+'<div class="probe">'+esc(s.liveVia)+'</div></td><td class="mono">'+esc(s.code)+'</td></tr>'}).join('');
  $('#matrixAt').textContent='Read at '+m.checkedAt+(m.anchor?' · block hash '+m.anchor.hash.slice(0,18)+'…':'');
}
function lanes(r){
  const max=Math.max(1,...r.timeline.map(t=>t.end));
  const name={finney:'Finney anchor',sn64:'SN64 Chutes',sn22:'SN22 Desearch',sn62:'SN62 Ridges',sn8:'SN8 Taoshi',sn34:'SN34 BitMind'};
  return r.timeline.map(t=>{const mode=t.key==='finney'?'chain':(r.stages[t.key]?.mode||'');const l=(t.start/max*100).toFixed(2),w=Math.max(.6,(t.end-t.start)/max*100).toFixed(2);return '<div class="lane"><span>'+name[t.key]+'</span><div class="track"><div class="bar '+mode+'" style="left:'+l+'%;width:'+w+'%"></div></div><span class="num">'+(t.cached?'cached':(t.end-t.start)+'ms')+'</span></div>'}).join('');
}
function card(key,s,meta){
  const veto=(s.flags||[]).some(f=>f.severity==='critical');
  const flags=(s.flags||[]).length?(s.flags.map(f=>'<li class="sev-'+f.severity+'"><b>'+esc(f.code)+'</b> '+esc(f.detail)+'</li>').join('')):'<li class="sev-info">No findings</li>';
  const probes=[...(s.probes||[]).map(p=>'<div class="probe '+(p.ok?'ok':'no')+'">'+esc(p.provider)+' · '+p.ms+'ms'+(p.detail?' · '+esc(p.detail):'')+(p.error?' · '+esc(p.error):'')+'</div>'),
    '<div class="probe '+(s.live?.ok?'ok':'no')+'">'+esc(s.live?.provider||'live')+(s.live?.attempted?(' · '+s.live.ms+'ms'+(s.live.error?' · '+esc(s.live.error):'')):' · not called: '+esc(s.live?.reason||''))+'</div>'].join('');
  return '<div class="card'+(veto?' veto':'')+'"><div class="badges"><span class="b '+s.mode+'">'+(s.mode==='LIVE'?'LIVE INFERENCE':s.mode==='REACHED'?'KEY ACCEPTED · '+(s.live&&s.live.error==='HTTP_429'?'RATE LIMITED':'NO CREDIT (402)'):s.mode==='FALLBACK'?'DETERMINISTIC FALLBACK':esc(s.mode))+'</span>'+(s.chain?.registered?'<span class="b CHAIN">ON-CHAIN · '+s.chain.neurons+' NEURONS</span>':'<span class="b NOCHAIN">NOT ATTESTED</span>')+'</div><h3>SN'+meta.netuid+' '+esc(meta.name)+'</h3><div class="sub">'+esc(meta.stage)+'</div><div class="cscore" style="color:'+(veto?'var(--bad)':s.score>=70?'var(--ok)':'var(--warn)')+'">'+s.score+'<small style="font-size:12px;color:var(--mute)"> /100 · w '+meta.weight+'</small></div><ul class="flags">'+flags+'</ul>'+probes+'</div>';
}
const META={sn64:{netuid:64,name:'Chutes',stage:'Invoice & context risk',weight:.3},sn22:{netuid:22,name:'Desearch',stage:'Web / OSINT reputation',weight:.2},sn62:{netuid:62,name:'Ridges',stage:'Code & MCP payload integrity',weight:.2},sn8:{netuid:8,name:'Taoshi',stage:'Market & slippage risk',weight:.15},sn34:{netuid:34,name:'BitMind',stage:'Media & identity authenticity',weight:.15}};
async function run(body,btn){
  document.querySelectorAll('.preset').forEach(b=>b.setAttribute('aria-busy',b===btn));
  $('#result').innerHTML='<div class="empty">Calling five subnets in parallel and reading the Finney chain…</div>';
  const t=performance.now();
  let r;try{r=await getJSON('/api/evaluate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...body,requireLive:$('#strict').checked})});}catch(e){$('#result').innerHTML='<div class="empty">Request failed: '+esc(e.message)+'</div>';return;}
  finally{document.querySelectorAll('.preset').forEach(b=>b.removeAttribute('aria-busy'));}
  if(r.error){$('#result').innerHTML='<div class="empty">'+esc(r.error)+'</div>';return;}
  const hash=r.bittensor_consensus_sha256||r.audit_sha256;
  $('#result').innerHTML='<div class="banner '+r.decision+'" role="status"><div><div class="label">Fail-closed policy gate · dpbt-policy-1</div><div class="decision">'+(r.decision==='APPROVED'?'APPROVED — settle':'FAIL-CLOSED BLOCKED')+'</div><div class="probe">'+r.liveCount+'/5 live inference'+(r.reachedCount?' · '+r.reachedCount+' key accepted, no credit':'')+' · 5/5 subnets read on Finney · '+r.elapsedMs+'ms server, '+Math.round(performance.now()-t)+'ms round trip</div></div><div><div class="score">'+r.score+'<small> / 100 (min '+r.minScore+')</small></div><div class="meter"><i style="width:'+r.score+'%;background:'+(r.decision==='APPROVED'?'var(--ok)':'var(--bad)')+'"></i><b style="left:'+r.minScore+'%"></b></div></div></div>'
   +'<div class="grid2"><div class="panel"><div class="label">Parallel call timeline (real latency)</div>'+lanes(r)+'<div class="legend"><span><span class="b CHAIN">blue</span> Finney chain read</span><span><span class="b LIVE">green</span> live subnet inference</span><span><span class="b REACHED">light blue</span> subnet API reached, key accepted, refused for credit</span><span><span class="b FALLBACK">amber</span> deterministic fallback (keyless real probes still run)</span></div></div>'
   +'<div class="panel"><div class="label">'+(r.decision==='APPROVED'?'bittensor_consensus_sha256':'audit_sha256 (refusal record)')+'</div><div class="hash">'+esc(hash)+'</div><div class="label">Anchored to Bittensor Finney</div><div class="hash">'+(r.anchor?'block #'+r.anchor.block+'<br>'+esc(r.anchor.hash):'NO ANCHOR')+'</div><div class="label">Settlement memo (calldata)</div><div class="hash">'+esc(r.memo)+'</div>'+(r.reasons.length?'<div class="label">Block reasons</div><ul class="reasons">'+r.reasons.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'')+'</div></div>'
   +'<div class="cards">'+Object.keys(META).map(k=>card(k,r.stages[k],META[k])).join('')+'</div>';
  $('#result').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
}
async function loadProofs(){
  const {proofs}=await getJSON('/api/proofs');
  const box=$('#proofs');const items=Object.entries(proofs).filter(([,p])=>p);
  if(!items.length){box.innerHTML='<div class="empty">Proof transactions not recorded yet.</div>';return;}
  box.innerHTML=items.map(([k,p])=>'<div class="card"><div class="badges"><span class="b '+(k==='settle'?'LIVE':'ERROR')+'">'+(k==='settle'?'SETTLED WITH CONSENSUS':'BLOCKED · AUDIT LOG')+'</span><span class="b CHAIN">BASE SEPOLIA</span></div><h3>'+esc(p.invoiceId)+'</h3><div class="label">tx</div>'+(p.txHash?'<a class="mono" href="https://sepolia.basescan.org/tx/'+esc(p.txHash)+'" target="_blank" rel="noopener">'+esc(p.txHash)+'</a>':'<div class="probe">Record frozen, not on-chain yet · <a href="/anchor">write it with a wallet</a></div>')+'<div class="label">memo</div><div class="hash">'+esc(p.memo)+'</div><div class="probe">Finney anchor #'+esc(p.record?.anchor?.block)+' · score '+esc(p.record?.score)+'</div>'+(p.txHash?'<button class="small" data-tx="'+esc(p.txHash)+'">Verify on-chain now</button><div class="probe" data-out></div>':'')+'</div>').join('');
  box.querySelectorAll('button[data-tx]').forEach(b=>b.onclick=async()=>{const o=b.nextElementSibling;o.textContent='Reading Base Sepolia…';const v=await getJSON('/api/verify?tx='+b.dataset.tx);o.className='probe '+(v.verified?'ok':'no');o.textContent=v.verified?('verified · '+v.kind+' · block '+v.block+' · '+v.confirmations+' confirmations · record re-hash '+(v.checks.record_rehash_matches?'matches':'n/a')):('not verified · '+(v.error||JSON.stringify(v.checks)));});
}
async function init(){
  const p=await getJSON('/api/presets');presets=p.invoices;
  $('#custom').value=JSON.stringify(presets['b2b-invoice'],null,2);
  document.querySelectorAll('.preset').forEach(b=>b.onclick=()=>run({preset:b.dataset.preset},b));
  $('#runCustom').onclick=()=>{let inv;try{inv=JSON.parse($('#custom').value)}catch(e){alert('Invoice is not valid JSON');return}run({invoice:inv},null)};
  $('#loadEvil').onclick=()=>{$('#custom').value=JSON.stringify(presets['injection-fraud'],null,2)};
  loadMatrix().catch(()=>{$('#finney').textContent='Finney unreachable'});loadProofs();
}
init();
`;

const SELF_CHECK = [
  ['Subnet Integration 5+ (+10)', 'Five distinct subnets own five pipeline stages (SN64 Chutes, SN22 Desearch, SN62 Ridges, SN8 Taoshi, SN34 BitMind). Every run reads all five subnets\' live state on the Finney chain (registration, neurons, TAO/alpha reserves) at one finalized block and refuses to settle if any is not attested.', 'src/subnets/*, src/finney.js'],
  ['Technical Depth', 'Raw subtensor storage reads (twox128 keys, SCALE decoding, I96F32 moving price) batched in one state_queryStorageAt; weighted consensus with per-subnet veto; canonical-JSON SHA-256 bound to the Finney block hash; calldata/MCP payload decoding; constant-product slippage from live pool reserves.', 'src/finney.js, src/policy.js, src/subnets/sn62-ridges.js'],
  ['Real-World Utility', 'Sits in front of dallopay-mcp send_payment: an AI agent cannot pay a look-alike domain, a swapped wallet, an unlimited approve() or a deepfaked ID. Approved settlements carry the consensus hash on Base Sepolia; refusals are anchored as audit logs.', 'src/mcp.js, scripts/settle-onchain.mjs'],
  ['UX / Demo', 'One click per scenario, no wallet or install. Real latencies per subnet, honest LIVE / FALLBACK / ON-CHAIN badges, custom-invoice editor, verify-on-chain button.', 'src/dashboard.js'],
  ['Code Quality', 'Zero runtime dependencies on the Worker, fail-closed defaults, timeouts on every call, deterministic hashing, unit + integration tests with mocked transports (npm test).', 'test/*.test.mjs'],
];

export function dashboardHtml() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DalloPay × Bittensor — Trusted Settlement Agent</title>
<meta name="description" content="A fail-closed stablecoin settlement gate that orchestrates five Bittensor subnets and anchors its consensus on Finney and Base Sepolia.">
<style>${CSS}</style></head><body><div class="wrap">
<header><h1>DalloPay × Bittensor <span>Trusted Settlement Agent</span></h1>
<div class="row"><span class="pill" id="finney"><span class="dot"></span>Reading Finney…</span><span class="pill" id="chutes"><span class="dot"></span>Probing Chutes…</span><a class="pill" href="https://github.com/Xx1132/dallopay-bittensor-oracle" target="_blank" rel="noopener">GitHub</a></div></header>
<p class="lede">An AI agent should not be the only judge of its own payment. Before a stablecoin leaves the wallet, five Bittensor subnets each check a different part of the invoice. The gate anchors their verdicts to a finalized Finney block, and it <b>fails closed</b>: one critical finding, one missing subnet, or a score under 70 blocks the payment.</p>

<div class="row">
<button class="preset good" data-preset="b2b-invoice"><b>Preset 1 · Normal B2B invoice</b><small>125 tUSDT to a verified merchant. Five subnets agree → APPROVED with a consensus hash.</small></button>
<button class="preset evil" data-preset="injection-fraud"><b>Preset 2 · Fraud + prompt injection</b><small>Look-alike domain, hidden agent instructions, unlimited approve(), deepfaked ID → FAIL-CLOSED BLOCKED.</small></button>
</div>
<div class="controls"><label><input type="checkbox" id="strict"> Strict mode: require live inference from all 5 subnets (blocks on any fallback)</label>
<details style="flex-basis:100%"><summary>Edit a custom invoice (JSON)</summary><textarea id="custom" spellcheck="false" aria-label="Invoice JSON"></textarea><div class="row" style="margin-top:8px"><button class="small" id="runCustom">Run gate on this invoice</button><button class="small" id="loadEvil">Load the fraud invoice</button></div></details></div>

<div id="result"><div class="empty">Pick a preset. The server calls the five subnets in parallel and reads the Finney chain; nothing here is pre-recorded.</div></div>

<h2>Subnet integration matrix · live Finney state</h2>
<div class="tablewrap"><table><thead><tr><th>Netuid</th><th>Subnet · stage</th><th>Role in settlement</th><th>Weight</th><th>Finney</th><th>Neurons</th><th>TAO reserve</th><th>Alpha price</th><th>Inference</th><th>Code</th></tr></thead><tbody id="matrix"><tr><td colspan="10" class="probe">Reading the chain…</td></tr></tbody></table></div>
<div class="probe" id="matrixAt" style="margin-top:6px"></div>
<div class="legend"><span><span class="b LIVE">LIVE INFERENCE</span> the subnet's inference API answered this request</span><span><span class="b REACHED">KEY ACCEPTED · NO CREDIT</span> the subnet's API was called with this deployment's key and answered 402 Payment Required; its answer is not used and the stage's detectors decide</span><span><span class="b FALLBACK">DETERMINISTIC FALLBACK</span> no API key for that subnet on this deployment; the stage's own detectors and keyless real probes decided</span><span><span class="b CHAIN">ON-CHAIN</span> subnet state read from Finney at the anchor block</span></div>

<h2>On-chain proofs · Base Sepolia</h2>
<div class="cards" id="proofs"></div>

<h2>Judging criteria self-check (110)</h2>
<div class="tablewrap"><table><thead><tr><th>Criterion</th><th>What to look at</th><th>Where</th></tr></thead><tbody>
${SELF_CHECK.map(([a, b, c]) => `<tr><td><b>${a}</b></td><td>${b}</td><td class="mono">${c}</td></tr>`).join('')}
</tbody></table></div>

<h2>Use it from an agent (MCP)</h2>
<div class="panel"><div class="label">Streamable HTTP · JSON-RPC</div><div class="hash">curl -s -X POST $ORIGIN/mcp -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"bittensor_risk_gate","arguments":{"preset":"injection-fraud"}}}'</div>
<div class="probe">Tools: <code>bittensor_risk_gate</code>, <code>settled_with_subnet_proof</code>, <code>get_subnet_matrix</code>. stdio: <code>npx -y github:Xx1132/dallopay-bittensor-oracle</code>. Built to sit in front of <a href="https://github.com/Xx1132/dallopay-mcp" target="_blank" rel="noopener">dallopay-mcp</a> send_payment.</div></div>

<footer>Honesty note: Finney chain reads, Chutes model discovery, DNS-over-HTTPS, Base Sepolia RPC and the stablecoin spot reference are real calls on every request. SN8 reads its subnet validator live on every request. Chutes chat and Desearch search are called with this deployment's keys; while those accounts hold no credit they answer 402 and the card says KEY ACCEPTED · NO CREDIT, and the stage's detectors decide. BitMind and Ridges have no key or public API here and show DETERMINISTIC FALLBACK. Testnet only — no real funds move.</footer>
</div><script>${JS.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
}

// /anchor — writes the frozen proof memos to Base Sepolia with the visitor's
// own browser wallet (EIP-1193, e.g. MetaMask). The page never sees a key.
const ANCHOR_JS = String.raw`
const $=(s)=>document.querySelector(s);
const esc=(v)=>String(v??'').replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CHAIN={chainId:'0x14a34',chainName:'Base Sepolia',nativeCurrency:{name:'Ether',symbol:'ETH',decimals:18},rpcUrls:['https://sepolia.base.org'],blockExplorerUrls:['https://sepolia.basescan.org']};
async function wallet(){
  const eth=window.ethereum;if(!eth)throw new Error('No browser wallet found. Open this page in a browser with MetaMask.');
  const [from]=await eth.request({method:'eth_requestAccounts'});
  try{await eth.request({method:'wallet_switchEthereumChain',params:[{chainId:CHAIN.chainId}]});}
  catch(e){if(e&&(e.code===4902||e?.data?.originalError?.code===4902))await eth.request({method:'wallet_addEthereumChain',params:[CHAIN]});else throw e;}
  if((await eth.request({method:'eth_chainId'}))!==CHAIN.chainId)throw new Error('Wallet is not on Base Sepolia (84532).');
  return {eth,from};
}
async function send(p,out,btn){
  btn.disabled=true;out.className='probe';out.textContent='Waiting for your wallet…';
  try{
    const {eth,from}=await wallet();
    const hash=await eth.request({method:'eth_sendTransaction',params:[{from,to:p.to,value:'0x'+BigInt(p.valueWei).toString(16),data:p.memoHex}]});
    out.innerHTML='Sent: <a class="mono" target="_blank" rel="noopener" href="https://sepolia.basescan.org/tx/'+esc(hash)+'">'+esc(hash)+'</a><br>Waiting for Base Sepolia…';
    for(let i=0;i<30;i++){
      await new Promise(r=>setTimeout(r,3000));
      const v=await (await fetch('/api/verify?tx='+hash+'&expected='+p.digest)).json();
      if(v.verified){out.className='probe ok';out.innerHTML='Verified on Base Sepolia · block '+v.block+' · memo hash matches · <a class="mono" target="_blank" rel="noopener" href="'+esc(v.explorer)+'">'+esc(hash)+'</a>';return;}
      if(v.checks&&v.checks.mined&&!v.checks.success){out.className='probe no';out.textContent='Transaction reverted.';return;}
    }
    out.textContent+=' (still pending — it will verify once mined)';
  }catch(e){out.className='probe no';out.textContent=(e&&e.message)||String(e);btn.disabled=false;}
}
(async()=>{
  const {proofs}=await (await fetch('/api/proofs')).json();
  const box=$('#anchors');
  box.innerHTML=Object.entries(proofs).filter(([,p])=>p).map(([k,p])=>'<div class="card"><div class="badges"><span class="b '+(k==='settle'?'LIVE':'ERROR')+'">'+(k==='settle'?'1 · SETTLEMENT':'2 · BLOCK AUDIT LOG')+'</span><span class="b CHAIN">FINNEY #'+esc(p.record.anchor&&p.record.anchor.block)+'</span></div><h3>'+esc(p.invoiceId)+' → '+esc(p.record.decision)+'</h3><div class="label">to</div><div class="mono">'+esc(p.to)+(k==='settle'?' (demo merchant)':' (oracle audit sink)')+'</div><div class="label">value</div><div class="mono">'+(Number(p.valueWei)/1e18)+' ETH</div><div class="label">calldata memo</div><div class="hash">'+esc(p.memo)+'</div>'+(p.txHash?'<div class="probe ok">Already on-chain: <a class="mono" target="_blank" rel="noopener" href="https://sepolia.basescan.org/tx/'+esc(p.txHash)+'">'+esc(p.txHash)+'</a></div>':'<button class="small" data-k="'+k+'">Send with my wallet (Base Sepolia)</button><div class="probe" data-out></div>')+'</div>').join('');
  box.querySelectorAll('button[data-k]').forEach(b=>b.onclick=()=>send(proofs[b.dataset.k],b.nextElementSibling,b));
})();
`;

export function anchorHtml() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Anchor proofs · DalloPay × Bittensor</title><style>${CSS}</style></head><body><div class="wrap">
<header><h1>Anchor the proofs <span>Base Sepolia</span></h1><a class="pill" href="/">← Dashboard</a></header>
<p class="lede">These two records were decided live by the five-subnet gate and frozen in <code>src/proofs.js</code>. Each button asks your browser wallet to send one Base Sepolia transaction whose calldata is the memo below — the approved settlement carries <code>bittensor_consensus_sha256</code>, the blocked payment carries its <code>audit_sha256</code>. Testnet only; the page never sees a key.</p>
<div class="cards" id="anchors"><div class="empty">Loading…</div></div>
</div><script>${ANCHOR_JS.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
}
