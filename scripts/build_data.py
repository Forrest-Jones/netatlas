#!/usr/bin/env python3
"""NetAtlas data builder: turns public datasets into compact JSON for the browser.
Usage: python3 scripts/build_data.py RAW_DIR OUT_DIR
RAW_DIR must contain the files fetched by scripts/fetch_raw.sh."""
import bz2, gzip, json, sys, os, glob, collections, datetime
RAW, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
def dump(name, obj):
    with open(os.path.join(OUT, name), 'w') as f: json.dump(obj, f, separators=(',', ':'), ensure_ascii=False)
meta = {"built": datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'), "sources": {}}

# ---------- AS relationships (CAIDA serial-2) ----------
relf = sorted(glob.glob(os.path.join(RAW, '*.as-rel2.txt.bz2')))[-1]
meta['sources']['caida_asrel'] = os.path.basename(relf).split('.')[0]
cust = collections.defaultdict(set); prov = collections.defaultdict(set); peer = collections.defaultdict(set)
clique = []; ixp_as = []
for line in bz2.open(relf, 'rt'):
    if line.startswith('#'):
        if line.startswith('# input clique:'): clique = [int(x) for x in line.split(':')[1].split()]
        if line.startswith('# IXP ASes:'): ixp_as = [int(x) for x in line.split(':')[1].split()]
        continue
    p = line.split('|'); a, b, r = int(p[0]), int(p[1]), int(p[2])
    if r == -1: cust[a].add(b); prov[b].add(a)
    else: peer[a].add(b); peer[b].add(a)
allas = set(cust) | set(prov) | set(peer)
nlinks = sum(len(v) for v in cust.values()) + sum(len(v) for v in peer.values()) // 2
print('ASes', len(allas), 'links', nlinks)

# ---------- names / countries (CAIDA AS2Org) ----------
orgs = {}; asname = {}; asorg = {}
for line in gzip.open(os.path.join(RAW, 'latest.as-org2info.jsonl.gz'), 'rt'):
    d = json.loads(line)
    if d.get('type') == 'Organization': orgs[d['organizationId']] = (d.get('name', ''), d.get('country', ''))
    elif d.get('type') == 'ASN': asname[int(d['asn'])] = d.get('name', ''); asorg[int(d['asn'])] = d.get('organizationId')
# PeeringDB names are friendlier when present
pdb = {}
try:
    for n in json.load(open(os.path.join(RAW, 'net.json')))['data']: pdb[n['asn']] = n
except Exception as e: print('peeringdb net skipped', e)
def info(a):
    on, cc = orgs.get(asorg.get(a), ('', ''))
    nm = pdb[a]['name'] if a in pdb else (on or asname.get(a, ''))
    return nm, cc
# ---------- prefixes per origin AS (RouteViews pfx2as) ----------
pfx = collections.Counter(); npfx = 0
pf = sorted(glob.glob(os.path.join(RAW, '*.pfx2as.gz')))[-1]
meta['sources']['routeviews_pfx2as'] = os.path.basename(pf).split('.')[0].replace('routeviews-rv2-', '')
for line in gzip.open(pf, 'rt'):
    p = line.split(); npfx += 1
    for o in set(p[2].replace(',', '_').split('_')):
        if o.isdigit(): pfx[int(o)] += 1

# ---------- customer cones for candidates ----------
cands = sorted(allas, key=lambda a: -len(cust.get(a, ())))[:6000]
cone = {}
for a in cands:
    seen = {a}; st = [a]
    while st:
        x = st.pop()
        for c in cust.get(x, ()):
            if c not in seen: seen.add(c); st.append(c)
    cone[a] = len(seen)
N = 2500
top = sorted(cands, key=lambda a: (-(a in clique), -cone[a], -len(peer.get(a, ()))))[:N]
idx = {a: i for i, a in enumerate(top)}
nodes = []
for a in top:
    nm, cc = info(a)
    nodes.append({"a": a, "n": nm[:60], "c": cc, "cone": cone[a], "cu": len(cust.get(a, ())), "pr": len(prov.get(a, ())),
                  "pe": len(peer.get(a, ())), "px": pfx.get(a, 0), "t1": 1 if a in clique else 0})
edges = []
for a in top:
    for c in cust.get(a, ()):
        if c in idx: edges.append([idx[a], idx[c], 1])
    for p in peer.get(a, ()):
        if p in idx and idx[p] > idx[a]: edges.append([idx[a], idx[p], 0])
print('graph nodes', len(nodes), 'edges', len(edges))
dump('graph-raw.json', {"nodes": nodes, "edges": edges})

# ---------- full searchable index (all ASes) ----------
rows = []
for a in sorted(allas):
    nm, cc = info(a)
    rows.append([a, nm[:48], cc, len(cust.get(a, ())), len(prov.get(a, ())), len(peer.get(a, ())), pfx.get(a, 0)])
dump('asindex.json', rows)

# ---------- countries (Natural Earth, public domain) ----------
ne = json.load(open(os.path.join(RAW, 'ne.geojson')))
def rnd(c):
    if isinstance(c[0], (int, float)): return [round(c[0], 2), round(c[1], 2)]
    return [rnd(x) for x in c]
feats = []; cent = {}
for f in ne['features']:
    p = f['properties']; iso = p.get('ISO_A2_EH') or p.get('ISO_A2')
    if iso == '-99': iso = p.get('WB_A2') or iso
    feats.append({"type": "Feature", "properties": {"iso": iso, "name": p.get('NAME')}, "geometry": {"type": f['geometry']['type'], "coordinates": rnd(f['geometry']['coordinates'])}})
    cent[iso] = [round(p['LABEL_X'], 2), round(p['LABEL_Y'], 2), p.get('NAME')]
dump('countries.geojson', {"type": "FeatureCollection", "features": feats})
# Facility coordinates give centroids for small countries Natural Earth 110m omits
fac = json.load(open(os.path.join(RAW, 'fac.json')))['data']
facc = collections.defaultdict(list)
for f in fac:
    if f.get('latitude') and f.get('longitude'): facc[f['country']].append((f['longitude'], f['latitude']))
for cc, pts in facc.items():
    if cc not in cent: cent[cc] = [round(sum(p[0] for p in pts)/len(pts), 2), round(sum(p[1] for p in pts)/len(pts), 2), cc]
# ASes per country
ascc = collections.Counter(info(a)[1] for a in allas)
dump('centroids.json', cent)

# ---------- submarine cables (TeleGeography) ----------
cg = json.load(open(os.path.join(RAW, 'cable-geo.json')))
for f in cg['features']:
    f['geometry']['coordinates'] = rnd(f['geometry']['coordinates'])
    f['properties'] = {"id": f['properties']['id'], "name": f['properties']['name'], "color": f['properties'].get('color', '#0ff')}
dump('cables.geojson', cg)
lg = json.load(open(os.path.join(RAW, 'landing-geo.json')))
for f in lg['features']:
    f['geometry']['coordinates'] = rnd(f['geometry']['coordinates'])
    f['properties'] = {"name": f['properties']['name']}
dump('landing.geojson', lg)
ncables = len({f['properties']['id'] for f in cg['features']})

# ---------- IXPs (PeeringDB) ----------
ix = json.load(open(os.path.join(RAW, 'ix.json')))['data']
facpos = {f['id']: (f['longitude'], f['latitude']) for f in fac if f.get('latitude')}
ixpos = collections.defaultdict(list)
for r in json.load(open(os.path.join(RAW, 'ixfac.json')))['data']:
    if r['fac_id'] in facpos: ixpos[r['ix_id']].append(facpos[r['fac_id']])
ixf = []
for x in ix:
    pts = ixpos.get(x['id'])
    if not pts: continue
    lon = sum(p[0] for p in pts)/len(pts); lat = sum(p[1] for p in pts)/len(pts)
    ixf.append({"type": "Feature", "properties": {"id": x['id'], "name": x['name'], "city": x['city'], "cc": x['country'], "nets": x.get('net_count', 0)},
                "geometry": {"type": "Point", "coordinates": [round(lon, 3), round(lat, 3)]}})
dump('ixps.geojson', {"type": "FeatureCollection", "features": ixf})

# ---------- Tor relays snapshot (Onionoo) ----------
oo = json.load(open(os.path.join(RAW, 'onionoo.json')))
meta['sources']['onionoo'] = oo.get('relays_published')
rel = []
for r in oo['relays']:
    fl = r.get('flags', [])
    rel.append([r.get('nickname', ''), r.get('fingerprint', '')[:8], (1 if 'Guard' in fl else 0) | (2 if 'Exit' in fl else 0) | (4 if 'Stable' in fl else 0) | (8 if 'Fast' in fl else 0),
                r.get('observed_bandwidth', 0), (r.get('country') or '??').upper(), r.get('as', ''), (r.get('as_name') or '')[:40]])
dump('tor-snapshot.json', {"published": oo.get('relays_published'), "relays": rel})

meta['stats'] = {"ases": len(allas), "links": nlinks, "p2c": sum(len(v) for v in cust.values()), "p2p": sum(len(v) for v in peer.values()) // 2,
                 "clique": clique, "ixp_ases": ixp_as, "cables": ncables, "landings": len(lg['features']), "ixps": len(ixf),
                 "relays": len(rel), "graph_nodes": len(nodes), "graph_edges": len(edges), 
                 "countries_as": ascc.most_common(15)}
meta['stats']['prefixes'] = npfx
dump('meta.json', meta)
print(json.dumps(meta['stats'])[:600])
