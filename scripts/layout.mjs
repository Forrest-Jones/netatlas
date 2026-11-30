// Precompute a ForceAtlas2 layout for the backbone graph so phones never run physics.
import fs from 'node:fs';
import Graph from 'graphology';
import forceAtlas2 from 'graphology-layout-forceatlas2';
const dir = process.argv[2] || 'public/data';
const raw = JSON.parse(fs.readFileSync(`${dir}/graph-raw.json`, 'utf8'));
const PEER_TOP = 700; // peer links only drawn among the 700 biggest networks (level-of-detail cap)
const edges = raw.edges.filter(([a, b, t]) => t === 1 || (a < PEER_TOP && b < PEER_TOP));
const g = new Graph({ type: 'undirected', multi: false });
raw.nodes.forEach((n, i) => {
  const ang = (i * 2.399963) % (Math.PI * 2);
  const r = n.t1 ? 1 : 2 + Math.sqrt(i);
  g.addNode(i, { x: Math.cos(ang) * r, y: Math.sin(ang) * r, size: 1 });
});
// Layout uses transit links (+ a tight tier-1 clique) so the hierarchy reads core -> edge; peering is drawn but doesn't drive layout.
for (const [a, b, t] of edges) if (t === 1 && !g.hasEdge(a, b)) g.addEdge(a, b, { weight: 1 });
const t1 = raw.nodes.map((n, i) => (n.t1 ? i : -1)).filter((i) => i >= 0);
for (const a of t1) for (const b of t1) if (a < b && !g.hasEdge(a, b)) g.addEdge(a, b, { weight: 6 });
raw.nodes.forEach((n, i) => { if (g.degree(i) === 0) for (const [a, b] of edges) { if (a === i || b === i) { const o = a === i ? b : a; g.addEdge(i, o, { weight: 0.5 }); break; } } });
const settings = forceAtlas2.inferSettings(g);
forceAtlas2.assign(g, { iterations: 600, settings: { ...settings, barnesHutOptimize: true, strongGravityMode: true, gravity: 0.4, scalingRatio: 4, linLogMode: false, outboundAttractionDistribution: true, edgeWeightInfluence: 1 } });
// clamp outliers so the camera fits the dense part on small screens
const xs = raw.nodes.map((_, i) => g.getNodeAttribute(i, 'x')), ys = raw.nodes.map((_, i) => g.getNodeAttribute(i, 'y'));
const cx = xs.reduce((a, b) => a + b) / xs.length, cy = ys.reduce((a, b) => a + b) / ys.length;
const rs = xs.map((x, i) => Math.hypot(x - cx, ys[i] - cy)).sort((a, b) => a - b); const R = rs[Math.floor(rs.length * 0.97)];
raw.nodes.forEach((_, i) => { const dx = xs[i] - cx, dy = ys[i] - cy, r = Math.hypot(dx, dy); if (r > R) { const k = (R + Math.log1p(r - R) * R * 0.02) / r; g.setNodeAttribute(i, 'x', cx + dx * k); g.setNodeAttribute(i, 'y', cy + dy * k); } });
const nodes = raw.nodes.map((n, i) => ({ ...n, x: +g.getNodeAttribute(i, 'x').toFixed(1), y: +g.getNodeAttribute(i, 'y').toFixed(1) }));
fs.writeFileSync(`${dir}/graph.json`, JSON.stringify({ nodes, edges }));
fs.unlinkSync(`${dir}/graph-raw.json`);
const meta = JSON.parse(fs.readFileSync(`${dir}/meta.json`, 'utf8')); meta.stats.graph_edges = edges.length; fs.writeFileSync(`${dir}/meta.json`, JSON.stringify(meta));
console.log('layout done', nodes.length, edges.length);
