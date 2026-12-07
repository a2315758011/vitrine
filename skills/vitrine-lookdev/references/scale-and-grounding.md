# Scale & Grounding

True metric proportions and physically convincing contact. Scale errors poison lighting, depth of
field, motion speed, and audio distance at once, so fix them first.

## Contents

1. Unit contract
2. Reference dimensions (architecture, objects, nature)
3. Contact and seating rules
4. Contact occlusion
5. Liquids: meniscus, wetting, and waterlines
6. Floating and clipping audit
7. Scale cues for the viewer

---

## 1. Unit Contract

- 1 world unit = 1 meter in every tool: DCC, engine, physics, fog, light falloff, audio panner
  distances.
- Model at real size; never scale a finished scene uniformly to "fit the camera" — move the camera.
- Store dimensions in the brief (`references[].facts`) and check models against them.
- Up axis: glTF and Three.js are Y-up; Blender and Unreal are Z-up. Convert once at export, never
  by hand-rotating meshes.
- Physics engines assume meters and seconds; a 10× scaled world makes objects fall in slow motion.

## 2. Reference Dimensions

### Architecture and ergonomics

| Element             | Typical dimension                                  |
| ------------------- | -------------------------------------------------- |
| Stair riser         | 0.15–0.18 m (comfort rule: 2R + T ≈ 0.63 m)        |
| Stair tread (going) | 0.28–0.30 m                                        |
| Handrail height     | 0.86–1.0 m                                         |
| Interior door       | 0.8–0.9 m × 2.0–2.1 m; frame trim 0.05–0.09 m wide |
| Ceiling height      | 2.4–3.0 m residential; 3.5–6 m public halls        |
| Window sill         | 0.8–1.1 m above floor                              |
| Counter / table     | Counter 0.9 m; dining table 0.72–0.76 m            |
| Chair seat          | 0.43–0.48 m                                        |
| Kerb (curb)         | 0.10–0.18 m                                        |
| Single traffic lane | 3.0–3.7 m                                          |
| Street lamp         | 4–6 m residential; 8–12 m arterial                 |
| Brick               | ~0.215 × 0.102 × 0.065 m (with ~10 mm mortar)      |
| Floor plank         | 0.1–0.2 m wide, 18–25 mm thick                     |
| Roof pitch          | 15°–45° typical; snow regions steeper              |

### Objects and figures

| Object              | Typical dimension                         |
| ------------------- | ----------------------------------------- |
| Adult human         | 1.6–1.85 m; eye height ~1.5–1.7 m         |
| Hand span           | ~0.2 m; mug ~0.1 m tall, ~0.08 m diameter |
| Bicycle             | ~1.7 m long; wheel ~0.7 m diameter        |
| Car                 | 4.2–4.9 m × 1.8 m × 1.45 m                |
| Rowing boat / skiff | 3–6 m long, 1.2–1.8 m beam                |
| Paper lantern       | 0.25–0.6 m tall                           |

### Nature

| Element                 | Typical dimension / behavior                       |
| ----------------------- | -------------------------------------------------- |
| Mature conifer          | 15–40 m; trunk 0.3–1.0 m diameter at breast height |
| Grass blade             | 0.05–0.6 m; clumps, not uniform carpets            |
| Fern frond              | 0.3–1.2 m                                          |
| Pebbles / cobbles       | 4–64 mm / 64–256 mm; boulders > 256 mm             |
| Raindrop                | 0.5–4 mm; terminal velocity ~9 m/s                 |
| Snowflake               | 2–5 mm; falls ~0.5–1.5 m/s                         |
| Gravel angle of repose  | ~30°–35°; dry sand ~34°                            |
| River ripple wavelength | Capillary ripples < 1.7 cm; wind chop 0.1–1 m      |

## 3. Contact and Seating Rules

1. **Rest, don't hover.** Every resting object touches its support at its real contact points
   (feet, base ring, hull keel). Gap tolerance at macro range: 0 mm visible.
2. **Embed natural forms.** Rocks and boulders sink 10–30% of their height into soil or sand;
   tree roots flare and disappear into the ground; posts enter soil or sit on footings.
3. **Settle heavy things.** Heavy objects deform soft supports: snow compresses, sand displaces,
   cushions sag. Add a subtle displacement ring or collar.
4. **Stack honestly.** Stacked items share contact faces; logs nest into each other's grooves;
   books lean with friction, not magic.
5. **Hard-surface seating.** Architecture sits on a plinth, footing, or foundation line; walls meet
   floors with skirting or a clean seam, never a visible gap or overlap flicker.
6. **No interpenetration flicker.** Coplanar or nearly coplanar overlaps (decals, rugs, puddles)
   need a small offset (1–5 mm) or polygon offset to avoid z-fighting.

## 4. Contact Occlusion

Ambient occlusion at contacts is what convinces the eye of mass.

- **Baked vertex/texture AO** for static assets (see `vitrine-blender`): multi-ray hemisphere
  sampling, max distance scaled to the object (0.3–1.0 m for furniture/props, 1–3 m for buildings).
- **Contact shadow blobs** for movable props: a soft, dark, slightly elliptical decal under the
  contact area, darkest at the contact line, falling off over ~1–3× the contact width.
- **Screen-space AO (SSAO/GTAO)** as a supplement, radius in meters matched to scale; never as the
  only contact cue (it fails at screen edges and in motion).
- **Shadow maps:** set bias and normal bias so shadows attach to their casters; detached shadows
  ("peter-panning") read as floating.
- **Cavity darkening:** crevices, grooves, and inner corners get darker and rougher.

## 5. Liquids: Meniscus, Wetting, and Waterlines

- **Meniscus:** where water meets a vertical solid, show a thin bright or dark edge line (a few
  millimeters) that follows the wave height exactly — the surface and any cutaway wall must share
  the same height function.
- **Wetting band:** solids partially submerged get a darker, glossier band 2–15 cm above the
  waterline (splash and capillary rise). Wet materials: albedo darkens 20–50%, roughness drops
  toward 0.05–0.2.
- **Waterline grime / algae:** a thin colored band at mean water level on piles, hulls, and rocks.
- **Shoreline:** foam or lace concentrates where depth approaches zero; water becomes more
  transparent in the shallows (Beer–Lambert absorption by depth).
- **No pasted planes:** a flat water plane intersecting terrain with a hard line reads fake; blend
  with depth-based opacity and a shoreline band.

## 6. Floating and Clipping Audit

Run this before every LookDev or QA gate:

| Check                            | Method                                                                        |
| -------------------------------- | ----------------------------------------------------------------------------- |
| Bottom-of-bbox vs support height | Script it (e.g. raycast down from bbox bottom samples); flag gaps > tolerance |
| Deep interpenetration            | Flag objects sunk more than an allowed depth (except embedded rocks/roots)    |
| Macro inspection                 | Camera at 0.2–0.5 m from every contact; orbit 360° at low elevation           |
| Grazing angle                    | Look along the ground plane; floating gaps and z-fighting become obvious      |
| Shadow attachment                | Shadows must meet casters at contacts at all sun angles used                  |

A Blender implementation of the bbox/raycast audit ships as `check_grounding.py` in
`vitrine-blender`.

## 7. Scale Cues for the Viewer

Viewers judge scale from familiar objects and texture density. Give them at least one:

- A human-scale object (door, step, railing, bench, lamp) near the hero.
- Texture density matched to size: brick courses, plank widths, leaf sizes at true scale.
- Atmospheric perspective: distant objects lighter and bluer (in daylight) or lost in haze.
- Depth of field consistent with the camera's real distance; heavy DoF makes anything look
  miniature — use it only when miniature is the intent.
- Motion speed consistent with size: large things move slowly (a 30 m tree sways with a period of
  several seconds; a grass blade flutters quickly).
