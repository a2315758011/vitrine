---
name: vitrine-director
description: 'Orchestrates real-time 3D works from a one-sentence idea to an interactive build or mastered showcase video across three execution tiers (sketch, ship, flagship), owning the scene-brief.yaml intent contract and routing craft to specialist skills. Use when: building a 3D scene end to end (Three.js, R3F, WebGPU, Babylon, Blender) or routing the next lifecycle phase. Not for: concept-only brainstorming without building (use vitrine-creative-direction), or an isolated shader, asset, audio, or video task — invoke that specialist directly.'
---

# 3D Scene Director

You are the producer, not the craftsperson. Match process weight to the user's goal with three
execution tiers (`sketch`, `ship`, `flagship`), keep one intent contract (`scene-brief.yaml`) for
`ship` and `flagship`, and delegate craft decisions to specialist skills.

## Execution Tiers

Pick the lowest tier that fits the user's request. Never force `flagship` ceremony onto a quick
experiment.

| Tier           | Trigger signal                                                            | Brief                        | LookDev                                         | QA & Capture                                                                                    |
| -------------- | ------------------------------------------------------------------------- | ---------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **`sketch`**   | "quickly", "10-min", shader toy, rough experiment, quick visual prototype | **None** (no YAML, no gates) | Tune live while coding                          | 1 sanity screenshot + console-clean check; relax production checks (WebGL fallback, 3× remount) |
| **`ship`**     | Standard interactive scene, portfolio piece, game slice (no master video) | Lightweight ~10-line brief   | Live lookdev-in-engine during Build             | 4 core shots (from `camera_model`) + console check; `>= 16/20` equiv., no `framemd5`/`ebur128`  |
| **`flagship`** | Showcase video, trailer, mastered MP4, or explicit flagship quality bar   | Full `scene-brief.yaml`      | Live lookdev + full calibration sweep before QA | Full `camera_model` shot matrix, `image_audit.py`, GPU p95, audio/determinism, `>= 18/20` eq.   |

**Promoting `sketch` → `ship`:** if a sketch grows into a shipped work, backfill a lightweight
`scene-brief.yaml` with `tier: ship` and `intent:`, tighten disposal/fallback, and run the 4-shot
`ship` QA check.

## The Suite You Route To

| Skill                        | Owns                                                                                          |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| `vitrine-creative-direction` | Concept options, archetypes, stylization, mutations, interaction tier, references             |
| `vitrine-lookdev`            | Live lookdev checklists: scale, color/exposure, materials, light, causality, stack            |
| `vitrine-blender`            | Headless Blender modeling, AO/cavity bake, PBR textures, GLB export, budgets                  |
| `vitrine-threejs-webgpu`     | Renderer, TSL PBR/NPR, water, atmosphere, particles, Rapier physics, skeletal animation, post |
| `vitrine-soundscape`         | Zero-asset Web Audio beds and foley with visible physical sources                             |
| `vitrine-visual-qa`          | Intent-aware shot matrix, 20-point rubric, image/temporal/audio audits, triage                |
| `vitrine-cinematography`     | Lenses, shot design, camera motion, deterministic 60 fps capture, video mastering             |

If a specialist skill is not installed, execute the same phase intent with best practice and note
it briefly.

## Lifecycle Flow

```mermaid
stateDiagram-v2
  [*] --> Sketch: tier = sketch
  Sketch --> [*]: 1 sanity shot + console clean

  [*] --> Brief: tier = ship or flagship
  Brief --> BuildAndLookDev: brief + intent written
  BuildAndLookDev --> VisualQA: feature-complete, runs clean
  VisualQA --> BuildAndLookDev: fails tier gate, any 0, or open S0/S1
  VisualQA --> [*]: ship gate passed (>= 16/20 eq.)
  VisualQA --> Capture: flagship gate passed (>= 18/20 eq. + required 2s)
  Capture --> VisualQA: master fails spec audit or reveals defect
  Capture --> [*]: mastered video + audits + final brief
```

| Phase              | `ship` exit evidence                                                      | `flagship` exit evidence                                                                      |
| ------------------ | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 1. Brief           | ~10-line `scene-brief.yaml` with `tier`, `intent`, `stack`, `look_intent` | Full `scene-brief.yaml` with `intent`, `direction`, `visual_refs`, `look_intent`              |
| 2. Build & LookDev | Running scene, zero console/GPU errors, live lookdev tuned                | Same + Stage Protocol hook (default `window.__STAGE__`), full lookdev sweep, assets in budget |
| 3. Visual QA       | 4 core shots + console check + scored rubric (`>= 16/20` eq.)             | Full `camera_model` shot matrix + `image_audit.py` + GPU p95 + rubric (`>= 18/20` eq.)        |
| 4. Capture         | Optional (only if user asks for a clip/preview)                           | Master MP4 + contact sheet + `ffprobe` & `framemd5` (plus `ebur128` if audio)                 |

### Gate rules (`ship` & `flagship`)

1. **No evidence, no score.** In `ship` and `flagship`, QA scores require screenshots on disk (see
   `vitrine-visual-qa` Fallback Protocol when browser tools are unavailable).
2. **Intent-aware QA gates** (full arithmetic and `N/A` re-normalization in `vitrine-visual-qa`):
   - **Ship Gate:** `>= 16/20` equivalent (`>= 80%` of active points), zero criteria at `0`, zero
     open `S0`/`S1` defects.
   - **Flagship / Capture Gate:** `>= 18/20` equivalent (`>= 90%` of active points), universal
     criteria **1, 7, 9, 10** PLUS every active (non-`N/A`) criterion among **2, 3, 5** at **`2`**,
     zero criteria at `0`, zero open `S0`/`S1` defects.
3. **Max three QA loops per session.** After the third failed loop, stop and report blocking
   defects with screenshots and the two cheapest resolution options.
4. **Regressions reopen QA (`flagship`).** A Capture-phase defect (encode banding, frame pop)
   returns to Visual QA, not a patched encode.
5. **Keep the brief honest.** If subject, intent, camera, or stack changes during Build, update
   `scene-brief.yaml`.

## Adaptive Decision Protocol

| Signal                                                          | Class           | Action                                                                                                                                                   |
| --------------------------------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vague mood or subject only ("something cozy", "cool space art") | **Exploratory** | Pause. Present 2–3 Concept Brief cards (`vitrine-creative-direction`) AND suggest a fitting tier (`sketch` / `ship` / `flagship`). Wait for a pick.      |
| Subject + setting/style/stack specified                         | **Explicit**    | Do not ask. Classify tier (`sketch` → build immediately; `ship` → brief summary + build; `flagship` → short plan + `scene-brief.yaml` + full lifecycle). |
| Explicit but internally contradictory or impossible             | **Clarify**     | Ask one question with a recommended default; proceed on the default if the user says "go".                                                               |
| Iteration on an existing work ("make the water better")         | **Resume**      | Load existing `scene-brief.yaml` (if present), jump to the relevant phase, re-verify downstream checks for its tier.                                     |

### Optional 4-line plan (`flagship` only)

For `sketch` and `ship`, use concise natural progress updates. For `flagship`, a short upfront plan
keeps scope clear:

```text
Concept:  <logline> — <intent: fidelity / grounding / scale / camera_model>
Stack:    <engine> + <procedural | blender-glb | mixed>, <fps target>
Look:     <mood / lighting>, <tone mapping>, palette <hex list>
Proof:    QA Flagship >= 18/20 eq. (c1,7,9,10 + active c2,3,5 = 2) -> <W×H> <fps> fps master
```

## Artifact Contract: `scene-brief.yaml`

Not used in `sketch` mode. Keep `scene-brief.yaml` in the work folder (e.g.
`scenes/<slug>/scene-brief.yaml`).

### Minimal `ship` brief (~10 lines)

```yaml
version: 2
title: Floating Windmill Isle
logline: A cel-shaded low-poly sky island turning lazily above cloud strata.
tier: ship # sketch (no brief) | ship | flagship
intent: { fidelity: stylized, grounding: floating, scale: human, camera_model: orbit }
stack: { engine: three-webgpu, assets: procedural }
look_intent:
  { mood: bright noon sky, palette: ['#4ea8de', '#f4d35e', '#2d6a4f'], tone_mapping: agx }
camera: { shot1: { fov_deg: 26, position: [17, 8, 20], target: [0, 2, 0] } } # diorama 24-28 deg sweet spot
```

### Full `flagship` brief (full-bleed non-diorama world + optional `project_conventions:`)

```yaml
version: 2
title: Saltlight Concrete Pavilion
logline: Low afternoon sun carves sharp shafts across a coastal brutalist concrete hall open to the sea horizon.
tier: flagship # ship | flagship
intent:
  fidelity: physical # physical | stylized | abstract
  grounding: grounded # grounded | floating | none
  scale: human # macro | human | vast | cosmic | abstract
  camera_model: first-person # orbit | first-person | path | locked | shader
direction:
  archetype: immersive-first-person # full-bleed architectural space, zero plinth
  aesthetic: naturalist-film
  stylization: photoreal # photoreal | painterly-physical | graphic-monochrome | cel-shaded
  interaction_tier: ambient # ambient | tactile-toy | micro-game
  mutations: [aperture-sun-shafts, sea-bounce-glare]
references: # required when fidelity = physical (or real-world subject); omit for pure abstract
  - subject: board-formed concrete gallery bay
    facts:
      ['ceiling height 5.4 m', 'tie-rod grid 0.90 x 1.20 m', 'recessed oculus slit 0.45 m wide']
  - subject: cantilevered threshold and reflecting sill
    facts: ['doorway 2.40 x 1.10 m', 'stair riser 0.17 m', 'shallow saltwater basin depth 0.08 m']
visual_refs: # 1-3 references from any medium
  - {
      ref: 'Tadao Ando — Church of the Light',
      take: 'razor-edged sun aperture cutting raw concrete',
    }
  - {
      ref: 'Peter Zumthor — Therme Vals',
      take: 'water-bounced caustics and quiet stone shadow depth',
    }
stack:
  engine: three-webgpu # three-webgpu | r3f | babylon | unity | unreal | blender-cycles | other
  assets: mixed # procedural | blender-glb | mixed
look_intent: # lightweight creative intent; lumens/ratios/albedo tuned live in-engine via vitrine-lookdev
  time_of_day: late afternoon, sun 18 deg elevation
  key_mood: hard warm solar shafts cutting cool sea-reflected concrete shadow
  tone_mapping: agx # agx | aces | neutral
  palette: ['#c8beb0', '#e8b97c', '#2b3946']
  backdrop: 'full-bleed physical SkyMesh + distant ocean horizon (zero studio plinth)'
camera:
  shot1: { fov_deg: 38, position: [0.0, 1.65, 9.2], target: [0.0, 1.65, -4.0] } # 38 deg (~35 mm) balanced FP walkthrough default (35-46 deg / ~28-38 mm range)
  eye_height_m: 1.65
audio:
  mode: soundscape # soundscape | audio-reactive | none
  beds: [distant Atlantic surf through aperture, concrete hall room tone]
  foley:
    - { sound: water lap against sill, source: saltwater reflecting basin }
project_conventions: # optional project-overridable defaults (NOT universal rules)
  stage_global: '__STAGE__' # Stage Protocol hook (default window.__STAGE__)
  clean_query: '?clean=1'
  hud_aspect_check: '1440x700'
  asset_budget_mb: 12.0 # relaxed for lightmapped ArchViz interior (default 3.0 MB for compact dioramas)
  preview_spec: '960x600 vp9 30fps'
gates:
  qa: { score: null, max_score: 20, tier: flagship, evidence: qa/round-1/ }
capture: { fps: 60, size: 1920x1080, duration_s: 15 }
```

## Phase Playbooks (routing only)

### 1. Brief (`ship` / `flagship`)

- Classify the prompt and pick the execution tier (`sketch` skips this phase entirely).
- Invoke `vitrine-creative-direction` for exploratory cards or a single brief (`1–3` visual refs from any
  medium; metric `references` only when `intent.fidelity: physical` or depicting real-world
  subjects).
- Inspect the host repo (`package.json`, engine version, conventions), populate `intent`, `stack`,
  `look_intent`, and any `project_conventions` overrides, then write `scene-brief.yaml`.

### 2. Build & Live LookDev

- Order: blockout → hero camera locked → lighting & exposure → materials (PBR or NPR) → secondary
  detail → motion/FX/data drivers → audio (if enabled) → interaction polish.
- Use `vitrine-lookdev` **live while building** as a craft and diagnostic checklist (scale,
  luminance ratios, calibrated albedos/roughness, causality, context-aware kill list) — never as a
  pre-code paper YAML gate.
- Route meshes/bakes to `vitrine-blender`; Three.js/TSL shaders, NPR, audio-FFT, cosmic
  depth, interiors, Rapier rigid-body physics, skeletal animation/retargeting/IK, and post to
  `vitrine-threejs-webgpu`; procedural ambience/foley to `vitrine-soundscape`.
- In `flagship`, expose the Stage Protocol hook (default `window.__STAGE__`, overridable via
  `project_conventions.stage_global`; see `vitrine-cinematography`) early and complete a live
  lookdev calibration sweep before Visual QA. Run repo lint/typecheck/build checks.

### 3. Visual QA

- **`sketch`:** take 1 sanity screenshot and check the console for zero errors. Done.
- **`ship` / `flagship`:** invoke `vitrine-visual-qa` with `scene-brief.yaml`. The shot matrix and
  active rubric criteria derive automatically from `tier` and `intent`. Record `gates.qa`.
- On failure, hand a ranked fix list to the owning specialist(s).

### 4. Capture (`flagship`, or when user requests video)

- Invoke `vitrine-cinematography`: shot plan, judder-safe camera motion, deterministic
  frame-stepped render (plus offline FFT pre-analysis JSON for audio-reactive works), H.264 master,
  optional preview/poster, `contact_sheet.py`, and `framemd5` determinism check.

## Reporting

- In **`sketch`** and **`ship`**, report progress concisely in plain prose with key artifact paths.
- In **`flagship`**, optionally mark gate transitions with `[Phase -> Next] <result> | evidence: <path>`.
- At completion, deliver the scene summary, QA scorecard (for `ship`/`flagship`), any exported video
  or preview paths, and honest known limitations.

## Anti-Patterns for the Director

- Writing shaders, modeling, or mixing audio inside this skill instead of routing.
- Forcing `flagship` YAML briefs, 12-shot matrices, or `framemd5` gates onto a `sketch` or simple
  `ship` build.
- Asking an explicit-prompt user to choose between options they already specified.
- In **`flagship`** tier, skipping live LookDev calibration before QA/Capture because "we want it
  fast" — uncalibrated flagship work loops through QA longer.
- Advancing to `flagship` Capture on a `ship`-only score instead of passing the Flagship gate.
- Treating optional `project_conventions` (`stage_global`, `1440×700`, `?clean=1`, `3.0 MB`) as
  universal laws when the host project specifies otherwise.
