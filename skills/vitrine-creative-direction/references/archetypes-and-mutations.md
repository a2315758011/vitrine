# Archetypes, Aesthetics, Stylization & Mutations

Detailed ideation seeds for `vitrine-creative-direction`. Seeds widen the creative space across physical,
stylized, abstract, interior, product, and cosmic works; they are starting points, never rigid
boxes.

## Contents

1. Spatial archetypes (8)
2. Visual aesthetics (6) & stylization modes (4)
3. Mutation operators (6) — recipes and risks
4. Exploratory variety prompts (optional)
5. Worked examples across genres
6. Lens quick reference

---

## 1. Spatial Archetypes

Each entry gives scale band, default lens (vertical FOV, full-frame 36 × 24 mm equivalent), focal
hierarchy, signature light, and the main failure mode.

### Floating Diorama

- **Scale band:** 2–40 m of world on a plinth, sky island, or cut volume (`grounding: grounded` on
  plinth or `grounding: floating` for sky islands).
- **Lens:** normal / short-tele 22°–32° vFOV (≈42–60 mm eq.) at 20°–40° elevation; avoids wide
  distortion without flattening depth completely.
- **Focal hierarchy:** hero structure → silhouette/cross-section (strata, underside rock taper, or
  water volume) → edge vegetation/props → sky/backdrop.
- **Signature light:** raking key (10°–35° elevation) for relief; rim or sky bounce separating the
  mass from the backdrop.
- **Failure mode:** unintentional fake cross-sections in photoreal mode, floating props that were
  meant to sit on the plinth, or flat shadowless underside mass.

### Macro Still Life

- **Scale band:** 0.05–1 m. Surface micro-detail, precision tolerances, and contact dominate.
- **Lens:** 22°–28° vFOV (≈48–60 mm eq.) for tabletop still-life framing; **true macro close-up
  studies use 90–105 mm eq. (≈13°–15° vFOV)** with telephoto compression and selective DoF.
- **Focal hierarchy:** contact points & micro-mechanics → material response (brushed metal, glass,
  grain) → one narrative prop.
- **Signature light:** large soft key, crisp specular strip highlights, clean contact occlusion.
- **Failure mode:** razor-sharp un-beveled edges where machined chamfers belong, props hovering
  1 mm off the table, flat uniform roughness on aged surfaces.

### Enclosed Chamber

- **Scale band:** 3–20 m static or orbitable architectural interiors.
- **Lens:** 38°–53° vFOV (≈24–35 mm eq., avoid extreme edge stretch); eye height 1.5–1.7 m for
  human scale, or high corner for cutaway overview.
- **Focal hierarchy:** light aperture (window, skylight, doorway) → lit architectural planes →
  shadowed depth.
- **Signature light:** sun or sky through an aperture with motivated shafts; bounced fill or baked
  GI lifts shadows.
- **Failure mode:** light shafts with no aperture, flat ambient fill, wrong room ergonomics (e.g.
  2 m door under a 6 m ceiling with undersized furniture).

### Vista Window

- **Scale band:** 50 m–orbital/cosmic (`scale: vast` or `cosmic`).
- **Lens:** 25°–45° vFOV (≈30–55 mm eq.); horizon or planetary limb on a third.
- **Focal hierarchy:** near scale cue (foreground anchor on planetary vistas, OR structural truss /
  orbital limb curvature in space) → mid-ground subject → atmospheric or deep-space depth planes.
- **Signature light:** sky dome + aerial perspective on planets; razor-crisp hard solar key +
  earthshine/albedo bounce against true `#000000` vacuum in space.
- **Failure mode:** missing scale cues, uniform gray fog instead of sky-tinted haze, depth precision
  z-fighting at km+ distances (use reversed/log depth or floating origin).

### Procession Passage

- **Scale band:** linear 10–200 m (`camera_model: path` or `first-person`).
- **Lens:** 35°–50° vFOV (≈26–38 mm eq.); one-point or two-point perspective on or offset from path
  axis.
- **Focal hierarchy:** goal at vanishing point → rhythmic repeating elements → surface underfoot.
- **Signature light:** alternating pools of light and shadow pulling the eye forward.
- **Failure mode:** identical mechanical repeats where organic variation belongs, corridor going
  nowhere.

### Specimen in Void

- **Scale band:** any single hero object (luxury watch, industrial product, botanical study, weapon,
  spacecraft module).
- **Lens:** normal / short-tele 22°–30° vFOV (≈45–60 mm eq.), or telephoto 14°–18° vFOV
  (≈75–100 mm eq.) for compressed product silhouettes.
- **Focal hierarchy:** silhouette → material brilliance (anisotropy, iridescence, sapphire optics,
  exploded mechanics) → one macro detail reward.
- **Signature light:** controlled studio strip softboxes (key 45°, subtle fill, crisp rim) over a
  radial backdrop or intentional high-contrast dark-void studio.
- **Failure mode:** accidental unlit `#000000` canvas on non-dark-studio work, fast turntable spin,
  missing ground contact shadow when the specimen rests on a surface.

### Kinetic / Data Sculpture

- **Scale band:** `scale: abstract` or `human` (`fidelity: abstract | stylized`, `grounding: none |
  floating | grounded`, `camera_model: orbit | path | locked | shader`).
- **Lens:** 26°–45° vFOV depending on whether the form reads as intimate artifact or monumental
  installation.
- **Focal hierarchy:** primary silhouette / generative field → signal-driven deformation or particle
  flow (audio FFT bands, harmonic oscillators, physics attractors) → negative space framing.
- **Signature light:** crisp rim/edge separation, emissive accents tied directly to signal energy,
  controlled bloom (`1–4%` energy-conserving or tuned post-exposure).
- **Failure mode:** noisy chaotic motion decoupled from the driving signal, blown-out bloom washing
  every shape into white mush, non-deterministic real-time audio breaking video capture (pre-bake
  offline FFT JSON for deterministic `stepFrame` mastering).

### Immersive First-Person

- **Scale band:** `scale: human` (`camera_model: first-person`, `grounding: grounded`) — walkable
  ArchViz interiors, brutalist museums, galleries, or playable exploration spaces.
- **Lens:** 35°–46° vFOV (≈28–38 mm eq., with **38° / ≈35 mm** as the balanced interior walkthrough
  default) at true human eye height **`1.55–1.70 m`** (default `1.65 m`), horizontal horizon with
  zero unmotivated roll.
- **Focal hierarchy:** architectural threshold & doorway sightlines → natural/practical light pools
  → tactile wall/floor materials at arm's reach.
- **Signature light:** baked indirect GI (`lightMap` on UV2) + `LightProbe` / localized IBL + crisp
  direct aperture light so shadowed alcoves feel genuinely bounce-lit.
- **Failure mode:** clipping through walls/furniture, camera height at floor or ceiling level, flat
  unbaked ambient gray shadows, or forcing exterior 360° orbit shots onto an interior box.

---

## 2. Visual Aesthetics & Stylization Modes

### Lighting & tone aesthetics

| Aesthetic          | Tone mapping & exposure                | Palette rule                                      | Luminance ratio (lit:shadow) | Watch out for                                        |
| ------------------ | -------------------------------------- | ------------------------------------------------- | ---------------------------- | ---------------------------------------------------- |
| Naturalist Film    | AgX, EV calibrated to sky/hero         | 1 dominant hue family + complementary accent      | 4:1 to 8:1                   | Unintended neon saturation, crushed shadow detail    |
| Museum Studio      | AgX or Neutral, clean backdrop         | Controlled studio backdrop; color from hero only  | 3:1 to 4:1 (or high-key/low) | Unintended colored fills tinting a neutral product   |
| Nocturne Practical | AgX, EV −1 to −2 stops, controlled toe | Warm practicals vs cool sky/space; ≤ 3 light hues | 8:1 to 16:1                  | Uniform blue ambient everywhere, unintentional voids |
| Atmospheric Tonal  | AgX or ACES, gentle contrast           | 2–3 values per hue; depth via value, not hue      | 2:1 to 4:1 (haze fills)      | Fog without a light source to scatter                |
| Miniature Realism  | AgX, slightly brighter EV              | True material colors; selective DoF scale cues    | 3:1 to 6:1                   | Uniform plastic roughness 0.5                        |
| **Vivid Stylized** | AgX or Neutral, clean highlight roll   | Deliberate bold palette; hue-shifted warm/cool sh | 2.5:1 to 6:1 (stepped/clean) | Muddy gray shadows (shift shadow hue cool/warm)      |

### Stylization axis (orthogonal to aesthetic)

Stylization shapes _how surfaces and light render_ while keeping **internal proportion, silhouette
clarity, and causal logic** coherent:

| Mode               | Surface & shading strategy                                                               | Coherence guardrails                                                 |
| ------------------ | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Photoreal          | Calibrated PBR maps, intentional roughness (weathered OR pristine luxury), optical media | Material physics matches subject age, medium, and scale              |
| Painterly-Physical | Broad directional stroke normals, pigment-shifted shadows, soft specular                 | Clear light direction, readable contact/mass, intentional brushwork  |
| Graphic Monochrome | Woodblock/ink/charcoal value bands, hatched or stippled midtones, paper grain            | Every shadow follows the key; depth reads cleanly via value contrast |
| Cel-Shaded Tactile | 2–3 stepped diffuse bands, hue-shifted shadows, crisp hull/edge outlines, optional grain | Silhouettes read at thumbnail scale; shadows & motion stay grounded  |

---

## 3. Mutation Operators — Recipes & Risks

Optional creative tools to make exploratory directions distinct or break a stale composition:

- **Scale Inversion:** frame the vast tiny or the tiny vast (storm in a cloche; crumb mesa). Keep
  micro-detail true to the _depicted_ scale; watch out for contradictory DoF cues.
- **Material Mismatch:** keep form, swap material class (folded-copper forest, frosted-glass falls).
  Make the replacement material obey its own surface physics completely.
- **Frozen Time:** suspend a fast physical instant (splash crown, collapsing brick) with one subtle
  living cue (drifting dust, lone bird) proving time is stopped rather than the app crashed.
- **Inverted Perspective:** place the camera inside or beneath the subject (under ice, inside a
  watch movement or Fresnel optic). Render the intervening medium and maintain orientation cues.
- **Single Practical Light:** one motivated in-frame source lights everything; lift shadows via real
  bounce or rim rather than flat fill.
- **Negative Space:** dedicate 60–80% of the frame to designed emptiness (haze, snow, deep space,
  still water) with an immaculate focal subject on a third.

---

## 4. Exploratory Variety Prompts (Optional)

When presenting **2–3 exploratory Concept Brief cards** for an open-ended prompt, use these
optional prompts so the user gets real creative range rather than three clones of one template:

| Prompt               | Example                                                                           |
| -------------------- | --------------------------------------------------------------------------------- |
| Archetype fusion     | Specimen in Void whose glass lens contains a Vista Window storm                   |
| Aesthetic/tier twist | Museum Studio crispness on a Kinetic / Data Sculpture; Frozen Time in Ambient     |
| Vantage variety      | Mix eye-level (`0°–8°`), first-person (`1.65 m`), wide lens (`>= 35°`), or locked |
| Stylization range    | Pair a Photoreal option with a Cel-Shaded Tactile or Painterly-Physical option    |

Never force a weird mutation when the user explicitly asked for a clean, classic archetype.

---

## 5. Worked Examples Across Genres

### Example 1 — Exploratory spark: "something with a lighthouse"

- **A — "Keeper's Watch"** (`ship` / `flagship`): Floating Diorama × Nocturne Practical × Photoreal
  × Ambient. Cutaway spiral stairs lit by a single rotating lantern.
- **B — "Lens Interior"** `[Matrix-Breaker: Macro + Vista fusion]`: Macro Still Life + Vista Window
  × Atmospheric Tonal × Photoreal. Camera inside the glass Fresnel optic; storm surf refracts across
  brass prisms (locked-off `38°` vFOV).
- **C — "Skyward Beacon"**: Floating Diorama × **Vivid Stylized** × **Cel-Shaded Tactile** × Tactile
  Toy. Low-poly sky-isle lighthouse with stepped ink outlines, warm-gold/cobalt shadows, and
  interactive wind-vane sail.

### Example 2 — Non-diorama explicit intents

- **Audio-reactive sculpture (`sketch` or `ship`):** Kinetic / Data Sculpture × Nocturne Practical ×
  Photoreal/Abstract (`fidelity: abstract, grounding: none, scale: abstract, camera_model: orbit`).
  200k GPU compute ribbons driven by sub/mid/high FFT energy bands (offline pre-analyzed JSON if
  captured).
- **Brutalist gallery walkthrough (`ship` or `flagship`):** Immersive First-Person × Atmospheric
  Tonal × Photoreal (`fidelity: physical, grounding: grounded, scale: human, camera_model:
  first-person`). Baked UV2 lightmaps, `1.65 m` eye height, board-formed concrete shafts through
  clerestory slots.

---

## 6. Lens Quick Reference (full-frame 36 × 24 mm)

Vertical FOV = `2 · atan(12 / focal_mm)`.

| Focal length | Vertical FOV | Classification      | Typical use                                             |
| ------------ | ------------ | ------------------- | ------------------------------------------------------- |
| 24 mm        | ~53.1°       | Wide                | First-person interiors, procession (watch edge stretch) |
| 35 mm        | ~37.8°       | Natural wide        | Eye-level documentary, full-bleed environments          |
| 50 mm        | ~27.0°       | Normal              | Human-eye framing, chambers, tabletop still life        |
| 55–60 mm     | ~22.6°–24.6° | Normal / short-tele | Diorama hero, compressed tabletop still life            |
| 85 mm        | ~16.1°       | Telephoto           | Product/specimen isolation, portrait compression        |
| 90–105 mm    | ~13.0°–15.2° | Macro telephoto     | Luxury watch / macro detail studies                     |
| 135 mm       | ~10.2°       | Long telephoto      | Strong compression, distant vista / orbital slices      |

Three.js `PerspectiveCamera.fov`, R3F, Unity, and default Babylon.js use vertical FOV (Babylon in
radians). Unreal uses horizontal FOV — convert via `hFOV = 2 · atan(tan(vFOV / 2) · aspect)`.
