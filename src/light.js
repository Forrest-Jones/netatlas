import { esc, fmt, flag, getJSON } from './util.js';
import { inGraph, nodeOf, pathToCore, loadGraph } from './backbone.js';
import { setPin } from './geo.js';

export const looksLikeDomain = (s) => /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+\.?$/i.test(s.trim().replace(/^https?:\/\//, '').split('/')[0]);
export const cleanDomain = (s) => s.trim().toLowerCase().replace(/^https?:\/\//, '').split(/[/?#]/)[0].replace(/\.$/, '');
const RS = (p, r) => `https://stat.ripe.net/data/${p}/data.json?resource=${encodeURIComponent(r)}&sourceapp=netatlas`;

async function doh(name, type) {
  try {
    const j = await getJSON(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, { headers: { accept: 'application/dns-json' }, timeout: 8000 });
    return j.Answer || [];
  } catch { const j = await getJSON(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`, { timeout: 8000 }); return j.Answer || []; }
}

export function lightIntro() {
  return `<div class="ph"><span class="tag cyan">Light web</span><h2>Trace any website</h2>
  <p>Type a domain (try <a href="#view=light&d=wikipedia.org">wikipedia.org</a>, <a href="#view=light&d=github.com">github.com</a> or <a href="#view=light&d=bbc.co.uk">bbc.co.uk</a>). NetAtlas follows it the way the internet does:</p></div>
  <ol class="steps"><li><b>Name → address</b> DNS-over-HTTPS (Cloudflare, Google fallback)</li><li><b>Address → network</b> the BGP prefix and Autonomous System that announces it (RIPEstat)</li>
  <li><b>Network → place</b> approximate location of that prefix (RIPEstat / MaxMind GeoLite)</li><li><b>Network → backbone</b> its upstream chain to a tier-1 carrier</li>
  <li><b>Paperwork</b> registration (RDAP) and subdomains seen in public certificate logs (crt.sh)</li></ol>
  <form class="dform" onsubmit="event.preventDefault();location.hash='view=light&d='+encodeURIComponent(this.d.value)"><input name="d" placeholder="example.com" autocapitalize="off" aria-label="Domain"/><button>Trace</button></form>`;
}

export async function traceDomain(domain, el, onAs) {
  domain = cleanDomain(domain);
  await loadGraph();
  el.innerHTML = `<div class="ph"><span class="tag cyan">Light web trace</span><h2 class="dom">${esc(domain)}</h2></div>
    <div class="flow" id="flow"><div class="hop" id="h-dns"><i>1</i><div><b>DNS</b><span class="spin">resolving…</span></div></div></div>
    <div id="lw-more"></div>`;
  const flow = el.querySelector('#flow'), more = el.querySelector('#lw-more');
  const hop = (id, n, title, body) => { let h = el.querySelector('#' + id); if (!h) { h = document.createElement('div'); h.className = 'hop'; h.id = id; flow.appendChild(h); } h.innerHTML = `<i>${n}</i><div><b>${title}</b>${body}</div>`; };
  let a = [], aaaa = [], cname = [];
  try {
    [a, aaaa] = await Promise.all([doh(domain, 'A'), doh(domain, 'AAAA').catch(() => [])]);
    cname = a.filter((r) => r.type === 5).map((r) => r.data);
    a = a.filter((r) => r.type === 1).map((r) => r.data); aaaa = aaaa.filter((r) => r.type === 28).map((r) => r.data);
  } catch (e) { hop('h-dns', 1, 'DNS', `<span class="err">DNS lookup failed (${esc(e.message)}).</span>`); return; }
  if (!a.length && !aaaa.length) { hop('h-dns', 1, 'DNS', `<span class="err">No A/AAAA records — this name doesn't point at a server.</span>`); return; }
  hop('h-dns', 1, 'DNS', `${cname.length ? `<span>alias → ${cname.map(esc).join(' → ')}</span>` : ''}<span class="mono">${[...a.slice(0, 4), ...aaaa.slice(0, 2)].map(esc).join('<br>')}</span>${a.length + aaaa.length > 6 ? `<span class="muted">+${a.length + aaaa.length - 6} more</span>` : ''}`);
  const ip = a[0] || aaaa[0];
  hop('h-net', 2, 'Network', '<span class="spin">asking BGP who announces ' + esc(ip) + '…</span>');
  let asn, prefix;
  try {
    const ni = await getJSON(RS('network-info', ip));
    asn = +ni.data.asns[0]; prefix = ni.data.prefix;
    let holder = nodeOf(asn)?.n;
    if (!holder) { try { holder = (await getJSON(RS('as-overview', 'AS' + asn))).data.holder; } catch {} }
    hop('h-net', 2, 'Network', `<span class="mono">${esc(prefix)}</span><span>announced by <a href="#view=backbone&as=${asn}">AS${asn}</a> ${esc(holder || '')}</span>`);
  } catch (e) { hop('h-net', 2, 'Network', `<span class="err">RIPEstat unavailable (${esc(e.message)}).</span>`); }
  // location
  hop('h-geo', 3, 'Location', '<span class="spin">locating…</span>');
  try {
    const g = await getJSON(RS('maxmind-geo-lite', prefix || ip));
    const loc = g.data.located_resources?.[0]?.locations?.sort((x, y) => (y.covered_percentage || 0) - (x.covered_percentage || 0))[0];
    if (loc && loc.latitude != null) {
      hop('h-geo', 3, 'Location', `<span>${flag(loc.country)} ${esc(loc.city || '')}${loc.city ? ', ' : ''}${esc(loc.country)}</span><span class="muted">approximate; big sites use anycast/CDNs, so you hit the nearest copy</span>`);
      setPin(loc.longitude, loc.latitude);
    } else hop('h-geo', 3, 'Location', '<span class="muted">No public location for this prefix.</span>');
  } catch { hop('h-geo', 3, 'Location', '<span class="muted">Location lookup unavailable.</span>'); }
  // backbone
  if (asn) {
    let anchor = asn, via = '';
    if (!inGraph(asn)) {
      try {
        const nb = (await getJSON(RS('asn-neighbours', 'AS' + asn))).data.neighbours.sort((x, y) => y.power - x.power);
        const up = nb.find((x) => x.type === 'left' && inGraph(x.asn)) || nb.find((x) => inGraph(x.asn));
        if (up) { anchor = up.asn; via = `<span class="muted">AS${asn} is an edge network; it buys transit from AS${up.asn}</span>`; }
      } catch {}
    }
    const path = inGraph(anchor) ? pathToCore(anchor) : null;
    hop('h-core', 4, 'Backbone', path ? `${via}<ol class="chain">${(anchor !== asn ? [{ a: asn, n: '(this site\'s network)' }, ...path] : path).map((p) => `<li><a href="#view=backbone&as=${p.a}">AS${p.a}</a> ${esc(p.n)}${p.t1 ? ' <em class="gold">tier-1</em>' : ''}</li>`).join('')}</ol>
      <button class="btn" data-goas="${anchor}">Show on backbone graph →</button>` : '<span class="muted">Could not place this network on the drawn backbone.</span>');
    const b = el.querySelector('[data-goas]'); if (b) b.onclick = () => onAs(+b.dataset.goas);
  }
  // RDAP + crt.sh in parallel, non-blocking
  more.innerHTML = `<h3>Registration (RDAP)</h3><div id="rdap" class="muted spin">looking up…</div><h3>Subdomains in certificate logs</h3><div id="ct" class="muted spin"></div>`;
  const reg = domain.split('.').slice(-2).join('.');
  const base = /\.(co|com|org|net|ac|gov|edu)\.[a-z]{2}$/.test(domain) ? domain.split('.').slice(-3).join('.') : reg;
  getJSON(`https://rdap.org/domain/${base}`, { timeout: 12000 }).then((r) => {
    const ev = Object.fromEntries((r.events || []).map((e) => [e.eventAction, e.eventDate?.slice(0, 10)]));
    const rar = (r.entities || []).find((e) => e.roles?.includes('registrar'));
    const rarName = rar?.vcardArray?.[1]?.find((v) => v[0] === 'fn')?.[3] || rar?.handle || '—';
    more.querySelector('#rdap').className = '';
    more.querySelector('#rdap').innerHTML = `<div class="kv"><div class="wide"><b>${esc(rarName)}</b><span>registrar</span></div><div><b>${esc(ev.registration || '—')}</b><span>registered</span></div><div><b>${esc(ev.expiration || '—')}</b><span>expires</span></div></div>
      <p class="muted">Nameservers: ${(r.nameservers || []).map((n) => esc(n.ldhName?.toLowerCase())).join(', ') || '—'}</p>`;
  }).catch(() => { const d = more.querySelector('#rdap'); d.className = 'muted'; d.innerHTML = `RDAP not available for this TLD from the browser. <a target="_blank" rel="noopener" href="https://lookup.icann.org/en/lookup?name=${encodeURIComponent(base)}">ICANN lookup ↗</a>`; });
  const ctBox = more.querySelector('#ct'); ctBox.className = 'muted';
  ctBox.innerHTML = `<button class="btn" id="ctgo">Find subdomains in certificate logs</button><p class="muted">Searches crt.sh, which can be slow.</p>`;
  ctBox.querySelector('#ctgo').onclick = () => { ctBox.innerHTML = '<span class="spin">querying crt.sh…</span>'; ctLookup(base, ctBox); };

}

function ctLookup(base, d) {
  getJSON(`https://crt.sh/?q=${encodeURIComponent('%.' + base)}&output=json&exclude=expired`, { timeout: 25000 }).then((rows) => {
    const s = new Set();
    for (const r of rows) for (const n of String(r.name_value).split('\n')) if (!n.startsWith('*') && n.endsWith(base)) s.add(n.toLowerCase());
    const list = [...s].sort((x, y) => x.length - y.length);
    d.className = '';
    d.innerHTML = `<p class="muted">${fmt(list.length)} unique names found in public TLS certificates.</p>` + list.slice(0, 60).map((n) => `<a class="chip" href="#view=light&d=${encodeURIComponent(n)}">${esc(n)}</a>`).join('') + (list.length > 60 ? `<p class="muted">…and ${fmt(list.length - 60)} more on <a target="_blank" rel="noopener" href="https://crt.sh/?q=%25.${esc(base)}">crt.sh ↗</a></p>` : '');
  }).catch(() => { d.className = 'muted'; d.innerHTML = `crt.sh is busy right now (it often is for very large domains). <a target="_blank" rel="noopener" href="https://crt.sh/?q=%25.${esc(base)}">Open crt.sh ↗</a>`; });
}
