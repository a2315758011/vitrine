# Stack Matrix

How each LookDev principle maps to concrete settings in Three.js WebGPU, React Three Fiber,
Babylon.js, Unity (URP/HDRP), Unreal Engine 5, and Blender Cycles. Verify symbols against your
pinned engine version before relying on them.

## Contents

1. Units and axes
2. Color pipeline: output, tone mapping, exposure
3. Texture color spaces
4. Environment and image-based lighting
5. Physical lights and shadows
6. Ambient occlusion and contact
7. Fog, haze, and atmosphere
8. Bloom and post-output TPDF dither
9. Alpha-tested foliage and decals
10. Offscreen render targets
11. Deterministic stepping for capture
12. Resource disposal

---

## 1. Units and Axes

| Stack           | Native unit / up axis                          | LookDev action                                                    |
| --------------- | ---------------------------------------------- | ----------------------------------------------------------------- |
| Three.js WebGPU | Unitless, Y-up, right-handed                   | Treat 1 unit = 1 m; glTF imports are meters, Y-up                 |
| R3F             | Same as Three.js                               | Keep `<Canvas camera={{ fov, near: 0.05, far }}>` metric          |
| Babylon.js      | Unitless, Y-up, left-handed by default         | 1 unit = 1 m; `scene.useRightHandedSystem = true` for glTF parity |
| Unity           | Meters, Y-up, left-handed                      | Import at scale factor 1; check FBX Convert Units                 |
| Unreal Engine 5 | Centimeters (`1 UU = 1 cm`), Z-up, left-handed | Multiply metric dims by 100; glTF/FBX importers convert           |
| Blender Cycles  | Meters (`scale_length = 1.0`), Z-up            | Metric units, scale 1.0; glTF exporter converts to Y-up           |

## 2. Color Pipeline: Output, Tone Mapping, Exposure

| Stack           | Output transform                             | Tone mapping                                                      | Exposure (EV → setting)                                          |
| --------------- | -------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------- |
| Three.js WebGPU | `renderer.outputColorSpace = SRGBColorSpace` | `AgXToneMapping` / `ACESFilmicToneMapping` / `NeutralToneMapping` | `renderer.toneMappingExposure = 2 ** ev`                         |
| R3F             | sRGB default (`linear` prop disables)        | ACES default; set `gl.toneMapping` in `gl` prop or `onCreated`    | `gl.toneMappingExposure = 2 ** ev`                               |
| Babylon.js      | `imageProcessingConfiguration` sRGB          | `toneMappingEnabled = true`, `TONEMAPPING_ACES` or PBR Neutral    | `imageProcessingConfiguration.exposure = 2 ** ev`                |
| Unity           | Player → Color Space = **Linear**            | Volume → Tonemapping: ACES or Neutral (AgX via custom LUT/OCIO)   | HDRP Fixed Exposure (EV100); URP Post Exposure                   |
| Unreal Engine 5 | Linear working space, sRGB display (OCIO)    | Filmic tonemapper (reference ACES); AgX via OCIO in MRQ           | Post Process Volume → Metering **Manual**, Exposure Compensation |
| Blender Cycles  | Display Device sRGB                          | View Transform **AgX** (default since 4.0)                        | Color Management → Exposure (stops)                              |

Lock exposure for QA and capture (disable auto-exposure / eye adaptation). Note mid-gray targets
differ by operator (`~0.46–0.49` sRGB in Three.js AgX/ACES and Blender AgX vs `~0.35–0.38` sRGB in
reference ACES RRT+ODT in Unity/Unreal).

## 3. Texture Color Spaces

| Stack           | Color (albedo, emissive)              | Data (normal, ORM/ARM, roughness, height)             |
| --------------- | ------------------------------------- | ----------------------------------------------------- |
| Three.js / R3F  | `texture.colorSpace = SRGBColorSpace` | Leave `NoColorSpace` (default); glTF loader sets both |
| Babylon.js      | `texture.gammaSpace = true` (default) | `gammaSpace = false`; glTF loader handles             |
| Unity           | Importer **sRGB (Color Texture)** on  | Unchecked; Texture Type = Normal map for normals      |
| Unreal Engine 5 | Texture asset **sRGB** checked        | Unchecked; Compression = Normalmap / Masks            |
| Blender         | Image Texture Color Space = **sRGB**  | **Non-Color**                                         |

Normal map convention: glTF, Three.js, Babylon (glTF), Blender, and Unity use OpenGL `+Y` (green
up); Unreal uses DirectX `−Y` — flip the green channel when exchanging maps with Unreal.

## 4. Environment and Image-Based Lighting

| Stack           | Environment setup                                                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Three.js WebGPU | `scene.environment = pmremTexture` (HDRI or procedural `PMREMGenerator.fromScene`); `scene.environmentIntensity`                          |
| R3F             | drei `<Environment files="…hdr" />` or `<Environment>` with `<Lightformer>` softboxes                                                     |
| Babylon.js      | `scene.environmentTexture` from prefiltered `.env`; `scene.environmentIntensity`                                                          |
| Unity           | HDRP HDRI / Physically Based Sky + Reflection Probes; URP Skybox + Reflection Probes                                                      |
| Unreal Engine 5 | Sky Atmosphere + Sky Light (real-time capture) or HDRI Backdrop; Lumen GI/reflections                                                     |
| Blender Cycles  | World → Environment Texture (HDRI) or Sky Texture (**Multiple Scattering**, 5.0+ default; legacy **Single Scattering**, formerly Nishita) |

## 5. Physical Lights and Shadows

| Stack           | Inverse-square practicals                                                    | Shadow attachment controls                                                                           |
| --------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Three.js / R3F  | `PointLight/SpotLight.decay = 2` (candela / `.power` lumens); set `distance` | `shadow.bias` (`-0.0001..-0.001`), `shadow.normalBias` (`0.01–0.05`), tight frustum, `CSMShadowNode` |
| Babylon.js      | Physical falloff default on PBR materials                                    | `ShadowGenerator.bias`, `normalBias`, PCF/contact-hardening, `CascadedShadowGenerator`               |
| Unity           | HDRP lux/lumen/candela; URP inverse-square                                   | Per-light Depth/Normal Bias, cascade splits, HDRP contact shadows                                    |
| Unreal Engine 5 | Physical units (lux/lm/cd), inverse-squared                                  | Virtual Shadow Maps, Shadow/Slope Bias, Contact Shadow Length                                        |
| Blender Cycles  | Watts (point/spot/area), W/m² (Sun)                                          | Ray traced; softness from light radius/angle                                                         |

## 6. Ambient Occlusion and Contact

| Stack           | Baked / material AO                                            | Screen-space / real-time                                             | Contact helpers                                   |
| --------------- | -------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------- |
| Three.js / R3F  | `aoMap` (ARM R channel) or linear vertex `COLOR_0` on indirect | `ao()` from `three/addons/tsl/display/GTAONode.js` (not `three/tsl`) | Soft blob decals; drei `<ContactShadows>` (WebGL) |
| Babylon.js      | `ambientTexture` / glTF occlusion                              | `SSAO2RenderingPipeline`                                             | Shadow-only ground, decals                        |
| Unity           | Occlusion map; baked lightmap AO                               | URP SSAO renderer feature; HDRP GTAO                                 | HDRP contact shadows, decal projectors            |
| Unreal Engine 5 | Material AO; Lightmass baked AO                                | Lumen GI / SSAO                                                      | Contact shadows, DBuffer decals                   |
| Blender Cycles  | Ray-traced GI handles contact; bake AO for export              | n/a                                                                  | n/a                                               |

## 7. Fog, Haze, and Atmosphere

| Stack           | Height / distance fog                                                                               | Volumetric                                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Three.js WebGPU | `scene.fog = new FogExp2(color, density)` or custom `scene.fogNode` with exponential height falloff | Raymarched TSL clouds/fog, `SkyMesh`, layered mist, light shafts                                                   |
| R3F             | `<fogExp2 attach="fog" args={[color, density]} />`                                                  | Same as Three.js                                                                                                   |
| Babylon.js      | `scene.fogMode = Scene.FOGMODE_EXP2`, `fogDensity`, `fogColor`                                      | `VolumetricLightScatteringPostProcess`; custom node materials                                                      |
| Unity           | URP Fog; HDRP Fog override (height, base/max)                                                       | HDRP Volumetric Fog + Local Volumetric Fog                                                                         |
| Unreal Engine 5 | Exponential Height Fog (dual layer, inscattering)                                                   | Volumetric Fog + Volumetric Clouds                                                                                 |
| Blender Cycles  | World Principled Volume (low density)                                                               | Local volume domains; Sky Texture air/dust (**Multiple Scattering**, 5.0+; legacy **Single Scattering** / Nishita) |

## 8. Bloom and Post-Output TPDF Dither

| Stack           | Bloom (energy-conserving `1–4%` mix default, or post-exposure soft-knee `>= 1.0`)            | Dither (display-encoded **TPDF `±1 LSB`**, after OETF)                                             |
| --------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Three.js WebGPU | `bloom()` from `three/addons/tsl/display/BloomNode.js` (not `three/tsl`) in `RenderPipeline` | Add TPDF `±1 LSB` after `renderOutput(...)` in `RenderPipeline` (never in linear `backgroundNode`) |
| R3F             | `@react-three/postprocessing` `<Bloom mipmapBlur />` (WebGL) or `RenderPipeline` (WebGPU)    | Post-output dither shader / subtle grain                                                           |
| Babylon.js      | `DefaultRenderingPipeline.bloomEnabled`, `bloomThreshold`, `bloomWeight`                     | `imageProcessingConfiguration.ditheringEnabled = true`                                             |
| Unity           | Volume Bloom (threshold, scatter, intensity)                                                 | Camera **Dithering** checkbox (URP/HDRP)                                                           |
| Unreal Engine 5 | Post Process Bloom (Convolution or Standard)                                                 | Built-in `r.Tonemapper.GrainQuantization`                                                          |
| Blender Cycles  | Compositor Glare node (Fog Glow / Bloom)                                                     | Render → Post Processing → **Dither** (`1.0`)                                                      |

## 9. Alpha-Tested Foliage and Decals

| Stack           | Cutout foliage                                                                              | Decals without z-fighting                                              |
| --------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Three.js / R3F  | `alphaTest = 0.5`; `alphaToCoverage = true` (MSAA); `DoubleSide`; alpha-tested shadow depth | `polygonOffset = true`, `polygonOffsetFactor = -1..-4` + `1–5 mm` lift |
| Babylon.js      | `transparencyMode = MATERIAL_ALPHATEST`, `alphaCutOff`                                      | `MeshBuilder.CreateDecal`; `material.zOffset`                          |
| Unity           | Alpha Clipping + MSAA; Shader Graph Alpha To Mask                                           | Decal Projector / URP Decal Renderer Feature                           |
| Unreal Engine 5 | Masked blend mode; dithered LOD transitions                                                 | Deferred / DBuffer decals                                              |
| Blender         | Principled Alpha clipped/hashed (EEVEE); Cycles exact                                       | `1–5 mm` offset; Shrinkwrap modifier                                   |

## 10. Offscreen Render Targets

| Stack           | Half-float HDR target / secondary camera                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| Three.js WebGPU | `new RenderTarget(w, h, { type: HalfFloatType })`; `renderer.setRenderTarget(rt)`; `reflector()` for planar mirrors |
| R3F             | drei `useFBO({ type: HalfFloatType })` + `createPortal` for isolated scenes                                         |
| Babylon.js      | `RenderTargetTexture` with `TEXTURETYPE_HALF_FLOAT`; `MirrorTexture`                                                |
| Unity           | `RenderTexture` (`ARGBHalf`); `Camera.targetTexture`; HDRP Planar Reflection Probe                                  |
| Unreal Engine 5 | `SceneCapture2D` → `TextureRenderTarget2D` (`RGBA16f`); Planar Reflection actor                                     |
| Blender         | Offline view layers and compositing                                                                                 |

## 11. Deterministic Stepping for Capture

| Stack           | Fixed-timestep approach                                                                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Three.js WebGPU | `await renderer.init()` once; stop `setAnimationLoop`; advance `elapsed += 1 / fps` (feed `uElapsed` uniform, never TSL `time`); call sync `renderer.render(scene, camera)` per step |
| R3F             | `<Canvas frameloop="never">`; call `advance(timestampSeconds)` from `useThree()` (seconds, **not** ms) per step                                                                      |
| Babylon.js      | `engine.stopRenderLoop()`; advance simulation by fixed `dt`; call `scene.render()`                                                                                                   |
| Unity           | `Time.captureDeltaTime = 1f / 60f` + Unity Recorder                                                                                                                                  |
| Unreal Engine 5 | Movie Render Queue with fixed frame rate, warm-up frames, Sequencer                                                                                                                  |
| Blender         | Frame-based natively; set FPS and render animation                                                                                                                                   |

## 12. Resource Disposal

| Stack           | Teardown                                                                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Three.js WebGPU | Stop loop → disconnect observers/listeners → dispose reflectors, RTs, PMREM, geometries, materials, textures → `scene.clear()` → `renderer.dispose()` |
| R3F             | JSX primitives auto-dispose; manually dispose imperative `useMemo` / loader assets                                                                    |
| Babylon.js      | `mesh.dispose(false, true)`, `scene.dispose()`, `engine.dispose()`                                                                                    |
| Unity           | `Destroy()` runtime objects, `RenderTexture.Release()`, `UnloadUnusedAssets()`                                                                        |
| Unreal Engine 5 | Release render targets, unbind delegates (GC handles UObjects)                                                                                        |
| Blender         | Purge orphan data before export; clean temporary objects in build scripts                                                                             |
