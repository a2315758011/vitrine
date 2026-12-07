# Stage Protocol

Purpose: a portable contract that lets any headless driver frame-step, direct and capture a
real-time 3D scene deterministically, independent of engine or framework. The Stage Protocol hook
defaults to `window.__STAGE__` and is overridable per project via `project_conventions.stage_global`.

## Contents

1. Contract (`StageController` TypeScript interface)
2. Method semantics
3. Readiness handshake and clean mode
4. Director actions and shots
5. JSON cue plan schema
6. Adapter: vanilla Three.js
7. Adapter: React Three Fiber
8. Adapter: custom engine / generic rAF loop
9. Headless driver (Puppeteer + CDP + FFmpeg)

## 1. Contract

```ts
// stage-protocol.ts — copy into any project; zero dependencies.
export type DirectorAction = (...args: unknown[]) => unknown;

export interface StageController {
  /** Stable id of the mounted scene; drivers verify it before capturing. */
  readonly sceneId: string;
  /** The canvas actually presented (drivers check its backing size). */
  getCanvas(): HTMLCanvasElement | null;
  /** Optional: return the engine renderer (e.g. THREE.WebGPURenderer) for GPU timestamp p95 & renderer.info.memory leak audits. */
  getRenderer?(): unknown;
  /** true: stop the engine's own rAF loop; frames advance only via stepFrame. */
  setManualLoop(enabled: boolean): void;
  /** Advance simulation by exactly dtSeconds, render once, resolve after presentation. */
  stepFrame(dtSeconds?: number): Promise<void>;
  /** Multiplies dt for simulation (slow motion < 1 < fast forward). */
  setTimeScale(scale: number): void;
  /** Freeze simulation time while still rendering (dt = 0). */
  setPaused(paused: boolean): void;
  /** Show or hide every DOM overlay drawn above the canvas. */
  setHudVisible(visible: boolean): void;
  /** Optional: show or hide transient particles (snow, rain, sparks) so temporal flicker audits isolate real z-fighting/shadow acne. */
  setParticlesVisible?(visible: boolean): void;
  /** Restore initial state: camera Shot 1, elapsed 0, PRNG reseeded, transient effects cleared. */
  reset(): void | Promise<void>;
  /** Invoke a named director action; unknown names return undefined, never throw. */
  call(action: string, ...args: unknown[]): unknown;
  /** Names accepted by call(), for discovery and plan validation. */
  actions(): string[];
}

declare global {
  interface Window {
    __STAGE__?: StageController;
    [key: string]: unknown;
  }
}

/** Attach to the configured Stage Protocol hook (default window.__STAGE__; override via project_conventions.stage_global). */
export function installStage(stage: StageController, globalKey = '__STAGE__'): () => void {
  (window as unknown as Record<string, unknown>)[globalKey] = stage;
  return () => {
    const w = window as unknown as Record<string, unknown>;
    if (w[globalKey] === stage) delete w[globalKey];
  };
}
```

## 2. Method semantics

| Method                    | Must                                                                                                                                                       | Must not                                                  |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `getRenderer?()`          | Return the live renderer instance (e.g. `WebGPURenderer`) for `trackTimestamp` p95 and `renderer.info.memory` audits                                       | Allocate a new renderer or mutate render state            |
| `setManualLoop(true)`     | Cancel the rAF / `setAnimationLoop` callback; keep all state                                                                                               | Reset elapsed time or reallocate resources                |
| `setManualLoop(false)`    | Reset the wall-clock reference (`last = performance.now()`) then restart the loop                                                                          | Apply the whole paused gap as one huge dt                 |
| `stepFrame(dt)`           | Clamp `dt` to `[0, 0.1]`, run `update(dt · timeScale)` then `render()`, then await one rAF (WebGPU: optionally `await device.queue.onSubmittedWorkDone()`) | Read wall-clock time; skip rendering when paused          |
| `setTimeScale(s)`         | Scale simulation dt only                                                                                                                                   | Scale camera director tracks driven by the capture script |
| `setPaused(p)`            | Pass `dt = 0` to simulation, still render                                                                                                                  | Stop rendering (screenshots would go stale)               |
| `setParticlesVisible?(v)` | Toggle atmospheric/transient particle layers (snow, rain, sparks) for clean temporal flicker audits                                                        | Dispose GPU particle buffers or alter non-particle lights |
| `reset()`                 | Return to the exact state of the first frame after load                                                                                                    | Re-download assets                                        |
| `call(name, …args)`       | Route to the scene's action map; ignore unknown names                                                                                                      | Throw on unknown names (plans must stay portable)         |

Why await one rAF after rendering: the screenshot API captures the composited surface; resolving
before presentation captures the previous frame and shifts every cue by one frame.

## 3. Readiness handshake and clean mode

The driver polls the Stage Protocol hook (default `window.__STAGE__`, overridable via
`project_conventions.stage_global`, every 250 ms, ≤ 20 s) until all hold:

```js
const stage = window[STAGE_GLOBAL]; // default '__STAGE__'
Boolean(
  stage &&
  stage.sceneId === EXPECTED_ID &&
  typeof stage.stepFrame === 'function' &&
  stage.getCanvas()?.width >= TARGET_WIDTH,
);
```

Then wait ≈ 1.4 s of real time (shader pipelines, environment-map prefiltering, texture uploads),
switch to manual loop (`setManualLoop(true)`), **immediately call `await stage.reset()`** (and
`call('setShot', initialShot)` when `initialShot !== 1`) so wall-clock rAF time elapsed during load
never contaminates `elapsed`, and discard 12 deterministic warm-up `stepFrame` steps. Install the
Stage Protocol hook only after assets are loaded, so its presence alone already means "content
ready".

Clean mode: the configured clean query (`project_conventions.clean_query`, default `?clean=1`) hides
every overlay (HUD, inspector, hints, cursors, toasts) from the first paint — not after a timeout —
so frame 0 is clean. Optional `&shot=N` selects the initial shot. `setHudVisible(false)` is the
runtime equivalent.

## 4. Director actions and shots

- Required action: `setShot(n: 1 | 2 | 3)` — snaps camera position, target and FOV to the named
  shot and resets orbit damping velocity (otherwise inertia drifts the first frames).
- Recommended: `orbitBy(dAzimuthDeg, dPolarDeg, seconds)` (eased internally from stepped time),
  plus scene-specific causal events (`triggerGust`, `openGate`, `strikeBell`) named as verbs.
- Actions must be deterministic: any randomness comes from the scene's seeded PRNG.

## 5. JSON cue plan schema

```json
{
  "initialShot": 1,
  "duration": 15,
  "cues": [
    { "at": 0.17, "call": "triggerGust" },
    { "at": 0.5, "call": "flareLight", "args": [1.6] },
    { "at": 4.5, "shot": 2 },
    { "at": 6.3, "duration": 4.0, "orbit": [45, -6], "easing": "smoothstep" },
    { "at": 9.0, "timeScale": 0.5 },
    { "at": 10.6, "shot": 1 },
    { "at": 10.6, "timeScale": 1.0 }
  ]
}
```

| Field              | Type                       | Meaning                                                                 |
| ------------------ | -------------------------- | ----------------------------------------------------------------------- |
| `initialShot`      | int                        | Shot applied before warm-up                                             |
| `duration`         | seconds                    | `totalFrames = round(duration · fps)`                                   |
| `cues[].at`        | seconds                    | Fires on frame `round(at · fps)`, before that frame's step              |
| `cues[].shot`      | int                        | `call('setShot', n)`                                                    |
| `cues[].call/args` | string, array              | `call(name, ...args)`; JSON `null` stands for "use default"             |
| `cues[].timeScale` | number                     | `setTimeScale(n)`                                                       |
| `cues[].orbit`     | `[dx, dy]` px + `duration` | Pointer drag from canvas center, eased per frame; release on last frame |
| `cues[].easing`    | `smoothstep` \| `linear`   | Orbit easing (default smoothstep)                                       |

Validate before recording: every `call` exists in `actions()`, `at < duration`, orbit peak speed
`1.5 · Δθ_deg / duration ≤ 6°/s` with `Δθ_deg = 360 · dx · rotateSpeed / viewportHeight`, and
screen-space edge drift `(ω_deg / fps) · (W / hFOV_deg) ≤ 2–3 px/frame` without motion blur.

## 6. Adapter: vanilla Three.js

```ts
import * as THREE from 'three/webgpu'; // or 'three' with WebGLRenderer
import { installStage } from './stage-protocol';

export function mountStage(opts: {
  id: string;
  renderer: THREE.WebGPURenderer;
  update: (dt: number, elapsed: number) => void; // all simulation lives here
  render: () => void; // e.g. () => renderer.render(scene, camera)
  actions: Record<string, (...a: unknown[]) => unknown>;
  hud: HTMLElement;
  onReset: () => void;
  onParticlesVisible?: (visible: boolean) => void;
}) {
  let elapsed = 0,
    last = performance.now(),
    timeScale = 1,
    paused = false;
  const step = (dt: number) => {
    const sim = paused ? 0 : Math.min(Math.max(dt, 0), 0.1) * timeScale;
    elapsed += sim;
    opts.update(sim, elapsed);
    opts.render();
  };
  const tick = (now: number) => {
    step((now - last) / 1000);
    last = now;
  };
  opts.renderer.setAnimationLoop(tick);
  return installStage({
    sceneId: opts.id,
    getCanvas: () => opts.renderer.domElement,
    getRenderer: () => opts.renderer,
    setManualLoop: (on) => {
      if (!on) last = performance.now();
      opts.renderer.setAnimationLoop(on ? null : tick);
    },
    stepFrame: async (dt = 1 / 60) => {
      step(dt);
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
    },
    setTimeScale: (s) => (timeScale = s),
    setPaused: (p) => (paused = p),
    setHudVisible: (v) => (opts.hud.style.display = v ? '' : 'none'),
    setParticlesVisible: opts.onParticlesVisible,
    reset: () => {
      elapsed = 0;
      opts.onReset();
    },
    call: (name, ...args) => opts.actions[name]?.(...args),
    actions: () => Object.keys(opts.actions),
  });
}
```

## 7. Adapter: React Three Fiber

R3F's `advance(timestamp)` (from `useThree`) renders one frame; with `frameloop="never"` the
timestamp (seconds) becomes `state.clock.elapsedTime`, and `useFrame` receives the matching delta.

```tsx
import { useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { installStage } from './stage-protocol';

export function StageBridge(props: {
  id: string;
  actions: Record<string, (...a: unknown[]) => unknown>;
  onHud: (visible: boolean) => void;
  onReset: () => void;
  onParticlesVisible?: (visible: boolean) => void;
}) {
  const { gl, advance, setFrameloop, clock } = useThree();
  const stateRef = useRef({ elapsed: 0, timeScale: 1, paused: false });
  const cbRef = useRef(props);
  cbRef.current = props;

  useEffect(() => {
    const s = stateRef.current;
    return installStage({
      sceneId: props.id,
      getCanvas: () => gl.domElement,
      getRenderer: () => gl,
      setManualLoop: (on) => {
        const prev = clock.elapsedTime;
        setFrameloop(on ? 'never' : 'always');
        // setFrameloop resets clock.elapsedTime to 0; restore so elapsed is preserved with no delta spike.
        clock.elapsedTime = prev;
        if (on) clock.oldTime = prev;
        s.elapsed = prev;
      },
      stepFrame: async (dt = 1 / 60) => {
        s.elapsed += s.paused ? 0 : Math.min(Math.max(dt, 0), 0.1) * s.timeScale;
        advance(s.elapsed);
        await new Promise<void>((r) => requestAnimationFrame(() => r()));
      },
      setTimeScale: (v) => (s.timeScale = v),
      setPaused: (p) => (s.paused = p),
      setHudVisible: (v) => cbRef.current.onHud(v),
      setParticlesVisible: (v) => cbRef.current.onParticlesVisible?.(v),
      reset: () => {
        s.elapsed = 0;
        clock.elapsedTime = 0;
        clock.oldTime = 0;
        if (clock.running) clock.start();
        cbRef.current.onReset();
      },
      call: (name, ...args) => cbRef.current.actions[name]?.(...args),
      actions: () => Object.keys(cbRef.current.actions),
    });
  }, [gl, advance, setFrameloop, clock, props.id]);
  return null;
}
// <Canvas><StageBridge id="my-scene" actions={actions} onHud={setHud} onReset={reset} />...</Canvas>
```

In `useFrame((state, delta) => …)` use only `delta` / `state.clock.elapsedTime`; never call
`performance.now()`.

## 8. Adapter: custom engine / generic rAF loop

```ts
import { installStage, type StageController } from './stage-protocol';

export function createLoop(
  id: string,
  canvas: HTMLCanvasElement,
  frame: (dt: number) => void,
  actions: Record<string, (...a: unknown[]) => unknown> = {},
): StageController {
  let raf = 0,
    last = 0,
    manual = false,
    timeScale = 1,
    paused = false;
  const advance = (dt: number) => frame(paused ? 0 : Math.min(Math.max(dt, 0), 0.1) * timeScale);
  const tick = (now: number) => {
    if (manual) return;
    raf = requestAnimationFrame(tick);
    advance(last ? (now - last) / 1000 : 0);
    last = now;
  };
  raf = requestAnimationFrame(tick);
  const stage: StageController = {
    sceneId: id,
    getCanvas: () => canvas,
    setManualLoop: (on) => {
      if (on === manual) return;
      manual = on;
      if (on) cancelAnimationFrame(raf);
      else {
        last = 0;
        raf = requestAnimationFrame(tick);
      }
    },
    stepFrame: (dt = 1 / 60) => {
      advance(dt);
      return new Promise((r) => requestAnimationFrame(() => r()));
    },
    setTimeScale: (s) => (timeScale = s),
    setPaused: (p) => (paused = p),
    setHudVisible: (v) => document.body.classList.toggle('hud-hidden', !v),
    reset: () => actions.reset?.(),
    call: (name, ...args) => actions[name]?.(...args),
    actions: () => Object.keys(actions),
  };
  installStage(stage);
  return stage;
}
```

The `last = 0` sentinel makes the first frame after resuming use `dt = 0` instead of the paused gap.

## 9. Headless driver (Puppeteer + CDP + FFmpeg)

```js
// record.mjs — node record.mjs <url> <sceneId> plan.json out.mp4
import puppeteer from 'puppeteer';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [url, sceneId, planPath, out] = process.argv.slice(2);
const plan = JSON.parse(readFileSync(planPath, 'utf8'));
const STAGE_KEY = plan.stageGlobal ?? process.env.STAGE_GLOBAL ?? '__STAGE__';
const W = 1920,
  H = 1080,
  FPS = 60,
  frames = Math.round(plan.duration * FPS);
const browser = await puppeteer.launch({
  headless: true, // new headless mode (Puppeteer >= 22)
  args: [
    '--enable-unsafe-webgpu',
    '--ignore-gpu-blocklist',
    '--force-device-scale-factor=1',
    '--hide-scrollbars',
    '--mute-audio',
    `--window-size=${W},${H}`,
  ],
});
const page = await browser.newPage();
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
const target = new URL(url);
target.searchParams.set('clean', '1'); // or apply project_conventions.clean_query
target.searchParams.set('shot', String(plan.initialShot ?? 1));
await page.goto(target.toString());
await page.waitForFunction(
  (k, id, w) => window[k]?.sceneId === id && window[k].getCanvas()?.width >= w,
  { timeout: 20000 },
  STAGE_KEY,
  sceneId,
  W,
);
await new Promise((r) => setTimeout(r, 1400)); // pipelines + env maps settle
const stage = (fn, ...a) => page.evaluate(fn, ...a);
await stage((k) => window[k].setManualLoop(true), STAGE_KEY);
// Critical for framemd5 determinism: reset() AFTER setManualLoop(true) and BEFORE warm-up
// so wall-clock rAF time accumulated during load/settle never contaminates elapsed or PRNG state.
await stage(async (k) => {
  await window[k].reset();
}, STAGE_KEY);
if (plan.initialShot !== undefined)
  await stage((k, n) => window[k].call('setShot', n), STAGE_KEY, plan.initialShot);
for (let i = 0; i < 12; i++) await stage((k, dt) => window[k].stepFrame(dt), STAGE_KEY, 1 / FPS);

const ff = spawn(
  'ffmpeg',
  [
    '-y',
    '-f',
    'image2pipe',
    '-framerate',
    String(FPS),
    '-i',
    '-',
    '-vf',
    'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,' +
      'setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
    '-c:v',
    'libx264',
    '-profile:v',
    'high',
    '-level:v',
    '4.2',
    '-preset',
    'slow',
    '-crf',
    '16',
    '-maxrate',
    '16M',
    '-bufsize',
    '32M',
    '-g',
    String(FPS * 2),
    '-pix_fmt',
    'yuv420p',
    '-color_range',
    'tv',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-colorspace',
    'bt709',
    '-movflags',
    '+faststart',
    out,
  ],
  { stdio: ['pipe', 'inherit', 'inherit'] },
);
const cdp = await page.createCDPSession();
const byFrame = new Map();
const orbitTracks = [];
for (const c of plan.cues) {
  const f = Math.round(c.at * FPS);
  if (c.orbit) {
    const durFrames = Math.max(1, Math.round((c.duration ?? 1) * FPS));
    orbitTracks.push({
      startFrame: f,
      durFrames,
      endFrame: f + durFrames,
      dx: c.orbit[0],
      dy: c.orbit[1],
      easing: c.easing === 'linear' ? 'linear' : 'smoothstep',
    });
  } else {
    byFrame.set(f, [...(byFrame.get(f) ?? []), c]);
  }
}
const cx = W / 2,
  cy = H / 2;
for (let f = 0; f < frames; f++) {
  for (const c of byFrame.get(f) ?? []) {
    if (c.shot !== undefined)
      await stage((k, n) => window[k].call('setShot', n), STAGE_KEY, c.shot);
    if (c.call) await stage((k, n, a) => window[k].call(n, ...a), STAGE_KEY, c.call, c.args ?? []);
    if (c.timeScale !== undefined)
      await stage((k, s) => window[k].setTimeScale(s), STAGE_KEY, c.timeScale);
  }
  for (const t of orbitTracks) {
    if (f === t.startFrame) {
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: cx,
        y: cy,
        button: 'left',
        buttons: 1,
        clickCount: 1,
      });
    } else if (f > t.startFrame && f <= t.endFrame) {
      const u = Math.min(1, (f - t.startFrame) / t.durFrames);
      const ease = t.easing === 'linear' ? u : u * u * (3 - 2 * u);
      const x = cx + t.dx * ease;
      const y = cy + t.dy * ease;
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x,
        y,
        button: 'left',
        buttons: 1,
      });
      if (f === t.endFrame || f === frames - 1) {
        await cdp.send('Input.dispatchMouseEvent', {
          type: 'mouseReleased',
          x,
          y,
          button: 'left',
          buttons: 0,
          clickCount: 1,
        });
      }
    }
  }
  await stage((k, dt) => window[k].stepFrame(dt), STAGE_KEY, 1 / FPS);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  if (!ff.stdin.write(Buffer.from(data, 'base64')))
    await new Promise((r) => ff.stdin.once('drain', r));
}
ff.stdin.end();
await new Promise((r, j) =>
  ff.on('close', (code) => (code === 0 ? r() : j(new Error(`ffmpeg ${code}`)))),
);
await browser.close();
```

Notes:

- Orbit tracks: on `startFrame` send `mousePressed` at canvas center; for each following frame
  `mouseMoved` to `center + [dx, dy] · ease(u)`; `mouseReleased` on `endFrame`. Prefer an
  `orbitBy` director action when available — it is independent of pointer sensitivity.
- Playwright equivalent: `const cdp = await page.context().newCDPSession(page)`; the rest is identical.
- GPU flags differ by OS: macOS often needs `--use-angle=metal`; Linux servers need a real GPU or
  `--enable-features=Vulkan`; verify `navigator.gpu` before recording.
- `--fast` drafts: `format: 'jpeg', quality: 98` is ≈ 4× faster; final masters stay PNG.
- Throughput is typically 3–8 frames/s at 1080p; a 15 s 60 fps master (900 frames) takes 2–5 min.
