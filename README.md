# NetAtlas — a usable map of the whole internet

**Live:** https://forrest-jones.github.io/netatlas/

![NetAtlas cover](docs/cover.png)

Nobody can map every web page: most of the web sits behind logins, and Tor onion
services are unlisted by design. What *can* be mapped is the structure that
carries all of it. NetAtlas draws that structure from public data, in four layers
you can search, click and share:

| Layer | What you see | Data |
|---|---|---|
| **Backbone** | The 2,500 biggest of ~82,000 autonomous systems (networks) and the transit/peering links between them. Tier-1 carriers highlighted, search by ASN or org, click for prefixes, country, neighbors and the route to the core. | CAIDA AS Relationships + AS2Org, RouteViews prefix2as, PeeringDB; live RIPEstat for any AS not drawn |
| **Geography** | World map of 700+ undersea cables, ~1,900 landing points and 900+ internet exchange points sized by members. | TeleGeography, PeeringDB |
| **Light web** | Type any domain: DNS → IP → BGP prefix → the network announcing it → its location → its upstream chain to a tier-1 → registration (RDAP) → subdomains in certificate-transparency logs. | DoH, RIPEstat, rdap.org, crt.sh (all live, in-browser) |
| **Dark web** | The live Tor relay network: ~9,600 relays by country and AS, guard/middle/exit filters, bandwidth shares, an animated 3-hop onion-routing explainer, and a "build a real circuit" button that picks bandwidth-weighted relays from today's consensus. | Tor Metrics Onionoo (live, snapshot fallback) |

NetAtlas does **not** crawl, list or link .onion sites. It explains why they're
unlisted and points to the [Tor Project](https://community.torproject.org/onion-services/) and [Ahmia](https://ahmia.fi/).

## Screenshots

| Desktop | Phone |
|---|---|
| ![Backbone](docs/screenshots/desktop-backbone-as.png) | ![Phone backbone](docs/screenshots/phone-backbone.png) |
| ![Geography](docs/screenshots/desktop-geo.png) | ![Phone geography](docs/screenshots/phone-geo.png) |
| ![Light web](docs/screenshots/desktop-light.png) | ![Phone light web](docs/screenshots/phone-light.png) |
| ![Dark web](docs/screenshots/desktop-dark.png) | ![Phone dark web](docs/screenshots/phone-dark.png) |

## How it works

```mermaid
flowchart LR
  subgraph Build["Build time (GitHub Action, weekly)"]
    C[CAIDA AS-rel serial-2] --> P[build_data.py]
    O[CAIDA AS2Org + PeeringDB] --> P
    R[RouteViews prefix2as] --> P
    T[TeleGeography cables] --> P
    X[PeeringDB IXPs] --> P
    N[Onionoo snapshot] --> P
    P --> L[layout.mjs<br/>ForceAtlas2, top 2,500 ASes]
    L --> J[(compact JSON<br/>public/data)]
  end
  subgraph Browser["In the browser"]
    J --> BB[Backbone graph<br/>sigma.js WebGL]
    J --> GEO[World map<br/>MapLibre GL]
    D[DoH + RIPEstat + RDAP + crt.sh] --> LW[Light-web trace]
    LW --> BB
    LW --> GEO
    OO[Onionoo live] --> DW[Tor layer + circuit explainer]
    DW --> GEO
  end
```

**Performance on phones:** the graph layout is precomputed, so phones never run
physics; only the 2,500 largest networks are drawn, peering links are limited to
the top 700, edges hide while you pan, and the 82,000-row search index loads
only when you first search.

**Shareable URLs:** every view is in the hash, e.g.
[`#view=backbone&as=13335`](https://forrest-jones.github.io/netatlas/#view=backbone&as=13335),
[`#view=light&d=wikipedia.org`](https://forrest-jones.github.io/netatlas/#view=light&d=wikipedia.org),
[`#view=dark&cc=DE`](https://forrest-jones.github.io/netatlas/#view=dark&cc=DE).

**Keyboard:** `/` search · `1`–`4` switch maps · `0` reset graph · `Esc` close panel.

## Run it

```bash
npm ci
npm run dev            # uses the committed data snapshot
npm run data           # re-download public datasets and rebuild public/data (needs python3)
npm run build && npm run preview
npm run check          # headless desktop + phone checks (needs Chrome)
```

The Pages workflow (`.github/workflows/pages.yml`) rebuilds the data every Monday
and redeploys; if a source is down it keeps the committed snapshot. Snapshot dates
are shown in the stats bar and on the About page.

## Data & credits

See [DATA-LICENSES.md](DATA-LICENSES.md). Thanks to CAIDA, RouteViews, RIPE NCC,
PeeringDB, TeleGeography, the Tor Project, Natural Earth, crt.sh and rdap.org.

## License

Code: [MIT](LICENSE) © 2026 Forrest Jones. Data: the providers' own terms.
