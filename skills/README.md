# 3D Craft Agent Skills

Eight open-source agent skills that take any real-time 3D vision — from a 10-minute shader sketch
or cel-shaded floating island to an audio-reactive sculpture, first-person ArchViz interior, orbital
space scene, or film-grade flagship showcase — from a one-sentence idea to a live build or mastered
video. They are engine-agnostic at the core (Three.js, React Three Fiber, Babylon.js, Unity, Unreal,
Blender) with deep, verified recipes for Three.js WebGPU + TSL and headless Blender 5.x.

## Install

```bash
npx skills add felixpy/vitrine
```

The installer copies the `skills/` folders into your agent's skills directory. Each skill is
self-contained: a `SKILL.md` entry point, optional `references/` loaded on demand, optional
`scripts/`, and `evals/evals.json` structured evaluation specifications (trigger and execution specs
for external eval runners; any paths in `files` such as `assets/sample-scene/scene.glb`,
`exports/showcase.mp4`, or `qa/round-2/M1.png` are synthetic placeholder fixture paths supplied by
the caller or eval harness rather than committed binaries).

## Three Execution Tiers

`vitrine-director` adapts process weight to what you are actually building — never forcing studio
production bureaucracy onto a quick creative experiment:

| Tier           | When it triggers                                                     | Workflow                                                                                                              |
| -------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **`sketch`**   | "Quickly make a cool 3D thing", 10-min shader toy, rough experiment  | No `scene-brief.yaml`, no gates — jump straight to building + 1 sanity screenshot + console-clean check               |
| **`ship`**     | Interactive web scene, portfolio piece, game slice (no master video) | ~10-line brief with `intent:` contract, live lookdev while building, 4 core QA shots + console check (`>= 16/20` eq.) |
| **`flagship`** | Showcase video, trailer, mastered 60 fps MP4, or flagship bar        | Full `scene-brief.yaml`, live lookdev calibration sweep, `camera_model`-derived shot matrix, audits, `>= 18/20` eq.   |

## The One-Sentence Creation Formula

Give the director one sentence. The more slots you fill, the less it asks.

```text
Build a <subject> <setting/time/weather/style> in <engine>, <lens or camera idea>, <one signature moment>,
<interaction: ambient | tactile toy | micro-game>, [optional: export a <duration> <resolution><fps> video].
```

| You are…       | Say this                                                                                                                                                             | What happens                                                                                                      |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Sketching fast | "Quickly make an audio-reactive crystal sculpture in Three.js WebGPU."                                                                                               | `sketch` tier: jumps straight into code + 1 sanity screenshot + console check                                     |
| New to 3D      | "Make something playful with a floating sky island for my portfolio."                                                                                                | Exploratory mode: 2–3 Concept Brief cards + recommended tier (`sketch` / `ship` / `flagship`); pick one and build |
| A practitioner | "Build a Three.js WebGPU rain-soaked bus stop at night, 26° normal/short-tele lens (≈52 mm eq.), flickering sodium lamp, procedural rain audio, 15 s 1080p60 video." | `flagship` tier: short plan, intent contract, live lookdev, full QA gate, mastered 1080p60 H.264 MP4              |
| Mid-project    | "QA my interior walkthrough" · "Add cel-shaded outlines in TSL" · "Master this MP4."                                                                                 | The matching specialist skill runs on its own                                                                     |

## Capability Map

| Skill                                                               | Role                    | Highlights                                                                                                                                                                                                                       |
| ------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`vitrine-director`](vitrine-director/SKILL.md)                     | Lifecycle orchestrator  | Three tiers (`sketch` / `ship` / `flagship`); `intent:` contract (`fidelity`, `grounding`, `scale`, `camera_model`); optional `project_conventions`; adaptive ask-vs-execute                                                     |
| [`vitrine-creative-direction`](vitrine-creative-direction/SKILL.md) | Concept ideation        | 8 archetypes (incl. Kinetic/Data Sculpture, Immersive First-Person) × 6 aesthetics (incl. Vivid Stylized) × 4 stylization modes × 3 interaction tiers; 1–3 refs any medium                                                       |
| [`vitrine-lookdev`](vitrine-lookdev/SKILL.md)                       | Engine-agnostic lookdev | Live Build/QA diagnostic checklists: scale, color/exposure, PBR & materials, physical + data-driven causality, context-aware kill list, 6-engine stack matrix                                                                    |
| [`vitrine-blender`](vitrine-blender/SKILL.md)                       | Headless Blender 5.x    | `bpy`/`bmesh`, Geometry Nodes, Cycles high→low bakes, LODs, armatures/NLA glTF, vertex AO+cavity, WebP/KTX2, Draco/Meshopt compression, 6-dimension mesh quality & grounding checks                                              |
| [`vitrine-threejs-webgpu`](vitrine-threejs-webgpu/SKILL.md)         | Real-time rendering     | WebGPU + fallback, `RenderPipeline`, procedural bump, optical water, sky/particles, **NPR/toon/outlines**, **audio-FFT**, **cosmic depth**, **FP ArchViz**, **luxury product**, **Rapier physics**, **character retargeting/IK** |
| [`vitrine-soundscape`](vitrine-soundscape/SKILL.md)                 | Zero-asset audio        | Shared live/offline master chain with makeup-compensated peak protection, noise beds, physical IR reverb, biophony/foley, autoplay unlock, offline FFmpeg `ebur128` mastering (distinct from music/FFT)                          |
| [`vitrine-visual-qa`](vitrine-visual-qa/SKILL.md)                   | Evidence-gated QA       | `camera_model`-derived shot matrix, intent-consistent 20-point rubric with clean `N/A` re-normalization, cosmic `#000000` exemption, `image_audit.py`, GPU timestamps, triage                                                    |
| [`vitrine-cinematography`](vitrine-cinematography/SKILL.md)         | Camera & mastering      | Lens optics, 180° shutter accumulation, screen-space judder math, shot moves, portable Stage Protocol (default `window.__STAGE__`), 16:9 & 9:16 H.264 BT.709 mastering, contact-sheet & `framemd5` audit                         |

## How the Skills Route

```mermaid
flowchart LR
  U["One-sentence idea"] --> D["vitrine-director"]
  D -->|"sketch (no brief/gates)"| T["vitrine-threejs-webgpu"]
  D -->|"Brief (ship/flagship)"| C["vitrine-creative-direction"]
  D -->|"Build + Live LookDev"| L["vitrine-lookdev"]
  D -->|"Build"| B["vitrine-blender"]
  D -->|"Build"| T
  D -->|"Build"| S["vitrine-soundscape"]
  D -->|"Visual QA"| Q["vitrine-visual-qa"]
  D -->|"Capture (flagship)"| V["vitrine-cinematography"]
  Q -- "fail: look/color/light" --> L
  Q -- "fail: geometry/contact" --> B
  Q -- "fail: shader/perf/GPU" --> T
  Q -- "fail: sound/mix" --> S
  Q -- "Flagship pass >= 18/20 eq." --> V
```

Every specialist also works standalone: ask a TSL cel-shading question and only
`vitrine-threejs-webgpu` loads; ask for a visual QA pass and only `vitrine-visual-qa` runs.

## Quality Gates at a Glance

| Tier / Gate          | Passes when                                                                                                                             |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Sketch               | Live render + 1 sanity screenshot + zero console errors (no brief, no heavy gates)                                                      |
| Visual QA (Ship)     | 4 core shots + console check; `>= 16/20` equivalent (`>= 80%` active points), zero `0`s, zero open `S0`/`S1`                            |
| Visual QA (Flagship) | `>= 18/20` equivalent (`>= 90%` active points), **c1, c7, c9, c10** + all active (non-`N/A`) **c2, c3, c5** at `2`, zero `0`s, no S0/S1 |
| Capture (Flagship)   | Master passes `contact_sheet.py` (`ffprobe` BT.709/CFR/faststart) and `framemd5` determinism check (plus `ebur128` when audio ships)    |

## Bundled Scripts

| Script                                            | Purpose                                                                                            |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `vitrine-blender/scripts/check_glb_budget.py`     | Audit a scene asset folder against a size budget; flag stray, embedded-data, or uncompressed files |
| `vitrine-blender/scripts/check_mesh_quality.py`   | Inside Blender: 6-dimension static audit (topology, scale, UVs, texel density, AO hygiene, tris)   |
| `vitrine-blender/scripts/check_grounding.py`      | Inside Blender: raycast visible supports to catch floating or deeply interpenetrating meshes       |
| `vitrine-visual-qa/scripts/image_audit.py`        | Automated histogram clipping, `#000000` void (exemptible for space), banding ROI, 60-frame flicker |
| `vitrine-cinematography/scripts/contact_sheet.py` | Timestamped 4×2 visual contact sheet + `ffprobe` mastering spec audit for any MP4                  |

All scripts are Python 3.9+, print usage with `--help`, support `--json`, and exit non-zero on
failure so they can gate CI.

## Requirements

- Any agent runtime supporting the Agent Skills format (`SKILL.md` with YAML frontmatter).
- Optional tools used by specific skills: Blender 5.x (`vitrine-blender`), FFmpeg/ffprobe
  (`vitrine-cinematography`, audio/non-PNG audits), and a WebGPU-capable Chrome with browser
  automation such as Playwright, Puppeteer, or Chrome DevTools MCP (`vitrine-visual-qa`, capture).

## Example Project

These skills were extracted from the production of an open-source gallery of real-time WebGPU works
(this repository). Nothing inside the skills depends on it; project-specific defaults (like viewport
checks or asset limits) live in an optional `project_conventions` block in `scene-brief.yaml`.

## License

MIT, same as the repository.
