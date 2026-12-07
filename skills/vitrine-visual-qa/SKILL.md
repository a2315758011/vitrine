---
name: vitrine-visual-qa
description: 'Evidence-gated visual QA loop for real-time 3D scenes — derives shot matrices from execution tier (sketch, ship, flagship) and intent.camera_model (orbit, first-person, path, locked/shader), runs automated image/banding/GPU/audio audits, scores an intent-consistent 20-point rubric with clean N/A re-normalization and cosmic dark-void exemptions, and triages defects by severity. Use when: verifying a live 3D/WebGPU/WebGL scene before sign-off or capture, scoring a build, or triaging defects. Not for: live look-dev tuning recipes (use vitrine-lookdev), camera choreography, wiring the Stage Protocol, or mastering exported MP4s (use vitrine-cinematography), or writing shaders.'
---

# 3D Visual QA

No screenshot, no score. Match shot coverage to the scene's `tier` and `intent` (`fidelity`,
`grounding`, `scale`, `camera_model`), run automated audits, score active criteria against evidence
on disk, and re-capture after fixes.

## Tiered Pass Gates (Intent-Aware)

Each active (non-`N/A`) criterion scores `0 / 1 / 2`. Let `max_score = 2 × active_criteria` and
`pct = earned / max_score` (`normalized_20 = pct × 20`).

| Tier / Gate    | Scope                                              | Requirement                                                                                                                               |
| -------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **`sketch`**   | 1 sanity screenshot + console check                | Renders cleanly with zero console/GPU errors (no rubric required)                                                                         |
| **`ship`**     | 4 core shots + console/GPU check                   | `pct >= 80%` (`>= 16/20` eq.), zero active criteria at `0`, zero open `S0`/`S1`; no `framemd5`/`ebur128` unless shipping AV               |
| **`flagship`** | Full `camera_model` shot matrix + automated audits | `pct >= 90%` (`>= 18/20` eq.), **universal `c1, c7, c9, c10`** + all **active (non-`N/A`) `c2, c3, c5`** at **`2`**, no `0`, no `S0`/`S1` |

Every score line must cite at least one evidence file; a score without evidence counts as `0`.

## QA Loop (`ship` & `flagship`)

```mermaid
flowchart LR
  A[Read tier + intent] --> B[Capture derived shot matrix]
  B --> C[Run applicable audits]
  C --> D[Score active criteria with evidence]
  D --> E{Passes target tier gate?}
  E -- no --> F[Ranked fix list] --> G[Specialist fixes] --> B
  E -- yes --> H[Sign off: gates.qa]
```

1. **Prepare.** Production-like build, fixed seed, locked exposure, audio muted for visual shots.
   In `flagship`, use the Stage Protocol hook (default `window.__STAGE__`, overridable via
   `project_conventions.stage_global`; see `vitrine-cinematography`). Record browser, GPU adapter,
   and backend (`WebGPU` vs fallback).
2. **Capture** the shots required by `tier` + `intent.camera_model` into `qa/round-<n>/`.
3. **Audit** (`ship`: console/GPU check + basic budget check; `flagship`: add `image_audit.py`,
   WebGPU GPU timestamp p95, remount disposal, audio `ebur128` if audio enabled, `framemd5`).
4. **Score** active criteria (`0/1/2`) against `references/flagship-bar-rubric.md`, marking genuinely
   inapplicable criteria `N/A` with their `intent` justification. In `flagship`, place `M3` and
   macro `M9` **side-by-side with 1–2 reference anchor images** from `scene-brief.yaml` before
   scoring `c1, c5, c6, c7` — isolated screenshot review causes visual desensitization to milky
   water, flat lighting, or rubber-clay terrain.
5. **Decide.** Failure returns a ranked fix list to the owning skill(s); re-capture the active
   matrix fresh on the next round (never re-score from memory).

## Shot Matrix (Derived from `tier` & `intent.camera_model`)

Use the host project's `project_conventions` for HUD-free query (default `?clean=1`) and secondary
wide/short desktop aspect (default `1440×700`) when configured.

### `ship` tier — 4 core shots (any `camera_model`)

1. **`M1`** Hero framing with HUD (`1920×1080`).
2. **`M3`** Clean hero without HUD (`1920×1080`).
3. **1 Alternate view** matching `camera_model` (orbit `+120°`/`180°`, second interior room/corner,
   mid-spline view, or alternate shader/audio peak state).
4. **1 Macro / Detail view** (hero contact if `grounded`, material/outline/truss close-up otherwise).

### `flagship` tier — full matrix by `intent.camera_model`

| `camera_model`          | Active shots (`1920×1080` unless noted)                                                                                                                                                                                          | What is dropped / adapted                                                                                                                                                                                                                                                                                 |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`orbit`**             | `M1` HUD, `M2` wide/short HUD (e.g. `1440×700`), `M3` clean hero, `M4–M6` orbits (`+90°/180°/270°`), `M7` grazing (`3°–8°`), `M8` top-down (`65°–80°`), `M9–M11` macros, `M12` 60-frame temporal                                 | If `grounding: none` or `scale: cosmic \| vast`, drop `M7` & ground-contact `M9–M11` (keep 2 detail/silhouette macros). If `grounding: floating` has props seated on a floating landmass (e.g. sky island), drop world-floor `M7` but **keep 1 island-surface contact macro** so active `c3` has evidence |
| **`first-person`**      | `M1` HUD, `M2` wide/short HUD, `M3` clean entry view (`1.65 m` eye height), `FP1–FP4` key room corners / doorway sightlines / light aperture views, `M9–M10` interior seam/material close-ups, `M12` 60-frame walk/look temporal | **Drops exterior `M4–M6` orbits, `M7` ground-skim, `M8` roof top-down**                                                                                                                                                                                                                                   |
| **`path`**              | `M1` HUD, `M2` wide/short HUD, `M3` start hero, `P1–P3` path milestones (`25% / 50% / 75%`), `M9–M10` hero detail close-ups, `M12` 60-frame travel temporal                                                                      | **Drops irrelevant 360° exterior orbits**                                                                                                                                                                                                                                                                 |
| **`locked` / `shader`** | `M1` HUD, `M2` wide/short HUD, `M3` clean hero, `S1–S2` alternate temporal/reactive peaks (e.g. bass drop, state toggle), `M12` 60-frame temporal                                                                                | **Drops `M4–M11` orbit and ground-contact macros**                                                                                                                                                                                                                                                        |

Add mobile portrait (`390×844`) or theme variants when targeted by the project.

**Debug-camera policy (`M7` / `M8`):** if a debug angle falls outside user-facing `OrbitControls`
polar clamps, defects visible _only_ outside reachable user bounds cap at **`S2`/`S3`** (never `S1`).

### Browser automation capture sketch

Verify `navigator.gpu` and `backend.isWebGPUBackend`; a silent WebGL fallback fails a WebGPU QA
round (`S0`). Disable depth of field during QA stills so blur cannot mask seams or aliasing.

```js
// qa-capture.mjs — Playwright sketch (uses project_conventions.clean_query & stage_global)
import { chromium } from 'playwright';
const CLEAN_QUERY = process.env.CLEAN_QUERY ?? '?clean=1';
const STAGE_GLOBAL = process.env.STAGE_GLOBAL ?? '__STAGE__';
const SCENE_ID = process.env.SCENE_ID ?? 'my-scene';
const TARGET_W = 1920,
  TARGET_H = 1080;
const browser = await chromium.launch({ headless: false, args: ['--enable-unsafe-webgpu'] });
const page = await browser.newPage({ viewport: { width: TARGET_W, height: TARGET_H } });
await page.goto(`${process.env.SCENE_URL}${CLEAN_QUERY}`);
// Full Stage Protocol handshake (matches vitrine-cinematography); when Stage Protocol is absent
// (e.g. sketch/ship), fall back to checking a non-zero canvas matching viewport + settled frames.
await page.waitForFunction(
  ({ k, id, w, h }) => {
    const stage = window[k];
    if (stage) {
      const c = stage.getCanvas?.();
      return (
        stage.sceneId === id &&
        typeof stage.stepFrame === 'function' &&
        c?.width >= w &&
        c?.height >= h
      );
    }
    const c = document.querySelector('canvas');
    return Boolean(c && c.width >= w && c.height >= h);
  },
  { k: STAGE_GLOBAL, id: SCENE_ID, w: TARGET_W, h: TARGET_H },
);
await page.evaluate(async (k) => {
  const stage = window[k];
  stage.setManualLoop(true);
  await stage.reset();
  stage.call('setShot', 1);
  // Hide transient snow/rain/spark particles during M12 so flicker audit isolates real z-fighting/shadow acne.
  stage.setParticlesVisible?.(false);
}, STAGE_GLOBAL);
for (let i = 0; i < 60; i++) {
  await page.evaluate((k) => window[k].stepFrame(1 / 60), STAGE_GLOBAL);
  await page.screenshot({ path: `qa/round-1/temporal/frame_${String(i).padStart(3, '0')}.png` });
}
await page.evaluate((k) => window[k].setParticlesVisible?.(true), STAGE_GLOBAL);
await browser.close();
```

#### Zero-dependency Node 22+ Chrome CDP fallback (no `playwright` install)

When `playwright` or `puppeteer` is not installed, drive any local Chrome binary directly via
Node 22+'s native `fetch` and `WebSocket`:

```js
// qa-cdp-capture.mjs — zero-dependency Node 22+ Chrome CDP capture
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const CHROME =
  process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = Number(process.env.CDP_PORT ?? 9249);
const STAGE_GLOBAL = process.env.STAGE_GLOBAL ?? '__STAGE__';
const CLEAN_QUERY = process.env.CLEAN_QUERY ?? '?clean=1';
const W = 1920,
  H = 1080;

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--enable-unsafe-webgpu',
    '--ignore-gpu-blocklist',
    '--force-device-scale-factor=1',
    `--window-size=${W},${H}`,
    'about:blank',
  ],
  { stdio: 'ignore' },
);

const connect = async () => {
  for (let i = 0; i < 40; i++) {
    try {
      const tabs = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = tabs.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((res, rej) => {
          ws.onopen = res;
          ws.onerror = rej;
        });
        let id = 1;
        const pending = new Map();
        ws.onmessage = (e) => {
          const m = JSON.parse(String(e.data));
          if (m.id && pending.has(m.id)) {
            const { res, rej } = pending.get(m.id);
            pending.delete(m.id);
            m.error ? rej(new Error(m.error.message)) : res(m.result);
          }
        };
        const send = (method, params = {}) =>
          new Promise((res, rej) => {
            const cid = id++;
            pending.set(cid, { res, rej });
            ws.send(JSON.stringify({ id: cid, method, params }));
          });
        const evalJs = async (expression) => {
          const r = await send('Runtime.evaluate', {
            expression,
            awaitPromise: true,
            returnByValue: true,
          });
          if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
          return r.result?.value;
        };
        return { send, evalJs, close: () => ws.close() };
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Timed out waiting for Chrome CDP');
};

try {
  const cdp = await connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: W,
    height: H,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await cdp.send('Page.navigate', { url: `${process.env.SCENE_URL}${CLEAN_QUERY}` });
  for (let i = 0; i < 80; i++) {
    const ok = await cdp.evalJs(
      `Boolean(window[${JSON.stringify(STAGE_GLOBAL)}]?.getCanvas()?.width >= ${W})`,
    );
    if (ok) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  await cdp.evalJs(
    `(async () => { const s = window[${JSON.stringify(STAGE_GLOBAL)}]; s.setManualLoop(true); await s.reset(); s.call('setShot', 1); s.setParticlesVisible?.(false); })()`,
  );
  mkdirSync('qa/round-1/temporal', { recursive: true });
  for (let i = 0; i < 60; i++) {
    await cdp.evalJs(`window[${JSON.stringify(STAGE_GLOBAL)}].stepFrame(1 / 60)`);
    // Pitfall: Node 22 native undici WebSocket closes (code 1006) on single messages > ~4 MB, which
    // happens on dense 1920x1080 lossless PNGs and looks like a GPU hang. Use format: 'webp' or
    // 'jpeg' (quality: 98) for dense shots, or use the `ws` package with a raised maxPayload.
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'webp',
      quality: 98,
      fromSurface: true,
    });
    writeFileSync(
      `qa/round-1/temporal/frame_${String(i).padStart(3, '0')}.webp`,
      Buffer.from(data, 'base64'),
    );
  }
  cdp.close();
} finally {
  chrome.kill('SIGKILL');
}
```

## Technical Audits

| Audit            | Tier      | Method / tool                                                                                                                                                                                                                                                                                                                                                                       | Pass threshold                                                                                                                                                                                                                       |
| ---------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Console & GPU    | All       | Collect `console`, `pageerror`, WebGPU uncaptured errors / device-lost across load, idle, unmount                                                                                                                                                                                                                                                                                   | Zero app errors, zero GPU validation errors                                                                                                                                                                                          |
| Backend          | Ship/Flag | Read `renderer.backend.isWebGPUBackend` and adapter info                                                                                                                                                                                                                                                                                                                            | Matches target backend                                                                                                                                                                                                               |
| Image & banding  | Flagship  | `python3 scripts/image_audit.py qa/round-1/M3.png` (add **`--allow-black-backdrop`** when `intent.scale: cosmic` or dark-void studio; relax `--max-black-clip`/`--max-white-clip` for high-contrast `graphic-monochrome` ink-on-paper; zero sampled smooth ramp lines emits `INSUFFICIENT_SAMPLE` instead of false `PASS`, fail-able with `--strict-banding`)                       | `<= 0.5%` clip (unless exempt/relaxed), darkest corner `>= 3` (unless `--allow-black-backdrop`), banding `<= 0.35` with `gradient_lines_sampled > 0`                                                                                 |
| Temporal flicker | Flagship  | `python3 scripts/image_audit.py --temporal-dir qa/round-1/temporal --heatmap qa/round-1/flicker.png` (hide falling snow/rain/sparks via Stage Protocol `setParticlesVisible(false)` during M12 capture, pass **`--ignore-isolated-pixels`** / **`--min-cluster-px 16`** to filter 1–2 px particle speckles, and use repeatable **`--exclude-roi x,y,w,h`** for intentional strobes) | Oscillating flicker pixels `<= 0.25%` outside excluded ROIs; inspect heatmap hotspots                                                                                                                                                |
| GPU & CPU perf   | Ship/Flag | **`ship`:** smooth interactive FPS (no `trackTimestamp` p95 required). **`flagship`:** **GPU p95** via Stage Protocol `getRenderer()` (`WebGPURenderer({ trackTimestamp: true })`) → `await renderer.resolveTimestampsAsync(THREE.TimestampQuery.RENDER)` (`'render'`, from `three/webgpu`) + draw calls/triangles over 10 s                                                        | `ship`: smooth interactive playback (`>= 24 fps`, no sustained stutter). `flagship`: GPU p95 `<= 1×` budget (default `16.7 ms` @ 60 fps) for `c10=2`; `1×–1.5×` = `S2` (`c10=1`); `> 1.5×` = `S1` (`c10=0`); `> 2×` = `S0` (`c10=0`) |
| Disposal         | Flagship  | Mount → unmount 3×; inspect `getRenderer()?.info.memory` and JS heap                                                                                                                                                                                                                                                                                                                | Returns to baseline; zero leak trend                                                                                                                                                                                                 |
| Mesh quality     | Ship/Flag | `check_mesh_quality.py` (`vitrine-blender`) on the `.blend`: topology/watertightness, transforms/scale, UVs, texel-density ratio (`<= 4×`), vertex-color/AO hygiene, polycount & faceted curves                                                                                                                                                                                     | Zero topology/UV/scale/polycount errors; inspect warnings (`--strict` in Flagship)                                                                                                                                                   |
| Asset budget     | Ship/Flag | `check_glb_budget.py` (`vitrine-blender`) against `project_conventions.asset_budget_mb` (default `3.0 MB`; relax e.g. `8–15 MB` for lightmapped ArchViz)                                                                                                                                                                                                                            | `<=` declared budget                                                                                                                                                                                                                 |
| Audio audit      | Flagship* | If `audio.mode != none`: `ffmpeg -i mix.wav -af ebur128=peak=true -f null -` + click scan + causality check (*skip if silent or `ship` without shipped audio)                                                                                                                                                                                                                       | `soundscape`: bed `-24` to `-18 LUFS`, true peak `<= -1.0 dBTP`, zero clicks, 100% visible causes. `audio-reactive` (user music): true peak `<= -1.0 dBTP`, zero clipping, `-14 LUFS` delivery target (`ffmpeg-mastering.md`)        |
| Determinism      | Flagship* | Two stepped renders compared via `ffmpeg -f framemd5` (*skip in `ship` without video capture)                                                                                                                                                                                                                                                                                       | Byte-identical frame hashes (audio-reactive works use offline pre-analyzed FFT JSON)                                                                                                                                                 |

#### Runnable `c10` GPU p95 & 3× remount disposal probe (via `getRenderer()`)

Run inside your Playwright or CDP evaluation harness after the scene mounts (requires
`WebGPURenderer({ trackTimestamp: true })` and Stage Protocol `getRenderer()`):

```js
// Measure 120-frame WebGPU render-pass GPU p95 + draw/triangle telemetry
const perf = await page.evaluate(async (k) => {
  const r = window[k]?.getRenderer?.();
  if (!r) return { error: 'getRenderer() not exposed on stage hook' };
  const samples = [];
  for (let i = 0; i < 120; i++) {
    await new Promise((res) => requestAnimationFrame(res));
    if (typeof r.resolveTimestampsAsync === 'function') {
      const ms = await r.resolveTimestampsAsync('render'); // THREE.TimestampQuery.RENDER
      if (Number.isFinite(ms) && ms > 0) samples.push(ms);
    }
  }
  samples.sort((a, b) => a - b);
  const p95 = samples.length ? samples[Math.floor(samples.length * 0.95)] : null;
  return {
    isWebGPU: Boolean(r.backend?.isWebGPUBackend),
    gpuP95Ms: p95,
    drawCalls: r.info?.render?.drawCalls ?? r.info?.render?.calls ?? null,
    triangles: r.info?.render?.triangles ?? null,
    memory: { geometries: r.info?.memory?.geometries, textures: r.info?.memory?.textures },
  };
}, STAGE_GLOBAL);
// For 3x remount disposal: navigate away & back 3 times (or toggle scene route 3x), recording
// perf.memory after each mount; geometries & textures must return to baseline (zero climb).
```

## 20-Point Intent-Consistent Rubric

Ten criteria × `0 / 1 / 2` (or `N/A` where declared `intent` makes a physical axis inapplicable).
Full descriptors, `N/A` rules, and calibration anchors live in `references/flagship-bar-rubric.md`:

1. **Composition & Silhouette** _(Flagship universal = 2)_
2. Scale & Proportion _(intent-consistent; `N/A` if `scale: abstract`; Flagship = 2 when active)_
3. Contact & Grounding _(active when `grounding: grounded`, OR `grounding: floating` with props seated on a floating landmass; `N/A` only for `grounding: none` or pure mid-air/no-contact elements; Flagship = 2 when active)_
4. Geometry / Form Integrity _(reachable views & close-ups)_
5. Material & Surface Craft _(PBR weathering OR luxury pristine OR NPR stylization; Flagship = 2 when active)_
6. Light & Shadow Design _(or NPR value hierarchy)_
7. **Color & Exposure** _(Flagship universal = 2; `#000000` exempt for `scale: cosmic` / dark-void studio)_
8. Causality, Motion & Sound _(physical OR signal/data-driven causality; audio audit if audio ships)_
9. **Camera & Framing** _(Flagship universal = 2; adapted to `camera_model`)_
10. **Technical Health** _(Flagship universal = 2; scaled to tier)_

## Defect Severity Taxonomy

| Severity        | Definition                                                     | Examples                                                                                                                                                                                                               | Gate impact                               |
| --------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **S0 Blocker**  | Broken or unshippable                                          | Crash, blank canvas, GPU validation error, silent WebGL fallback, console error, NaN pixels, unplayable interactive collapse (`ship`), or `flagship` GPU p95 `> 2×` budget (`c10=0`)                                   | Fails Ship & Flagship                     |
| **S1 Critical** | Visible in hero view, first 3 s, or reachable camera bounds    | Floating/clipping hero (`grounded`), HUD overlap, missing back faces in reachable views, unintended `#000000`/banding, z-fight flicker, loop seam, clipping/broken audio, `flagship` GPU p95 `> 1.5×` budget (`c10=0`) | Fails Ship & Flagship                     |
| **S2 Major**    | Visible at macro, debug angles outside clamp, or subtle polish | Macro contact gap, minor seam outside clamp, subtle tiling, foliage distance thinning, minor leak, `flagship` GPU p95 `1×–1.5×` budget or DPR-only budget miss (`c10=1`)                                               | Lowers score; blocks Flagship if req. < 2 |
| **S3 Minor**    | Polish                                                         | Minor hue mismatch or texel density variance                                                                                                                                                                           | Log for later                             |

Record defects as: `[S1] M7 — bench legs float ~2 cm (inside user orbit); owner: vitrine-blender; verify: M7, M9`.
Rank fixes: `S0` → `S1` → active criteria at `0` → Flagship-required criteria (`c1,7,9,10` + active `c2,3,5`) below `2` → cheapest `S2`.

## Fallback Protocol (no browser or screenshot tools)

1. State explicitly at the top that live rendering/screenshots were unavailable; never invent scores.
2. Run static checks: lint, typecheck, build, `check_glb_budget.py`, `check_mesh_quality.py`,
   `check_grounding.py`, static color-space/disposal/determinism review, and `image_audit.py` on any
   user-provided frames.
3. Mark uncaptured visual criteria `UNVERIFIED`; set gate status **`PROVISIONAL`** (never advances
   to Ship or Capture until evidence arrives).
4. Hand the user the derived shot matrix, adapted capture snippet, and exact output filenames.

## When to Read Which Reference

| Need                                                                        | Read / run                                                 |
| --------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Full 0/1/2 descriptors, `N/A` math, calibration anchors, scorecard template | `references/flagship-bar-rubric.md`                        |
| Automated clipping, `#000000` void (`--allow-black-backdrop`), banding, M12 | `scripts/image_audit.py --help`                            |
| Asset folder size, stray files, and compression audit                       | `check_glb_budget.py` in `vitrine-blender`                 |
| Static 6-dimension `.blend` mesh quality, UV/texel & AO hygiene audit       | `check_mesh_quality.py` in `vitrine-blender`               |
| Blender bbox/raycast floating & interpenetration audit                      | `check_grounding.py` in `vitrine-blender`                  |
| Mastered MP4 `ffprobe` spec audit & 4×2 contact sheet                       | `contact_sheet.py` in `vitrine-cinematography`             |
| Context-aware defect root causes and kill-list replacements                 | `vitrine-lookdev` (`references/anti-pattern-kill-list.md`) |

Write final score, `max_score`, `tier`, and evidence directory to `scene-brief.yaml` → `gates.qa`.
