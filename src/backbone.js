import Graph from 'graphology';
import Sigma from 'sigma';
import { $, esc, fmt, flag, data, getJSON, writeState, toast } from './util.js';

let sigma, graph, G, byAsn = new Map(), selected = null, hoodSet = null, ready;
const COL = { t1: '#ffd23f', big: '#ff2bd6', mid: '#22f5ff', small: '#4d7cff', p2c: 'rgba(34,245,255,0.13)', p2p: 'rgba(255,43,214,0.035)' };
const colorFor = (n) => (n.t1 ? COL.t1 : n.cone > 5000 ? COL.big : n.cone > 300 ? COL.mid : COL.small);

export function loadGraph() {
  if (!ready) ready = data('graph.json').then((g) => {
    G = g;
    G.nodes.forEach((n, i) => byAsn.set(n.a, i));
    // provider lists from p2c edges inside the drawn graph (used for "path to the core")
    G.up = G.nodes.map(() => []);
    for (const [a, b, t] of G.edges) if (t === 1) G.up[b].push(a);
    return G;
  });
  return ready;
}
export const inGraph = (asn) => byAsn.has(+asn);
export const nodeOf = (asn) => (G ? G.nodes[byAsn.get(+asn)] : null);

export async function initBackbone(onSelect) {
  await loadGraph();
  graph = new Graph({ type: 'undirected' });
  G.nodes.forEach((n, i) => graph.addNode(String(i), { x: n.x, y: -n.y, size: Math.max(1.6, Math.log10(n.cone + 1) * (n.t1 ? 3.4 : 2.2)), color: colorFor(n), label: `AS${n.a} ${n.n}`, zIndex: n.t1 ? 2 : 0 }));
  G.edges.forEach(([a, b, t], k) => { if (!graph.hasEdge(String(a), String(b))) graph.addEdgeWithKey('e' + k, String(a), String(b), { color: t ? COL.p2c : COL.p2p, size: 0.4, t }); });
  const small = matchMedia('(max-width: 720px)').matches;
  sigma = new Sigma(graph, $('#graph'), {
    renderEdgeLabels: false, hideEdgesOnMove: true, labelColor: { color: '#d8e6ff' }, labelFont: 'Inter, system-ui, sans-serif', labelSize: 11,
    labelRenderedSizeThreshold: small ? 9 : 6, labelDensity: small ? 0.4 : 0.8, defaultEdgeType: 'line', zIndex: true, minCameraRatio: 0.03, maxCameraRatio: 3,
    nodeReducer: (node, d) => {
      if (!hoodSet) return d;
      if (node === selected) return { ...d, highlighted: true, size: d.size * 1.6, zIndex: 3 };
      if (hoodSet.has(node)) return { ...d, zIndex: 2 };
      return { ...d, color: '#1a2040', label: '', zIndex: 0 };
    },
    edgeReducer: (edge, d) => {
      if (!hoodSet) return d;
      const [s, t] = graph.extremities(edge);
      if (s === selected || t === selected) return { ...d, color: d.t ? 'rgba(34,245,255,0.85)' : 'rgba(255,43,214,0.7)', size: 1 };
      return { ...d, hidden: true };
    },
  });
  sigma.on('clickNode', ({ node }) => onSelect(G.nodes[+node].a));
  sigma.on('clickStage', () => { clearSelection(); writeState({ as: null }); $('#panel').classList.remove('open'); });
  sigma.on('enterNode', () => ($('#graph').style.cursor = 'pointer'));
  sigma.on('leaveNode', () => ($('#graph').style.cursor = ''));
  return sigma;
}
export function refreshBackbone() { if (sigma) { sigma.resize(); sigma.refresh(); } }
export function clearSelection() { selected = null; hoodSet = null; sigma?.refresh(); }
export function focusAsn(asn, zoom = true) {
  const i = byAsn.get(+asn); if (i == null || !sigma) return false;
  selected = String(i); hoodSet = new Set(graph.neighbors(selected)); hoodSet.add(selected);
  sigma.refresh();
  if (zoom) { const p = sigma.getNodeDisplayData(selected); if (p) sigma.getCamera().animate({ x: p.x, y: p.y, ratio: 0.35 }, { duration: 600 }); }
  return true;
}
export function resetCamera() { sigma?.getCamera().animate({ x: 0.5, y: 0.5, ratio: 1, angle: 0 }, { duration: 400 }); }

// Walk provider links up to a tier-1 (BFS inside the drawn graph).
export function pathToCore(asn) {
  const s = byAsn.get(+asn); if (s == null) return null;
  const prev = new Map([[s, -1]]); const q = [s];
  while (q.length) {
    const x = q.shift();
    if (G.nodes[x].t1) { const out = []; for (let y = x; y !== -1; y = prev.get(y)) out.unshift(G.nodes[y]); return out; }
    for (const p of G.up[x]) if (!prev.has(p)) { prev.set(p, x); q.push(p); }
  }
  return [G.nodes[s]];
}

// Detail card for any AS (drawn or not). Neighbors come from the drawn graph, or live from RIPEstat.
export async function asDetail(asn, idx) {
  asn = +asn;
  const n = nodeOf(asn); const row = idx?.get(asn);
  const name = n?.n || row?.[1] || '', cc = n?.c || row?.[2] || '';
  const cu = n?.cu ?? row?.[3], pr = n?.pr ?? row?.[4], pe = n?.pe ?? row?.[5], px = n?.px ?? row?.[6];
  let html = `<div class="ph"><span class="tag ${n?.t1 ? 'gold' : ''}">${n?.t1 ? 'Tier-1 core' : n ? 'Backbone' : 'Edge network'}</span>
    <h2>AS${asn}</h2><p class="org">${esc(name) || 'Unknown holder'} <span>${flag(cc)} ${esc(cc)}</span></p></div>
    <div class="kv"><div><b>${fmt(px)}</b><span>IPv4/IPv6 prefixes</span></div><div><b>${fmt(cu)}</b><span>customers</span></div>
    <div><b>${fmt(pr)}</b><span>providers</span></div><div><b>${fmt(pe)}</b><span>peers</span></div>
    ${n ? `<div class="wide"><b>${fmt(n.cone)}</b><span>networks in its customer cone (reachable by going "downhill")</span></div>` : ''}</div>`;
  const path = n ? pathToCore(asn) : null;
  if (path && path.length > 1) html += `<h3>Route to the core</h3><ol class="chain">${path.map((p) => `<li><a href="#view=backbone&as=${p.a}">AS${p.a}</a> ${esc(p.n)}</li>`).join('')}</ol>`;
  html += `<h3>Neighbors</h3><div id="nb" class="nb">${n ? '' : 'Loading live from RIPEstat…'}</div>
    <p class="links"><a target="_blank" rel="noopener" href="https://bgp.tools/as/${asn}">bgp.tools</a> · <a target="_blank" rel="noopener" href="https://stat.ripe.net/AS${asn}">RIPEstat</a> · <a target="_blank" rel="noopener" href="https://www.peeringdb.com/asn/${asn}">PeeringDB</a></p>`;
  return { html, fill: async (el) => {
    const box = el.querySelector('#nb');
    if (n) {
      const i = byAsn.get(asn); const nb = graph.neighbors(String(i)).map((k) => G.nodes[+k]).sort((a, b) => b.cone - a.cone);
      box.innerHTML = `<p class="muted">${nb.length} links drawn on this map (biggest first):</p>` + nb.slice(0, 40).map((m) => `<a class="chip" href="#view=backbone&as=${m.a}">AS${m.a} ${esc(m.n.slice(0, 22))}</a>`).join('');
      return;
    }
    try {
      const j = await getJSON(`https://stat.ripe.net/data/asn-neighbours/data.json?resource=AS${asn}&sourceapp=netatlas`);
      const nb = j.data.neighbours.sort((a, b) => b.power - a.power);
      const anchor = nb.find((x) => x.type === 'left' && inGraph(x.asn)) || nb.find((x) => inGraph(x.asn));
      box.innerHTML = `<p class="muted">${nb.length} neighbors seen in BGP right now (RIPEstat). ${anchor ? `It plugs into the drawn backbone through <a href="#view=backbone&as=${anchor.asn}">AS${anchor.asn}</a>.` : ''}</p>` +
        nb.slice(0, 40).map((x) => `<a class="chip ${x.type === 'left' ? 'up' : ''}" href="#view=backbone&as=${x.asn}">${x.type === 'left' ? '↑ ' : ''}AS${x.asn}</a>`).join('');
      if (anchor) focusAsn(anchor.asn, true);
    } catch (e) { box.textContent = 'Live neighbor lookup unavailable right now.'; }
  } };
}
export function graphStats() { return G ? { nodes: G.nodes.length, edges: G.edges.length } : null; }
