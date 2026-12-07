---
name: vitrine-soundscape
description: 'Zero-asset physical audio for real-time 3D works with the Web Audio API. Covers acoustic synthesis instead of arcade oscillators (noise beds, space-calibrated convolution IR, irrational-ratio modulation, foley, biophony, anthropophony), strict sound-to-visual causality, autoplay unlock, default-muted UX, click-free ramps, loudness hierarchy with makeup-compensated peak protection and offline FFmpeg mastering, spatial panning and occlusion, disposal, and offline rendering for deterministic video. Use when: adding ambience or foley to a browser scene, fixing clicks, hiss or autoplay errors, building a SoundscapeController, rendering a soundtrack to mux. Not for: music composition, sample-library mixing, speech/TTS, native game-engine audio middleware, or DAW mastering.'
---

# Procedural Soundscape

Make a 3D scene sound like a place, not a game menu, with zero audio files. Real-world sound is
energy exciting a resonator inside a space; synthesize that chain (excitation → resonator →
space → listener) and the ear accepts it. Pure oscillators skip the chain, which is why they
read as "beep".

> **Scope note — environmental soundscape vs. audio-reactive music/FFT:** This skill synthesizes
> **diegetic environmental ambience & foley** (scene events drive sound; starts muted). If instead
> an external music track or live audio stream **drives your 3D visuals** via `AnalyserNode` FFT
> bands (and offline pre-analyzed FFT JSON for deterministic video capture), see
> `vitrine-threejs-webgpu` (`references/specialized-worlds-and-products.md`).

## When to read which reference

| Need                                                                                                                                                      | Read                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Noise beds, space-calibrated IR, irrational LFOs, foley/biophony/anthropophony, occlusion, `SoundscapeController`, shared `buildMasterChain`, offline WAV | `references/acoustic-synthesis.md`                              |
| Driving 3D shaders/compute particles from music or live `AnalyserNode` FFT (+ deterministic offline FFT JSON)                                             | `vitrine-threejs-webgpu` (`specialized-worlds-and-products.md`) |
| Muxing the rendered soundtrack into a video master                                                                                                        | `vitrine-cinematography` (FFmpeg mastering)                     |
| Scoring whether sound matches visible or data-driven causes                                                                                               | `vitrine-visual-qa` (criterion 8)                               |

## 1. From arcade oscillators to acoustic synthesis

| Arcade habit                   | Physical replacement                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------- |
| Sine/square beep for an impact | 2–8 ms filtered noise transient + resonant body (bandpass Q 4–20 or modal partials)               |
| Looping a 1 s noise buffer     | 12 s seamless equal-power crossfaded buffer, random start offset per source                       |
| Static filter on wind          | Cutoff modulated by 2–3 LFOs at irrational ratios (e.g. `f₀`, `f₀·√2`, `f₀·φ`)                    |
| `setInterval` rain ticks       | Stochastic scheduling: random intervals, random pan, per-drop pitch/gain jitter                   |
| Same sample every footstep     | Per-trigger micro-detune ±3–8 %, gain ±2 dB, filter ±10 %                                         |
| Dry signal straight to output  | Shared stereo convolution reverb send calibrated to the space (driest on snow/open field)         |
| Hard clip on loud events       | `WaveShaperNode` tanh soft-clip (drive ≈ 2.6) before glue compressor + calibrated peak protection |

Building blocks, all native nodes: `AudioBufferSourceNode` (noise), `BiquadFilterNode` (resonance,
air absorption, occlusion), `OscillatorNode` (LFOs, modal partials, FM biophony, mains hum),
`GainNode` (envelopes, post-compressor trim), `ConvolverNode` (space), `WaveShaperNode` (saturation),
`StereoPannerNode`/`PannerNode` (place), `DynamicsCompressorNode` (glue + approximate peak protection).

## 2. Sound causality

**In environmental soundscapes (`audio.mode: soundscape`), every sound must have a
visible physical source.** If the viewer cannot point at what makes it, remove it. (For
`audio.mode: audio-reactive` visualizers where music drives geometry, causality runs in reverse —
visuals respond legibly to FFT bands; see `vitrine-lookdev` → `causality-and-restraint.md`.)

- Trigger foley from the same event function that drives the visual (one `emit('splash', pos,
  energy)` feeds particles, ripples and audio) — never from a parallel timer that drifts.
- Scale with physical energy: gain ∝ √energy, brightness (filter cutoff) rises with impact
  velocity, bigger objects resonate lower (frequency ∝ 1/size).
- Delay with distance when visible: thunder after flash by `d / 343` s.
- Beds follow visible state: wind gain tracks visible foliage sway amplitude; rain bed only while
  rain particles render; a fire bed fades with flame height; ballast hum only under lit fixtures.
- Off-screen sources may continue (ambience), but only if established on screen earlier.

## 3. Graph architecture

```
layer sources → layer gain → panner ─┬────────────────────────────────────────────→ glue compressor
                                     └→ send gain → convolver → verb return ──────┘
glue compressor (−14 dB, knee 18, ratio 3.2, attack 8 ms, release 220 ms)
  → high-shelf −4.5 dB @ 6.2 kHz (tames digital hiss)
  → peak-protection compressor (−1.5 dB, knee 0, ratio 20, attack 1 ms, release 50 ms)
  → post-compressor trim gain (−2.5 dB ≈ 0.75, compensates W3C auto makeup gain)
  → master gain → destination
```

- One `AudioContext`, one shared `buildMasterChain(ctx)` (glue compressor, high-shelf,
  peak-protection compressor, post-compressor `trim` gain, convolver + return, master gain); layers
  never connect to `destination` directly.
- **W3C `DynamicsCompressorNode` automatic makeup gain:** every `DynamicsCompressorNode` applies a
  non-disableable post-compression boost `(1 / fullRangeGain)^0.6`. On the soft-knee glue stage
  (`-14 dB`, `knee 18`, `ratio 3.2`), `0 dBFS` falls inside the `18 dB` knee (`[-14, +4] dBFS`),
  so Chromium's `DynamicsCompressorKernel` soft-knee curve yields **`≈ +1.9 dB`** (`+5.8 dB` is
  only the `knee = 0` hard-knee approximation). On the hard-knee peak stage (`-1.5 dB`, `knee 0`,
  `ratio 20`), the exact `+0.86 dB` makeup lifts a `0 dBFS` steady input to `≈ −0.57 dBFS`. The
  calibrated post-compressor `trim` (`−2.5 dB ≈ 0.75`) sits **before** `master` to compensate
  `peakProtect`'s `+0.86 dB` boost plus `~1.65 dB` transient margin so `master = 1.0` stays safely
  under `−1 dBFS` without clipping or distorting meters.
- **Honest live vs. offline peak ceiling:** Web Audio's `DynamicsCompressorNode` (`1 ms` attack, no
  inter-sample oversampling) provides **approximate peak protection** in the browser — not a
  true-peak brickwall limiter. Enforce strict **`≤ −1.0 dBTP` brickwall compliance** in offline
  FFmpeg mastering (`alimiter` / `loudnorm` + `ebur128`).
- Both live playback and offline video rendering call the **exact same** `buildMasterChain(ctx)`
  so the exported video matches the live mix.
- Cache noise buffers per color (white/pink/brown); every source reuses them with a random offset.
- Voice budget: ≤ ~150 live nodes; cap concurrent one-shots per type (voice stealing) — rain at
  35–130 ms intervals spawns ~15 voices/s.

## 4. Autoplay unlock and resume

Browsers start an `AudioContext` created without a user gesture in `suspended` state.

- Create (or `resume()`) the context **inside** a user-gesture handler (`pointerup`, `click`,
  `keydown`). On iOS, call `ctx.resume()` synchronously in the handler before any `await`.
- Treat `unlock()` as idempotent: create graph once, `if (ctx.state !== 'running') await
  ctx.resume()`, guard `if (disposed || !ctx) return false;` **after** `await`, then start every
  **pending layer** registered before unlock.
- Layers registered before unlock are stored as specs, not nodes; `setLayerGain` updates pending
  specs too so pre-unlock crossfade state is preserved.
- Re-check on `visibilitychange`: suspend when hidden, resume on visible only if unmuted. Handle
  iOS `interrupted` state by resuming on the next gesture.

## 5. Default-muted UX

- Start muted for ambient/environmental soundscapes — the scene must read cleanly silent, and
  browsers block autoplay until a gesture anyway. (Dedicated music visualizers still wait for a
  user gesture / "Play" click to unlock `AudioContext`.)
- One persistent mute toggle (speaker icon, `aria-pressed`, keyboard shortcut such as `M`) in the
  persistent HUD or toolbar; its first click is the unlock gesture.
- Remember the preference (`localStorage`), but still wait for a gesture before producing sound.
- Show a subtle "sound available" affordance once; never a modal.

## 6. Click-free gain changes

Discontinuities click. Every gain change is a ramp:

```js
const now = ctx.currentTime;
gain.gain.cancelScheduledValues(now);
gain.gain.setTargetAtTime(target, now, rampSeconds / 3); // ≈ 95 % at 3τ
```

- Mute: target `0.0001`, τ = 0.08 s. Unmute: target = volume, τ = 0.16 s. New layers start at
  `0.0001` and ramp up; removed layers call `cancelScheduledValues(now)` then ramp to `0.0001`
  before stopping.
- Exponential ramps cannot reach 0: envelope floors are `0.0001`; start one-shots at `0.0001`,
  `linearRampToValueAtTime(peak, t + attack)`, `exponentialRampToValueAtTime(0.0001, t + decay)`.
- Never assign `.value` on a sounding param; never `stop()` a source above the floor.
- Spatial/angle crossfades: τ 0.05–0.1 s to avoid zipper noise when the camera moves.

## 7. Loudness hierarchy

| Role                             | Level target                                       | Typical gain                      |
| -------------------------------- | -------------------------------------------------- | --------------------------------- |
| Ambient bed (wind, water)        | ≈ −24 to −18 LUFS short-term, steady               | 0.25–0.5 per layer                |
| Secondary texture (hiss, leaves) | 6–10 dB under the bed                              | 0.03–0.15                         |
| Foley one-shots                  | Peaks 6–12 dB above bed, ≤ −6 dBFS                 | 0.3–0.9 × energy                  |
| Hero event (thunder, impact)     | Brief peaks to −3 dBFS into glue + peak protection | soft-clipped                      |
| Master                           | Live `< −1 dBFS` @ vol 1.0; offline `≤ −1.0 dBTP`  | glue + peak-protect + trim (0.75) |

- Leave headroom: sum of steady layers ≤ 0.8 before the compressor; foley rides on top. Remember
  the soft-knee glue compressor still adds `≈ +1.9 dB` W3C auto makeup gain (and `peakProtect`
  adds `+0.86 dB`) before the post-compressor `trim`.
- Calibrate reverb return to the physical space: **fresh snow 0.05–0.10** (driest), **open field
  0.08–0.15**, **forest 0.18–0.28**, **stone courtyard/street 0.30–0.42**, **canyon/hall
  0.40–0.65**. Per-source send 0.15–0.30 (closer = drier).
- High frequencies tire ears fastest: keep the high shelf; low-pass beds below 2–3 kHz unless
  visibly bright (sea spray, sleet).
- Enforce brickwall true-peak compliance (`≤ −1.0 dBTP`) in offline FFmpeg mastering (`alimiter` /
  `loudnorm`) and verify with `ffmpeg -i mix.wav -af ebur128=peak=true -f null -`.

## 8. Spatial placement, air absorption & occlusion

- 2D placement: `StereoPannerNode` from screen-space x (−1…1), widened ±0.3–0.6 for granular beds.
- 3D placement: `PannerNode` (`panningModel: 'HRTF'`, `distanceModel: 'inverse'`, `refDistance`
  ≈ object size, `rolloffFactor` 1); sync `AudioListener` to the camera via `setTargetAtTime` on
  `positionX/forwardX/upX` with a `setPosition`/`setOrientation` fallback for Firefox.
- **Distance air absorption:** roll off highs with a source low-pass `fc(d) = clamp(20000·e^(−d/d_air), 350, 20000)`.
- **Obstacle occlusion:** raycast camera → source; when blocked, drop cutoff (e.g. `450–900 Hz`)
  and direct gain (`−6 to −12 dB`) while keeping reverb send slightly higher so sound leaks around
  edges.
- View-dependent beds (facing water vs. trees): equal-power `gA = cos(x·π/2)`, `gB = sin(x·π/2)`.

## 9. Disposal checklist (on unmount)

- [ ] Mark disposed first; every scheduled callback and post-`await` continuation checks the flag.
- [ ] `clearTimeout` every pending stochastic/cleanup timeout (track IDs in a `Set`).
- [ ] `stop()` every looping source and LFO (wrapped in try/catch), then `disconnect()` all layer
      nodes, one-shot `onended` nodes, AND every master-chain node (`bus`, `shelf`, `peakProtect`,
      `trim`, `verb`, `verbReturn`, `master`).
- [ ] Clear layer maps, pending specs, listeners and noise-buffer caches.
- [ ] `await ctx.close()`; null every node reference.
- [ ] Remove `visibilitychange` and gesture listeners.
- [ ] Verify: remount 3× — every closed `AudioContext` releases cleanly with no leaked audio
      threads, crackling, node/memory accumulation, or console warnings.

## 10. Deterministic capture

Web Audio runs on its own hardware clock; it cannot be frame-stepped with the video.

- Capture video muted (`--mute-audio`), then render the soundtrack offline with
  `OfflineAudioContext(2, Math.ceil(48000 · duration), 48000)` using the **same**
  `buildMasterChain(ctx)` and seeded PRNG (`mulberry32`), scheduling cues at plan time `at`.
- Enforce offline true-peak brickwall compliance (`≤ −1.0 dBTP`) via FFmpeg (`alimiter` or
  `loudnorm`), verify `ffmpeg -i mix-master.wav -af ebur128=peak=true -f null -`, then mux with
  `-c:v copy -c:a aac -b:a 256k -ar 48000 -shortest` (see `vitrine-cinematography`).
- Keep synthesis functions context-agnostic (`(ctx: BaseAudioContext, dest, t, rng) => void`).

## 11. Done checklist

- [ ] Every audible layer maps to a visible, on-screen-established source.
- [ ] Starts muted; unlocks on first gesture; pending layers start and ramp smoothly after unlock.
- [ ] No clicks on mute/unmute, layer add/remove or angle crossfades (listen at 100 % volume).
- [ ] Beds use irrational-ratio LFOs; IR calibrated to space; foley jittered; no audible period.
- [ ] Shared `buildMasterChain` with makeup-compensated post-compressor `trim` (`master = 1.0` stays
      `< −1 dBFS`); offline FFmpeg master verified `≤ −1.0 dBTP` via `ebur128`.
- [ ] Disposal disconnects every master-chain and layer node; verified across 3× remounts.
