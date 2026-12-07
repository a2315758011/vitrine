---
name: vitrine-creative-direction
description: 'Turns a one-sentence spark into Principal-level real-time 3D Concept Briefs and an intent-driven scene-brief.yaml across physical, stylized, and abstract visions using 8 spatial archetypes, 6 visual aesthetics, 4 stylization modes, 3 interaction tiers, mutation prompts, and scoped references. Use when: a user has a mood, subject, or half-idea for a 3D scene, sculpture, walkthrough, toy, or micro-game and wants strong concept directions or a brief. Not for: orchestrating build, QA, or capture gates (use vitrine-director), or writing shaders, modeling assets, mixing audio, or encoding video.'
---

# 3D Creative Direction

Produce directions a senior art director would fight for: specific, internally coherent, and true
to the user's creative vision — whether photoreal architecture, a cel-shaded floating island, an
audio-reactive compute sculpture, a luxury timepiece, a first-person interior, or an orbital space
station.

## Workflow

1. **Parse the spark & declare `intent`.** Extract subject, mood, setting, stack, and hard
   constraints. Classify the four intent axes before seeding:
   ```yaml
   intent:
     fidelity: physical | stylized | abstract
     grounding: grounded | floating | none
     scale: macro | human | vast | cosmic | abstract
     camera_model: orbit | first-person | path | locked | shader
   ```
2. **Collect references (scoped to `intent`).** Pull `1–3` visual references from any medium, plus
   real-world metric facts **when `intent.fidelity: physical` or depicting a real-world subject**.
3. **Seed.** Pick candidate archetype × aesthetic × stylization × interaction-tier combinations from
   the taxonomy. Seeds widen the search; never twist a clean user vision just to be quirky.
4. **Sharpen (optional mutations).** In exploratory mode, use mutation operators, Matrix-Breaker
   ideas, or vantage breaks to give genuinely distinct choices.
5. **Sanity-check** against Unmotivated Defaults and Buildability.
6. **Present** 2–3 canonical Concept Brief cards (exploratory, each suggesting a fitting execution
   tier: `sketch`, `ship`, or `flagship`) or one filled `scene-brief.yaml` (explicit).

## Step 2 — References (Scoped to Intent)

### Visual references (`1–3` works from any medium)

Name **`1–3` visual references** from **any medium** that actually fits the work (film still,
photography, painting, game art, industrial design, architecture, generative/audio art, animation).
State what to take from each (**palette**, **composition**, **light**, or **motion**) and extract a
3–5 hex palette into `visual_refs` and `look_intent.palette`.

### Metric and physical facts (conditional)

- **Required** when `intent.fidelity: physical` or when depicting real-world architecture, vehicles,
  nature, or ergonomics (collect 2–5 facts, ≥ 1 per hero element):
  - **Dimensions:** stair riser `0.15–0.18 m`; door `2.0–2.1 m`; eye height `1.65 m`; skiff `4–6 m`.
  - **Materials & light:** weathered cedar linear albedo `0.12–0.25`; HPS sodium `2000–2200 K`;
    overcast sky `6500–7500 K`.
  - **Physics:** raindrop terminal velocity `~9 m/s`; gravel angle of repose `~33°`.
- **Skip** for pure `abstract` or intentionally non-metric `stylized` works — instead state the
  work's internal proportion and motion rules (e.g., chunky 1:3 stylized proportions, or FFT band
  mapping for an audio sculpture).

Record real-world facts in `references[].facts`; mark standards-based estimates `assumed` offline.

## Step 3 — Ideation Seeds (Taxonomy)

Full definitions, lenses, and failure modes live in `references/archetypes-and-mutations.md`.

**8 Spatial Archetypes:** Floating Diorama (2–40 m plinth) · Macro Still Life (0.05–1 m) · Enclosed
Chamber (3–20 m interior) · Vista Window (50 m–orbital) · Procession Passage (10–200 m path) ·
Specimen in Void (single hero object) · **Kinetic / Data Sculpture** (audio-reactive, compute, or
generative form) · **Immersive First-Person** (walkable eye-level interior or environment).

**6 Lighting & Tone Aesthetics:** Naturalist Film · Museum Studio · Nocturne Practical · Atmospheric
Tonal · Miniature Realism · **Vivid Stylized** (expressive palettes, hue-shifted shadows, crisp
value grouping for cel-shaded and stylized worlds).

**4 Stylization Modes** (orthogonal axis):

| Mode               | Signature                                                                    | Coherence rule under `intent`                                  |
| ------------------ | ---------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Photoreal          | Measured PBR albedos, filmic AgX/ACES, physical surface response             | Physical scale, light, and material accuracy                   |
| Painterly-Physical | Broad brush-stroke normals, simplified micro-detail, pigment-shifted shadows | Consistent proportion rules and directional key/shadow light   |
| Graphic Monochrome | Ink, charcoal, or high-contrast tonal print; luminance carries all depth     | Value hierarchy obeys key direction, contrast, and clean edges |
| Cel-Shaded Tactile | Stepped diffuse bands, crisp outlines, optional paper/grain texture          | Readable silhouettes, motivated key direction, coherent mass   |

**3 Interaction Tiers** (`references/interaction-and-game-feel.md`): Ambient (witness) · Tactile
Toy (1–3 direct verbs, no fail state) · Playable Micro-Game (goal, rules, win/fail, ≤ 2 min).

## Step 4 — Exploratory Prompts (Mutations & Vantage Variety)

In **exploratory** brainstorming (2–3 options), use these as **creative suggestions** so options
feel genuinely distinct — never as mandatory rules that distort a clean explicit request:

| Operator               | Move                                                                  | Guardrail                                           |
| ---------------------- | --------------------------------------------------------------------- | --------------------------------------------------- |
| Scale Inversion        | Render the vast tiny or the tiny vast (storm in a teacup; crumb mesa) | Keep detail consistent with the _depicted_ scale    |
| Material Mismatch      | Swap material class (glass glacier, folded-copper forest)             | New material obeys its own shading & surface rules  |
| Frozen Time            | Suspend a fast event mid-instant (splash crown, collapsing wall)      | Elements sit on a coherent physical trajectory      |
| Inverted Perspective   | Place camera where viewers rarely stand (under ice, inside a watch)   | Render intervening medium and give orientation cues |
| Single Practical Light | One motivated in-frame source lights everything                       | Lift shadows via bounce or rim, not muddy flat fill |
| Negative Space         | 60–80% designed emptiness with one small focal subject                | Emptiness needs deliberate tone/gradient & craft    |

**Exploratory variety prompts (optional):**

- _Matrix-Breaker prompt:_ when offering 3 exploratory cards, consider making one fuse two
  archetypes or invert a default (optional tag `[Matrix-Breaker: <rule>]`).
- _Vantage-break prompt:_ avoid making every exploratory card an elevated 3/4 orbit on a plinth —
  consider mixing in eye-level (`0°–8°`), first-person (`1.65 m`), wide lens (`>= 35°` vFOV),
  full-bleed world, locked-off frame, or non-photoreal stylization.

## Step 5 — Unmotivated Defaults Check (Context-Aware)

Watch for stock tropes used **on autopilot without creative intent** — not banned when genuinely
part of the user's concept:

| Common trope                     | When it reads generic (fix it)                            | When it is completely valid (embrace it)                         |
| -------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------- |
| Floating island / low-poly scene | Accidental blocky placeholder on a default gray void      | Intentional cel-shaded/stylized game world with crafted palette  |
| Glowing central orb / core       | Unmotivated neon sphere with heavy cheap bloom            | Audio-reactive / kinetic data sculpture with clear signal logic  |
| Pure black `#000000` background  | Forgotten default clearColor behind a lit outdoor diorama | Orbital/cosmic space, or deliberate high-contrast studio void    |
| Fast turntable spin              | Default `autoRotate` spinning a detailed hero into judder | Slow eased reveal, or intentional kinetic turntable choreography |
| Neon synthwave grid              | Unrequested cliché slapped onto a vague "sci-fi" prompt   | User explicitly asks for retro-synthwave / outrun aesthetic      |

## Buildability Check

Confirm briefly: **Budget** (fits target fps and asset scope — e.g. lighter for sketches, higher
texture budget for lightmapped interiors), **Stack** (maps cleanly to target engine), **Causality**
(physical OR signal/data-driven cause for motion/FX/audio), and **Camera** (clean framing for the
chosen `camera_model`).

## Canonical Concept Brief Card

`vitrine-director` links here for exploratory responses. Present 2–3 cards (exploratory) or one
filled `scene-brief.yaml` (explicit):

```text
### B — "Tide Clock" (Recommended tier: flagship)
- Logline: A breaking wave hangs frozen mid-curl around a rusted tide gauge at dawn.
- Intent: physical | grounded | vast | locked (Vista Window × Naturalist Film × Photoreal × Ambient)
- Twist / Hook: Frozen Time — a lone live gull crosses the suspended spray at 0.8 s
- Hero camera: 38° vFOV (≈35 mm eq.), eye-level 1.2 m above wet sand, locked-off frame
- Craft anchor: 0.2 m steel gauge post, barnacle band at mean tide, 1–4 mm spray drops
- Visual ref & palette: Hiroshi Sugimoto seascapes + Hopper dawn light (`#1b242c`, `#d8cfc0`, `#e6a95c`)
- Risk: frozen water must hold refraction and foam detail at close inspection
```

## When to Read Which Reference

| Need                                                                                          | Read                                      |
| --------------------------------------------------------------------------------------------- | ----------------------------------------- |
| All 8 archetypes, 6 aesthetics, 4 stylization modes, mutations, exploratory tips, lens table  | `references/archetypes-and-mutations.md`  |
| Ambient vs Tactile Toy vs Micro-Game boundaries, latency, springs, hitstop, input, checklists | `references/interaction-and-game-feel.md` |
