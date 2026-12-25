# Motion Match

[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)

**[Launch the simulation](https://openlyceum.github.io/MotionMatch/)**

Match a target position-vs-time or velocity-vs-time graph by moving — with the
mouse, or by walking in front of a PASCO Wireless Motion Sensor over Web
Bluetooth or USB. A SceneryStack reimagining of the classic graph-matching activity:
slope, zero slope, speeding up and slowing down, learned by being the moving
object.

## Features

- **Nine target curves**, lettered A–I after PASCO's own MatchGraph activity
  sheet, so a class can work from the printed worksheet and the sim together.
- **Position and velocity in one toggle.** The velocity target is the analytic
  derivative of the very curve shown in position mode — not a second hand-drawn
  set — so the relationship between the two graphs is the point, not a
  coincidence.
- **A visible scoring rule.** The score is the percentage of your run inside the
  tolerance band, and that band is drawn on the chart, so you can see exactly
  which part of your motion cost you.
- **Two screens, one activity.** Drag a figure with mouse, touch or keyboard;
  then do the same thing with a real **PASCO Wireless Motion Sensor (PS-3219)**
  over Web Bluetooth or WebUSB — no driver, no app, no install.
- **Fully keyboard operable**, with a live screen-reader summary of the curve,
  the graph type, and the state of the run, and spoken countdown and results.
- Installable and offline-capable (PWA), with a projector-friendly colour
  profile and English, French and Spanish.

## Quick Start

Requires **Node 26+** (run `nvm alias default 26` to select it locally). npm warns on
older Node, where scripts may fail. In Claude Code cloud sessions, `.claude/hooks/session-start.sh`
installs Node 26 and dependencies automatically.

```bash
npm install
npm run icons     # generate PWA icons on a fresh clone
npm start         # → http://localhost:5173
```

To use a real sensor, open the **Motion Sensor** screen in **Chrome, Edge or
Opera** over HTTPS (or `localhost`), switch the PS-3219 on, and press *Connect
by Bluetooth*, or plug it in and press *Connect by USB*. Stand the sensor at waist height with three or four metres of clear
floor in front of it. Firefox and Safari have neither Web Bluetooth nor WebUSB; the screen says
so instead of offering a button that cannot work.

Add `?showDiagnostics=true` to see the device's measurement list and its raw
readings — useful when bringing hardware up.

## Scripts

| Command | Description |
|---|---|
| `npm start` / `npm run dev` | Start Vite dev server |
| `npm run build` | Type-check + production build → `dist/` |
| `npm run build:single` | Type-check + self-contained single-file HTML build |
| `npm run preview` | Preview the production build locally |
| `npm test` | Run Vitest unit tests (includes memory-leak suite) |
| `npm run test:watch` | Vitest in watch mode |
| `npm run test:fuzz` | Playwright fuzz smoke: pointer (`?fuzz`) + keyboard (`?fuzzBoard`), with `?ea`, 30s each |
| `npm run test:fuzz -- 90` | Same fuzz for 90 seconds (`--duration 90` or `FUZZ_DURATION=90` also work) |
| `npm run test:fuzz:quick` | Shorter fuzz smoke (10s) |
| `npm run test:fuzz:long` | Longer fuzz smoke (300s) |
| `npm run test:browser` | Run the sim's Playwright specs in `tests/browser/` |
| `npm run test:soak` | By-hand leak soaks: headless, then browser |
| `npm run test:soak:headless` | Headless soak only (`tests/soak/headless.soak.ts`) |
| `npm run test:soak:browser` | Browser soak only (`tests/soak/browser.spec.ts`) |
| `npm run test:architecture` | Node tests of the dependency-cruiser and Biome plugin rules |
| `npm run check` | TypeScript type check (sources, scripts and tests) |
| `npm run watch` | TypeScript type check in watch mode |
| `npm run lint` | Biome check (warnings fail too) |
| `npm run check:unused` / `npm run knip` | Report unused files, exports, and dependencies (also a required CI step) |
| `npm run check:architecture` | dependency-cruiser layer and cycle rules on `src/` (also in pre-push, release and CI) |
| `npm run format` | Auto-format all files |
| `npm run fix` | Lint + auto-fix |
| `npm run icons` | Regenerate PNG icons from `public/icons/icon.svg` |
| `npm run release` | `check && lint && check:architecture && build && test`, then version patch + push tags |
| `npm run clean` | Remove `dist/` |

## Tech Stack

| Tool | Version | Notes |
|---|---|---|
| SceneryStack | ^3.0.0 | Simulation framework; `bamboo` for the chart |
| Web Bluetooth, WebUSB | browser APIs | Direct, dependency-free PS-3219 communication |
| Vite | ^8 | Build tool and dev server |
| TypeScript | ^7 | `erasableSyntaxOnly` — no `enum`, no `namespace` |
| Biome | ^2.5 | Lint + format |
| Vitest | ^5 | Unit tests (`happy-dom`) |
| Playwright | ^1.63 | Fuzz smoke test |
| vite-plugin-pwa | ^2 | Installable / offline |

Hardware: **PASCO Wireless Motion Sensor PS-3219** (0.15–4 m, 1 mm resolution,
Bluetooth 5.2). Web Bluetooth requires a Chromium-based browser and a secure
origin.

## License

GNU Affero General Public License v3.0 or later — see the
[org LICENSE](https://github.com/OpenLyceum/.github/blob/main/LICENSE).

## Contributing

See the [org contributing guide](https://github.com/OpenLyceum/.github/blob/main/CONTRIBUTING.md).
