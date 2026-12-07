# Flagship Bar Rubric (20 points, Intent-Consistent)

Ten criteria × `0 / 1 / 2` (or documented `N/A` when the brief's `intent` makes a physical axis
inapplicable). Score every active criterion against evidence files on disk. A score with no cited
evidence counts as `0`.

## Contents

1. Scoring rules & exact `N/A` re-normalization
2. The ten criteria
3. Calibration anchors
4. Scorecard template

---

## 1. Scoring Rules & `N/A` Arithmetic

- **0 — Fails:** a defect visible in hero shots/reachable views or a skipped requirement.
- **1 — Acceptable:** solid at hero distance, no `S0`/`S1` blocker, minor gaps remain under close
  or senior inspection.
- **2 — Flagship:** holds up across every reachable view, close-ups, and automated audits — fully
  consistent with the declared `intent`.
- Score the worst evidence inside user-reachable camera bounds (defects visible _only_ from debug
  angles outside the user camera clamp cap at `S2`/`S3` and do not force `0` unless severe).
- Re-score every criterion fresh each round; never carry scores forward from memory.

### Exact `N/A` Re-Normalization

Only criteria **2 (Scale)**, **3 (Contact & Grounding)**, and **5 (Material / Surface)** may be
marked `N/A`, and only when justified by `scene-brief.yaml → intent`:

- `max_score = 2 × (count of active criteria)` (e.g. `20` for 10 active, `18` for 9, `16` for 8).
- `pct = earned / max_score` (`normalized_20 = pct × 20`).
- **Ship Gate:** `pct >= 80%` (`normalized_20 >= 16.0` — i.e. `>= 16/20`, `>= 15/18`, `>= 13/16`),
  zero active criteria at `0`, zero open `S0`/`S1` defects.
- **Flagship / Capture Gate:** `pct >= 90%` (`normalized_20 >= 18.0` — i.e. `>= 18/20`, `>= 17/18`,
  `>= 15/16`), **universal criteria `c1, c7, c9, c10` each at `2` PLUS every active (non-`N/A`)
  criterion among `c2, c3, c5` at `2`**, zero active criteria at `0`, zero open `S0`/`S1` defects.

---

## 2. The Ten Criteria

### 1. Composition & Silhouette _(Flagship universal = 2)_

| Score | Descriptor                                                                                          |
| ----- | --------------------------------------------------------------------------------------------------- |
| 0     | No focal point; hero merges into background; cluttered or accidentally centered                     |
| 1     | Hero identifiable; decent layout, but silhouette weakens at thumbnail scale                         |
| 2     | Unmistakable focal hierarchy, deliberate framing, silhouette reads cleanly in grayscale at 10% size |

Evidence: `M1`, `M3`, 192 px grayscale thumbnail of `M3`.

### 2. Scale & Proportion _(Flagship = 2 when active; `N/A` if `scale: abstract`)_

Scores internal consistency with `intent.fidelity` and `intent.scale`:

| Score | Descriptor                                                                                                                                  |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Toy-like or contradictory proportions; real-world doors/stairs/props violate metrics, OR stylized proportions clash inconsistently          |
| 1     | Coherent overall; minor scale drift on secondary elements or texel density jumps                                                            |
| 2     | `physical`: matches recorded meters & motion speed. `stylized`: declared stylized proportions hold uniformly across every asset & animation |
| N/A   | `intent.scale: abstract` (non-representational form with no physical scale reference — state `intent.scale: abstract` in scorecard)         |

Evidence: `M3`, close-ups (`M9–M11` or detail views); cross-check `scene-brief.yaml`.

### 3. Contact & Grounding _(Flagship = 2 when active; `N/A` only for `grounding: none` or pure mid-air `floating` without surface-seated props)_

| Score | Descriptor                                                                                                                                                                                                                                |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Visible floating, clipping, or detached shadows in hero views (`M1–M3`) or reachable camera bounds when `grounding: grounded`                                                                                                             |
| 1     | Grounded in hero views; a minor contact gap (e.g. ~2 cm float visible only at grazing `M7` or macro) or weak contact occlusion                                                                                                            |
| 2     | Props seated with contact occlusion; natural rocks/roots embedded `10–30%`; liquids show meniscus/wetting; holds at grazing and macro views                                                                                               |
| N/A   | `intent.grounding: none` (orbital station, abstract sculpture) or pure floating volume (`grounding: floating` with no surface-seated props; if props rest on a floating island, keep active and score contact against the island surface) |

Evidence: `M7` (when applicable), `M9–M11` / interior floor seams; `check_grounding.py` if Blender used.

### 4. Geometry / Form Integrity

| Score | Descriptor                                                                                                                             |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Holes, missing back faces, inverted normals, or exposed unintended world cutoffs visible within user-reachable views                   |
| 1     | Watertight in reachable views; minor unintentional faceting, missing bevels on photoreal edges, or underside flaw on debug camera      |
| 2     | Watertight and finished across every reachable view and close-up; deliberate bevels (or clean intentional low-poly facets); no z-fight |

Evidence: reachable orbit / interior / path views + close-ups.

### 5. Material & Surface Craft _(Flagship = 2 when active)_

Scores authenticity to **declared `intent.fidelity` and subject** — never penalize luxury products
for being clean or cel-shaded scenes for stepped shading:

| Score | Descriptor                                                                                                                                                                                                                                                                                                              |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Unintentional uniform plastic roughness, broken color-space/black metals, obvious grid tiling, or broken muddy NPR ramps/outlines                                                                                                                                                                                       |
| 1     | Calibrated base color and basic surface response, but lacks depth or craft consistency at close-up range                                                                                                                                                                                                                |
| 2     | **Lived-in `physical`:** layered roughness breakup & physics-driven weathering. **Luxury/cleanroom/ArchViz `physical`:** pristine chamfers, anisotropy/coatings, optical clarity. **`stylized`:** cohesive toon ramps, hue-shifted shadows, crisp outlines/brushwork. **`abstract`:** deliberate shader/particle finish |
| N/A   | Pure wireframe/point-cloud data study with no surface material (rare; justify explicitly)                                                                                                                                                                                                                               |

**Water & refractive media gate (`flagship`, when hero open water or cutaway basins are present):**
`c5 = 2` requires true screen-space refraction (`viewportSharedTexture`) with real per-pixel depth
Beer–Lambert absorption (not a flat alpha-blended tint film), physical `F0 ≈ 0.02` Fresnel (clear
steep-angle transparency without overhead milkiness), contour-accurate shoreline/rock/piling contact,
ultra-clear cutaway side walls (`opacity ~0.08–0.15` with animated meniscus, never bright acrylic),
and sharp Voronoi `F2 − F1` caustics under directional light. Any of those missing caps `c5 <= 1`.

Evidence: `M3`, close-ups (`M9–M10`).

### 6. Light & Shadow Design

| Score | Descriptor                                                                                                                                 |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 0     | Flat `~1:1` light, unmotivated light pools, or unoccluded sky beams in hero views                                                          |
| 1     | Clear key and plausible fill/bounce; minor separation or secondary-angle shadow weakness                                                   |
| 2     | Motivated lights (or baked lightmaps/probes in interiors, hard solar + earthshine in space, or clean NPR key/rim) with deliberate contrast |

Evidence: `M3`, alternate orbit / interior / path views.

### 7. Color & Exposure _(Flagship universal = 2)_

| Score | Descriptor                                                                                                                                                                                                                              |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Accidental `#000000` void (outside exempt intents), double gamma, clipping `> 0.5%`, un-dithered gradient banding, coarse linear-dither grain, or blown shadow-glow bloom                                                               |
| 1     | Correct linear/filmic pipeline; minor exposure imbalance or banding appearing only in test encode                                                                                                                                       |
| 2     | Calibrated tone mapping, cohesive palette, controlled bloom, post-output TPDF `±1 LSB` dither on gradients; `image_audit.py` passes (use `--allow-black-backdrop` when `intent.scale: cosmic` or intentional dark-void studio lighting) |

Evidence: `M3`, `image_audit.py` report on `M3` (and encoded frame in `flagship` Capture).

### 8. Causality, Motion & Sound

| Score | Descriptor                                                                                                                                                                                             |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0     | Uncaused FX or sounds, conflicting wind, rain under shelter, arcade beeps, audible loop/clicks, uncoupled random jitter in audio-reactive work, or severe temporal flicker (`> 0.25%` in `flagship`)   |
| 1     | Mostly causal (physical or signal-driven); minor timing/density polish or small audio mix imbalance                                                                                                    |
| 2     | Coherent physical drivers (shared wind, visible emitters) OR legible signal-to-form coupling (smoothed FFT bands); `M12` temporal audit passes (`<= 0.25%` flicker); `ebur128` passes when audio ships |

Evidence: `M12` temporal audit + `flicker.png` (`flagship`), audio `ebur128` + causality map (when audio enabled).

### 9. Camera & Framing _(Flagship universal = 2)_

| Score | Descriptor                                                                                                                                   |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Hero cropped or obscured by HUD (`M1` or configured wide/short `M2`), wrong distorting lens, camera clips walls/voids, or wrong eye height   |
| 1     | Clean at `1920×1080` but cramped at wide/short aspect, or merely serviceable vantage                                                         |
| 2     | Comfortable HUD-free margins across active viewports; lens & height suit `camera_model` (`1.65 m` first-person, clean clamps for orbit/path) |

Evidence: `M1`, `M2` (when configured), `M3`, camera-limit / walkthrough captures.

### 10. Technical Health _(Flagship universal = 2)_

| Score | Descriptor                                                                                                                                                                                                                         |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Any console/GPU error, silent WebGL fallback on WebGPU target, memory leak on remount, asset budget overflow, unplayable interactive collapse (`ship`), or `flagship` GPU p95 `> 1.5×` budget (`S1`; `> 2×` budget = `S0` Blocker) |
| 1     | Clean logs and disposal; `ship` runs smoothly with minor frame dips, OR `flagship` GPU p95 is between `1×` and `1.5×` budget (or passes at DPR 1 but exceeds `1×` budget at device DPR; `S2`, blocks Flagship)                     |
| 2     | Zero errors; assets within brief budget; `ship`: smooth interactive FPS (no `trackTimestamp` p95 required); `flagship`: `trackTimestamp` GPU p95 `<= 1×` budget, disposal clean, `framemd5` deterministic (incl. offline FFT)      |

Evidence: console/GPU logs; in `ship`: interactive FPS check; in `flagship`: GPU timestamp p95 log, remount telemetry, `check_glb_budget.py`, `framemd5`.

---

## 3. Calibration Anchors

| Situation                                                                           | Ruling                                                                                   |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Single 2 cm float of a prop visible _only_ at grazing `M7` (`grounding: grounded`)  | Criterion 3 = **`1`**, `S2` (blocks Flagship)                                            |
| Same 2 cm float visible in hero shot `M1` (`grounding: grounded`)                   | Criterion 3 = **`0`**, `S1` (blocks Ship & Flagship)                                     |
| Orbital space station against `#000000` vacuum (`intent.scale: cosmic`)             | Criterion 7 = **`2`** (exempt via `--allow-black-backdrop`; not a defect)                |
| Luxury watch with zero dirt/wear, crisp brushed bevels & sapphire dispersion        | Criterion 5 = **`2`** (pristine finish matches subject)                                  |
| Cel-shaded low-poly floating island with consistent chunky proportions & crisp inks | Criterion 2 = **`2`**, Criterion 5 = **`2`** (`stylized` intent honored)                 |
| Audio-reactive abstract sculpture (`scale: abstract`, `grounding: none`)            | `c2 = N/A`, `c3 = N/A` (`max_score = 16`; Flagship needs `>= 15/16` + `c1,5,7,9,10 = 2`) |
| Gradient banding failing `image_audit.py` in test encode only                       | Criterion 7 = **`1`**, `S2` (blocks Flagship & Capture; Ship passes if no S1)            |
| Missing back faces inside reachable user orbit or walkable interior                 | Criterion 4 = **`0`**, `S1` (blocks Ship & Flagship)                                     |
| Minor underside gap visible _only_ at debug angle outside orbit clamp               | Criterion 4 = **`1`**, `S2` (never `S1`)                                                 |
| Silent WebGL fallback on a WebGPU-targeted scene                                    | Criterion 10 = **`0`**, `S0`                                                             |

---

## 4. Scorecard Template

```markdown
Intent: fidelity=<physical|stylized|abstract> | grounding=<grounded|floating|none> | scale=<macro|human|vast|cosmic|abstract> | camera_model=<orbit|first-person|path|locked|shader>

| #   | Criterion                 | Score | Evidence                        | Justification (one line) |
| --- | ------------------------- | ----- | ------------------------------- | ------------------------ |
| 1*  | Composition & Silhouette  |       | M1, M3, M3-thumb.png            |                          |
| 2†  | Scale & Proportion        |       | M3, close-up / or N/A (intent)  |                          |
| 3†  | Contact & Grounding       |       | M7, M9-M11 / or N/A (intent)    |                          |
| 4   | Geometry / Form Integrity |       | reachable views + close-ups     |                          |
| 5†  | Material & Surface Craft  |       | M3, close-ups                   |                          |
| 6   | Light & Shadow Design     |       | M3, alternate views             |                          |
| 7*  | Color & Exposure          |       | M3, image-audit.json            |                          |
| 8   | Causality, Motion & Sound |       | temporal/, flicker.png, audio   |                          |
| 9*  | Camera & Framing          |       | M1, M2, M3                      |                          |
| 10* | Technical Health          |       | console/gpu-p95, budget, md5    |                          |
|     | **Total**                 | /Max  | * universal=2; † =2 when active | SHIP / FLAGSHIP / FAIL   |
```
