# Anno 117 Designer

[![CI](https://github.com/MaissaRemi/anno117-designer/actions/workflows/ci.yml/badge.svg)](https://github.com/MaissaRemi/anno117-designer/actions/workflows/ci.yml)

**Plan your cities, your production islands and your whole game of Anno 117: Pax Romana**, on the real islands and with the real numbers, read straight from the game's files.

![240 Patrician houses ordered, with their bread, tunics and garum made on the island](docs/images/readme/order.jpg)

**376 buildings · 55 islands · Latium and Albion · 8 patron gods · 41 technologies · reads your save game**

[Install it](#installation) · [Plan an island](#plan-an-island) · [Plan a whole game](#plan-a-whole-game) · [Edit by hand](#edit-by-hand) · [Compact shapes](#compact-shapes) · [How it works](#under-the-hood)

> **Work in progress.** Rules are read from the game's files, compared with real save games, and some are tested in game,
> but no complete layout has been rebuilt and measured there yet. Treat a plan as a strong starting point, not as the proven optimum.
> The interface is in French and made for a computer screen.

## At a glance

| You want to… | Open | You get |
|---|---|---|
| House a given number of people | **Planifier → Ma commande** | The exact list of buildings, then the city laid out with its production |
| Get the most out of an island | **Planifier → Remplir l'île** | Up to three contrasting plans: inhabitants, houses, money |
| Produce goods | **Planifier → Île de production** | Complete chains, workers housed, or the most the island can make |
| Organise all your islands | **Monde** | Who produces what, trade routes, ships, shortages, build order |
| Draw or adjust a layout | **Éditeur** | A canvas that checks the game's rules as you build |
| Pack a chain or a few houses tightly | **Formes** | Several compact shapes, street and exit included |

## Plan an island

Pick one of the 55 islands: its coast, mountains, rivers, heights and resource slots are the game's own.

### Ma commande: say what you want

Order houses per tier. The bill of materials updates as you type, then the plan is laid out: services first, where they reach the most houses, and the houses in compact blocks around them.

- **Services**: only what the tier needs, on the least ground, or all of them for more inhabitants per house.
- **Goods made on the island**: none, all, or just the ones you pick, with their whole chain down to farms, coast and mines.
- **Extra buildings**: a Theatre, a Hippodrome, a Barracks… added to the plan if you want one.
- **Workers**: housed automatically, or only reported.
- **A clear report**: what was ordered, what was placed, what is missing and why, the balance per house, what to import.

### Find anything on the map

The legend under every plan is a filter. Show only the services, one tier of houses, all the houses or the workplaces, and combine them as you like.

![The same plan twice: everything, then workplaces and fields only](docs/images/readme/filter.jpg)

### Remplir l'île: fill it up

Choose a tier and an objective; the planner compares many layouts and offers up to three. It picks the services, the patron god and the water network, can use the free mountain and river slots, and can add workshops for all the island's needs or for the goods you choose. Farms and coastal buildings are left to the other two planners.

### Île de production: make goods

Ask for goods and a rate per minute, or tick **Produire le maximum** and let the island fill up in the proportions you give. Workshops, farms, fields, warehouses and worker houses are all placed, coal included. What the island cannot make is listed as an import, with the reason.

![A production island: bread and tunics](docs/images/readme/production.jpg)

## Plan a whole game

The **Monde** tab plans every island of a game together, across both provinces. Main islands hold the houses and services; the others produce what those houses consume.

![World result: totals, then one card per island](docs/images/readme/world.jpg)

- **Import your save game** (`.a8s`): islands, city names, owners, fertilities, active slots, difficulty settings and research are read in your browser. Nothing is uploaded. Or start from scratch with the wizard.
- **Advice**: which island should be the main one, and which patron god suits each island.
- **Your objective**: money, inhabitants, houses, knowledge or prestige.
- **Shortages explained**: how much is missing, whether land, coast or mountain slots are to blame, and which islands to buy.
- **Quick updates**: change something and only the affected islands are computed again.

| Build order, tier by tier, with its cost | Trade routes, with ships and modules |
|---|---|
| ![Construction steps](docs/images/readme/steps.jpg) | ![Trade routes](docs/images/readme/routes.jpg) |

## Edit by hand

Any plan opens in the editor with one click. You can also start from an empty island or a free grid.

![The editor with a plan placed on the island](docs/images/readme/editor.jpg)

- Place, move, rotate (45° included) and delete buildings; paint roads and fields; undo and redo.
- Broken rules are outlined in red and explained: road access, terrain, field size, overlaps.
- See the reach of a service along the streets, and check coverage and roads for the whole island.
- Correct a building or add your own to the catalogue.
- Autosave in the browser, JSON import and export, PNG export.

| Key | Action |
|---|---|
| `R` | Rotate the building |
| `Del` | Delete the selected building |
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo |
| `Esc` | Deselect |
| Wheel / drag the background | Zoom / pan |

## Compact shapes

**Formes** needs no island: choose a chain or a group of houses and get up to six tight shapes, with the inner street and its exit. Two grain farms, a mill and two bakeries fit in 375 tiles, for 368 tiles of buildings and fields.

![Compact shapes for a bread chain](docs/images/readme/shapes.jpg)

## Faithful to your game

- **Your settings**: consumption, upkeep, trading-post workers, building zone at sea and production on water.
- **Your research**: 41 technologies that change ranges, productivity, upkeep, workers, fertilities and irrigation.
- **Real rules**: service range is measured along the road and grows with the road type; aqueducts connect by a side, never by a corner; fields are in one piece; workshops burn coal and affect the houses around them.
- **Checked against save games**: consumption, money, workforce and inhabitants per house match what the game records, apart from local bonuses that are not modelled.

## Installation

The extracted game data is committed, so the catalogue, the islands and the economy all work out of the box — no game installation needed just to try the tool.

Building icons are the one exception, see [below](#icons-are-not-bundled). Without them the interface falls back to a coloured tile per building; everything else behaves normally.

### With Docker

Nothing to install but Docker itself.

```bash
git clone https://github.com/MaissaRemi/anno117-designer.git
cd anno117-designer
docker compose up
```

Open **http://localhost:8080**.

The image is a multi-stage build: `node:20-alpine` compiles and type-checks, then only the static bundle is copied into `nginx:alpine`. The final image carries no toolchain and no source.

For hot reload while developing:

```bash
docker compose --profile dev up dev     # http://localhost:5173
```

### With Node

```bash
git clone https://github.com/MaissaRemi/anno117-designer.git
cd anno117-designer
pnpm install
pnpm dev          # http://localhost:5173
```

Requires **Node.js 18+**.

### Other commands

```bash
pnpm build        # type-check then production build into dist/
pnpm test             # unit tests for the rule engine and the optimiser
pnpm lint
pnpm typecheck
```

The same four steps run on every push and pull request through GitHub Actions — see [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

### Regenerate the game data (optional)

```bash
pip install -r tools/requirements.txt
export ANNO_GAME_DIR="<...>/Anno 117 - Pax Romana/maindata"   # Windows: set ANNO_GAME_DIR=...
python tools/extract_icons.py
```

## Under the hood

### Why this exists

Planning a district that satisfies roads, ranges, fields and an irregular coastline at once is a good packing problem. Solving it inside the game is not: you place, you check, you tear down, you place again. So the problem moved outside the game, with one rule: **no hand-typed numbers**. Every figure comes from the files Ubisoft ships.

### Three problems worth solving

**Reading an undocumented binary format.** Anno stores its data in `.rda` archives — *Resource File V2.2*. A 792-byte header, a file directory that lives *before* the block header pointing at it, zlib-compressed payloads, UTF-16LE paths in 560-byte records. There is no official spec. [`tools/rda_extract.py`](tools/rda_extract.py) is a from-scratch implementation, and it is the foundation everything else stands on.

**Modelling an economy that feeds itself.** Population consumes goods; producing those goods costs workforce; workforce comes from population. It is a circular dependency, so it cannot be computed in one pass. The population planner resolves it as a **fixed-point iteration** — population → needs → production → workforce → more population → … — with a convergence guarantee that hinges on one detail: `NeedConsumptionRate` is defined *per house*, not per inhabitant. Get that wrong and the cascade diverges. There is a fallback and a warning if it ever does.

**Laying out a city that works.** You say what you want — so many houses of a tier, these production chains — and the planner turns it into the exact list of buildings, then lays them out: **services first**, where they cover the most houses along the streets, then houses in squares around them, production chains packed into compact blueprints around the city, mines on the island's real mountain slots, everything wired to the trading post. Every copy of a service has to pay for the ground it takes; every plan reports, line by line, what was asked and what was built. It runs in a **Web Worker** so the interface never freezes.

### Where the engines live

- **City** (`src/commande/`): `nomenclature` turns an order into a bill of materials, `carres` places services first and houses around them, `production` packs the chains and their fields, `irrigation` brings water to the farms. The earlier row-based engine (`ilots`) is still selectable.
- **Fill an island** (`src/optimizer/`): a comb of streets, services laid as a lattice over the island, water routed during placement, then mines and workshops.
- **World** (`src/monde/`): each island is planned in its own Web Worker; production is shared out under land, coast and slot budgets, really laid out, then adjusted for whatever did not fit. `sauvegarde/` reads the save game.
- **Shapes** (`src/formes/`): a compact-shape search for small groups, used only by its own tab.

One city, before and after the December 2026 engine: same island, same order of 665 Patrician houses.

![Extra-large island: 100 service buildings before, 45 after](docs/images/readme/city-xl.png)

<sub>Both sides are plans the tool computed, on paved roads. Part of the gain comes from a corrected rule: a tier's threshold is what a house needs to *leave* that tier. "Clumped" means within one tile of at least two other services.</sub>

### Architecture

The diagram below is **generated from the real imports** by
[`tools/gen_architecture_diagram.py`](tools/gen_architecture_diagram.py), so it cannot drift away
from the code. Re-run it after any refactor:

```bash
python tools/gen_architecture_diagram.py
```

<!-- ARCHITECTURE:START -->

```mermaid
flowchart TD
  RDA["Anno 117 archives<br/>.rda"]
  PY["tools/ — Python pipeline<br/>rda_extract + build_*"]

  subgraph app_["src/"]
    direction TB
    model["model/<br/>types, factories, serialisation<br/>4 files"]
    engine["engine/<br/>pure rules<br/>5 files"]
    economy["economy/<br/>fixed-point solver<br/>11 files"]
    commande["commande/<br/>order, bill of materials, layout<br/>13 files"]
    prodlayout["prodlayout/<br/>production placement<br/>12 files"]
    optimizer["optimizer/<br/>island fill engine, water, slots<br/>24 files"]
    monde["monde/<br/>world planning, save import<br/>10 files"]
    data["data/<br/>generated game data<br/>4 files"]
    state["state/<br/>Zustand store<br/>1 file"]
    render["render/<br/>Canvas 2D<br/>2 files"]
    persist["persist/<br/>save / import / export<br/>4 files"]
    ui["ui/<br/>React components<br/>41 files"]
    app["app/<br/>entry point<br/>3 files"]
  end

  RDA --> PY --> data
  optimizer --> |"38"| engine
  optimizer --> |"36"| economy
  optimizer --> |"23"| model
  ui --> |"23"| engine
  ui --> |"21"| economy
  commande --> |"20"| economy
  commande --> |"19"| engine
  commande --> |"19"| optimizer
  ui --> |"19"| state
  monde --> |"15"| economy
  ui --> |"15"| monde
  commande --> |"13"| model
  ui --> |"13"| data
  ui --> |"12"| optimizer
  ui --> |"11"| model
  commande --> |"8"| prodlayout
  monde --> |"8"| data
  monde --> engine
  ui --> commande
  engine --> model
  optimizer --> data
  economy --> engine
  economy --> model
  monde --> model
  monde --> optimizer
  prodlayout --> model
  economy --> data
  monde --> commande
  persist --> data
  persist --> model
  prodlayout --> engine
  render --> engine
  state --> data
  state --> engine
  ui --> persist
  data --> model
  render --> model
  state --> model
  state --> persist
  ui --> render
  app --> state
  app --> ui
  commande --> data
  model --> engine
  persist --> economy
  persist --> monde
  prodlayout --> data
  state --> economy
  state --> monde
  state --> optimizer
  ui --> prodlayout

  classDef ext fill:#2b2b33,stroke:#55555f,color:#d8d6df;
  class RDA,PY ext;
```

<!-- ARCHITECTURE:END -->

The rule engine is deliberately kept as **pure functions with no React dependency**, and so are the order planner and the blueprints. That is what makes them testable — **more than 600 tests** cover geometry, placement rules, the economy solver, the layout engines and the invariants every plan must keep (no overlap, nothing off the island, everything reachable from the trading post) — and what lets the planners reuse the exact same rules as the live editor.

### The game data pipeline

Nothing in this tool is hard-coded. All 376 buildings (126 of them ornaments), 55 islands, production chains and terrain heights are produced by an extraction pipeline that reads the game's archives directly. When the game gets patched, you re-run the pipeline.

#### Icons are not bundled

The 222 building icons are Ubisoft artwork. They are **not committed** — `public/icons/` is gitignored — and they are not redistributed here. Run `python tools/extract_icons.py` against your own installation to generate them.

#### Full regeneration

```bash
export ANNO_GAME_DIR="<...>/Anno 117 - Pax Romana/maindata"

python tools/rda_extract.py get "$ANNO_GAME_DIR/config.rda" data/base/config/export/assets.xml   .gamedata/assets_base.xml
python tools/rda_extract.py get "$ANNO_GAME_DIR/config.rda" data/base/config/gui/texts_french.xml .gamedata/texts_french.xml

python tools/build_catalog.py     # -> src/data/catalog.generated.json
python tools/build_economy.py     # -> src/data/economy.generated.json
python tools/build_islands.py     # -> src/data/islands.generated.json
python tools/build_terrain.py     # -> src/data/terrain*.generated.json
python tools/extract_icons.py     # -> public/icons/*.png   (not committed)
```

| Script | Role |
|---|---|
| `rda_extract.py` | RDA "Resource File V2.2" archive extractor |
| `build_catalog.py` | `assets.xml` + localised text + sizes (`.ifo` BoundingBox) → catalogue |
| `build_economy.py` | Needs, production chains, workforce |
| `build_islands.py` | Sizes and land/sea masks for the 55 islands |
| `build_terrain.py` | Relief and heightmaps |
| `extract_icons.py` | Building icons, 4K DDS → 64px PNG |

**Exact**: roads, radii, fields, production, names. **±1 tile**: building sizes, read from `.ifo` bounding boxes — correctable in the in-app catalogue editor.

## Where it stands

Everything on this page works in the app today. What is still open:

- **In-game validation**: rules are being tested one by one, but no complete layout has been rebuilt and compared. Still to check: the rotation of an imported island, aqueduct sources on inactive mountain slots, and the exact ground a coastal building accepts.
- **Quality thresholds**: ten tests on plan quality currently fail. Most are thresholds set before the latest rule corrections and waiting for a decision, so the CI badge may be red.
- **Shortages in large worlds**: coast and mountain slots run out first; about three quarters of a demanding city's needs are met in our test world.
- **Building sizes**: read from the game's bounding boxes, accurate to ±1 tile, and editable in the app.

Living state, in French: [`docs/REPRISE.md`](docs/REPRISE.md). Roadmap: [`.claude/ROADMAP.md`](.claude/ROADMAP.md).

## Legal notice

Unofficial personal project, **not affiliated with Ubisoft** in any way. *Anno* is a registered trademark of Ubisoft Entertainment.

The game data used by this tool is extracted from a local installation and remains the property of Ubisoft. Building icons are not redistributed: generate them from your own files with `tools/extract_icons.py`. A legal copy of Anno 117 is required to run the extraction pipeline.
