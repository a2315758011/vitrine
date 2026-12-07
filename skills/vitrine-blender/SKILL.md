---
name: vitrine-blender
description: 'Headless Blender 5.x procedural asset pipeline for the web. Builds metric bmesh and Geometry Nodes assets from deterministic Python scripts, bakes vertex AO or high-to-low Cycles maps, generates WebP/KTX2 PBR textures, and exports Draco or Meshopt GLB (with LODs and rigged animation) within project asset budgets. Use when: writing headless Blender build.py scripts, baking AO/normals, authoring foliage, terrain cutaways, hard-surface props, fauna/characters or NLA animations, compressing GLB/textures, or auditing budgets and grounding. Not for: runtime shaders or lighting (use vitrine-threejs-webgpu), UI sculpting, or offline Cycles film renders.'
---

# Blender Asset Pipeline

Turn one tracked Python script (`build/<scene>/build.py`) into a reproducible, compressed,
metric-true asset pack in `<project>/assets/<scene>/`; the `.blend` is a disposable by-product.

## Pipeline at a glance

1. Parse args after `--`, reset to an empty factory scene, seed every RNG.
2. Generate tileable textures in NumPy → WebP/KTX2; build assets in `bmesh` in meters.
3. Weld, recalc normals, check integrity; box-UV; bake AO + cavity into a linear color layer.
4. Export one GLB (Draco **or** Meshopt) with role-named materials (`Mat_Granite`); audit size
   with `scripts/check_glb_budget.py`, static 6-dimension mesh quality with
   `scripts/check_mesh_quality.py`, and contact with `scripts/check_grounding.py`.

## 1. Invocation and determinism

```bash
blender --background --factory-startup --python-exit-code 1 \
  --python build/<scene>/build.py -- --out <project>/assets/<scene> --seed 7 --codec draco
```

- `--factory-startup` ignores user add-ons and preferences: add-ons print noise, register
  handlers and change defaults, so the same script yields different files on different machines.
- `--python-exit-code 1` turns an uncaught exception into a nonzero exit; without it a crashed
  build exits 0 and CI ships stale assets.

```python
import argparse, random, sys
import bpy
import numpy as np
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser(); ap.add_argument('--out', required=True)
ap.add_argument('--seed', type=int, default=7); ap.add_argument('--codec', default='draco')
args = ap.parse_args(argv)
bpy.ops.wm.read_factory_settings(use_empty=True)   # no default cube, camera or light
rng = random.Random(args.seed)                    # one instance per subsystem, never random.random()
np_rng = np.random.default_rng(args.seed)
```

- Prefer positional hash noise (`fract(sin(dot(p, k)) * 43758.5453)`) over stateful RNG for
  placement: inserting one rock must not reshuffle every other rock. Iterate sorted lists and
  name objects deterministically so an output diff always means a real change.

## 2. Units and axes

- 1 Blender unit = 1 m, `scene.unit_settings.scale_length = 1.0`. Never scale a finished
  object to fit: author real dimensions (door 2.05 m, stair riser 0.17 m) from the start.
- Blender is Z-up/right-handed; glTF is Y-up. With `export_yup=True` Blender `(x, y, z)` lands
  at glTF `(x, z, -y)`. Blender **−Y is glTF +Z** (the side facing a default web camera).
- Author in runtime coordinates and convert once. Convert full matrices by conjugation; remapping
  Euler angles is exact only for single-axis rotations and silently mis-rotates compound ones.

```python
from mathutils import Matrix, Vector
C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # runtime Y-up -> Blender

def to_bl(x, y, z):            # runtime position -> Blender position
    return Vector((x, -z, y))

def mat_to_bl(m_runtime):      # runtime 4x4 (any rotation order) -> Blender 4x4
    return C @ m_runtime @ C.inverted()
```

## 3. Mesh construction and integrity

Validate before baking: watertight closed solids survive orbits, macro shots, shadow maps and
quantization; open shells crack and leak light.

```python
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)           # weld ring seams
bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges)       # kill zero-length edges
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)                  # consistent outward winding
bm.normal_update(); bm.verts.index_update()

def integrity(bm, name, closed=True):
    bad = {'non-manifold edges': sum(not e.is_manifold and not e.is_boundary for e in bm.edges),
           'zero-area faces': sum(f.calc_area() < 1e-10 for f in bm.faces),
           'open boundary edges': closed * sum(e.is_boundary for e in bm.edges),
           'inverted shell': int(closed and bm.calc_volume(signed=True) < 0)}
    problems = ['%d %s' % (n, k) for k, n in bad.items() if n]
    if problems: raise RuntimeError('%s: %s' % (name, ', '.join(problems)))
```

- Declare intentional open meshes (alpha cards, terrain top skins) with `closed=False`; check
  everything else. A negative signed volume means the whole shell is inside-out.
- `bm.faces.new()` raises `ValueError` on a duplicate face. Count those instead of swallowing
  them: a duplicate means a ring was built twice, which z-fights in close-ups.
- Tubes (trunks, pipes, rope): use a parallel-transport frame (carry the previous ring's `up`)
  so rings never twist; taper radius with `r0 + (r1 - r0) * t**0.85` for a natural flare.
- Shading: `mesh.shade_smooth()` then `mesh.set_sharp_from_angle(angle=math.radians(30))`.
  Sharp edges split vertices on export; bevel hard edges (2–10 mm) instead on dense meshes.

## 4. UVs and texel density

Box-project by dominant face normal, with `scale` = texture repeats per meter:

```python
def box_uv(bm, repeats_per_m=0.5):
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        ax, ay, az = (abs(c) for c in f.normal)
        for lp in f.loops:
            p = lp.vert.co
            key = (p.x, p.y) if az >= max(ax, ay) else (p.y, p.z) if ax >= ay else (p.x, p.z)
            lp[uv].uv = (key[0] * repeats_per_m, key[1] * repeats_per_m)
```

| Surface                  | Texel density         | Example                             |
| ------------------------ | --------------------- | ----------------------------------- |
| Hero prop, macro-visible | 512–1024 px/m         | 1024 px set repeating every 1–2 m   |
| Mid props, architecture  | 256–512 px/m          | 1024 px every 2–4 m                 |
| Terrain, ground, cliffs  | 128–256 px/m + detail | triplanar in shader on slopes > 35° |
| Background, far          | 64–128 px/m           | 512 px, vertex color does the work  |

Keep density consistent within a frame (a 4× jump reads fake). Tubes: U around, V along length.

## 5. Vertex AO and cavity bake (COLOR_0)

Baked occlusion grounds props at zero runtime cost: Fibonacci-hemisphere rays against a BVH,
plus a cavity term that darkens creases and lifts convex edges.

```python
import math
from mathutils import Vector
from mathutils.bvhtree import BVHTree
def bake_ao_cavity(bm, bvh=None, rays=32, max_dist=0.6, bias=0.004, floor=0.3, cavity=0.24):
    bm.normal_update(); bvh = bvh or BVHTree.FromBMesh(bm)
    golden = math.pi * (3.0 - math.sqrt(5.0))
    dirs = []
    for i in range(rays):                          # skip grazing rays: they self-hit neighbours
        z = 0.14 + (i + 0.5) / rays * 0.84
        r = math.sqrt(max(0.0, 1.0 - z * z))
        dirs.append((math.cos(i * golden) * r, math.sin(i * golden) * r, z))
    ao = {}
    for v in bm.verts:
        n = v.normal.normalized() if v.normal.length > 1e-6 else Vector((0, 0, 1))
        t = (Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))).cross(n).normalized()
        b = n.cross(t); o = v.co + n * bias
        occ = 0.0
        for dx, dy, dz in dirs:
            hit, _, _, d = bvh.ray_cast(o, (t * dx + b * dy + n * dz).normalized(), max_dist)
            if hit is not None:
                occ += 1.0 - (d / max_dist) * 0.55     # near hits occlude more
        a = max(floor, 1.0 - occ / rays * 0.72)
        if v.link_edges:                               # avg(edge_dir . n): <0 convex, >0 crease
            curv = sum((e.other_vert(v).co - v.co).normalized().dot(n)
                       for e in v.link_edges) / len(v.link_edges)
            a -= curv * cavity
        ao[v.index] = min(1.0, max(floor - 0.02, a))
    layer = bm.loops.layers.float_color.new('AO')     # FLOAT: stored linear
    for f in bm.faces:
        for lp in f.loops:
            c = ao[lp.vert.index]; lp[layer] = (c, c, c, 1.0)
```

- `max_dist` is crevice scale (0.3–1.0 m for props, 2–4 m for buildings), not scene size, or open
  ground under sky turns grey. `bias` 2–5 mm stops self-intersection acne. Floor ~0.3 keeps
  occluded areas from crushing to black under bright IBL.
- `BVHTree.FromBMesh` only sees the mesh itself. For prop-on-ground contact shadows, build one
  world-space `BVHTree.FromPolygons(verts, polys)` from the prop plus its neighbours and pass it in.
- Use `float_color`, not `color`: byte color layers are sRGB, so 0.5 exports as 0.216 linear and
  the AO curve collapses. Then make it the single exported set (otherwise the exporter writes a
  dummy white `COLOR_0` and moves your data to `COLOR_1`):

```python
mesh.color_attributes.active_color = mesh.color_attributes['AO']
mesh.color_attributes.render_color_index = mesh.color_attributes.find('AO')
```

## 6. Textures: NumPy → WebP or KTX2

Generate tileable sets with periodic value noise (wrap lattice indices with `np.mod`), at 512 or
1024 px. Write PPM/PAM straight from NumPy; `cwebp` and `toktx` read both, so no Blender image or
PNG round-trip is needed. Row 0 of the array is the **top** of the image. Blender UV `V=0` is the
**bottom**, and the glTF exporter flips V, so build arrays bottom-up and write `arr[::-1]`.

```python
def write_pnm(arr01, path):                 # HxWx3 -> PPM, HxWx4 -> PAM
    a = (np.clip(arr01, 0, 1) * 255 + 0.5).astype(np.uint8); h, w, c = a.shape
    head = (b'P6\n%d %d\n255\n' % (w, h)) if c == 3 else (
        b'P7\nWIDTH %d\nHEIGHT %d\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n' % (w, h))
    with open(path, 'wb') as fh: fh.write(head + a.tobytes())

def height_to_normal(h, strength=4.0):      # Sobel, wrap-around keeps tiling seamless
    s = lambda dy, dx: np.roll(np.roll(h, dy, 0), dx, 1)
    gx = (s(1, -1) + 2 * s(0, -1) + s(-1, -1)) - (s(1, 1) + 2 * s(0, 1) + s(-1, 1))
    gy = (s(-1, 1) + 2 * s(-1, 0) + s(-1, -1)) - (s(1, 1) + 2 * s(1, 0) + s(1, -1))
    n = np.dstack([-gx * strength, -gy * strength, np.ones_like(h)])
    return n / np.linalg.norm(n, axis=2, keepdims=True) * 0.5 + 0.5
```

Bottom-up arrays (row index grows with +V) give the OpenGL **+Y-up** green channel glTF needs.
If bumps look inverted under a moving light, flip G; never flip the light.

| Map           | Content                        | Color space | WebP (`cwebp`)              | KTX2 (`toktx --t2 --genmipmap`)                                   |
| ------------- | ------------------------------ | ----------- | --------------------------- | ----------------------------------------------------------------- |
| `color.webp`  | albedo, no baked light         | sRGB        | `-q 84`                     | `--encode etc1s --clevel 4 --qlevel 192 --assign_oetf srgb`       |
| `normal.webp` | tangent normal, +Y             | linear      | `-q 86 -sharp_yuv`          | `--encode uastc --uastc_quality 2 --zcmp 18 --assign_oetf linear` |
| `arm.webp`    | R AO, G roughness, B metalness | linear      | `-q 82`                     | `--encode uastc --zcmp 18 --assign_oetf linear`                   |
| RGBA atlas    | cutout foliage                 | sRGB        | `-q 88 -alpha_q 100 -exact` | `--encode uastc --assign_oetf srgb`                               |

- Albedo stays in physical range (sRGB ~30–240). Normal maps are typically 50–70 % of texture
  bytes: drop them to 512 px or blur the height before Sobel when over budget.
- `-exact` keeps RGB under zero alpha so dilated edge colour survives (see organic reference).
- KTX2 when GPU memory matters (many sets, mobile), WebP when download size dominates. Host
  the Draco, Meshopt and Basis decoders locally so the runtime works offline.

## 7. Export: save `.blend` for grounding, then one GLB + one codec

```python
from pathlib import Path
# Save a gitignored .blend beside build.py (outside --out) for check_grounding.py inspection
out_blend = str(Path(__file__).resolve().with_name('scene.blend'))
bpy.ops.wm.save_as_mainfile(filepath=out_blend)

props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
kw = dict(filepath=out_glb, export_format='GLB', export_yup=True, export_apply=True,
          export_normals=True, export_texcoords=True, export_tangents=False,
          export_vertex_color='ACTIVE', export_all_vertex_colors=False,
          export_materials='EXPORT', export_image_format='NONE', export_gpu_instances=True)
if args.codec == 'draco':
    kw.update(export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
              export_draco_position_quantization=12, export_draco_normal_quantization=10,
              export_draco_texcoord_quantization=10, export_draco_color_quantization=8)
elif 'export_meshopt_compression_enable' in props:      # native in recent 5.x builds
    kw.update(export_meshopt_compression_enable=True)
bpy.ops.export_scene.gltf(**kw)
```

- Save the `.blend` outside `--out` (e.g. `build/<scene>/scene.blend`, gitignored) so
  `check_grounding.py` can inspect it without triggering `check_glb_budget.py`'s stray-`.blend`
  failure inside the shipped asset folder.
- Probe `props` before passing version-specific flags; unknown kwargs abort the export.
- Position quantization 12 bits over a 20 m scene is ~5 mm steps: keep each object's bounds
  tight (export per-object transforms, not one giant world-space mesh) or raise to 14.
- `export_image_format='NONE'` keeps textures external so they cache and swap independently.
- Meshopt alternative: export uncompressed, then `gltfpack -i raw.glb -o scene.glb -cc -kn` or
  `gltf-transform meshopt raw.glb scene.glb`. Never apply Draco and Meshopt to the same file.
- Draco: smallest bytes, slower WASM decode. Meshopt: near-free decode, pairs with brotli/gzip
  transport. Pick one per project and stay consistent.

## 8. Budgets

Default web diorama/prop budget (`project_conventions.asset_budget_mb`, default `<= 3.0 MB`;
override upward — e.g. `8–15 MB` — for multi-room lightmapped ArchViz interiors):

| Scene budget (default ≤ 3.0 MB total) | Target                                 |
| ------------------------------------- | -------------------------------------- |
| GLB geometry                          | 0.6–1.8 MB                             |
| Textures (all sets)                   | 0.8–1.4 MB, ≤ 6 PBR sets + ≤ 3 atlases |
| Headroom                              | ≥ 0.2 MB for iteration                 |

Triangles: hero 30–120 k, prop 0.5–8 k, foliage cluster 50–400; visible ≤ 1.5 M desktop, ≤ 500 k
mobile. Repeats (rocks, posts, trees): link duplicates (`obj.data = shared_mesh`) under one Empty
and export with `export_gpu_instances=True` → `EXT_mesh_gpu_instancing`: one mesh, one draw call.

## 9. Hygiene and the build log

- Gitignore `*.blend`, `*.blend[0-9]*`, `raw-textures/`, `__pycache__/`, `*.py[cod]`; the `.blend`
  is for inspection only. Delete `__pycache__` left by helper imports.
- End every build with a log of each output file in KB plus `[budget] 2.15 MB / 3.00 MB`,
  and `sys.exit(1)` when over: the overflow is caught at build time, not in review.

## 10. Verify

```bash
python3 scripts/check_glb_budget.py <project>/assets/<scene> --limit-mb 3 --max-texture-kb 256
blender -b --factory-startup build/<scene>/scene.blend --python scripts/check_mesh_quality.py -- \
  --allow-open "*leaf*,*terrain*,*water*" --tex-size 1024 --max-tris 1500000
blender -b --factory-startup build/<scene>/scene.blend --python scripts/check_grounding.py -- \
  --support Ground,Terrain --tolerance 0.005 --max-penetration 0.05 --allow-embed "*rock*"
```

The budget audit fails on overflow, stray `.blend`/`.psd`/`.exr`/`__pycache__`, big PNG/JPG and
un- or double-compressed GLBs (warns on extra `COLOR_n`); `check_mesh_quality.py` audits topology,
unapplied scale, UVs, cross-object texel-density ratio (`<= 4×`), vertex-color/AO hygiene, and
polycount/curve faceting; grounding reports FLOATING/PENETRATING/EMBEDDED.

## When to read which reference

| Task                                                                           | Read                                              |
| ------------------------------------------------------------------------------ | ------------------------------------------------- |
| Trees, branches, bark, foliage cards, alpha atlases, grass, kelp, rocks, moss  | `references/organic-and-botanicals.md`            |
| Strata, foundations, cutaways, architecture, bevels, bolts, weathering, rubble | `references/terrain-cutaways-and-hard-surface.md` |
| Geometry Nodes scatter, Cycles baking, LODs, seam/UV2, fauna/fur, rigging/NLA  | `references/characters-fauna-and-animation.md`    |
| Asset folder size, stray files, compression audit                              | `scripts/check_glb_budget.py --help`              |
| Static 6-dimension mesh topology, UV/texel density, AO & polycount audit       | `scripts/check_mesh_quality.py --help`            |
| Floating or sunken props in a `.blend`                                         | `scripts/check_grounding.py --help`               |

## Hand-offs

Briefs and metrics: `vitrine-creative-direction`. Realism targets: `vitrine-lookdev`. Runtime
loading and TSL materials: `vitrine-threejs-webgpu`. Integrity, contact, budget scoring: `vitrine-visual-qa`.
