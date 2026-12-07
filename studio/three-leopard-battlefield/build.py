"""
Vitrine v2 Studio Builder — `Leopard 2A7V — Urban Combat` (`three-leopard-battlefield`)

Headless Blender 5.3.0 pipeline that:
1. Generates crisp 512–1024px WebP PBR texture sets (`color.webp`, `normal.webp`, `arm.webp`)
   under `public/assets/three-leopard-battlefield/textures/`.
2. Builds a museum-grade CAD German Leopard 2A7V Main Battle Tank with named runtime
   articulation pivots (`HullGroup`, `TurretPivot`, `GunBarrelPivot`, `PeriSightPivot`,
   `MG3Pivot`), crumbling multi-layer European brick corner ruin + rebar/girder,
   organic dangling subterranean cutaway roots, submerged crater debris + brass 120mm
   shell casings, and Poly Haven CC0 photogrammetry battlefield props.
3. Bakes 32-ray hemisphere Ambient Occlusion (R) + chipped-metal edge-wear curvature (G)
   + height grime mask (B) into `COLOR_0` vertex colors on every mesh.
4. Exports a single Draco-compressed `public/assets/three-leopard-battlefield/scene.glb`
   (total `public/assets/three-leopard-battlefield/` budget <= 3.0 MB) and renders a
   Workbench clay review sheet PNG.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python studio/three-leopard-battlefield/build.py
"""

import math
import os
import subprocess
import sys
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
STUDIO_PARENT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if STUDIO_PARENT_DIR not in sys.path:
    sys.path.insert(0, STUDIO_PARENT_DIR)
from _shared_botanicals import generate_wild_grass_atlas

OUT_ASSETS_DIR = os.path.join(REPO_ROOT, "public", "assets", "three-leopard-battlefield")
OUT_TEX_DIR = os.path.join(OUT_ASSETS_DIR, "textures")
OUT_GLB_PATH = os.path.join(OUT_ASSETS_DIR, "scene.glb")
OUT_BLEND_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "scene.blend")
POLYHAVEN_CACHE = "/tmp/polyhaven_cache"
REVIEW_PNG = os.environ.get("LEOPARD_CLAY_OUT", "")


# =============================================================================
# PART A — PROCEDURAL HIGH-RES WEBP PBR TEXTURE GENERATOR (NumPy + cwebp)
# =============================================================================
def save_webp(rgb_u8: np.ndarray, out_path: str, quality: int = 82) -> None:
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    h, w, c = rgb_u8.shape
    assert c in (3, 4)
    # Write lossless PPM/PAM to temp file and encode cleanly via cwebp!
    with tempfile.NamedTemporaryFile(suffix=".ppm", delete=False) as tf:
        tmp_ppm = tf.name
        if c == 4:
            rgb = rgb_u8[:, :, :3]
        else:
            rgb = rgb_u8
        header = f"P6\n{w} {h}\n255\n".encode("ascii")
        tf.write(header)
        tf.write(np.ascontiguousarray(rgb, dtype=np.uint8).tobytes())
    try:
        subprocess.run(
            ["cwebp", "-quiet", "-q", str(quality), "-m", "5", tmp_ppm, "-o", out_path],
            check=True,
        )
    finally:
        if os.path.exists(tmp_ppm):
            os.remove(tmp_ppm)


def tileable_fbm(size: int, seed: int, octaves: int = 4, base_freq: int = 4) -> np.ndarray:
    """Fast vectorized seamless periodic fBm heightfield in [0, 1]."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((size, size), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    for oct_i in range(octaves):
        freq = base_freq * (1 << oct_i)
        grid = rng.random((freq, freq), dtype=np.float32)
        ys = (np.arange(size, dtype=np.float32) / size) * freq
        xs = (np.arange(size, dtype=np.float32) / size) * freq
        y0 = np.floor(ys).astype(np.int32) % freq
        x0 = np.floor(xs).astype(np.int32) % freq
        y1 = (y0 + 1) % freq
        x1 = (x0 + 1) % freq
        ty = ys - np.floor(ys)
        tx = xs - np.floor(xs)
        sy = ty * ty * (3.0 - 2.0 * ty)
        sx = tx * tx * (3.0 - 2.0 * tx)
        c00 = grid[np.ix_(y0, x0)]
        c10 = grid[np.ix_(y0, x1)]
        c01 = grid[np.ix_(y1, x0)]
        c11 = grid[np.ix_(y1, x1)]
        top = c00 * (1.0 - sx[None, :]) + c10 * sx[None, :]
        bot = c01 * (1.0 - sx[None, :]) + c11 * sx[None, :]
        acc += (top * (1.0 - sy[:, None]) + bot * sy[:, None]) * amp
        norm += amp
        amp *= 0.5
    return np.clip(acc / max(norm, 1e-5), 0.0, 1.0)


def height_to_normal_u8(h: np.ndarray, strength: float = 3.2) -> np.ndarray:
    dx = (np.roll(h, 1, axis=1) - np.roll(h, -1, axis=1)) * strength
    dy = (np.roll(h, 1, axis=0) - np.roll(h, -1, axis=0)) * strength
    dz = np.ones_like(h)
    inv_len = 1.0 / np.sqrt(dx * dx + dy * dy + dz * dz)
    nx = np.clip((dx * inv_len) * 0.5 + 0.5, 0.0, 1.0)
    ny = np.clip((dy * inv_len) * 0.5 + 0.5, 0.0, 1.0)
    nz = np.clip((dz * inv_len) * 0.5 + 0.5, 0.0, 1.0)
    return np.stack([nx * 255, ny * 255, nz * 255], axis=-1).astype(np.uint8)


def pack_arm_u8(ao: np.ndarray, rough: np.ndarray, metal: np.ndarray) -> np.ndarray:
    """Pack glTF/Three.js ARM map: R=AO, G=Roughness, B=Metalness."""
    r = np.clip(ao, 0.0, 1.0) * 255.0
    g = np.clip(rough, 0.0, 1.0) * 255.0
    b = np.clip(metal, 0.0, 1.0) * 255.0
    return np.stack([r, g, b], axis=-1).astype(np.uint8)


def generate_all_pbr_textures() -> None:
    print("[TEX] Generating crisp WebP PBR texture sets...")

    # 1. NATO 3-Tone CARC Weathered Armor (1024px) — weld seams, armor plates, micro-pitting & chips
    sz = 1024
    n_brown = tileable_fbm(sz, 101, octaves=4, base_freq=3)
    n_black = tileable_fbm(sz, 202, octaves=4, base_freq=4)
    n_micro = tileable_fbm(sz, 303, octaves=5, base_freq=16)
    n_streak = tileable_fbm(sz, 404, octaves=3, base_freq=8)
    # Armor panel weld seams every 256px
    idx = np.arange(sz)
    seam_x = (idx % 256) < 3
    seam_y = (idx % 256) < 3
    seam = np.logical_or(seam_x[None, :], seam_y[:, None]).astype(np.float32)

    bronze = np.array([62.0, 74.0, 52.0], dtype=np.float32)
    brown = np.array([76.0, 58.0, 42.0], dtype=np.float32)
    black = np.array([29.0, 32.0, 31.0], dtype=np.float32)
    m_brown = np.clip((n_brown - 0.50) * 6.5, 0.0, 1.0)[..., None]
    m_black = np.clip((n_black - 0.58) * 7.0, 0.0, 1.0)[..., None]
    col = bronze * (1.0 - m_brown) + brown * m_brown
    col = col * (1.0 - m_black) + black * m_black
    # Subtle rain grime & steel micro-pitting
    col = col * (0.86 + 0.24 * n_micro[..., None]) - seam[..., None] * 24.0
    # Fine chipped-paint steel flecks along seam borders
    chip_mask = ((n_micro > 0.78) & (n_streak > 0.62)).astype(np.float32)
    col = col * (1.0 - chip_mask[..., None] * 0.55) + np.array([138.0, 144.0, 150.0]) * (chip_mask[..., None] * 0.55)
    col_u8 = np.clip(col, 0, 255).astype(np.uint8)
    h_armor = np.clip(0.5 + (n_micro - 0.5) * 0.35 - seam * 0.42, 0.0, 1.0)
    ao_armor = np.clip(1.0 - seam * 0.45 - (1.0 - n_micro) * 0.14, 0.25, 1.0)
    rgh_armor = np.clip(0.68 + (n_streak - 0.5) * 0.18 - chip_mask * 0.36, 0.28, 0.92)
    mtl_armor = np.clip(0.18 + chip_mask * 0.68, 0.0, 0.92)
    d = os.path.join(OUT_TEX_DIR, "nato_armor")
    save_webp(col_u8, os.path.join(d, "color.webp"), 82)
    save_webp(height_to_normal_u8(h_armor, 2.8), os.path.join(d, "normal.webp"), 84)
    save_webp(pack_arm_u8(ao_armor, rgh_armor, mtl_armor), os.path.join(d, "arm.webp"), 80)

    # 2. Torn Rain-Darkened European Asphalt (1024px) — multi-scale crushed stone grit + jagged tar cracks!
    sz = 1024
    n_agg_coarse = tileable_fbm(sz, 501, octaves=4, base_freq=28)
    n_agg_fine = tileable_fbm(sz, 505, octaves=4, base_freq=96)
    n_fleck = tileable_fbm(sz, 506, octaves=2, base_freq=128)
    n_patch = tileable_fbm(sz, 502, octaves=4, base_freq=4)
    n_cr1 = tileable_fbm(sz, 503, octaves=5, base_freq=6)
    n_cr2 = tileable_fbm(sz, 504, octaves=5, base_freq=10)
    # Sharp ridged fracture cracks + secondary spider cracks with tar-seal shoulders
    crack1 = np.clip(1.0 - np.abs(n_cr1 - 0.5) * 34.0, 0.0, 1.0)
    crack2 = np.clip(1.0 - np.abs(n_cr2 - 0.5) * 40.0, 0.0, 1.0) * 0.72
    cracks = np.maximum(crack1, crack2)
    tar_halo = np.clip(1.0 - np.abs(n_cr1 - 0.5) * 11.0, 0.0, 1.0) * 0.45
    quartz_fleck = np.clip((n_fleck - 0.66) * 4.5, 0.0, 1.0)
    base_asph = (
        28.0
        + n_agg_coarse * 24.0
        + (n_agg_fine - 0.5) * 26.0
        + quartz_fleck * 28.0
        + (n_patch - 0.5) * 16.0
        - tar_halo * 12.0
        - cracks * 28.0
    )
    col_asph = np.stack([base_asph * 0.97, base_asph * 1.00, base_asph * 1.06], axis=-1)
    h_asph = np.clip(
        0.54 + (n_agg_coarse - 0.5) * 0.28 + (n_agg_fine - 0.5) * 0.34 + quartz_fleck * 0.14 - cracks * 0.56,
        0.0,
        1.0,
    )
    ao_asph = np.clip(1.0 - cracks * 0.74 - (1.0 - n_agg_fine) * 0.20, 0.18, 1.0)
    rgh_asph = np.clip(
        0.78 + (n_agg_fine - 0.5) * 0.20 + cracks * 0.14 - tar_halo * 0.22 - (n_patch > 0.60) * 0.18,
        0.42,
        0.96,
    )
    mtl_asph = np.full((sz, sz), 0.03, dtype=np.float32)
    d = os.path.join(OUT_TEX_DIR, "asphalt")
    save_webp(np.clip(col_asph, 0, 255).astype(np.uint8), os.path.join(d, "color.webp"), 78)
    save_webp(height_to_normal_u8(h_asph, 5.2), os.path.join(d, "normal.webp"), 74)
    save_webp(pack_arm_u8(ao_asph, rgh_asph, mtl_asph), os.path.join(d, "arm.webp"), 78)

    # 3. Crisp Weathered European Running-Bond Red/Charred Brick Masonry (1024px — pure brick courses, zero baked plaster blur!)
    sz = 1024
    n_grit = tileable_fbm(sz, 601, octaves=5, base_freq=24)
    n_clay = tileable_fbm(sz, 603, octaves=4, base_freq=8)
    n_chip = tileable_fbm(sz, 604, octaves=4, base_freq=32)
    yy, xx = np.mgrid[0:sz, 0:sz]
    # 32 courses tall x 12 bricks wide per tile with authentic recessed mortar joints + chipped brick bevels
    row_h = 32
    brick_w = 84
    row = yy // row_h
    local_y = yy % row_h
    shifted_x = (xx + (row % 2) * (brick_w // 2)) % sz
    col_id = shifted_x // brick_w
    local_x = shifted_x % brick_w

    # Organic slightly wobbly mortar joint edges from chip noise
    jitter = ((n_chip - 0.5) * 2.4)
    mortar_y = (local_y.astype(np.float32) + jitter < 4.0) | (local_y.astype(np.float32) + jitter > row_h - 1.5)
    mortar_x = (local_x.astype(np.float32) + jitter < 4.0) | (local_x.astype(np.float32) + jitter > brick_w - 1.5)
    mortar = mortar_y | mortar_x
    # Soft brick edge chamfer (bevel into mortar)
    edge_dist = np.minimum(
        np.minimum(local_y.astype(np.float32), (row_h - local_y).astype(np.float32)),
        np.minimum(local_x.astype(np.float32), (brick_w - local_x).astype(np.float32)),
    )
    brick_bevel = np.clip((edge_dist - 3.0) / 5.5, 0.0, 1.0)

    # Rich per-brick kiln color diversity (terracotta, burnt umber, smoky clinker, dusty ochre)
    h_seed1 = ((row * 37 + col_id * 73 + (row * col_id * 11)) % 29) / 29.0
    h_seed2 = ((row * 53 + col_id * 19 + 7) % 23) / 23.0
    clinker = (h_seed2 > 0.80).astype(np.float32)
    ochre_b = (h_seed2 < 0.18).astype(np.float32)
    br_r = 92.0 + h_seed1 * 56.0 + ochre_b * 24.0 - clinker * 42.0 + (n_grit - 0.5) * 32.0 + (n_clay - 0.5) * 20.0
    br_g = 52.0 + h_seed1 * 28.0 + ochre_b * 22.0 - clinker * 22.0 + (n_grit - 0.5) * 22.0 + (n_clay - 0.5) * 14.0
    br_b = 40.0 + h_seed1 * 20.0 + ochre_b * 12.0 - clinker * 16.0 + (n_grit - 0.5) * 18.0 + (n_clay - 0.5) * 10.0
    brick_rgb = np.stack([br_r, br_g, br_b], axis=-1) * (0.80 + 0.22 * brick_bevel[..., None])

    # Recessed sandy-grey weathered lime mortar
    mortar_base = 88.0 + (n_grit - 0.5) * 28.0 + (n_clay - 0.5) * 18.0
    mortar_rgb = np.stack([mortar_base * 1.02, mortar_base * 0.99, mortar_base * 0.92], axis=-1)
    col_mas = np.where(mortar[..., None], mortar_rgb, brick_rgb)

    h_mas = np.where(
        mortar,
        0.14 + (n_grit - 0.5) * 0.14,
        0.48 + brick_bevel * 0.34 + (n_grit - 0.5) * 0.22 + (h_seed1 - 0.5) * 0.10,
    )
    h_mas = np.clip(h_mas, 0.0, 1.0)
    ao_mas = np.clip(
        np.where(mortar, 0.42 + n_grit * 0.18, 0.68 + brick_bevel * 0.30 - (1.0 - n_grit) * 0.18),
        0.22,
        1.0,
    )
    rgh_mas = np.clip(np.where(mortar, 0.94, 0.80 + (n_grit - 0.5) * 0.18 - clinker * 0.14), 0.60, 0.98)
    mtl_mas = np.full((sz, sz), 0.02, dtype=np.float32)
    d = os.path.join(OUT_TEX_DIR, "masonry")
    save_webp(np.clip(col_mas, 0, 255).astype(np.uint8), os.path.join(d, "color.webp"), 80)
    save_webp(height_to_normal_u8(h_mas, 5.8), os.path.join(d, "normal.webp"), 82)
    save_webp(pack_arm_u8(ao_mas, rgh_mas, mtl_mas), os.path.join(d, "arm.webp"), 78)

    # 4. Weathered Chipped Architectural Concrete (512px) — formwork seams, aggregate pitting & hairline cracks
    sz = 512
    n_c1 = tileable_fbm(sz, 701, octaves=5, base_freq=8)
    n_c2 = tileable_fbm(sz, 702, octaves=5, base_freq=32)
    n_ccr = tileable_fbm(sz, 703, octaves=4, base_freq=6)
    yy_c, xx_c = np.mgrid[0:sz, 0:sz]
    form_seam = ((yy_c % 128) < 2).astype(np.float32) * 0.65 + ((xx_c % 256) < 2).astype(np.float32) * 0.45
    pits = np.clip((0.26 - n_c2) * 5.0, 0.0, 1.0)
    hairline = np.clip(1.0 - np.abs(n_ccr - 0.5) * 38.0, 0.0, 1.0)
    c_val = 104.0 + (n_c1 - 0.5) * 44.0 + (n_c2 - 0.5) * 32.0 - pits * 36.0 - hairline * 34.0 - form_seam * 22.0
    col_conc = np.stack([c_val * 1.01, c_val * 0.99, c_val * 0.95], axis=-1)
    h_conc = np.clip(0.58 + (n_c2 - 0.5) * 0.40 - pits * 0.44 - hairline * 0.42 - form_seam * 0.25, 0.0, 1.0)
    ao_conc = np.clip(1.0 - pits * 0.50 - hairline * 0.55 - form_seam * 0.30 - (1.0 - n_c1) * 0.24, 0.20, 1.0)
    rgh_conc = np.clip(0.80 + (n_c2 - 0.5) * 0.20 + pits * 0.14 - (n_c1 > 0.62) * 0.12, 0.58, 0.98)
    mtl_conc = np.full((sz, sz), 0.03, dtype=np.float32)
    d = os.path.join(OUT_TEX_DIR, "concrete")
    save_webp(np.clip(col_conc, 0, 255).astype(np.uint8), os.path.join(d, "color.webp"), 82)
    save_webp(height_to_normal_u8(h_conc, 4.8), os.path.join(d, "normal.webp"), 84)
    save_webp(pack_arm_u8(ao_conc, rgh_conc, mtl_conc), os.path.join(d, "arm.webp"), 80)

    # 5. Scorched & Rusted Gunmetal Steel (512px)
    sz = 512
    n_rust = tileable_fbm(sz, 801, octaves=4, base_freq=6)
    n_fine = tileable_fbm(sz, 802, octaves=5, base_freq=20)
    rust_m = np.clip((n_rust - 0.54) * 5.0, 0.0, 1.0)[..., None]
    steel_rgb = np.array([58.0, 64.0, 70.0]) * (0.85 + 0.30 * n_fine[..., None])
    rust_rgb = np.array([104.0, 56.0, 32.0]) * (0.80 + 0.36 * n_fine[..., None])
    col_st = steel_rgb * (1.0 - rust_m) + rust_rgb * rust_m
    h_st = np.clip(0.5 + (n_fine - 0.5) * 0.28 + rust_m[:, :, 0] * 0.24, 0.0, 1.0)
    ao_st = np.clip(1.0 - (1.0 - n_fine) * 0.24, 0.3, 1.0)
    rgh_st = np.clip(0.42 + rust_m[:, :, 0] * 0.44 + (n_fine - 0.5) * 0.12, 0.28, 0.94)
    mtl_st = np.clip(0.76 - rust_m[:, :, 0] * 0.56, 0.12, 0.88)
    d = os.path.join(OUT_TEX_DIR, "steel")
    save_webp(np.clip(col_st, 0, 255).astype(np.uint8), os.path.join(d, "color.webp"), 82)
    save_webp(height_to_normal_u8(h_st, 2.8), os.path.join(d, "normal.webp"), 84)
    save_webp(pack_arm_u8(ao_st, rgh_st, mtl_st), os.path.join(d, "arm.webp"), 80)

    # 6. Urban Sub-Surface Gravel, Soil & Crushed Brick Strata (512px)
    sz = 512
    n_peb = tileable_fbm(sz, 901, octaves=5, base_freq=24)
    n_lay = tileable_fbm(sz, 902, octaves=3, base_freq=5)
    brick_fleck = ((n_peb > 0.72) & (n_lay > 0.54)).astype(np.float32)[..., None]
    soil_rgb = np.array([62.0, 52.0, 44.0]) * (0.68 + 0.62 * n_peb[..., None])
    brick_fl_rgb = np.array([112.0, 62.0, 46.0])
    col_str = soil_rgb * (1.0 - brick_fleck * 0.75) + brick_fl_rgb * (brick_fleck * 0.75)
    h_str = np.clip(n_peb * 0.82 + n_lay * 0.18, 0.0, 1.0)
    ao_str = np.clip(0.35 + n_peb * 0.65, 0.2, 1.0)
    rgh_str = np.clip(0.86 + (1.0 - n_peb) * 0.12, 0.72, 0.98)
    mtl_str = np.full((sz, sz), 0.02, dtype=np.float32)
    d = os.path.join(OUT_TEX_DIR, "strata")
    save_webp(np.clip(col_str, 0, 255).astype(np.uint8), os.path.join(d, "color.webp"), 80)
    save_webp(height_to_normal_u8(h_str, 4.4), os.path.join(d, "normal.webp"), 84)
    save_webp(pack_arm_u8(ao_str, rgh_str, mtl_str), os.path.join(d, "arm.webp"), 80)

    # 7. Woven Burlap Cloth Sandbags (512px)
    sz = 512
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32)
    weave = (np.sin(xx * 0.85) * np.cos(yy * 0.85)) * 0.5 + 0.5
    n_bag = tileable_fbm(sz, 951, octaves=4, base_freq=8)
    col_bag = np.stack([
        118.0 + weave * 20.0 + (n_bag - 0.5) * 28.0,
        106.0 + weave * 18.0 + (n_bag - 0.5) * 24.0,
        84.0 + weave * 14.0 + (n_bag - 0.5) * 20.0,
    ], axis=-1)
    h_bag = np.clip(0.35 + weave * 0.45 + (n_bag - 0.5) * 0.22, 0.0, 1.0)
    ao_bag = np.clip(0.65 + weave * 0.35, 0.4, 1.0)
    rgh_bag = np.clip(0.90 + (n_bag - 0.5) * 0.08, 0.78, 0.98)
    mtl_bag = np.full((sz, sz), 0.01, dtype=np.float32)
    d = os.path.join(OUT_TEX_DIR, "burlap")
    save_webp(np.clip(col_bag, 0, 255).astype(np.uint8), os.path.join(d, "color.webp"), 80)
    save_webp(height_to_normal_u8(h_bag, 3.0), os.path.join(d, "normal.webp"), 82)
    save_webp(pack_arm_u8(ao_bag, rgh_bag, mtl_bag), os.path.join(d, "arm.webp"), 78)


# =============================================================================
# PART B — BLENDER 5.3 HARD-SURFACE & ORGANIC MESH PRIMITIVES
# =============================================================================
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mesh_obj(name: str, bm: bmesh.types.BMesh, smooth: bool = False) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    set_smooth(obj, smooth)
    return obj


def set_smooth(obj: bpy.types.Object, smooth: bool = True):
    mesh = obj.data
    n_polys = len(mesh.polygons)
    if n_polys > 0:
        mesh.polygons.foreach_set("use_smooth", [smooth] * n_polys)


def add_bevel(obj: bpy.types.Object, width: float = 0.014, segments: int = 2, angle_deg: float = 28.0):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(angle_deg)
    mod.use_clamp_overlap = True
    return mod


def make_box(
    name: str,
    size: tuple[float, float, float],
    center: tuple[float, float, float] = (0.0, 0.0, 0.0),
    rot_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
    bevel: float = 0.01,
    bevel_seg: int = 2,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if any(abs(a) > 1e-5 for a in rot_deg):
        rmat = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ").to_matrix()
        bmesh.ops.rotate(bm, matrix=rmat, verts=bm.verts)
    bmesh.ops.translate(bm, vec=center, verts=bm.verts)
    ob = make_mesh_obj(name, bm, smooth=False)
    if bevel > 0.0:
        add_bevel(ob, bevel, bevel_seg)
    return ob


def make_cylinder(
    name: str,
    r1: float,
    r2: float,
    depth: float,
    segments: int = 16,
    center: tuple[float, float, float] = (0.0, 0.0, 0.0),
    rot_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
    bevel: float = 0.0,
    smooth: bool = True,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=r1,
        radius2=r2,
        depth=depth,
    )
    if any(abs(a) > 1e-5 for a in rot_deg):
        rmat = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ").to_matrix()
        bmesh.ops.rotate(bm, matrix=rmat, verts=bm.verts)
    bmesh.ops.translate(bm, vec=center, verts=bm.verts)
    ob = make_mesh_obj(name, bm, smooth=smooth)
    if bevel > 0.0:
        add_bevel(ob, bevel, 2, 35.0)
    return ob


def make_extruded_profile_x(
    name: str,
    profile_yz: list[tuple[float, float]],
    x_min: float,
    x_max: float,
    bevel: float = 0.015,
    bevel_seg: int = 2,
) -> bpy.types.Object:
    bm = bmesh.new()
    v_left = [bm.verts.new((x_min, y, z)) for (y, z) in profile_yz]
    v_right = [bm.verts.new((x_max, y, z)) for (y, z) in profile_yz]
    bm.faces.new(v_right)
    bm.faces.new(list(reversed(v_left)))
    n = len(profile_yz)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((v_left[i], v_right[i], v_right[j], v_left[j]))
    ob = make_mesh_obj(name, bm, smooth=False)
    if bevel > 0.0:
        add_bevel(ob, bevel, bevel_seg, 24.0)
    return ob


def make_extruded_profile_z(
    name: str,
    profile_xy: list[tuple[float, float]],
    z_min: float,
    z_max: float,
    bevel: float = 0.015,
    bevel_seg: int = 2,
) -> bpy.types.Object:
    bm = bmesh.new()
    v_bot = [bm.verts.new((x, y, z_min)) for (x, y) in profile_xy]
    v_top = [bm.verts.new((x, y, z_max)) for (x, y) in profile_xy]
    bm.faces.new(v_top)
    bm.faces.new(list(reversed(v_bot)))
    n = len(profile_xy)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((v_bot[i], v_bot[j], v_top[j], v_top[i]))
    ob = make_mesh_obj(name, bm, smooth=False)
    if bevel > 0.0:
        add_bevel(ob, bevel, bevel_seg, 24.0)
    return ob


def create_loft_mesh(
    name: str,
    rings: list[list[tuple[float, float, float]]],
    cap_start: bool = True,
    cap_end: bool = True,
    smooth: bool = True,
) -> bpy.types.Object:
    bm = bmesh.new()
    bm_rings = [[bm.verts.new(p) for p in ring] for ring in rings]
    bm.verts.ensure_lookup_table()
    n_seg = len(rings[0])
    for r in range(len(bm_rings) - 1):
        r0, r1 = bm_rings[r], bm_rings[r + 1]
        for s in range(n_seg):
            sn = (s + 1) % n_seg
            try:
                bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            except ValueError:
                pass
    if cap_start and len(bm_rings) > 0:
        center = sum((v.co for v in bm_rings[0]), Vector()) / n_seg
        vc = bm.verts.new(center)
        r0 = bm_rings[0]
        for s in range(n_seg):
            sn = (s + 1) % n_seg
            try:
                bm.faces.new((vc, r0[sn], r0[s]))
            except ValueError:
                pass
    if cap_end and len(bm_rings) > 0:
        center = sum((v.co for v in bm_rings[-1]), Vector()) / n_seg
        vc = bm.verts.new(center)
        rl = bm_rings[-1]
        for s in range(n_seg):
            sn = (s + 1) % n_seg
            try:
                bm.faces.new((vc, rl[s], rl[sn]))
            except ValueError:
                pass
    return make_mesh_obj(name, bm, smooth=smooth)


def create_tube_along_curve(
    name: str,
    points: list[tuple[float, float, float]],
    radii: list[float],
    n_seg: int = 10,
    cap_start: bool = True,
    cap_end: bool = True,
    smooth: bool = True,
) -> bpy.types.Object:
    vecs = [Vector(p) for p in points]
    rings = []
    prev_n = None
    for i, p in enumerate(vecs):
        if i == 0:
            t = (vecs[1] - vecs[0]).normalized()
        elif i == len(vecs) - 1:
            t = (vecs[-1] - vecs[-2]).normalized()
        else:
            t = (vecs[i + 1] - vecs[i - 1]).normalized()
        if t.length < 1e-6:
            t = Vector((0, 0, 1))
        if prev_n is None:
            ref = Vector((1, 0, 0)) if abs(t.x) < 0.85 else Vector((0, 1, 0))
            n = t.cross(ref).normalized()
        else:
            n = prev_n - t * prev_n.dot(t)
            if n.length < 1e-5:
                ref = Vector((1, 0, 0)) if abs(t.x) < 0.85 else Vector((0, 1, 0))
                n = t.cross(ref).normalized()
            else:
                n.normalize()
        prev_n = n
        b = t.cross(n).normalized()
        r = radii[i]
        ring = []
        for s in range(n_seg):
            a = (s / n_seg) * math.tau
            pt = p + n * (math.cos(a) * r) + b * (math.sin(a) * r)
            ring.append((pt.x, pt.y, pt.z))
        rings.append(ring)
    return create_loft_mesh(name, rings, cap_start=cap_start, cap_end=cap_end, smooth=smooth)


def join_objects(name: str, objs: list[bpy.types.Object], smooth: bool | None = None) -> bpy.types.Object:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    bm_merged = bmesh.new()
    for ob in objs:
        eval_ob = ob.evaluated_get(depsgraph)
        me = eval_ob.to_mesh()
        me.transform(ob.matrix_world)
        bm_merged.from_mesh(me)
        eval_ob.to_mesh_clear()
        bpy.data.objects.remove(ob, do_unlink=True)
    mesh = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm_merged, faces=bm_merged.faces)
    bm_merged.normal_update()
    bm_merged.to_mesh(mesh)
    bm_merged.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if smooth is not None:
        set_smooth(obj, smooth)
    return obj


def import_polyhaven_mesh(
    asset_id: str,
    out_name: str,
    target_height: float | None = None,
    target_max_dim: float | None = None,
    target_tris: int = 2000,
    rot_z_deg: float = 0.0,
    bend_streetlamp: bool = False,
) -> bpy.types.Object:
    asset_dir = os.path.join(POLYHAVEN_CACHE, asset_id)
    gltf_files = [f for f in os.listdir(asset_dir) if f.endswith(".gltf") or f.endswith(".glb")]
    if not gltf_files:
        raise FileNotFoundError(f"No glTF found for {asset_id} in {asset_dir}")
    filepath = os.path.join(asset_dir, gltf_files[0])

    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=filepath)
    imported = [ob for ob in bpy.data.objects if ob not in existing]
    bpy.context.view_layer.update()

    depsgraph = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new()
    for ob in imported:
        if ob.type == "MESH":
            eval_ob = ob.evaluated_get(depsgraph)
            me = eval_ob.to_mesh()
            me.transform(ob.matrix_world)
            bm.from_mesh(me)
            eval_ob.to_mesh_clear()
    for ob in imported:
        bpy.data.objects.remove(ob, do_unlink=True)

    # Weld glTF UV-seam split vertices so Poly Haven shells are manifold before scaling & decimation
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
    # Fill small open holes (e.g., underside of photogrammetry rocks/barriers) if present
    boundary_edges = [e for e in bm.edges if e.is_boundary]
    if boundary_edges:
        bmesh.ops.holes_fill(bm, edges=boundary_edges, sides=0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    if abs(rot_z_deg) > 1e-4:
        bmesh.ops.rotate(bm, matrix=Matrix.Rotation(math.radians(rot_z_deg), 3, "Z"), verts=bm.verts)

    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    cx, cy, zmin = 0.5 * (min(xs) + max(xs)), 0.5 * (min(ys) + max(ys)), min(zs)
    bmesh.ops.translate(bm, vec=(-cx, -cy, -zmin), verts=bm.verts)

    sx, sy, sz = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
    scale_f = 1.0
    if target_height is not None and sz > 1e-5:
        scale_f = target_height / sz
    elif target_max_dim is not None and max(sx, sy, sz) > 1e-5:
        scale_f = target_max_dim / max(sx, sy, sz)
    if abs(scale_f - 1.0) > 1e-5:
        bmesh.ops.scale(bm, vec=(scale_f, scale_f, scale_f), verts=bm.verts)

    if bend_streetlamp:
        bend_start_z = 0.78
        bend_angle = math.radians(21.0)
        for v in bm.verts:
            if v.co.z > bend_start_z:
                dz = v.co.z - bend_start_z
                t = min(1.0, dz / 0.55)
                ang = bend_angle * (0.5 * t + 0.5) if dz > 0.55 else bend_angle * 0.5 * t * t
                v.co.x = v.co.x + math.sin(ang) * dz
                v.co.z = bend_start_z + math.cos(ang) * dz

    ob = make_mesh_obj(out_name, bm, smooth=True)
    tri_est = sum(max(1, len(p.vertices) - 2) for p in ob.data.polygons)
    if tri_est > target_tris:
        mod = ob.modifiers.new("Decimate", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = max(0.002, min(1.0, target_tris / float(tri_est)))
        mod.use_collapse_triangulate = True
        bpy.context.view_layer.update()
        ob = join_objects(out_name, [ob], smooth=True)
    return ob


# =============================================================================
# PART C — MUSEUM-GRADE LEOPARD 2A7V MBT (with crisp seams, bolts, louvers & cables!)
#   Built facing +Y in Blender, rotated 180° around Z before GLB export so
#   standard glTF Y-up export maps Blender (x, y, z) -> Three.js (-x, z, y)!
# =============================================================================
def build_leopard_hull() -> dict[str, bpy.types.Object]:
    armor_parts: list[bpy.types.Object] = []
    dark_parts: list[bpy.types.Object] = []

    hull_profile = [
        (-2.58, 0.42), (-2.62, 0.68), (-2.54, 1.07), (-0.82, 1.07),
        (-0.70, 1.02), (1.54, 1.02), (2.60, 0.74), (2.64, 0.70),
        (2.58, 0.59), (2.08, 0.34), (-2.22, 0.34),
    ]
    armor_parts.append(make_extruded_profile_x("hl_core", hull_profile, -0.90, 0.90, bevel=0.018, bevel_seg=2))

    sponson_profile = [
        (-2.58, 0.72), (-2.52, 1.05), (-0.82, 1.05), (-0.70, 1.00),
        (1.42, 1.00), (2.56, 0.78), (2.58, 0.68), (2.15, 0.66), (-2.55, 0.66),
    ]
    for side in (-1, 1):
        x0, x1 = (0.86, 1.25) if side > 0 else (-1.25, -0.86)
        armor_parts.append(make_extruded_profile_x(f"hl_sponson_{side}", sponson_profile, x0, x1, bevel=0.014, bevel_seg=2))

    # Heavy Ballistic Side Skirts (Kettenblenden) + Hinge Clasps + Hex Bolt Fasteners + Authentic Battle Gaps/Dents!
    for side in (-1, 1):
        front_panel_y = [(1.90, 2.48), (1.26, 1.84), (0.62, 1.20)]
        for idx, (ya, yb) in enumerate(front_panel_y):
            cy, ly = 0.5 * (ya + yb), yb - ya
            # Raised lower hem so dual roadwheels, idler & tracks read unmistakably beneath the armored skirts!
            z_bot = 0.44 if idx == 0 else 0.39
            z_top = 0.90 if idx == 0 else 0.95
            h = z_top - z_bot
            # Subtle authentic combat wear: slight outward cant on front-right panel #1
            dent_y = side * (6.2 + (2.4 if (side == -1 and idx == 1) else 0.0))
            dent_x = 1.6 if (side == -1 and idx == 1) else 0.0
            armor_parts.append(
                make_box(f"hl_fskirt_{side}_{idx}", (0.124, ly, h), (side * 1.280, cy, z_bot + h * 0.5), rot_deg=(dent_x, dent_y, 0.0), bevel=0.015)
            )
            armor_parts.append(
                make_box(f"hl_fhinge_{side}_{idx}", (0.06, 0.13, 0.055), (side * 1.245, cy, z_top + 0.02), bevel=0.006)
            )
            for by_off in (-0.20, 0.0, 0.20):
                dark_parts.append(
                    make_cylinder(f"hl_sbolt_{side}_{idx}_{by_off}", 0.016, 0.016, 0.032, 6, (side * 1.342, cy + by_off, z_top - 0.085), rot_deg=(0.0, 90.0, 0.0), smooth=False)
                )
            # Lower rubberized skirt wear strip
            dark_parts.append(
                make_box(f"hl_frub_{side}_{idx}", (0.052, ly * 0.94, 0.058), (side * 1.275, cy, z_bot - 0.01), rot_deg=(dent_x, dent_y, 0.0), bevel=0.005)
            )

        rear_panel_y = [(-0.08, 0.54), (-0.82, -0.16), (-1.58, -0.90), (-2.34, -1.66)]
        for idx, (ya, yb) in enumerate(rear_panel_y):
            cy, ly = 0.5 * (ya + yb), yb - ya
            # Authentic battle-damaged gap & slight bend on one rear skirt panel exposing roadwheels & tracks
            is_dented = (side == 1 and idx == 2) or (side == -1 and idx == 1)
            r_cant = side * (3.2 + (4.5 if is_dented else 0.0))
            r_pitch = -2.2 if is_dented else 0.0
            armor_parts.append(
                make_box(f"hl_rskirt_{side}_{idx}", (0.066, ly, 0.49), (side * 1.258, cy, 0.675), rot_deg=(r_pitch, r_cant, 0.0), bevel=0.010)
            )
            dark_parts.append(
                make_box(f"hl_rtrim_{side}_{idx}", (0.070, ly * 0.94, 0.052), (side * 1.262, cy, 0.43), rot_deg=(r_pitch, r_cant, 0.0), bevel=0.005)
            )

        armor_parts.append(make_box(f"hl_mudflap_{side}", (0.42, 0.18, 0.14), (side * 1.04, 2.60, 0.72), rot_deg=(-22.0, 0.0, 0.0), bevel=0.01))
        dark_parts.append(make_box(f"hl_mudrub_{side}", (0.40, 0.04, 0.28), (side * 1.04, 2.65, 0.53), rot_deg=(8.0, 0.0, 0.0), bevel=0.006))
        dark_parts.append(make_box(f"hl_rmud_{side}", (0.42, 0.04, 0.26), (side * 1.04, -2.59, 0.56), rot_deg=(-14.0, 0.0, 0.0), bevel=0.006))

        # Headlight armored cages + lens + blackout marker hood
        armor_parts.append(make_box(f"hl_hguard_{side}", (0.19, 0.17, 0.14), (side * 1.06, 2.34, 0.89), bevel=0.01))
        dark_parts.append(make_cylinder(f"hl_hlens_{side}", 0.048, 0.048, 0.06, 12, (side * 1.06, 2.41, 0.89), rot_deg=(90.0, 0.0, 0.0)))
        dark_parts.append(create_tube_along_curve(f"hl_mir_{side}", [(side * 1.18, 2.15, 0.92), (side * 1.24, 2.18, 1.14), (side * 1.26, 2.16, 1.24)], [0.011, 0.010, 0.009], n_seg=6))

        # Forged front & rear tow shackles + rear sponson stowage boxes with latches
        dark_parts.append(make_box(f"hl_towf_{side}", (0.085, 0.22, 0.105), (side * 0.68, 2.65, 0.63), bevel=0.012))
        dark_parts.append(make_box(f"hl_towr_{side}", (0.085, 0.18, 0.095), (side * 0.68, -2.64, 0.62), bevel=0.012))
        armor_parts.append(make_box(f"hl_stow_{side}", (0.30, 1.15, 0.19), (side * 1.06, -1.55, 1.14), bevel=0.012))
        for cl_y in (-1.92, -1.55, -1.18):
            dark_parts.append(make_box(f"hl_clasp_{side}_{cl_y}", (0.032, 0.06, 0.08), (side * 1.22, cl_y, 1.14), bevel=0.004))

        for rri, rry in enumerate((-1.45, -0.15, 1.15)):
            dark_parts.append(make_cylinder(f"hl_ret_{side}_{rri}", 0.09, 0.09, 0.26, 16, (side * 1.02, rry, 0.63), rot_deg=(0.0, 90.0, 0.0), smooth=True))
        # Sculpted dual-disc Front Idler Wheel with recessed rim & hub!
        for ox in (-0.085, 0.085):
            dark_parts.append(make_cylinder(f"hl_idler_d_{side}_{ox}", 0.252, 0.252, 0.068, 24, (side * 1.02 + ox, 2.34, 0.50), rot_deg=(0.0, 90.0, 0.0), bevel=0.010, smooth=True))
        dark_parts.append(make_cylinder(f"hl_idler_hub_{side}", 0.115, 0.105, 0.28, 16, (side * 1.02, 2.34, 0.50), rot_deg=(0.0, 90.0, 0.0), bevel=0.008, smooth=True))

    # Driver's sliding hatch & 3 armored periscopes seated FLUSH on horizontal deck & glacis crest!
    armor_parts.append(make_box("hl_drv_hatch", (0.44, 0.38, 0.055), (0.42, 1.32, 1.032), bevel=0.012))
    for pi, px in enumerate((0.26, 0.42, 0.58)):
        armor_parts.append(make_box(f"hl_drv_peri_{pi}", (0.095, 0.085, 0.058), (px, 1.56, 1.024), rot_deg=(-14.8, 0.0, 0.0), bevel=0.008))
        dark_parts.append(make_box(f"hl_drv_glass_{pi}", (0.072, 0.025, 0.032), (px, 1.598, 1.022), rot_deg=(-14.8, 0.0, 0.0), bevel=0.003))

    # Leopard 2A7V Glacis Add-On Composite Appliqué Armor Module + Ribs + Bolts + Spare Track Pads!
    # Exact hull glacis slope from (1.54, 1.02) -> (2.60, 0.74) is -14.8° around +X (front tilts DOWNWARD flush!).
    glacis_deg = -14.8
    armor_parts.append(make_box("hl_glacis_addon", (1.68, 0.86, 0.092), (0.0, 2.126, 0.888), rot_deg=(glacis_deg, 0.0, 0.0), bevel=0.014))
    for rx in (-0.62, -0.20, 0.20, 0.62):
        armor_parts.append(make_box(f"hl_grib_{rx}", (0.034, 0.78, 0.020), (rx, 2.138, 0.934), rot_deg=(glacis_deg, 0.0, 0.0), bevel=0.004))
    for bx in (-0.72, -0.44, -0.14, 0.14, 0.44, 0.72):
        dark_parts.append(make_cylinder(f"hl_gbolt_{bx}", 0.017, 0.017, 0.024, 6, (bx, 2.486, 0.845), rot_deg=(glacis_deg, 0.0, 0.0)))
    for si in range(4):
        sx = -0.45 + si * 0.30
        dark_parts.append(make_box(f"hl_spare_trk_{si}", (0.24, 0.15, 0.044), (sx, 2.335, 0.899), rot_deg=(glacis_deg, 0.0, 0.0), bevel=0.006))

    # Rear MTU MB 873 Engine Deck Cooling Louver Grilles + Exhaust + Rear Tow Cable
    for side in (-1, 1):
        armor_parts.append(make_box(f"hl_rad_frm_{side}", (0.72, 1.18, 0.065), (side * 0.44, -1.68, 1.095), bevel=0.01))
        for li in range(9):
            ly = -2.20 + li * 0.13
            dark_parts.append(make_box(f"hl_louv_{side}_{li}", (0.62, 0.052, 0.038), (side * 0.44, ly, 1.118), rot_deg=(28.0, 0.0, 0.0), bevel=0.004))
    for ei in range(6):
        ez = 0.56 + ei * 0.075
        dark_parts.append(make_box(f"hl_exh_{ei}", (1.58, 0.045, 0.036), (0.0, -2.61, ez), rot_deg=(-22.0, 0.0, 0.0), bevel=0.004))
    tow_pts = [(-0.82, -2.56, 0.94), (-0.42, -2.63, 0.84), (0.0, -2.64, 0.80), (0.42, -2.63, 0.84), (0.82, -2.56, 0.94)]
    dark_parts.append(create_tube_along_curve("hl_towcable", tow_pts, [0.022] * 5, n_seg=8))

    for side in (-1, 1):
        for wi in range(7):
            wy = -1.78 + wi * 0.595
            dark_parts.append(make_cylinder(f"hl_axle_{side}_{wi}", 0.065, 0.065, 0.34, 10, (side * 0.92, wy, 0.305), rot_deg=(0.0, 90.0, 0.0)))

    return {
        "LeopardHullArmor": join_objects("LeopardHullArmor", armor_parts, smooth=None),
        "LeopardHullDark": join_objects("LeopardHullDark", dark_parts, smooth=None),
    }


def build_leopard_turret() -> dict[str, bpy.types.Object]:
    armor_parts: list[bpy.types.Object] = []
    acc_parts: list[bpy.types.Object] = []

    acc_parts.append(make_cylinder("tr_ring", 0.78, 0.78, 0.08, 28, (0.0, 0.0, 0.02), smooth=True))

    # Core Turret Bustle Body (sleek low-slung tapered silhouette with crisp bevels)
    bm_core = bmesh.new()
    bot_pts = [
        (-0.86, -1.68, 0.06), (0.86, -1.68, 0.06),
        (1.06, -0.36, 0.05), (1.03, 0.70, 0.06),
        (-1.03, 0.70, 0.06), (-1.06, -0.36, 0.05),
    ]
    top_pts = [
        (-0.78, -1.60, 0.65), (0.78, -1.60, 0.65),
        (0.92, -0.34, 0.68), (0.89, 0.70, 0.68),
        (-0.89, 0.70, 0.68), (-0.92, -0.34, 0.68),
    ]
    vb = [bm_core.verts.new(p) for p in bot_pts]
    vt = [bm_core.verts.new(p) for p in top_pts]
    bm_core.faces.new(vt)
    bm_core.faces.new(list(reversed(vb)))
    for i in range(6):
        j = (i + 1) % 6
        bm_core.faces.new((vb[i], vb[j], vt[j], vt[i]))
    core_ob = make_mesh_obj("tr_core", bm_core, smooth=False)
    add_bevel(core_ob, 0.018, 2, 24.0)
    armor_parts.append(core_ob)

    # Iconic Leopard 2A7V Sharp Arrowhead Sloped Composite Wedge Cheeks (Keilpanzerung)!
    # Sweeping forward chevron to y=1.74 at sharp horizontal beak crest (z=0.38) with crisp dual-slope upper/lower plates!
    for side in (-1, 1):
        bm_w = bmesh.new()
        s = float(side)
        pts = [
            # 0..3: Rear base anchored flush against turret core front
            (s * 0.25, 0.62, 0.08),
            (s * 0.25, 0.62, 0.68),
            (s * 0.94, 0.54, 0.67),
            (s * 1.07, 0.54, 0.11),
            # 4..5: Sharp forward Arrowhead beak crest line (swept aggressively back laterally!)
            (s * 0.27, 1.74, 0.37),
            (s * 1.02, 1.10, 0.36),
            # 6..7: Upper sloped brow ridge line
            (s * 0.26, 1.24, 0.66),
            (s * 0.90, 0.88, 0.65),
            # 8..9: Lower sloped chin ridge line
            (s * 0.27, 1.26, 0.11),
            (s * 0.98, 0.88, 0.13),
        ]
        v = [bm_w.verts.new(p) for p in pts]
        faces_spec = [
            (v[0], v[1], v[2], v[3]),
            (v[1], v[6], v[7], v[2]),
            (v[6], v[4], v[5], v[7]),
            (v[4], v[8], v[9], v[5]),
            (v[8], v[0], v[3], v[9]),
            (v[0], v[8], v[4], v[6], v[1]),
            (v[3], v[2], v[7], v[5], v[9]),
        ]
        for fverts in faces_spec:
            bm_w.faces.new(fverts if side > 0 else tuple(reversed(fverts)))
        wedge_ob = make_mesh_obj(f"tr_wedge_{side}", bm_w, smooth=False)
        add_bevel(wedge_ob, 0.016, 2, 20.0)
        armor_parts.append(wedge_ob)

        # Horizontal beak-line bolt strip + cheek-module hinge brackets & forged lifting eyes
        armor_parts.append(make_box(f"tr_whinge_{side}", (0.14, 0.20, 0.055), (s * 0.60, 0.72, 0.685), rot_deg=(0.0, 0.0, s * -22.0), bevel=0.008))
        for bi in range(4):
            bf = bi / 3.0
            bx = s * (0.34 + bf * 0.54)
            by = 1.12 - bf * 0.26
            acc_parts.append(make_cylinder(f"tr_wbolt_{side}_{bi}", 0.015, 0.015, 0.030, 6, (bx, by, 0.665), smooth=False))
        acc_parts.append(make_cylinder(f"tr_eye_{side}", 0.032, 0.032, 0.04, 14, (s * 0.90, 0.54, 0.68), rot_deg=(0.0, 90.0, 0.0), smooth=True))

        # Tapered Leopard 2A7V Side Composite Appliqué Armor Modules (sloped top/bottom chamfers, seamless cheek flow!)
        armor_parts.append(make_box(f"tr_smod_f_{side}", (0.135, 0.56, 0.53), (s * 1.045, 0.24, 0.37), rot_deg=(0.0, s * 10.0, s * 2.5), bevel=0.018))
        armor_parts.append(make_box(f"tr_smod_r_{side}", (0.135, 0.52, 0.53), (s * 1.035, -0.32, 0.37), rot_deg=(0.0, s * 10.0, s * 2.0), bevel=0.018))
        # Armored side-panel hinge pins & upper roof grab rails
        for hy in (0.48, 0.00, -0.54):
            acc_parts.append(make_cylinder(f"tr_shinge_{side}_{hy}", 0.018, 0.018, 0.065, 10, (s * 1.03, hy, 0.635), smooth=True))
        acc_parts.append(create_tube_along_curve(f"tr_grab_{side}", [(s * 0.91, -0.10, 0.69), (s * 0.95, -0.10, 0.74), (s * 0.95, -0.54, 0.74), (s * 0.91, -0.54, 0.69)], [0.012] * 4, n_seg=8))

    # Embedded EMES-15 Gunner Thermal Sight Doghouse + Open Shutter Doors + Armored Brow
    armor_parts.append(make_box("tr_emes_hood", (0.34, 0.44, 0.19), (0.48, 0.88, 0.69), bevel=0.014))
    acc_parts.append(make_box("tr_emes_lens", (0.24, 0.055, 0.12), (0.48, 1.09, 0.69), bevel=0.005))
    for sh_s in (-1, 1):
        armor_parts.append(make_box(f"tr_emes_sh_{sh_s}", (0.045, 0.14, 0.15), (0.48 + sh_s * 0.16, 1.13, 0.69), rot_deg=(0.0, 0.0, sh_s * 14.0), bevel=0.006))
    armor_parts.append(make_box("tr_emes_brow", (0.38, 0.16, 0.04), (0.48, 1.11, 0.775), rot_deg=(-6.0, 0.0, 0.0), bevel=0.006))

    # Central Gun Mantlet Block + Coaxial MG3 Port
    acc_parts.append(make_box("tr_mantlet_blk", (0.50, 0.44, 0.42), (0.0, 0.94, 0.39), bevel=0.016))
    acc_parts.append(make_cylinder("tr_coax_port", 0.028, 0.028, 0.18, 14, (-0.17, 1.14, 0.38), rot_deg=(90.0, 0.0, 0.0), smooth=True))

    # Commander Cupola (+X) + 6 Vision Periscopes + Loader Hatch (-X) + Cross-wind Mast
    armor_parts.append(make_cylinder("tr_cmd_ring", 0.28, 0.30, 0.09, 24, (0.42, -0.18, 0.71), bevel=0.01, smooth=True))
    armor_parts.append(make_cylinder("tr_cmd_lid", 0.24, 0.24, 0.045, 24, (0.42, -0.22, 0.765), bevel=0.008, smooth=True))
    for vi in range(6):
        ang = (vi / 6.0) * math.tau + 0.3
        acc_parts.append(make_box(f"tr_cperi_{vi}", (0.07, 0.04, 0.045), (0.42 + math.cos(ang) * 0.265, -0.18 + math.sin(ang) * 0.265, 0.73), rot_deg=(0.0, 0.0, math.degrees(ang) + 90.0), bevel=0.004))
    armor_parts.append(make_cylinder("tr_ldr_ring", 0.26, 0.28, 0.075, 24, (-0.42, -0.05, 0.71), bevel=0.01, smooth=True))
    armor_parts.append(make_cylinder("tr_ldr_lid", 0.23, 0.23, 0.042, 24, (-0.42, -0.05, 0.758), bevel=0.008, smooth=True))

    acc_parts.append(make_cylinder("tr_met_mast", 0.018, 0.015, 0.34, 12, (-0.64, -1.28, 0.85), smooth=True))
    acc_parts.append(make_cylinder("tr_met_cap", 0.036, 0.028, 0.07, 14, (-0.64, -1.28, 1.03), bevel=0.005, smooth=True))

    # Blowout Panels + Leopard 2A7V Rear-Right Cooling APU Box
    armor_parts.append(make_box("tr_blowout_l", (0.64, 0.74, 0.055), (-0.36, -1.10, 0.695), bevel=0.01))
    armor_parts.append(make_box("tr_blowout_r", (0.64, 0.74, 0.055), (0.36, -1.10, 0.695), bevel=0.01))
    armor_parts.append(make_box("tr_a7v_apu", (0.48, 0.46, 0.24), (0.58, -1.36, 0.77), bevel=0.012))
    acc_parts.append(make_box("tr_apu_vent", (0.36, 0.05, 0.14), (0.58, -1.60, 0.77), bevel=0.004))

    # Twin Banks of 8-Barrel Angled Wegmann 76mm Smoke Grenade Dischargers (16 smooth 16-seg beveled tubes + dust caps!)
    for side in (-1, 1):
        s = float(side)
        acc_parts.append(make_box(f"tr_smk_brk_{side}", (0.12, 0.58, 0.18), (s * 1.11, -0.58, 0.43), rot_deg=(0.0, s * 10.0, s * -6.0), bevel=0.008))
        for row in range(2):
            for col in range(4):
                ty = -0.78 + col * 0.13
                tz = 0.45 + row * 0.098
                tx = s * (1.16 + row * 0.03)
                yaw = s * (24.0 + col * 7.0)
                pitch = 38.0 + row * 9.0
                acc_parts.append(make_cylinder(f"tr_smk_{side}_{row}_{col}", 0.035, 0.039, 0.29, 16, (tx, ty, tz), rot_deg=(90.0 - pitch, 0.0, -yaw), bevel=0.005, smooth=True))

    # Rear Turret Bustle Wire Stowage Rack + Bottom Bars + Crates & Tarp
    for rz in (0.28, 0.45, 0.62):
        rail_pts = [(-0.92, -1.25, rz), (-0.96, -1.88, rz), (-0.78, -1.98, rz), (0.78, -1.98, rz), (0.96, -1.88, rz), (0.92, -1.25, rz)]
        acc_parts.append(create_tube_along_curve(f"tr_rack_rail_{rz}", rail_pts, [0.016] * 6, n_seg=8))
    for rx, ry in [(-0.96, -1.86), (-0.42, -1.98), (0.0, -1.98), (0.42, -1.98), (0.96, -1.86)]:
        acc_parts.append(create_tube_along_curve(f"tr_rack_post_{rx}_{ry}", [(rx, ry, 0.24), (rx, ry, 0.64)], [0.015, 0.015], n_seg=8))
    armor_parts.append(make_box("tr_crate_l", (0.48, 0.24, 0.26), (-0.42, -1.82, 0.44), bevel=0.012))
    armor_parts.append(make_box("tr_crate_c", (0.44, 0.22, 0.22), (0.14, -1.83, 0.42), bevel=0.012))
    acc_parts.append(make_box("tr_jerry_r", (0.22, 0.16, 0.30), (0.62, -1.82, 0.46), bevel=0.012))
    armor_parts.append(make_cylinder("tr_tarp_roll", 0.088, 0.088, 0.72, 18, (-0.16, -1.86, 0.66), rot_deg=(0.0, 90.0, 0.0), smooth=True))

    # Antenna mounts on rear turret corners (flexible whip antennas animated by tankDetailKit!)
    for side in (-1, 1):
        acc_parts.append(make_cylinder(f"tr_ant_base_{side}", 0.034, 0.024, 0.14, 14, (side * 0.76, -1.52, 0.74), smooth=True))

    return {
        "LeopardTurretArmor": join_objects("LeopardTurretArmor", armor_parts, smooth=None),
        "LeopardTurretAcc": join_objects("LeopardTurretAcc", acc_parts, smooth=None),
    }


def build_leopard_mg3() -> bpy.types.Object:
    """Dedicated Loader's Roof-Mounted MG3 Machine Gun pivoted cleanly at MG3Pivot (0, 0, 0)!"""
    parts = [
        make_cylinder("mg_pintle", 0.022, 0.028, 0.24, 14, (0.0, 0.0, 0.10), smooth=True),
        make_box("mg_recv", (0.068, 0.36, 0.088), (0.0, 0.04, 0.22), rot_deg=(4.0, 0.0, 0.0), bevel=0.007),
        make_cylinder("mg_bbl", 0.022, 0.016, 0.50, 16, (0.0, 0.41, 0.245), rot_deg=(94.0, 0.0, 0.0), smooth=True),
        make_box("mg_stock", (0.055, 0.18, 0.095), (0.0, -0.20, 0.19), rot_deg=(-8.0, 0.0, 0.0), bevel=0.007),
        make_box("mg_ammo", (0.11, 0.16, 0.14), (-0.10, 0.04, 0.20), bevel=0.008),
    ]
    return join_objects("LeopardMG3", parts, smooth=None)


def build_leopard_peri_sight() -> bpy.types.Object:
    parts = [
        make_cylinder("pr_ped", 0.098, 0.112, 0.15, 22, (0.0, 0.0, 0.075), bevel=0.009, smooth=True),
        make_cylinder("pr_ring", 0.116, 0.116, 0.028, 22, (0.0, 0.0, 0.145), bevel=0.004, smooth=True),
        make_box("pr_head", (0.21, 0.23, 0.19), (0.0, 0.02, 0.24), bevel=0.022),
        make_box("pr_visor", (0.23, 0.12, 0.042), (0.0, 0.135, 0.32), rot_deg=(12.0, 0.0, 0.0), bevel=0.006),
        make_box("pr_lens", (0.135, 0.05, 0.092), (0.0, 0.13, 0.24), bevel=0.005),
    ]
    return join_objects("LeopardPeriSight", parts, smooth=None)


def build_leopard_gun_barrel() -> bpy.types.Object:
    """Smooth 32-segment Rheinmetall 120mm Rh-120 L/55A1 smoothbore barrel with tapered thermal sleeve,
    offset bore evacuator (fume extractor), clamp collars, MRS mast, and clean recessed muzzle bore!"""
    parts: list[bpy.types.Object] = []
    parts.append(make_box("gn_mantlet", (0.34, 0.44, 0.28), (0.0, 0.12, 0.0), bevel=0.018))
    parts.append(make_cylinder("gn_collar", 0.128, 0.108, 0.30, 32, (0.0, 0.44, 0.0), rot_deg=(90.0, 0.0, 0.0), smooth=True))

    # 32-segment seamless lofted smoothbore barrel with tapered thermal sleeve, eccentric bore evacuator & recessed bore!
    barrel_profile = [
        (0.55, 0.106),
        (0.84, 0.100),
        (1.18, 0.093),
        (1.27, 0.089),
        (1.33, 0.126),
        (1.37, 0.137),
        (1.86, 0.137),
        (1.91, 0.124),
        (1.97, 0.084),
        (2.48, 0.079),
        (3.04, 0.073),
        (3.52, 0.068),
        (3.60, 0.075),
        (3.73, 0.076),
        (3.745, 0.070),
        (3.745, 0.056),
        (3.26, 0.054),
    ]
    n_seg = 32
    rings = []
    for y_pos, rad in barrel_profile:
        z_off = 0.013 if 1.32 <= y_pos <= 1.92 else 0.0
        rings.append([
            (math.cos((s / n_seg) * math.tau) * rad, y_pos, z_off + math.sin((s / n_seg) * math.tau) * rad)
            for s in range(n_seg)
        ])
    parts.append(create_loft_mesh("gn_tube", rings, cap_start=True, cap_end=True, smooth=True))

    # 5 crisp 28-segment thermal-shroud expansion clamp collars along the L/55 tube
    for cy, cr in [(0.86, 0.104), (1.16, 0.096), (2.28, 0.084), (2.78, 0.079), (3.26, 0.075)]:
        parts.append(make_cylinder(f"gn_clamp_{cy}", cr, cr, 0.048, 28, (0.0, cy, 0.0), rot_deg=(90.0, 0.0, 0.0), bevel=0.005, smooth=True))

    # Muzzle Reference Sensor (MRS) post & collimator drum at muzzle tip
    parts.append(make_box("gn_mrs_post", (0.028, 0.045, 0.095), (0.0, 3.68, 0.105), bevel=0.005))
    parts.append(make_cylinder("gn_mrs_head", 0.023, 0.023, 0.062, 18, (0.0, 3.68, 0.155), rot_deg=(90.0, 0.0, 0.0), smooth=True))
    return join_objects("LeopardGunBarrel", parts, smooth=None)


def build_leopard_running_gear() -> dict[str, bpy.types.Object]:
    # 7 pairs of sculpted 28-segment dual roadwheels + dual toothed rear sprockets + articulated continuous Diehl 570FT track run!
    def make_one_wheel(name_sfx: str) -> bpy.types.Object:
        rw_parts = []
        for ox in (-0.096, 0.096):
            prof = [
                (0.180, ox - 0.058), (0.282, ox - 0.058), (0.294, ox - 0.044),
                (0.294, ox + 0.044), (0.282, ox + 0.058), (0.180, ox + 0.058),
            ]
            n_rot = 28
            rings = [[(px, math.cos((i / n_rot) * math.tau) * r, math.sin((i / n_rot) * math.tau) * r) for (r, px) in prof] for i in range(n_rot)]
            bm_t = bmesh.new()
            bm_rings = [[bm_t.verts.new(p) for p in r] for r in rings]
            np_len = len(prof)
            for i in range(n_rot):
                r0, r1 = bm_rings[i], bm_rings[(i + 1) % n_rot]
                for j in range(np_len):
                    jn = (j + 1) % np_len
                    bm_t.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
            rw_parts.append(make_mesh_obj(f"rw_t_{name_sfx}_{ox}", bm_t, smooth=True))
        rw_parts.append(make_cylinder(f"rw_d_{name_sfx}", 0.215, 0.215, 0.175, 24, (0, 0, 0), rot_deg=(0, 90, 0), smooth=True))
        rw_parts.append(make_cylinder(f"rw_h_{name_sfx}", 0.098, 0.078, 0.30, 18, (0, 0, 0), rot_deg=(0, 90, 0), bevel=0.008, smooth=True))
        for bi in range(8):
            ba = (bi / 8.0) * math.tau
            rw_parts.append(make_cylinder(f"rw_b_{name_sfx}_{bi}", 0.015, 0.015, 0.26, 6, (0, math.cos(ba) * 0.148, math.sin(ba) * 0.148), rot_deg=(0, 90, 0), smooth=False))
        return join_objects(f"rw_{name_sfx}", rw_parts, smooth=None)

    wheel_proto = make_one_wheel("proto")
    wheel_objs = []
    for side in (-1, 1):
        for wi in range(7):
            dup = wheel_proto.copy()
            dup.data = wheel_proto.data.copy()
            dup.location = Vector((side * 1.02, -1.78 + wi * 0.595, 0.305))
            bpy.context.scene.collection.objects.link(dup)
            wheel_objs.append(dup)
    bpy.data.objects.remove(wheel_proto, do_unlink=True)
    bpy.context.view_layer.update()
    all_wheels = join_objects("LeopardRoadwheels", wheel_objs, smooth=None)

    sp_parts = [
        make_cylinder("sp_drum", 0.245, 0.245, 0.28, 24, (0, 0, 0), rot_deg=(0, 90, 0), bevel=0.008, smooth=True),
        make_cylinder("sp_hub", 0.142, 0.112, 0.35, 18, (0, 0, 0), rot_deg=(0, 90, 0), bevel=0.008, smooth=True),
    ]
    for side_ring in (-0.122, 0.122):
        for ti in range(12):
            ta = (ti / 12.0) * math.tau
            sp_parts.append(make_box(f"sp_t_{side_ring}_{ti}", (0.038, 0.060, 0.044), (side_ring, math.cos(ta) * 0.272, math.sin(ta) * 0.272), rot_deg=(math.degrees(ta), 0, 0), bevel=0.004))
    sp_proto = join_objects("sp_proto", sp_parts, smooth=None)
    sp_objs = []
    for side in (-1, 1):
        dup = sp_proto.copy()
        dup.data = sp_proto.data.copy()
        dup.location = Vector((side * 1.02, -2.28, 0.50))
        bpy.context.scene.collection.objects.link(dup)
        sp_objs.append(dup)
    bpy.data.objects.remove(sp_proto, do_unlink=True)
    bpy.context.view_layer.update()
    all_sprockets = join_objects("LeopardSprockets", sp_objs, smooth=None)

    # Continuous tensioned Diehl 570FT tracks (L + R) with sculpted twin rubber track-pad ribs + end-connectors + guide horns!
    # Bottom run pads seat right at z = 0.000 so tank rests solidly into muddy tarmac (zero floating!)
    loop_pts = [
        (-2.34, 0.66), (-2.48, 0.50), (-2.32, 0.29),
        (-1.82, 0.044), (-1.20, 0.042), (-0.60, 0.042), (0.00, 0.042), (0.60, 0.042), (1.20, 0.042), (1.80, 0.044),
        (2.38, 0.29), (2.54, 0.50), (2.38, 0.68),
        (1.45, 0.72), (0.45, 0.70), (-0.55, 0.72), (-1.55, 0.70),
    ]
    dense_pts: list[Vector] = []
    n_lp = len(loop_pts)
    for i in range(n_lp):
        p0 = Vector((0.0, loop_pts[i][0], loop_pts[i][1]))
        p1 = Vector((0.0, loop_pts[(i + 1) % n_lp][0], loop_pts[(i + 1) % n_lp][1]))
        steps = max(1, int(round((p1 - p0).length / 0.140)))
        for s in range(steps):
            dense_pts.append(p0.lerp(p1, s / steps))

    trk_parts: list[bpy.types.Object] = []
    bm_band = bmesh.new()
    half_w, thick = 0.220, 0.036
    n_d = len(dense_pts)
    in_l, in_r, out_l, out_r = [], [], [], []
    for i in range(n_d):
        tang = (dense_pts[(i + 1) % n_d] - dense_pts[(i - 1) % n_d]).normalized()
        out_n = Vector((0.0, tang.z, -tang.y)).normalized()
        p_in = dense_pts[i] - out_n * (thick * 0.5)
        p_out = dense_pts[i] + out_n * (thick * 0.5)
        in_l.append(bm_band.verts.new((-half_w, p_in.y, p_in.z)))
        in_r.append(bm_band.verts.new((half_w, p_in.y, p_in.z)))
        out_l.append(bm_band.verts.new((-half_w, p_out.y, p_out.z)))
        out_r.append(bm_band.verts.new((half_w, p_out.y, p_out.z)))
    for i in range(n_d):
        j = (i + 1) % n_d
        bm_band.faces.new((out_l[i], out_r[i], out_r[j], out_l[j]))
        bm_band.faces.new((in_r[i], in_l[i], in_l[j], in_r[j]))
        bm_band.faces.new((in_l[i], out_l[i], out_l[j], in_l[j]))
        bm_band.faces.new((out_r[i], in_r[i], in_r[j], out_r[j]))
    trk_parts.append(make_mesh_obj("trk_band", bm_band, smooth=False))
    for i in range(n_d):
        tang = (dense_pts[(i + 1) % n_d] - dense_pts[(i - 1) % n_d]).normalized()
        out_n = Vector((0.0, tang.z, -tang.y)).normalized()
        angle_x = math.degrees(math.atan2(tang.z, tang.y))
        pad_c = dense_pts[i] + out_n * 0.028
        # Authentic split dual Diehl 570FT rubber tread pads + outer steel end-connector rib!
        for px_off in (-0.102, 0.102):
            trk_parts.append(make_box(f"trk_pad_{i}_{px_off}", (0.172, 0.094, 0.028), (px_off, pad_c.y, pad_c.z), rot_deg=(angle_x, 0, 0), bevel=0.004, bevel_seg=1))
        if i % 2 == 0:
            horn_c = dense_pts[i] - out_n * 0.044
            trk_parts.append(make_box(f"trk_horn_{i}", (0.042, 0.055, 0.060), (0.0, horn_c.y, horn_c.z), rot_deg=(angle_x, 0, 0), bevel=0.004, bevel_seg=1))
    trk_proto = join_objects("trk_proto", trk_parts, smooth=None)
    trk_objs = []
    for side in (-1, 1):
        dup = trk_proto.copy()
        dup.data = trk_proto.data.copy()
        dup.location = Vector((side * 1.02, 0.0, 0.0))
        bpy.context.scene.collection.objects.link(dup)
        trk_objs.append(dup)
    bpy.data.objects.remove(trk_proto, do_unlink=True)
    bpy.context.view_layer.update()
    all_tracks = join_objects("LeopardTracks", trk_objs, smooth=None)

    return {
        "LeopardRoadwheels": all_wheels,
        "LeopardSprockets": all_sprockets,
        "LeopardTracks": all_tracks,
    }


# =============================================================================
# PART D — CRUMBLING BRICK RUIN, DANGLING SUBTERRANEAN ROOTS, CRATER DEBRIS & PROPS
# =============================================================================
def build_ruined_corner_building() -> dict[str, bpy.types.Object]:
    masonry_parts: list[bpy.types.Object] = []
    rebar_parts: list[bpy.types.Object] = []
    wall_t = 0.44

    def add_wall(name, sx, sy, sz, cx, cy, cz, rx=0.0, ry=0.0, rz=0.0):
        masonry_parts.append(make_box(name, (sx, sy, sz), (cx, cy, cz), rot_deg=(rx, ry, rz), bevel=0.018, bevel_seg=2))

    # Corner hero pier with weathered stone quoins
    add_wall("rb_corner_low", 0.82, 0.82, 2.25, 0.38, 0.38, 1.125)
    add_wall("rb_corner_hi", 0.76, 0.76, 1.72, 0.36, 0.36, 3.06)
    for qi in range(7):
        add_wall(f"rb_quoin_{qi}", 0.87, 0.87, 0.24, 0.38, 0.38, 0.32 + qi * 0.52)

    # Wing A (+X)
    add_wall("rb_wa_base", 3.65, wall_t, 0.78, 2.55, 0.22, 0.39)
    add_wall("rb_wa_p1", 0.56, wall_t, 2.95, 2.35, 0.22, 2.15)
    add_wall("rb_wa_end1", 0.62, wall_t, 1.15, 3.92, 0.22, 1.25)
    add_wall("rb_wa_end2", 0.38, wall_t, 0.55, 3.74, 0.22, 2.02)
    add_wall("rb_wa_lint1", 1.75, wall_t + 0.10, 0.32, 1.58, 0.22, 2.18)
    add_wall("rb_wa_lint2", 0.68, wall_t + 0.08, 0.28, 2.92, 0.22, 2.16)
    add_wall("rb_wa_sill1", 1.18, wall_t + 0.14, 0.11, 1.56, 0.22, 0.81)
    add_wall("rb_wa_sill2", 1.04, wall_t + 0.14, 0.11, 3.10, 0.22, 0.81)
    add_wall("rb_wa_up1", 0.46, wall_t, 1.48, 0.96, 0.22, 3.06)
    add_wall("rb_wa_up2", 0.48, wall_t, 1.12, 2.28, 0.22, 2.86)
    add_wall("rb_wa_up_sill", 1.12, wall_t + 0.08, 0.12, 1.56, 0.22, 2.38)
    # Dense stepped jagged shattered brick teeth & chipped masonry chunks along EVERY broken roofline & pier!
    for ti, (tx, tz, tw, th) in enumerate([
        (1.22, 3.74, 0.42, 0.28), (1.46, 3.58, 0.28, 0.20),
        (2.16, 3.46, 0.34, 0.26), (2.46, 3.22, 0.26, 0.22),
        (3.62, 2.34, 0.28, 0.18), (4.12, 1.88, 0.24, 0.22),
        (2.74, 2.38, 0.24, 0.18), (3.18, 2.24, 0.22, 0.14),
        (0.88, 3.92, 0.22, 0.18), (1.12, 3.88, 0.18, 0.14),
        (1.64, 3.42, 0.20, 0.16), (2.02, 3.60, 0.24, 0.18),
        (2.58, 3.04, 0.20, 0.16), (3.44, 2.48, 0.22, 0.16),
        (3.84, 2.20, 0.20, 0.14), (4.24, 1.62, 0.22, 0.18),
    ]):
        add_wall(f"rb_wa_t_{ti}", tw, wall_t * 0.94, th, tx, 0.22, tz, rx=(ti % 3 - 1) * 3.0, ry=(ti % 2 - 0.5) * 4.0)

    # Wing B (+Y)
    add_wall("rb_wb_base", wall_t, 3.38, 0.78, 0.22, 2.42, 0.39)
    add_wall("rb_wb_p1", wall_t, 0.58, 2.88, 0.22, 2.28, 2.10)
    add_wall("rb_wb_end1", wall_t, 0.62, 1.38, 0.22, 3.82, 1.32)
    add_wall("rb_wb_end2", wall_t, 0.36, 0.58, 0.22, 3.64, 2.16)
    add_wall("rb_wb_lint1", wall_t + 0.10, 1.78, 0.32, 0.22, 1.58, 2.18)
    add_wall("rb_wb_sill1", wall_t + 0.14, 1.10, 0.11, 0.22, 1.52, 0.81)
    add_wall("rb_wb_up1", wall_t, 0.52, 1.44, 0.22, 0.96, 3.04)
    add_wall("rb_wb_up2", wall_t, 0.46, 0.92, 0.22, 2.22, 2.76)
    add_wall("rb_wb_up_sill", wall_t + 0.08, 1.08, 0.12, 0.22, 1.52, 2.38)
    add_wall("rb_cornice_a", 1.48, wall_t + 0.22, 0.18, 0.78, 0.24, 3.88)
    add_wall("rb_cornice_b", wall_t + 0.22, 1.38, 0.18, 0.24, 0.74, 3.88)
    for ti, (ty, tz, tw, th) in enumerate([
        (1.24, 3.68, 0.38, 0.26), (2.18, 3.26, 0.34, 0.24),
        (3.58, 2.48, 0.26, 0.20), (1.76, 3.44, 0.24, 0.18),
        (0.92, 3.88, 0.22, 0.16), (1.48, 3.56, 0.20, 0.14),
        (2.44, 3.02, 0.22, 0.18), (3.32, 2.58, 0.20, 0.14),
        (3.96, 1.98, 0.24, 0.18), (4.12, 1.48, 0.22, 0.16),
    ]):
        add_wall(f"rb_wb_t_{ti}", wall_t * 0.94, tw, th, 0.22, ty, tz, rx=(ti % 3 - 1) * 3.0, ry=(ti % 2 - 0.5) * 4.0)

    # Collapsed 2nd-story floor slab + fallen tilted concrete chunk + dense masonry/brick talus rubble heap at base!
    slab_poly = [(0.40, 0.40), (2.42, 0.40), (2.12, 1.15), (1.52, 1.48), (1.18, 2.08), (0.40, 2.26)]
    masonry_parts.append(make_extruded_profile_z("rb_slab_hi", slab_poly, 2.04, 2.24, bevel=0.018))
    add_wall("rb_slab_tilt", 1.85, 1.52, 0.18, 1.48, 1.42, 0.66, rx=-26.0, ry=19.0, rz=-12.0)
    # Recessed European window architrave surrounds on Wing A & Wing B ground windows
    for wi_x in (1.56, 3.08):
        add_wall(f"rb_wa_arch_l_{wi_x}", 0.12, wall_t + 0.08, 1.32, wi_x - 0.56, 0.22, 1.48)
        add_wall(f"rb_wa_arch_r_{wi_x}", 0.12, wall_t + 0.08, 1.32, wi_x + 0.56, 0.22, 1.48)
    add_wall("rb_wb_arch_l", wall_t + 0.08, 0.12, 1.32, 0.22, 0.98, 1.48)
    add_wall("rb_wb_arch_r", wall_t + 0.08, 0.12, 1.32, 0.22, 2.06, 1.48)
    # Interior fractured plaster partition remnant anchoring collapsed floor slab
    add_wall("rb_int_part", 0.22, 1.55, 1.88, 1.38, 1.12, 0.94)
    # 52 varied fallen bricks, shattered plaster slabs & masonry talus spilling naturally out of the breached ground floor!
    for ri in range(52):
        ang = ri * 2.39996
        layer = ri % 4
        rad = 0.45 + (ri % 8) * 0.34 + layer * 0.14
        bx = 0.48 + abs(math.cos(ang)) * rad * 1.18
        by = 0.48 + abs(math.sin(ang)) * rad * 1.18
        # Conical talus slope: higher rubble piled tight inside corner, tapering cleanly onto sidewalk
        dist_c = math.hypot(bx - 0.55, by - 0.55)
        bz = max(0.05, 0.42 - dist_c * 0.13) + (ri % 3) * 0.055
        add_wall(
            f"rb_chunk_{ri}",
            0.16 + (ri % 5) * 0.075,
            0.12 + (ri % 4) * 0.055,
            0.085 + (ri % 3) * 0.045,
            bx,
            by,
            bz,
            rx=(ri * 19) % 54 - 27,
            ry=(ri * 29) % 54 - 27,
            rz=(ri * 41) % 180,
        )

    # Exposed Twisted Rebar Bundles, Structural Steel I-Beam, Sheared Downspout Pipe & Splintered Window Frames
    rebar_specs = [
        [(2.10, 0.82, 2.14), (2.48, 0.96, 2.06), (2.78, 1.18, 1.82)],
        [(2.04, 0.88, 2.12), (2.38, 1.05, 1.98), (2.64, 1.24, 1.66)],
        [(1.92, 1.24, 2.14), (2.28, 1.48, 2.04), (2.52, 1.72, 1.76)],
        [(1.82, 1.34, 2.11), (2.14, 1.62, 1.94), (2.32, 1.92, 1.60)],
        [(1.52, 1.46, 2.14), (1.76, 1.84, 1.98), (1.92, 2.14, 1.68)],
        [(1.28, 1.86, 2.14), (1.54, 2.18, 2.08), (1.68, 2.52, 1.84)],
        [(0.86, 2.18, 2.14), (1.06, 2.58, 2.02), (1.18, 2.86, 1.74)],
        [(0.74, 2.22, 2.12), (0.88, 2.62, 1.92), (0.94, 2.94, 1.56)],
        [(1.42, 0.22, 3.84), (1.68, 0.24, 4.18), (1.92, 0.32, 4.32)],
        [(1.52, 0.24, 3.80), (1.76, 0.30, 4.08), (2.02, 0.40, 4.12)],
        [(2.26, 0.22, 3.50), (2.54, 0.28, 3.74), (2.82, 0.36, 3.68)],
        [(0.22, 1.38, 3.78), (0.28, 1.68, 4.12), (0.36, 1.96, 4.24)],
        [(0.22, 2.28, 3.24), (0.32, 2.64, 3.48), (0.42, 2.92, 3.38)],
        [(3.88, 0.22, 1.84), (4.18, 0.26, 2.12), (4.38, 0.34, 2.04)],
    ]
    for ri, pts in enumerate(rebar_specs):
        rebar_parts.append(create_tube_along_curve(f"rb_rebar_{ri}", pts, [0.015, 0.014, 0.012], n_seg=6))

    # Blast-bent cast-iron rainwater downspout clinging to the exterior corner quoin pier!
    downspout_pts = [
        (0.84, 0.84, 3.78),
        (0.84, 0.84, 2.65),
        (0.86, 0.86, 1.85),
        (1.06, 0.94, 1.32),
        (1.28, 1.12, 0.96),
    ]
    rebar_parts.append(create_tube_along_curve("rb_downspout", downspout_pts, [0.042, 0.042, 0.040, 0.038, 0.035], n_seg=8))

    # Sagging charred floor joists & structural steel I-beam jutting from collapsed 2nd-story floor
    rebar_parts.append(make_box("rb_girder_w", (0.03, 1.95, 0.16), (1.42, 1.25, 2.08), rot_deg=(-12.0, 5.0, -24.0), bevel=0.005))
    rebar_parts.append(make_box("rb_girder_t", (0.14, 1.95, 0.028), (1.42, 1.25, 2.16), rot_deg=(-12.0, 5.0, -24.0), bevel=0.004))
    rebar_parts.append(make_box("rb_girder_b", (0.14, 1.95, 0.028), (1.42, 1.25, 2.00), rot_deg=(-12.0, 5.0, -24.0), bevel=0.004))
    for ji, (jx, jy, jlen, jrx, jry, jrz) in enumerate([
        (1.05, 1.55, 1.35, -18.0, 8.0, -14.0),
        (1.85, 0.95, 1.22, -14.0, 12.0, -32.0),
        (0.75, 1.92, 1.15, -22.0, -6.0, 12.0),
    ]):
        rebar_parts.append(make_box(f"rb_joist_{ji}", (0.07, jlen, 0.11), (jx, jy, 2.02 - ji * 0.06), rot_deg=(jrx, jry, jrz), bevel=0.005))
    # Splintered window jambs & broken sash mullions
    rebar_parts.append(make_box("rb_mul_a1", (0.04, 0.04, 1.18), (1.56, 0.22, 1.45), rot_deg=(0.0, 4.0, 0.0), bevel=0.004))
    rebar_parts.append(make_box("rb_mul_a2", (0.86, 0.04, 0.04), (1.46, 0.22, 1.48), rot_deg=(0.0, -9.0, 0.0), bevel=0.004))
    rebar_parts.append(make_box("rb_mul_a3", (0.045, 0.055, 1.12), (2.06, 0.22, 1.42), rot_deg=(0.0, -3.0, 0.0), bevel=0.004))
    rebar_parts.append(make_box("rb_mul_b1", (0.04, 0.04, 1.12), (0.22, 1.52, 1.42), rot_deg=(-6.0, 0.0, 0.0), bevel=0.004))
    rebar_parts.append(make_box("rb_mul_b2", (0.04, 0.78, 0.04), (0.22, 1.48, 1.42), rot_deg=(11.0, 0.0, 0.0), bevel=0.004))
    rebar_parts.append(make_box("rb_mul_b3", (0.055, 0.045, 1.08), (0.22, 1.04, 1.38), rot_deg=(5.0, 0.0, 0.0), bevel=0.004))

    return {
        "RuinedBuildingWall": join_objects("RuinedBuildingWall", masonry_parts, smooth=False),
        "RuinedBuildingRebar": join_objects("RuinedBuildingRebar", rebar_parts, smooth=None),
    }


def build_urban_cracked_weeds() -> bpy.types.Object:
    """Compact upright wild dry-grass & weed tufts erupting naturally from cracked European sidewalks & rubble crevices (ZERO flat green starfish!)."""
    rng = np.random.default_rng(202609)
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.verify()
    # Three.js (tx, ty, tz) == Blender (-tx, tz, ty) after flip_z_180=True + glTF Y-up!
    spots = [
        # Strictly tucked along NW ruined building sidewalk curb cracks & fallen rubble base (x < -2.35, z < -1.85, y = 0.16)
        (-5.7, 0.16, -1.95), (-4.9, 0.16, -1.92), (-3.8, 0.16, -1.94), (-2.55, 0.16, -1.98),
        (-2.42, 0.16, -2.75), (-2.44, 0.16, -3.95), (-2.42, 0.16, -5.25), (-4.4, 0.16, -4.85),
        (-5.45, 0.16, -4.2), (-3.05, 0.16, -4.65), (-3.9, 0.16, -2.95), (-5.2, 0.16, -2.85),
        # Strictly tucked along NE streetlamp concrete sidewalk curb & slab edges (x > 4.55, z < -2.15, y = 0.16)
        (4.65, 0.16, -5.1), (5.45, 0.16, -4.2), (4.85, 0.16, -2.65), (5.75, 0.16, -2.25),
        (5.85, 0.16, -3.45), (5.1, 0.16, -5.6),
        # Ground-level (y = 0.0) crevices tucked tight against Jersey barriers & sandbag walls
        (-4.2, 0.0, 2.3), (-3.9, 0.0, 4.1), (4.25, 0.0, -0.85), (3.85, 0.0, 0.52),
    ]
    for ci, (tx, ty, tz) in enumerate(spots):
        bx, by, bz = -tx, tz, ty
        # 3 crossed upright slightly-arched wild-grass tuft cards per crack!
        for bi in range(3):
            yaw = (bi / 3.0) * math.pi + float(rng.uniform(-0.35, 0.35)) + ci * 0.4
            h_tuft = float(rng.uniform(0.16, 0.28))
            w_tuft = h_tuft * float(rng.uniform(0.75, 1.05))
            lean = float(rng.uniform(-0.04, 0.04))
            dx, dy = math.cos(yaw), math.sin(yaw)
            nx, ny = -dy, dx
            hw = w_tuft * 0.5
            # Note: flipY=false maps UV.y=0 to top of image (stem base in wild_grass? Wait: wild_grass has y=0 base!)
            v0 = bm.verts.new((bx - dx * hw, by - dy * hw, bz - 0.01))
            v1 = bm.verts.new((bx + dx * hw, by + dy * hw, bz - 0.01))
            v2 = bm.verts.new((bx + dx * hw + nx * lean, by + dy * hw + ny * lean, bz + h_tuft))
            v3 = bm.verts.new((bx - dx * hw + nx * lean, by - dy * hw + ny * lean, bz + h_tuft))
            try:
                f = bm.faces.new((v0, v1, v2, v3))
                f.loops[0][uv_l].uv = (0.0, 0.0)
                f.loops[1][uv_l].uv = (1.0, 0.0)
                f.loops[2][uv_l].uv = (1.0, 1.0)
                f.loops[3][uv_l].uv = (0.0, 1.0)
            except ValueError:
                pass
    return make_mesh_obj("UrbanCrackedGrass", bm, smooth=True)


def build_crater_submerged_debris() -> dict[str, bpy.types.Object]:
    """Submerged fractured concrete rubble slabs + realistically-scaled spent brass 120mm shell base stubs
    resting at the bottom of the hero shell crater!"""
    rubble_parts: list[bpy.types.Object] = []
    casing_parts: list[bpy.types.Object] = []

    chunk_specs = [
        (-0.55, 0.22, 0.025, (0.30, 0.21, 0.09), (12, -8, 25)),
        (0.42, -0.35, 0.03, (0.36, 0.24, 0.10), (-9, 14, -40)),
        (0.12, 0.48, 0.025, (0.24, 0.18, 0.08), (6, 11, 65)),
        (-0.28, -0.44, 0.025, (0.28, 0.18, 0.08), (-14, -6, 15)),
        (0.68, 0.18, 0.04, (0.22, 0.16, 0.07), (10, -12, 80)),
        (-0.68, -0.15, 0.04, (0.20, 0.18, 0.07), (-7, 9, -20)),
    ]
    for ci, (cx, cy, cz, sz, rot) in enumerate(chunk_specs):
        rubble_parts.append(make_box(f"cr_rb_{ci}", sz, (cx, cy, cz), rot_deg=rot, bevel=0.018, bevel_seg=1))

    # 5 realistically-scaled spent 120mm brass-stub shell base caps resting in the crater mud (r=3.2cm, len=8.8cm)!
    casing_specs = [
        (-0.18, 0.14, 0.018, 22.0),
        (0.28, 0.05, 0.018, -48.0),
        (-0.04, -0.22, 0.018, 74.0),
        (0.48, 0.34, 0.024, 115.0),
        (-0.42, 0.38, 0.024, -18.0),
    ]
    for si, (sx, sy, sz, yaw) in enumerate(casing_specs):
        casing_parts.append(make_cylinder(f"cr_sh_{si}", 0.032, 0.030, 0.088, 12, (sx, sy, sz), rot_deg=(88.0, 0.0, yaw), bevel=0.004))

    return {
        "CraterSubmergedRubble": join_objects("CraterSubmergedRubble", rubble_parts, smooth=False),
        "CraterBrassCasings": join_objects("CraterBrassCasings", casing_parts, smooth=True),
    }


def build_battlefield_props() -> dict[str, bpy.types.Object]:
    props: dict[str, bpy.types.Object] = {}
    props["PropJerseyBarrierA"] = import_polyhaven_mesh("concrete_road_barrier", "PropJerseyBarrierA", target_height=0.82, target_tris=1800)
    props["PropJerseyBarrierB"] = import_polyhaven_mesh("concrete_road_barrier_02", "PropJerseyBarrierB", target_height=0.82, target_tris=1800)

    # Watertight hollow open-top steel oil drum (clean cylindrical shell + corrugated ribs + recessed fire cavity!)
    n_dr = 28
    drum_prof = [
        (0.000, 0.00), (0.285, 0.00), (0.292, 0.02),
        (0.288, 0.27), (0.304, 0.29), (0.304, 0.32), (0.288, 0.34),
        (0.288, 0.56), (0.304, 0.58), (0.304, 0.61), (0.288, 0.63),
        (0.292, 0.87), (0.298, 0.895), (0.282, 0.90),
        (0.270, 0.89), (0.268, 0.14), (0.000, 0.14),
    ]
    drum_rings = [
        [(math.cos((s / n_dr) * math.tau) * r, math.sin((s / n_dr) * math.tau) * r, z) for s in range(n_dr)]
        for (r, z) in drum_prof[1:-1]
    ]
    drum_ob = create_loft_mesh("PropBurningDrum", drum_rings, cap_start=True, cap_end=True, smooth=True)
    props["PropBurningDrum"] = drum_ob

    # Museum-grade watertight Wooden Military Ammunition Crate (slatted lid, corner cleats, steel clasps & handles!)
    mc_parts = [
        make_box("mc_body", (0.82, 0.44, 0.36), (0.0, 0.0, 0.21), bevel=0.010),
        make_box("mc_lid", (0.86, 0.48, 0.06), (0.0, 0.0, 0.41), bevel=0.008),
        make_box("mc_foot_l", (0.12, 0.44, 0.04), (-0.32, 0.0, 0.02), bevel=0.005),
        make_box("mc_foot_r", (0.12, 0.44, 0.04), (0.32, 0.0, 0.02), bevel=0.005),
    ]
    for sx in (-0.38, 0.0, 0.38):
        mc_parts.append(make_box(f"mc_batten_f_{sx}", (0.06, 0.025, 0.35), (sx, 0.23, 0.21), bevel=0.004))
        mc_parts.append(make_box(f"mc_batten_b_{sx}", (0.06, 0.025, 0.35), (sx, -0.23, 0.21), bevel=0.004))
    for sy in (-0.16, 0.16):
        mc_parts.append(make_box(f"mc_clasp_{sy}", (0.05, 0.03, 0.09), (0.0, sy * 1.48, 0.36), bevel=0.004))
    for sx in (-0.43, 0.43):
        mc_parts.append(make_box(f"mc_hand_{sx}", (0.035, 0.16, 0.045), (sx, 0.0, 0.26), bevel=0.005))
    props["PropMilitaryCrate"] = join_objects("PropMilitaryCrate", mc_parts, smooth=False)

    # Museum-grade watertight Steel NATO .50-Cal / 7.62mm Ammo Box (stamped ribs, hinged lip & top carry handle!)
    ab_parts = [
        make_box("ab_body", (0.32, 0.17, 0.21), (0.0, 0.0, 0.105), bevel=0.009),
        make_box("ab_lid", (0.34, 0.19, 0.038), (0.0, 0.0, 0.22), bevel=0.006),
        make_box("ab_latch", (0.03, 0.055, 0.11), (0.17, 0.0, 0.17), bevel=0.004),
        make_box("ab_hinge", (0.028, 0.08, 0.05), (-0.17, 0.0, 0.20), bevel=0.004),
        make_box("ab_handle", (0.12, 0.022, 0.024), (0.0, 0.0, 0.255), bevel=0.004),
    ]
    props["PropAmmoBox"] = join_objects("PropAmmoBox", ab_parts, smooth=False)

    # Tangent-arc 3-course Poly Haven `cement_bag` sandbag bunker wall!
    single_bag = import_polyhaven_mesh("cement_bag", "single_sandbag_src", target_max_dim=0.48, target_tris=280)
    bxs = [v.co.x for v in single_bag.data.vertices]
    bys = [v.co.y for v in single_bag.data.vertices]
    if (max(bys) - min(bys)) > (max(bxs) - min(bxs)):
        bm_rot = bmesh.new()
        bm_rot.from_mesh(single_bag.data)
        bmesh.ops.rotate(bm_rot, matrix=Matrix.Rotation(math.pi * 0.5, 3, "Z"), verts=bm_rot.verts)
        bm_rot.to_mesh(single_bag.data)
        bm_rot.free()
    bag_zs = [v.co.z for v in single_bag.data.vertices]
    bag_h = max(0.08, max(bag_zs) - min(bag_zs))
    sb_instances: list[bpy.types.Object] = []
    for ci, (cz, count, arc_r, span_rad) in enumerate([(0.0, 6, 1.38, 1.48), (bag_h * 0.80, 5, 1.36, 1.24), (bag_h * 1.58, 4, 1.34, 0.96)]):
        for bi in range(count):
            frac = (bi / max(1, count - 1)) - 0.5
            ang = frac * span_rad
            dup = single_bag.copy()
            dup.data = single_bag.data.copy()
            dup.location = Vector((math.sin(ang) * arc_r, math.cos(ang) * arc_r - arc_r, cz))
            dup.rotation_euler = Euler((0.0, ((bi + ci) % 2 - 0.5) * 0.04, -ang + ((bi % 3) - 1) * 0.03), "XYZ")
            bpy.context.scene.collection.objects.link(dup)
            sb_instances.append(dup)
    bpy.data.objects.remove(single_bag, do_unlink=True)
    bpy.context.view_layer.update()
    props["PropSandbagWall"] = join_objects("PropSandbagWall", sb_instances, smooth=True)

    props["PropRubbleA"] = import_polyhaven_mesh("rock_07", "PropRubbleA", target_max_dim=0.92, target_tris=1100)
    props["PropRubbleB"] = import_polyhaven_mesh("rock_07", "PropRubbleB", target_max_dim=1.08, target_tris=1100, rot_z_deg=118.0)
    # Sculpt PropRubbleB slightly flatter/broader as fractured concrete demolition slab
    bm_rb = bmesh.new()
    bm_rb.from_mesh(props["PropRubbleB"].data)
    bmesh.ops.scale(bm_rb, vec=(1.18, 0.86, 0.72), verts=bm_rb.verts)
    zs_rb = [v.co.z for v in bm_rb.verts]
    if zs_rb:
        bmesh.ops.translate(bm_rb, vec=(0.0, 0.0, -min(zs_rb)), verts=bm_rb.verts)
    bm_rb.normal_update()
    bm_rb.to_mesh(props["PropRubbleB"].data)
    bm_rb.free()

    # Welded Flanged Steel I-Beam Czech Hedgehog Anti-Tank Obstacle
    hh_parts = []
    for idx, rot in enumerate([(54.7, 0.0, 0.0), (54.7, 0.0, 120.0), (54.7, 0.0, 240.0)]):
        web = make_box(f"hh_w_{idx}", (0.024, 0.11, 1.24), (0, 0, 0), bevel=0.004)
        fl1 = make_box(f"hh_f1_{idx}", (0.11, 0.024, 1.24), (0, 0.055, 0), bevel=0.004)
        fl2 = make_box(f"hh_f2_{idx}", (0.11, 0.024, 1.24), (0, -0.055, 0), bevel=0.004)
        beam = join_objects(f"hh_b_{idx}", [web, fl1, fl2])
        beam.rotation_euler = Euler(tuple(math.radians(a) for a in rot), "XYZ")
        beam.location = Vector((0.0, 0.0, 0.44))
        bpy.context.view_layer.update()
        hh_parts.append(beam)
    hh_parts.append(make_box("hh_gusset", (0.19, 0.19, 0.19), (0, 0, 0.44), rot_deg=(25, 35, 15), bevel=0.008))
    props["PropCzechHedgehog"] = join_objects("PropCzechHedgehog", hh_parts, smooth=False)

    return props


# =============================================================================
# PART E — 32-RAY AO + CHIPPED-METAL EDGE-WEAR CURVATURE VERTEX COLOR BAKER
# =============================================================================
def generate_hemisphere_dirs(n_samples: int = 32) -> list[Vector]:
    dirs = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n_samples):
        u = (i + 0.5) / n_samples
        r = math.sqrt(u)
        theta = golden * i
        dirs.append(Vector((r * math.cos(theta), r * math.sin(theta), math.sqrt(max(0.0, 1.0 - u)))))
    return dirs


HEMI_DIRS = generate_hemisphere_dirs(32)


def bake_ao_curvature_and_uvs(
    obj: bpy.types.Object,
    ao_dist: float = 0.68,
    ground_ao: bool = True,
    preserve_uv: bool = False,
    flip_z_180: bool = True,
    force_smooth: bool | None = None,
) -> None:
    """Apply modifiers, orient cleanly (+Y_blender -> +Z_three after glTF Y-up export via 180° Z rot),
    bake 32-ray AO (R) + convex edge-wear curvature (G) + height grime (B) into a single linear
    FLOAT_COLOR `AO` attribute while preserving per-face smooth shading!"""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_ob = obj.evaluated_get(depsgraph)
    me_eval = eval_ob.to_mesh()

    bm = bmesh.new()
    bm.from_mesh(me_eval)
    eval_ob.to_mesh_clear()
    obj.modifiers.clear()

    if flip_z_180:
        bmesh.ops.rotate(bm, matrix=Matrix.Rotation(math.pi, 3, "Z"), verts=bm.verts)

    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges[:])
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
    # Remove any zero-area sliver triangles created by triangulation
    tiny_faces = [f for f in bm.faces if f.calc_area() < 1e-9]
    if tiny_faces:
        bmesh.ops.delete(bm, geom=tiny_faces, context="FACES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()

    bvh = BVHTree.FromBMesh(bm)
    zs = [v.co.z for v in bm.verts]
    z_min = min(zs) if zs else 0.0
    z_span = max(0.05, (max(zs) - z_min) if zs else 1.0)

    vert_ao: list[float] = []
    vert_wear: list[float] = []
    vert_h: list[float] = []

    for v in bm.verts:
        p = v.co
        n = v.normal.normalized() if v.normal.length > 1e-6 else Vector((0, 0, 1))
        ref = Vector((1, 0, 0)) if abs(n.x) < 0.85 else Vector((0, 1, 0))
        t1 = n.cross(ref).normalized()
        t2 = n.cross(t1).normalized()

        # 1. 32-ray Hemisphere Ambient Occlusion (R)
        hits = 0.0
        origin = p + n * 0.003
        for hd in HEMI_DIRS:
            ray_dir = (t1 * hd.x + t2 * hd.y + n * hd.z).normalized()
            loc, _hn, _fi, dist = bvh.ray_cast(origin, ray_dir, ao_dist)
            if loc is not None and dist is not None:
                hits += 1.0 - (dist / ao_dist) * 0.62
            elif ground_ao and ray_dir.z < -0.02 and p.z > 0.0:
                t_g = -p.z / ray_dir.z
                if 0.0 < t_g < ao_dist:
                    hits += (1.0 - t_g / ao_dist) * 0.65
        ao = max(0.22, min(1.0, 1.0 - (hits / len(HEMI_DIRS)) * 1.18))
        vert_ao.append(ao)

        # 2. Convex Chipped-Metal Edge-Wear Curvature (G): positive when vertex protrudes past neighbors!
        if len(v.link_edges) > 0:
            avg_diff = Vector((0, 0, 0))
            for e in v.link_edges:
                other = e.other_vert(v)
                d_vec = p - other.co
                d_len = d_vec.length
                if d_len > 1e-5:
                    avg_diff += d_vec / d_len
            convex = max(0.0, avg_diff.dot(n) / len(v.link_edges))
            wear = min(1.0, convex * 2.4)
        else:
            wear = 0.0
        vert_wear.append(wear)

        # 3. Normalized local height mask (B)
        vert_h.append(max(0.0, min(1.0, (p.z - z_min) / z_span)))

    # Ensure clean box UVs if not preserving Poly Haven UVs
    uv_layer = bm.loops.layers.uv.verify()
    if not preserve_uv:
        for f in bm.faces:
            fn = f.normal
            anx, any_, anz = abs(fn.x), abs(fn.y), abs(fn.z)
            for loop in f.loops:
                co = loop.vert.co
                if anz >= anx and anz >= any_:
                    loop[uv_layer].uv = (co.x * 0.65 + 0.5, co.y * 0.65 + 0.5)
                elif anx >= any_:
                    loop[uv_layer].uv = (co.y * 0.65 + 0.5, co.z * 0.65 + 0.5)
                else:
                    loop[uv_layer].uv = (co.x * 0.65 + 0.5, co.z * 0.65 + 0.5)

    # Clear any pre-existing BMesh color layers so we only ever emit ONE linear FLOAT_COLOR `AO` attribute!
    for cl in list(bm.loops.layers.color):
        bm.loops.layers.color.remove(cl)
    for cl in list(bm.verts.layers.float_color):
        bm.verts.layers.float_color.remove(cl)
    for cl in list(bm.loops.layers.float_color):
        bm.loops.layers.float_color.remove(cl)

    new_mesh = bpy.data.meshes.new(obj.name + "_baked")
    bm.to_mesh(new_mesh)

    # Remove any leftover color attributes on new_mesh and write ONE clean linear FLOAT_COLOR `AO` layer!
    while len(new_mesh.color_attributes) > 0:
        new_mesh.color_attributes.remove(new_mesh.color_attributes[0])
    ca = new_mesh.color_attributes.new(name="AO", type="FLOAT_COLOR", domain="CORNER")
    loop_colors: list[float] = []
    for poly in new_mesh.polygons:
        for li in poly.loop_indices:
            vi = new_mesh.loops[li].vertex_index
            loop_colors.extend((vert_ao[vi], vert_wear[vi], vert_h[vi], 1.0))
    ca.data.foreach_set("color", loop_colors)
    new_mesh.color_attributes.active_color_index = 0
    new_mesh.color_attributes.render_color_index = 0

    bm.free()

    old_mesh = obj.data
    obj.data = new_mesh
    if old_mesh.users == 0:
        bpy.data.meshes.remove(old_mesh)
    if force_smooth is not None:
        set_smooth(obj, force_smooth)


def render_clay_review(tank_root: bpy.types.Object, env_objs: dict[str, bpy.types.Object]) -> None:
    """Render a crisp Blender Workbench clay review PNG of the entire Leopard 2A7V + props!"""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    scene.render.filepath = REVIEW_PNG
    scene.display.shading.light = "STUDIO"
    scene.display.shading.studio_light = "Default"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_cavity = True
    scene.display.shading.cavity_type = "BOTH"

    # Temporarily arrange hero tank + props for studio review sheet (after GLB is already exported!)
    tank_root.location = Vector((1.2, -0.2, 0.0))
    env_objs["RuinedBuildingWall"].location = Vector((-2.6, 2.8, 0.0))
    env_objs["RuinedBuildingRebar"].location = Vector((-2.6, 2.8, 0.0))
    env_objs["PropJerseyBarrierA"].location = Vector((-2.4, -1.3, 0.0))
    env_objs["PropJerseyBarrierB"].location = Vector((-4.2, -1.3, 0.0))
    env_objs["PropCzechHedgehog"].location = Vector((-4.1, 0.1, 0.0))
    env_objs["PropSandbagWall"].location = Vector((-2.3, -3.0, 0.0))
    env_objs["PropBurningDrum"].location = Vector((-1.2, -1.9, 0.0))
    env_objs["PropMilitaryCrate"].location = Vector((-1.3, -0.6, 0.0))
    env_objs["PropAmmoBox"].location = Vector((-1.3, -0.6, 0.48))
    env_objs["PropRubbleA"].location = Vector((-1.6, 1.5, 0.0))
    env_objs["PropRubbleB"].location = Vector((-2.6, 1.3, 0.0))
    env_objs["CraterSubmergedRubble"].location = Vector((0.0, -3.5, 0.0))
    env_objs["CraterBrassCasings"].location = Vector((0.0, -3.5, 0.0))

    cam_data = bpy.data.cameras.new("ReviewCam")
    cam_data.lens = 42.0
    cam_ob = bpy.data.objects.new("ReviewCam", cam_data)
    scene.collection.objects.link(cam_ob)
    # Note: Tank is rotated 180° around Z (facing -Y_blender!), so view from (-X, -Y, +Z)!
    cam_ob.location = Vector((-7.2, -9.2, 4.4))
    direction = Vector((-0.8, -0.4, 1.0)) - cam_ob.location
    cam_ob.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_ob

    bpy.ops.render.render(write_still=True)


def main():
    os.makedirs(OUT_ASSETS_DIR, exist_ok=True)
    generate_all_pbr_textures()
    generate_wild_grass_atlas(OUT_TEX_DIR, 512)

    clear_scene()
    scene = bpy.context.scene

    # 1. Build Articulated Leopard 2A7V Hierarchy (Clean Named Pivots!)
    tank_assembly = bpy.data.objects.new("TankAssembly", None)
    scene.collection.objects.link(tank_assembly)

    hull_group = bpy.data.objects.new("HullGroup", None)
    hull_group.parent = tank_assembly
    scene.collection.objects.link(hull_group)

    hull_parts = build_leopard_hull()
    gear_parts = build_leopard_running_gear()
    turret_parts = build_leopard_turret()
    peri_ob = build_leopard_peri_sight()
    mg3_ob = build_leopard_mg3()
    gun_ob = build_leopard_gun_barrel()

    # Bake 32-ray AO + chipped-metal edge-wear curvature + 180° Z alignment (+Y_blender -> +Z_three!)
    no_ground_ao = {"LeopardTurretArmor", "LeopardTurretAcc", "LeopardPeriSight", "LeopardMG3", "LeopardGunBarrel"}
    for name, ob in {**hull_parts, **gear_parts}.items():
        bake_ao_curvature_and_uvs(ob, ao_dist=0.72, ground_ao=True, preserve_uv=False, flip_z_180=True)
        ob.parent = hull_group

    # Named Articulation Pivots (in Blender Z-up AFTER 180° Z alignment: (-x, -y, z)!)
    # Three.js (x, y, z) = Blender (x, -z, y) -> so Blender (x, y, z) = Three.js (x, z, -y)!
    # Check: TurretPivot target Three.js = (0, 1.02, +0.16) => Blender (0, -0.16, 1.02)!
    turret_pivot = bpy.data.objects.new("TurretPivot", None)
    turret_pivot.parent = hull_group
    turret_pivot.location = Vector((0.0, -0.16, 1.02))
    scene.collection.objects.link(turret_pivot)

    for name, ob in turret_parts.items():
        bake_ao_curvature_and_uvs(ob, ao_dist=0.72, ground_ao=False, preserve_uv=False, flip_z_180=True)
        ob.parent = turret_pivot

    # PeriSightPivot target Three.js = (-0.42, 0.72, -0.18) => Blender (-0.42, +0.18, 0.72)!
    peri_pivot = bpy.data.objects.new("PeriSightPivot", None)
    peri_pivot.parent = turret_pivot
    peri_pivot.location = Vector((-0.42, 0.18, 0.72))
    scene.collection.objects.link(peri_pivot)
    bake_ao_curvature_and_uvs(peri_ob, ao_dist=0.45, ground_ao=False, preserve_uv=False, flip_z_180=True)
    peri_ob.parent = peri_pivot

    # MG3Pivot target Three.js = (+0.54, 0.72, +0.20) => Blender (+0.54, -0.20, 0.72)!
    mg3_pivot = bpy.data.objects.new("MG3Pivot", None)
    mg3_pivot.parent = turret_pivot
    mg3_pivot.location = Vector((0.54, -0.20, 0.72))
    scene.collection.objects.link(mg3_pivot)
    bake_ao_curvature_and_uvs(mg3_ob, ao_dist=0.45, ground_ao=False, preserve_uv=False, flip_z_180=True)
    mg3_ob.parent = mg3_pivot

    # GunBarrelPivot target Three.js = (0.0, 0.39, +0.96) => Blender (0.0, -0.96, 0.39)!
    gun_pivot = bpy.data.objects.new("GunBarrelPivot", None)
    gun_pivot.parent = turret_pivot
    gun_pivot.location = Vector((0.0, -0.96, 0.39))
    scene.collection.objects.link(gun_pivot)
    bake_ao_curvature_and_uvs(gun_ob, ao_dist=0.55, ground_ao=False, preserve_uv=False, flip_z_180=True)
    gun_ob.parent = gun_pivot

    # 2. Build Urban Environment Library (Ruins, Cracked-Sidewalk Weeds, Crater Debris & Poly Haven Props — ZERO urban tree roots!)
    env_library = bpy.data.objects.new("UrbanEnvironment", None)
    scene.collection.objects.link(env_library)

    env_objs: dict[str, bpy.types.Object] = {}
    env_objs.update(build_ruined_corner_building())
    env_objs["UrbanCrackedGrass"] = build_urban_cracked_weeds()
    env_objs.update(build_crater_submerged_debris())
    env_objs.update(build_battlefield_props())

    polyhaven_ids = {
        "PropJerseyBarrierA", "PropJerseyBarrierB",
        "PropSandbagWall",
        "PropRubbleA", "PropRubbleB",
        "UrbanCrackedGrass",
    }
    for name, ob in env_objs.items():
        is_ph = name in polyhaven_ids
        bake_ao_curvature_and_uvs(
            ob,
            ao_dist=0.68,
            ground_ao=(name not in {"RuinedBuildingRebar", "UrbanCrackedGrass"}),
            preserve_uv=is_ph,
            flip_z_180=True,
            force_smooth=(True if is_ph else None),
        )
        ob.parent = env_library

    bpy.context.view_layer.update()

    # Print mesh budget breakdown
    total_tris = 0
    for ob in bpy.data.objects:
        if ob.type == "MESH":
            tris = len(ob.data.polygons)
            total_tris += tris
            print(f"  [mesh] {ob.name:24s}: {len(ob.data.vertices):5d} verts, {tris:5d} tris")
    print(f"  [TOTAL] {total_tris} tris across {sum(1 for o in bpy.data.objects if o.type == 'MESH')} meshes")

    # 3a. Save authoring .blend outside public/assets/ for check_mesh_quality.py auditing!
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND_PATH)
    print(f"[BLEND] Saved {OUT_BLEND_PATH}")

    # 3b. Export Draco-Compressed GLB (Single active linear FLOAT_COLOR `AO` -> COLOR_0 only, 0 COLOR_1!)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB_PATH,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_materials="NONE",
        export_lights=False,
        export_cameras=False,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
        export_draco_color_quantization=8,
    )

    # Report total asset budget (must stay <= 3.0 MB!)
    glb_kb = os.path.getsize(OUT_GLB_PATH) / 1024.0
    tex_bytes = 0
    for root_d, _dirs, files in os.walk(OUT_TEX_DIR):
        for fn in files:
            tex_bytes += os.path.getsize(os.path.join(root_d, fn))
    tex_kb = tex_bytes / 1024.0
    print(f"\n[BUDGET] scene.glb = {glb_kb:.1f} KB | WebP PBR textures = {tex_kb:.1f} KB | TOTAL = {(glb_kb + tex_kb) / 1024.0:.2f} MB (limit 3.00 MB)")

    # 4. Optional Workbench clay QA review sheet!
    if REVIEW_PNG:
        render_clay_review(tank_assembly, env_objs)
        print(f"[REVIEW] Rendered clay sheet -> {REVIEW_PNG}")


if __name__ == "__main__":
    main()
