---
name: vitrine-cinematography
description: 'Camera language and deterministic video capture for real-time 3D works. Covers lens/FOV optics, depth of field, shot and movement choreography, 180-degree shutter motion blur, first-3-seconds hooks, orbit and counter-rotation math, a portable Stage Protocol (default window.__STAGE__) with frame-stepped capture, and FFmpeg mastering (16:9 and 9:16 H.264 High@4.2 BT.709 TV-range 60 fps CFR, VP9 previews, WebP posters) plus spec audits. Use when: framing shots, choosing lenses, planning camera moves, wiring the Stage Protocol, encoding or auditing exported videos. Not for: live scene shot-matrix QA or rubric scoring (use vitrine-visual-qa), look-dev, shader authoring, audio synthesis, or live-streaming.'
---

# 3D Cinematography & Capture

Turn a running 3D scene into a camera-literate, frame-exact, platform-safe video. Every rule here
exists because a viewer judges a work in its first seconds and a platform re-encodes whatever you
upload: lens choice sells scale, motion pacing sells weight, and the master must survive re-encode.

## When to read which reference

| Need                                                                                                                                                | Read                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Implement the Stage Protocol (default `window.__STAGE__`, overridable via `project_conventions.stage_global`), cue plans, adapters, headless driver | `references/stage-protocol.md`    |
| Exact FFmpeg commands, 9:16 vertical framing, color tagging, audio mux, previews, ffprobe table                                                     | `references/ffmpeg-mastering.md`  |
| Audit an export and eyeball pacing on one image                                                                                                     | `scripts/contact_sheet.py --help` |

Hand-offs: look-dev to `vitrine-lookdev`, live shot-matrix scoring to `vitrine-visual-qa`, the
audio bed for a muxed master to `vitrine-soundscape`, lifecycle gating to `vitrine-director`.

## 1. Lens optics

Most engines (Three.js `PerspectiveCamera.fov`, R3F, Babylon vertical `fovMode`) take **vertical**
FOV in degrees. Map to full-frame (36 × 24 mm) equivalents using the 24 mm sensor height:

- `vFOV = 2·atan(12 / f)` and `f = 12 / tan(vFOV / 2)`
- `hFOV = 2·atan(tan(vFOV / 2) · aspect)` (16:9 → aspect 1.778; 9:16 → aspect 0.5625)

| Focal (mm) | Class             | vFOV  | hFOV @16:9 | Read                                                         |
| ---------- | ----------------- | ----- | ---------- | ------------------------------------------------------------ |
| 18         | Ultra-wide        | 67.4° | 99.7°      | Engine-default trap; stretches edges, shrinks the hero       |
| 24         | Wide              | 53.1° | 83.3°      | Wide establishing; interiors or vast landscapes only         |
| 35         | Wide-normal       | 37.8° | 62.7°      | Cinematic human wide; walk-throughs, full-bleed worlds       |
| 50         | Normal            | 27.0° | 46.2°      | Natural perspective; the safest hero lens                    |
| 57         | Short-tele        | 23.8° | 41.0°      | Diorama sweet spot: clean edges without wide distortion      |
| 85         | Telephoto         | 16.1° | 28.2°      | Portrait / product compression (telephoto starts ≤ 20°)      |
| 100        | Telephoto / macro | 13.7° | 24.1°      | True macro detail (90–105 mm eq., ≈ 13°–15° vFOV)            |
| 135        | Long telephoto    | 10.2° | 18.0°      | Flattens depth planes; needs a long dolly and tight near/far |

Rules:

- Default **Shot 1** for a contained subject (diorama, product, vehicle): **normal / short-tele
  (≈ 45–60 mm eq., vFOV 24°–28°)** — never call this range "telephoto" (reserve telephoto strictly
  for `≤ 20°` vFOV / `≥ 68 mm`). Wide defaults (45°–75°) create fish-eye phone-photo distortion.
- First-person and architectural walk-throughs: **35°–46° vFOV** (`≈ 28–38 mm` eq., with **38° /
  ≈ 35 mm** as the balanced interior walkthrough default); wide exterior environments: **35–50 mm**
  (vFOV 38°–27°). True macro inserts: **90–105 mm eq.** (`≈ 13°–15°` vFOV).
- Narrowing FOV requires dollying back by `d₂ = d₁ · tan(v₁/2) / tan(v₂/2)` to keep the same
  subject height; raise `camera.far` and tighten `near` (near/far ratio ≤ 1:10 000) to protect
  depth precision.
- Three.js `setFocalLength()` uses `filmGauge` (35 mm) across the wider side, so its values diverge
  from the table above; set `fov` directly from `2·atan(12 / f)`.
- Keep the horizon level; elevate 10°–35° for tabletop dioramas, or drop to 0°–8° for monumental
  scale (low angles confer weight).

## 2. Depth of field

- Use DoF selectively to separate a hero from a busy background in Shot 2 / macro. Focus distance =
  camera → hero bounding-sphere center, not the orbit target when they differ.
- Full-frame feel: f/1.4–2.8 = miniature / macro (implies tiny scale — use deliberately); f/4–8 =
  natural; ≥ f/11 = deep focus.
- **Focal-length scaling:** `CoC ∝ f²` holds at **fixed subject distance**; at **matched subject
  size** (dollying back proportionally as `f` increases), background blur scales **approximately
  linearly with `f`** (`CoC ∝ f / N` for distant backgrounds). Scale bokeh accordingly.
- Disable DoF in QA stills (`vitrine-visual-qa`) and contact sheets — blur hides contact and seam bugs.
- Drive focus pulls (rack focus) strictly from stepped `elapsed`, never wall-clock lerps.

## 3. Shot vocabulary & movement

| Shot       | Purpose                                                  | Typical lens / framing                                                                                                |
| ---------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **Shot 1** | Hero establishing; default on load and first video frame | Normal / short-tele 24°–28° vFOV (or 35°–46° / 38° default for FP walk-throughs), 55–70 % frame height, 8–12 % margin |
| **Shot 2** | Detail / macro on the most crafted element               | Telephoto / macro 85–105 mm eq. (13°–16° vFOV), hero on a rule-of-thirds node                                         |
| **Shot 3** | Alternate angle: reverse, low hero, or top-down plan     | Reveals a silhouette Shot 1 hides                                                                                     |

Camera movements — match the verb to the subject instead of orbiting everything:

- **Locked-off (static):** tripod stillness; lets subject motion, weather or light carry a
  restrained / negative-space composition.
- **Slow orbit:** smooth arc around the focal pivot (§5).
- **Push-in (dolly-in):** slow forward travel along the sightline to build intimacy or enter detail.
- **Crane / jib reveal:** vertical rise or drop past foreground occlusion to reveal scale.
- **Lateral truck (parallax):** sideways translation perpendicular to the lens axis to separate
  foreground, midground and background depth planes.
- **Rack focus:** stepped focus-distance pull shifting attention between foreground anchor and hero.
- **Subtle handheld drift:** low-frequency seeded-noise drift (`≤ 0.2°–0.5°` RMS at `0.2–0.6 Hz`)
  for documentary presence; never unmotivated camera shake.

Composition rules:

- **Headroom:** leave 8–15 % breathing space above the top silhouette.
- **Lead-room (looking room):** give facing or moving subjects 1.5–2× more open space in the
  direction of gaze or travel than behind them.
- Expose named shots as director actions (`call('setShot', n)`) and verify Shot 1 across the
  narrowest supported aspect (e.g. 1440 × 700) as well as 16:9. Cut on action, never mid-ease-in.

## 4. First-3-seconds hook

Viewers decide in ≈ 1.5 s. Budget the opening without forcing a formulaic light flash on quiet
works:

| Window     | Must happen                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------- |
| 0.0–0.5 s  | Frame 1 is already a finished Shot 1 (no loading, no black, no fade-in)                                             |
| 0.15–3.0 s | **ONE** concept-fit hook from `{motion event, light event, reveal}` (e.g. creature flight, sun break, crane reveal) |
| 3.0–5.0 s  | First beat shift (cut to Shot 2, begin camera move, or let a locked-off frame settle into action)                   |

Alternate rest and beats every 2–4 s; return to Shot 1 at the end if the clip should loop cleanly.

## 5. Slow majestic orbit & judder limits

- **Screen-space judder limit (primary bound):** on edges rotating past the lens,
  `Δpx/frame ≈ (ω_deg / fps) · (W / hFOV_deg)` (for a feature at offset `δ` from the orbit pivot at
  distance `r`, scale by `|δ| / r`; distant backgrounds move at full `ω_deg`). Target **≤ 2–3
  px/frame** without motion blur:
  - 1920 px, 60 fps, 50 mm (`hFOV = 46.2°`) → 3 px/frame caps `ω ≤ 4.3°/s`.
  - 1920 px, 60 fps, 135 mm telephoto (`hFOV = 18.0°`) → 3 px/frame tightens the cap to `ω ≤ 1.7°/s`.
- Baseline azimuth band on normal / short-tele lenses: **3.5°–6°/s**; hard ceiling **≤ 10°/s** on
  wide/normal lenses without motion blur.
- Arc length on the orbit circle: `s = r · θ` (`θ = ω · t` in radians). Ease every move with
  `smoothstep(u) = u²(3 − 2u)` (peak speed `1.5 · Θ / T`) or smootherstep (`1.875 · Θ / T`), so
  `T ≥ 1.5 · Θ / ω_max` (a 30° eased orbit at 6°/s peak needs ≥ 7.5 s).
- Keep polar drift ≤ 1/4 of azimuth travel and clamp polar so backdrop/floor edges stay hidden.
- Pointer-drag orbits: `Δθ_deg = 360 · Δpx · rotateSpeed / H`, so `Δpx = Δθ_deg · H / (360 · rotateSpeed)`.
  15° at 1080 px (`rotateSpeed = 1`) ≈ 45 px; check drag cues against the peak speed cap.

### Counter-rotation for rotating focal elements

When the subject rotates (turntable, wheel, planet), viewers read relative rate
`ω_rel = ω_subject − ω_camera`:

- Hold the read: `ω_camera = ω_subject`. Reveal slowly: `ω_camera = ω_subject ∓ 5°/s` so
  `|ω_rel|` sits in 3.5°–6°/s. Never stack directions; keep `|ω_camera|` within the screen-space
  judder limit so the background does not swim.

## 6. Deterministic capture workflow

Wall-clock capture drops and duplicates frames under GPU load. Step the simulation instead:

1. Open the HUD-free URL (`project_conventions.clean_query`, default `?clean=1`) at exact output
   size, device scale factor 1.
2. **Readiness handshake:** poll the Stage Protocol hook (default `window.__STAGE__`, overridable
   via `project_conventions.stage_global`) until `sceneId` matches, `stepFrame` exists and
   `getCanvas().width >= targetWidth`.
3. **Settle** ≈ 1.4 s real time for shader compilation, PMREM prefiltering and texture uploads.
4. `setManualLoop(true)` → **`await stage.reset()`** (zeros wall-clock `elapsed` accumulated during
   load/settle, reseeds PRNG, snaps to Shot 1 / `initialShot`) → **12 deterministic warm-up**
   `stepFrame(1/fps)` steps discarded (fills TAA history, shadow cascades, particle pools).
5. Per frame `f`: fire cues at `round(at · fps) == f` → apply eased camera tracks (`orbit` /
   `orbitBy`) → `await stepFrame(1/fps)` → `Page.captureScreenshot` (PNG) → pipe to
   `ffmpeg -f image2pipe`.
6. Close stdin, await FFmpeg, then `setManualLoop(false)`.

Determinism rules inside the scene:

- Advance only by `stepFrame`'s `dt`; accumulate `elapsed += dt · timeScale`.
- **Zero wall-clock reads** in simulation or shaders: no `performance.now()`, `Date.now()`,
  `Clock.getDelta()`, CSS animations or engine built-in shader `time` nodes — feed your own
  `elapsed` uniform.
- **Seeded PRNG** (e.g. mulberry32) reset in `reset()`; fixed-timestep physics accumulator
  (`fixedDt = 1/60` with substep clamping and deterministic world recreation in `reset()`; see
  `vitrine-threejs-webgpu` → `references/physics-rapier.md`); all async assets loaded before
  installing the Stage Protocol hook. For **audio-reactive** scenes, drive shaders from an offline
  pre-analyzed FFT JSON curve (`vitrine-threejs-webgpu` →
  `references/specialized-worlds-and-products.md`) instead of a live `AnalyserNode`.

### Motion blur (180° shutter angle)

Film shutters expose for half the frame interval (`shutter = 0.5 / fps`, i.e. 1/120 s at 60 fps).
For film-grade motion on fast subjects or orbits exceeding 3 px/frame, accumulate `N = 8–16` evenly
spaced sub-frames inside `stepFrame(dt)` across `[t, t + 0.5 · dt]` (`dt_sub = 0.5 · dt / N`, then
step the dark-shutter gap `0.5 · dt` without accumulating), averaging in **linear HDR** before tone
mapping and output transform (averaging sRGB smears bright highlights gray). Disable for QA stills
and fast drafts.

## 7. Mastering specs

| Deliverable   | Spec                                                                                                                                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Showcase 16:9 | 1920 × 1080, locked **60 fps CFR**, H.264 **High@L4.2**, `yuv420p`, **TV range**, BT.709 primaries/transfer/matrix (`setparams` + output tags), CRF 16, preset slow, maxrate 16M / bufsize 32M, GOP 2 s, `+faststart` |
| Vertical 9:16 | **1080 × 1920**, locked **60 fps CFR**, same H.264 High@L4.2 / BT.709 TV-range profile; **reframe natively** (adjusted camera distance / vertical shot), never blind center-crop a 16:9 master                        |
| With audio    | AAC-LC 48 kHz stereo 256 kb/s, `-shortest` (`-c:v copy`)                                                                                                                                                              |
| Hover preview | Project-configurable (default: VP9 WebM 960 × 600, 30 fps, lanczos scale, CRF 34, `-b:v 1400k -maxrate 1900k`, `row-mt`, silent)                                                                                      |
| Poster        | WebP from frame 0 of Shot 1, quality 90, same dimensions as preview                                                                                                                                                   |

Never ship GIF (10–30× larger, 256 colors, gradient banding). Exact commands and ffprobe table live
in `references/ffmpeg-mastering.md`.

## 8. Audits

Spec + pacing audit (exit 1 on any FAIL):

```bash
python3 scripts/contact_sheet.py master.mp4 -o /tmp/sheet.png --expect-fps 60 --expect-size 1920x1080
```

Frame-hash determinism check — render the same plan twice and compare decoded frames:

```bash
ffmpeg -v error -i take-a.mp4 -map 0:v -f framemd5 a.md5
ffmpeg -v error -i take-b.mp4 -map 0:v -f framemd5 b.md5
diff a.md5 b.md5 && echo DETERMINISTIC
```

Any diff points directly to the first frame with a wall-clock read, unseeded RNG or unawaited load.

## 9. Done checklist

- [ ] Shot 1 lens classified accurately (normal/short-tele vs telephoto); headroom & lead-room verified.
- [ ] Hook: finished Shot 1 on frame 1; one concept-fit event (motion, light or reveal) in 0.15–3.0 s.
- [ ] Every camera move respects the screen-space px/frame judder limit (or uses 180° shutter blur).
- [ ] Stage protocol wired; zero wall-clock reads; two takes yield identical `framemd5`.
- [ ] `contact_sheet.py` exits 0 on 16:9 (and 9:16 if shipped); VP9 preview + WebP poster exported.
