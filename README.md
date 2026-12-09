<div align="center">

<img src="docs/badges/mark.svg" alt="Vitrine" width="52" height="52" />

# Vitrine

**Real-time worlds, rendered live.**

✨ [Live Gallery](https://felixpy.com/vitrine) · 🪄 [Agent Skills](https://felixpy.com/vitrine/skills)

[![CI](https://github.com/felixpy/vitrine/actions/workflows/ci.yml/badge.svg?event=push)](https://github.com/felixpy/vitrine/actions/workflows/ci.yml)
[![Agent Skills](docs/badges/skills.svg)](https://felixpy.com/vitrine/skills)
[![Three.js WebGPU + TSL](docs/badges/threejs.svg)](https://threejs.org/)
[![License: MIT](docs/badges/license.svg)](LICENSE)
[![X @gofelixpy](docs/badges/x.svg)](https://x.com/gofelixpy)

🇺🇸 **English** · 🇨🇳 [简体中文](README.zh-CN.md)

</div>

**Vitrine** is an interactive WebGPU gallery of self-contained 3D scenes, procedural TSL shaders, planar reflections, and GPU particle compute running directly in the browser.

## Featured works

| Preview                                                                                                                                                                                   | Work                                                                                            | Summary                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [<img src="docs/previews/three-leopard-battlefield.webp" width="220" alt="Leopard 2A7V — Urban Combat animated preview" />](https://felixpy.com/vitrine/scenes/three-leopard-battlefield) | [**Leopard 2A7V — Urban Combat**](https://felixpy.com/vitrine/scenes/three-leopard-battlefield) | A nocturnal intersection alive with ricochets, 120mm recoil, and sodium glow. |
| [<img src="docs/previews/three-impossible-portals.webp" width="220" alt="Impossible Portal Station animated preview" />](https://felixpy.com/vitrine/scenes/three-impossible-portals)     | [**Impossible Portal Station**](https://felixpy.com/vitrine/scenes/three-impossible-portals)    | A turning brass doorway bridging midnight Tokyo and sunlit autumn Kyoto.      |
| [<img src="docs/previews/three-snowy-river.webp" width="220" alt="Solitary Angler on Snowy River animated preview" />](https://felixpy.com/vitrine/scenes/three-snowy-river)              | [**Solitary Angler on Snowy River**](https://felixpy.com/vitrine/scenes/three-snowy-river)      | A panda angler adrift on crystal winter water beside a lantern-lit cottage.   |

_More worlds are on the workbench — ★ Star this repo or follow [@gofelixpy](https://x.com/gofelixpy) for upcoming exhibitions._

## Open-source Agent Skills

The craft behind Vitrine is packaged as **8 standalone, repo-agnostic Agent Skills** under [skills/](skills/README.md) — covering creative direction, LookDev realism, headless Blender 5.x pipelines, Three.js WebGPU + TSL, procedural Web Audio, screenshot-gated visual QA, and locked 60fps virtual cinematography:

```sh
npx skills add felixpy/vitrine
```

| Skill                                                                      | Role           | Summary                                                                             |
| -------------------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------- |
| [`vitrine-director`](skills/vitrine-director/SKILL.md)                     | Orchestrator   | Routes any 3D idea from sketch to flagship across intent contracts and craft gates. |
| [`vitrine-creative-direction`](skills/vitrine-creative-direction/SKILL.md) | Ideation       | Turns a one-sentence spark into coherent concept briefs, archetypes, and moods.     |
| [`vitrine-lookdev`](skills/vitrine-lookdev/SKILL.md)                       | LookDev        | Engine-agnostic checklists for metric scale, AgX exposure, PBR, and causality.      |
| [`vitrine-blender`](skills/vitrine-blender/SKILL.md)                       | Blender 5.x    | Headless Python modeling, Cycles bakes, Draco GLB export, and mesh QA scripts.      |
| [`vitrine-threejs-webgpu`](skills/vitrine-threejs-webgpu/SKILL.md)         | WebGPU + TSL   | Node materials, optical water, atmosphere, compute particles, NPR, and physics.     |
| [`vitrine-soundscape`](skills/vitrine-soundscape/SKILL.md)                 | Web Audio      | Zero-asset procedural ambience, convolution IR reverb, foley, and mastering.        |
| [`vitrine-visual-qa`](skills/vitrine-visual-qa/SKILL.md)                   | Visual QA      | Screenshot-gated shot matrices, histogram and banding audits, and 20-point rubrics. |
| [`vitrine-cinematography`](skills/vitrine-cinematography/SKILL.md)         | Cinematography | Lens optics, Stage Protocol capture, and locked 60fps BT.709 video mastering.       |

Browse online at [felixpy.com/vitrine/skills](https://felixpy.com/vitrine/skills) or read [skills/README.md](skills/README.md) for the routing map and bundled audit scripts.

## Run locally

Use Node.js 22+ and `pnpm`.

```sh
pnpm install
pnpm dev
```

Open `http://localhost:5173/` in a WebGPU-capable browser (Chrome / Edge / Safari Technology Preview; WebGL2 fallback is automatic).

```sh
pnpm format:check   # Oxfmt formatting check
pnpm lint           # Oxlint static analysis
pnpm typecheck      # TypeScript strict check
pnpm build          # Production build -> dist/
```

## Contribute & License

See [docs/architecture.md](docs/architecture.md), [CONTRIBUTING.md](CONTRIBUTING.md), and [AGENTS.md](AGENTS.md) before opening a pull request. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).

Released under the [MIT License](LICENSE) © 2026 [Felix Yang](https://felixpy.com) ([GitHub](https://github.com/felixpy) · [@gofelixpy](https://x.com/gofelixpy)).
