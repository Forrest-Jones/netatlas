#!/usr/bin/env bash
# Download the public datasets NetAtlas is built from into $1 (default raw/).
set -euo pipefail
RAW=${1:-raw}; mkdir -p "$RAW"; cd "$RAW"
CAIDA=https://publicdata.caida.org/datasets
REL=$(curl -fsSL $CAIDA/as-relationships/serial-2/ | grep -o '[0-9]\{8\}\.as-rel2\.txt\.bz2' | sort -u | tail -1)
curl -fsSLO "$CAIDA/as-relationships/serial-2/$REL"
curl -fsSLO "$CAIDA/as-organizations/latest.as-org2info.jsonl.gz"
Y=$(date -u +%Y); M=$(date -u +%m)
PFX=$(curl -fsSL "$CAIDA/routing/routeviews-prefix2as/$Y/$M/" | grep -o 'routeviews-rv2-[0-9-]*\.pfx2as\.gz' | sort -u | tail -1 || true)
if [ -z "$PFX" ]; then Y=$(date -u -d '-1 month' +%Y); M=$(date -u -d '-1 month' +%m); PFX=$(curl -fsSL "$CAIDA/routing/routeviews-prefix2as/$Y/$M/" | grep -o 'routeviews-rv2-[0-9-]*\.pfx2as\.gz' | sort -u | tail -1); fi
curl -fsSLO "$CAIDA/routing/routeviews-prefix2as/$Y/$M/$PFX"
curl -fsSL -o cable-geo.json https://www.submarinecablemap.com/api/v3/cable/cable-geo.json
curl -fsSL -o landing-geo.json https://www.submarinecablemap.com/api/v3/landing-point/landing-point-geo.json
curl -fsSL -o ix.json "https://www.peeringdb.com/api/ix"
curl -fsSL -o ixfac.json "https://www.peeringdb.com/api/ixfac"
curl -fsSL -o fac.json "https://www.peeringdb.com/api/fac?fields=id,name,city,country,latitude,longitude"
curl -fsSL -o net.json "https://www.peeringdb.com/api/net?fields=asn,name,info_type,info_traffic,info_scope"
curl -fsSL -o onionoo.json "https://onionoo.torproject.org/details?type=relay&running=true&fields=fingerprint,nickname,flags,observed_bandwidth,country,as,as_name"
curl -fsSL -o ne.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson
ls -la
