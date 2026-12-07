# Interaction Tiers & Game Feel

Scope contracts and feel standards for interactive real-time 3D. Pick the tier during creative
direction and write it to `direction.interaction_tier`; it bounds what Build is allowed to add.

## Contents

1. Tier scope boundaries
2. Latency and feedback budget
3. Feedback layering
4. Camera feel and spring math
5. Hitstop, easing, and impact
6. Input mapping and hit areas
7. Simulation loop and determinism
8. Restraint and accessibility
9. Tier acceptance checklists

---

## 1. Tier Scope Boundaries

| Dimension        | Ambient                             | Tactile Toy                               | Playable Micro-Game                              |
| ---------------- | ----------------------------------- | ----------------------------------------- | ------------------------------------------------ |
| Viewer role      | Witness                             | Hand                                      | Player                                           |
| Verbs            | Orbit, zoom, optional layer toggle  | Poke, drag, pour, ring, light — 1–3 verbs | 1–3 verbs with rules                             |
| Goal / fail      | None                                | None; play is its own reward              | Clear goal, win and fail states                  |
| Session length   | Unbounded looping                   | 10 s–3 min of discovery                   | 30 s–2 min per loop, instant restart             |
| UI               | None beyond orbit hint              | Optional one-line affordance hint         | Minimal score/timer; diegetic where possible     |
| Persistence      | None                                | Ephemeral; world settles back             | Best score at most                               |
| Must NOT include | Click-to-trigger spectacle reliance | Scores, timers, lose screens              | Menus, levels, inventories, multi-line tutorials |

Promotion rule: if a Tactile Toy needs a score to be fun, strengthen the physical response before
promoting to Micro-Game. Demotion rule: if a Micro-Game's rules need more than one sentence to
explain, cut rules until they fit in one sentence.

---

## 2. Latency and Feedback Budget

| Stage                         | Budget                                                                 |
| ----------------------------- | ---------------------------------------------------------------------- |
| Input → first visible change  | ≤ 100 ms hard cap; target **≤ 33 ms (1–2 frames at 60 fps)**           |
| Input → audio onset           | ≤ 50 ms after visual (schedule on `ctx.currentTime`, not `setTimeout`) |
| Hover / press affordance      | **Next rendered frame** after the pointer event                        |
| Long consequence (wave, fall) | Starts ≤ 33 ms; unfolds over seconds                                   |

- Mutate simulation state inside the pointer handler so the very next rendered frame shows the
  response. Never block first feedback on async asset loads or physics settles.
- Pre-warm shaders and pipelines for interactive FX during initial load (`compileAsync` or a zero-
  intensity warm-up frame) to eliminate 100–500 ms first-use compile stalls.
- Use `pointerdown`/`pointermove`/`pointerup` and `getCoalescedEvents()` for high-rate drag input.

---

## 3. Feedback Layering

A satisfying interaction answers through multiple physically caused channels at once:

| Layer              | Example for "tap the water"                                                |
| ------------------ | -------------------------------------------------------------------------- |
| Primary visual     | Expanding capillary-gravity ripple ring at the exact raycast hit point     |
| Secondary visual   | Caustics on the bed distort; floating debris bobs                          |
| Audio              | Filtered-noise splash + brief damped droplet cavity (`vitrine-soundscape`) |
| Camera (sparingly) | None for a light tap; bounded trauma shake only on heavy physical impacts  |
| World memory       | Ripple decays over 2–4 s; surface returns smoothly to equilibrium          |

Vary every repetition by ±5–10% in scale, timing, and pitch so repeated pokes never feel canned.

---

## 4. Camera Feel and Spring Math

- **Exponential smoothing** (simple, framerate-independent, first-order):
  `x += (target - x) * (1 - Math.exp(-k * dt))` with `k ∈ [6, 12]` for snappy-yet-weighted orbit
  damping. Note: exponential smoothing is first-order (starts moving at peak speed), not a
  second-order spring.
- **Critically damped spring (`ζ = 1`)** (true second-order inertia, zero overshoot, smooth
  acceleration from rest — ideal for camera target tracking and tactile props):

  ```ts
  function stepCriticallyDamped(x: number, v: number, target: number, omega: number, dt: number) {
    // Analytical solution to x'' + 2*omega*x' + omega^2*(x - target) = 0
    const d = x - target;
    const e = Math.exp(-omega * dt);
    const nextX = target + (d + (v + omega * d) * dt) * e;
    const nextV = (v - (v + omega * d) * omega * dt) * e;
    return [nextX, nextV] as const;
  }
  ```

- **Orbit & zoom limits:** clamp polar angle to keep undersides and backdrop seams hidden (e.g.
  15°–80° from zenith for tabletop dioramas); clamp zoom so macro close-ups never clip geometry and
  zoom-out never reveals world cutoffs.
- **Look-ahead (games):** offset camera target 10–20% along velocity via a critically damped spring.
- **Trauma shake:** `trauma ∈ [0, 1]` decays linearly (~1.5/s); offset = `maxOffset · trauma² ·
  smoothNoise(t · freq)` (never white random per frame). Cap rotational shake at `<= 1–2°`. Only
  trigger on heavy visible impacts.
- **Auto-orbit in Ambient:** `3.5°–6°/s` (or locked-off `0°/s`), pauses immediately on user input,
  eases back in after 4–8 s idle.

---

## 5. Hitstop, Easing, and Impact

- **Hitstop:** pause or slow simulation time (never rendering) for 40–120 ms on heavy contact,
  scaled by impact energy; keep audio running so the pause reads as mass, not frame drop.
- **Anticipation → action → follow-through:** 60–150 ms wind-up for heavy triggered actions; 5–15%
  underdamped overshoot (`ζ ≈ 0.65–0.8`) for elastic settles.
- **Material honesty:** rigid stone/metal chips, dusts, or rings — never squashes. Reserve squash
  and stretch for genuinely deformable materials (cloth, rubber, liquid).

---

## 6. Input Mapping and Hit Areas

| Input    | Mapping guidance                                                                     |
| -------- | ------------------------------------------------------------------------------------ |
| Mouse    | Left drag orbit, wheel zoom, click to act; right drag pan only if justified          |
| Touch    | One finger orbit, pinch zoom, tap to act (distinguish tap `< 200 ms`, `< 8 px` move) |
| Keyboard | Mirror primary verb on Space/Enter for accessibility                                 |
| Gamepad  | Only for Micro-Games designed around it                                              |

- Raycast against invisible simplified hit proxies enlarged 10–30% beyond slender meshes (ropes,
  stems, switches).
- Hit-test on `pointerdown`; commit destructive or irreversible actions on `pointerup`.
- Show hover affordance (cursor change, subtle highlight) strictly on interactive targets.

---

## 7. Simulation Loop and Determinism

- Step physics and gameplay on a fixed timestep (`1/60` or `1/120` s) with an accumulator; clamp
  frame delta (`<= 0.1` s) after tab switches.
- Seed all randomness (`mulberry32(seed)`) so QA and captures are reproducible.
- Expose every verb as a named action on the Stage Protocol hook (default `window.__STAGE__`; `vitrine-cinematography`) so
  deterministic captures can trigger interactions on exact frames.
- Drive every animation and shader uniform from stepped `elapsed`, never from `performance.now()`.

---

## 8. Restraint and Accessibility

- One refined hero verb beats five shallow ones.
- Respect `prefers-reduced-motion`: disable trauma shake and auto-orbit, shorten particle bursts.
- Start audio muted until a user gesture; never require sound to understand state.
- Keep interaction visuals diegetic — no debug gizmos or default browser focus boxes over the canvas.

---

## 9. Tier Acceptance Checklists

**Ambient**

- [ ] World performs a readable cycle within 5 s without input.
- [ ] Orbit and zoom clamps never expose undersides, holes, or world edges.
- [ ] Auto-orbit (if enabled) yields immediately on input and resumes smoothly.

**Tactile Toy**

- [ ] Every verb gives visible feedback within ≤ 33 ms (hard cap ≤ 100 ms) across ≥ 2 channels.
- [ ] Responses are physically caused and vary subtly on repetition.
- [ ] World settles back cleanly; spam input never leaves permanent clutter.
- [ ] Zero scores, timers, or fail states.

**Playable Micro-Game**

- [ ] Rules fit in one sentence; first win reachable within 30 s.
- [ ] Fail state is readable and restarts in ≤ 1 s.
- [ ] Fixed-timestep deterministic simulation; holds 60 fps at peak action.
