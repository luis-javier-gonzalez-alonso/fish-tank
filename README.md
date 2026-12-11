# 🪼 ASCII Fish Tank

A zero-dependency interactive ASCII aquarium with two modes: a private **Local Tank** saved in your browser and a shared multiplayer **World Tank** synced live across all visitors via WebSockets.

```text
   _.-"""""-._
 .'  .     .  '.            ><((°>
/   .   *   .   \
|  ~  ~  ~  ~  ~  |        _.-""-.
 \._._._._._._._./       }>=(   ° >
  |  \   |   /  |          `-.__.-´
  (   )  |  (   )
```

---

## Aquariums & Routes

| Route | Mode | Description |
| :--- | :--- | :--- |
| `/` | **Tank Selector** | Choose between Local and World aquariums with live status summaries. |
| `/local` | **Local Tank** | Private browser ecosystem persisted in `localStorage`. Includes speed controls (`1s/s` to `12h/s`), manual Day/Night skip, creature renaming, removal, Reset, and all feature flags. |
| `/world` | **World Tank** | One shared real-time (`1s/s`) ocean (`40` max creatures) synced to every connected viewer over WebSockets. Visitors can feed and add creatures (with per-visitor cooldowns), while survival relies on visitors and natural ecology. |

---

## Features

### 8 Species & Life Cycle
Every creature grows through **Juvenile → Adult → Elder** with random per-creature timing jitter, stage-scaled fasting endurance, unique swimming physics, and natural lifespans (with `±20%` jitter):

| Species | Diet | Size Tiers | Movement & Role |
| :--- | :--- | :---: | :--- |
| **Neon Guppy** | Flakes | `1 → 1 → 2` | Fast schooling swimmer, playful bubble-chaser, prolific clutches (`2–4` fry) |
| **Goldfish** | Flakes, Algae | `1 → 2 → 3` | Smooth cruiser, curious toward newcomers; opportunistic Elder hunter if starving |
| **Jellyfish** | Minnows | `2 → 3 → 4` | Pulsing bell with velocity-trailing tentacles & synchronized night bioluminescence |
| **Bottom Catfish** | Algae, Flakes | `1 → 2 → 3` | Sand-bed scavenger that naps by rocks and cleans sunken scraps & deceased fish |
| **Reef Shark** | Minnows | `2 → 3 → 4` | Sleek apex patrol; hunts smaller majority species if starving with no food |
| **Seahorse** | Flakes | `1 → 1 → 2` | Gentle upright swimmer that hovers beside swaying seaweed stalks |
| **Hermit Crab** | Algae, Flakes | `1 → 2 → 2` | Floor walker that climbs over rocks and scavenges sunken food & carcasses |
| **Manta Ray** | Flakes, Minnows | `2 → 3 → 4` | Peaceful wide-winged glider with animated wing flaps |

### Living Ecosystem Mechanics
- **3 Distinct Food Types**:
  - **Flakes**: Generous random surface scatter (`7` per drop) that drifts down and dissolves after 90 sim minutes.
  - **Live Minnows**: Persistent swimmers that enter from the tank edge toward open water before roaming and fleeing predators.
  - **Algae Wafers**: Sink to the sand floor, never expire, and slowly reproduce nearby patches (faster in daylight photosynthesis).
- **Majority-Species Desperation Predation**: Predators ignore other fish while fed or when preferred food is present. Only when starving hard with no food do they hunt smaller tiers—targeting the most abundant eligible species first to preserve biodiversity while prey flee.
- **Courtship & Natural Breeding**: Well-fed Adult/Elder same-species pairs gently drift closer and spawn species-balanced clutches while respecting per-species soft caps.
- **Play, Interactions & Atmosphere**: Bubble chasing (`♪`), playful same-species tag, respectful parting around calm giants, cozy naps (`z`), cursor ripples, daylight sunbeams, twilight shimmer, night bioluminescence, an air-stone bubbler, and optional procedural Web Audio underwater ambience.
- **Responsive Full-Viewport ASCII Rendering**: Dynamically adapts grid columns, rows, and font size across desktop monitors and mobile screens, with a maximized **Fullscreen** mode featuring an animated top-right creature popup and a diet-filtered feed bar.

---

## Quick Start

Requires **Node.js 20+** (zero external npm packages).

```bash
npm start
```

Open:
- `http://localhost:8765/` — Tank selector
- `http://localhost:8765/local` — Personal Local Tank
- `http://localhost:8765/world` — Shared World Tank

### Run Tests

```bash
npm test
```

Runs the full zero-dependency Node test suite (`tests/simulation.test.js` and `tests/world-server.test.js`), covering ecosystem biology, growth jitter, predation rules, algae reproduction, lifespan/auto-clean, subpath routing, multi-client WebSocket sync, cooldowns, disk persistence, and security hardening.

---

## Controls & Shortcuts

- **Click a creature** (in the tank or Roster): Inspect live stats, hunger, growth, trait, diet, and age (in Fullscreen, shows an animated 4.5s corner popup).
- **Config button** (`C`): Toggle feature flags live. Personal visual/audio flags apply per browser in both Local and World modes; ecosystem flags are editable in Local and server-controlled in World.

| Key | Action |
| :--- | :--- |
| `1` / `2` / `3` | Drop **Flakes** / **Minnows** / **Algae** |
| `Space` | Pause / Resume *(Local only)* |
| `D` | Jump ongoing cycle to next **Day / Night** *(Local only)* |
| `C` | Open / close **Configuration** modal |
| `F` | Toggle **Fullscreen** |
| `Esc` | Close modal or exit Fullscreen |

---

## Server Configuration (Environment Variables)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `8765` | HTTP & WebSocket listening port |
| `HOST` | `0.0.0.0` | Network interface bind address |
| `WORLD_DATA_FILE` | `data/world-tank.json` | Path for atomic World Tank state persistence |
| `WORLD_FEED_COOLDOWN_MS` | `6000` | Per-visitor World feed cooldown (ms) |
| `WORLD_ADD_COOLDOWN_MS` | `90000` | Per-visitor World add-creature cooldown (ms) |
| `WORLD_MAX_CLIENTS` | `200` | Maximum concurrent WebSocket connections |
| `TRUST_PROXY` | `false` | Set to `true` only behind a trusted reverse proxy to read `X-Forwarded-For` |

---

## Project Structure

```text
fish-tank/
├── index.html               # Tank selector (/) and main app shell (/local, /world)
├── package.json             # npm start & npm test scripts (zero dependencies)
├── css/
│   └── style.css            # Day/Twilight/Night themes, ASCII classes, responsive layout
├── js/
│   ├── main.js              # Subpath router, rAF loop, visibility catch-up
│   ├── config.js            # Feature flags, speed presets, tuning constants, 44+ names/species
│   ├── species.js           # 8 species definitions (ASCII sprites, diets, lifespans, breeding)
│   ├── foods.js             # Flakes, live side-entering minnows, and reproducing algae
│   ├── creature.js          # Swimming AI, growth, courtship, breeding, play, predation, old age
│   ├── tank.js              # Authoritative tank simulation, autofeeders, offline catch-up
│   ├── tank-utils.js        # Shared scenery, day/night clock, and hit-testing helpers
│   ├── world-client.js      # WebSocket mirror client with smooth 20 FPS interpolation
│   ├── renderer.js          # Cached-buffer ASCII compositor with multi-color & atmosphere layers
│   ├── audio.js             # Procedural Web Audio underwater ambience & bubble bloops
│   ├── storage.js           # localStorage persistence for Local Tank & personal preferences
│   └── ui.js                # Viewport sizing, Roster/Inspector, Config modal, Fullscreen mode
├── server/
│   ├── index.js             # Hardened static HTTP server, SPA routing, /api/world/status
│   ├── world-engine.js      # Authoritative World simulation, rate limits, idle sleep & disk save
│   └── ws.js                # Zero-dependency RFC 6455 WebSocket server
└── tests/
    ├── simulation.test.js   # Core ecosystem & simulation unit tests
    └── world-server.test.js # Multi-client WebSocket, persistence & security integration tests
```
