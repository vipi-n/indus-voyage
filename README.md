# MV Indus — Open Sea (`indus-voyage`)

A real-time procedural 3D open-ocean boating & storm simulation built with **Three.js, Vite, WebGL2, GPU Fragment IFFT spectral ocean waves, and synthesized Web Audio**.

Captain the 17.8 m steel working trawler **_MV Indus_** across a boundless open sea surrounded by volcanic basalt sea stacks, a crimson-banded coastal headland lighthouse, and a sheltered Nordic harbour cove — shifting seamlessly from bright midday sun to golden sunset and raging night thunderstorms with live water flow and wave controls.

![MV Indus approaching the coastal lighthouse and Nordic village](media/01-hero-coastal.jpg)

<p align="center">
  <img src="media/04-night-storm.jpg" width="49%" alt="MV Indus sailing through a night thunderstorm" />
  <img src="media/03-sunset-closeup.jpg" width="49%" alt="Sunset close-up with searchlight and sea spray" />
</p>

<p align="center">
  <img src="media/02-clean-controls.jpg" width="49%" alt="Clean top-right 3-slider controls panel" />
  <img src="media/05-overhead-sea.jpg" width="49%" alt="360-degree overhead zoom-out over sea stack" />
</p>

---

## Highlights

- **360° Free Mouse & Trackpad Camera**: Orbit freely in full 360° around *MV Indus*, tilt from low wave-crest angles to overhead bird's-eye views, zoom smoothly in/out via scroll wheel or trackpad pinch, and double-click anywhere on the water to recenter behind the stern.
- **Minimal Top-Right Control Panel**: Clean collapsible frosted-glass dock (`⚙`) with zero HUD clutter:
  - **24-Hour Sky Slider**: Continuously sweep time of day across pitch-dark starry night, sunrise, midday, afternoon, and crimson sunset.
  - **Water Flow (`0.0×` – `2.5×`)**: Live ocean current velocity and wave advection rate with zero wave teleporting.
  - **Waves (`0%` – `130%`)**: Scale sea state from calm swells to heavy storms with rain squalls and forked lightning.
  - **Auto Cruise (`P`) & Reset (`R`)**: Hold steady cruise speed (with gentle hands-off rock avoidance) or switch to direct manual throttle.
- **Hybrid Analytical + GPU FFT Ocean (`src/sea/`)**: Nine directional deep-water swell harmonics (`ω = √(gk)`) shared identically between 9-station Archimedes hull buoyancy physics (`src/navigation.js`) and the GLSL vertex shader, layered with dual `256×256` WebGL2 Fragment IFFT cascades (JONSWAP + TMA directional spectra), Jacobian whitecap foam, propeller wake, and coastal surf collars.
- **Procedural 3D Vessel & Maritime World**: *MV Indus*'s raked steel hull, wet teak working deck, flapping canvas hatch tarp, wheelhouse with working spoked mahogany helm, brass compass, animated wipers, rotating radar, swinging rubber fenders, searchlight cone, basalt sea stacks, lighthouse, channel buoys, Nordic *rorbuer* boathouses, and moored harbour vessels are generated procedurally in Three.js using only 4 lightweight CC0 Poly Haven textures.
- **Synthesized Web Audio (`src/audio.js`)**: Real-time procedural marine diesel throb, gale wind, rain squalls, bow wave slams, rolling storm thunder, ship horn (`Space`), and headland lighthouse foghorn — zero external audio files.
- **Self-Contained Single-File Build**: `npm run build` outputs a standalone `dist/index.html` with all scripts, shaders, and textures bundled inline.

---

## Quick Start

Requires **Node.js 20+** and a WebGL 2 browser with hardware acceleration enabled.

```bash
npm install
npm run dev
```

Open **http://127.0.0.1:5175/** in your browser.

### Production Build

```bash
npm run build
```

Creates a single self-contained `dist/index.html` (~1.5 MB) that can be opened directly in a browser.

---

## Controls

| Input | Action |
| --- | --- |
| **Mouse Drag / 2-Finger Swipe** | Free 360° camera orbit & elevation around *MV Indus* |
| **Scroll Wheel / Pinch** | Smooth zoom in / out |
| **Double-Click** | Recenter camera behind vessel heading |
| **`W` / `↑`** | Ahead throttle (increase speed) |
| **`S` / `↓`** | Brake & full reverse astern |
| **`A` / `←` and `D` / `→`** | Steer port / starboard |
| **`P`** | Toggle **Auto** Cruise Hold |
| **`Space`** | Sound ship horn |
| **`F`** | Toggle bow searchlight |
| **`[` / `-` and `]` / `=`** | Decrease / increase Water Flow |
| **`H`** | Hide / show top-right control panel |
| **`R`** | Reset voyage |

---

## Repository Structure

```text
indus-voyage-github/
├── README.md                 # Project overview, screenshots & controls
├── LICENSE                   # MIT license
├── .gitignore                # Ignores node_modules, dist, checks & OS files
├── package.json              # Dependencies & Vite scripts
├── vite.config.js            # Vite + vite-plugin-singlefile config
├── media/                    # Showcase screenshots
│   ├── 01-hero-coastal.jpg
│   ├── 02-clean-controls.jpg
│   ├── 03-sunset-closeup.jpg
│   ├── 04-night-storm.jpg
│   └── 05-overhead-sea.jpg
├── tools/
│   └── test.mjs              # Playwright live playtest & verification runner
└── src/
    ├── index.html            # Full-bleed WebGL canvas & minimal top-right dock
    ├── main.js               # Render loop, 360° mouse/trackpad orbit & keyboard input
    ├── navigation.js         # 9-station Archimedes buoyancy, helm physics & 24h solar cycle
    ├── director.js           # Spherical orbit camera rig with rock & wave clearance
    ├── game-ui.js            # Collapsible 3-slider panel (Sky, Flow, Waves, Auto, Reset)
    ├── trawler.js            # Procedural 17.8 m steel trawler MV Indus & bridge interior
    ├── coast.js              # Basalt headlands, sea stacks, lighthouse & Nordic cove
    ├── fleet.js              # Moored harbour vessels
    ├── sky.js                # Continuous 24h sky dome, sun, stars & storm lightning
    ├── squall.js             # Rain squalls, bow spray, deck runoff, sea mist & exhaust
    ├── audio.js              # Synthesized Web Audio maritime soundscape & ship horn
    ├── postfx.js             # 4x MSAA HalfFloat HDR pipeline, selective bloom & ACES
    ├── common.js             # Asset loader & math helpers
    ├── noise.js              # Deterministic noise helpers
    ├── sea/
    │   ├── water.js          # Hybrid analytical + GPU IFFT ocean surface & reflections
    │   ├── ocean-system.js   # Dual-cascade ocean simulation controller
    │   ├── fft-pipeline.js   # WebGL2 Radix-2 Fragment IFFT pipeline
    │   └── spectrum.js       # JONSWAP + TMA directional wave spectrum generator
    └── assets/               # 4 bundled CC0 Poly Haven textures
        ├── basalt.jpg
        ├── clouds.jpg
        ├── timber.jpg
        └── timber-norm.jpg
```

---

## Credits

Bundled CC0 textures from [Poly Haven](https://polyhaven.com/):
- **Aristea Wreck (Pure Sky)** — Greg Zaal, Jarod Guest (cloud deck & IBL environment)
- **Weathered Planks** — Dario Barresi, Dimitrios Savva (wet teak deck & woodwork normals)
- **Cliff Side** — James Ray Cock, Jenelle van Heerden, Dario Barresi (basalt cliffs & sea stacks)
