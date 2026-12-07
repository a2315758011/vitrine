---
name: vitrine-lookdev
description: 'Engine-agnostic look-development and live calibration checklists for real-time and offline 3D — metric scale and grounding, linear color and AgX/ACES exposure, PBR material and light calibration, physical and data-driven causality, a context-aware anti-pattern kill list, and a six-engine stack matrix (Three.js WebGPU, R3F, Babylon.js, Unity, Unreal, Blender). Use when: tuning a live scene look, diagnosing why it reads fake, plastic, floaty, or flat, calibrating lights/materials, or translating looks across engines. Not for: writing Three.js/TSL shader or renderer code (use vitrine-threejs-webgpu), post-build shot-matrix QA (use vitrine-visual-qa), Blender export, audio, or video capture.'
---

# 3D LookDev & Realism

Realism — and believable stylization — is not detail count; it is internal consistency. Make scale,
light, material, and motion agree with the scene's declared `intent`, then subtract everything that
does not earn its place.

**Use this skill live while building and in QA**, not as a pre-code paper gate. Put only lightweight
`look_intent` in `scene-brief.yaml`, then dial lumens, luminance ratios, albedos, and roughness
directly against live rendered pixels.

## Live LookDev Workflow

Work in this order while building in-engine; fixing steps out of order wastes iterations.

```mermaid
flowchart TD
  A["1. Scale & Grounding (per intent)"] --> B["2. Camera: lens + hero framing"]
  B --> C["3. Color pipeline: linear, tone mapper, EV"]
  C --> D["4. Light ratios: key/fill/rim/practicals"]
  D --> E["5. Materials: albedo, roughness/finish, shading"]
  E --> F["6. Atmosphere / Backdrop: sky, haze, dither"]
  F --> G["7. Motion & FX: physical or data causality"]
  G --> H["8. Context-aware kill-list sweep + subtraction"]
  H --> I{"Holds up in live viewport & macros?"}
  I -- no --> A
  I -- yes --> J["Ready for Visual QA"]
```

1. **Scale & grounding (scoped to `intent`).** When `intent.fidelity: physical`, model in meters
   with reference dimensions; when `intent.grounding: grounded`, fix floating/clipping first. For
   `abstract` or `floating` works, enforce consistent internal proportions and clean silhouette mass.
2. **Camera.** Lock lens and hero framing early (`24°–30°` vFOV for dioramas/specimens, `27°–53°`
   for human environments/first-person, `<= 20°` for telephoto/macro studies).
3. **Color pipeline.** Linear workflow, correct texture color spaces (`sRGB` for color, linear for
   data), single filmic tone mapper (`AgX` default; `ACES` for punch; `Neutral` for faithful color),
   and exposure calibrated in EV through the real output transform.
4. **Light plan.** Name dominant lights in code/inspector and dial luminance ratios before tweaking
   surface details (`3:1–8:1` daylight, `8:1–16:1` nocturne, or deliberate stepped contrast for NPR).
   One key wins.
5. **Materials.** Calibrate diffuse albedo and dielectric F0 (`0.02–0.05`) to plausible ranges. For
   lived-in worlds, layer macro/meso/micro roughness breakup and physics-driven weathering; for
   **luxury products, optics, or clean minimalist ArchViz**, prioritize immaculate chamfers,
   anisotropic brushing, thin-film coatings, and specular precision instead of forced grime.
6. **Atmosphere & backdrop.** Use a designed ambient gradient (never an accidental `#000000`
   clearColor) with post-output TPDF `±1 LSB` dither — **except** when `intent.scale: cosmic` (deep
   space) or intentional high-contrast dark-void studio lighting calls for true black.
7. **Motion & FX.** Every dynamic element has either a **visible physical cause** (wind, gravity,
   aperture, emitter) or, for abstract/reactive works, a **legible signal/data cause** (FFT bands,
   attractors).
8. **Kill-list sweep & restraint.** Sweep `references/anti-pattern-kill-list.md` filtered by
   `intent`, then subtract the weakest 10–20% of noise.

## Brief vs. Live Calibration Split

Keep `scene-brief.yaml` lightweight — declare creative `look_intent:` up front and use the
numerical targets below as **live Build & QA checklists**, not pre-code paperwork:

```yaml
look_intent:
  time_of_day: blue hour, sun -4 deg # or: studio softbox | deep space | noon cel-sky
  key_mood: cool skylight against one warm amber ferry lantern
  tone_mapping: agx # agx | aces | neutral
  palette: ['#1d2a3a', '#d9a35b', '#6f8a8f']
  backdrop: "radial '#1b2533' -> '#0a0e14', post-output TPDF +-1 LSB dither"
```

### Live Build & QA Calibration Checklist (physical / flagship tuning)

- [ ] **Scale & contact (`physical` / `grounded`):** hero dimensions verified in meters; props
      seated with contact AO; natural rocks/roots embedded `10–30%`.
- [ ] **Color & exposure:** sRGB albedo vs linear data maps; single tone mapper + OETF; 18% gray
      card / hero exposure balanced; post-output display-space TPDF `±1 LSB` dither on gradients.
- [ ] **Lights & ratios:** practicals use plausible lumens/candela or consistent relative scale with
      inverse-square falloff; measured `(lit : shadow)` luminance ratio on mid-gray matches aesthetic
      (`3:1–8:1` day, `8:1–16:1` night).
- [ ] **Materials:** linear diffuse albedo in measured range (`~0.02–0.90`, typical `0.05–0.50`,
      distinct from dielectric `F0 ≈ 0.04`); roughness breakup or precision product finish holds at
      macro range.
- [ ] **Causality & kill-list sweep:** zero unmotivated hits in `references/anti-pattern-kill-list.md`
      under the declared `intent`.

## Core Principles

- **Meters are law (for real-world subjects).** 1 unit = 1 m across modeling, fog, light falloff,
  eye height (`1.65 m`), and audio distances.
- **Contact sells mass (for grounded subjects).** Contact occlusion and seating; wetting bands at
  waterlines; zero gaps at macro range.
- **Linear in, filmic out.** Linear HDR lighting; one tone-mapping/output pass; TPDF `±1 LSB`
  dither strictly after display encoding.
- **Diffuse albedo ≠ F0.** Keep base color physically bounded; dielectric specular `F0` (`0.02–0.05`)
  is separate.
- **Surface craft matches subject.** Aged worlds need layered roughness breakup and weathering;
  luxury watches, optics, and cleanroom/minimalist interiors need pristine micro-finish and bevels.
- **Light ratios over light counts.** Deliberate contrast ratios beat ten competing fill lights.
- **Every effect has a cause.** Physical causes for worlds; clear signal-to-form coupling for
  audio-reactive and generative sculptures.
- **Restraint is a feature.** Prefer energy-conserving bloom (`1–4%` mix) and cutting the weakest
  10–20% of noise.

## When to Read Which Reference

| Situation                                                                                  | Read                                    |
| ------------------------------------------------------------------------------------------ | --------------------------------------- |
| Proportions feel off, props float or clip, architecture looks toy-like, pasted water edges | `references/scale-and-grounding.md`     |
| Washed out, crushed, banded, shifted color; AgX vs ACES; EV & practical lamp lumens/nits   | `references/color-and-exposure.md`      |
| Plastic sheen, double-darkened mud, special PBR (F0/IOR/SSS/clearcoat/sheen), light ratios | `references/material-and-light.md`      |
| Gratuitous FX, floaty motion, data-driven causality, ripples, foliage mips, readability    | `references/causality-and-restraint.md` |
| Context-aware diagnosis of fake symptoms with default QA severities (`S0–S3`)              | `references/anti-pattern-kill-list.md`  |
| Translating settings across Three.js WebGPU, R3F, Babylon.js, Unity, Unreal, Blender       | `references/stack-matrix.md`            |

## Rapid Diagnosis Table

| Viewer says…           | First suspect                            | Check                                                                    |
| ---------------------- | ---------------------------------------- | ------------------------------------------------------------------------ |
| "Looks like a toy"     | Scale, lens, or unintended shallow DoF   | Metric refs; FOV too wide; bokeh strength vs scale                       |
| "Looks plastic"        | Uniform roughness or over-strong normals | Roughness map variance; normal intensity; F0 / Fresnel                   |
| "Things float"         | Missing contact AO or shadow peter-pan   | Bottom bbox vs support; contact occlusion; shadow bias (when `grounded`) |
| "Flat / boring light"  | Luminance ratio near 1:1                 | Lit-side vs shadow-side luminance on mid-gray                            |
| "Washed out"           | Double gamma or wrong texture colorSpace | sRGB vs linear tags; single output transform                             |
| "Too dark / banded"    | Crushed toe or linear-space dither       | Histogram; backdrop (unless cosmic/dark-void); post-output TPDF dither   |
| "Cheap glow"           | Low-threshold or oversized bloom         | Energy-conserving `1–4%` bloom mix or post-exposure knee                 |
| "Shimmering in motion" | Specular aliasing or mip alpha erosion   | Toksvig/variance roughness AA; coverage-preserving mips                  |

## Hand-offs

- Receive `intent` and `look_intent` from `vitrine-creative-direction` / `vitrine-director`.
- Implement Three.js WebGPU + TSL shaders (PBR, NPR, product, audio-FFT, cosmic, interior) via
  `vitrine-threejs-webgpu` (or other engines via `references/stack-matrix.md`); sculpt/bake assets
  via `vitrine-blender`.
- Verify live screenshots and intent-aware rubric scores via `vitrine-visual-qa`.
