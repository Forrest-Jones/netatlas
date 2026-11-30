import './style.css';
import { $, esc, fmt, short, flag, data, readState, writeState, toast } from './util.js';
import { initBackbone, focusAsn, asDetail, clearSelection, refreshBackbone, loadGraph, nodeOf, resetCamera } from './backbone.js';
import { initMap, setMode } from './geo.js';
import { lightIntro, traceDomain, looksLikeDomain, cleanDomain } from './light.js';
import { loadTor, paintTor, torPanel, wireTorPanel } from './dark.js';

let META, IDX = null, idxP, bbP, cur = {};
const panel = $('#panel');
const openPanel = (html) => { panel.innerHTML = `<button class="x" aria-label="Close panel">×</button><div class="grip"></div>` + html; panel.classList.add('open'); panel.scrollTop = 0; panel.querySelector('.x').onclick = () => panel.classList.remove('open'); };

function loadIndex() {
  if (!idxP) idxP = data('asindex.json').then((rows) => { IDX = new Map(rows.map((r) => [r[0], r])); IDX.rows = rows; return IDX; });
  return idxP;
}

function renderStats() {
  const s = META.stats;
  const items = [['Networks (ASes)', s.ases], ['Links between them', s.links], ['Routed prefixes', s.prefixes], ['Undersea cables', s.cables], ['Cable landings', s.landings], ['Exchange points', s.ixps], ['Tor relays', s.relays]];
  $('#stats').innerHTML = items.map(([k, v], i) => `<div ${i === 6 ? 'id="st-tor"' : ''}><b>${short(v)}</b><span>${k}</span></div>`).join('') +
    `<div class="asof" title="Data snapshot dates">BGP ${META.sources.caida_asrel.replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3')} · prefixes ${META.sources.routeviews_pfx2as.slice(0, 8).replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3')}</div>`;
}

function legend(view) {
  const L = {
    backbone: `<span><i style="background:#ffd23f"></i>Tier-1 core</span><span><i style="background:#ff2bd6"></i>Big transit (5k+ cone)</span><span><i style="background:#22f5ff"></i>Regional</span><span><i style="background:#4d7cff"></i>Smaller</span><span class="ln"><i class="c"></i>transit · <i class="m"></i>peering</span><span class="muted">Top 2,500 of ${fmt(META.stats.ases)} networks drawn</span>`,
    geo: `<span><i class="c"></i>Undersea cable</span><span><i style="background:#e8f6ff"></i>Landing point</span><span><i style="background:#ffd23f"></i>Exchange point (size = networks)</span>`,
    dark: `<span><i style="background:#7a3cff"></i>Mostly guard/middle</span><span><i style="background:#ff5b5b"></i>Exit-heavy</span><span class="muted">Bubble = relays per country</span>`,
    light: `<span><i style="background:#22f5ff"></i>Where the site's network is</span>`,
  };
  $('#legend').innerHTML = L[view] || ''; $('#legend').hidden = !L[view];
}

function aboutHTML() {
  const s = META.sources;
  return `<div class="about"><h1>Net<b>Atlas</b></h1><p class="lead">A usable map of the whole internet — the backbone of ${fmt(META.stats.ases)} networks, the cables under the sea, any website's route, and the live Tor network — built only from public data.</p>
  <h2>Why not "every page"?</h2><p>Nobody can map every web page: most of the web sits behind logins, and Tor onion services are unlisted by design. What <em>can</em> be mapped is the structure that carries all of it, and that's what NetAtlas draws.</p>
  <h2>Data sources & credits</h2><ul>
  <li><b>AS relationships</b> — CAIDA AS Relationships, serial-2, ${esc(s.caida_asrel)}. <a href="https://www.caida.org/catalog/datasets/as-relationships/" target="_blank" rel="noopener">CAIDA</a> (acceptable use: research/non-commercial; cite CAIDA).</li>
  <li><b>AS names & countries</b> — CAIDA AS-to-Organization dataset and PeeringDB network names.</li>
  <li><b>Prefixes per AS</b> — CAIDA RouteViews prefix-to-AS, ${esc(s.routeviews_pfx2as)}.</li>
  <li><b>Submarine cables & landing points</b> — <a href="https://www.submarinecablemap.com" target="_blank" rel="noopener">TeleGeography Submarine Cable Map</a>, CC BY-SA 4.0.</li>
  <li><b>Internet exchange points & facilities</b> — <a href="https://www.peeringdb.com" target="_blank" rel="noopener">PeeringDB</a> public API.</li>
  <li><b>Tor relays</b> — <a href="https://metrics.torproject.org/onionoo.html" target="_blank" rel="noopener">Tor Metrics Onionoo</a> (live, CC0); snapshot ${esc(s.onionoo)} UTC as fallback.</li>
  <li><b>Live lookups</b> — Cloudflare & Google DNS-over-HTTPS, <a href="https://stat.ripe.net" target="_blank" rel="noopener">RIPEstat</a> (geolocation via MaxMind GeoLite), <a href="https://crt.sh" target="_blank" rel="noopener">crt.sh</a>, <a href="https://rdap.org" target="_blank" rel="noopener">rdap.org</a>.</li>
  <li><b>Country shapes</b> — Natural Earth (public domain).</li></ul>
  <h2>Keyboard</h2><p><kbd>/</kbd> search · <kbd>1</kbd>–<kbd>4</kbd> switch maps · <kbd>Esc</kbd> close panel. Every view has a shareable URL.</p>
  <h2>Ethics</h2><p>NetAtlas only reads public, aggregate data. It never crawls or lists onion services and doesn't scan anything.</p>
  <p class="muted">Code MIT · built by Forrest Jones · data built ${esc(META.built)}</p></div>`;
}

async function show(view, st) {
  document.body.dataset.view = view;
  document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.view === view));
  legend(view);
  if (view === 'backbone') {
    if (!bbP) bbP = initBackbone((asn) => { writeState({ view: 'backbone', as: asn }, true); route(); });
    await bbP; refreshBackbone();
    if (st.as) { await loadIndex().catch(() => null); const d = await asDetail(st.as, IDX); openPanel(d.html); d.fill(panel); if (!focusAsn(st.as)) {} }
    else { clearSelection(); if (cur.view !== 'backbone') panel.classList.remove('open'); bbIntro(); }
  } else if (view === 'about') {
    $('#about').innerHTML = aboutHTML(); panel.classList.remove('open');
  } else {
    await initMap(); setMode(view);
    if (view === 'geo') geoIntro();
    if (view === 'light') { if (st.d) { openPanel('<div id="lw"></div>'); traceDomain(st.d, panel.querySelector('#lw'), (asn) => { writeState({ view: 'backbone', as: asn, d: null }, true); route(); }); } else openPanel(lightIntro()); }
    if (view === 'dark') {
      openPanel('<p class="spin">Loading the live Tor network…</p>');
      await loadTor(); paintTor();
      const re = () => { openPanel(torPanel(st.cc)); wireTorPanel(panel, re); };
      re();
    }
  }
}
function bbIntro() {
  if (panel.classList.contains('open')) return;
  openPanel(`<div class="ph"><span class="tag gold">Backbone</span><h2>The internet's skeleton</h2></div>
  <p>The internet is ${fmt(META.stats.ases)} separate networks ("autonomous systems") that agree to carry each other's traffic. This graph draws the 2,500 biggest and ${fmt(META.stats.graph_edges)} of the links between them.</p>
  <ul class="bul"><li><b class="gold">Gold</b> = the ${META.stats.clique.length} tier-1 carriers at the center, who reach everything without paying anyone.</li><li><b>Cyan lines</b> = someone pays someone for transit. <b class="pink">Pink</b> = two networks swap traffic for free (peering).</li><li>Tap any dot, or search by name or AS number.</li></ul>
  <p>Try: <a href="#view=backbone&as=13335">Cloudflare</a> · <a href="#view=backbone&as=15169">Google</a> · <a href="#view=backbone&as=3356">Lumen</a> · <a href="#view=backbone&as=7922">Comcast</a></p>`);
  if (matchMedia('(max-width: 720px)').matches) panel.classList.remove('open');
}
function geoIntro() {
  openPanel(`<div class="ph"><span class="tag cyan">Geography</span><h2>Where the internet physically is</h2></div>
  <p>About 99% of traffic between continents travels through <b>${fmt(META.stats.cables)} undersea cables</b> that come ashore at ${fmt(META.stats.landings)} landing points. Inside cities, networks meet at <b>${fmt(META.stats.ixps)} mapped exchange points</b> (IXPs) to swap traffic.</p>
  <p>Tap a cable, landing or gold IXP for details.</p>`);
  if (matchMedia('(max-width: 720px)').matches) panel.classList.remove('open');
}

function route() {
  const st = readState(); const view = st.view || 'backbone';
  show(view, st).catch((e) => { console.warn(e); toast('Something failed to load: ' + e.message); });
  cur = { ...st, view };
}

// ---------- search ----------
const q = $('#q'), res = $('#results'); let sel = -1, items = [];
async function doSearch() {
  const s = q.value.trim(); if (!s) { res.hidden = true; return; }
  items = [];
  if (looksLikeDomain(s)) items.push({ k: 'd', v: cleanDomain(s), label: `Trace <b>${esc(cleanDomain(s))}</b> through the internet`, sub: 'Light web' });
  await loadIndex(); await loadGraph();
  const m = s.match(/^(?:as)?\s*(\d{1,10})$/i);
  if (m && IDX.get(+m[1])) { const r = IDX.get(+m[1]); items.push({ k: 'a', v: r[0], label: `AS${r[0]} ${esc(r[1])}`, sub: `${flag(r[2])} ${r[2]}` }); }
  const low = s.toLowerCase(); const hits = [];
  if (low.length >= 2) for (const r of IDX.rows) { if (r[1] && r[1].toLowerCase().includes(low)) { hits.push(r); } }
  hits.sort((a, b) => (b[3] + b[5] / 10) - (a[3] + a[5] / 10));
  for (const r of hits.slice(0, 8)) if (!items.some((i) => i.v === r[0])) items.push({ k: 'a', v: r[0], label: `AS${r[0]} ${esc(r[1])}`, sub: `${flag(r[2])} ${r[2]}${nodeOf(r[0]) ? ' · on map' : ''}` });
  if (!items.length) items.push({ k: 'n', label: 'No match. Try an AS number, a company or a domain.', sub: '' });
  sel = 0; drawRes();
}
function drawRes() { res.innerHTML = items.map((it, i) => `<li role="option" class="${i === sel ? 'on' : ''}" data-i="${i}">${it.label}<small>${esc(it.sub)}</small></li>`).join(''); res.hidden = false; }
function pick(i) {
  const it = items[i]; if (!it || it.k === 'n') return;
  res.hidden = true; q.blur(); q.value = '';
  if (it.k === 'd') writeState({ view: 'light', d: it.v, as: null, cc: null }, true); else writeState({ view: 'backbone', as: it.v, d: null, cc: null }, true);
  route();
}
let deb; q.addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(doSearch, 140); });
q.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); drawRes(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); drawRes(); e.preventDefault(); }
  else if (e.key === 'Enter') { pick(sel < 0 ? 0 : sel); }
  else if (e.key === 'Escape') { res.hidden = true; q.blur(); }
});
res.addEventListener('mousedown', (e) => { const li = e.target.closest('li'); if (li) { e.preventDefault(); pick(+li.dataset.i); } });
q.addEventListener('blur', () => setTimeout(() => (res.hidden = true), 150));
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input')) return;
  if (e.key === '/') { e.preventDefault(); q.focus(); }
  else if (e.key === 'Escape') panel.classList.remove('open');
  else if ('1234'.includes(e.key) && e.key.length === 1) { writeState({ view: ['backbone', 'geo', 'light', 'dark'][+e.key - 1], as: null, d: null, cc: null }, true); route(); }
  else if (e.key === '0' && document.body.dataset.view === 'backbone') resetCamera();
});
document.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => { writeState({ view: b.dataset.view, as: null, d: null, cc: null }, true); route(); }));
window.addEventListener('hashchange', route);

(async () => {
  META = await data('meta.json');
  renderStats();
  route();
  if (readState().view !== 'dark') setTimeout(() => loadTor().then((t) => { const el = $('#st-tor b'); if (el) el.textContent = short(t.tot.n); }).catch(() => {}), 2500);
})();
