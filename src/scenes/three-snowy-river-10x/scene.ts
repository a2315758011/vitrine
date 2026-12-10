import type { ParamRecord } from '@engine/core/inspector';
import { SoundscapeController } from '@engine/core/soundscape';
import type { ViewportControlStore } from '@engine/core/viewport-controls';
import { loadPBRTextureSet, precompileSceneAsync, yieldToMain } from '@engine/three/assetLoader';
import { createAtmosphericBackdrop, createProceduralSkyPMREM } from '@engine/three/atmosphere';
import {
  computeResponsiveFov,
  type ThreeWebGPUContext,
  type ThreeWebGPUController,
} from '@engine/three/ThreeWebGPUViewport';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import {
  attribute,
  cameraPosition,
  clamp,
  cos,
  exp,
  Fn,
  float,
  hash,
  instancedArray,
  instanceIndex,
  length,
  max,
  min,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalWorld,
  pass,
  positionLocal,
  positionWorld,
  pow,
  screenUV,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  viewportDepthTexture,
  viewportSharedTexture,
  linearDepth,
  cameraFar,
  cameraNear,
  dot,
  abs,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import {
  buildAccentBambooCluster,
  buildCarvedStoneLantern,
  buildDocksideProps,
  buildHeroBoatAndAngler,
  buildRiversideSnowCottage,
  buildShorelineSedgeTufts,
  buildSnowLadenSpruceForest,
  buildSwimmingRiverFish,
  buildWeatheredTimberJetty,
  FLAT_SPOTS,
  isNavigableWater,
  riverCenterZ,
  riverHalfWidth,
  sampleTerrainHeight,
  WATER_Y,
  WORLD_HALF_X,
  WORLD_HALF_Z,
  type RiverFishRig,
  type SpruceTreeSpec,
} from './geometry';
import { commandRef, hudStore, inputState } from './hudStore';
import { QualityWatchdog, resolveInitialTier, TIER_CONFIG } from './quality';
import {
  createWorldWaterGeometry,
  TerrainPatch,
  WaterNearDisc,
  createWorldTerrainGeometry,
} from './terrain';
import {
  createInitialState,
  hookSet,
  loadPersist,
  nextDay as nextDayState,
  releaseCast as releaseCastState,
  reelIn as reelInState,
  savePersist,
  startCharge,
  tickState,
  upgradeCost,
  HOTSPOT_SPOTS,
  type GameState,
  type Hotspot,
} from './gameState';
import {
  createBambooCulmPBR,
  createCedarPlankPBR,
  createLanternPaperTex,
  createPineBarkPBR,
  createPierTimberPBR,
  createSnowMicroPBR,
  createStrawCloakPBR,
  createWovenBambooPBR,
} from './textures';

export interface SnowyRiver10xParams extends ParamRecord {
  snowSpeed: number;
  windBias: { x: number; y: number };
}

export const DEFAULT_10X_PARAMS: SnowyRiver10xParams = {
  snowSpeed: 1.0,
  windBias: { x: 0.12, y: -0.04 },
};

export interface SnowyRiver10xHandle {
  controller: ThreeWebGPUController;
}

// 月夜调色板（沿用原版雪江 Moonlit Cove）
const PALETTE = {
  bgInner: new THREE.Color('#233a4a'),
  bgOuter: new THREE.Color('#101d28'),
  keyColor: new THREE.Color('#cfe4ff'),
  keyIntensity: 2.3,
  rimColor: new THREE.Color('#86b8f0'),
  rimIntensity: 0.9,
  fillColor: new THREE.Color('#5a80a8'),
  fillGround: new THREE.Color('#142430'),
  fillIntensity: 0.55,
  envIntensity: 0.36,
  snowTint: new THREE.Color('#dae7f5'),
  lanternColor: new THREE.Color('#ffa23c'),
  waterShallow: new THREE.Color('#188a82'),
  waterDeep: new THREE.Color('#041c24'),
  waterTint: new THREE.Color('#0e3a48'),
  exposure: 1.04,
};

const FOG_COLOR = new THREE.Color('#18262f');
const FOG_DENSITY = 0.0135;
const HIGH_RADIUS = 5.0; // 用户授权的 5 米高性能圈
const BOAT_MAX_SPEED = 4.6;
const BOAT_ACCEL = 3.2;
const BOAT_DRAG = 1.35;
const BOAT_TURN_RATE = 1.9;

interface FishAgent {
  rig: RiverFishRig;
  x: number;
  z: number;
  heading: number;
  speed: number;
  phase: number;
  school: number;
  scale: number;
}

interface HotspotVisual {
  spot: Hotspot;
  group: THREE.Group;
  rings: THREE.Mesh[];
  ringOpacity: { value: number }[];
  jumpTimer: number;
  active: boolean;
}

export async function createSnowyRiver10xScene(
  ctx: ThreeWebGPUContext,
  params: SnowyRiver10xParams,
  viewportControls?: ViewportControlStore,
): Promise<SnowyRiver10xHandle> {
  const { scene, camera, canvas, renderer, disposables, setTelemetryExtra } = ctx;

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = PALETTE.exposure;

  // ===== 动态性能分级初始化 =====
  const initialTier = resolveInitialTier();
  const watchdog = new QualityWatchdog(initialTier.tier, initialTier.locked);
  let tierCfg = TIER_CONFIG[watchdog.tier];
  const applyTier = (t: 'high' | 'med' | 'low') => {
    tierCfg = TIER_CONFIG[t];
    keyLight.castShadow = tierCfg.shadowsEnabled;
    keyLight.shadow.mapSize.set(tierCfg.shadowMapSize, tierCfg.shadowMapSize);
    if (keyLight.shadow.map) {
      keyLight.shadow.map.dispose();
      keyLight.shadow.map = null as unknown as THREE.WebGLRenderTarget;
    }
    terrainPatch.mesh.visible = tierCfg.nearPatch;
    waterNearDisc.mesh.visible = tierCfg.nearWater;
    snowSprites.count = tierCfg.snowCount;
    hudStore.set({ perf: { fps: watchdog.currentFps(), tier: t, snow: tierCfg.snowCount, locked: watchdog.locked } });
  };
  watchdog.onTierChange = applyTier;

  const clampNum = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

  // ===== 加载进度 =====
  let texDone = 0;
  const TEX_TOTAL = 6;
  const updateProgress = () => {
    viewportControls?.setLoadingProgress(Math.min(0.92, 0.08 + (texDone / TEX_TOTAL) * 0.84));
  };
  const loadTex = async (subPath: string, repeat: [number, number] = [1, 1], flipY = false, hasArm = true) => {
    const res = await loadPBRTextureSet(`/assets/three-snowy-river/textures/${subPath}`, disposables, {
      repeat,
      hasArm,
      flipY,
    });
    texDone += 1;
    updateProgress();
    return res;
  };

  const texPromise = Promise.all([
    loadTex('granite', [1, 1]),
    loadTex('cedar', [1, 1]),
    loadTex('clay-tile', [1, 1]),
    loadTex('soil', [1, 1]),
    loadTex('riverbed', [1, 1]),
    loadTex('pine_bough', [1, 1], false, false),
  ]);

  const skyEnvTex = createProceduralSkyPMREM(renderer, disposables, {
    preset: 'moonlit',
    keyDirection: [-0.52, 0.76, 0.4],
    warmBounceColor: '#ffa147',
    warmBounceDirection: [0.55, 0.14, 0.52],
    warmBounceIntensity: 3.6,
    rimColor: '#6b9ee8',
    rimDirection: [0.62, 0.44, -0.66],
    rimIntensity: 3.2,
  });
  scene.environment = skyEnvTex;
  scene.environmentIntensity = PALETTE.envIntensity;
  disposables.add(() => {
    scene.environment = null;
  });

  const backdrop = createAtmosphericBackdrop(PALETTE.bgInner, PALETTE.bgOuter, {
    center: [0.5, 0.46],
    radius: 0.96,
    exponent: 1.18,
  });
  scene.backgroundNode = backdrop.node;
  scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);

  const [graniteWebP, , clayTileWebP, soilWebP, , pineBoughWebP] =
    await texPromise;
  if (!disposables.isDisposed) {
    viewportControls?.setLoadingProgress(0.96);
    await yieldToMain();
  }

  // ===== 相机 =====
  camera.fov = computeResponsiveFov(42, camera.aspect);
  camera.near = 0.2;
  camera.far = 240;
  camera.updateProjectionMatrix();

  // ===== 共享 TSL uniforms =====
  const uTime = uniform(0);
  const uDt = uniform(0.016);
  const uSnowTint = uniform(PALETTE.snowTint.clone());
  const uSnowSpeed = uniform(params.snowSpeed);
  const uPlayerPos = uniform(new THREE.Vector3(0, 0, riverCenterZ(0)));
  const uBobberPos = uniform(new THREE.Vector2(0, 0));
  const uBobberActive = uniform(0.0);
  const uBoatCenter = uniform(new THREE.Vector2(0, riverCenterZ(0)));
  const uBoatCos = uniform(1.0);
  const uBoatSin = uniform(0.0);
  const uWaterShallow = uniform(PALETTE.waterShallow.clone());
  const uWaterDeep = uniform(PALETTE.waterDeep.clone());
  const uWaterTint = uniform(PALETTE.waterTint.clone());
  const uWindVec = uniform(
    new THREE.Vector3(params.windBias.x * 1.35, -0.58, params.windBias.y * 1.35),
  );

  const ripple0 = uniform(new THREE.Vector4(0, 0, -20, 0));
  const ripple1 = uniform(new THREE.Vector4(0, 0, -20, 0));
  const ripple2 = uniform(new THREE.Vector4(0, 0, -20, 0));
  const ripple3 = uniform(new THREE.Vector4(0, 0, -20, 0));
  const rippleUniforms = [ripple0, ripple1, ripple2, ripple3] as const;
  let rippleCursor = 0;
  const spawnRipple = (x: number, z: number, strength = 1.0) => {
    const u = rippleUniforms[rippleCursor]!;
    rippleCursor = (rippleCursor + 1) % rippleUniforms.length;
    u.value.set(x, z, uTime.value, strength);
  };

  // ===== 灯光 =====
  const hemiLight = new THREE.HemisphereLight(PALETTE.fillColor, PALETTE.fillGround, PALETTE.fillIntensity);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(PALETTE.keyColor, PALETTE.keyIntensity);
  keyLight.position.set(-7.5, 12.6, 7.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(tierCfg.shadowMapSize, tierCfg.shadowMapSize);
  keyLight.shadow.camera.near = 2.0;
  keyLight.shadow.camera.far = 60.0;
  keyLight.shadow.camera.left = -17;
  keyLight.shadow.camera.right = 17;
  keyLight.shadow.camera.top = 17;
  keyLight.shadow.camera.bottom = -17;
  keyLight.shadow.bias = -0.00025;
  keyLight.shadow.normalBias = 0.016;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const rimLight = new THREE.DirectionalLight(PALETTE.rimColor, PALETTE.rimIntensity);
  rimLight.position.set(8.5, 7.2, -9.5);
  scene.add(rimLight);

  // ===== 材质 =====
  const stdMat = (opts: THREE.MeshStandardMaterialParameters) =>
    disposables.track(new THREE.MeshStandardMaterial(opts));

  const snowMicroPBR = createSnowMicroPBR(disposables);
  const barkPBR = createPineBarkPBR(disposables);
  const cedarPBR = createCedarPlankPBR(disposables);
  const pierPBR = createPierTimberPBR(disposables);
  const bambooPBR = createWovenBambooPBR(disposables);
  const strawPBR = createStrawCloakPBR(disposables);
  const bambooCulmPBR = createBambooCulmPBR(disposables);
  const lanternTex = createLanternPaperTex(disposables);

  const snowPillowMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: snowMicroPBR.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.84,
      metalness: 0.0,
    }),
  );
  {
    const wp = positionWorld;
    const viewDirS = normalize(cameraPosition.sub(wp));
    const sparkle = smoothstep(
      float(0.88),
      float(0.98),
      sin(wp.x.mul(48.0).add(viewDirS.x.mul(9.0)).add(wp.z.mul(33.0)))
        .mul(cos(wp.z.mul(44.0).sub(viewDirS.z.mul(8.0)).sub(wp.x.mul(27.0))))
        .mul(0.5)
        .add(0.5),
    );
    snowPillowMat.colorNode = uSnowTint.rgb
      .mul(mix(float(0.9), float(1.08), sin(wp.x.mul(18.0).add(wp.z.mul(13.0))).mul(0.5).add(0.5)))
      .add(vec3(0.9, 0.96, 1.0).mul(sparkle).mul(0.42));
    snowPillowMat.roughnessNode = mix(float(0.86), float(0.22), sparkle.mul(0.75));
  }

  const barkMat = stdMat({
    map: barkPBR.map,
    normalMap: barkPBR.normalMap,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: barkPBR.roughnessMap,
    roughness: 0.84,
    metalness: 0.02,
  });

  const spruceEvergreenMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: pineBoughWebP.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughness: 0.78,
      metalness: 0.02,
      alphaTest: 0.44,
      side: THREE.DoubleSide,
    }),
  );
  {
    const wp = positionWorld;
    const boughSample = texture(pineBoughWebP.map, uv());
    const innerAO = mix(float(0.45), float(1.12), smoothstep(float(0.05), float(0.75), uv().y));
    spruceEvergreenMat.colorNode = boughSample.rgb
      .mul(innerAO)
      .mul(mix(float(0.82), float(1.1), sin(wp.x.mul(3.2).add(wp.y.mul(2.1))).mul(0.5).add(0.5)));
  }

  const cedarWoodMat = stdMat({
    map: cedarPBR.map,
    normalMap: cedarPBR.normalMap,
    roughnessMap: cedarPBR.roughnessMap,
    roughness: 0.8,
    metalness: 0.03,
  });
  const darkTrimWoodMat = stdMat({ color: '#3a2a1c', roughness: 0.72, metalness: 0.05 });
  const pierTimberMat = stdMat({
    map: pierPBR.map,
    normalMap: pierPBR.normalMap,
    roughnessMap: pierPBR.roughnessMap,
    roughness: 0.85,
  });
  const forgedIronMat = stdMat({ color: '#23262b', roughness: 0.42, metalness: 0.85 });
  const antiqueBrassMat = stdMat({ color: '#8a6d3b', roughness: 0.38, metalness: 0.9 });
  const bambooAwningMat = stdMat({
    map: bambooPBR.map,
    normalMap: bambooPBR.normalMap,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  const indigoCurtainMat = stdMat({ color: '#1e2c4e', roughness: 0.86, side: THREE.DoubleSide });
  const strawCloakMat = stdMat({ map: strawPBR.map, roughness: 0.92 });
  const bambooHatMat = stdMat({ map: bambooPBR.map, roughness: 0.8, side: THREE.DoubleSide });
  const bambooRodMat = stdMat({ map: bambooCulmPBR.map, roughness: 0.62 });
  const lanternPaperMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({ roughness: 0.7, emissive: new THREE.Color('#ffb454'), emissiveIntensity: 1.6 }),
  );
  lanternPaperMat.colorNode = texture(lanternTex, uv()).rgb;
  const ropeHempMat = stdMat({ color: '#8a744c', roughness: 0.9 });
  const celadonCeramicMat = stdMat({ color: '#9fb8a6', roughness: 0.24, metalness: 0.05 });
  const lacquerTrayMat = stdMat({ color: '#2a1810', roughness: 0.3, metalness: 0.1 });
  const clayBrazierMat = stdMat({ color: '#6b5340', roughness: 0.88 });
  const emberGlowMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({ emissive: new THREE.Color('#ff7a28'), emissiveIntensity: 3.2 }),
  );
  emberGlowMat.colorNode = vec3(1.0, 0.42, 0.12);
  const crimsonSilkMat = stdMat({ color: '#8e2432', roughness: 0.6, side: THREE.DoubleSide });
  const graniteMat = stdMat({
    map: graniteWebP.map,
    normalMap: graniteWebP.normalMap,
    roughness: 0.82,
  });
  const clayTileMat = stdMat({
    map: clayTileWebP.map,
    normalMap: clayTileWebP.normalMap,
    roughness: 0.78,
  });
  const timberMat = stdMat({
    map: cedarPBR.map,
    normalMap: cedarPBR.normalMap,
    roughness: 0.82,
  });
  const stoneMat = graniteMat;
  const windowGlowMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({ emissive: new THREE.Color('#ffc069'), emissiveIntensity: 2.4 }),
  );
  windowGlowMat.colorNode = vec3(1.0, 0.72, 0.38);
  const splitWoodMat = stdMat({ map: cedarPBR.map, roughness: 0.9 });
  const icicleMat = stdMat({ color: '#bcd8e8', roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.82 });
  const culmMat = stdMat({ map: bambooCulmPBR.map, roughness: 0.6 });
  const bambooNodeMat = stdMat({ color: '#5a6b3a', roughness: 0.8 });
  const sedgeBladeMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({ roughness: 0.8, side: THREE.DoubleSide }),
  );
  sedgeBladeMat.colorNode = mix(vec3(0.24, 0.32, 0.16), vec3(0.62, 0.66, 0.5), uv().y);

  // ===== 地形 =====
  const terrainMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0.02 }),
  );
  {
    const wp = positionWorld;
    const viewDirT = normalize(cameraPosition.sub(wp));

    const snowTex = texture(snowMicroPBR.map, vec2(wp.x, wp.z).mul(0.32)).rgb;
    const rockTex = texture(graniteWebP.map, vec2(wp.x, wp.z).mul(0.55)).rgb;
    const soilTex = texture(soilWebP.map, vec2(wp.x, wp.z).mul(0.4)).rgb;
    const nDrift = mx_fractal_noise_float(wp.mul(0.35), 3, 2.05, 0.5).mul(0.5).add(0.5);
    const nSlush = mx_fractal_noise_float(wp.mul(1.6), 3, 2.1, 0.52).mul(0.5).add(0.5);
    const nCrystal = sin(wp.x.mul(29.0).add(wp.z.mul(17.0)))
      .mul(cos(wp.z.mul(31.0).sub(wp.x.mul(23.0))))
      .mul(0.5)
      .add(0.5);

    // 坡度遮罩：陡坡露岩石
    const nw = normalize(normalWorld);
    const steepMask = float(1.0).sub(smoothstep(float(0.62), float(0.86), nw.y));
    // 水线遮罩：岸边湿土带
    const waterlineBand = exp(pow(wp.y.sub(float(WATER_Y + 0.14)).div(0.35), float(2.0)).negate());

    const diamondGlint = smoothstep(float(0.88), float(0.98), nCrystal).mul(0.45);
    const snowCol = snowTex
      .mul(uSnowTint.rgb)
      .mul(mix(float(0.92), float(1.06), nCrystal))
      .add(vec3(0.88, 0.94, 1.0).mul(diamondGlint));
    const rockCol = rockTex.mul(vec3(0.5, 0.54, 0.6)).mul(mix(float(0.8), float(1.2), nDrift));
    const soilCol = soilTex.mul(vec3(0.4, 0.33, 0.26)).mul(mix(float(0.7), float(1.1), nSlush));

    let col = mix(snowCol, rockCol, steepMask);
    col = mix(col, soilCol.mul(0.55), waterlineBand.mul(0.7).mul(float(1.0).sub(steepMask)));
    // 湿润雪面近水线变暗
    col = mix(col, col.mul(0.55), waterlineBand.mul(0.4));
    terrainMat.colorNode = col;

    const bump = mix(nDrift.mul(0.5).add(nSlush.mul(0.3)), nSlush.mul(0.8), steepMask);
    void bump;
    terrainMat.roughnessNode = mix(
      mix(float(0.82), float(0.3), diamondGlint.mul(0.6)),
      float(0.55),
      steepMask,
    );
    void viewDirT;
  }

  const farTerrainGeo = disposables.track(createWorldTerrainGeometry());
  const farTerrainMesh = new THREE.Mesh(farTerrainGeo, terrainMat);
  farTerrainMesh.receiveShadow = true;
  scene.add(farTerrainMesh);

  const terrainPatch = new TerrainPatch(16, 66);
  terrainPatch.mesh.material = terrainMat;
  disposables.add(() => terrainPatch.dispose());
  scene.add(terrainPatch.mesh);

  // ===== 水面（远景便宜着色 + 近景高性能圆盘） =====
  const chopHeight = (pt: THREE.Node<'vec2'>, t: typeof uTime, detail: number) => {
    const c1 = sin(pt.x.mul(3.45).add(pt.y.mul(2.18)).add(t.mul(1.55)))
      .mul(cos(pt.y.mul(3.12).sub(pt.x.mul(1.74)).sub(t.mul(1.22))))
      .mul(0.0095);
    const c2 = sin(pt.x.mul(-5.82).add(pt.y.mul(4.36)).add(t.mul(2.18))).mul(0.0056);
    let sum = c1.add(c2);
    if (detail >= 2) {
      const c3 = cos(pt.x.mul(8.64).add(pt.y.mul(6.92)).sub(t.mul(2.65)).add(c1.mul(28.0)))
        .mul(sin(pt.x.mul(6.42).sub(pt.y.mul(9.18)).add(t.mul(2.35))))
        .mul(0.0042);
      const c4 = sin(pt.x.mul(15.4).add(pt.y.mul(11.6)).add(t.mul(3.15)))
        .mul(cos(pt.x.mul(-12.8).add(pt.y.mul(17.2)).sub(t.mul(2.75))))
        .mul(0.0024);
      sum = sum.add(c3).add(c4);
    }
    return sum;
  };

  const rippleAt = (pt: THREE.Node<'vec2'>) => {
    const evalClick = (rU: (typeof rippleUniforms)[number]) => {
      const rPos = vec2(rU.x, rU.y);
      const age = max(uTime.sub(rU.z), float(0));
      const d = length(pt.sub(rPos));
      const waveFront = age.mul(1.75);
      const band = exp(pow(d.sub(waveFront), float(2)).mul(-2.4));
      const fade = exp(age.mul(-0.74)).mul(rU.w);
      return sin(d.sub(waveFront).mul(11.5)).mul(band).mul(fade).mul(0.085);
    };
    return evalClick(ripple0).add(evalClick(ripple1)).add(evalClick(ripple2)).add(evalClick(ripple3));
  };

  const bobberRippleAt = (pt: THREE.Node<'vec2'>) => {
    const fDist = length(pt.sub(uBobberPos));
    return sin(fDist.mul(22.0).sub(uTime.mul(3.2)))
      .mul(exp(fDist.mul(-2.8)))
      .mul(0.026)
      .mul(uBobberActive);
  };

  const hullWakeAt = (pt: THREE.Node<'vec2'>) => {
    const d = pt.sub(uBoatCenter);
    const lx = d.x.mul(uBoatCos).add(d.y.mul(uBoatSin));
    const lz = d.x.mul(uBoatSin.mul(-1.0)).add(d.y.mul(uBoatCos));
    const hEllip = length(vec2(lx.div(1.36), lz.div(0.47)));
    const hOut = max(hEllip.sub(0.96), float(0));
    return sin(hOut.mul(19.0).sub(uTime.mul(2.35)))
      .mul(exp(hOut.mul(-2.7)))
      .mul(smoothstep(float(0.82), float(1.02), hEllip))
      .mul(0.021);
  };

  const buildWaterMaterial = (near: boolean) => {
    const mat = disposables.track(
      new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }),
    );
    const wp = positionWorld;
    const p2 = vec2(wp.x, wp.z);
    const viewVec = cameraPosition.sub(wp);
    const camDist = length(viewVec);
    const viewDir = normalize(viewVec);
    const aBedY = attribute('aBedY', 'float');

    // 顶点微波
    const swell = sin(p2.x.mul(0.55).add(p2.y.mul(0.42)).add(uTime.mul(0.8))).mul(0.018);
    mat.positionNode = vec3(positionLocal.x, positionLocal.y.add(swell), positionLocal.z);

    const eps = float(0.03);
    const heightAt = (pt: THREE.Node<'vec2'>) => {
      let h = chopHeight(pt, uTime, near ? 2 : 1);
      if (near) {
        h = h.add(rippleAt(pt)).add(bobberRippleAt(pt)).add(hullWakeAt(pt));
      } else {
        h = h.add(bobberRippleAt(pt));
      }
      return h;
    };
    const hC = heightAt(p2);
    const hX = heightAt(p2.add(vec2(eps, float(0))));
    const hZ = heightAt(p2.add(vec2(float(0), eps)));
    const gradX = hX.sub(hC).div(eps);
    const gradZ = hZ.sub(hC).div(eps);
    const nWater = normalize(vec3(gradX.mul(-0.44), float(1.0), gradZ.mul(-0.44)));
    const ndotv = clamp(dot(nWater, viewDir), float(0.03), float(1.0));
    const fresnel = mix(float(0.02), float(0.95), pow(float(1.0).sub(ndotv), float(5.0)));

    const bedVertDepth = max(float(WATER_Y).sub(aBedY), float(0.0));

    let bodyCol: THREE.Node<'vec3'>;
    if (near) {
      // 屏幕空间折射 + Beer-Lambert 吸收
      const depthSpan = cameraFar.sub(cameraNear);
      const surfaceLinD = linearDepth();
      const rawSceneD = viewportDepthTexture(screenUV).r;
      const sceneLinD = linearDepth(rawSceneD);
      const hasOpaqueBehind = step(rawSceneD, float(0.999));
      const bufRayDist = max(sceneLinD.sub(surfaceLinD).mul(depthSpan), float(0.0));
      const viewYAbs = max(abs(viewDir.y), float(0.24));
      const bufVertDepth = bufRayDist.mul(viewYAbs);
      const trueDepth = mix(bedVertDepth, min(bufVertDepth, bedVertDepth.add(0.45)), hasOpaqueBehind);
      const warpAtten = smoothstep(float(4.0), float(40.0), camDist).oneMinus();
      const refractFade = smoothstep(float(0.0), float(0.42), trueDepth);
      const refractStrength = float(0.026).mul(warpAtten);
      const candidateUV = clamp(
        screenUV.add(nWater.xz.mul(refractStrength).mul(refractFade)),
        vec2(0.002, 0.002),
        vec2(0.998, 0.998),
      );
      const refRawD = viewportDepthTexture(candidateUV).r;
      const refLinD = linearDepth(refRawD);
      const refIsValid = step(surfaceLinD.add(0.00004), refLinD).mul(step(refRawD, float(0.999)));
      const safeRefractUV = mix(screenUV, candidateUV, refIsValid);
      const refractedBed = viewportSharedTexture(safeRefractUV).rgb;
      const safeLinD = mix(sceneLinD, refLinD, refIsValid);
      const safeRayDist = max(safeLinD.sub(surfaceLinD).mul(depthSpan), float(0.0));
      const opticalDepth = mix(
        bedVertDepth,
        min(safeRayDist.mul(0.68), bedVertDepth.mul(1.3).add(0.24)),
        hasOpaqueBehind,
      );
      const sigma = vec3(0.48, 0.09, 0.045).mul(1.48);
      const T = exp(sigma.negate().mul(opticalDepth));
      bodyCol = refractedBed.mul(T).add(uWaterDeep.rgb.mul(vec3(1.0).sub(T)));

      // 岸线泡沫
      const foamNoise = mx_fractal_noise_float(
        vec3(wp.x.mul(6.2).add(uTime.mul(0.2)), wp.z.mul(6.2).sub(uTime.mul(0.16)), uTime.mul(0.18)),
        2,
        2.1,
        0.5,
      )
        .mul(0.5)
        .add(0.5);
      const contactBand = float(1.0).sub(smoothstep(float(0.008), float(0.11), trueDepth));
      const shoreLace = smoothstep(float(0.42), float(0.78), foamNoise.add(contactBand.mul(0.55)))
        .mul(contactBand)
        .mul(0.28);
      bodyCol = bodyCol.add(uSnowTint.rgb.mul(shoreLace));
    } else {
      const T = exp(vec3(0.48, 0.09, 0.045).mul(1.48).negate().mul(bedVertDepth));
      bodyCol = uWaterShallow.rgb.mul(T).add(uWaterDeep.rgb.mul(vec3(1.0).sub(T)));
    }

    // 月光高光
    const moonDirW = normalize(vec3(-7.5, 12.6, 7.2));
    const halfMoonW = normalize(moonDirW.add(viewDir));
    const moonNdotH = max(dot(nWater, halfMoonW), float(0));
    const moonSpec = pow(moonNdotH, float(46.0)).mul(0.28).add(pow(moonNdotH, float(260.0)).mul(2.15));

    const skySheen = uWaterTint.mul(mix(float(0.08), float(0.45), fresnel));
    mat.colorNode = mix(bodyCol, skySheen.mul(1.6), fresnel).add(vec3(0.72, 0.94, 1.0).mul(moonSpec));
    mat.opacityNode = mix(float(0.96), float(1.0), fresnel);
    return mat;
  };

  const farWaterGeo = disposables.track(createWorldWaterGeometry());
  const farWaterMat = buildWaterMaterial(false);
  const farWaterMesh = new THREE.Mesh(farWaterGeo, farWaterMat);
  farWaterMesh.renderOrder = 2;
  farWaterMesh.frustumCulled = false;
  scene.add(farWaterMesh);

  const waterNearDisc = new WaterNearDisc(7.5, 30);
  waterNearDisc.mesh.material = buildWaterMaterial(true);
  disposables.add(() => waterNearDisc.dispose());
  scene.add(waterNearDisc.mesh);

  // ===== GPU 雪花（跟随玩家，5 米内满尺寸） =====
  const SNOW_COUNT_MAX = TIER_CONFIG.high.snowCount;
  const SNOW_BOX = 15.0; // 半径
  const SNOW_HEIGHT = 11.0;
  const snowPosBuffer = instancedArray(SNOW_COUNT_MAX, 'vec3');
  const snowSeedBuffer = instancedArray(SNOW_COUNT_MAX, 'vec3');

  const computeSnowInit = Fn(() => {
    const pos = snowPosBuffer.element(instanceIndex);
    const seed = snowSeedBuffer.element(instanceIndex);
    const h1 = hash(instanceIndex);
    const h2 = hash(instanceIndex.add(104729));
    const h3 = hash(instanceIndex.add(224737));
    const h4 = hash(instanceIndex.add(350377));
    const x = uPlayerPos.x.add(h1.sub(0.5).mul(SNOW_BOX * 2));
    const y = h2.mul(SNOW_HEIGHT).add(0.04);
    const z = uPlayerPos.z.add(h3.sub(0.5).mul(SNOW_BOX * 2));
    pos.assign(vec3(x, y, z));
    seed.assign(vec3(h4.mul(6.28318), float(0.52).add(h1.mul(0.82)), float(0.42).add(h2.mul(0.95))));
  })().compute(SNOW_COUNT_MAX);

  const computeSnowUpdate = Fn(() => {
    const pos = snowPosBuffer.element(instanceIndex);
    const seed = snowSeedBuffer.element(instanceIndex);
    const dt = uDt.mul(uSnowSpeed);
    const phase = seed.x;
    const speedMul = seed.y;
    const swirlX = sin(uTime.mul(1.05).add(pos.y.mul(0.78)).add(phase)).mul(0.32);
    const swirlZ = cos(uTime.mul(0.9).add(pos.x.mul(0.65)).add(phase.mul(1.2))).mul(0.32);
    const next = pos.add(
      vec3(uWindVec.x.add(swirlX), float(-0.74), uWindVec.z.add(swirlZ)).mul(speedMul).mul(dt),
    );
    // 环绕玩家包裹
    const relX = next.x.sub(uPlayerPos.x);
    const relZ = next.z.sub(uPlayerPos.z);
    const wrappedRelX = relX.add(SNOW_BOX).mod(SNOW_BOX * 2).add(SNOW_BOX * 2).mod(SNOW_BOX * 2).sub(SNOW_BOX);
    const wrappedRelZ = relZ.add(SNOW_BOX).mod(SNOW_BOX * 2).add(SNOW_BOX * 2).mod(SNOW_BOX * 2).sub(SNOW_BOX);
    const wrappedY = next.y.mod(SNOW_HEIGHT).add(SNOW_HEIGHT).mod(SNOW_HEIGHT);
    pos.assign(vec3(wrappedRelX.add(uPlayerPos.x), wrappedY, wrappedRelZ.add(uPlayerPos.z)));
  })().compute(SNOW_COUNT_MAX);

  const snowMat = disposables.track(
    new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false }),
  );
  {
    const p = snowPosBuffer.element(instanceIndex);
    const s = snowSeedBuffer.element(instanceIndex);
    const radial = length(uv().sub(0.5)).mul(2);
    const disc = pow(smoothstep(float(1.0), float(0.18), radial), float(1.12));
    const camDist = length(cameraPosition.sub(p));
    const camNearFade = smoothstep(float(2.2), float(5.4), camDist);
    const flakeVis = smoothstep(float(0.06), float(0.32), hash(instanceIndex.add(9187)));
    // 5 米高性能圈：圈内满尺寸，圈外缩小变淡
    const playerDist = length(p.sub(uPlayerPos).xz);
    const hiMask = smoothstep(float(HIGH_RADIUS + 4.0), float(HIGH_RADIUS), playerDist);
    const sizeScale = mix(float(0.42), float(1.0), hiMask);
    const alphaScale = mix(float(0.5), float(1.0), hiMask);

    snowMat.positionNode = p;
    snowMat.scaleNode = s.z.mul(0.038).mul(sizeScale);
    snowMat.colorNode = uSnowTint.rgb.mul(1.12);
    snowMat.opacityNode = disc.mul(camNearFade).mul(flakeVis).mul(alphaScale);
  }

  const snowSprites = new THREE.Sprite(snowMat);
  snowSprites.count = tierCfg.snowCount;
  snowSprites.frustumCulled = false;
  snowSprites.renderOrder = 12;
  scene.add(snowSprites);

  await renderer.computeAsync(computeSnowInit).catch(() => {
    renderer.compute(computeSnowInit);
  });

  // ===== 岸边松林（散布 ~46 棵） =====
  const treeSpecs: SpruceTreeSpec[] = [];
  {
    let attempts = 0;
    while (treeSpecs.length < 46 && attempts < 900) {
      attempts++;
      const x = (hash3JS(attempts, 1) - 0.5) * 2 * (WORLD_HALF_X - 6);
      const z = (hash3JS(attempts, 2) - 0.5) * 2 * (WORLD_HALF_Z - 6);
      const h = sampleTerrainHeight(x, z);
      if (h < 0.7 || h > 7.5) continue;
      // 避开建筑整平点
      let nearFlat = false;
      for (const f of FLAT_SPOTS) {
        if (Math.hypot(x - f.x, z - f.z) < f.r + 3) nearFlat = true;
      }
      if (nearFlat) continue;
      // 最小间距
      let tooClose = false;
      for (const t of treeSpecs) {
        if (Math.hypot(x - t.x, z - t.z) < 6.5) tooClose = true;
      }
      if (tooClose) continue;
      const sizeR = hash3JS(attempts, 7);
      treeSpecs.push({
        x,
        z,
        height: 3.4 + sizeR * 4.6,
        baseRadius: 1.1 + sizeR * 1.3,
        tiers: 5,
        seed: attempts,
      });
    }
  }
  const forest = buildSnowLadenSpruceForest(treeSpecs, barkMat, spruceEvergreenMat, snowPillowMat, disposables);
  scene.add(forest.group);

  // ===== 临江小屋 + 码头 + 石灯笼 + 竹丛 + 芦苇 =====
  const cottage = buildRiversideSnowCottage(
    {
      timberMat,
      darkTrimMat: darkTrimWoodMat,
      stoneMat,
      clayTileMat,
      windowGlowMat,
      lanternPaperMat,
      barkMat,
      splitWoodMat,
      ironMat: forgedIronMat,
      snowMat: snowPillowMat,
      icicleMat,
    },
    disposables,
  );
  cottage.group.position.set(FLAT_SPOTS[0]!.x, FLAT_SPOTS[0]!.h, FLAT_SPOTS[0]!.z);
  cottage.group.rotation.y = Math.PI; // 面向河道
  scene.add(cottage.group);

  const jetty = buildWeatheredTimberJetty(
    [FLAT_SPOTS[1]!.x, FLAT_SPOTS[1]!.h, FLAT_SPOTS[1]!.z],
    Math.PI,
    {
      plankMat: pierTimberMat,
      pilingMat: darkTrimWoodMat,
      ironMat: forgedIronMat,
      ropeMat: ropeHempMat,
      snowCapMat: snowPillowMat,
      icicleMat,
    },
    disposables,
  );
  scene.add(jetty.group);

  const lantern = buildCarvedStoneLantern(graniteMat, snowPillowMat, emberGlowMat, disposables);
  lantern.group.position.set(FLAT_SPOTS[1]!.x + 2.2, FLAT_SPOTS[1]!.h, FLAT_SPOTS[1]!.z - 1.2);
  scene.add(lantern.group);

  const bambooSpecs = [0, 1, 2, 3, 4, 5].map((i) => ({
    pos: [FLAT_SPOTS[0]!.x + 6 + (i % 3) * 1.4, FLAT_SPOTS[0]!.h, FLAT_SPOTS[0]!.z + 3 + Math.floor(i / 3) * 1.6] as [number, number, number],
    height: 3.2 + hash3JS(i, 11) * 2.2,
    radius: 0.5,
    leanX: (hash3JS(i, 12) - 0.5) * 0.3,
    leanZ: (hash3JS(i, 13) - 0.5) * 0.3,
    seed: i,
  }));
  scene.add(buildAccentBambooCluster(bambooSpecs, culmMat, bambooNodeMat, sedgeBladeMat, disposables));

  const sedgeClusters: { pos: [number, number, number]; count: number; scale: number; seed: number }[] = [];
  for (let i = 0; i < 26; i++) {
    const x = (hash3JS(i, 21) - 0.5) * 2 * (WORLD_HALF_X - 8);
    const w = riverHalfWidth(x);
    const side = hash3JS(i, 22) > 0.5 ? 1 : -1;
    const z = riverCenterZ(x) + side * (w - 1.2 - hash3JS(i, 23) * 2.2);
    if (sampleTerrainHeight(x, z) > -0.4 || sampleTerrainHeight(x, z) < -1.4) continue;
    sedgeClusters.push({ pos: [x, -0.05, z], count: 8, scale: 0.8 + hash3JS(i, 24) * 0.7, seed: i });
  }
  scene.add(buildShorelineSedgeTufts(sedgeClusters, sedgeBladeMat, disposables));

  const dockProps = buildDocksideProps(
    { timberMat: pierTimberMat, ironMat: forgedIronMat, bambooMat: culmMat, snowMat: snowPillowMat },
    disposables,
  );
  dockProps.position.set(FLAT_SPOTS[1]!.x - 1.8, FLAT_SPOTS[1]!.h, FLAT_SPOTS[1]!.z + 0.8);
  scene.add(dockProps);

  // ===== 玩家乌篷船 + 熊猫钓客 =====
  const boat = buildHeroBoatAndAngler(
    {
      cedarWood: cedarWoodMat,
      darkTrimWood: darkTrimWoodMat,
      forgedIron: forgedIronMat,
      antiqueBrass: antiqueBrassMat,
      bambooAwning: bambooAwningMat,
      indigoCurtain: indigoCurtainMat,
      strawCloak: strawCloakMat,
      bambooHat: bambooHatMat,
      bambooRod: bambooRodMat,
      lanternPaper: lanternPaperMat,
      ropeHemp: ropeHempMat,
      celadonCeramic: celadonCeramicMat,
      lacquerTray: lacquerTrayMat,
      clayBrazier: clayBrazierMat,
      emberGlow: emberGlowMat,
      crimsonSilk: crimsonSilkMat,
      snowPillow: snowPillowMat,
    },
    disposables,
  );
  scene.add(boat.boatGroup);
  const boatLanternLight = boat.lanternLight;
  boatLanternLight.distance = 14;

  // 鱼线（细圆柱，运行时两点定向）
  const lineGeo = disposables.track(new THREE.CylinderGeometry(0.0035, 0.0035, 1, 5, 1, true));
  const lineMesh = new THREE.Mesh(lineGeo, stdMat({ color: '#e8eef4', roughness: 0.4, transparent: true, opacity: 0.75 }));
  lineMesh.visible = false;
  scene.add(lineMesh);

  // ===== 鱼群 =====
  const fishBodyMat = stdMat({ color: '#c8863c', roughness: 0.32, metalness: 0.25 });
  const fishFinMat = stdMat({ color: '#d8a05a', roughness: 0.4, transparent: true, opacity: 0.7, side: THREE.DoubleSide });
  const fishes: FishAgent[] = [];
  for (let i = 0; i < 12; i++) {
    const rig = buildSwimmingRiverFish(fishBodyMat, fishFinMat, disposables);
    const scale = 0.8 + hash3JS(i, 31) * 0.9;
    rig.root.scale.setScalar(scale);
    scene.add(rig.root);
    fishes.push({
      rig,
      x: (hash3JS(i, 32) - 0.5) * 80,
      z: riverCenterZ((hash3JS(i, 32) - 0.5) * 80) + (hash3JS(i, 33) - 0.5) * 8,
      heading: hash3JS(i, 34) * Math.PI * 2,
      speed: 0.5 + hash3JS(i, 35) * 0.8,
      phase: hash3JS(i, 36) * Math.PI * 2,
      school: i % 4,
      scale,
    });
  }

  // ===== 钓点视觉 =====
  const hotspotVisuals: HotspotVisual[] = [];
  const ringGeo = disposables.track(new THREE.RingGeometry(0.9, 1.0, 40));
  const tierColors = ['#7fd8c8', '#ffd47a', '#c88fff'];

  const spawnHotspot = (tier: 0 | 1 | 2): Hotspot => {
    const usedIds = new Set(hotspotVisuals.filter((v) => v.active).map((v) => v.spot.id));
    const candidates = HOTSPOT_SPOTS.map((s, i) => ({ s, i })).filter(
      ({ s, i }) => s.tier === tier && !usedIds.has(i),
    );
    const pick = candidates.length > 0 ? candidates[Math.floor(Math.random() * candidates.length)] : null;
    const idx = pick ? pick.i : Math.floor(Math.random() * HOTSPOT_SPOTS.length);
    const def = HOTSPOT_SPOTS[idx]!;
    return { id: idx, x: def.x, z: def.z, tier: def.tier, fishLeft: 3 + def.tier };
  };

  const activateHotspot = (spot: Hotspot) => {
    let hv = hotspotVisuals.find((v) => v.spot.id === spot.id);
    if (!hv) {
      const group = new THREE.Group();
      group.position.set(spot.x, WATER_Y + 0.02, spot.z);
      const rings: THREE.Mesh[] = [];
      const ringOpacity: { value: number }[] = [];
      for (let r = 0; r < 2; r++) {
        const opacityU = uniform(0.0);
        const mat = disposables.track(
          new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
        );
        mat.opacityNode = opacityU;
        const mesh = new THREE.Mesh(ringGeo, mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.renderOrder = 4;
        group.add(mesh);
        rings.push(mesh);
        ringOpacity.push(opacityU);
      }
      scene.add(group);
      hv = { spot, group, rings, ringOpacity, jumpTimer: 2 + Math.random() * 4, active: true };
      hotspotVisuals.push(hv);
    }
    hv.spot = spot;
    hv.active = true;
    hv.group.visible = true;
    const col = new THREE.Color(tierColors[spot.tier]);
    for (const ring of hv.rings) {
      (ring.material as THREE.MeshBasicNodeMaterial).colorNode = vec3(col.r, col.g, col.b);
    }
  };

  const deactivateHotspot = (spot: Hotspot) => {
    const hv = hotspotVisuals.find((v) => v.spot.id === spot.id);
    if (hv) {
      hv.active = false;
      hv.group.visible = false;
    }
  };

  // ===== 游戏状态 =====
  const persist = loadPersist();
  const game: GameState = createInitialState(persist);
  let muted = false;

  const syncHud = () => {
    hudStore.set({
      phase: game.phase,
      day: game.day,
      timeLeft: game.timeLeft,
      score: game.score,
      coins: game.coins,
      bestScore: game.bestScore,
      collection: { ...game.collection },
      dayCatches: [...game.dayCatches],
      upgrades: { ...game.upgrades },
      nearHotspot: !!game.hotspot && game.phase === 'row' && Math.hypot(boatPos.x - game.hotspot.x, boatPos.z - game.hotspot.z) < 8.5,
      hotspotTier: game.hotspot?.tier ?? null,
    });
  };

  // 初始钓点
  for (const tier of [0, 1, 2] as const) {
    activateHotspot(spawnHotspot(tier));
  }

  // ===== 音效 =====
  const soundscape = new SoundscapeController();
  soundscape.addAmbientLayer('winter-wind', 'winterWind', { gain: 0.24, pan: -0.2 });
  soundscape.addAmbientLayer('river-lap', 'riverLap', { gain: 0.3, pan: 0.22 });
  soundscape.addAmbientLayer('hearth-crackle', 'fireCrackle', { gain: 0.16, pan: -0.3 });
  disposables.add(() => soundscape.dispose());

  // ===== 输入（键盘 + 画布拖拽转相机） =====
  const keys = new Set<string>();
  const onKeyDown = (e: KeyboardEvent) => {
    keys.add(e.code);
    if (e.code === 'Space') {
      e.preventDefault();
      if (game.phase === 'bite') hookSet(game);
      else if (game.phase === 'row' && game.hotspot) startCharge(game);
    }
    if (e.code === 'KeyR' && game.phase === 'waiting') reelInState(game);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
    if (e.code === 'Space' && game.phase === 'charging') {
      releaseCastState(game, Math.min(1, game.castCharge), Math.random);
      rodAnim.state = 'cast';
      rodAnim.t = 0;
    }
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  disposables.add(() => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  });

  let camYaw = 0.6;
  let camPitch = 0.42;
  let dragPointerId: number | null = null;
  let dragLastX = 0;
  let dragLastY = 0;
  const onPointerDown = (e: PointerEvent) => {
    if (dragPointerId !== null) return;
    dragPointerId = e.pointerId;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
  };
  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerId !== dragPointerId) return;
    camYaw -= (e.clientX - dragLastX) * 0.0052;
    camPitch = clampNum(camPitch + (e.clientY - dragLastY) * 0.003, 0.12, 1.05);
    dragLastX = e.clientX;
    dragLastY = e.clientY;
  };
  const onPointerUp = (e: PointerEvent) => {
    if (e.pointerId === dragPointerId) dragPointerId = null;
  };
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  disposables.add(() => {
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
  });

  // ===== 船物理状态 =====
  const boatPos = new THREE.Vector3(0, 0, riverCenterZ(0));
  let boatYaw = Math.PI * 0.5;
  let boatSpeed = 0;
  let bobberWorld = new THREE.Vector3();
  let bobberFlying = false;
  let bobberFlyT = 0;
  let bobberFrom = new THREE.Vector3();
  let bobberTo = new THREE.Vector3();
  const rodAnim = { state: 'idle' as 'idle' | 'charge' | 'cast' | 'hook', t: 0 };

  // ===== HUD 命令 =====
  commandRef.current = {
    pressCast: () => {
      if (startCharge(game)) {
        rodAnim.state = 'charge';
        rodAnim.t = 0;
      }
    },
    releaseCast: () => {
      if (game.phase !== 'charging') return;
      // 抛向钓点方向（蓄力决定距离误差）
      const hs = game.hotspot;
      if (!hs) return;
      releaseCastState(game, Math.min(1, game.castCharge), Math.random);
      const err = (1 - Math.min(1, game.castCharge)) * 3.2;
      const ang = Math.random() * Math.PI * 2;
      bobberTo.set(hs.x + Math.cos(ang) * err, WATER_Y, hs.z + Math.sin(ang) * err);
      bobberFrom.copy(bobberWorld);
      bobberFlying = true;
      bobberFlyT = 0;
      rodAnim.state = 'cast';
      rodAnim.t = 0;
      soundscape.playEffect('waterPlop', { gain: 0.3, pitch: 1.0, pan: 0.1 });
      spawnRipple(bobberTo.x, bobberTo.z, 1.2);
    },
    hook: () => {
      if (hookSet(game)) {
        rodAnim.state = 'hook';
        rodAnim.t = 0;
        soundscape.playEffect('woodenCreak', { gain: 0.3, pitch: 1.15, pan: 0 });
      }
    },
    reelIn: () => {
      if (reelInState(game)) {
        bobberFlying = false;
        lineMesh.visible = false;
        rodAnim.state = 'idle';
      }
    },
    startDay: () => {
      hudStore.set({ screen: 'playing' });
      syncHud();
    },
    nextDay: () => {
      nextDayState(game);
      // 补充钓点
      for (const tier of [0, 1, 2] as const) {
        if (!hotspotVisuals.some((v) => v.active && v.spot.tier === tier)) {
          activateHotspot(spawnHotspot(tier));
        }
      }
      hudStore.set({ screen: 'playing' });
      savePersist({ bestScore: game.bestScore, collection: game.collection, coins: game.coins, upgrades: game.upgrades });
      syncHud();
    },
    buyUpgrade: (kind) => {
      const lv = game.upgrades[kind];
      if (lv >= 5) return;
      const cost = upgradeCost(kind, lv);
      if (game.coins < cost) return;
      game.coins -= cost;
      game.upgrades[kind] = lv + 1;
      soundscape.playEffect('shrineChime', { gain: 0.3, pitch: 1.2, pan: 0 });
      savePersist({ bestScore: game.bestScore, collection: game.collection, coins: game.coins, upgrades: game.upgrades });
      syncHud();
    },
    toggleMute: () => {
      muted = !muted;
      soundscape.setMuted(muted);
      hudStore.set({ muted });
    },
    closePanels: () => {
      hudStore.set({ showCollection: false, showUpgrades: false });
    },
  };

  // ===== 渲染管线 =====
  const renderPipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const scenePassColor = scenePass.getTextureNode('output');
  const bloomPass = bloom(scenePassColor, 0.26, 0.42, 1.5);
  renderPipeline.outputNode = scenePassColor.add(bloomPass);

  // ===== 预编译 =====
  void precompileSceneAsync(renderer, scene, camera, disposables).catch(() => undefined);
  viewportControls?.setLoadingProgress(1.0);

  // ===== 主循环 =====
  const camTarget = new THREE.Vector3(boatPos.x, 0.8, boatPos.z);
  const camDesired = new THREE.Vector3();
  let hudSyncTimer = 0;
  let cullTimer = 0;
  let elapsed = 0;

  // 初始相机就位
  camDesired.set(
    boatPos.x - Math.sin(camYaw) * Math.cos(camPitch) * 9.5,
    2.2 + Math.sin(camPitch) * 9.5,
    boatPos.z - Math.cos(camYaw) * Math.cos(camPitch) * 9.5,
  );
  camera.position.copy(camDesired);
  camera.lookAt(camTarget);

  const controller: ThreeWebGPUController = {
    update(dt: number, _elapsed: number) {
      elapsed += dt;
      uTime.value = elapsed;
      uDt.value = dt;
      watchdog.frame(dt);

      const simDt = hudStore.get().screen === 'playing' ? dt : 0;

      // ---- 船操控 ----
      let thrust = 0;
      let turn = 0;
      if (hudStore.get().screen === 'playing') {
        thrust = -inputState.moveY;
        turn = -inputState.moveX;
        if (keys.has('KeyW') || keys.has('ArrowUp')) thrust += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) thrust -= 1;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) turn += 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) turn -= 1;
        thrust = clampNum(thrust, -1, 1);
        turn = clampNum(turn, -1, 1);
      }
      if (game.phase === 'row' || game.phase === 'charging') {
        boatYaw += turn * BOAT_TURN_RATE * dt;
        boatSpeed += thrust * BOAT_ACCEL * dt;
      } else {
        boatSpeed *= Math.max(0, 1 - BOAT_DRAG * 2 * dt);
      }
      boatSpeed -= boatSpeed * BOAT_DRAG * dt;
      boatSpeed = clampNum(boatSpeed, -BOAT_MAX_SPEED * 0.5, BOAT_MAX_SPEED);

      if (boatSpeed !== 0) {
        const nx = boatPos.x + Math.sin(boatYaw) * boatSpeed * dt;
        const nz = boatPos.z + Math.cos(boatYaw) * boatSpeed * dt;
        // 水深约束 + 世界边界
        if (isNavigableWater(nx, nz) && Math.abs(nx) < WORLD_HALF_X - 4 && Math.abs(nz) < WORLD_HALF_Z - 4) {
          boatPos.x = nx;
          boatPos.z = nz;
        } else {
          boatSpeed *= -0.25;
        }
      }

      // 船体姿态（随波摇曳）
      const waveY =
        Math.sin(elapsed * 0.9 + boatPos.x * 0.5) * 0.03 + Math.cos(elapsed * 0.7 + boatPos.z * 0.4) * 0.025;
      boat.boatGroup.position.set(boatPos.x, waveY, boatPos.z);
      boat.boatGroup.rotation.y = boatYaw;
      boat.boatGroup.rotation.x = Math.sin(elapsed * 1.1) * 0.012;
      boat.boatGroup.rotation.z = Math.cos(elapsed * 0.85) * 0.014;

      uBoatCenter.value.set(boatPos.x, boatPos.z);
      uBoatCos.value = Math.cos(boatYaw);
      uBoatSin.value = Math.sin(boatYaw);
      uPlayerPos.value.set(boatPos.x, 0, boatPos.z);

      // ---- 鱼线与浮漂 ----
      const rodTipWorld = boat.rodTipInPivot.clone();
      boat.rodPivot.localToWorld(rodTipWorld);
      if (bobberFlying) {
        bobberFlyT += dt * 1.6;
        if (bobberFlyT >= 1) {
          bobberFlying = false;
          bobberWorld.copy(bobberTo);
        } else {
          bobberWorld.lerpVectors(bobberFrom, bobberTo, bobberFlyT);
          bobberWorld.y = WATER_Y + Math.sin(bobberFlyT * Math.PI) * 1.6;
        }
      } else if (game.phase === 'waiting' || game.phase === 'bite') {
        bobberWorld.set(bobberTo.x, WATER_Y, bobberTo.z);
        if (game.phase === 'bite') {
          bobberWorld.y = WATER_Y - 0.06 + Math.sin(elapsed * 26) * 0.045;
        }
      } else {
        bobberWorld.copy(rodTipWorld);
      }
      boat.bobberMesh.position.copy(boat.boatGroup.worldToLocal(bobberWorld.clone()));
      uBobberPos.value.set(bobberWorld.x, bobberWorld.z);
      uBobberActive.value = game.phase === 'waiting' || game.phase === 'bite' ? 1.0 : 0.0;

      const lineActive = game.phase === 'waiting' || game.phase === 'bite' || game.phase === 'reeling';
      lineMesh.visible = lineActive;
      if (lineActive) {
        const mid = rodTipWorld.clone().add(bobberWorld).multiplyScalar(0.5);
        const dir = bobberWorld.clone().sub(rodTipWorld);
        const len = dir.length();
        lineMesh.position.copy(mid);
        lineMesh.scale.set(1, Math.max(len, 0.01), 1);
        lineMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      }

      // ---- 鱼竿动画 ----
      rodAnim.t += dt;
      if (rodAnim.state === 'charge') {
        boat.rodPivot.rotation.x = -0.55 * Math.min(1, rodAnim.t * 1.8);
      } else if (rodAnim.state === 'cast') {
        const t = Math.min(1, rodAnim.t * 3.2);
        boat.rodPivot.rotation.x = -0.55 + t * 1.35;
        if (t >= 1) rodAnim.state = 'idle';
      } else if (rodAnim.state === 'hook') {
        const t = Math.min(1, rodAnim.t * 2.4);
        boat.rodPivot.rotation.x = 0.8 - t * 1.1 + Math.sin(rodAnim.t * 30) * 0.05 * (1 - t);
        if (t >= 1) rodAnim.state = 'idle';
      } else if (game.phase === 'bite') {
        boat.rodPivot.rotation.x = 0.12 + Math.sin(elapsed * 24) * 0.06;
      } else {
        boat.rodPivot.rotation.x += (0.12 - boat.rodPivot.rotation.x) * Math.min(1, dt * 6);
      }

      // ---- 游戏状态推进 ----
      if (simDt > 0) {
        // 钓点接近检测
        if (game.phase === 'row') {
          if (!game.hotspot) {
            let best: Hotspot | null = null;
            let bestD = 9.0;
            for (const hv of hotspotVisuals) {
              if (!hv.active) continue;
              const d = Math.hypot(boatPos.x - hv.spot.x, boatPos.z - hv.spot.z);
              if (d < bestD) {
                bestD = d;
                best = hv.spot;
              }
            }
            game.hotspot = best;
          }
        } else if (game.phase === 'charging') {
          game.castCharge = Math.min(1, game.castCharge + dt * 1.4);
        }
        const ev = tickState(game, dt, Math.random);
        if (ev.bite) {
          soundscape.playEffect('waterPlop', { gain: 0.42, pitch: 1.35, pan: 0 });
          spawnRipple(bobberWorld.x, bobberWorld.z, 1.6);
        }
        if (ev.missed) {
          hudStore.set({ toast: '鱼儿溜走了…' });
        }
        if (ev.caught) {
          soundscape.playEffect('shrineChime', { gain: 0.36, pitch: 1.0, pan: 0 });
          spawnRipple(bobberWorld.x, bobberWorld.z, 2.0);
          hudStore.set({ toast: `钓到了 ${ev.caught.name}！+${ev.caught.score}分` });
        }
        if (ev.hotspotDepleted) {
          deactivateHotspot(ev.hotspotDepleted);
          const tiersLeft = new Set(hotspotVisuals.filter((v) => v.active).map((v) => v.spot.tier));
          for (const tier of [0, 1, 2] as const) {
            if (!tiersLeft.has(tier)) activateHotspot(spawnHotspot(tier));
          }
          if (game.phase !== 'row') reelInState(game);
        }
        if (ev.dayEnd) {
          hudStore.set({ screen: 'settlement' });
          savePersist({ bestScore: game.bestScore, collection: game.collection, coins: game.coins, upgrades: game.upgrades });
        }
      }

      // ---- 鱼群 AI ----
      for (const f of fishes) {
        f.phase += dt * (2.2 + f.speed);
        // 逃离船
        const dx = f.x - boatPos.x;
        const dz = f.z - boatPos.z;
        const distBoat = Math.hypot(dx, dz);
        if (distBoat < 5.5) {
          const flee = Math.atan2(dx, dz);
          let diff = flee - f.heading;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          f.heading += diff * Math.min(1, dt * 4);
          f.speed = Math.min(2.2, f.speed + dt * 2.5);
        } else {
          f.speed += (0.5 + f.scale * 0.3 - f.speed) * dt * 0.5;
          f.heading += Math.sin(elapsed * 0.4 + f.phase * 0.13) * dt * 0.7;
        }
        const nx = f.x + Math.sin(f.heading) * f.speed * dt;
        const nz = f.z + Math.cos(f.heading) * f.speed * dt;
        if (sampleTerrainHeight(nx, nz) < -0.5 && Math.abs(nx) < WORLD_HALF_X - 5 && Math.abs(nz) < WORLD_HALF_Z - 5) {
          f.x = nx;
          f.z = nz;
        } else {
          f.heading += 1.7;
        }
        f.rig.root.position.set(f.x, -0.06 + Math.sin(f.phase * 0.5) * 0.02, f.z);
        f.rig.root.rotation.y = f.heading + Math.PI;
        f.rig.midPivot.rotation.y = Math.sin(f.phase) * 0.3;
        f.rig.tailPivot.rotation.y = Math.sin(f.phase * 1.4) * 0.42;
        f.rig.root.visible = distBoat < 42;
      }

      // ---- 钓点涟漪圈 ----
      for (const hv of hotspotVisuals) {
        if (!hv.active) continue;
        for (let r = 0; r < hv.rings.length; r++) {
          const t = (elapsed * 0.5 + r * 0.5) % 1;
          const scale = 0.6 + t * 3.4;
          hv.rings[r]!.scale.setScalar(scale);
          hv.ringOpacity[r]!.value = (1 - t) * 0.4;
        }
        hv.jumpTimer -= dt;
        if (hv.jumpTimer <= 0) {
          hv.jumpTimer = 3 + Math.random() * 6;
          if (Math.hypot(boatPos.x - hv.spot.x, boatPos.z - hv.spot.z) < 40) {
            soundscape.playEffect('waterPlop', { gain: 0.22, pitch: 0.9, pan: 0 });
            spawnRipple(hv.spot.x, hv.spot.z, 1.4);
          }
        }
      }

      // ---- 地形补丁 / 近景水面跟随 ----
      terrainPatch.update(boatPos.x, boatPos.z);
      waterNearDisc.update(boatPos.x, boatPos.z);

      // ---- 相机跟随 ----
      const camDist = 9.5;
      camDesired.set(
        boatPos.x - Math.sin(camYaw) * Math.cos(camPitch) * camDist,
        boatPos.y + 2.2 + Math.sin(camPitch) * camDist,
        boatPos.z - Math.cos(camYaw) * Math.cos(camPitch) * camDist,
      );
      camera.position.lerp(camDesired, Math.min(1, dt * 4.5));
      camTarget.lerp(new THREE.Vector3(boatPos.x, 0.8, boatPos.z), Math.min(1, dt * 6));
      camera.lookAt(camTarget);

      // ---- 阴影相机跟随玩家 ----
      keyLight.target.position.set(boatPos.x, 0, boatPos.z);
      keyLight.position.set(boatPos.x - 7.5, 12.6, boatPos.z + 7.2);

      // ---- 雪花更新 ----
      if (simDt >= 0) {
        renderer.compute(computeSnowUpdate);
      }

      // ---- 远景裁剪（每 0.5s） ----
      cullTimer += dt;
      if (cullTimer > 0.5) {
        cullTimer = 0;
        for (const tree of forest.trees) {
          tree.pivot.visible = Math.hypot(tree.origin.x - boatPos.x, tree.origin.z - boatPos.z) < 88;
        }
      }

      // ---- HUD 同步（每 0.12s） ----
      hudSyncTimer += dt;
      if (hudSyncTimer > 0.12) {
        hudSyncTimer = 0;
        syncHud();
        if (hudStore.get().perf || watchdog.locked === false) {
          hudStore.set({
            perf: { fps: watchdog.currentFps(), tier: watchdog.tier, snow: tierCfg.snowCount, locked: watchdog.locked },
          });
        }
      }

      setTelemetryExtra({
        entities: tierCfg.snowCount,
        entityLabel: `tier:${watchdog.tier} · day${game.day}`,
      });
    },
    render() {
      renderPipeline.render();
    },
    dispose() {
      renderPipeline.dispose();
      commandRef.current = null;
    },
  };

  applyTier(watchdog.tier);
  syncHud();

  return { controller };
}

// ===== 局部工具 =====

function hash3JS(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
