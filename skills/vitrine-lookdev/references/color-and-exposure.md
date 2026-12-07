# Color & Exposure

A correct color pipeline is invisible; a wrong one breaks every downstream material and lighting
decision. Lock linear math, texture color spaces, tone mapping, EV exposure, practical light
intensities, and post-output dithering before polishing shaders.

## Contents

1. The pipeline in one diagram
2. Linear vs sRGB: texture color-space contract
3. Tone mapping: AgX, ACES, Neutral
4. Exposure in EV & mid-gray calibration per engine
5. Practical light intensities & unit conversion
6. White balance and color temperature
7. Black levels, backdrops, and `#000000`
8. Banding and display-space TPDF dithering
9. Bloom and highlight handling
10. Verification checklist

---

## 1. The Pipeline

```text
sRGB color textures ──decode──┐
Linear data textures ─────────┼─► linear HDR lighting ─► exposure (EV) ─► linear bloom ─► tone mapper ─► output OETF (sRGB) ─► TPDF ±1 LSB dither ─► display
Light colors & intensities ───┘   (half-float offscreen)   (1 pass)         (1-4% mix)      (AgX/ACES)     (1 transform)          (display-encoded)
```

- Exactly one tone-mapping pass and one display OETF encode per final frame. Offscreen render
  targets remain linear HDR (`HalfFloatType`) and are tone-mapped once in the main output stage.
- Lens-scatter bloom and exposure run in linear HDR **before** tone mapping; film grain and
  anti-banding dither run **after** display encoding.

## 2. Linear vs sRGB: Texture Color-Space Contract

| Texture                             | Color space | Why                                          |
| ----------------------------------- | ----------- | -------------------------------------------- |
| Base color / albedo / diffuse       | sRGB        | Authored perceptually; must decode to linear |
| Emissive color                      | sRGB        | Same as albedo                               |
| UI / backdrop images                | sRGB        | Perceptual                                   |
| Normal map                          | Linear      | Tangent-space vector data                    |
| Roughness, metalness, AO, ARM packs | Linear      | Scalar PBR parameters                        |
| Height / displacement / masks       | Linear      | Scalar geometry/mask data                    |
| HDR environment (EXR/HDR)           | Linear      | Scene-referred radiance                      |

Broken-contract tells: sRGB-tagged normal maps shade lopsidedly; sRGB-tagged roughness maps look
excessively glossy; linear-tagged albedo maps wash out pastel; byte vertex colors stored in sRGB
collapse linear AO curves. Hex values typed in code (`new THREE.Color('#5b4a3a')`) are **sRGB** and
decode to linear automatically when color management is active — never pre-darken hex literals.

## 3. Tone Mapping

| Operator                | Character                                                                              | Use when                                                |
| ----------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| **AgX**                 | Wide latitude, smooth highlight desaturation toward white, minimal hue skew            | Default for naturalistic and practical-lit night scenes |
| **ACES Filmic**         | Punchy contrast, deeper toe; bright saturated blues/reds skew slightly (purple/orange) | Commercial punch, bright daylight hero frames           |
| **Khronos PBR Neutral** | Preserves base color hue and saturation accurately                                     | Product swatches and material inspection                |
| Linear / none           | Hard-clips at 1.0                                                                      | Never for final display                                 |

Pick one operator at LookDev and author lights under it; changing operators later invalidates key
and practical balances.

## 4. Exposure in EV & Mid-Gray Calibration

- Every `+1 EV` doubles linear luminance (`exposureMultiplier = 2^EV`).
- Calibrate exposure with an **18% linear diffuse gray card** (`albedo = 0.18`) lit by the key,
  measured **through your actual engine's output transform** — target display sRGB differs by
  operator implementation:

| Engine / operator                                     | Where 0.18 linear gray lands (sRGB) | Notes                                                           |
| ----------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------- |
| Three.js `AgXToneMapping` / Blender AgX Base          | `~0.46–0.49`                        | Balanced mid-gray under default exposure                        |
| Three.js `ACESFilmicToneMapping`                      | `~0.46–0.50`                        | Three.js applies a `1 / 0.6` pre-scale before ACES fit          |
| Reference ACES RRT+ODT (Unity HDRP/URP, Unreal, OCIO) | `~0.35–0.38`                        | Unscaled reference ACES maps 0.18 darker; adjust EV accordingly |
| Khronos PBR Neutral                                   | `~0.46`                             | Minimal midtone shift                                           |

- Real-world illuminance spans: direct sun `~100,000 lux`, overcast sky `1,000–10,000 lux`, home
  interior `100–500 lux`, full moonlight `0.1–0.3 lux`. Stay either in physical units across every
  light + physical camera exposure, or in consistent relative units (`intensity_rel`) — never mix.
- Lock exposure for QA and capture; auto-exposure adaptation pumps brightness during camera orbits.

## 5. Practical Light Intensities & Unit Conversion

Ground practical emitters in physical output instead of arbitrary numbers:

| Practical source              | Real output                                      | Approximate engine value (physical units)       |
| ----------------------------- | ------------------------------------------------ | ----------------------------------------------- |
| Wax candle                    | `~1 cd` (`~12.5 lm`)                             | Point light `~1 cd` / `12.5 lm`                 |
| Oil / camp lantern            | `10–60 lm` (`~1–5 cd`)                           | Point light `1–5 cd`                            |
| 60 W-eq. domestic LED bulb    | `~800 lm` (`~64 cd` isotropic)                   | Point light `~64 cd`                            |
| Desk / reading lamp           | `300–600 lm` (concentrated cone)                 | Spot light `~150–350 cd` axial                  |
| Street lamp (HPS / LED)       | `5,000–30,000 lm`                                | Spot / wide-cone light `1,500–8,000 cd`         |
| Car low-beam headlight (each) | `1,200–3,000 lm` (`10,000–30,000 cd` peak axial) | Tight spot light `10,000+ cd`                   |
| Smartphone / laptop screen    | `300–800 cd/m²` (nits)                           | Emissive area / rect light `300–800 nits`       |
| Neon / lit shop sign          | `400–2,000 cd/m²`                                | Emissive surface scaled relative to exposure EV |

Unit conversion: for an isotropic point source, `intensity (cd) = power (lm) / (4π)`. For a spot
beam of solid angle `Ω`, `cd ≈ lm / Ω`. In Three.js (default physical lights mode), `PointLight` /
`SpotLight.intensity` is in **candela** (`.power` sets **lumens**), and `DirectionalLight.intensity`
is in **lux** (`lm/m²`). Unity HDRP and Unreal accept lux, lumens, candela, and nits directly.

## 6. White Balance and Color Temperature

| Source                     | Approx. color temperature / spectral note                                                                                                |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Candle / match             | `1800–1900 K`                                                                                                                            |
| Low-pressure sodium (LPS)  | `~1800 K`, monochromatic `589 nm` (zero color rendition — objects read amber/dark)                                                       |
| High-pressure sodium (HPS) | `2000–2200 K`, broad warm amber spectrum (some color survives)                                                                           |
| Tungsten incandescent      | `2700–3200 K`                                                                                                                            |
| Golden-hour sun            | `3000–4000 K`                                                                                                                            |
| Midday sun                 | `5200–5800 K`                                                                                                                            |
| Overcast sky               | `6500–7500 K`                                                                                                                            |
| Clear blue sky fill        | `8000–12000 K`                                                                                                                           |
| Full moonlight             | Physically `~4100 K` (sunlight off dusty regolith); grade / white-balance cool (`~7000–9000 K`) to match human Purkinje night perception |

Choose a white point (usually the dominant light or camera neutral) and express accents relative to
it; limit distinct light hues to at most three.

## 7. Black Levels, Backdrops, and `#000000`

- No lit terrestrial surface renders `#000000`; even deep crevices pick up sky or bounce light.
- Studio/diorama backdrops: radial gradient in the scene's ambient hue, slightly brighter behind
  the hero for silhouette separation (e.g. `#1c2533` → `#0b0f16`). Avoid accidental pure `#000000`.
- **Intentional `#000000` exceptions:** orbital/deep-space scenes (`intent.scale: cosmic`) and
  deliberate high-contrast dark-void studio or abstract works legitimately use true black — verify
  them with `image_audit.py --allow-black-backdrop` so space isn't falsely flagged.
- Otherwise keep the darkest meaningful output value `>= ~2–4%` (`sRGB 5–10 / 255`).
- Author separate backdrop pairs for day and night variants when supporting themes.

## 8. Banding and Display-Space TPDF Dithering

| Cause                                           | Fix                                                                                                                                                      |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 8-bit quantization of smooth dark gradients     | Add **TPDF `±1 LSB` dither ONCE in display-encoded space** after the sRGB OETF                                                                           |
| Dither applied in linear space before sRGB OETF | **Bug:** near `#0b0f16`, the sRGB transfer slope is `~10×`, inflating `±0.7` linear LSB into `±7` visible grain LSB — move dither after output transform |
| 8-bit intermediate render targets               | Use `HalfFloatType` (16-bit float) for all HDR offscreen and post passes                                                                                 |
| Video compression re-introducing banding        | Encode at CRF 14–18 (`bt709` TV-range) and keep subtle display dither/grain                                                                              |

True **Triangular Probability Density Function (TPDF) `±1 LSB`** dither — mapped from a single
Interleaved Gradient Noise sample via the exact inverse TPDF CDF (never add two offset IGN taps:
IGN is a rank-1 lattice so constant offsets remain correlated) — applied **after** tone mapping
and sRGB display encoding:

```glsl
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
// Run ONLY on display-encoded sRGB color, right before writing to the 8-bit framebuffer:
float u = ign(gl_FragCoord.xy) * 2.0 - 1.0; // uniform [-1, 1]
float tpdf = sign(u) * (1.0 - sqrt(max(1.0 - abs(u), 0.0))) / 255.0; // exact TPDF [-1, +1] LSB
displayColor.rgb = clamp(displayColor.rgb + tpdf, 0.0, 1.0);
```

In Three.js WebGPU, place this in the `RenderPipeline` post-output stage right after
`renderOutput(...)`, NOT inside `scene.backgroundNode`.

## 9. Bloom and Highlight Handling

- **Default: threshold-free, energy-conserving bloom.** Physically, optical lens scatter affects
  all incoming light proportionally, not just pixels past an arbitrary threshold. Blend a small
  **1–4%** energy-conserving mip-pyramid blur (`mix(hdr, bloomPyramid, 0.02)`) in linear HDR before
  tone mapping so bright emitters bloom naturally while midtones stay crisp.
- **Alternative (artistic thresholded bloom):** when using a threshold, apply it **post-exposure**
  in linear HDR with a **soft knee** (`threshold >= 1.0` after exposure) so dark areas and diffuse
  surfaces never develop cheap halos.
- Compress extreme specular fireflies before bloom (`M · s / (M + s)`, `M ≈ 8–16`; see
  `material-and-light.md`) so single-pixel glints do not explode into pulsing disks in motion.

## 10. Verification Checklist

- [ ] Albedo/emissive tagged sRGB; normal/roughness/AO/metal/height linear; hex literals untreated.
- [ ] Single tone mapper and display transform; all offscreen/post passes half-float linear.
- [ ] 18% gray card measured through the project's actual output transform matches target EV.
- [ ] Practical lights grounded in plausible lumens/candela/nits (or consistent relative scale).
- [ ] Histogram clean (`< 0.5%` clipped at 0 or 255); no accidental `#000000` backdrop (exempt when
      `intent.scale: cosmic` or intentional dark-void studio).
- [ ] TPDF `±1 LSB` dither applied **after** display encoding (not linear); 200% zoom shows zero
      banding and zero coarse grain live or encoded.
- [ ] Bloom energy-conserving (`1–4%` mix) or post-exposure soft-knee; zero shadow glow.
- [ ] Exposure locked for QA and capture.
