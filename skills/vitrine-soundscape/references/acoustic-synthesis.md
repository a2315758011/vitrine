# Acoustic Synthesis Recipes

Purpose: copy-ready Web Audio code for physically motivated beds, space-calibrated reverb,
irrational-ratio modulation, foley, biophony, anthropophony, air absorption, occlusion, and a
shared live/offline master chain written against `BaseAudioContext`.

## Contents

1. Seeded randomness, envelopes and shared master chain
2. Seamless 12 s noise beds (white / pink / brown)
3. Space-calibrated stereo impulse response (`ConvolverNode`)
4. Irrational-ratio chaotic modulation (wind, rain, water, fire)
5. Physical foley, biophony and anthropophony recipes
6. Spatialization, Firefox listener fallback, air absorption & occlusion
7. Minimal `SoundscapeController`
8. Offline render, WAV export and `ebur128` verification

## 1. Seeded randomness, envelopes and shared master chain

```ts
export type Rng = () => number; // [0, 1)

export const PHI = (1 + Math.sqrt(5)) / 2; // ≈ 1.6180339887

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const jitter = (rng: Rng, v: number, pct: number) => v * (1 + (rng() * 2 - 1) * pct);

/** One-shot envelope: floor → peak in `attack` → floor by `decay` (exponential). */
export function envelope(
  ctx: BaseAudioContext,
  t: number,
  peak: number,
  attack: number,
  decay: number,
) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

/** tanh soft-clip curve for impacts and blasts. */
export function softClipCurve(drive = 2.6, n = 512) {
  const c = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) c[i] = Math.tanh(((i * 2) / (n - 1) - 1) * drive);
  return c;
}

export interface MasterChain {
  bus: DynamicsCompressorNode;
  verb: ConvolverNode;
  trim: GainNode;
  master: GainNode;
  dispose: () => void;
}

/**
 * W3C Web Audio DynamicsCompressorNode applies non-disableable auto makeup gain:
 *   makeupGain = (1 / fullRangeGain)^0.6
 * For a hard knee (knee = 0), fullRangeGain_dB = threshold * (1 - 1 / ratio) is exact:
 *   peakProtect (-1.5 dB, knee 0, ratio 20) adds +0.86 dB, lifting a 0 dBFS input to -0.57 dBFS.
 * For a soft knee where 0 dBFS falls inside [threshold, threshold + knee] — such as the glue
 * stage (-14 dB, knee 18, ratio 3.2) — Chromium's DynamicsCompressorKernel soft-knee curve yields
 * ~+1.9 dB (+5.78 dB is only the hard-knee approximation).
 */
function hardKneeAutoMakeupDb(threshold: number, ratio: number): number {
  return -0.6 * (threshold * (1 - 1 / ratio));
}

/**
 * Shared master bus used identically by live SoundscapeController and OfflineAudioContext renders:
 * glue compressor -> air high-shelf -> approximate peak-protection compressor -> calibrated
 * post-compressor trim gain -> master gain -> output, with space-calibrated stereo convolution
 * reverb returning into the glue compressor.
 *
 * The post-compressor `trim` (~-2.5 dB, gain ~0.75) compensates W3C auto makeup gain + transient
 * overshoot margin so `master = 1.0` stays safely under -1 dBFS without clipping or distorting
 * output meters. Note: Web Audio DynamicsCompressorNode (1 ms attack, no oversampling) provides
 * approximate peak protection only — enforce true -1.0 dBTP brickwall compliance in offline FFmpeg
 * mastering (alimiter / loudnorm + ebur128).
 */
export function buildMasterChain(
  ctx: BaseAudioContext,
  opts: {
    initialGain?: number;
    reverbReturn?: number;
    ir?: IROptions;
    rng?: Rng;
  } = {},
): MasterChain {
  const bus = new DynamicsCompressorNode(ctx, {
    threshold: -14,
    knee: 18,
    ratio: 3.2,
    attack: 0.008,
    release: 0.22,
  });
  const shelf = new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 6200, gain: -4.5 });
  const peakProtect = new DynamicsCompressorNode(ctx, {
    threshold: -1.5,
    knee: 0,
    ratio: 20,
    attack: 0.001,
    release: 0.05,
  });
  // Compensate peakProtect's exact +0.86 dB hard-knee auto makeup gain + ~1.65 dB transient safety margin (~-2.5 dB)
  const trimDb = -(hardKneeAutoMakeupDb(-1.5, 20) + 1.65);
  const trim = new GainNode(ctx, { gain: Math.pow(10, trimDb / 20) }); // ≈ 0.75
  const master = new GainNode(ctx, { gain: opts.initialGain ?? 0.7 });
  const verb = new ConvolverNode(ctx, { buffer: outdoorIR(ctx, opts.ir, opts.rng) });
  const verbReturn = new GainNode(ctx, { gain: opts.reverbReturn ?? 0.22 });

  bus.connect(shelf).connect(peakProtect).connect(trim).connect(master).connect(ctx.destination);
  verb.connect(verbReturn).connect(bus);

  return {
    bus,
    verb,
    trim,
    master,
    dispose: () => {
      for (const node of [verb, verbReturn, bus, shelf, peakProtect, trim, master]) {
        try {
          node.disconnect();
        } catch {}
      }
    },
  };
}
```

Use `Math.random` only in live-only code paths; pass `rng` everywhere a render must be
reproducible.

## 2. Seamless 12 s noise beds

Why 12 s: shorter loops expose a rhythmic period within a minute; 12 s plus random start offsets
per source and modulation make repetition inaudible. Why equal-power: noise is uncorrelated, so a
`sin`/`cos` crossfade keeps power constant (a linear fade dips ≈ 3 dB at the seam).

```ts
export type NoiseColor = 'white' | 'pink' | 'brown';

export function seamlessNoise(
  ctx: BaseAudioContext,
  color: NoiseColor,
  seconds = 12,
  rng: Rng = Math.random,
) {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * seconds);
  const fade = Math.min(Math.floor(sr * 0.6), Math.floor(len * 0.15));
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const raw = new Float32Array(len + fade);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0,
      brown = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = rng() * 2 - 1;
      if (color === 'white') raw[i] = w * 0.55;
      else if (color === 'pink') {
        // Paul Kellet's refined pink filter (−3 dB/oct, ±0.05 dB above 9 Hz)
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.075;
        b6 = w * 0.115926;
      } else {
        brown = (brown + 0.018 * w) / 1.018; // leaky integrator: −6 dB/oct, no DC drift
        raw[i] = brown * 2.6;
      }
    }
    const out = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      if (i < fade) {
        const t = (i / fade) * Math.PI * 0.5;
        out[i] = raw[i] * Math.sin(t) + raw[len + i] * Math.cos(t); // tail wraps into head
      } else out[i] = raw[i];
    }
  }
  return buf;
}
```

| Color | Spectrum  | Use                                                      |
| ----- | --------- | -------------------------------------------------------- |
| White | flat      | Sprays, sizzles, short transients (always band-limit it) |
| Pink  | −3 dB/oct | Rain sheets, leaves, surf, mid-band textures             |
| Brown | −6 dB/oct | Wind body, river current, distant traffic, rumble        |

## 3. Space-calibrated stereo impulse response

Independent noise per channel gives width; exponential decay sets RT60 (`k ≈ 6.91 / RT60`); a
pre-delay ramp separates direct sound from early reflections; a progressive two-pole low-pass
models air and surface absorption (later reflections lose more highs).

```ts
export interface IROptions {
  seconds?: number;
  decay?: number; // k in exp(-k * t); RT60 ≈ 6.91 / k
  preDelay?: number; // seconds
  damping?: number; // < 1 absorbs more highs (e.g. 0.65 for snow/foliage)
}

export function outdoorIR(ctx: BaseAudioContext, opts: IROptions = {}, rng: Rng = Math.random) {
  const seconds = opts.seconds ?? 1.0;
  const k = opts.decay ?? 5.5;
  const preDelay = Math.max(0.002, opts.preDelay ?? 0.015);
  const damping = opts.damping ?? 1.0;
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * seconds);
  const ir = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let lp1 = 0,
      lp2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const pre = Math.min(1, t / preDelay);
      const decay = Math.exp(-t * k) * (1 - i / len); // reaches silence cleanly at the end
      const n = (rng() * 2 - 1) * pre * decay;
      const alpha = Math.min(0.9, (0.04 + 0.24 * Math.exp(-t * 2.6)) * damping);
      lp1 += (n - lp1) * alpha;
      lp2 += (lp1 - lp2) * alpha * 0.85;
      d[i] = lp2 * 1.4;
    }
  }
  return ir;
}
```

**Physical calibration:** open sky reflects nothing back, and porous snow absorbs sound across the
mid/high bands — **fresh snow and open fields are the driest spaces**, not 1.6 s halls. Reserve
long tails for reflective enclosures and canyon walls.

| Space                    | Target RT60 | Buffer length | Decay k (`exp(−k·t)`) | Pre-delay | Damping | Return gain |
| ------------------------ | ----------- | ------------- | --------------------- | --------- | ------- | ----------- |
| Fresh snow (driest)      | 0.15–0.30 s | 0.25–0.40 s   | 23–46                 | 4–8 ms    | 0.60    | 0.05–0.10   |
| Open field               | 0.25–0.50 s | 0.40–0.65 s   | 14–28                 | 8–15 ms   | 0.80    | 0.08–0.15   |
| Forest                   | 0.8–1.4 s   | 1.0–1.7 s     | 5.0–8.6               | 15–25 ms  | 0.70    | 0.18–0.28   |
| Stone courtyard / street | 1.2–2.2 s   | 1.5–2.6 s     | 3.1–5.8               | 15–30 ms  | 1.00    | 0.30–0.42   |
| Canyon / quarry          | 2.2–4.0 s   | 2.6–4.8 s     | 1.7–3.1               | 40–80 ms  | 0.95    | 0.40–0.55   |
| Cave / vaulted hall      | 3.0–6.0 s   | 3.6–7.0 s     | 1.15–2.3              | 20–40 ms  | 0.90    | 0.45–0.65   |
| Small room               | 0.3–0.7 s   | 0.45–0.85 s   | 10–23                 | 3–8 ms    | 0.85    | 0.20–0.30   |

**Buffer length vs. RT60 truncation:** `k` sets the true exponential decay (`RT60 ≈ ln(1000) / k ≈ 6.91 / k`). Keep `seconds` (`Buffer length`) at least `1.1–1.2×` the target `RT60` so `exp(−k·t)` falls below `−60 dB` before `outdoorIR`'s `(1 − i / len)` end-taper closes the buffer. Setting `seconds < RT60` truncates the tail early, shortening the effective decay and introducing an audible gated cutoff on long halls or canyons.

## 4. Irrational-ratio chaotic modulation

Decimal pairs like `0.063` and `0.117 Hz` are rational (`63/117 = 7/13`) and realign every
`111.1 s`. Derive LFO frequencies from **irrational multipliers** of a base rate `f₀` — e.g.
`f₀`, `f₀ · √2`, `f₀ · φ` (`φ = (1 + √5)/2`) — so the combined phase is genuinely aperiodic. If
you ever pick rational rates, verify their combined repeat period `LCM(1/f₁, 1/f₂) > 300 s`.

```ts
export function chaoticNoise(
  ctx: BaseAudioContext,
  buf: AudioBuffer,
  dest: AudioNode,
  opts: { type: BiquadFilterType; hz: number; q: number; gain: number; mods: [number, number][] },
  rng: Rng = Math.random,
) {
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = opts.type;
  f.frequency.value = opts.hz;
  f.Q.value = opts.q;
  const g = ctx.createGain();
  g.gain.value = opts.gain;
  src.connect(f).connect(g).connect(dest);
  const lfos = opts.mods.map(([rate, depth]) => {
    const o = ctx.createOscillator();
    const d = ctx.createGain();
    o.frequency.value = rate;
    d.gain.value = depth;
    o.connect(d).connect(f.frequency);
    o.start();
    return [o, d] as const;
  });
  src.start(ctx.currentTime, rng() * (buf.duration - 0.5));
  return () => {
    for (const [o, d] of lfos) {
      try {
        o.stop();
      } catch {}
      o.disconnect();
      d.disconnect();
    }
    try {
      src.stop();
    } catch {}
    src.disconnect();
    f.disconnect();
    g.disconnect();
  };
}
```

| Bed        | Layers (`color, type, Hz, Q, gain, [rate Hz, depth Hz]…` using `√2` & `φ` ratios)                                                        |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Cold wind  | brown lp 180 0.55 0.72 `[0.065,38][0.065·φ,22]` · pink bp 340 0.72 0.34 `[0.088,95][0.088·√2,52]` · pink hp 2400 0.5 0.045 `[0.071,380]` |
| Dry breeze | brown lp 210 0.6 0.52 `[0.073,45][0.073·φ,25]` · pink bp 920 0.85 0.24 `[0.11,260][0.11·√2,140]`                                         |
| Rain       | brown lp 420 0.6 0.48 `[0.083,60]` · pink bp 1650 0.42 0.42 `[0.113,210][0.113·φ,110]` + droplets (§5)                                   |
| River      | brown lp 210 0.65 0.56 `[0.097,36][0.097·√2,22]` + laps every 1.6–4.2 s (bandpass glide 360→720→280 Hz over 0.72 s)                      |
| Surf       | brown lp 300 0.5 0.6, gain LFOs `0.08` & `0.08·√2` Hz depth 0.22 (9–14 s swells) · pink hp 1800 on wave crests                           |
| Fire bed   | brown lp 380 0.7 0.5 `[0.21,60][0.21·φ,35]` + crackle (§5)                                                                               |

Stochastic events: `next = min + rng() · (max − min)` per event (uniform) or
`next = −ln(1 − rng()) / rate` (Poisson, natural clustering). Re-schedule inside the callback and
track timeout IDs for disposal.

## 5. Physical foley, biophony and anthropophony recipes

All one-shot recipes take `(ctx, out, t, energy, rng)`, guard `energy <= 0`, route into a panned
output with reverb send, and disconnect every allocated node in `onended`.

**Water drop / splash (Minnaert resonance).** An entrained air bubble rings at `f ≈ 3.26 / r` Hz
(`r` in meters: 1 mm → 3.26 kHz, 3 mm → 1.09 kHz) and sweeps upward as it rises.

```ts
export function drop(ctx: BaseAudioContext, out: AudioNode, t: number, energy: number, rng: Rng) {
  if (energy <= 0) return;
  const r = 0.0008 + rng() * 0.0025; // 0.8–3.3 mm
  const f = 3.26 / r;
  const decay = 0.05 + r * 20;
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f * (1.3 + rng() * 0.6), t + 0.06);
  const env = envelope(ctx, t, 0.25 * energy, 0.001, decay);
  o.connect(env).connect(out);
  o.onended = () => {
    o.disconnect();
    env.disconnect();
  };
  o.start(t);
  o.stop(t + decay + 0.02);
  // optional impact transient: 3 ms band-passed noise click at 2–5 kHz at t
}
```

Splash = 1 broadband burst (pink, bandpass 800–2500 Hz, 80–150 ms) + 3–12 drops scattered over
50–300 ms with smaller radii as energy falls.

**Footsteps.** Heel then toe 40–90 ms apart. Gravel: 6–12 grains, each 2–8 ms band-passed white
noise at 1.5–5 kHz (Q 1.5–3), spread over 80–140 ms. Snow: low-passed brown crunch (cutoff
900–1400 Hz, 120–200 ms) + 3–6 squeak grains (bandpass 600–1200 Hz, Q 6) for cold packed snow.
Wood floor: thump (lowpass 180 Hz, 30 ms) + board resonance (bandpass 220–400 Hz, Q 8, 120 ms).

**Wood creak (stick-slip).** Friction sticks and releases: an impulse train at 20–120 Hz with
±30 % interval jitter drives 2–3 resonant bandpass filters (300–900 Hz, Q 8–20); glide rate and
cutoff with applied force for 0.3–1.2 s.

**Fire crackle.** Bed (§4) + snaps at Poisson rate 3–12 /s: 2–8 ms white bursts, highpass
2–6 kHz, peak 0.05–0.2; + pops 1–2 /s: lowpass 300 Hz, 20–40 ms. Ember bursts: 5–20 snaps in 150 ms.

**Glass / bell (modal synthesis).** Sum decaying sines at inharmonic mode ratios; higher modes
decay faster (`τ_k ≈ τ_1 / ratio_k^0.7`), per-hit detune ±0.5 %.

| Resonator             | Mode ratios                                         | τ₁         |
| --------------------- | --------------------------------------------------- | ---------- |
| Free bar (chime, rod) | 1, 2.756, 5.404, 8.933                              | 1.5–4 s    |
| Tuned bell            | 0.5, 1, 1.183, 1.506, 2, 2.514, 2.662, 3.011, 4.166 | 3–8 s      |
| Wine glass            | 1, 2.32, 4.25, 6.63                                 | 1–2.5 s    |
| Ceramic / clay pot    | 1, 1.58, 2.24, 2.92 (heavily damped)                | 0.05–0.2 s |

**Thunder / impact.** Delay `d / 343` s after flash; low-pass cutoff drops with distance (≈ 8 kHz
at 100 m, ≈ 1 kHz at 1 km, ≈ 300 Hz at 3 km). White burst → `WaveShaper(softClipCurve(2.6))` →
lowpass 2 kHz → 120 Hz over 1–3 s + brown-noise rumble (lowpass 90–160 Hz) with 0.5–3 Hz flutter.

**Wingbeats.** Bandpass (200–600 Hz, Q 1.2) noise bursts 40–80 ms each: large birds 2–4 Hz,
pigeons 5–8 Hz, songbirds 12–20 Hz, insects 100–600 Hz (oscillator-modulated noise). Take-off:
first 3–5 beats louder/faster, then gain and pitch fall with distance.

**Biophony (living environments):**

- **FM birdsong (syrinx):** carrier sine `2.2–5.5 kHz` modulated by `12–90 Hz` (depth `60–380 Hz`)
  with a `50–180 ms` pitch glide; emit 2–5 phrase syllables spaced `80–200 ms`, pause `2–12 s`.
- **Crickets:** `4.0–4.8 kHz` sine amplitude-modulated by a `35–55 Hz` pulse envelope (3–4 pulses
  per `120–200 ms` chirp, `250–500 ms` gap; chirp cadence warms with ambient temperature).
- **Frogs:** sawtooth glottal pulse (`80–220 Hz`) through two parallel vocal-sac bandpass formants
  (`500–900 Hz` and `1.4–2.2 kHz`, Q 6–12) gated into `150–350 ms` croaks.

```ts
/** Single FM birdsong syllable; disconnect cleanly on end. */
export function birdNote(ctx: BaseAudioContext, out: AudioNode, t: number, gain: number, rng: Rng) {
  if (gain <= 0) return;
  const f0 = 2400 + rng() * 2400;
  const dur = 0.07 + rng() * 0.1;
  const car = ctx.createOscillator();
  const mod = ctx.createOscillator();
  const depth = ctx.createGain();
  car.frequency.setValueAtTime(f0, t);
  car.frequency.exponentialRampToValueAtTime(f0 * (0.75 + rng() * 0.65), t + dur);
  mod.frequency.value = 18 + rng() * 65;
  depth.gain.value = 80 + rng() * 260;
  const env = envelope(ctx, t, gain, 0.008, dur);
  mod.connect(depth).connect(car.frequency);
  car.connect(env).connect(out);
  car.onended = () => {
    car.disconnect();
    mod.disconnect();
    depth.disconnect();
    env.disconnect();
  };
  mod.start(t);
  car.start(t);
  mod.stop(t + dur + 0.03);
  car.stop(t + dur + 0.03);
}
```

**Anthropophony (urban & architectural environments):**

- **Sodium / fluorescent ballast hum:** fundamental at `2 × mains` (`100 Hz` for 50 Hz grids,
  `120 Hz` for 60 Hz grids) plus harmonics (`2×, 3×, 4×` at −6, −12, −18 dB) through a bandpass
  around `200–900 Hz` and a faint `1–3 kHz` buzz (`gain 0.02–0.06`, short `refDistance` so it only
  reads close to the lit lamp).
- **Distant traffic:** brown noise low-passed at `220–380 Hz` (Q 0.6) with irrational-ratio swell
  LFOs + occasional bandpass pass-by sweeps (`350 → 180 Hz` over `3–6 s` Doppler drop).
- **HVAC / mechanical vent:** brown lowpass `140 Hz`, narrow mains hum (`50/60 Hz` & `100/120 Hz`),
  plus pink airflow bandpass `500–1200 Hz` (Q 1.0).

```ts
/** Ballast hum layer for lit sodium/fluorescent fixtures (mainsHz = 50 or 60). */
export function ballastHum(ctx: BaseAudioContext, dest: AudioNode, mainsHz: 50 | 60 = 60) {
  const base = mainsHz * 2; // 100 or 120 Hz magnetic-core hum
  const bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 420, Q: 0.9 });
  const g = new GainNode(ctx, { gain: 0.04 });
  bp.connect(g).connect(dest);
  const oscs = [1, 2, 3, 4].map((h, i) => {
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: base * h });
    const hg = new GainNode(ctx, { gain: Math.pow(0.5, i) });
    o.connect(hg).connect(bp);
    o.start();
    return [o, hg] as const;
  });
  return () => {
    for (const [o, hg] of oscs) {
      try {
        o.stop();
      } catch {}
      o.disconnect();
      hg.disconnect();
    }
    bp.disconnect();
    g.disconnect();
  };
}
```

## 6. Spatialization, Firefox listener fallback, air absorption & occlusion

```ts
type V3 = { x: number; y: number; z: number };

export function pointSource(ctx: AudioContext, size: number) {
  return new PannerNode(ctx, {
    panningModel: 'HRTF',
    distanceModel: 'inverse',
    refDistance: Math.max(1, size),
    rolloffFactor: 1,
    maxDistance: 500,
  });
}

/** Syncs AudioListener to camera; falls back to legacy methods in Firefox where positionX is absent. */
export function syncListener(ctx: AudioContext, cam: { position: V3; forward: V3; up: V3 }) {
  const l = ctx.listener,
    t = ctx.currentTime,
    k = 0.05;
  if (l.positionX) {
    l.positionX.setTargetAtTime(cam.position.x, t, k);
    l.positionY.setTargetAtTime(cam.position.y, t, k);
    l.positionZ.setTargetAtTime(cam.position.z, t, k);
    l.forwardX.setTargetAtTime(cam.forward.x, t, k);
    l.forwardY.setTargetAtTime(cam.forward.y, t, k);
    l.forwardZ.setTargetAtTime(cam.forward.z, t, k);
    l.upX.setTargetAtTime(cam.up.x, t, k);
    l.upY.setTargetAtTime(cam.up.y, t, k);
    l.upZ.setTargetAtTime(cam.up.z, t, k);
  } else {
    l.setPosition(cam.position.x, cam.position.y, cam.position.z);
    l.setOrientation(cam.forward.x, cam.forward.y, cam.forward.z, cam.up.x, cam.up.y, cam.up.z);
  }
}

/**
 * Per-source distance air absorption + obstacle occlusion low-pass.
 * Route: source -> lpFilter -> panner -> directGain -> bus (and panner -> sendGain -> verb).
 * dAir ≈ 450 m (clear air) or 200 m (humid/foggy); occludedCutoff ≈ 450–900 Hz.
 */
export function applyAirAndOcclusion(
  ctx: AudioContext,
  lp: BiquadFilterNode,
  directGain: GainNode,
  sendGain: GainNode,
  distanceM: number,
  occluded: boolean,
  opts: { baseGain?: number; baseSend?: number; dAir?: number; occludedHz?: number } = {},
) {
  const t = ctx.currentTime,
    k = 0.06;
  const airHz = Math.max(350, Math.min(20000, 20000 * Math.exp(-distanceM / (opts.dAir ?? 450))));
  const targetHz = occluded ? Math.min(airHz, opts.occludedHz ?? 650) : airHz;
  const baseGain = opts.baseGain ?? 1.0;
  const baseSend = opts.baseSend ?? 0.22;
  lp.frequency.cancelScheduledValues(t);
  lp.frequency.setTargetAtTime(targetHz, t, k);
  directGain.gain.cancelScheduledValues(t);
  directGain.gain.setTargetAtTime(occluded ? baseGain * 0.35 : baseGain, t, k); // ≈ -9 dB direct
  sendGain.gain.cancelScheduledValues(t);
  sendGain.gain.setTargetAtTime(occluded ? Math.min(0.6, baseSend * 1.35) : baseSend, t, k);
}
```

| Distance model | Gain                                 | Use                                       |
| -------------- | ------------------------------------ | ----------------------------------------- |
| `inverse`      | `ref / (ref + roll · (d − ref))`     | Physical default for point sources        |
| `exponential`  | `(d / ref)^(−roll)`                  | Steeper falloff for small/quiet sources   |
| `linear`       | `1 − roll · (d − ref) / (max − ref)` | Game-style hard cutoff; avoid for realism |

View-angle bed crossfade (e.g. facing water vs. trees):

```ts
const facing = dot(normalize(camForward), normalize(sub(sourceA, camPos))); // −1..1
const x = Math.min(1, Math.max(0, (1 - facing) / 2));
controller.setLayerGain('water', baseA * Math.cos((x * Math.PI) / 2), 0.15);
controller.setLayerGain('trees', baseB * Math.sin((x * Math.PI) / 2), 0.15);
```

Update at ≤ 30 Hz with τ 0.05–0.1 s; cap simultaneous HRTF panners at ≤ 8 and use
`StereoPannerNode` for granular textures.

## 7. Minimal `SoundscapeController`

```ts
type LayerFactory = (
  ctx: BaseAudioContext,
  dest: AudioNode,
  noise: (c: NoiseColor) => AudioBuffer,
) => () => void;

export class SoundscapeController {
  private ctx: AudioContext | null = null;
  private chain: MasterChain | null = null;
  private noise = new Map<NoiseColor, AudioBuffer>();
  private specs = new Map<string, { make: LayerFactory; gain: number }>();
  private live = new Map<string, { gain: GainNode; stop: () => void }>();
  private timers = new Set<number>();
  private disposed = false;
  muted = true;
  volume = 0.7;

  constructor(private readonly masterOpts: { reverbReturn?: number; ir?: IROptions } = {}) {}

  addLayer(id: string, make: LayerFactory, gain = 0.35) {
    if (this.disposed) return;
    this.removeLayer(id);
    this.specs.set(id, { make, gain });
    if (this.ctx?.state === 'running') this.start(id);
  }

  removeLayer(id: string) {
    this.specs.delete(id);
    const l = this.live.get(id);
    if (!l || !this.ctx) return;
    const now = this.ctx.currentTime;
    l.gain.gain.cancelScheduledValues(now);
    l.gain.gain.setTargetAtTime(0.0001, now, 0.05);
    this.later(() => {
      l.stop();
      l.gain.disconnect();
    }, 300);
    this.live.delete(id);
  }

  setLayerGain(id: string, g: number, ramp = 0.2) {
    const spec = this.specs.get(id);
    if (spec) spec.gain = g; // preserve updates made before unlock
    const l = this.live.get(id);
    if (!l || !this.ctx) return;
    const now = this.ctx.currentTime;
    l.gain.gain.cancelScheduledValues(now);
    l.gain.gain.setTargetAtTime(Math.max(0.0001, g), now, Math.max(0.02, ramp / 3));
  }

  /** Call from a user-gesture handler. */
  async unlock(): Promise<boolean> {
    if (this.disposed) return false;
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext());
      void ctx.resume(); // synchronous call inside the gesture (iOS)
      this.chain = buildMasterChain(ctx, { initialGain: 0.0001, ...this.masterOpts });
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
    if (this.disposed || !this.ctx) return false; // guard against dispose() during await
    for (const id of this.specs.keys()) if (!this.live.has(id)) this.start(id);
    return this.ctx.state === 'running';
  }

  async setMuted(m: boolean) {
    if (this.disposed) return;
    if (!m && !(await this.unlock())) return;
    if (this.disposed || !this.ctx || !this.chain) return;
    this.muted = m;
    const now = this.ctx.currentTime;
    this.chain.master.gain.cancelScheduledValues(now);
    this.chain.master.gain.setTargetAtTime(m ? 0.0001 : this.volume, now, m ? 0.08 : 0.16);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const id of this.timers) clearTimeout(id);
    for (const l of this.live.values()) {
      l.stop();
      l.gain.disconnect();
    }
    this.chain?.dispose();
    this.timers.clear();
    this.live.clear();
    this.specs.clear();
    this.noise.clear();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.chain = null;
  }

  private start(id: string) {
    const spec = this.specs.get(id);
    if (!spec || !this.ctx || !this.chain) return;
    const now = this.ctx.currentTime;
    const gain = new GainNode(this.ctx, { gain: 0.0001 });
    gain.gain.setTargetAtTime(Math.max(0.0001, spec.gain), now, 0.08); // click-free fade-in
    const send = new GainNode(this.ctx, { gain: 0.22 });
    gain.connect(this.chain.bus);
    gain.connect(send).connect(this.chain.verb);
    const stop = spec.make(this.ctx, gain, (c) => this.noiseBuf(c));
    this.live.set(id, {
      gain,
      stop: () => {
        stop();
        send.disconnect();
      },
    });
  }

  private noiseBuf(c: NoiseColor) {
    if (!this.noise.has(c)) this.noise.set(c, seamlessNoise(this.ctx!, c));
    return this.noise.get(c)!;
  }

  private later(fn: () => void, ms: number) {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      if (!this.disposed) fn();
    }, ms);
    this.timers.add(id);
  }
}

// controller.addLayer('wind', (ctx, out, noise) => chaoticNoise(ctx, noise('brown'), out,
//   { type: 'lowpass', hz: 180, q: 0.55, gain: 0.72, mods: [[0.065, 38], [0.065 * PHI, 22]] }));
```

## 8. Offline render, WAV export and `ebur128` verification

Uses the exact same `buildMasterChain(ctx)` as live playback so the muxed video soundtrack matches
the browser mix (glue compression, high-shelf, space-calibrated convolution reverb, approximate
peak protection, and makeup-compensated `trim` gain):

```ts
export async function renderSoundtrack(
  seconds: number,
  seed: number,
  build: (ctx: OfflineAudioContext, chain: MasterChain, rng: Rng) => void,
  masterOpts: { initialGain?: number; reverbReturn?: number; ir?: IROptions } = {},
): Promise<Blob> {
  const ctx = new OfflineAudioContext(2, Math.ceil(48000 * seconds), 48000);
  const rng = mulberry32(seed);
  const chain = buildMasterChain(ctx, { initialGain: 0.7, ...masterOpts, rng });
  build(ctx, chain, rng); // schedule beds at t=0 and foley at each cue's `at`
  const rendered = await ctx.startRendering();
  chain.dispose();
  return toWav(rendered);
}

export function toWav(buf: AudioBuffer): Blob {
  const ch = buf.numberOfChannels,
    n = buf.length,
    bytes = n * ch * 2;
  const v = new DataView(new ArrayBuffer(44 + bytes));
  const s = (o: number, str: string) =>
    [...str].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF');
  v.setUint32(4, 36 + bytes, true);
  s(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, ch, true);
  v.setUint32(24, buf.sampleRate, true);
  v.setUint32(28, buf.sampleRate * ch * 2, true);
  v.setUint16(32, ch * 2, true);
  v.setUint16(34, 16, true);
  s(36, 'data');
  v.setUint32(40, bytes, true);
  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  for (let i = 0, o = 44; i < n; i++)
    for (let c = 0; c < ch; c++, o += 2) {
      const x = Math.max(-1, Math.min(1, data[c][i]));
      v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true);
    }
  return new Blob([v.buffer], { type: 'audio/wav' });
}
```

Offline graphs cannot use `setTimeout`: precompute every stochastic event time with `rng` and
schedule with `start(t)` up front. Because Web Audio's `DynamicsCompressorNode` is approximate peak
protection without 4× oversampling, enforce true **`≤ −1.0 dBTP` brickwall compliance** in FFmpeg
before muxing, then audit with `ebur128`:

```bash
# Option A: transparent 4x-oversampled brickwall ceiling at -1.0 dBTP (level=false disables auto-boost)
ffmpeg -y -i mix.wav \
  -af "aresample=192000,alimiter=limit=-1.0dB:attack=1:release=50:level=false:asc=false,aresample=48000" \
  -c:a pcm_s16le mix-master.wav

# Option B: true two-pass linear EBU R128 loudness normalization + -1.0 dBTP true-peak ceiling
# Pass 1: measure integrated loudness, LRA, true peak, threshold, and offset as JSON
ffmpeg -i mix.wav -af "loudnorm=I=-18:TP=-1.0:LRA=11:print_format=json" -f null -
# Pass 2: plug Pass 1 JSON values (input_i, input_lra, input_tp, input_thresh, target_offset) with linear=true
ffmpeg -y -i mix.wav \
  -af "loudnorm=I=-18:TP=-1.0:LRA=11:measured_I=<input_i>:measured_LRA=<input_lra>:measured_TP=<input_tp>:measured_thresh=<input_thresh>:offset=<target_offset>:linear=true" \
  -ar 48000 -c:a pcm_s16le mix-master.wav

# Single-pass dynamic loudnorm (quick local previews only; dynamic mode can pump quiet ambient beds)
ffmpeg -y -i mix.wav -af "loudnorm=I=-18:TP=-1.0:LRA=11" -ar 48000 -c:a pcm_s16le mix-preview.wav

# Audit integrated loudness and true peak (must report True peak <= -1.0 dBFS)
ffmpeg -i mix-master.wav -af ebur128=peak=true -f null -
```

Verify **True peak ≤ −1.0 dBFS (dBTP)** and integrated loudness sits near **−24 to −18 LUFS** for
ambient beds (or **−18 to −14 LUFS** when hero foley/social headroom applies).
