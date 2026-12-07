# Architecture

Vitrine is a React 19 + Vite 8 + Three.js WebGPU portfolio engineered so every interactive 3D work is self-contained, lazy-loaded, isolated from the gallery shell, and deployable under a custom subpath (`https://felixpy.com/vitrine`) on Cloudflare Workers Static Assets.

## 1. Application shell & scene registry

- **Auto-discovered registry (`src/app/scene-registry.ts`)**: Eagerly discovers every `src/scenes/<slug>/meta.ts` and lazily imports its sibling `index.tsx` via `import.meta.glob`, keeping each 3D scene in its own code-split chunk.
- **Subpath-safe routing & assets (`src/app/App.tsx`, `src/app/paths.ts`)**: `vite.config.ts` targets `/vitrine/` on production builds (`/` in `pnpm dev`, overridable via `VITE_BASE_PATH`), `<BrowserRouter>` derives its `basename` from `import.meta.env.BASE_URL`, and `withBaseUrl()` resolves all `/assets/`, `/previews/`, and `/draco/` URLs automatically.
- **Gallery UI (`src/pages/GalleryPage.tsx`, `src/components/DioramaCard.tsx`)**: Built with `@ui-sdk/react` primitives (`Button`, `SegmentedControl`, `Select`, `InputGroup`/`Input`/`InputClear`, `Popover`, `Separator`). Supports persisted Day/Night theming (`vitrine-theme`), searchable multi-tag filtering, `/` instant search, and one-click implementation prompt copy.
- **Scene shell (`src/components/SceneShell.tsx`)**: Wraps each scene route in a full-viewport `.scene-stage` backed by a scene-tailored atmospheric radial backdrop, frosted translucent breadcrumb + info/prompt popover, folded-by-default Studio Inspector (`C`) with layer toggles, top-right audio mute (`M`), live FPS telemetry strip, `?clean=1` capture mode, and the `window.__STAGE__` director API for deterministic automation.

## 2. Three.js WebGPU + TSL rendering & asset pipeline

- **Viewport harness (`src/engine/three/ThreeWebGPUViewport.tsx`)**: Initializes `THREE.WebGPURenderer` (with graceful WebGL2 fallback), manages DPR clamping, resize observers, deterministic manual frame stepping (`setManualLoop` / `stepFrame`), and full GPU teardown on unmount.
- **Blender 5.x Draco GLB + WebP PBR pipeline (`studio/<slug>/build.py`, `src/engine/three/assetLoader.ts`)**: Authoring scripts export Draco/Meshopt-compressed `.glb` geometry and WebP PBR texture sets (`color.webp`, `normal.webp`, `arm.webp`) into `public/assets/<slug>/` within a `<= 3.0 MB` per-scene budget, loaded 100% offline with local `/draco/` decoders and bundled `MeshoptDecoder`.
- **Shared TSL & audio modules (`src/engine/`)**:
  - `volumetricWater.ts`: Optical water volumes, Voronoi `F2-F1` chromatic caustics, aquarium cutaway glass walls, and `TSL reflector()` planar reflections.
  - `atmosphere.ts`: Scene-tailored radial studio backdrops (`createAtmosphericBackdrop`) and procedural sky PMREM environments.
  - `proceduralBump.ts`: Screen-space derivative bump mapping (`dFdx`/`dFdy`) over procedural TSL height fields.
  - `soundscape.ts`: Procedural Web Audio engine with stereo convolution reverb, crossfaded ambient beds, and interactive foley.

## 3. Cloudflare Workers deployment (`felixpy.com/vitrine`)

- **Configuration (`wrangler.jsonc`)**: Deploys `dist/` via Cloudflare Workers Static Assets (`ASSETS` binding + `not_found_handling: "single-page-application"` + `run_worker_first: true`) bound to Custom Domain `vitrine.felixpy.com` with Workers Logs & Traces enabled.
- **Subpath Worker (`worker/index.ts`)**: Canonicalizes `/vitrine` (and preview root `/`) to `/vitrine/`, strips the `/vitrine` prefix before forwarding to `env.ASSETS.fetch()`, and applies immutable cache headers to hashed assets, `.glb`/`.webp` textures, `/draco/`, and `/previews/`. The root Vercel site (`felixpy.com`) proxies `/vitrine` and `/vitrine/:path*` to `https://vitrine.felixpy.com/vitrine/...` via `vercel.json` rewrites while staying DNS-only on Vercel.

## 4. Preview capture, showcase recording & quality gates

- **Hover previews (`scripts/capture-previews.mjs`)**: Drives `window.__STAGE__` against `?clean=1` in headless Chrome WebGPU and encodes 960×600 VP9 `.webm` clips + `.webp` posters into `public/previews/`.
- **Showcase recorder (`scripts/record-showcase.mjs`)**: Steps frames deterministically at locked 60fps (`1920×1080`, H.264 `yuv420p` TV-range `bt709`, `+faststart`) into gitignored `exports/`.
- **Tooling contract**: `oxfmt` formatting, `oxlint` linting, `tsc --noEmit` (app + `tsconfig.worker.json`), and Conventional Commits (`husky` + `commitlint` + GitHub Actions CI).
