# Creative & Technical Roadmap — Vitrine

A comprehensive, open-ended **Infinite Creation Mode** catalog for pushing **Three.js WebGPU (TSL)** and **PixiJS v8 (`@pixi/3d`)** to their real-time browser limits.

---

## Infinite Creation Formula

Any future experiment—including cross-genre mashups—is constructed from four orthogonal axes:

```text
Scene = [1–2 of the 18 Domains] × [Visual Grammar] × [Input / Modality] × [Engine Pipeline]
```

### Legends

- **Engine Allocation**
  - `Three WebGPU` — Three.js `WebGPURenderer` + TSL Compute / NodeMaterials (3D compute, raymarching, path tracing, large worlds)
  - `Pixi @pixi/3d` — PixiJS v8 WebGPU + `@pixi/3d` `View3D` (2D/3D single-stage compositing, `PortalPass`, crisp HUD overlays, PBR + Bloom)
  - `Dual Benchmark` — Built in both Three.js WebGPU and `@pixi/3d` to directly benchmark frame time, memory, and rendering ergonomics
- **Asset Tiers**
  - `L1` — Pure code / math / TSL / WGSL (zero external assets)
  - `L2` — Procedural geometry & textures (code-assembled buildings, landscapes, props)
  - `L3` — External data or assets (OSM/3D Tiles, `.glb` + KTX2/Draco, `.splat`/`.ply`, HDRI, WASM physics)

---

## Quadrant I · Worlds, Spaces & Reality

### 1. 3D Cities, Digital Twins & Geospatial

- [ ] **`three-osm-night-city`** — **Procedural Metropolis & Traffic Ribbons**
  - Extruded real-world urban blocks from GeoJSON/OSM footprints with lit procedural window facades, elevation contours, and GPU-instanced night traffic light trails.
  - `Engine:` Three WebGPU · `Ceiling:` `BatchedMesh` + 100k+ building instances + aerial fog · `Assets:` L2/L3 (OSM GeoJSON) · `Inspector:` Time-of-day dial, District camera bookmarks, Layer visibility tab
- [ ] **`pixi-3d-geospatial-globe`** — **Tactical 3D Digital Earth & Vector HUD**
  - Interactive orbital planet with atmospheric Fresnel scattering, animated flight arcs, and razor-sharp PixiJS 2D vector labels/callouts pinned seamlessly to 3D coordinates.
  - `Engine:` Pixi `@pixi/3d` · `Ceiling:` Unified 2D/3D picking & crisp vector overlays over WebGPU 3D · `Assets:` L2/L3 · `Inspector:` Arc density, Atmosphere scatter, Layer compositor section

### 2. 3D Gaussian Splatting & Neural Reconstruction

- [ ] **`three-webgpu-gsplat-viewer`** — **WebGPU 3DGS Real-World Capture Explorer**
  - Real-time photorealistic scene captured from real photography via 3D Gaussian Splatting, sorted on GPU with interactive dissolve/slice shaders.
  - `Engine:` Three WebGPU · `Ceiling:` WebGPU Compute Radix Sort for 1M+ splats · `Assets:` L3 (`.splat`/`.ply`) · `Inspector:` Splat scale, Cross-section clip plane, Point-cloud vs Splat morph
- [ ] **`three-lidar-pointcloud-city`** — **Billion-Scale LiDAR Point Cloud Stream**
  - Octree-streamed urban or architectural laser scan with Eye-Dome Lighting (EDL) depth shading and elevation/intensity color ramps.
  - `Engine:` Three WebGPU · `Ceiling:` GPU LOD streaming + EDL post-pass · `Assets:` L3 (LAS/LAZ/PLY) · `Inspector:` Point budget, Color mode (RGB / Elevation / Intensity), Measure tool tab

### 3. Dioramas, Vignettes & Liminal Spaces

- [x] **`three-snowy-river`** — **Solitary Angler on Snowy River**
  - Floating winter river cove diorama featuring a wooden skiff with a panda angler in woven bamboo hat and straw cloak, Jiangnan snowy cottage, perching & gliding night herons, swimming koi beneath planar mirror water, 65k GPU compute snowflakes, and direct-on-canvas water ripples & mood crossfades.
  - `Engine:` Three WebGPU · `Ceiling:` Custom TSL reflector & ripple shaders + 65,536 WebGPU Compute snowflakes · `Assets:` L1/L2 · `Interactions:` Direct canvas ripple clicks, pine snowfall clicks, boat/lantern click, live pointer breeze, `1–4` shots, `M` moods, `Space` bullet-time freeze
- [x] **`three-leopard-battlefield`** — **Leopard 2A7V — Urban Combat**
  - Nocturnal urban intersection cutaway featuring armor-glancing tracer ricochets, heavy AP deflections, autonomous 120mm L/55 smoothbore main gun fire with volumetric muzzle blast, artillery detonations, rainwater crater puddles, and 16k GPU compute fire embers.
  - `Engine:` Three WebGPU · `Ceiling:` Compiled Blender CAD/photogrammetry meshes + planar crater reflections + 16k compute embers · `Assets:` L2/L3 · `Interactions:` Click armor for ricochet, click street to slew & fire, `E` fire 120mm, `Q` heavy AP bounce, `1–4` shots, `Space` bullet-time
- [ ] **`three-void-gas-station`** — **Nocturnal Void Gas Station & Convenience Store**
  - A solitary illuminated roadside gas station and glass-front convenience store suspended in an infinite dark void, featuring wet asphalt puddle reflections, interior shelving, flickering neon, and subtle rain/moth particles.
  - `Engine:` Three WebGPU · `Ceiling:` Practical lighting drama, wet roughness breakup, soft shadows, HDR Bloom & Tilt-Shift DoF · `Assets:` L2 · `Inspector:` Weather presets (Clear Night / Rainy Puddles / Heavy Fog / Blackout), Camera bookmarks tab, Light switches
- [ ] **`three-liminal-poolrooms`** — **Infinite Tiled Poolrooms Vignette**
  - Surreal sunlit ceramic-tile indoor pool cutaway with animated water caustics, crisp depth absorption, and gentle floating ripples.
  - `Engine:` Three WebGPU · `Ceiling:` Real-time procedural caustics + refractive water + skylight shafts · `Assets:` L2 · `Inspector:` Water clarity, Sun angle 2D pad, Caustic intensity

### 4. Architectural Visualization & Real-Time GI

- [ ] **`three-brutalist-gallery`** — **Tadao Ando Concrete Light Gallery**
  - Minimalist cast-concrete architectural hall pierced by geometric skylight slits, shifting dramatically from dawn to dusk with bounced warm light.
  - `Engine:` Three WebGPU · `Ceiling:` Real-time bounce lighting / SSGI + screen-space reflections + micro-concrete PBR · `Assets:` L2 · `Inspector:` Solar azimuth/elevation 2D pad, Concrete patina, Walkthrough camera presets
- [ ] **`three-interior-walkthrough`** — **First-Person Showroom & Material Swapper**
  - Photorealistic studio loft with smooth collision-bounded walkthrough and instant live swapping of wood, travertine, fabric, and glazing materials.
  - `Engine:` Three WebGPU · `Ceiling:` Lightmap + real-time reflection probes + KTX2 PBR pipeline · `Assets:` L3 (Blender `.glb`) · `Inspector:` Material Library custom tab, Lighting mood presets

### 5. Procedural Nature, Ocean & Atmosphere

- [ ] **`three-webgpu-fft-ocean`** — **Open-Ocean Spectral Wave & Underwater Caustics**
  - Infinite GPU-computed ocean surface with multi-cascade wave spectra, whitecap foam crests, subsurface turquoise wave-tip glow, and physical sky reflection.
  - `Engine:` Three WebGPU · `Ceiling:` WebGPU Compute FFT / Gerstner cascades + physical atmosphere · `Assets:` L1 · `Inspector:` Wind vector 2D pad, Beaufort sea state presets, Foam & SSS controls
- [ ] **`three-webgpu-meadow-clouds`** — **Million-Blade Wind Meadow & Volumetric Sky**
  - Rolling terrain blanketed by GPU-instanced animated grass blades swaying in curl wind gusts beneath raymarched volumetric cumulus clouds and dynamic Rayleigh/Mie sky.
  - `Engine:` Three WebGPU · `Ceiling:` 500k–1M instanced blades with GPU frustum culling + volumetric cloud pass · `Assets:` L1/L2 · `Inspector:` Wind strength, Sun elevation, Cloud coverage & density

---

## Quadrant II · GPU Compute, Physics & Mathematical Rendering

### 6. WebGPU Compute Simulation

- [ ] **`three-webgpu-attractor`** — **WebGPU Compute Attractor (262k GPU Particles)**
  - Dual-lobe 3D strange attractor & curl vorticity field computed entirely in TSL StorageBuffers and drawn in 1 instanced sprite pass.
  - `Engine:` Three WebGPU · `Ceiling:` 262,144 Compute threads at 120fps · `Assets:` L1 · `Inspector:` Presets, 2D attractor offset pad, Custom `Compute` VRAM/dispatch tab
- [ ] **`three-webgpu-fluid-smoke`** — **3D Eulerian / MPM Fluid & Ink Plume**
  - Interactive 3D volumetric fluid or MLS-MPM liquid/sand simulation solved purely in WebGPU Compute Shaders, reacting directly to 3D cursor impulses.
  - `Engine:` Three WebGPU · `Ceiling:` Multi-pass Compute pressure projection / MPM grid transfer · `Assets:` L1 · `Inspector:` Viscosity, Vorticity confinement, Fluid preset (Ink / Smoke / Liquid / Sand)
- [ ] **`three-webgpu-boids-ecosystem`** — **100k Spatial-Hashed Boids Murmuration**
  - Starling murmuration or deep-sea fish school using GPU spatial-grid hashing so neighbors interact in $O(1)$ per thread, avoiding interactive predators.
  - `Engine:` Three WebGPU · `Ceiling:` GPU spatial hash grid + indirect instanced wing animation · `Assets:` L1/L2 · `Inspector:` Cohesion/Alignment/Separation weights, Predator mode toggle

### 7. Raymarching, SDF & Stylized NPR

- [ ] **`three-tsl-blackhole`** — **Relativistic Black Hole & Gravitational Lensing**
  - Pure TSL/WGSL raymarched Schwarzschild spacetime bending a procedural starfield and turbulent volumetric accretion disk with Doppler beaming.
  - `Engine:` Three WebGPU · `Ceiling:` Non-linear geodesic raymarching + volumetric emission integration · `Assets:` L1 · `Inspector:` Spin parameter, Disk temperature, Relativistic Doppler shift
- [ ] **`three-npr-ink-and-comic`** — **Multi-Style NPR Lab (Ink Wash / Spider-Verse / Ghibli)**
  - A single 3D courtyard or sculpture dynamically switchable between Eastern Sumi-e ink wash, halftone comic print, and crisp cel-shaded anime with inverted-hull/Sobel outlines.
  - `Engine:` Three WebGPU · `Ceiling:` Custom depth/normal edge detection + screen-space halftone & painterly brush shaders · `Assets:` L2 · `Inspector:` Style switcher, Outline thickness, Halftone dot scale, Paper grain

### 8. Real-Time Path Tracing

- [ ] **`three-webgpu-pathtracer`** — **Interactive WebGPU Monte Carlo Path Tracer**
  - Physically exact Cornell optical studio (glass prisms, mirror spheres, area lights, matte walls) rendered via WebGPU BVH ray tracing with progressive accumulation & temporal denoising.
  - `Engine:` Three WebGPU · `Ceiling:` BVH traversal in WGSL/TSL + multi-bounce global illumination & real caustics · `Assets:` L1/L2 · `Inspector:` Max bounces, Samples/frame, Exposure, Material swapper

### 9. Scientific & Volumetric Rendering

- [ ] **`three-medical-volume-ct`** — **3D Volume Raymarching (CT / MRI Slicer)**
  - Real-time 3D texture raymarching of volumetric scalar fields with customizable transfer functions (bone / soft tissue / vessels) and interactive clipping planes.
  - `Engine:` Three WebGPU · `Ceiling:` 3D Texture transfer-function raymarching + gradient shading · `Assets:` L2/L3 (procedural or open volume dataset) · `Inspector:` Transfer function presets, Window/Level sliders, 3-axis clip planes
- [ ] **`three-molecular-impostors`** — **Million-Atom Protein & DNA Impostor Studio**
  - Biological macromolecule viewer rendering hundreds of thousands of glossy atoms via billboarded ray-cast sphere impostors with screen-space ambient occlusion.
  - `Engine:` Three WebGPU · `Ceiling:` Analytic ray-sphere impostors (infinite smoothness at 2 tris/atom) + SSAO · `Assets:` L3 (PDB data) · `Inspector:` Representation (Spacefill / Ribbon / Surface), Fog depth, Section slice

### 10. Voxels & Real-Time Destruction

- [ ] **`three-voxel-destruction`** — **Destructible Voxel Diorama (Teardown-Inspired)**
  - Chunked voxel architecture where clicking fires physics-driven demolition blasts that carve geometry in real time and scatter bouncing debris voxels with glowing embers.
  - `Engine:` Three WebGPU · `Ceiling:` Greedy-meshed or raymarched sparse voxel chunks + live fracture debris · `Assets:` L1/L2 · `Inspector:` Tool selector (Blast / Carve / Build), Gravity, Rebuild scene action

---

## Quadrant III · Objects, Characters & Interactive Craft

### 11. Product Lookdev, Configurators & CAD

- [ ] **`pixi-3d-webgpu-stage`** — **Pixi 3D Iridescent Rig (PBR + Bloom + 2D Reticle)**
  - Metallic thin-film iridescent sculpture in `@pixi/3d` `View3D` with ACES tone mapping, HDR Bloom, and a composited 2D PixiJS calibration reticle.
  - `Engine:` Pixi `@pixi/3d` · `Ceiling:` `@pixi/3d` PBR iridescence + 2D/3D single-stage WebGPU at 120fps · `Assets:` L1 · `Inspector:` PBR presets, 2D Key light pad, Inline `Stage Compositor` section
- [ ] **`three-mechanical-exploded-view`** — **Precision Watch / Camera Lens Exploded View**
  - Multi-part precision mechanical assembly with brushed anisotropic titanium, sapphire crystal refraction, smooth spring-interpolated exploded view, and engineering callouts.
  - `Engine:` Dual Benchmark · `Ceiling:` High-order PBR (anisotropy, clearcoat, transmission) + spring kinematics · `Assets:` L2/L3 · `Inspector:` Explode progress slider, Studio light rig presets, Cutaway plane
- [ ] **`three-automotive-studio`** — **WebGPU Automotive Paint & Lighting Bay**
  - Car lookdev stage with metallic flake clearcoat car paint, animated studio softbox reflections, active headlights/taillights, and wet concrete floor reflections.
  - `Engine:` Three WebGPU · `Ceiling:` Clearcoat micro-flake shader + planar reflections + HDR softbox rig · `Assets:` L3 (`.glb`) · `Inspector:` Paint configurator tab, Rim/Wheel swap, Studio mood presets

### 12. Characters, Rigging, Hair & Cloth

- [ ] **`three-facial-blendshapes`** — **Expressive Stylized Bust & 52 ARKit Blendshapes**
  - Real-time character head with subsurface skin shading, refractive corneal eye shader, gaze cursor tracking, and interactive facial expression sliders.
  - `Engine:` Three WebGPU · `Ceiling:` SSS skin + morph target blending + procedural eye refraction · `Assets:` L3 (`.glb`) · `Inspector:` Expression presets, Eye-follow toggle, Custom `Blendshapes` mixer tab
- [ ] **`three-webgpu-hair-cloth`** — **Real-Time Verlet Cloth & Strand Hair Wind Tunnel**
  - Silk drapery and thousands of simulated hair strands blowing in an interactive 3D wind field with collision against a sculpted bust/sphere.
  - `Engine:` Three WebGPU · `Ceiling:` WebGPU Compute XPBD / Verlet constraints + Kajiya-Kay hair shading · `Assets:` L1/L2 · `Inspector:` Wind direction 2D pad, Stiffness, Gravity, Tear/Pin interaction

### 13. Interactive Web, 3D DataViz & Playable Sandboxes

- [ ] **`pixi-3d-holographic-cards`** — **2D/3D Hybrid Holographic Card Deck & Scrollytelling**
  - Ultra-crisp PixiJS 2D typography, foil masks, and UI cards seamlessly tilting into real `@pixi/3d` parallax depth, metallic sheen, and bloom highlights.
  - `Engine:` Pixi `@pixi/3d` · `Ceiling:` Native 2D crisp text/masks interleaved with 3D PBR depth · `Assets:` L2 · `Inspector:` Foil iridescence, Tilt spring stiffness, Card layout switcher
- [ ] **`three-physics-rc-sandbox`** — **Playable Miniature Physics Car Sandbox**
  - Drive a spring-suspended miniature RC car across ramps, destructible block towers, and interactive triggers using Rapier WASM physics.
  - `Engine:` Three WebGPU · `Ceiling:` 120Hz WASM rigid-body & raycast vehicle physics + dust trails · `Assets:` L2/L3 (Rapier WASM) · `Inspector:` Suspension stiffness, Top speed, Reset course, Follow-cam mode
- [ ] **`three-3d-knowledge-galaxy`** — **100k-Node Interactive 3D Force Graph**
  - High-density semantic or financial network rendered with GPU-instanced nodes, curved Bézier spline edges, and instant focus-flight search.
  - `Engine:` Three WebGPU · `Ceiling:` GPU force-directed layout + instanced spline edges + GPU picking · `Assets:` L1/L2 · `Inspector:` Cluster gravity, Edge opacity, Search & highlight extension tab

### 14. Real-Time Cinematography & Virtual Production

- [ ] **`three-cinema-lens-lab`** — **Anamorphic Cinema Camera & Rack-Focus Sequencer**
  - Automated multi-shot real-time short sequence showcasing focal-length breathing, oval anamorphic bokeh, lens flare, chromatic aberration, and live rack-focus keyframes.
  - `Engine:` Three WebGPU · `Ceiling:` Physical thin-lens DoF + anamorphic bloom + camera timeline engine · `Assets:` L2 · `Inspector:` Focal length (`24mm`–`135mm`), Aperture (`f/1.4`–`f/16`), Focus distance, Custom `Timeline` tab

---

## Quadrant IV · Frontiers, Perception & Tools

### 15. Multi-Modal Audio, Vision/CV & AI-Driven 3D

- [ ] **`three-audio-reactive-monolith`** — **FFT Audio-Reactive Architectural Synthesizer**
  - Live microphone or synth-track FFT spectrum sculpted directly into a 3D GPU-displaced kinetic terrain and volumetric light beams with spatial Web Audio feedback.
  - `Engine:` Three WebGPU · `Ceiling:` Real-time 512-band FFT DataTexture driving TSL vertex/bloom nodes · `Assets:` L1 · `Inspector:` Audio source selector (Synth / Mic / File), Bass/Mid/Treble gain, Live FFT visualizer section
- [ ] **`three-headtrack-parallax-window`** — **Webcam Off-Axis Naked-Eye 3D Window**
  - Uses local webcam face tracking to drive an asymmetric off-axis projection frustum, turning the flat monitor into a physical holographic portal box.
  - `Engine:` Three WebGPU · `Ceiling:` Off-axis frustum projection + real-time CV head-pose smoothing · `Assets:` L2/L3 (MediaPipe Face) · `Inspector:` Window depth, Smoothing factor, Debug frustum toggle

### 16. Non-Euclidean Space, Portals & WebXR

- [x] **`three-impossible-portals`** — **Impossible Portal Station (Dual-Sided Rotating HDR Portals)**
  - Rain-soaked midnight Japanese train platform cutaway with a slowly rotating bronze-and-brass freestanding doorway powered by dual real-time off-axis HDR RenderTargets: front opens into a Midnight Tokyo Crossing T-junction with parked police patrol car, rear opens into a Sunlit Kyoto Autumn Torii Shrine, with 1:1 TSL reflector puddles, concentric rain ripples, and 4,096 GPU compute raindrops.
  - `Engine:` Three WebGPU · `Ceiling:` 3 isolated scenes + dual off-axis HDR RenderTargets + planar rain-ripple puddles + compute rain · `Assets:` L2/L3 · `Interactions:` 360° orbit, rotating portal speed/toggle in Inspector, `1–4` exterior shots, `Space` freeze
- [ ] **`three-4d-tesseract-projector`** — **Interactive 4D Polytope & Hyperbolic Space**
  - Real-time 4D-to-3D stereographic projection of hypercubes (Tesseracts) and 120-cell polytopes rotating across the `XW`, `YW`, and `ZW` planes with glowing glass edges.
  - `Engine:` Three WebGPU · `Ceiling:` 4D rotation matrices in TSL + glowing depth-cued tubular edges · `Assets:` L1 · `Inspector:` `XW/YW/ZW` rotation speeds, Polytope selector, 4D camera distance

### 17. In-Browser 3D Creation Tools & Generators

- [ ] **`three-sdf-sculpt-studio`** — **Real-Time WebGPU SDF Boolean Sculptor**
  - Paint smooth-blended metaball clay, carve Boolean cavities, mirror across axes, and export the resulting Marching Cubes mesh as a `.glb` file right from the browser.
  - `Engine:` Three WebGPU · `Ceiling:` Live 3D SDF field evaluation + smooth-min CSG + GLB exporter · `Assets:` L1 · `Inspector:` Brush mode (Add / Subtract / Smooth), Symmetry toggles, Export `.glb` action
- [ ] **`three-procedural-building-gen`** — **Parametric Architecture & Facade Generator**
  - Rule-based procedural building/city-block studio where sliders reshape floors, balconies, roof silhouettes, and neon signage in real time with one-click `.glb` export.
  - `Engine:` Three WebGPU · `Ceiling:` Parametric instanced modular kit assembly + live UV/material assignment · `Assets:` L2 · `Inspector:` Style preset (Brutalist / Tokyo Cyber / European), Floors, Seed, Export `.glb`

### 18. Multiplayer Spatial Rooms

- [ ] **`three-multiplayer-spatial-loft`** — **Live Collaborative 3D Room & Shared Physics**
  - Multi-user shared 3D space synced over WebSocket/WebRTC where participants appear as stylized floating cursors/avatars and collaboratively toss physics objects or paint light trails.
  - `Engine:` Three WebGPU · `Ceiling:` Client-side interpolation/prediction + synced spatial audio & state · `Assets:` L2/L3 · `Inspector:` Room link copy, Avatar tint, Sync diagnostics tab

---

## Shared Engine Capability Backlog (`src/engine/`)

As scenes are built, reusable infrastructure should be promoted organically into `src/engine/` rather than built prematurely:

- [ ] `src/engine/assets/` — Standardized `.glb` + Draco/Meshopt + KTX2 + PMREM HDRI loader with automatic `DisposableBag` tracking
- [ ] `src/engine/post/` — Composable WebGPU TSL post-processing presets (ACES, HDR Bloom, Tilt-Shift DoF, Vignette, Film Grain)
- [ ] `src/engine/camera/` — Cinematic Camera Director (smooth damped preset transitions, orbit bounds, spline flythroughs)
- [ ] `src/engine/physics/` — Lazy-loaded Rapier WASM rigid-body & vehicle bridge
- [ ] `src/engine/signals/` — Web Audio FFT analyzer & Webcam CV pose/hand tracker hooks
- [ ] `src/engine/spatial/` — GeoJSON/OSM extrusion helpers, 3D Tiles & 3DGS `.splat` loaders
