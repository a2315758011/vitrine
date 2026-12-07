# Causality & Restraint

Every motion, particle, decal, light change, and sound must have a visible physical cause; then
subtract whatever still does not earn its place.

## Contents

1. The causality test
2. Motion: speed, period, and weight
3. Particles: emitter, forces, occlusion, lifetime
4. Light effects: beams, flicker, glints
5. Surface events: ripples, decals, wetness
6. Sound causality
7. Disciplined subtraction
8. Viewport and mobile readability
9. Alpha-tested foliage and mipmap erosion

---

## 1. The Causality Test

For each dynamic element, answer three questions. If any answer is "nothing," cut or fix it.

| Question              | Good example                                          |
| --------------------- | ----------------------------------------------------- |
| What causes it?       | Steam rises from the kettle spout because water boils |
| What forces shape it? | Thermal buoyancy up, 1 m/s breeze drift, diffusion    |
| What does it affect?  | Condensation on nearby glass; warm backlight scatter  |

**Shared drivers:** feed one global wind vector and gust function into every wind-driven system
(trees, grass, flags, smoke, rain slant, water chop). Grass bending east while smoke drifts west is
an instant tell.

### Data-Driven & Signal Causality (abstract / audio-reactive / kinetic works)

When `intent.fidelity: abstract` or `audio.mode: audio-reactive`, causality is **signal-to-form
coupling** rather than literal physical emitters. Apply the same three questions to the signal:

| Question             | Good example                                                                        |
| -------------------- | ----------------------------------------------------------------------------------- |
| What drives it?      | Sub-bass (`20–90 Hz`), mid (`250–2000 Hz`), and high (`4–12 kHz`) FFT energy bands  |
| How is it shaped?    | Asymmetric attack/release smoothing (fast `20 ms` attack, `180 ms` decay) — no buzz |
| What does it affect? | Bass swells core mass; mids twist curl-noise flow; high transients spark rim glints |

For deterministic `flagship` video capture (`stepFrame(dt)`), never sample live real-time microphone
or `AnalyserNode` output during recording — pre-analyze the audio track offline into a frame-indexed
FFT JSON curve (`vitrine-threejs-webgpu` → `references/specialized-worlds-and-products.md`) so two
renders remain byte-identical (`framemd5`).

## 2. Motion: Speed, Period, and Weight

| Subject         | Real-world behavior                                                           |
| --------------- | ----------------------------------------------------------------------------- |
| Large tree sway | Period `2–6 s`; branch tips flex while trunk stays stiff; gusts travel across |
| Grass / reeds   | Period `0.5–2 s`; traveling wave fronts follow gusts                          |
| Flags / cloth   | `2–6 Hz` flutter at trailing edge, scaled by wind speed                       |
| Water waves     | Long gravity swells seconds apart; tiny capillary ripples fast and short      |
| Hanging lantern | Pendulum `T = 2π√(L/g)`: a `0.5 m` cord swings at `≈ 1.42 s`                  |
| Falling objects | `g = 9.81 m/s²`; a `1 m` drop takes `≈ 0.45 s`                                |
| Birds (large)   | Wingbeat `2–4 Hz` for large gulls and crows; small songbirds `10–20 Hz`       |
| Camera          | Orbit `3.5°–6°/s` (or screen-space `<= 2–3 px/frame` without motion blur)     |

- Mass implies inertia: nothing rigid starts or stops instantaneously. Use springs or physical
  acceleration rather than constant-velocity linear motion.
- Combine genuinely incommensurate frequencies (ratios `1 : √2 : φ` where `φ = 1.618…`) so cyclic
  motion never exhibits a noticeable repeat seam.

## 3. Particles: Emitter, Forces, Occlusion, Lifetime

| Property         | Physical requirement                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| Emitter          | Visible source (chimney, fire, wheel spray, cloud ceiling)                                              |
| Forces           | Gravity, air drag, buoyancy, shared global wind, curl turbulence                                        |
| Terminal speed   | Rain `~9 m/s` (streaks), snow `~0.8–1.5 m/s` (tumbling), embers buoyant then cooling                    |
| Occlusion        | **Mandatory for precipitation:** test against top-down roof/canopy height map (dry zones under shelter) |
| Lifetime & death | Fade by physical process (embers drop in color temp; smoke expands/dilutes; rain splashes on impact)    |
| Lighting         | Lit by scene lights — backlit haze/snow glows; shaded particles darken                                  |

## 4. Light Effects: Beams, Flicker, Glints

- **Volumetric beams** require three things: a bright light source, an aperture or occluder
  (window, canopy gap, lamp shade) shaping the beam, and particulate air (fog, dust, spray). Beams
  floating in clear open sky are wrong.
- **Flicker** needs a mechanism: candle (`1–3 Hz` gentle irregularity coupled to flame mesh),
  failing fluorescent (sharp stepped dropouts), wood fire (low swell + fast crackle). Drive light
  intensity, emissive core, and audio from the same signal.
- **Glints** occur strictly along half-vector alignment on specular surfaces (water, wet stone,
  beveled metal); random sparkles break physical lighting.

## 5. Surface Events: Ripples, Decals, Wetness

- **Water ripple physics:** distinguish regimes accurately:
  - **Capillary ripples** (`λ < 1.73 cm`): governed by surface tension; minimum phase speed in
    water is **`0.23 m/s`** (at `λ = 1.73 cm`); small droplet/tap capillary-gravity ring packets
    expand at **`~0.23–0.35 m/s`** with `λ ≈ 1–5 cm` and damp quickly over `1–3 s`.
  - **Short gravity waves / wind chop** (`λ ≈ 10 cm–1 m`): governed by gravity, `c = √(gλ / 2π)`
    (`~0.4 m/s` at `10 cm`, `~1.25 m/s` at `1 m`). Never label `10 cm+` waves as capillary.
- **Ephemeral decals** (footprints, splashes, scorch, dust bursts): spawn at contact → hold →
  decay physically (puddles evaporate from edges; snow refills prints). Cap slots and recycle.
- **Wetness:** caused by rain, spray, or waterline. Puddles collect in terrain depressions (height
  or concavity mask), darkening diffuse albedo `20–50%` and dropping roughness to `0.05–0.15`.

## 6. Sound Causality

- Every sound maps to a visible or established physical source; trigger visual events and foley
  from the same emitter function so audio never drifts from picture. See `vitrine-soundscape`.

## 7. Disciplined Subtraction

Run a restraint pass once the build is feature-complete:

1. Rank every element and effect by contribution to the brief's logline.
2. Cut or dial back the bottom `10–20%` (redundant particle layer, lens dirt, chromatic aberration,
   unmotivated props, extra light hues).
3. Test every FX at `70–80%` intensity side by side; keep the subtler version whenever legibility
   holds.
4. Enforce one focal hierarchy per frame: one brightest zone, one sharpest detail, one hero accent.

## 8. Viewport and Mobile Readability

- Check the scene at thumbnail size (`320 px`), a wide/short desktop viewport (e.g. `1440×700`, or
  the host project's `project_conventions.hud_aspect_check`), and mobile portrait (`390×844`) if
  targeted. Silhouette and focal hierarchy must survive all active viewports.
- Sub-`2 px` geometry shimmers; fade fine detail with distance or bake into filtered normal maps.
- On mobile, cap DPR (`1–1.5`) and reduce particle/shadow density while preserving hero light and
  material quality.

## 9. Alpha-Tested Foliage and Mipmap Erosion

Standard box-filtered mipmaps average cutout alpha toward gray, pushing distant leaves below
`alphaTest` until canopies vanish.

| Problem                            | Fix                                                                                |
| ---------------------------------- | ---------------------------------------------------------------------------------- |
| Foliage thins/vanishes at distance | Coverage-preserving mipmaps (rescale mip alpha so fraction > cutoff matches mip 0) |
| Shimmering cutout edges            | `alphaToCoverage` with MSAA, or distance-adjusted alpha cutoff                     |
| Dark/white cutout halos            | RGB edge dilation into `alpha = 0` pixels before mip generation (`-exact` in WebP) |
| Cards read as flat planes          | Intersect varied angles; transfer smooth radial normals from a proxy canopy hull   |
| Blocky card shadows                | Alpha-tested custom depth/shadow pass or simplified shadow proxy                   |
| Uniform clones                     | Vary scale (`±20–30%`), hue (`±5%`), rotation, and lean; cluster organically       |
