import { esc, fmt, flag, bw, data, getJSON } from './util.js';
import { setTor, setCircuit, flyTo } from './geo.js';

let T, cent, filter = 'all';
const LIVE = 'https://onionoo.torproject.org/details?type=relay&running=true&fields=nickname,fingerprint,flags,observed_bandwidth,country,as,as_name';
const role = (f) => (f & 2 ? 'exit' : f & 1 ? 'guard' : 'middle');

export async function loadTor(preferLive = true) {
  if (T) return T;
  cent = await data('centroids.json');
  if (preferLive) {
    try {
      const j = await getJSON(LIVE, { timeout: 15000 });
      T = { live: true, published: j.relays_published, relays: j.relays.map((r) => { const fl = r.flags || []; return [r.nickname, (r.fingerprint || '').slice(0, 8), (fl.includes('Guard') ? 1 : 0) | (fl.includes('Exit') ? 2 : 0) | (fl.includes('Stable') ? 4 : 0) | (fl.includes('Fast') ? 8 : 0), r.observed_bandwidth || 0, (r.country || '??').toUpperCase(), r.as || '', (r.as_name || '').slice(0, 40)]; }) };
    } catch { T = null; }
  }
  if (!T) { const s = await data('tor-snapshot.json'); T = { live: false, ...s }; }
  // aggregates
  const byCC = new Map(), byAS = new Map(); let tot = { n: 0, g: 0, x: 0, m: 0, bw: 0, xbw: 0 };
  for (const r of T.relays) {
    const [, , f, b, cc, as, asn] = r; const ro = role(f);
    const c = byCC.get(cc) || { cc, n: 0, g: 0, x: 0, m: 0, bw: 0 }; c.n++; c.bw += b; c[ro[0] === 'e' ? 'x' : ro[0]]++; byCC.set(cc, c);
    const a = byAS.get(as) || { as, name: asn, n: 0, bw: 0, x: 0 }; a.n++; a.bw += b; if (f & 2) a.x++; byAS.set(as, a);
    tot.n++; tot.bw += b; tot[ro[0] === 'e' ? 'x' : ro[0]]++; if (f & 2) tot.xbw += b;
  }
  T.byCC = [...byCC.values()].sort((a, b) => b.bw - a.bw); T.byAS = [...byAS.values()].sort((a, b) => b.bw - a.bw); T.tot = tot;
  return T;
}

export function paintTor() {
  const pick = (c) => (filter === 'all' ? c.n : filter === 'guard' ? c.g : filter === 'exit' ? c.x : c.m);
  const max = Math.max(...T.byCC.map(pick), 1);
  setTor({ type: 'FeatureCollection', features: T.byCC.filter((c) => cent[c.cc] && pick(c) > 0).map((c) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: cent[c.cc].slice(0, 2) },
    properties: { cc: c.cc, name: cent[c.cc][2], n: c.n, g: c.g, x: c.x, w: pick(c) / max, exitShare: c.n ? c.x / c.n : 0 } })) });
}

export function torPanel(cc) {
  const t = T.tot;
  const when = T.live ? `live from Tor Metrics, consensus ${esc(T.published)} UTC` : `snapshot from ${esc(T.published)} UTC (live feed unreachable)`;
  let h = `<div class="ph"><span class="tag pink">Dark web · Tor</span><h2>The Tor relay network</h2><p class="muted">${when}</p></div>
  <div class="kv"><div><b>${fmt(t.n)}</b><span>running relays</span></div><div><b>${bw(t.bw)}</b><span>total relay bandwidth</span></div>
  <div><b>${fmt(t.g)}</b><span>guards (entry)</span></div><div><b>${fmt(t.x)}</b><span>exits</span></div><div><b>${fmt(t.m)}</b><span>middle-only</span></div><div><b>${fmt(T.byCC.length)}</b><span>countries</span></div></div>
  <div class="seg" role="group" aria-label="Relay type">${['all', 'guard', 'middle', 'exit'].map((f) => `<button data-f="${f}" class="${f === filter ? 'on' : ''}">${f}</button>`).join('')}</div>
  <h3>How a Tor circuit works</h3>${circuitSVG()}<button class="btn" id="randc">Build a real 3-hop circuit from today's relays</button><div id="cinfo" class="muted"></div>`;
  if (cc) {
    const c = T.byCC.find((x) => x.cc === cc);
    if (c) {
      const rel = T.relays.filter((r) => r[4] === cc).sort((a, b) => b[3] - a[3]);
      h += `<h3>${flag(cc)} ${esc(cent[cc]?.[2] || cc)}</h3><p>${fmt(c.n)} relays · ${fmt(c.g)} guard · ${fmt(c.x)} exit · ${bw(c.bw)}</p><table class="tbl"><tr><th>Relay</th><th>Role</th><th>Bandwidth</th></tr>${rel.slice(0, 15).map((r) => `<tr><td><a target="_blank" rel="noopener" href="https://metrics.torproject.org/rs.html#search/${esc(r[0])}">${esc(r[0])}</a></td><td>${role(r[2])}</td><td>${bw(r[3])}</td></tr>`).join('')}</table>`;
    }
  }
  h += `<h3>Top countries by bandwidth</h3><table class="tbl"><tr><th></th><th>Relays</th><th>Exit</th><th>Share</th></tr>${T.byCC.slice(0, 10).map((c) => `<tr><td><a href="#view=dark&cc=${c.cc}">${flag(c.cc)} ${esc(cent[c.cc]?.[2] || c.cc)}</a></td><td>${fmt(c.n)}</td><td>${fmt(c.x)}</td><td>${((c.bw / t.bw) * 100).toFixed(1)}%</td></tr>`).join('')}</table>
  <h3>Top hosting networks (AS)</h3><table class="tbl"><tr><th>AS</th><th>Relays</th><th>Share</th></tr>${T.byAS.slice(0, 8).map((a) => `<tr><td><a href="#view=backbone&as=${esc(a.as.replace('AS', ''))}">${esc(a.as)}</a> ${esc(a.name.slice(0, 22))}</td><td>${fmt(a.n)}</td><td>${((a.bw / t.bw) * 100).toFixed(1)}%</td></tr>`).join('')}</table>
  <div class="note"><h3>Where are the .onion sites?</h3><p>NetAtlas maps the relays that carry Tor traffic, not the hidden websites. Onion services are <b>unlisted by design</b>: there is no public directory, their addresses are self-generated keys, and Tor's own design (v3 onion services) prevents relays from collecting them. Anything claiming to be a "complete map of the dark web" is guessing.</p>
  <p>Want to explore safely? Use the <a target="_blank" rel="noopener" href="https://www.torproject.org/download/">official Tor Browser</a>, read <a target="_blank" rel="noopener" href="https://community.torproject.org/onion-services/">how onion services work</a>, or search the filtered index at <a target="_blank" rel="noopener" href="https://ahmia.fi/">Ahmia</a>.</p></div>`;
  return h;
}
export function wireTorPanel(el, rerender) {
  el.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { filter = b.dataset.f; paintTor(); rerender(); }));
  el.querySelector('#randc').onclick = () => randomCircuit(el.querySelector('#cinfo'));
}
// bandwidth-weighted pick, like Tor's path selection (simplified)
function weighted(list) { let s = 0; for (const r of list) s += r[3]; let x = Math.random() * s; for (const r of list) if ((x -= r[3]) <= 0) return r; return list[0]; }
function randomCircuit(out) {
  const g = weighted(T.relays.filter((r) => r[2] & 1 && !(r[2] & 2)));
  const x = weighted(T.relays.filter((r) => r[2] & 2 && r[5] !== g[5]));
  const m = weighted(T.relays.filter((r) => !(r[2] & 3) && r[5] !== g[5] && r[5] !== x[5]));
  const hops = [['Guard', g], ['Middle', m], ['Exit', x]];
  out.innerHTML = '<ol class="chain">' + hops.map(([n, r]) => `<li><b>${n}</b> ${flag(r[4])} <a target="_blank" rel="noopener" href="https://metrics.torproject.org/rs.html#search/${esc(r[0])}">${esc(r[0])}</a> · ${esc(r[5])} · ${bw(r[3])}</li>`).join('') + '</ol><p class="muted">Each hop is run by a different operator on a different network. The guard knows you but not the destination; the exit knows the destination but not you; the middle knows neither.</p>';
  const pts = hops.map(([, r]) => cent[r[4]]).filter(Boolean).map((c) => c.slice(0, 2));
  setCircuit(pts); if (pts[1]) flyTo(pts[1][0], pts[1][1], 1.6);
  document.querySelector('.circ')?.classList.remove('run'); void document.querySelector('.circ')?.offsetWidth; document.querySelector('.circ')?.classList.add('run');
}
function circuitSVG() {
  const nodes = [['You', 30, '#e8f6ff'], ['Guard', 120, '#7a3cff'], ['Middle', 210, '#ff2bd6'], ['Exit', 300, '#ff5b5b'], ['Site', 390, '#22f5ff']];
  return `<svg class="circ run" viewBox="0 0 420 120" role="img" aria-label="Animated diagram: your traffic is wrapped in three layers of encryption, and each relay peels one layer">
  <path d="M30 60 H390" stroke="#26305e" stroke-width="2" stroke-dasharray="4 4"/>
  ${nodes.map(([n, x, c]) => `<g><circle cx="${x}" cy="60" r="15" fill="#0d1230" stroke="${c}" stroke-width="2"/><text x="${x}" y="100" fill="#cfe0ff" font-size="12" text-anchor="middle">${n}</text></g>`).join('')}
  <g class="pkt"><circle r="13" fill="none" stroke="#7a3cff" stroke-width="2.5" class="l1"/><circle r="9.5" fill="none" stroke="#ff2bd6" stroke-width="2.5" class="l2"/><circle r="6" fill="none" stroke="#ff5b5b" stroke-width="2.5" class="l3"/><circle r="3" fill="#22f5ff"/></g>
  <text x="210" y="22" fill="#8fa3d9" font-size="11" text-anchor="middle">3 layers of encryption — each relay peels exactly one</text></svg>`;
}
export const torStats = () => T?.tot;
