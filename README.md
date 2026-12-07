# Vitrine

**English** · [简体中文](README.zh-CN.md)

[![Live Demo](https://img.shields.io/badge/Live-felixpy.com%2Fvitrine-111318)](https://felixpy.com/vitrine)
[![CI](https://github.com/felixpy/vitrine/actions/workflows/ci.yml/badge.svg?event=push)](https://github.com/felixpy/vitrine/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/License-MIT-3b5b4c)](LICENSE)
[![Three.js WebGPU](https://img.shields.io/badge/Three.js-WebGPU%20%2B%20TSL-333f55?logo=threedotjs&logoColor=white)](https://threejs.org/)
[![React 19](https://img.shields.io/badge/React-19-244b62?logo=react&logoColor=white)](https://react.dev/)
[![X @gofelixpy](https://img.shields.io/badge/%40gofelixpy-111318?logo=x&logoColor=white)](https://x.com/gofelixpy)

Real-time worlds, rendered live. **Vitrine** is a curated interactive WebGPU gallery showcasing self-contained 3D scenes, procedural TSL shaders, planar reflections, and GPU particle compute running directly in the browser.

![Vitrine interactive WebGPU gallery showing Leopard 2A7V, Impossible Portal Station, and Solitary Angler on Snowy River](docs/images/vitrine-overview.png)

## Featured works

- **Leopard 2A7V — Urban Combat** — A scarred nocturnal cutaway intersection powered by a Blender 5.3 Draco GLB Leopard 2A7V with baked AO/edge wear, jagged shattered brick ruins with conical masonry talus, a 5-layer European municipal roadbed & sewer-conduit cutaway, armor-glancing MG/AP tracer ricochets, autonomous PERI R17 scanning, 120mm L/55 cannon recoil with volumetric blast and dust plumes, periodic artillery detonations, and Voronoi-caustic `TSL reflector()` rainwater shell craters over submerged debris & spent brass casings.
- **Impossible Portal Station** — A rain-soaked midnight Japanese platform cutaway (`未知駅`) with a multi-layered railway civil-engineering cross-section & bolted cast-iron drainage/signal conduits, trackside ferns & damp ballast moss, volumetric tungsten canopy cones, organic `TSL reflector()` wet puddles with subtle rain ripples, 2-second red/green railway block signal, ginger station cat, and a slowly rotating bronze doorway bridging a rainy Tokyo T-junction (3D vending cabinets, bamboo-ribbed chōchin lanterns, patrol car) and a sunlit Kyoto autumn bamboo-maple Torii shrine via isolated HDR `RenderTarget`s.
- **Solitary Angler on Snowy River** — A crisp square winter river cove cutaway featuring a sculpted giant panda fishing from a clinker wooden skiff beside a warm lantern-lit Jiangnan cottage with curling fBM chimney woodsmoke, heavily snow-laden asymmetric spruce pines with a treetop-perched night heron, chiseled stratified granite cliffs, shoreline ferns, a 5-horizon alpine geological cutaway with dangling woodland soil roots, a 2.1m-deep glass winter river volume (glowing meniscus, 90° corner refraction edge, underwater God rays, softly turbid Beer-Lambert depth absorption & nocturnal Voronoi caustics over organic river cobbles & sunken driftwood), swimming koi, gliding night herons, and 65k GPU compute snowfall.

## Gallery experience

- **Hover-to-play `.webm` previews** — Every card displays a crisp `.webp` still frame and transitions smoothly into a looping real-time VP9 `.webm` capture on pointer hover or keyboard focus, respecting `prefers-reduced-motion`.
- **Day & Night themes** — Switch between gallery-white daylight and deep obsidian dark mode in the header while each 3D scene frames itself against a scene-tailored atmospheric radial studio backdrop.
- **Scalable tag filtering, instant search & `/skills` directory** — Filter by broad multi-scene tags via searchable multi-select, press **`/`** to search across titles, tags, shaders, and prompts, or browse `/skills` for one-click `npx` / Agent Prompt installation.
- **One-click implementation prompts** — Copy a concise, reproducible engineering prompt for any work directly from its gallery card or inside the live scene info popover.
- **Unobstructed 3D stage** — Orbit 360°, switch camera angles with **`1`–`4`**, toggle procedural Web Audio soundscapes with **`M`**, freeze time with **`Space`**, toggle HUD with **`H`**, or press **`C`** to open the Studio Inspector with layer visibility controls.

## Run locally

Use Node.js 22+ and `pnpm`.

```sh
pnpm install
pnpm dev
```

Open `http://localhost:5173/` in a WebGPU-capable browser (Chrome / Edge / Safari Technology Preview; WebGL2 fallback is supported automatically).

## Build and checks

```sh
pnpm format:check   # Oxfmt formatting check
pnpm lint           # Oxlint static analysis
pnpm typecheck      # TypeScript strict check (app + Worker)
pnpm build          # Production build for /vitrine/ -> dist/
pnpm preview        # Preview dist/ locally
pnpm preview:worker # Build and run Cloudflare Worker locally via Wrangler
pnpm deploy         # Build and deploy to Cloudflare Workers (felixpy.com/vitrine)
pnpm record:showcase three-snowy-river --handle @gofelixpy  # Locked 60fps 1080p MP4 -> exports/
```

## Open-source Agent Skills

The craft behind Vitrine is packaged as **8 standalone, repo-agnostic Agent Skills** under [skills/](skills/README.md) — covering concept direction, engine-agnostic LookDev realism, headless Blender 5.x asset pipelines, Three.js WebGPU/TSL optics, procedural Web Audio soundscapes, evidence-gated visual QA, and deterministic 60fps virtual cinematography:

```sh
npx skills add felixpy/vitrine
```

Once installed, describe a single-sentence spark (for example, _"Build a rainy midnight Tokyo ramen stall 3D cutaway diorama with warm paper lanterns, wet puddle reflections, a sheltering cat, and natural rain audio"_) and `vitrine-director` orchestrates concept brief → LookDev calibration → assets & real-time engine → screenshot-gated QA → optional 1080p60 mastering. See [skills/README.md](skills/README.md) for the full capability map, individual skill triggers, and bundled audit scripts.

## Deploy to Cloudflare Workers

Vitrine is pre-configured in [wrangler.jsonc](wrangler.jsonc) and [worker/index.ts](worker/index.ts) to deploy via Cloudflare Workers Static Assets on **`vitrine.felixpy.com`**, and is exposed at **`https://felixpy.com/vitrine`** via two `vercel.json` rewrites on the main `felixpy.com` site (keeping `felixpy.com` DNS-only on Vercel):

```json
{
  "rewrites": [
    { "source": "/vitrine", "destination": "https://vitrine.felixpy.com/vitrine/" },
    { "source": "/vitrine/:path*", "destination": "https://vitrine.felixpy.com/vitrine/:path*" }
  ]
}
```

```sh
pnpm preview:worker  # Local Worker verification at http://localhost:8787/vitrine/
pnpm deploy          # Deploy Worker + static assets to Cloudflare
```

Connect this repository directly in **Cloudflare Dashboard → Workers & Pages → Create → Import a repository** (GitHub App integration — no deployment secrets or tokens required):

- **Production branch**: `main`
- **Build command**: `pnpm run build`
- **Deploy command**: `pnpm exec wrangler deploy`

Cloudflare automatically reads [wrangler.jsonc](wrangler.jsonc), binds `vitrine.felixpy.com`, and deploys every push to `main`. You can also deploy manually via browser OAuth (`pnpm exec wrangler login && pnpm deploy`). To build for a root domain (`/`) instead of `/vitrine/`, override `VITE_BASE_PATH=/ pnpm build`.

## Project layout

| Path                 | Responsibility                                                                                                              |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `src/app/`           | Routing, theme store, clipboard utility, and auto-discovered registry                                                       |
| `src/components/`    | Gallery cards, scene chrome, frosted HUD, and Studio Inspector                                                              |
| `src/engine/`        | WebGPU viewport harness, GLB/WebP loader, TSL optical water, atmosphere, and audio engine                                   |
| `src/pages/`         | Portfolio gallery, `/skills` directory, and full-bleed scene route shell                                                    |
| `src/scenes/<slug>/` | Self-contained 3D works (`meta.ts`, `index.tsx`, scene logic & TSL materials)                                               |
| `studio/<slug>/`     | Blender 5.x procedural/sculpting build scripts exporting Draco GLB + WebP PBR assets                                        |
| `public/assets/`     | Offline Draco-compressed `.glb` geometry and WebP PBR texture sets (`<= 3.0 MB` per scene)                                  |
| `public/previews/`   | Captured 960×600 VP9 `.webm` hover previews and `.webp` posters                                                             |
| `worker/`            | Cloudflare Worker entry stripping `/vitrine` prefix for Workers Static Assets                                               |
| `skills/`            | 8 standalone open-source Agent Skills for 3D concept direction, LookDev, Blender, WebGPU/TSL, audio, QA & capture           |
| `docs/`              | Architecture guide ([docs/architecture.md](docs/architecture.md)) and creative roadmap ([docs/roadmap.md](docs/roadmap.md)) |
| `scripts/`           | Scene scaffolder (`create-scene.mjs`), preview capture, and 60fps showcase recorder                                         |

## Contribute

Read [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and [AGENTS.md](AGENTS.md) before opening a pull request. Commit messages and PR titles follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).

## License

Released under the [MIT License](LICENSE) © 2026 [Felix Yang](https://felixpy.com) ([GitHub](https://github.com/felixpy) · [@gofelixpy](https://x.com/gofelixpy)).
