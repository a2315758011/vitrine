"""
Shared Blender 5.x procedural RGBA alpha-cutout botanical atlas generator
imported by `studio/three-snowy-river/build.py`, `studio/three-impossible-portals/build.py`,
and `studio/three-leopard-battlefield/build.py` so every scene build script is 100% self-contained.

Generates crisp 512px WebP RGBA color + tangent normal maps:
  - `fern_frond/{color,normal}.webp`     : Slender, lacy, comb-serrated woodland fern frond
  - `wild_grass/{color,normal}.webp`     : Fine clustered arching wild grass & urban crevice tufts
  - `pine_bough/{color,normal}.webp`     : Multi-twig fine alpine spruce needle spray
  - `riverweed_kelp/{color,normal}.webp` : Undulating slender underwater aquatic ribbon-kelp fronds
"""

from __future__ import annotations

import math
import os
import subprocess
import tempfile

import bpy
import numpy as np


def _hash3(x: float, y: float, z: float) -> float:
    s = math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123
    return s - math.floor(s)


def _tile_noise_2d(u: np.ndarray, v: np.ndarray, px: int, py: int, seed: float) -> np.ndarray:
    x = u * px
    y = v * py
    ix = np.floor(x).astype(np.int32)
    iy = np.floor(y).astype(np.int32)
    fx = x - ix
    fy = y - iy
    ux = fx * fx * (3.0 - 2.0 * fx)
    uy = fy * fy * (3.0 - 2.0 * fy)
    x0 = np.mod(ix, px)
    x1 = np.mod(x0 + 1, px)
    y0 = np.mod(iy, py)
    y1 = np.mod(y0 + 1, py)

    def h2(a: np.ndarray, b: np.ndarray) -> np.ndarray:
        s = np.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453123
        return s - np.floor(s)

    a = h2(x0, y0)
    b = h2(x1, y0)
    c = h2(x0, y1)
    d = h2(x1, y1)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy


def _tile_fbm(u: np.ndarray, v: np.ndarray, px: int, py: int, octaves: int = 3, seed: float = 1.0) -> np.ndarray:
    acc = np.zeros_like(u)
    amp = 0.5
    norm = 0.0
    for i in range(octaves):
        acc += _tile_noise_2d(u, v, px * (2**i), py * (2**i), seed + i * 13.7) * amp
        norm += amp
        amp *= 0.5
    return acc / norm


def _height_to_normal(height: np.ndarray, strength: float) -> np.ndarray:
    tl = np.roll(np.roll(height, 1, axis=0), 1, axis=1)
    t = np.roll(height, 1, axis=0)
    tr = np.roll(np.roll(height, 1, axis=0), -1, axis=1)
    l = np.roll(height, 1, axis=1)
    r = np.roll(height, -1, axis=1)
    bl = np.roll(np.roll(height, -1, axis=0), 1, axis=1)
    b = np.roll(height, -1, axis=0)
    br = np.roll(np.roll(height, -1, axis=0), -1, axis=1)

    dx = (tr + 2.0 * r + br - (tl + 2.0 * l + bl)) * strength
    dy = (bl + 2.0 * b + br - (tl + 2.0 * t + tr)) * strength
    dz = np.ones_like(dx)
    inv = 1.0 / np.sqrt(dx * dx + dy * dy + dz * dz)
    return np.stack([(-dx * inv) * 0.5 + 0.5, (-dy * inv) * 0.5 + 0.5, (dz * inv) * 0.5 + 0.5], axis=-1)


def _save_rgb_webp(rgb_f: np.ndarray, out_path: str, quality: int = 84) -> None:
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    h, w, _ = rgb_f.shape
    img = bpy.data.images.new("_tmp_bot_rgb", width=w, height=h, alpha=False)
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb_f, 0.0, 1.0)
    # Row 0 (yy=0 stem/root base) stays at Blender bottom row so flipY=false UV.y=0 anchors base cleanly!
    img.pixels.foreach_set(rgba.ravel())
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
        tmp_png = tf.name
    try:
        img.filepath_raw = tmp_png
        img.file_format = "PNG"
        img.save()
        subprocess.run(["cwebp", "-quiet", "-q", str(quality), tmp_png, "-o", out_path], check=True)
    finally:
        bpy.data.images.remove(img)
        if os.path.exists(tmp_png):
            os.remove(tmp_png)


def _save_rgba_webp(rgba_f: np.ndarray, out_path: str, quality: int = 88) -> None:
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    h, w, _ = rgba_f.shape
    img = bpy.data.images.new("_tmp_bot_rgba", width=w, height=h, alpha=True)
    rgba = np.clip(rgba_f, 0.0, 1.0).astype(np.float32)
    # Row 0 (yy=0 stem/root base) stays at Blender bottom row so flipY=false UV.y=0 anchors base cleanly!
    img.pixels.foreach_set(rgba.ravel())
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
        tmp_png = tf.name
    try:
        img.filepath_raw = tmp_png
        img.file_format = "PNG"
        img.save()
        subprocess.run(["cwebp", "-quiet", "-q", str(quality), "-alpha_q", "95", tmp_png, "-o", out_path], check=True)
    finally:
        bpy.data.images.remove(img)
        if os.path.exists(tmp_png):
            os.remove(tmp_png)


def _draw_segment_mask(
    xx: np.ndarray,
    yy: np.ndarray,
    x0: float,
    y0: float,
    x1: float,
    y1: float,
    r0: float,
    r1: float,
) -> tuple[np.ndarray, np.ndarray]:
    vx = x1 - x0
    vy = y1 - y0
    l2 = max(1e-8, vx * vx + vy * vy)
    t = np.clip(((xx - x0) * vx + (yy - y0) * vy) / l2, 0.0, 1.0)
    px = x0 + vx * t
    py = y0 + vy * t
    dist = np.hypot(xx - px, yy - py)
    rad = r0 + (r1 - r0) * t
    cov = np.clip((rad - dist) / np.maximum(0.0018, rad * 0.30), 0.0, 1.0)
    return cov, t


def _draw_lanceolate_blade(
    xx: np.ndarray,
    yy: np.ndarray,
    x0: float,
    y0: float,
    x1: float,
    y1: float,
    max_width: float,
) -> tuple[np.ndarray, np.ndarray]:
    vx = x1 - x0
    vy = y1 - y0
    l2 = max(1e-8, vx * vx + vy * vy)
    t = np.clip(((xx - x0) * vx + (yy - y0) * vy) / l2, 0.0, 1.0)
    px = x0 + vx * t
    py = y0 + vy * t
    dist = np.hypot(xx - px, yy - py)
    profile = np.sin(np.power(np.clip(t, 0.0, 1.0), 0.65) * math.pi)
    rad = max_width * (0.08 + 0.92 * profile)
    cov = np.clip((rad - dist) / np.maximum(0.0018, rad * 0.28), 0.0, 1.0)
    return cov, t


def generate_lacy_fern_atlas(out_tex_dir: str, size: int = 512) -> None:
    """Slender, delicate, airy pinnate woodland fern frond (Forest Piano silhouette — ZERO fat egg blobs!)."""
    lin = np.linspace(0.0, 1.0, size, dtype=np.float32)
    xx, yy = np.meshgrid(lin, lin)
    n_var = _tile_fbm(xx, yy, 14, 14, 3, 47.3)

    rgb = np.zeros((size, size, 3), dtype=np.float32)
    alpha = np.zeros((size, size), dtype=np.float32)
    height = np.zeros((size, size), dtype=np.float32)

    # Slender graceful central rachis stem (y=0.02 -> 0.96)
    stem_pts = [(0.50 + math.sin(f * math.pi * 1.1) * 0.016, 0.02 + f * 0.94) for f in np.linspace(0.0, 1.0, 28)]
    for i in range(len(stem_pts) - 1):
        x0, y0 = stem_pts[i]
        x1, y1 = stem_pts[i + 1]
        f = i / (len(stem_pts) - 1)
        cov, _ = _draw_segment_mask(xx, yy, x0, y0, x1, y1, 0.0058 * (1.0 - f * 0.72), 0.0058 * (1.0 - (f + 0.036) * 0.72))
        mask = cov > 0.03
        w = cov[mask]
        rgb[mask, 0] = 0.14 * w
        rgb[mask, 1] = 0.24 * w
        rgb[mask, 2] = 0.07 * w
        alpha[mask] = np.maximum(alpha[mask], cov[mask])
        height[mask] = np.maximum(height[mask], cov[mask] * 0.85)

    # 21 pairs of SLENDER separated comb-like pinnae with crisp airy gaps between every pinna!
    for p_i in range(21):
        f = 0.08 + (p_i / 20.0) * 0.85
        cx = 0.50 + math.sin(f * math.pi * 1.1) * 0.016
        cy = 0.02 + f * 0.94
        # Classic narrow lanceolate fern envelope: max span ~0.27 on each side (total width ~54%, airy tapered apex!)
        env = math.sin((f**0.68) * math.pi) * (1.0 - f * 0.28)
        pinna_len = 0.035 + 0.245 * env
        for side in (-1.0, 1.0):
            h1 = _hash3(p_i * 5.3, side + 2.0, 3.1)
            # Swept slightly upward toward frond apex
            ang = 0.28 + f * 0.44 + (h1 - 0.5) * 0.08
            dx = side * math.cos(ang) * pinna_len
            dy = math.sin(ang) * pinna_len
            px1 = cx + dx
            py1 = cy + dy

            # Fine pinna midrib
            cov_r, nt_r = _draw_segment_mask(xx, yy, cx, cy, px1, py1, 0.0036 * (0.45 + 0.55 * env), 0.0014)
            mask_r = cov_r > 0.03
            if np.any(mask_r):
                w = cov_r[mask_r]
                rgb[mask_r, 0] = rgb[mask_r, 0] * (1.0 - w) + 0.16 * w
                rgb[mask_r, 1] = rgb[mask_r, 1] * (1.0 - w) + 0.30 * w
                rgb[mask_r, 2] = rgb[mask_r, 2] * (1.0 - w) + 0.08 * w
                alpha[mask_r] = np.maximum(alpha[mask_r], cov_r[mask_r])
                height[mask_r] = np.maximum(height[mask_r], cov_r[mask_r] * 0.72)

            # Fine toothed serrated pinnule pairs along each pinna (leaving visible airy gaps between pinnae!)
            n_sub = max(3, int(pinna_len * 36))
            base_ang = math.atan2(dy, dx)
            for s_i in range(n_sub):
                sf = (s_i + 0.22) / n_sub
                sx0 = cx + dx * sf
                sy0 = cy + dy * sf
                s_len = (0.015 + 0.015 * env) * (1.0 - sf * 0.58)
                for s_side in (-1.0, 1.0):
                    sang = base_ang + s_side * 0.88
                    sx1 = sx0 + math.cos(sang) * s_len
                    sy1 = sy0 + math.sin(sang) * s_len
                    scov, snt = _draw_lanceolate_blade(xx, yy, sx0, sy0, sx1, sy1, s_len * 0.36)
                    smask = scov > 0.03
                    if not np.any(smask):
                        continue
                    ws = scov[smask]
                    vs = 0.84 + 0.32 * n_var[smask]
                    tip_glow = snt[smask] * 0.14 + f * 0.06
                    rgb[smask, 0] = rgb[smask, 0] * (1.0 - ws) + (0.14 + tip_glow) * vs * ws
                    rgb[smask, 1] = rgb[smask, 1] * (1.0 - ws) + (0.34 + 0.20 * snt[smask] + 0.06 * f) * vs * ws
                    rgb[smask, 2] = rgb[smask, 2] * (1.0 - ws) + (0.07 + 0.04 * snt[smask]) * vs * ws
                    alpha[smask] = np.maximum(alpha[smask], scov[smask])
                    height[smask] = np.maximum(height[smask], scov[smask] * (0.45 + 0.45 * snt[smask]))

    _save_rgba_webp(np.concatenate([rgb, alpha[:, :, None]], axis=-1), os.path.join(out_tex_dir, "fern_frond", "color.webp"), 88)
    _save_rgb_webp(_height_to_normal(height, 4.0), os.path.join(out_tex_dir, "fern_frond", "normal.webp"), 82)


def generate_wild_grass_atlas(out_tex_dir: str, size: int = 512) -> None:
    """Delicate arching wild grass & crevice weed blades (ideal for bombed sidewalks, railway ballast & snowbanks)."""
    lin = np.linspace(0.0, 1.0, size, dtype=np.float32)
    xx, yy = np.meshgrid(lin, lin)
    n_var = _tile_fbm(xx, yy, 14, 14, 3, 91.2)

    rgb = np.zeros((size, size, 3), dtype=np.float32)
    alpha = np.zeros((size, size), dtype=np.float32)
    height = np.zeros((size, size), dtype=np.float32)

    # 19 curved tapered blades fanning organically out of a tight root crown
    n_blades = 19
    for bi in range(n_blades):
        h1 = _hash3(bi * 7.1, 1.3, 4.9)
        h2 = _hash3(bi * 3.7, 8.9, 2.1)
        h3 = _hash3(bi * 11.3, 5.1, 6.7)
        frac = (bi / (n_blades - 1)) * 2.0 - 1.0
        bx = 0.50 + frac * 0.14 + (h1 - 0.5) * 0.05
        by = 0.02
        b_height = 0.46 + h2 * 0.46 - abs(frac) * 0.14
        lean = frac * (0.24 + h3 * 0.14) + (h1 - 0.5) * 0.10
        base_w = 0.011 + h3 * 0.008
        dry_tip = 0.35 + h2 * 0.45

        segs = 8
        pts = []
        for s in range(segs + 1):
            t = s / segs
            px = bx + lean * (t**1.45)
            py = by + b_height * t - abs(lean) * 0.22 * (t**2.2)
            pts.append((px, py))

        for s in range(segs):
            t0, t1 = s / segs, (s + 1) / segs
            x0, y0 = pts[s]
            x1, y1 = pts[s + 1]
            r0 = base_w * (1.0 - t0 * 0.88)
            r1 = base_w * (1.0 - t1 * 0.88)
            cov, st = _draw_segment_mask(xx, yy, x0, y0, x1, y1, r0, r1)
            mask = cov > 0.03
            if not np.any(mask):
                continue
            tf = t0 + (t1 - t0) * st[mask]
            w = cov[mask]
            v = 0.85 + 0.30 * n_var[mask]
            # Deep olive-green base transitioning smoothly into weathered straw/olive tips!
            dry = np.clip((tf - 0.42) * 1.75, 0.0, 1.0) * dry_tip
            cr = (0.14 + 0.10 * tf) * (1.0 - dry) + 0.44 * dry
            cg = (0.26 + 0.14 * tf) * (1.0 - dry) + 0.40 * dry
            cb = (0.09 + 0.04 * tf) * (1.0 - dry) + 0.18 * dry
            rgb[mask, 0] = rgb[mask, 0] * (1.0 - w) + cr * v * w
            rgb[mask, 1] = rgb[mask, 1] * (1.0 - w) + cg * v * w
            rgb[mask, 2] = rgb[mask, 2] * (1.0 - w) + cb * v * w
            alpha[mask] = np.maximum(alpha[mask], cov[mask])
            height[mask] = np.maximum(height[mask], cov[mask] * (0.40 + 0.50 * tf))

    _save_rgba_webp(np.concatenate([rgb, alpha[:, :, None]], axis=-1), os.path.join(out_tex_dir, "wild_grass", "color.webp"), 88)
    _save_rgb_webp(_height_to_normal(height, 3.6), os.path.join(out_tex_dir, "wild_grass", "normal.webp"), 82)


def generate_riverweed_kelp_atlas(out_tex_dir: str, size: int = 512) -> None:
    """Delicate, sparse dormant cold-winter riverweed filaments & fine feathery pondweed strands."""
    lin = np.linspace(0.0, 1.0, size, dtype=np.float32)
    xx, yy = np.meshgrid(lin, lin)
    n_var = _tile_fbm(xx, yy, 14, 14, 3, 63.7)

    rgb = np.zeros((size, size, 3), dtype=np.float32)
    alpha = np.zeros((size, size), dtype=np.float32)
    height = np.zeros((size, size), dtype=np.float32)

    # 7 delicate, slender swaying winter riverweed filaments with fine organic feathery sprigs
    for bi in range(7):
        frac = (bi / 6.0) * 2.0 - 1.0
        bx = 0.50 + frac * 0.16
        h1 = _hash3(bi * 4.3, 2.7, 9.1)
        h2 = _hash3(bi * 7.1, 5.3, 1.9)
        b_len = 0.58 + h1 * 0.30 - abs(frac) * 0.16
        phase = bi * 1.48 + 0.55
        segs = 14
        pts = []
        for s in range(segs + 1):
            t = s / segs
            wave = math.sin(t * 5.2 + phase) * (0.032 + 0.038 * t)
            px = bx + frac * 0.20 * (t**1.25) + wave
            py = 0.02 + b_len * t
            pts.append((px, py))

        # Restrained dormant winter aquatic hues: muted dark olive-umber & deep moss
        is_feathery = (bi % 2 == 1)
        r_base = 0.14 + h2 * 0.08
        g_base = 0.28 + h1 * 0.11
        b_base = 0.15 + (1.0 - h2) * 0.07

        for s in range(segs):
            t0, t1 = s / segs, (s + 1) / segs
            x0, y0 = pts[s]
            x1, y1 = pts[s + 1]
            w_scale = 0.0065 if is_feathery else (0.0115 + h2 * 0.004)
            r0 = w_scale * math.sin(max(0.08, t0) * math.pi * 0.88) + 0.0028
            r1 = w_scale * math.sin(max(0.08, t1) * math.pi * 0.88) + 0.0028
            cov, st = _draw_segment_mask(xx, yy, x0, y0, x1, y1, r0, r1)
            mask = cov > 0.03
            if np.any(mask):
                tf = t0 + (t1 - t0) * st[mask]
                w = cov[mask]
                v = 0.82 + 0.32 * n_var[mask]
                rgb[mask, 0] = rgb[mask, 0] * (1.0 - w) + (r_base + 0.06 * tf) * v * w
                rgb[mask, 1] = rgb[mask, 1] * (1.0 - w) + (g_base + 0.09 * tf) * v * w
                rgb[mask, 2] = rgb[mask, 2] * (1.0 - w) + (b_base + 0.05 * tf) * v * w
                alpha[mask] = np.maximum(alpha[mask], cov[mask])
                height[mask] = np.maximum(height[mask], cov[mask] * (0.38 + 0.42 * tf))

            # Fine wispy feathery pondweed side filaments along thin stems
            if is_feathery and 2 <= s <= segs - 2:
                ang_stem = math.atan2(y1 - y0, x1 - x0)
                t_mid = 0.5 * (t0 + t1)
                leaf_env = math.sin(t_mid * math.pi * 0.90)
                for side in (-1.0, 1.0):
                    l_ang = ang_stem + side * (0.58 + 0.24 * h1)
                    l_len = 0.054 * (0.42 + 0.58 * leaf_env)
                    l_wid = 0.0075 * (0.55 + 0.45 * leaf_env)
                    mx0 = 0.5 * (x0 + x1)
                    my0 = 0.5 * (y0 + y1)
                    lx1 = mx0 + math.cos(l_ang) * l_len
                    ly1 = my0 + math.sin(l_ang) * l_len
                    lcov, lt = _draw_lanceolate_blade(xx, yy, mx0, my0, lx1, ly1, l_wid)
                    lmask = lcov > 0.03
                    if np.any(lmask):
                        lw = lcov[lmask]
                        lv = 0.84 + 0.30 * n_var[lmask]
                        glow = 0.88 + 0.22 * lt[lmask]
                        rgb[lmask, 0] = rgb[lmask, 0] * (1.0 - lw) + (r_base + 0.07 * t_mid) * glow * lv * lw
                        rgb[lmask, 1] = rgb[lmask, 1] * (1.0 - lw) + (g_base + 0.11 * t_mid) * glow * lv * lw
                        rgb[lmask, 2] = rgb[lmask, 2] * (1.0 - lw) + (b_base + 0.06 * t_mid) * glow * lv * lw
                        alpha[lmask] = np.maximum(alpha[lmask], lcov[lmask])
                        height[lmask] = np.maximum(height[lmask], lcov[lmask] * (0.36 + 0.40 * lt[lmask]))

    _save_rgba_webp(np.concatenate([rgb, alpha[:, :, None]], axis=-1), os.path.join(out_tex_dir, "riverweed_kelp", "color.webp"), 88)
    _save_rgb_webp(_height_to_normal(height, 3.2), os.path.join(out_tex_dir, "riverweed_kelp", "normal.webp"), 82)


def generate_pine_bough_atlas(out_tex_dir: str, size: int = 512) -> None:
    """Crisp fine alpine spruce / pine needle bough spray with natural frosty tips."""
    lin = np.linspace(0.0, 1.0, size, dtype=np.float32)
    xx, yy = np.meshgrid(lin, lin)

    rgb = np.zeros((size, size, 3), dtype=np.float32)
    alpha = np.zeros((size, size), dtype=np.float32)
    height = np.zeros((size, size), dtype=np.float32)

    twigs = [
        (0.50, 0.02, 0.50, 0.96, 0.012, 0.0035),
        (0.50, 0.14, 0.14, 0.46, 0.009, 0.0028),
        (0.50, 0.16, 0.86, 0.48, 0.009, 0.0028),
        (0.50, 0.34, 0.13, 0.66, 0.0085, 0.0026),
        (0.50, 0.36, 0.87, 0.68, 0.0085, 0.0026),
        (0.50, 0.54, 0.20, 0.82, 0.0075, 0.0024),
        (0.50, 0.56, 0.80, 0.84, 0.0075, 0.0024),
        (0.50, 0.72, 0.30, 0.92, 0.0055, 0.0020),
        (0.50, 0.74, 0.70, 0.93, 0.0055, 0.0020),
        (0.32, 0.30, 0.12, 0.52, 0.0055, 0.0020),
        (0.68, 0.32, 0.88, 0.54, 0.0055, 0.0020),
        (0.32, 0.50, 0.16, 0.76, 0.0055, 0.0020),
        (0.68, 0.52, 0.84, 0.78, 0.0055, 0.0020),
    ]

    for tx0, ty0, tx1, ty1, r0, r1 in twigs:
        cov, _ = _draw_segment_mask(xx, yy, tx0, ty0, tx1, ty1, r0, r1)
        mask = cov > 0.04
        wb = cov[mask]
        rgb[mask, 0] = 0.22 * wb
        rgb[mask, 1] = 0.15 * wb
        rgb[mask, 2] = 0.09 * wb
        alpha[mask] = np.maximum(alpha[mask], cov[mask])
        height[mask] = np.maximum(height[mask], cov[mask] * 0.55)

    needle_idx = 0
    for ti, (tx0, ty0, tx1, ty1, _, _) in enumerate(twigs):
        dx, dy = tx1 - tx0, ty1 - ty0
        tlen = math.hypot(dx, dy)
        ang_base = math.atan2(dy, dx)
        n_pairs = max(22, int(tlen * 88))
        for k in range(n_pairs):
            f = (k + 0.15) / n_pairs
            bx = tx0 + dx * f
            by = ty0 + dy * f
            taper_env = (1.0 - f * 0.32) * (0.55 + 0.45 * min(1.0, f * 3.5))
            for side in (-1.0, 1.0, 0.0):
                needle_idx += 1
                h1 = _hash3(needle_idx * 3.1, k * 1.7, side + 4.0)
                h2 = _hash3(needle_idx * 7.3, k * 2.9, ti + 1.0)
                if side == 0.0 and k % 2 == 0:
                    continue
                spread = side * (0.46 + (h1 - 0.5) * 0.42) if side != 0.0 else (h1 - 0.5) * 0.34
                n_ang = ang_base + spread
                n_len = (0.088 + h2 * 0.064) * taper_env * (1.04 if ti == 0 else 0.84)
                nx1 = bx + math.cos(n_ang) * n_len
                ny1 = by + math.sin(n_ang) * n_len
                cov, nt = _draw_segment_mask(xx, yy, bx, by, nx1, ny1, 0.0082, 0.0020)
                mask = cov > 0.02
                if not np.any(mask):
                    continue
                frost = np.clip((nt - 0.64) * 2.8, 0.0, 1.0) * (0.36 if h1 > 0.50 else 0.08)
                shade = 0.56 + 0.54 * nt + (h2 - 0.5) * 0.24
                nr = (0.085 * shade) * (1.0 - frost) + 0.84 * frost
                ng = (0.275 * shade + 0.06 * nt) * (1.0 - frost) + 0.90 * frost
                nb = (0.150 * shade + 0.03 * nt) * (1.0 - frost) + 0.95 * frost
                wb = cov[mask]
                rgb[mask, 0] = rgb[mask, 0] * (1.0 - wb) + nr[mask] * wb
                rgb[mask, 1] = rgb[mask, 1] * (1.0 - wb) + ng[mask] * wb
                rgb[mask, 2] = rgb[mask, 2] * (1.0 - wb) + nb[mask] * wb
                alpha[mask] = np.maximum(alpha[mask], cov[mask])
                height[mask] = np.maximum(height[mask], cov[mask] * (0.48 + 0.48 * nt[mask]))

    _save_rgba_webp(np.concatenate([rgb, alpha[:, :, None]], axis=-1), os.path.join(out_tex_dir, "pine_bough", "color.webp"), 88)
    _save_rgb_webp(_height_to_normal(height, 4.2), os.path.join(out_tex_dir, "pine_bough", "normal.webp"), 82)


def generate_maple_spray_atlas(out_tex_dir: str, size: int = 512) -> None:
    """Delicate multi-twig Japanese autumn maple (momiji) 5-lobed palmate leaf spray RGBA atlas (white-tinted for crimson/orange/gold TSL tinting!)."""
    lin = np.linspace(0.0, 1.0, size, dtype=np.float32)
    xx, yy = np.meshgrid(lin, lin)
    n_var = _tile_fbm(xx, yy, 12, 12, 3, 137.4)

    rgb = np.zeros((size, size, 3), dtype=np.float32)
    alpha = np.zeros((size, size), dtype=np.float32)
    height = np.zeros((size, size), dtype=np.float32)

    # Fine dark woody maple branchlet & forked sub-twigs
    twigs = [
        (0.50, 0.04, 0.50, 0.88, 0.0085, 0.0025),
        (0.50, 0.24, 0.22, 0.52, 0.0062, 0.0020),
        (0.50, 0.28, 0.78, 0.56, 0.0062, 0.0020),
        (0.50, 0.52, 0.26, 0.78, 0.0050, 0.0018),
        (0.50, 0.56, 0.74, 0.80, 0.0050, 0.0018),
        (0.36, 0.38, 0.16, 0.68, 0.0042, 0.0016),
        (0.64, 0.42, 0.84, 0.70, 0.0042, 0.0016),
    ]
    for tx0, ty0, tx1, ty1, r0, r1 in twigs:
        cov, _ = _draw_segment_mask(xx, yy, tx0, ty0, tx1, ty1, r0, r1)
        mask = cov > 0.04
        wb = cov[mask]
        rgb[mask, 0] = 0.22 * wb
        rgb[mask, 1] = 0.15 * wb
        rgb[mask, 2] = 0.11 * wb
        alpha[mask] = np.maximum(alpha[mask], cov[mask])
        height[mask] = np.maximum(height[mask], cov[mask] * 0.45)

    # Helper to draw a crisp 7-lobed Japanese momiji maple leaf at (cx, cy) with scale & rotation
    leaf_spots = [
        (0.50, 0.88, 0.135, 0.05),
        (0.37, 0.82, 0.125, 0.42),
        (0.64, 0.84, 0.125, -0.38),
        (0.24, 0.74, 0.130, 0.72),
        (0.76, 0.76, 0.130, -0.68),
        (0.16, 0.62, 0.120, 1.05),
        (0.84, 0.64, 0.120, -1.02),
        (0.32, 0.56, 0.140, 0.34),
        (0.68, 0.58, 0.140, -0.32),
        (0.49, 0.64, 0.145, -0.10),
        (0.20, 0.46, 0.128, 0.88),
        (0.80, 0.48, 0.128, -0.84),
        (0.38, 0.38, 0.132, 0.46),
        (0.62, 0.40, 0.132, -0.44),
        (0.50, 0.46, 0.136, 0.18),
        (0.28, 0.28, 0.115, 0.95),
        (0.72, 0.30, 0.115, -0.92),
        (0.44, 0.24, 0.110, 0.25),
        (0.58, 0.22, 0.110, -0.28),
    ]
    # 7 palmate momiji lobe angles & relative lengths
    lobe_defs = [
        (0.0, 1.00, 0.23),
        (0.56, 0.88, 0.20),
        (-0.56, 0.88, 0.20),
        (1.16, 0.68, 0.17),
        (-1.16, 0.68, 0.17),
        (1.82, 0.42, 0.13),
        (-1.82, 0.42, 0.13),
    ]
    for li, (cx, cy, lscale, lrot) in enumerate(leaf_spots):
        h1 = _hash3(li * 5.1, 2.3, 7.9)
        h2 = _hash3(li * 8.3, 4.1, 1.7)
        # Warm neutral-bright base tinted slightly toward autumn red/gold variation so TSL tint looks multi-toned!
        tint_r = 0.84 + h1 * 0.16
        tint_g = 0.66 + h2 * 0.28
        tint_b = 0.52 + h1 * 0.18
        for a_off, l_rel, w_rel in lobe_defs:
            ang = math.pi * 0.5 + lrot + a_off
            lx1 = cx + math.cos(ang) * lscale * l_rel
            ly1 = cy + math.sin(ang) * lscale * l_rel
            cov, nt = _draw_lanceolate_blade(xx, yy, cx, cy, lx1, ly1, lscale * w_rel)
            mask = cov > 0.03
            if not np.any(mask):
                continue
            wb = cov[mask]
            vv = 0.84 + 0.30 * n_var[mask]
            # Brighter backlit translucent tips + darker leaf palm center
            glow = 0.72 + 0.34 * nt[mask]
            rgb[mask, 0] = rgb[mask, 0] * (1.0 - wb) + tint_r * glow * vv * wb
            rgb[mask, 1] = rgb[mask, 1] * (1.0 - wb) + tint_g * glow * vv * wb
            rgb[mask, 2] = rgb[mask, 2] * (1.0 - wb) + tint_b * glow * vv * wb
            alpha[mask] = np.maximum(alpha[mask], cov[mask])
            height[mask] = np.maximum(height[mask], cov[mask] * (0.45 + 0.48 * (1.0 - np.abs(nt[mask] - 0.35))))

    _save_rgba_webp(np.concatenate([rgb, alpha[:, :, None]], axis=-1), os.path.join(out_tex_dir, "maple_spray", "color.webp"), 88)
    _save_rgb_webp(_height_to_normal(height, 3.8), os.path.join(out_tex_dir, "maple_spray", "normal.webp"), 82)
