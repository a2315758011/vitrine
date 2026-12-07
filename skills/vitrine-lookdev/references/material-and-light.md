# Material & Light

Calibrated PBR materials lit by a motivated, ratioed light plan. Most "fake" renders fail on one of
two axes: uniform plastic surfaces or flat, unmotivated lighting.

## Contents

1. PBR diffuse albedo calibration
2. Metalness rules
3. Roughness calibration and breakup
4. Special PBR material classes (F0, IOR, transmission, SSS, clearcoat, sheen, anisotropy, specular occlusion)
5. Weathering that follows physics
6. The double-darkening trap
7. Specular highlight compression & anti-aliasing
8. Light plan: key, fill, rim, practicals
9. Luminance ratios and physical falloff
10. Environment lighting & backdrop separation

---

## 1. PBR Diffuse Albedo Calibration

Albedo is diffuse reflectance with lighting, shadow, and AO removed. Keep values in measured linear
ranges (natural diffuse surfaces span `~0.02–0.90`, with most everyday materials in `0.05–0.50`):

| Material              | Linear diffuse albedo | Notes                                        |
| --------------------- | --------------------- | -------------------------------------------- |
| Fresh snow            | `0.80–0.90`           | Brightest natural diffuse surface            |
| White paint / plaster | `0.70–0.85`           | Never `1.0`                                  |
| Concrete (dry)        | `0.25–0.45`           | Wet concrete drops `×0.5–0.7`                |
| Asphalt (aged)        | `0.08–0.15`           | Fresh asphalt `0.04–0.06`                    |
| Granite / gray stone  | `0.20–0.40`           |                                              |
| Weathered wood        | `0.12–0.35`           | Silvered dry cedar drifts toward `0.25–0.35` |
| Green foliage         | `0.05–0.15`           | Pure saturated greens read as plastic        |
| Lawn grass            | `0.08–0.20`           |                                              |
| Dry soil / sand       | `0.15–0.40`           | Wet soil drops `×0.4–0.6`                    |
| Charcoal / soot       | `0.02–0.04`           | Darkest natural diffuse surface              |
| Human skin            | `0.15–0.60`           | Pair with subsurface scattering              |

Delight photographic textures (remove baked shadows/highlights) before use, and keep natural HSV
saturation moderate (`<= ~60%` sRGB unless dyed/painted).

## 2. Metalness Rules

- Metalness is physically binary: `0` (dielectric) or `1` (conductor). Intermediate values occur
  only at mask anti-aliasing edges or thin partial coatings (dust, oxidation transition).
- Conductors have zero diffuse reflection; their base-color slot stores **F0 specular tint** (linear
  `~0.5–0.98`: iron `~0.56`, aluminum `~0.91`, gold `(1.0, 0.77, 0.34)`, copper `(0.95, 0.64, 0.54)`).
- Rust, paint, oil, and dirt on metal are dielectrics (`metalness = 0`).
- Metals render black without an environment map (HDRI or procedural PMREM).

## 3. Roughness Calibration and Breakup

| Surface                      | Perceptual roughness (`0–1`) |
| ---------------------------- | ---------------------------- |
| Still water, polished glass  | `0.00–0.05`                  |
| Wet surfaces, gloss varnish  | `0.05–0.20`                  |
| Polished metal, gloss paint  | `0.10–0.30`                  |
| Satin paint, worn metal      | `0.30–0.50`                  |
| Matte plastic, skin          | `0.40–0.60`                  |
| Concrete, stone, raw wood    | `0.60–0.90`                  |
| Woven fabric, dry soil, snow | `0.80–1.00`                  |

A single scalar roughness reads instantly as CG. Layer three frequencies:

1. **Macro (meters, ±0.1–0.2):** moisture zones, traffic paths, sun exposure.
2. **Meso (centimeters):** grain, pores, brush direction, contact scratches.
3. **Micro (millimeters):** tangent normal detail + specular anti-aliasing.

Correlate roughness with albedo and height: puddles are darker and smoother (`0.05–0.15`); dust is
lighter and rougher (`0.85–0.95`); handled brass edges polish smoother (`0.15–0.25`).

## 4. Special PBR Material Classes

Dielectric specular reflectance `F0` is a separate parameter from diffuse albedo (`F0 = ((n - 1)/(n + 1))²`):

| Class / parameter      | Typical physical values                                                                                                                       | LookDev rule                                                                                       |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| **Dielectric F0**      | Ice `0.018`, water `0.02`, glass/plastic `0.04`, quartz `0.046`, gemstones up to `0.17`                                                       | Never leave water at default `F0 = 0.04` (double the true Fresnel reflectance at normal incidence) |
| **IOR**                | Air `1.00`, ice `1.31`, water `1.333`, acrylic `1.49`, glass `1.50–1.52`, diamond `2.42`                                                      | Match `ior` to material; drives both F0 and refraction angle                                       |
| **Transmission**       | Thin-walled (`thickness = 0`, soap bubbles, window panes) vs solid (`thickness > 0`, Beer–Lambert `attenuationColor` / `attenuationDistance`) | Thin-walled has no internal refraction offset; solid glass/ice needs real thickness and absorption |
| **Subsurface (SSS)**   | Skin (red scatter ~`1–3 cm`), wax/marble (`2–10 cm`), thin leaves (backlit wrap/transmission)                                                 | Without SSS, wax/skin/leaves read as opaque clay or plastic under backlight                        |
| **Clearcoat**          | Car paint, varnished wood, wet asphalt: second dielectric lobe, `ior ~1.5`, `clearcoatRoughness 0.02–0.10`                                    | Base layer stays rough/metallic while the top coat catches crisp specular                          |
| **Sheen**              | Velvet, wool, suede, dusty moss, peach fuzz: grazing retro-reflection (`sheenRoughness 0.4–0.8`)                                              | Lifts silhouette grazing edges without looking glossy                                              |
| **Anisotropy**         | Brushed stainless steel, hair, silk, turned metal, vinyl grooves                                                                              | Align tangent direction to machining/fiber flow; streaks perpendicular to scratches                |
| **Specular occlusion** | Attenuate indirect IBL specular in deep cavities (`clamp(pow(ndotv + ao, exp2(-16*r - 1)) - 1 + ao, 0, 1)`)                                   | Prevents unlit crevices from glowing with sky reflections                                          |

## 5. Weathering That Follows Physics

| Agent         | Geometry-driven mask                          | Visual response                                  |
| ------------- | --------------------------------------------- | ------------------------------------------------ |
| Gravity/water | Below sills, bolts, eaves; downward flow      | Vertical dark streaks, mineral efflorescence     |
| Dust / snow   | Up-facing (`normalWorld.y > 0.6`), sheltered  | Lighter, rougher, desaturated; snow rounds edges |
| Moisture      | Ground proximity, waterlines, shaded faces    | Darker albedo, lower roughness, moss/algae       |
| Contact / use | Convex edges, handles, stair centers          | Polished smooth or chipped down to base layer    |
| Corrosion     | Crevices (`AO`), paint chips on ferrous metal | Matte orange-brown rust bleeding downward        |

Drive masks from world normal, baked AO/cavity, curvature, and height — never tile flat grunge.

## 6. The Double-Darkening Trap

Dark albedo texture × dark material tint × baked AO in albedo × runtime AO × shadow = black mud.

- Assign one owner per term: albedo carries unlit reflectance only; AO multiplies **indirect** light
  only (never direct sun); tints applied to calibrated textures are luminance-normalized
  (`tint / luma(tint)`) so hue shifts without darkening.

## 7. Specular Highlight Compression & Anti-Aliasing

Tight specular lobes on water, wet asphalt, and micro-bevels spike to `10–100+` linear and shimmer
violently in motion.

- **Bounded HDR compression:** do NOT use `s / (1 + s)` — it asymptotically caps at `1.0`, killing
  legitimate HDR highlights. Use **`s_comp = (M * s) / (M + s)` with `M ≈ 8–16`** (preserves HDR
  peaks above `1.0` for natural bloom while taming `100+` fireflies).
- **Specular anti-aliasing (Toksvig / screen-space variance):** widen perceptual roughness where
  surface normals vary rapidly across a pixel:

  ```glsl
  vec3 dndu = dFdx(N);
  vec3 dndv = dFdy(N);
  float variance = clamp(0.25 * (dot(dndu, dndu) + dot(dndv, dndv)), 0.0, 0.18);
  float perceptualRoughnessAA = sqrt(clamp(roughness * roughness + variance, 0.0, 1.0));
  ```

## 8. Light Plan: Key, Fill, Rim, Practicals

| Role       | Purpose                                      | Typical setup                                                         |
| ---------- | -------------------------------------------- | --------------------------------------------------------------------- |
| Key        | Defines form, mood, primary shadow direction | Sun/moon or primary source `30°–60°` off camera axis, `15°–45°` elev  |
| Fill       | Lifts shadow side via sky or surface bounce  | Tinted hemisphere / PMREM environment                                 |
| Rim / back | Separates silhouette from background         | `120°–160°` behind subject, temperature contrasting the key           |
| Practicals | In-frame emitters motivating local pools     | Lamps, lanterns, windows, fire — inverse-square falloff (`decay = 2`) |

Every light must be motivated by a visible emitter or clear off-screen sky/sun geometry.

## 9. Luminance Ratios and Physical Falloff

Always distinguish **per-light emission (`intensity_rel`)** from **measured luminance ratio
(`luminance_ratio`)** — the ratio of `(lit side : shadow side)` luminance on a mid-gray card
(`(key + fill) : fill`):

| Mood                    | `luminance_ratio` (lit : shadow) |
| ----------------------- | -------------------------------- |
| High-key / product      | `2:1 – 3:1`                      |
| Naturalistic daylight   | `3:1 – 6:1`                      |
| Dramatic / golden hour  | `6:1 – 8:1`                      |
| Nocturne practical/noir | `8:1 – 16:1+`                    |

- Practical lights use inverse-square falloff (`decay = 2`) with a generous culling `distance` so
  cutoffs are invisible.
- Limit shadow-casting lights (`1–2` real-time); match penumbra softness to emitter size and
  receiver distance; back up non-casting lights with baked AO and cookies.

## 10. Environment Lighting & Backdrop Separation

- Always supply a PMREM environment (HDRI or procedural dome + softbox cards) aligned with the key
  light direction so reflections and shadows agree.
- Separate hero from background via at least two of: value contrast (`1–2` stops), color temperature
  contrast, rim light, atmospheric perspective, or focus.
- Verify silhouette readability in grayscale at `10%` thumbnail scale.
