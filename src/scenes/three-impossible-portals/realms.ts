import type { DisposableBag } from '@engine/core/disposable';
import type { PBRTextureSet } from '@engine/three/assetLoader';
import {
  createVolumetricLightShafts,
  type VolumetricLightShaftHandle,
} from '@engine/three/atmosphere';
import { proceduralBumpNormal } from '@engine/three/proceduralBump';
import {
  abs,
  attribute,
  cameraPosition,
  clamp,
  dot,
  exp,
  float,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  pow,
  reflector,
  screenUV,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { buildJapanesePoliceCar } from './policeCarBuilder';
import {
  createBambooLeafClusterTexture,
  createFernFrondTexture,
  createIzakayaLanternTexture,
  createKyotoSkyTexture,
  createMapleLeafTexture,
  createMossyStonePBR,
  createShrinePlaqueTexture,
  createTokyoBillboardTexture,
  createTokyoCrosswalkRoadPBR,
  createTokyoSkylineTexture,
  createVendingMachineTexture,
  createVermilionLacquerPBR,
} from './textures';
import {
  type ArticulatedBuildingSpec,
  batchStaticTokyoMeshes,
  buildTokyoArticulatedBuilding,
  buildTokyoProjectingSign,
  buildTokyoSkylineTower,
  createTokyoArchitectureKit,
  type ProjectingNeonSignSpec,
  type SkylineTowerSpec,
} from './tokyoBuildings';

export type HeroMeshId =
  | 'station_bench'
  | 'vintage_suitcase'
  | 'wet_floor_sign'
  | 'station_clock'
  | 'canopy_lamp'
  | 'alley_crate'
  | 'tokyo_street_lamp'
  | 'postbox_showa'
  | 'torii_vermilion'
  | 'torii_dark'
  | 'kyoto_lantern_stone'
  | 'kyoto_stone_step'
  | 'tokyo_vending'
  | 'izakaya_lantern'
  | 'umbrella_handle'
  | 'umbrella_canopy'
  | 'kyoto_maple_trunk'
  | 'kyoto_maple_leaves'
  | 'kyoto_bamboo_stalks'
  | 'kyoto_bamboo_leaves';

export interface PortalRealmHandle {
  scene: THREE.Scene;
  returnPortalMesh: THREE.Mesh;
  returnFrameGroup: THREE.Group;
  exitMarker: THREE.Object3D;
  insideCameraPos: [number, number, number];
  insideCameraTarget: [number, number, number];
  setGodRaysVisible: (visible: boolean) => void;
  update: (simTime: number) => void;
}

export type HeroGeometryMap = Record<HeroMeshId, THREE.BufferGeometry>;
export type TrackDisposable = <T extends { dispose: () => void }>(item: T) => T;

function addReturnDoorwayFrame(
  scene: THREE.Scene,
  portalW: number,
  portalH: number,
  coveHex: string,
  track: TrackDisposable,
): THREE.Group {
  const frameGroup = new THREE.Group();

  const bronzeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#2d2824',
      roughness: 0.34,
      metalness: 0.86,
    }),
  );
  const trimBrassMat = track(
    new THREE.MeshStandardMaterial({
      color: '#8e7450',
      roughness: 0.28,
      metalness: 0.9,
    }),
  );
  const coveMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: coveHex,
      emissiveIntensity: 2.0,
      roughness: 0.2,
      metalness: 0.0,
    }),
  );

  const postW = 0.22;
  const depth = 0.24;
  const outerW = portalW + postW * 2;
  const topH = 0.28;

  const postGeo = track(new THREE.BoxGeometry(postW, portalH + topH, depth));
  const lintelGeo = track(new THREE.BoxGeometry(outerW + 0.16, topH, depth + 0.08));
  const corniceGeo = track(new THREE.BoxGeometry(outerW + 0.34, 0.09, depth + 0.18));
  const sillGeo = track(new THREE.BoxGeometry(outerW + 0.14, 0.07, depth + 0.14));
  const coveVGeo = track(new THREE.BoxGeometry(0.022, portalH - 0.04, 0.022));
  const coveHGeo = track(new THREE.BoxGeometry(portalW - 0.04, 0.022, 0.022));

  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, bronzeMat);
    post.position.set(side * (portalW * 0.5 + postW * 0.5), (portalH + topH) * 0.5, 0);
    post.castShadow = true;
    post.receiveShadow = true;
    frameGroup.add(post);

    const coveV = new THREE.Mesh(coveVGeo, coveMat);
    coveV.position.set(side * (portalW * 0.5 + 0.015), portalH * 0.5, -depth * 0.45);
    frameGroup.add(coveV);
  }

  const lintel = new THREE.Mesh(lintelGeo, bronzeMat);
  lintel.position.set(0, portalH + topH * 0.5, 0);
  lintel.castShadow = true;
  lintel.receiveShadow = true;
  frameGroup.add(lintel);

  const cornice = new THREE.Mesh(corniceGeo, trimBrassMat);
  cornice.position.set(0, portalH + topH + 0.045, 0);
  cornice.castShadow = true;
  frameGroup.add(cornice);

  const sill = new THREE.Mesh(sillGeo, trimBrassMat);
  sill.position.set(0, 0.035, 0);
  sill.receiveShadow = true;
  frameGroup.add(sill);

  const coveH = new THREE.Mesh(coveHGeo, coveMat);
  coveH.position.set(0, portalH - 0.015, -depth * 0.45);
  frameGroup.add(coveH);

  scene.add(frameGroup);
  return frameGroup;
}

/** Helper to build a detailed parked Japanese mamachari city bicycle for Tokyo sidewalks */
function buildJapaneseBicycle(
  frameMat: THREE.Material,
  tireMat: THREE.Material,
  chromeMat: THREE.Material,
  darkMat: THREE.Material,
  track: TrackDisposable,
): THREE.Group {
  const g = new THREE.Group();
  const wheelGeo = track(new THREE.TorusGeometry(0.32, 0.026, 12, 28));
  const rimGeo = track(new THREE.TorusGeometry(0.285, 0.012, 10, 28));
  const hubGeo = track(new THREE.CylinderGeometry(0.024, 0.024, 0.09, 12));
  hubGeo.rotateX(Math.PI / 2);
  const spokeGeo = track(new THREE.CylinderGeometry(0.003, 0.003, 0.56, 6));

  for (const wx of [-0.52, 0.52]) {
    const wg = new THREE.Group();
    wg.position.set(wx, 0.34, 0);
    wg.add(new THREE.Mesh(wheelGeo, tireMat));
    wg.add(new THREE.Mesh(rimGeo, chromeMat));
    wg.add(new THREE.Mesh(hubGeo, chromeMat));
    for (let si = 0; si < 6; si++) {
      const sp = new THREE.Mesh(spokeGeo, chromeMat);
      sp.rotation.z = (si / 6) * Math.PI;
      wg.add(sp);
    }
    g.add(wg);
  }

  // Tubular steel step-through frame
  const addTube = (p1: THREE.Vector3, p2: THREE.Vector3, r: number, mat: THREE.Material) => {
    const dir = p2.clone().sub(p1);
    const len = dir.length();
    const m = new THREE.Mesh(track(new THREE.CylinderGeometry(r, r, len, 10)), mat);
    m.position.copy(p1).add(p2).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    g.add(m);
  };
  const bb = new THREE.Vector3(-0.06, 0.31, 0);
  const seatTop = new THREE.Vector3(-0.18, 0.78, 0);
  const headBot = new THREE.Vector3(0.36, 0.62, 0);
  const headTop = new THREE.Vector3(0.32, 0.94, 0);
  const rearHub = new THREE.Vector3(-0.52, 0.34, 0);
  const frontHub = new THREE.Vector3(0.52, 0.34, 0);

  addTube(bb, seatTop, 0.017, frameMat);
  addTube(bb, headBot, 0.017, frameMat);
  addTube(seatTop, rearHub, 0.013, frameMat);
  addTube(bb, rearHub, 0.013, frameMat);
  addTube(headBot, headTop, 0.018, frameMat);
  addTube(headBot, frontHub, 0.014, frameMat);

  // Curved handlebars & grips
  const barCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.24, 0.96, -0.24),
    new THREE.Vector3(0.32, 0.95, -0.1),
    new THREE.Vector3(0.32, 0.95, 0.1),
    new THREE.Vector3(0.24, 0.96, 0.24),
  ]);
  g.add(new THREE.Mesh(track(new THREE.TubeGeometry(barCurve, 18, 0.012, 8, false)), chromeMat));

  // Saddle & front wire shopping basket
  const saddle = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.055, 0.15)), darkMat);
  saddle.position.set(-0.2, 0.84, 0);
  g.add(saddle);

  const basket = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.22, 0.3)), chromeMat);
  basket.position.set(0.46, 0.78, 0);
  g.add(basket);
  const basketIn = new THREE.Mesh(track(new THREE.BoxGeometry(0.21, 0.2, 0.27)), darkMat);
  basketIn.position.set(0.46, 0.8, 0);
  g.add(basketIn);

  return g;
}

/**
 * ============================================================================
 * FRONT REALM: PHOTOREALISTIC RAIN-SLICKED MIDNIGHT TOKYO (SHIBUYA / SHINJUKU)
 * ============================================================================
 * - Extends street behind z = +2.2 so eye-level horizon-leveled portal pitch has ZERO sill gap!
 * - World-space TSL wet reflective neon asphalt + puddles + manholes + storm drains
 * - Rich multi-story 3D buildings with recessed windows, AC outdoor units, rain pipes,
 *   utility poles + transformers + sagging overhead power wires, swaying noren shop curtains,
 *   detailed vending machines with 3D cans, parked Japanese bicycle, beer crates with bottles,
 *   steady crisp green traffic gantry with dark hoods, 3D distant skyscrapers (ZERO flat black dots!),
 *   balanced non-blown-out Shibuya LED display, and falling neon-lit raindrops!
 */
export function buildTokyoRealm(
  heroGeos: HeroGeometryMap,
  portalW: number,
  portalH: number,
  returnPortalMat: THREE.Material,
  envMap: THREE.Texture,
  track: TrackDisposable,
  disposables: DisposableBag,
): PortalRealmHandle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#040812');
  scene.fog = new THREE.FogExp2('#071022', 0.0165);
  scene.environment = envMap;
  scene.environmentIntensity = 0.28;

  const exitMarker = new THREE.Object3D();
  exitMarker.position.set(0, portalH * 0.5, 0);
  scene.add(exitMarker);

  const returnPortalGeo = track(new THREE.PlaneGeometry(portalW, portalH));
  const returnPortalMesh = new THREE.Mesh(returnPortalGeo, returnPortalMat);
  returnPortalMesh.position.set(0, portalH * 0.5, -0.02);
  returnPortalMesh.rotation.y = Math.PI;
  scene.add(returnPortalMesh);

  const returnFrameGroup = addReturnDoorwayFrame(scene, portalW, portalH, '#48e6ff', track);

  // Shared high-craft Tokyo architectural material & geometry kit
  const archKit = createTokyoArchitectureKit(track);

  // Textures
  const roadPBR = track(createTokyoCrosswalkRoadPBR());
  const billboardTex = track(createTokyoBillboardTexture());
  const vendingTex = track(createVendingMachineTexture());
  const lanternTex = track(createIzakayaLanternTexture());
  const skylineTex = track(createTokyoSkylineTexture());

  const uRealmTime = uniform(0);

  // 1. World-Space TSL Rain-Slicked Reflective Neon Asphalt Street Material
  //    with Authentic Japanese Road Markings (edge curb gutters, center lane line,
  //    single logical T-junction zebra crosswalk `横断歩道` + white stop line `停止線`!)
  const roadMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.16,
    }),
  );
  {
    const wp = positionWorld;
    // Pure asphalt aggregate tiling (ZERO baked crosswalk repetition!)
    const roadUV = vec2(wp.x.mul(0.28), wp.z.mul(0.28));
    const texCol = texture(roadPBR.map, roadUV).rgb;
    const asphaltGrit = mx_fractal_noise_float(
      vec3(wp.x.mul(5.8), wp.z.mul(5.8), float(0.4)),
      3,
      2.1,
      0.55,
    )
      .mul(0.5)
      .add(0.5);
    const puddleNoise = mx_fractal_noise_float(
      vec3(wp.x.mul(0.42).add(1.7), wp.z.mul(0.32).sub(0.9), float(1.3)),
      3,
      2.05,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const wetMask = smoothstep(float(0.38), float(0.66), puddleNoise);
    const ripple = sin(wp.z.mul(4.5).add(uRealmTime.mul(2.4)).add(asphaltGrit.mul(4.0)))
      .mul(0.5)
      .add(0.5);

    // --- Authentic Japanese Approach Street Markings (World-Space TSL) ---
    // (a) Solid white curb-side gutter lines (`車道外側線`) at |x| = 3.44, stopping before corner radii
    const edgeLineX = smoothstep(float(0.085), float(0.055), abs(abs(wp.x).sub(3.44)));
    const edgeLineZ = smoothstep(float(-17.45), float(-17.28), wp.z);
    const edgeGutterMask = edgeLineX.mul(edgeLineZ);

    // (b) Center lane divider (`中央線`) along x = 0 stopping cleanly BEFORE the stop line (`z > -13.10`)
    const centerLineX = smoothstep(float(0.088), float(0.055), abs(wp.x));
    const beforeStopZ = smoothstep(float(-13.18), float(-13.02), wp.z);
    // Solid amber-yellow no-passing line (`追い越し禁止黄線`) approaching intersection (`z ∈ [-13.1, -6.8]`)
    const solidYellowZ = beforeStopZ.mul(smoothstep(float(-6.65), float(-6.95), wp.z));
    const yellowCenterMask = centerLineX.mul(solidYellowZ);
    // Crisp white dashed center line further back (`z > -6.8`)
    const dashFracZ = wp.z.mul(0.24).fract();
    const dashPatternZ = smoothstep(float(0.18), float(0.23), dashFracZ).mul(
      smoothstep(float(0.82), float(0.77), dashFracZ),
    );
    const whiteCenterMask = centerLineX
      .mul(smoothstep(float(-6.95), float(-6.65), wp.z))
      .mul(dashPatternZ);

    // (c) Single logical Japanese Zebra Crosswalk (`横断歩道`) at T-junction mouth (`z ∈ [-17.45, -14.35]`, 3.1m deep!)
    //     Spanning curb-to-curb (`x ∈ [-3.34, +3.34]`), 7 crisp rectangular bars!
    const inZebraZ = smoothstep(float(-17.5), float(-17.4), wp.z).mul(
      smoothstep(float(-14.3), float(-14.4), wp.z),
    );
    const inZebraX = smoothstep(float(3.38), float(3.28), abs(wp.x));
    // Periodic stripes every 0.94m centered at x = 0, ±0.94, ±1.88, ±2.82 (each bar 0.48m wide)
    const stripeCell = abs(wp.x.div(0.94).add(0.5).fract().sub(0.5));
    const zebraBar = smoothstep(float(0.27), float(0.24), stripeCell);
    const zebraMask = inZebraZ.mul(inZebraX).mul(zebraBar);

    // (d) Single logical White Stop Line (`停止線`) on left approach lane (`x ∈ [-3.40, -0.08]`, `z ∈ [-13.68, -13.24]`)
    //     Well ahead of the parked police car (`z = -7.8`) and cleanly before the 3.1m crosswalk!
    const stopZ = smoothstep(float(-13.72), float(-13.64), wp.z).mul(
      smoothstep(float(-13.2), float(-13.28), wp.z),
    );
    const stopX = smoothstep(float(-3.44), float(-3.36), wp.x).mul(
      smoothstep(float(-0.04), float(-0.12), wp.x),
    );
    const stopLineMask = stopZ.mul(stopX);

    // (e) Authentic Japanese Crosswalk-Ahead Diamond (`◇` `横断歩道あり`) in left approach lane (`x = -1.72, z = -11.55`)
    const diaX = abs(wp.x.add(1.72)).div(0.58);
    const diaZ = abs(wp.z.add(11.55)).div(1.18);
    const diaDist = abs(diaX.add(diaZ).sub(1.0));
    const diamondMask = smoothstep(float(0.18), float(0.11), diaDist);

    // Subtle thermoplastic road-paint tire wear & asphalt micro-grain modulation
    const paintWear = mix(float(0.8), float(1.0), asphaltGrit);
    const whitePaintMask = clamp(
      edgeGutterMask.add(whiteCenterMask).add(zebraMask).add(stopLineMask).add(diamondMask),
      float(0),
      float(1),
    ).mul(paintWear);
    const yellowPaintMask = yellowCenterMask.mul(paintWear);

    // Subtle animated neon puddle reflections rippling across the wet Tokyo avenue
    const leftCyanGlow = exp(abs(wp.x.add(2.2)).mul(-0.55))
      .mul(smoothstep(float(-1.0), float(-18.0), wp.z))
      .mul(0.38);
    const rightMagentaGlow = exp(abs(wp.x.sub(2.2)).mul(-0.55))
      .mul(smoothstep(float(-2.0), float(-18.0), wp.z))
      .mul(0.34);
    const warmLanternGlow = exp(abs(abs(wp.x).sub(3.3)).mul(-0.9))
      .mul(smoothstep(float(-1.5), float(-14.0), wp.z))
      .mul(0.32);

    const neonRefl = vec3(0.16, 0.78, 1.0)
      .mul(leftCyanGlow)
      .add(vec3(1.0, 0.24, 0.58).mul(rightMagentaGlow))
      .add(vec3(1.0, 0.48, 0.16).mul(warmLanternGlow))
      .mul(wetMask.mul(0.65).add(0.35))
      .mul(mix(float(0.76), float(1.18), ripple));

    const roadBase = texCol
      .mul(mix(float(0.66), float(0.44), wetMask))
      .mul(mix(float(0.84), float(1.14), asphaltGrit));

    const whitePaintCol = vec3(0.84, 0.87, 0.92).mul(mix(float(0.92), float(0.76), wetMask));
    const yellowPaintCol = vec3(0.92, 0.68, 0.16).mul(mix(float(0.94), float(0.78), wetMask));

    let roadCol = mix(roadBase, whitePaintCol, whitePaintMask.mul(0.94));
    roadCol = mix(roadCol, yellowPaintCol, yellowPaintMask.mul(0.95));

    roadMat.colorNode = roadCol.add(neonRefl.mul(0.38));
    roadMat.roughnessNode = mix(float(0.72), float(0.42), wetMask).add(asphaltGrit.mul(0.08));
    roadMat.normalNode = proceduralBumpNormal(
      asphaltGrit.mul(float(1.0).sub(wetMask.mul(0.75))).add(ripple.mul(wetMask).mul(0.1)),
      0.008,
    );
  }

  // Dedicated wet cross-avenue asphalt material for the wide perpendicular Tokyo T-junction (`丁字路口`)
  const crossRoadMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.16,
    }),
  );
  {
    const wp = positionWorld;
    const asphaltGrit = mx_fractal_noise_float(
      vec3(wp.x.mul(5.8), wp.z.mul(5.8), float(1.7)),
      3,
      2.1,
      0.55,
    )
      .mul(0.5)
      .add(0.5);
    const puddleNoise = mx_fractal_noise_float(
      vec3(wp.x.mul(0.36).add(0.9), wp.z.mul(0.42).sub(1.1), float(2.4)),
      3,
      2.05,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const wetMask = smoothstep(float(0.35), float(0.65), puddleNoise);
    const ripple = sin(wp.x.mul(4.2).add(uRealmTime.mul(2.3)).add(asphaltGrit.mul(4.0)))
      .mul(0.5)
      .add(0.5);

    // Crisp horizontal white dashed lane divider along center of perpendicular cross-avenue (`z = -21.7`)
    // Pausing cleanly through the T-junction box (`|x| > 8.6`) and flanking crosswalks (`|x| ∈ [4.6, 7.6]`)
    const centerLineZ = smoothstep(float(0.095), float(0.055), abs(wp.z.add(21.7)));
    const outsideJunctionX = smoothstep(float(8.5), float(8.8), abs(wp.x));
    const dashX = smoothstep(float(0.38), float(0.44), wp.x.mul(0.24).fract()).mul(
      smoothstep(float(0.94), float(0.88), wp.x.mul(0.24).fract()),
    );
    const centerDashPaint = centerLineZ.mul(dashX).mul(outsideJunctionX);

    // Side cross-avenue zebra crosswalks flanking left & right mouths of the T-junction (`|x| ∈ [4.6, 7.6]`, `z ∈ [-25.25, -18.15]`)
    const inSideZebraX = smoothstep(float(4.55), float(4.65), abs(wp.x)).mul(
      smoothstep(float(7.65), float(7.55), abs(wp.x)),
    );
    const inSideZebraZ = smoothstep(float(-25.3), float(-25.2), wp.z).mul(
      smoothstep(float(-18.1), float(-18.2), wp.z),
    );
    const sideStripeCell = abs(wp.z.add(21.7).div(0.96).add(0.5).fract().sub(0.5));
    const sideZebraMask = inSideZebraX
      .mul(inSideZebraZ)
      .mul(smoothstep(float(0.26), float(0.23), sideStripeCell));

    // Curb-side white edge gutter lines along far curb (`z = -25.45`) and near curb outside T-opening (`|x| > 4.2`)
    const farGutterZ = smoothstep(float(0.085), float(0.05), abs(wp.z.add(25.45)));
    const nearGutterZ = smoothstep(float(0.085), float(0.05), abs(wp.z.add(17.85))).mul(
      smoothstep(float(4.15), float(4.35), abs(wp.x)),
    );
    const lanePaint = clamp(
      centerDashPaint.add(farGutterZ).add(nearGutterZ).add(sideZebraMask),
      float(0),
      float(1),
    ).mul(mix(float(0.78), float(0.94), asphaltGrit));

    // Subtle far storefront & neon shimmer on the wet cross-avenue
    const farShopWash = exp(abs(wp.z.add(25.2)).mul(-0.45)).mul(0.38);
    const nearShopWash = exp(abs(wp.z.add(18.0)).mul(-0.5))
      .mul(smoothstep(float(5.5), float(10.0), abs(wp.x)))
      .mul(0.28);
    const baseAsphalt = vec3(0.052, 0.06, 0.076)
      .mul(mix(float(0.75), float(0.46), wetMask))
      .mul(mix(float(0.84), float(1.16), asphaltGrit));
    const paintCol = vec3(0.72, 0.76, 0.82).mul(mix(float(0.88), float(0.68), wetMask));
    const crossCol = mix(baseAsphalt, paintCol, lanePaint.mul(0.82))
      .add(
        vec3(0.42, 0.58, 0.88)
          .mul(farShopWash)
          .mul(mix(float(0.78), float(1.18), ripple)),
      )
      .add(
        vec3(0.86, 0.36, 0.62)
          .mul(nearShopWash)
          .mul(mix(float(0.78), float(1.18), ripple)),
      );

    crossRoadMat.colorNode = crossCol;
    crossRoadMat.roughnessNode = mix(float(0.7), float(0.38), wetMask).add(asphaltGrit.mul(0.08));
    crossRoadMat.normalNode = proceduralBumpNormal(
      asphaltGrit.mul(float(1.0).sub(wetMask.mul(0.75))).add(ripple.mul(wetMask).mul(0.1)),
      0.008,
    );
  }

  // World-Space TSL Granite Paving Sidewalk Material (beveled Tokyo footpath slabs!)
  const sidewalkMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.08,
    }),
  );
  {
    const wp = positionWorld;
    const gx = abs(wp.x.mul(1.8).fract().sub(0.5));
    const gz = abs(wp.z.mul(1.8).fract().sub(0.5));
    const joint = smoothstep(float(0.46), float(0.495), gx.max(gz));
    const wet = mx_fractal_noise_float(
      vec3(wp.x.mul(0.65), wp.z.mul(0.65), float(2.1)),
      3,
      2.0,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const grit = mx_fractal_noise_float(vec3(wp.x.mul(9.0), wp.z.mul(9.0), float(0.7)), 2, 2.0, 0.5)
      .mul(0.5)
      .add(0.5);
    const tileCol = vec3(0.14, 0.165, 0.21)
      .mul(mix(float(0.82), float(1.12), grit))
      .mul(float(1.0).sub(joint.mul(0.55)));
    sidewalkMat.colorNode = tileCol;
    sidewalkMat.roughnessNode = mix(
      float(0.58),
      float(0.18),
      smoothstep(float(0.45), float(0.72), wet),
    );
    sidewalkMat.normalNode = proceduralBumpNormal(grit.sub(joint.mul(0.75)), 0.011);
  }

  const curbMat = track(
    new THREE.MeshStandardMaterial({ color: '#4c5564', roughness: 0.56, metalness: 0.08 }),
  );
  const tactileCurbMat = track(
    new THREE.MeshStandardMaterial({ color: '#d4a624', roughness: 0.52, metalness: 0.06 }),
  );
  const guardWhiteMat = track(
    new THREE.MeshStandardMaterial({ color: '#d8e0ea', roughness: 0.3, metalness: 0.38 }),
  );
  const darkSteelMat = archKit.darkSteelMat;
  const galvSteelMat = archKit.galvSteelMat;
  const lampIronMat = track(
    new THREE.MeshStandardMaterial({
      color: '#222832',
      roughness: 0.36,
      metalness: 0.84,
      vertexColors: true,
    }),
  );
  const crateBlueMat = track(
    new THREE.MeshStandardMaterial({
      color: '#2262a2',
      roughness: 0.52,
      metalness: 0.05,
      vertexColors: true,
    }),
  );
  const crateAmberMat = track(
    new THREE.MeshStandardMaterial({
      color: '#b86c20',
      roughness: 0.54,
      metalness: 0.05,
      vertexColors: true,
    }),
  );
  const bottleGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#2a6b36',
      roughness: 0.14,
      metalness: 0.05,
      clearcoat: 1.0,
    }),
  );

  const streetGroup = new THREE.Group();
  scene.add(streetGroup);

  // Extended approach wet street (`z = +5.4` to `-17.6`) meeting an extra-wide perpendicular Tokyo T-junction cross-avenue!
  const roadGeo = track(new THREE.PlaneGeometry(7.8, 23.0));
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, -0.01, -6.1);
  road.receiveShadow = true;
  streetGroup.add(road);

  // Extra-wide dark wet urban ground apron beneath distant blocks so zero void EVER peeks under any skyline gap
  const urbanApron = new THREE.Mesh(
    track(new THREE.PlaneGeometry(180.0, 140.0)),
    track(new THREE.MeshStandardMaterial({ color: '#090e16', roughness: 0.72, metalness: 0.14 })),
  );
  urbanApron.rotation.x = -Math.PI / 2;
  urbanApron.position.set(0, -0.06, -40.0);
  streetGroup.add(urbanApron);

  // Extra-wide perpendicular Tokyo cross-avenue (`x ∈ [-64, +64]`, `z ∈ [-25.9, -17.5]`) — ZERO visible road cutoffs!
  const crossRoadGeo = track(new THREE.PlaneGeometry(128.0, 8.4));
  const crossRoad = new THREE.Mesh(crossRoadGeo, crossRoadMat);
  crossRoad.rotation.x = -Math.PI / 2;
  crossRoad.position.set(0, -0.009, -21.7);
  crossRoad.receiveShadow = true;
  streetGroup.add(crossRoad);

  // True 1:1 Real-Time `TSL reflector()` Wet-Asphalt Neon Puddle Reflections across BOTH Approach & Wide Cross-Avenue!
  const tokyoRoadRefl = reflector({ resolutionScale: 0.35, bounces: false });
  track(tokyoRoadRefl);
  const roadMirrorMat = track(
    new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
    }),
  );
  {
    const wp = positionWorld;
    const viewDir = normalize(cameraPosition.sub(wp));
    const puddleNoise = mx_fractal_noise_float(
      vec3(wp.x.mul(0.42).add(1.7), wp.z.mul(0.32).sub(0.9), float(1.3)),
      3,
      2.05,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const microRip = mx_fractal_noise_float(
      vec3(wp.x.mul(6.2), wp.z.mul(6.2).add(uRealmTime.mul(0.55)), uRealmTime.mul(0.4)),
      2,
      2.1,
      0.5,
    );
    const rainRip = sin(wp.z.mul(5.8).add(uRealmTime.mul(3.1)).add(wp.x.mul(3.4))).mul(0.0045);
    const uvOff = vec2(microRip.mul(0.0065).add(rainRip), microRip.mul(0.009).sub(rainRip));
    tokyoRoadRefl.uvNode = clamp(
      screenUV.flipX().add(uvOff),
      vec2(0.002, 0.002),
      vec2(0.998, 0.998),
    );

    const ndotv = clamp(dot(vec3(0, 1, 0), viewDir), float(0.04), float(1.0));
    const fresnel = mix(float(0.32), float(0.92), pow(float(1.0).sub(ndotv), float(2.1)));
    const wetSheen = smoothstep(float(0.28), float(0.74), puddleNoise).mul(0.72).add(0.28);

    // Exact T-shaped roadway mask covering full approach + wide cross-avenue (`|x| < 56`)
    const inApproach = smoothstep(float(3.78), float(3.2), abs(wp.x)).mul(
      smoothstep(float(-17.9), float(-17.3), wp.z),
    );
    const inCrossAve = smoothstep(float(-17.2), float(-17.8), wp.z)
      .mul(smoothstep(float(-25.8), float(-25.1), wp.z))
      .mul(smoothstep(float(58.0), float(46.0), abs(wp.x)));
    const tRoadMask = clamp(inApproach.add(inCrossAve), float(0), float(1));

    const reflRgb = clamp(tokyoRoadRefl.rgb.mul(0.82), vec3(0, 0, 0), vec3(1.45, 1.45, 1.45));
    roadMirrorMat.colorNode = reflRgb;
    roadMirrorMat.opacityNode = fresnel.mul(wetSheen).mul(tRoadMask).mul(0.42);
  }
  const roadMirrorMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(120.0, 32.0)), roadMirrorMat);
  roadMirrorMesh.rotation.x = -Math.PI / 2;
  roadMirrorMesh.position.set(0, 0.001, -10.0);
  roadMirrorMesh.renderOrder = 1;
  roadMirrorMesh.add(tokyoRoadRefl.target);
  streetGroup.add(roadMirrorMesh);

  // Detailed Rough Cast-Iron Tokyo Manhole Covers & Curbside Storm Drain Grates (ZERO mirror-red flat disc!)
  const manholeIronMat = track(
    new THREE.MeshStandardMaterial({
      color: '#22262d',
      roughness: 0.84,
      metalness: 0.34,
    }),
  );
  const manholeBezelMat = track(
    new THREE.MeshStandardMaterial({
      color: '#343a44',
      roughness: 0.72,
      metalness: 0.46,
    }),
  );
  const manholeGeo = track(new THREE.CylinderGeometry(0.37, 0.39, 0.016, 24));
  const manholeRingGeo = track(new THREE.TorusGeometry(0.365, 0.012, 8, 24));
  const manholeInnerRingGeo = track(new THREE.TorusGeometry(0.22, 0.008, 6, 20));
  manholeRingGeo.rotateX(Math.PI / 2);
  manholeInnerRingGeo.rotateX(Math.PI / 2);
  for (const [mx, mz] of [
    [-1.45, -3.4],
    [1.65, -9.2],
    [-1.2, -13.6],
    [-8.5, -20.4],
    [9.2, -22.8],
  ] as const) {
    const mh = new THREE.Mesh(manholeGeo, manholeIronMat);
    mh.position.set(mx, 0.002, mz);
    streetGroup.add(mh);
    const mr = new THREE.Mesh(manholeRingGeo, manholeBezelMat);
    mr.position.set(mx, 0.009, mz);
    streetGroup.add(mr);
    const mir = new THREE.Mesh(manholeInnerRingGeo, manholeBezelMat);
    mir.position.set(mx, 0.01, mz);
    streetGroup.add(mir);
  }

  const grateGeo = track(new THREE.BoxGeometry(0.42, 0.024, 0.76));
  const swGeo = track(new THREE.BoxGeometry(3.8, 0.18, 23.0));
  const curbGeo = track(new THREE.BoxGeometry(0.18, 0.2, 23.0));
  const tactileGeo = track(new THREE.BoxGeometry(0.38, 0.02, 3.1));
  const postGeo = track(new THREE.CylinderGeometry(0.032, 0.034, 0.86, 14));
  const postCapGeo = track(new THREE.SphereGeometry(0.036, 12, 10));
  const railBarGeo = track(new THREE.BoxGeometry(0.052, 0.062, 2.2));
  const railBarXGeo = track(new THREE.BoxGeometry(2.2, 0.062, 0.052));

  for (const side of [-1, 1]) {
    const sw = new THREE.Mesh(swGeo, sidewalkMat);
    sw.position.set(side * 5.7, 0.08, -6.0);
    sw.receiveShadow = true;
    streetGroup.add(sw);

    const curb = new THREE.Mesh(curbGeo, curbMat);
    curb.position.set(side * 3.85, 0.09, -6.0);
    curb.receiveShadow = true;
    streetGroup.add(curb);

    // Yellow Japanese tactile paving (`点字ブロック`) right at the 3.1m zebra crosswalk curb entry (`z = -15.90`)!
    const tac = new THREE.Mesh(tactileGeo, tactileCurbMat);
    tac.position.set(side * 4.18, 0.175, -15.9);
    streetGroup.add(tac);

    // Extra-wide corner return sidewalk & curb extending far down both cross-avenue wings (`|x| = 7.6..64`)
    const cornerSw = new THREE.Mesh(track(new THREE.BoxGeometry(58.0, 0.18, 3.6)), sidewalkMat);
    cornerSw.position.set(side * 35.0, 0.08, -15.7);
    cornerSw.receiveShadow = true;
    streetGroup.add(cornerSw);
    const cornerCurb = new THREE.Mesh(track(new THREE.BoxGeometry(60.2, 0.2, 0.18)), curbMat);
    cornerCurb.position.set(side * 33.9, 0.09, -17.5);
    streetGroup.add(cornerCurb);

    for (let gz = -2.8; gz >= -13.0; gz -= 5.0) {
      const gr = new THREE.Mesh(grateGeo, darkSteelMat);
      gr.position.set(side * 3.45, 0.002, gz);
      streetGroup.add(gr);
    }

    // Approach white pedestrian guardrails (`ガードレール`) opening cleanly before the zebra crosswalk (`z = -14.35`)
    for (let z = 0.0; z >= -13.4; z -= 2.2) {
      const post = new THREE.Mesh(postGeo, guardWhiteMat);
      post.position.set(side * 3.96, 0.56, z);
      streetGroup.add(post);
      const cap = new THREE.Mesh(postCapGeo, guardWhiteMat);
      cap.position.set(side * 3.96, 0.99, z);
      streetGroup.add(cap);
      if (z > -13.1) {
        for (const ry of [0.84, 0.52]) {
          const bar = new THREE.Mesh(railBarGeo, guardWhiteMat);
          bar.position.set(side * 3.96, ry, z - 1.1);
          streetGroup.add(bar);
        }
      }
    }

    // Cross-avenue near-side pedestrian guardrails running along `z = -17.28`
    for (let gx = 5.4; gx <= 34.0; gx += 2.2) {
      const xPos = side * gx;
      const post = new THREE.Mesh(postGeo, guardWhiteMat);
      post.position.set(xPos, 0.56, -17.28);
      streetGroup.add(post);
      const cap = new THREE.Mesh(postCapGeo, guardWhiteMat);
      cap.position.set(xPos, 0.99, -17.28);
      streetGroup.add(cap);
      if (gx < 33.8) {
        for (const ry of [0.84, 0.52]) {
          const bar = new THREE.Mesh(railBarXGeo, guardWhiteMat);
          bar.position.set(xPos + side * 1.1, ry, -17.28);
          streetGroup.add(bar);
        }
      }
    }
  }

  // Far Sidewalk, Granite Curb & White Pedestrian Guardrail across the full `128m` FAR side of the cross-avenue!
  const farSw = new THREE.Mesh(track(new THREE.BoxGeometry(128.0, 0.18, 4.4)), sidewalkMat);
  farSw.position.set(0, 0.08, -28.0);
  farSw.receiveShadow = true;
  streetGroup.add(farSw);
  const farCurb = new THREE.Mesh(track(new THREE.BoxGeometry(128.0, 0.2, 0.18)), curbMat);
  farCurb.position.set(0, 0.09, -25.82);
  streetGroup.add(farCurb);

  for (const side of [-1, 1]) {
    for (let gx = 2.6; gx <= 37.8; gx += 2.2) {
      const xPos = side * gx;
      const post = new THREE.Mesh(postGeo, guardWhiteMat);
      post.position.set(xPos, 0.56, -26.02);
      streetGroup.add(post);
      const cap = new THREE.Mesh(postCapGeo, guardWhiteMat);
      cap.position.set(xPos, 0.99, -26.02);
      streetGroup.add(cap);
      if (gx < 37.5) {
        for (const ry of [0.84, 0.52]) {
          const bar = new THREE.Mesh(railBarXGeo, guardWhiteMat);
          bar.position.set(xPos + side * 1.1, ry, -26.02);
          streetGroup.add(bar);
        }
      }
    }
  }

  // 2. Poly Haven Street Lamps + Utility Power Poles (`電柱`) with Transformers & Dense Catenary Overhead Cables!
  const lampBulbGeo = track(new THREE.SphereGeometry(0.16, 18, 14));
  const lampBulbMat = track(
    new THREE.MeshStandardMaterial({
      color: '#fff6e4',
      emissive: '#ffdca8',
      emissiveIntensity: 3.0,
      roughness: 0.15,
    }),
  );

  for (const [lx, lz, rotY] of [
    [-4.15, -5.6, Math.PI * 0.5],
    [4.15, -6.4, -Math.PI * 0.5],
    [-4.15, -14.2, Math.PI * 0.5],
    [4.15, -14.8, -Math.PI * 0.5],
    [-4.8, -26.35, 0],
    [4.8, -26.35, 0],
    [-14.5, -26.35, 0],
    [14.5, -26.35, 0],
    [-26.0, -26.35, 0],
    [26.0, -26.35, 0],
    [-38.0, -26.35, 0],
    [38.0, -26.35, 0],
    [-11.5, -17.0, Math.PI],
    [11.5, -17.0, Math.PI],
    [-23.5, -17.0, Math.PI],
    [23.5, -17.0, Math.PI],
  ] as const) {
    const lamp = new THREE.Mesh(heroGeos.tokyo_street_lamp, lampIronMat);
    lamp.position.set(lx, 0.16, lz);
    lamp.rotation.y = rotY;
    lamp.scale.setScalar(0.95);
    lamp.castShadow = true;
    streetGroup.add(lamp);

    const bulb = new THREE.Mesh(lampBulbGeo, lampBulbMat);
    bulb.position.set(lx, 4.46, lz);
    streetGroup.add(bulb);
  }

  // Concrete Japanese Utility Poles + Cylindrical Transformers + Dense Multi-Strand Overhead Power Lines
  const utilPoleGeo = track(new THREE.CylinderGeometry(0.095, 0.145, 10.2, 16));
  const crossArmGeo = track(new THREE.BoxGeometry(1.55, 0.085, 0.085));
  const transformerGeo = track(new THREE.CylinderGeometry(0.21, 0.21, 0.76, 16));
  const insulatorGeo = track(new THREE.CylinderGeometry(0.03, 0.045, 0.12, 10));
  const utilPoleMat = track(
    new THREE.MeshStandardMaterial({ color: '#464d56', roughness: 0.78, metalness: 0.1 }),
  );
  const poleCoords: readonly [number, number, number][] = [
    [-4.28, -5.92, 0],
    [4.28, -11.55, 0],
    [-4.28, -14.1, 0],
    [-15.5, -16.9, Math.PI / 2],
    [15.5, -16.9, Math.PI / 2],
    [-29.5, -16.9, Math.PI / 2],
    [29.5, -16.9, Math.PI / 2],
    [-18.8, -26.5, Math.PI / 2],
    [18.8, -26.5, Math.PI / 2],
  ];
  for (const [px, pz, rotY] of poleCoords) {
    const pg = new THREE.Group();
    pg.position.set(px, 0.17, pz);
    pg.rotation.y = rotY;
    const shaft = new THREE.Mesh(utilPoleGeo, utilPoleMat);
    shaft.position.y = 5.1;
    pg.add(shaft);
    for (const ay of [6.4, 7.6, 8.6]) {
      const arm = new THREE.Mesh(crossArmGeo, darkSteelMat);
      arm.position.set(0, ay, 0);
      pg.add(arm);
      for (const ix of [-0.62, -0.22, 0.22, 0.62]) {
        const ins = new THREE.Mesh(insulatorGeo, guardWhiteMat);
        ins.position.set(ix, ay + 0.08, 0);
        pg.add(ins);
      }
    }
    const xfmr = new THREE.Mesh(transformerGeo, galvSteelMat);
    xfmr.position.set(px < 0 ? 0.28 : -0.28, 5.55, 0);
    pg.add(xfmr);
    streetGroup.add(pg);
  }

  // Multi-strand sagging catenary overhead utility wire bundles spanning approach street & cross-avenue!
  const wireMat = track(new THREE.MeshStandardMaterial({ color: '#0e1219', roughness: 0.6 }));
  const addSagWire = (a: THREE.Vector3, b: THREE.Vector3, sag: number, radius = 0.012) => {
    const mid = a.clone().add(b).multiplyScalar(0.5);
    mid.y -= sag;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    streetGroup.add(
      new THREE.Mesh(track(new THREE.TubeGeometry(curve, 18, radius, 6, false)), wireMat),
    );
  };
  for (const wy of [6.55, 7.25, 7.85, 8.55]) {
    addSagWire(new THREE.Vector3(-4.4, wy, -5.92), new THREE.Vector3(4.4, wy - 0.1, -11.55), 0.42);
    addSagWire(new THREE.Vector3(4.4, wy - 0.1, -11.55), new THREE.Vector3(-4.4, wy, -14.1), 0.44);
    addSagWire(new THREE.Vector3(-4.4, wy, -5.92), new THREE.Vector3(-4.4, wy, -14.1), 0.48, 0.014);
    addSagWire(
      new THREE.Vector3(-5.1, wy - 0.35, -5.8),
      new THREE.Vector3(5.1, wy - 0.35, -6.2),
      0.34,
    );
    addSagWire(
      new THREE.Vector3(-5.1, wy - 0.25, -12.6),
      new THREE.Vector3(5.1, wy - 0.25, -13.2),
      0.38,
    );
    // Cross-avenue overhead catenary cables running left & right down the T-junction canyon
    addSagWire(new THREE.Vector3(-4.4, wy, -14.1), new THREE.Vector3(-15.5, wy, -16.9), 0.52);
    addSagWire(new THREE.Vector3(-15.5, wy, -16.9), new THREE.Vector3(-29.5, wy, -16.9), 0.62);
    addSagWire(new THREE.Vector3(4.4, wy, -11.55), new THREE.Vector3(15.5, wy, -16.9), 0.56);
    addSagWire(new THREE.Vector3(15.5, wy, -16.9), new THREE.Vector3(29.5, wy, -16.9), 0.62);
    addSagWire(new THREE.Vector3(-15.5, wy, -16.9), new THREE.Vector3(-18.8, wy, -26.5), 0.48);
    addSagWire(new THREE.Vector3(15.5, wy, -16.9), new THREE.Vector3(18.8, wy, -26.5), 0.48);
  }

  // Stacked Poly Haven bottle crates with 3D glass beer bottles tucked inside!
  const bottleGeo = track(new THREE.CylinderGeometry(0.022, 0.032, 0.22, 10));
  const crateSpecs: readonly [number, number, number, number, boolean][] = [
    [-4.7, 0.17, -3.55, 0.18, true],
    [-4.72, 0.47, -3.53, -0.08, false],
    [-4.35, 0.17, -3.82, 0.42, true],
    [4.68, 0.17, -5.55, -0.24, false],
    [4.7, 0.47, -5.52, 0.12, true],
  ];
  for (const [cx, cy, cz, ry, isBlue] of crateSpecs) {
    const crate = new THREE.Mesh(heroGeos.alley_crate, isBlue ? crateBlueMat : crateAmberMat);
    crate.position.set(cx, cy, cz);
    crate.rotation.y = ry;
    crate.castShadow = true;
    crate.receiveShadow = true;
    streetGroup.add(crate);
    if (cy > 0.35) {
      for (const bx of [-0.08, 0.0, 0.08]) {
        for (const bz of [-0.06, 0.06]) {
          const btl = new THREE.Mesh(bottleGeo, bottleGlassMat);
          btl.position.set(cx + bx, cy + 0.16, cz + bz);
          streetGroup.add(btl);
        }
      }
    }
  }

  // Parked Japanese City Bicycles (`ママチャリ`) + Reflective Orange Traffic Cones
  const bikeFrameMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#22526e',
      roughness: 0.28,
      metalness: 0.65,
      clearcoat: 0.85,
    }),
  );
  const bikeTireMat = track(new THREE.MeshStandardMaterial({ color: '#181a1e', roughness: 0.88 }));
  const bike1 = buildJapaneseBicycle(bikeFrameMat, bikeTireMat, galvSteelMat, darkSteelMat, track);
  bike1.position.set(4.52, 0.17, -4.35);
  bike1.rotation.set(0.08, -1.32, 0);
  streetGroup.add(bike1);

  const bike2 = buildJapaneseBicycle(bikeFrameMat, bikeTireMat, galvSteelMat, darkSteelMat, track);
  bike2.position.set(-4.58, 0.17, -12.6);
  bike2.rotation.set(-0.07, 1.48, 0);
  streetGroup.add(bike2);

  const coneGeo = track(new THREE.ConeGeometry(0.14, 0.56, 16));
  const coneBaseGeo = track(new THREE.BoxGeometry(0.32, 0.035, 0.32));
  const coneBandGeo = track(new THREE.CylinderGeometry(0.075, 0.095, 0.1, 16));
  const coneMat = track(
    new THREE.MeshStandardMaterial({ color: '#e8481c', roughness: 0.42, metalness: 0.05 }),
  );
  const reflBandMat = track(
    new THREE.MeshStandardMaterial({
      color: '#f2f6fa',
      emissive: '#cce4ff',
      emissiveIntensity: 0.35,
      roughness: 0.25,
    }),
  );
  for (const [kx, kz] of [
    [-3.55, -2.65],
    [3.52, -7.85],
  ] as const) {
    const cg = new THREE.Group();
    cg.position.set(kx, 0.0, kz);
    const cb = new THREE.Mesh(coneBaseGeo, darkSteelMat);
    cb.position.y = 0.018;
    cg.add(cb);
    const cc = new THREE.Mesh(coneGeo, coneMat);
    cc.position.y = 0.29;
    cg.add(cc);
    const band = new THREE.Mesh(coneBandGeo, reflBandMat);
    band.position.y = 0.34;
    cg.add(band);
    streetGroup.add(cg);
  }

  // =========================================================================
  // 3. 100× REALISTIC ARTICULATED JAPANESE URBAN ARCHITECTURE
  //    (Approach Street Both Sides + T-Junction Far Row + Near Cross-Avenue Wings!)
  //    Strictly placed at z <= -0.30 (behind portal plane z = 0) so extreme oblique
  //    portal cameras in z > 0 are NEVER occluded while rays up to ~87° hit solid facades!
  // =========================================================================
  const approachLeftSpecs: readonly (ArticulatedBuildingSpec & { z: number })[] = [
    {
      z: -3.13,
      width: 5.66,
      depth: 4.4,
      floors: 6,
      style: 'ceramicIvory',
      windowVariant: 'izakaya',
      shopStyle: 'ramen',
      awningIndex: 0,
      hasNoren: true,
      hasBalconies: true,
      hasExhaustDuct: true,
      hasWaterTank: true,
      fasciaText: ['九州', 'ラーメン'],
      fasciaBg: '#2b090e',
      fasciaBorder: '#ff4458',
      seed: 2,
    },
    {
      z: -8.79,
      width: 5.66,
      depth: 4.4,
      floors: 7,
      style: 'terracottaBrick',
      windowVariant: 'bar',
      shopStyle: 'konbini',
      awningIndex: 1,
      hasFireEscape: true,
      hasRoofBillboard: true,
      roofBillboardText: ['新宿', 'ビル'],
      roofBillboardBorder: '#38e4ff',
      fasciaText: ['24H', 'マート'],
      fasciaBg: '#08261a',
      fasciaBorder: '#30e888',
      seed: 3,
    },
    {
      z: -14.45,
      width: 5.66,
      depth: 4.4,
      floors: 5,
      style: 'ceramicCharcoal',
      windowVariant: 'office',
      shopStyle: 'izakaya',
      awningIndex: 3,
      hasNoren: true,
      hasBalconies: true,
      hasExhaustDuct: true,
      hasWaterTank: true,
      cornerReturnSide: 1,
      fasciaText: ['やきとり', '横丁'],
      fasciaBg: '#2a1206',
      fasciaBorder: '#ff8e2b',
      seed: 4,
    },
  ];

  const approachRightSpecs: readonly (ArticulatedBuildingSpec & { z: number })[] = [
    {
      z: -3.13,
      width: 5.66,
      depth: 4.4,
      floors: 5,
      style: 'terracottaBrick',
      windowVariant: 'izakaya',
      shopStyle: 'izakaya',
      awningIndex: 0,
      hasNoren: true,
      hasBalconies: true,
      hasExhaustDuct: true,
      fasciaText: ['大衆酒場', '東京'],
      fasciaBg: '#2e0e06',
      fasciaBorder: '#ff7a24',
      seed: 12,
    },
    {
      z: -8.79,
      width: 5.66,
      depth: 4.4,
      floors: 7,
      style: 'castConcrete',
      windowVariant: 'bar',
      shopStyle: 'cafe',
      awningIndex: 2,
      hasBalconies: true,
      hasFireEscape: true,
      hasWaterTank: true,
      hasRoofBillboard: true,
      roofBillboardText: ['渋谷', '24H'],
      roofBillboardBorder: '#ff42a6',
      fasciaText: ['純喫茶', 'みち'],
      fasciaBg: '#121830',
      fasciaBorder: '#48c8ff',
      seed: 13,
    },
    {
      z: -14.45,
      width: 5.66,
      depth: 4.4,
      floors: 6,
      style: 'ceramicIvory',
      windowVariant: 'office',
      shopStyle: 'ramen',
      awningIndex: 3,
      hasNoren: true,
      hasExhaustDuct: true,
      hasBalconies: true,
      cornerReturnSide: -1,
      fasciaText: ['味噌', 'らーめん'],
      fasciaBg: '#260814',
      fasciaBorder: '#ff4084',
      seed: 14,
    },
  ];

  // Place approach street buildings flush at facade line `x = ±5.4` (center `x = ±7.6`, depth `4.4`)
  for (const spec of approachLeftSpecs) {
    const b = buildTokyoArticulatedBuilding(archKit, spec);
    b.position.set(-7.6, 0, spec.z);
    b.rotation.y = Math.PI / 2;
    streetGroup.add(b);
  }
  for (const spec of approachRightSpecs) {
    const b = buildTokyoArticulatedBuilding(archKit, spec);
    b.position.set(7.6, 0, spec.z);
    b.rotation.y = -Math.PI / 2;
    streetGroup.add(b);
  }

  // Far T-Junction Continuous Commercial Row (`z = -27.7` facade line, spanning `x = -56` to `+56` — 17 buildings!)
  const farRowSpecs: readonly (ArticulatedBuildingSpec & { x: number })[] = [
    // Center hero corner building hosting the iconic Shibuya LED screen (`reserveBillboardBand: true`)
    {
      x: 0.0,
      width: 8.4,
      depth: 4.8,
      floors: 6,
      style: 'ceramicCharcoal',
      windowVariant: 'office',
      shopStyle: 'ramen',
      awningIndex: 0,
      hasNoren: true,
      hasBalconies: true,
      hasWaterTank: true,
      reserveBillboardBand: true,
      seed: 20,
    },
    // Left flank of far cross-avenue (`x = -7.2` to `-54.0`)
    {
      x: -7.2,
      width: 6.0,
      depth: 4.8,
      floors: 7,
      style: 'ceramicIvory',
      windowVariant: 'bar',
      shopStyle: 'konbini',
      awningIndex: 1,
      hasBalconies: true,
      hasFireEscape: true,
      hasWaterTank: true,
      hasRoofBillboard: true,
      roofBillboardText: ['渋谷', '音楽'],
      roofBillboardBorder: '#ff42a6',
      fasciaText: ['24H', 'コンビニ'],
      fasciaBg: '#08241e',
      fasciaBorder: '#2ee89a',
      seed: 21,
    },
    {
      x: -13.3,
      width: 6.2,
      depth: 4.8,
      floors: 6,
      style: 'terracottaBrick',
      windowVariant: 'izakaya',
      shopStyle: 'izakaya',
      awningIndex: 0,
      hasNoren: true,
      hasBalconies: true,
      hasExhaustDuct: true,
      fasciaText: ['居酒屋', '桜'],
      fasciaBg: '#2b0d06',
      fasciaBorder: '#ff8a28',
      seed: 22,
    },
    {
      x: -19.6,
      width: 6.4,
      depth: 4.8,
      floors: 8,
      style: 'castConcrete',
      windowVariant: 'office',
      shopStyle: 'cafe',
      awningIndex: 2,
      hasBalconies: true,
      hasWaterTank: true,
      hasRoofBillboard: true,
      roofBillboardText: ['東京', '電器'],
      roofBillboardBorder: '#38e4ff',
      detailLevel: 'mid',
      seed: 23,
    },
    {
      x: -26.2,
      width: 6.8,
      depth: 4.8,
      floors: 6,
      style: 'ceramicCharcoal',
      windowVariant: 'bar',
      shopStyle: 'ramen',
      awningIndex: 3,
      hasBalconies: true,
      detailLevel: 'mid',
      seed: 24,
    },
    {
      x: -33.0,
      width: 6.8,
      depth: 4.8,
      floors: 7,
      style: 'ceramicIvory',
      windowVariant: 'office',
      shopStyle: 'konbini',
      awningIndex: 1,
      hasBalconies: true,
      hasRoofBillboard: true,
      roofBillboardText: ['新宿', '駅前'],
      roofBillboardBorder: '#ffaa38',
      detailLevel: 'mid',
      seed: 25,
    },
    {
      x: -40.0,
      width: 7.2,
      depth: 4.8,
      floors: 8,
      style: 'castConcrete',
      windowVariant: 'residential',
      shopStyle: 'izakaya',
      awningIndex: 0,
      detailLevel: 'mid',
      seed: 26,
    },
    {
      x: -47.2,
      width: 7.2,
      depth: 4.8,
      floors: 6,
      style: 'terracottaBrick',
      windowVariant: 'office',
      shopStyle: 'cafe',
      awningIndex: 2,
      detailLevel: 'mid',
      seed: 27,
    },
    {
      x: -54.4,
      width: 7.2,
      depth: 4.8,
      floors: 7,
      style: 'ceramicCharcoal',
      windowVariant: 'office',
      shopStyle: 'ramen',
      awningIndex: 3,
      detailLevel: 'mid',
      seed: 28,
    },
    // Right flank of far cross-avenue (`x = +7.2` to `+54.4`)
    {
      x: 7.2,
      width: 6.0,
      depth: 4.8,
      floors: 7,
      style: 'terracottaBrick',
      windowVariant: 'izakaya',
      shopStyle: 'izakaya',
      awningIndex: 2,
      hasNoren: true,
      hasBalconies: true,
      hasExhaustDuct: true,
      hasWaterTank: true,
      hasRoofBillboard: true,
      roofBillboardText: ['電器街', 'LIVE'],
      roofBillboardBorder: '#34e0ff',
      fasciaText: ['炭火焼', '酒場'],
      fasciaBg: '#2b0d08',
      fasciaBorder: '#ff7232',
      seed: 31,
    },
    {
      x: 13.3,
      width: 6.2,
      depth: 4.8,
      floors: 8,
      style: 'castConcrete',
      windowVariant: 'office',
      shopStyle: 'cafe',
      awningIndex: 1,
      hasBalconies: true,
      hasFireEscape: true,
      fasciaText: ['珈琲館', '24H'],
      fasciaBg: '#0c1c30',
      fasciaBorder: '#42ccff',
      seed: 32,
    },
    {
      x: 19.6,
      width: 6.4,
      depth: 4.8,
      floors: 6,
      style: 'ceramicIvory',
      windowVariant: 'bar',
      shopStyle: 'konbini',
      awningIndex: 0,
      hasBalconies: true,
      hasWaterTank: true,
      hasRoofBillboard: true,
      roofBillboardText: ['カラオケ', '館'],
      roofBillboardBorder: '#ff3c96',
      detailLevel: 'mid',
      seed: 33,
    },
    {
      x: 26.2,
      width: 6.8,
      depth: 4.8,
      floors: 7,
      style: 'ceramicCharcoal',
      windowVariant: 'office',
      shopStyle: 'ramen',
      awningIndex: 3,
      hasBalconies: true,
      detailLevel: 'mid',
      seed: 34,
    },
    {
      x: 33.0,
      width: 6.8,
      depth: 4.8,
      floors: 8,
      style: 'terracottaBrick',
      windowVariant: 'izakaya',
      shopStyle: 'izakaya',
      awningIndex: 0,
      hasRoofBillboard: true,
      roofBillboardText: ['渋谷', '横丁'],
      roofBillboardBorder: '#38e4ff',
      detailLevel: 'mid',
      seed: 35,
    },
    {
      x: 40.0,
      width: 7.2,
      depth: 4.8,
      floors: 6,
      style: 'ceramicIvory',
      windowVariant: 'residential',
      shopStyle: 'cafe',
      awningIndex: 2,
      detailLevel: 'mid',
      seed: 36,
    },
    {
      x: 47.2,
      width: 7.2,
      depth: 4.8,
      floors: 7,
      style: 'castConcrete',
      windowVariant: 'office',
      shopStyle: 'konbini',
      awningIndex: 1,
      detailLevel: 'mid',
      seed: 37,
    },
    {
      x: 54.4,
      width: 7.2,
      depth: 4.8,
      floors: 8,
      style: 'ceramicCharcoal',
      windowVariant: 'bar',
      shopStyle: 'ramen',
      awningIndex: 3,
      detailLevel: 'mid',
      seed: 38,
    },
  ];

  for (const spec of farRowSpecs) {
    const b = buildTokyoArticulatedBuilding(archKit, spec);
    b.position.set(spec.x, 0, -30.1);
    streetGroup.add(b);
  }

  // Near-Side Cross-Avenue Wing Buildings (`z = -14.2` facing `-z` into cross-avenue, `|x| = 12.8..54`)
  // Ensures orbiting sharply left or right sees a continuous two-sided Tokyo avenue canyon — ZERO gaps!
  const nearStyles: readonly ArticulatedBuildingSpec['style'][] = [
    'ceramicIvory',
    'castConcrete',
    'terracottaBrick',
    'ceramicCharcoal',
  ];
  const nearShops: readonly ArticulatedBuildingSpec['shopStyle'][] = [
    'izakaya',
    'konbini',
    'ramen',
    'cafe',
  ];
  const nearWins: readonly ArticulatedBuildingSpec['windowVariant'][] = [
    'office',
    'bar',
    'izakaya',
    'residential',
  ];
  for (const side of [-1, 1]) {
    for (let wi = 0; wi < 7; wi++) {
      const wx = side * (13.0 + wi * 6.6);
      const b = buildTokyoArticulatedBuilding(archKit, {
        width: 6.6,
        depth: 4.6,
        floors: 5 + ((wi + (side > 0 ? 1 : 0)) % 4),
        style: nearStyles[(wi + (side > 0 ? 2 : 0)) % nearStyles.length] ?? 'castConcrete',
        windowVariant: nearWins[(wi + (side > 0 ? 1 : 0)) % nearWins.length] ?? 'office',
        shopStyle: nearShops[(wi + (side > 0 ? 2 : 0)) % nearShops.length] ?? 'izakaya',
        awningIndex: (wi + (side > 0 ? 1 : 0)) % 4,
        hasBalconies: wi < 4,
        hasWaterTank: wi % 2 === 0,
        detailLevel: wi < 2 ? 'hero' : 'mid',
        seed: 60 + wi * 7 + (side > 0 ? 3 : 0),
      });
      b.position.set(wx, 0, -11.9);
      b.rotation.y = Math.PI;
      streetGroup.add(b);
    }
  }

  // 4. Sculpted 3D Japanese Vending Machines (`自販機` — Blender recessed showcase + 3D drink cans + weathered side grime!)
  //    Flush-mounted against building pier seams so Shot 1's oblique view reads rich industrial steel, louvers & glowing cans!
  const vendFaceGeo = track(new THREE.PlaneGeometry(0.82, 0.78));
  const vendGlassGeo = track(new THREE.PlaneGeometry(0.84, 0.84));
  const vendCanGeo = track(new THREE.CylinderGeometry(0.026, 0.026, 0.11, 8));
  const vendBinGeo = track(new THREE.BoxGeometry(0.38, 0.82, 0.44));
  const vendBinHoleGeo = track(new THREE.CircleGeometry(0.058, 12));

  // Weathered painted galvanized vending cabinet (subtle urban rain grime & lower splash so sides never look like flat pink blocks!)
  const vendBodyMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.34,
      roughness: 0.44,
    }),
  );
  {
    const wp = positionWorld;
    const vAo = clamp(attribute('color', 'vec3').r, float(0.32), float(1.04));
    const grime = mx_fractal_noise_float(
      vec3(wp.x.mul(5.2), wp.y.mul(2.4), wp.z.mul(5.2)),
      3,
      2.1,
      0.52,
    )
      .mul(0.5)
      .add(0.5);
    const splash = smoothstep(float(0.68), float(0.18), wp.y);
    const enamel = mix(vec3(0.22, 0.26, 0.32), vec3(0.34, 0.38, 0.45), grime);
    vendBodyMat.colorNode = mix(enamel, enamel.mul(0.42), splash.mul(0.72)).mul(vAo);
    vendBodyMat.roughnessNode = mix(float(0.38), float(0.78), splash.mul(0.7).add(grime.mul(0.25)));
  }
  const vendBinMat = track(
    new THREE.MeshStandardMaterial({ color: '#1b4776', roughness: 0.58, metalness: 0.16 }),
  );
  const vendGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#bfe4ff',
      roughness: 0.08,
      metalness: 0.08,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.24,
    }),
  );
  const vendFaceMat = track(
    new THREE.MeshStandardMaterial({
      map: vendingTex,
      emissiveMap: vendingTex,
      emissive: '#fff4e6',
      emissiveIntensity: 1.25,
      roughness: 0.22,
    }),
  );
  const canColors = [
    track(new THREE.MeshStandardMaterial({ color: '#c82428', roughness: 0.26, metalness: 0.58 })),
    track(new THREE.MeshStandardMaterial({ color: '#2472b8', roughness: 0.26, metalness: 0.58 })),
    track(new THREE.MeshStandardMaterial({ color: '#2a8c4a', roughness: 0.26, metalness: 0.58 })),
    track(new THREE.MeshStandardMaterial({ color: '#e2a224', roughness: 0.26, metalness: 0.58 })),
  ];
  const vendBtnGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffecd0',
      emissive: '#38d8ff',
      emissiveIntensity: 1.85,
    }),
  );

  const vendingPlacements: readonly [number, number, number][] = [
    [-5.02, -5.95, Math.PI / 2],
    [-5.02, -11.55, Math.PI / 2],
    [5.02, -5.95, -Math.PI / 2],
    [5.02, -11.55, -Math.PI / 2],
    [-3.85, -27.25, 0],
    [-16.2, -27.25, 0],
    [10.2, -27.25, 0],
    [22.4, -27.25, 0],
  ];
  for (const [vIdx, [vx, vz, vRot]] of vendingPlacements.entries()) {
    const g = new THREE.Group();
    g.position.set(vx, 0.17, vz);
    g.rotation.y = vRot;
    const body = new THREE.Mesh(heroGeos.tokyo_vending, vendBodyMat);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Backlit drink-backdrop panel recessed cleanly inside the upper showcase cavity
    const backDisplay = new THREE.Mesh(vendFaceGeo, vendFaceMat);
    backDisplay.position.set(0, 1.38, 0.11);
    g.add(backDisplay);

    // 3 rows × 7 real 3D metallic drink cans standing on the sculpted interior shelves!
    if (vIdx < 5) {
      for (let row = 0; row < 3; row++) {
        const cy = 1.11 + row * 0.24;
        for (let col = 0; col < 7; col++) {
          const canMat = canColors[(row * 3 + col + vIdx) % canColors.length];
          if (!canMat) continue;
          const can = new THREE.Mesh(vendCanGeo, canMat);
          can.position.set(-0.3 + col * 0.1, cy, 0.22);
          g.add(can);
        }
      }
    }

    // Outer reflective showcase glass pane + illuminated selection strip + dark pickup flap
    const glass = new THREE.Mesh(vendGlassGeo, vendGlassMat);
    glass.position.set(0, 1.38, 0.315);
    g.add(glass);

    const btnBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.72, 0.032, 0.02)), vendBtnGlowMat);
    btnBar.position.set(0, 0.84, 0.345);
    g.add(btnBar);

    const coinPanel = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.22, 0.025)), darkSteelMat);
    coinPanel.position.set(0.24, 0.74, 0.345);
    g.add(coinPanel);

    const chuteFlap = new THREE.Mesh(track(new THREE.BoxGeometry(0.58, 0.18, 0.025)), darkSteelMat);
    chuteFlap.position.set(0, 0.4, 0.31);
    g.add(chuteFlap);

    // Side PET bottle/can recycling bin with dark circular drop openings & sloped rain top
    const bin = new THREE.Mesh(vendBinGeo, vendBinMat);
    bin.position.set(0.7, 0.41, -0.06);
    g.add(bin);
    const binTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.04, 0.46)), darkSteelMat);
    binTop.position.set(0.7, 0.83, -0.06);
    g.add(binTop);
    for (const hx of [-0.08, 0.08]) {
      const hole = new THREE.Mesh(vendBinHoleGeo, darkSteelMat);
      hole.position.set(0.7 + hx, 0.68, 0.165);
      g.add(hole);
    }
    streetGroup.add(g);
  }

  // 4b. Japanese Orange-Hooded Convex Street Traffic Mirror (`カーブミラー`) + Exterior Rain Downspouts!
  const mirrorPole = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.042, 0.048, 3.6, 12)),
    track(new THREE.MeshStandardMaterial({ color: '#d28b1a', roughness: 0.48, metalness: 0.36 })),
  );
  mirrorPole.position.set(-3.98, 1.96, -14.2);
  streetGroup.add(mirrorPole);
  const mirrorBack = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.34, 0.32, 0.08, 22)),
    track(new THREE.MeshStandardMaterial({ color: '#d85414', roughness: 0.42, metalness: 0.18 })),
  );
  mirrorBack.rotation.set(Math.PI / 2, 0.42, 0);
  mirrorBack.position.set(-3.92, 3.35, -14.12);
  streetGroup.add(mirrorBack);
  const mirrorGlass = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.31, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.25)),
    track(new THREE.MeshStandardMaterial({ color: '#9ab4cc', roughness: 0.06, metalness: 0.96 })),
  );
  mirrorGlass.rotation.set(Math.PI / 2, 0.42, 0);
  mirrorGlass.position.set(-3.9, 3.35, -13.84);
  streetGroup.add(mirrorGlass);

  // Exterior rainwater downspouts & utility conduit pipes hugging approach building corners
  const drainPipeGeo = track(new THREE.CylinderGeometry(0.042, 0.042, 12.0, 8));
  for (const [dx, dz] of [
    [-5.32, -5.85],
    [-5.32, -11.45],
    [5.32, -5.85],
    [5.32, -11.45],
  ] as const) {
    const dp = new THREE.Mesh(drainPipeGeo, galvSteelMat);
    dp.position.set(dx, 6.16, dz);
    streetGroup.add(dp);
  }

  // 5. Overhead Traffic Signal Gantry (`z = -17.75`) — Logically Positioned BEYOND the Zebra Crosswalk!
  //    STEADY CRISP GREEN SIGNAL + Pedestrian Crossing Signal Heads (`歩行者用信号`) on Both Posts!
  const gantryZ = -17.75;
  const gantryPoleGeo = track(new THREE.CylinderGeometry(0.11, 0.13, 6.2, 16));
  const gantryBeamGeo = track(new THREE.CylinderGeometry(0.085, 0.085, 9.2, 16));
  const signalBoxGeo = track(new THREE.BoxGeometry(1.18, 0.38, 0.28));
  const signalLensGeo = track(new THREE.CircleGeometry(0.105, 18));
  const visorGeo = track(new THREE.CylinderGeometry(0.118, 0.118, 0.18, 16, 1, true, 0, Math.PI));
  visorGeo.rotateZ(Math.PI / 2);
  visorGeo.rotateY(Math.PI / 2);
  const pedBoxGeo = track(new THREE.BoxGeometry(0.28, 0.68, 0.26));
  const pedLensGeo = track(new THREE.PlaneGeometry(0.18, 0.22));

  const greenLensMat = track(
    new THREE.MeshStandardMaterial({
      color: '#46ffb8',
      emissive: '#14e898',
      emissiveIntensity: 3.1,
    }),
  );
  const redPedLensMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ff4242',
      emissive: '#e81828',
      emissiveIntensity: 2.6,
    }),
  );
  const darkLensMat = track(new THREE.MeshStandardMaterial({ color: '#141820', roughness: 0.42 }));

  for (const sx of [-4.4, 4.4]) {
    const pole = new THREE.Mesh(gantryPoleGeo, darkSteelMat);
    pole.position.set(sx, 3.1, gantryZ);
    streetGroup.add(pole);

    // Japanese pedestrian crossing signal (`歩行者用信号`) mounted at 3.1m facing across crosswalk
    const pedBox = new THREE.Mesh(pedBoxGeo, darkSteelMat);
    pedBox.position.set(sx - Math.sign(sx) * 0.22, 3.15, gantryZ + 0.26);
    streetGroup.add(pedBox);
    const pedTop = new THREE.Mesh(pedLensGeo, redPedLensMat);
    pedTop.position.set(sx - Math.sign(sx) * 0.22, 3.3, gantryZ + 0.4);
    streetGroup.add(pedTop);
    const pedBot = new THREE.Mesh(pedLensGeo, darkLensMat);
    pedBot.position.set(sx - Math.sign(sx) * 0.22, 3.0, gantryZ + 0.4);
    streetGroup.add(pedBot);
  }
  const gantryBeam = new THREE.Mesh(gantryBeamGeo, darkSteelMat);
  gantryBeam.rotation.z = Math.PI / 2;
  gantryBeam.position.set(0, 5.75, gantryZ);
  streetGroup.add(gantryBeam);

  for (const bx of [-1.7, 1.7]) {
    const box = new THREE.Mesh(signalBoxGeo, darkSteelMat);
    box.position.set(bx, 5.55, gantryZ + 0.18);
    streetGroup.add(box);
    const lensMats = [greenLensMat, darkLensMat, darkLensMat];
    for (let li = 0; li < 3; li++) {
      const lm = lensMats[li];
      if (!lm) continue;
      const lx = bx - 0.34 + li * 0.34;
      const lens = new THREE.Mesh(signalLensGeo, lm);
      lens.position.set(lx, 5.55, gantryZ + 0.33);
      streetGroup.add(lens);
      const visor = new THREE.Mesh(visorGeo, darkSteelMat);
      visor.position.set(lx, 5.57, gantryZ + 0.42);
      streetGroup.add(visor);
    }
  }

  // Panoramic Framed Shibuya Crossing Digital LED Billboard mounted cleanly onto the T-Junction Center Tower (`z = -27.4`)!
  const billBackingGeo = track(new THREE.BoxGeometry(8.2, 3.85, 0.38));
  const billScreenGeo = track(new THREE.PlaneGeometry(7.8, 3.45));
  const billScreenMat = track(
    new THREE.MeshBasicMaterial({
      map: billboardTex,
      color: '#dce8f4',
    }),
  );
  const billBacking = new THREE.Mesh(billBackingGeo, darkSteelMat);
  billBacking.position.set(0, 6.75, -27.55);
  streetGroup.add(billBacking);
  const billScreen = new THREE.Mesh(billScreenGeo, billScreenMat);
  billScreen.position.set(0, 6.75, -27.34);
  streetGroup.add(billScreen);

  // 6. Multi-Tier Projecting Neon Kanji Signboards (`袖看板`) on 3D Steel Truss Brackets!
  //    Mounted cleanly above shop awnings (`y >= 4.25`) so brackets bolt straight into 2F+ facade masonry!
  const neonSpecs: ProjectingNeonSignSpec[] = [
    // Approach street multi-tier vertical signs
    {
      chars: ['ラ', 'ー', 'メ', 'ン'],
      bg: '#28060c',
      fg: '#ffede0',
      border: '#ff3658',
      vertical: true,
      pos: [-4.22, 4.35, -3.9],
      size: [0.76, 1.92],
      emissiveGain: 1.65,
      anchorDir: -1,
    },
    {
      chars: ['居', '酒', '屋'],
      bg: '#2e0e04',
      fg: '#fff2cf',
      border: '#ff8a24',
      vertical: true,
      pos: [4.22, 4.35, -4.1],
      size: [0.76, 1.92],
      emissiveGain: 1.65,
      anchorDir: 1,
    },
    {
      chars: ['新', '宿'],
      bg: '#061a2a',
      fg: '#dffcff',
      border: '#2ae4ff',
      vertical: true,
      pos: [-4.22, 4.45, -8.4],
      size: [0.78, 1.92],
      emissiveGain: 1.72,
      anchorDir: -1,
    },
    {
      chars: ['新', '宿', '横', '丁'],
      bg: '#061a2a',
      fg: '#dffcff',
      border: '#2ae4ff',
      vertical: true,
      pos: [-4.45, 6.2, -8.8],
      size: [0.94, 2.9],
      emissiveGain: 1.78,
      anchorDir: -1,
    },
    {
      chars: ['喫', '茶', '24H'],
      bg: '#1c0524',
      fg: '#ffe4ff',
      border: '#f044ff',
      vertical: true,
      pos: [4.45, 6.0, -9.2],
      size: [0.9, 2.75],
      emissiveGain: 1.72,
      anchorDir: 1,
    },
    {
      chars: ['ホ', 'テ', 'ル'],
      bg: '#260818',
      fg: '#ffe8f5',
      border: '#ff4898',
      vertical: true,
      pos: [-4.42, 11.4, -9.0],
      size: [0.92, 3.1],
      emissiveGain: 1.6,
      anchorDir: -1,
    },
    {
      chars: ['S', 'E', 'I', 'B', 'U'],
      bg: '#08182e',
      fg: '#e8f7ff',
      border: '#44a8ff',
      vertical: true,
      pos: [-4.42, 8.2, -14.8],
      size: [0.96, 3.2],
      emissiveGain: 1.65,
      anchorDir: -1,
    },
    {
      chars: ['カ', 'ラ', 'オ', 'ケ'],
      bg: '#280418',
      fg: '#ffeaf5',
      border: '#ff2f92',
      vertical: true,
      pos: [4.42, 7.8, -14.8],
      size: [0.92, 3.0],
      emissiveGain: 1.7,
      anchorDir: 1,
    },
    {
      chars: ['薬', '局'],
      bg: '#062616',
      fg: '#e4fff0',
      border: '#32e88c',
      vertical: true,
      pos: [4.38, 12.2, -9.0],
      size: [0.88, 2.5],
      emissiveGain: 1.55,
      anchorDir: 1,
    },
    // T-Junction Far Commercial Row signs (spanning left & right wings!)
    {
      chars: ['新宿', 'クロス'],
      bg: '#071c28',
      fg: '#d8f8ff',
      border: '#2ad8ff',
      vertical: false,
      pos: [0, 3.85, -27.38],
      size: [3.2, 0.78],
      emissiveGain: 1.38,
      anchorDir: 'backZ',
    },
    {
      chars: ['渋', '谷', '音', '楽'],
      bg: '#26081a',
      fg: '#ffe6f6',
      border: '#ff42a6',
      vertical: true,
      pos: [-4.65, 6.4, -27.2],
      size: [0.88, 3.25],
      emissiveGain: 1.58,
      anchorDir: 'backZ',
    },
    {
      chars: ['電', '器', '街'],
      bg: '#071e2b',
      fg: '#ddfaff',
      border: '#34e0ff',
      vertical: true,
      pos: [4.65, 6.2, -27.2],
      size: [0.86, 2.95],
      emissiveGain: 1.58,
      anchorDir: 'backZ',
    },
    {
      chars: ['ゲ', 'ー', 'ム', '館'],
      bg: '#24081c',
      fg: '#ffe6fa',
      border: '#ff48b0',
      vertical: true,
      pos: [-10.4, 7.6, -27.2],
      size: [0.92, 3.4],
      emissiveGain: 1.62,
      anchorDir: 'backZ',
    },
    {
      chars: ['寿', '司', '処'],
      bg: '#2b1206',
      fg: '#fff2d8',
      border: '#ff9632',
      vertical: true,
      pos: [10.4, 7.4, -27.2],
      size: [0.9, 3.1],
      emissiveGain: 1.58,
      anchorDir: 'backZ',
    },
    {
      chars: ['東', '京', 'マ', 'ー', 'ト'],
      bg: '#082230',
      fg: '#e0faff',
      border: '#38e4ff',
      vertical: true,
      pos: [-16.6, 8.2, -27.2],
      size: [0.94, 3.6],
      emissiveGain: 1.55,
      anchorDir: 'backZ',
    },
    {
      chars: ['B', 'A', 'R', '24'],
      bg: '#280614',
      fg: '#ffe8f0',
      border: '#ff3678',
      vertical: true,
      pos: [16.6, 8.0, -27.2],
      size: [0.9, 3.3],
      emissiveGain: 1.55,
      anchorDir: 'backZ',
    },
    {
      chars: ['喫', '茶', '店'],
      bg: '#08241c',
      fg: '#e0fff6',
      border: '#36e8a4',
      vertical: true,
      pos: [-23.4, 7.2, -27.2],
      size: [0.9, 3.2],
      emissiveGain: 1.48,
      anchorDir: 'backZ',
    },
    {
      chars: ['焼', '肉', '亭'],
      bg: '#2c0a06',
      fg: '#fff0dc',
      border: '#ff5c28',
      vertical: true,
      pos: [23.4, 7.2, -27.2],
      size: [0.9, 3.2],
      emissiveGain: 1.48,
      anchorDir: 'backZ',
    },
    // Near cross-avenue wing projecting signs (visible when orbiting sharply left/right!)
    {
      chars: ['酒', '処'],
      bg: '#2a0c06',
      fg: '#fff2dc',
      border: '#ff8a28',
      vertical: true,
      pos: [-14.2, 6.2, -14.7],
      size: [0.88, 2.7],
      emissiveGain: 1.55,
      anchorDir: 'frontZ',
    },
    {
      chars: ['音', '楽', '館'],
      bg: '#081a2c',
      fg: '#dff8ff',
      border: '#36dcff',
      vertical: true,
      pos: [14.2, 6.4, -14.7],
      size: [0.88, 2.9],
      emissiveGain: 1.55,
      anchorDir: 'frontZ',
    },
  ];

  neonSpecs.forEach((spec, idx) => {
    streetGroup.add(buildTokyoProjectingSign(archKit, spec, idx));
  });

  // 7. Sculpted Bamboo-Ribbed Swaying Red Izakaya Paper Lanterns (`提灯` — Blender corrugated chōchin!)
  const lanternCapGeo = track(new THREE.CylinderGeometry(0.106, 0.106, 0.048, 16));
  const lanternCordGeo = track(new THREE.CylinderGeometry(0.006, 0.006, 0.14, 6));
  const lanternMat = track(
    new THREE.MeshStandardNodeMaterial({
      roughness: 0.62,
      metalness: 0.02,
    }),
  );
  {
    // Warm inner candle core glow + crisp dark corrugated horizontal bamboo ribs + lacquered collar fade!
    const lp = positionLocal;
    const nw = normalize(normalWorld);
    const vd = normalize(cameraPosition.sub(positionWorld));
    const centerGlow = pow(clamp(dot(nw, vd), float(0.0), float(1.0)), float(1.35));
    const vNorm = clamp(lp.y.negate().div(float(0.5)), float(0.0), float(1.0));
    const endShade = smoothstep(float(0.02), float(0.18), vNorm).mul(
      smoothstep(float(0.98), float(0.82), vNorm),
    );
    const ribLines = smoothstep(float(0.78), float(0.96), abs(sin(vNorm.mul(Math.PI * 10.0))));
    const texCol = texture(lanternTex, uv()).rgb;
    const paperCol = mix(vec3(0.42, 0.055, 0.03), vec3(0.92, 0.22, 0.08), centerGlow)
      .mul(mix(float(0.55), float(1.0), texCol.r))
      .mul(float(1.0).sub(ribLines.mul(0.42)))
      .mul(mix(float(0.22), float(1.0), endShade));
    const coreEmissive = mix(vec3(0.45, 0.05, 0.015), vec3(1.15, 0.38, 0.08), centerGlow)
      .mul(float(1.0).sub(ribLines.mul(0.55)))
      .mul(endShade);
    lanternMat.colorNode = paperCol;
    lanternMat.emissiveNode = coreEmissive;
  }
  const wireGeo = track(new THREE.CylinderGeometry(0.012, 0.012, 9.6, 8));
  const lanterns: { group: THREE.Group; phase: number }[] = [];

  const spawnLantern = (lx: number, ly: number, lz: number, phase: number) => {
    const lg = new THREE.Group();
    lg.position.set(lx, ly, lz);
    const cord = new THREE.Mesh(lanternCordGeo, darkSteelMat);
    cord.position.y = 0.05;
    lg.add(cord);
    const body = new THREE.Mesh(heroGeos.izakaya_lantern, lanternMat);
    lg.add(body);
    const capT = new THREE.Mesh(lanternCapGeo, darkSteelMat);
    capT.position.y = -0.02;
    lg.add(capT);
    const capB = new THREE.Mesh(lanternCapGeo, darkSteelMat);
    capB.position.y = -0.49;
    lg.add(capB);
    streetGroup.add(lg);
    lanterns.push({ group: lg, phase });
  };

  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      spawnLantern(side * 4.42, 2.74, -2.6 - i * 2.2, side * 1.4 + i * 0.75);
    }
  }
  for (const lz of [-7.6, -13.2]) {
    const wire = new THREE.Mesh(wireGeo, darkSteelMat);
    wire.rotation.z = Math.PI / 2;
    wire.position.set(0, 4.35, lz);
    streetGroup.add(wire);
    for (const i of [-3, -2, -1, 1, 2, 3]) {
      const lx = i * 1.16;
      const sag = (1 - (i / 3.4) ** 2) * 0.24;
      spawnLantern(lx, 4.32 - sag, lz, lz * 0.7 + i * 0.85);
    }
  }

  // 8. Dense Multi-Depth 3D Tokyo Skyline Skyscraper Forest (38 Articulated Towers!)
  //    Spanning wide left/right (`x ∈ [-64, +64]`), deep behind T-junction (`z ∈ [-37, -68]`),
  //    AND rising behind approach wings (`|x| = 18..48`) so NO oblique angle EVER sees a cutoff!
  const distantTowerSpecs: readonly SkylineTowerSpec[] = [
    // Mid-depth skyline ring (`z = -37..-42`)
    { x: -56.0, z: -39.0, w: 7.4, h: 30.0, d: 6.4, crownHex: '#38e4ff', style: 'stepped' },
    { x: -45.5, z: -38.5, w: 6.8, h: 34.0, d: 6.0, crownHex: '#ff4898', style: 'glass' },
    { x: -35.5, z: -39.5, w: 6.6, h: 28.5, d: 5.8, crownHex: '#ffb448', style: 'darkConcrete' },
    { x: -26.0, z: -38.0, w: 6.2, h: 33.0, d: 5.6, crownHex: '#48e6ff', style: 'stepped' },
    { x: -17.5, z: -39.2, w: 6.0, h: 29.0, d: 5.4, crownHex: '#ff4898', style: 'cylinder' },
    { x: -9.8, z: -37.2, w: 5.6, h: 28.0, d: 5.2, crownHex: '#ff4898', style: 'glass' },
    { x: -3.2, z: -39.5, w: 5.4, h: 34.0, d: 5.2, crownHex: '#3ae6ff', style: 'stepped' },
    { x: 3.4, z: -37.4, w: 5.4, h: 31.0, d: 5.2, crownHex: '#48e6ff', style: 'glass', rotY: -0.05 },
    { x: 10.2, z: -38.6, w: 5.8, h: 28.5, d: 5.2, crownHex: '#ff6438', style: 'darkConcrete' },
    { x: 18.0, z: -38.8, w: 6.0, h: 33.5, d: 5.6, crownHex: '#38e4ff', style: 'cylinder' },
    { x: 26.8, z: -38.2, w: 6.4, h: 30.0, d: 5.8, crownHex: '#ff4898', style: 'stepped' },
    { x: 36.2, z: -39.4, w: 6.8, h: 35.0, d: 6.0, crownHex: '#48e6ff', style: 'glass' },
    { x: 46.2, z: -38.5, w: 7.0, h: 29.5, d: 6.2, crownHex: '#ffb448', style: 'darkConcrete' },
    { x: 56.5, z: -39.2, w: 7.4, h: 32.0, d: 6.4, crownHex: '#ff4898', style: 'stepped' },
    // Deep metropolitan skyline ring (`z = -48..-56`)
    { x: -62.0, z: -50.0, w: 8.6, h: 42.0, d: 7.2, crownHex: '#48e6ff', style: 'glass' },
    { x: -49.0, z: -51.5, w: 8.2, h: 46.0, d: 7.0, crownHex: '#38e4ff', style: 'stepped' },
    { x: -36.5, z: -50.2, w: 7.8, h: 40.0, d: 6.8, crownHex: '#ff4898', style: 'darkConcrete' },
    { x: -24.5, z: -52.0, w: 7.4, h: 48.0, d: 6.8, crownHex: '#48e6ff', style: 'stepped' },
    { x: -13.0, z: -50.5, w: 7.2, h: 44.0, d: 6.6, crownHex: '#ffb448', style: 'glass' },
    { x: -1.5, z: -53.0, w: 7.6, h: 52.0, d: 7.0, crownHex: '#38e4ff', style: 'stepped' },
    { x: 11.0, z: -50.8, w: 7.4, h: 45.0, d: 6.6, crownHex: '#ff4898', style: 'glass' },
    { x: 23.0, z: -52.2, w: 7.8, h: 49.0, d: 6.8, crownHex: '#48e6ff', style: 'stepped' },
    { x: 35.5, z: -50.4, w: 8.0, h: 41.0, d: 6.8, crownHex: '#ffb448', style: 'darkConcrete' },
    { x: 48.5, z: -51.8, w: 8.4, h: 47.0, d: 7.0, crownHex: '#ff4898', style: 'stepped' },
    { x: 61.5, z: -50.2, w: 8.6, h: 42.0, d: 7.2, crownHex: '#38e4ff', style: 'glass' },
    // Far hazy Shinjuku supertall silhouettes (`z = -62..-68`)
    { x: -42.0, z: -64.0, w: 9.5, h: 56.0, d: 8.2, crownHex: '#38e4ff', style: 'stepped' },
    { x: -21.0, z: -65.5, w: 9.2, h: 60.0, d: 8.2, crownHex: '#ff4898', style: 'glass' },
    { x: 4.5, z: -66.0, w: 9.6, h: 62.0, d: 8.4, crownHex: '#48e6ff', style: 'stepped' },
    { x: 26.0, z: -64.5, w: 9.2, h: 58.0, d: 8.2, crownHex: '#ffb448', style: 'glass' },
    { x: 46.0, z: -63.5, w: 9.5, h: 55.0, d: 8.2, crownHex: '#38e4ff', style: 'stepped' },
    // Left & Right flank skyline towers rising behind the approach street buildings (`|x| = 18..50, z <= -6.0`)
    { x: -18.5, z: -7.5, w: 6.4, h: 27.0, d: 6.2, crownHex: '#38e4ff', style: 'glass' },
    { x: -28.0, z: -8.0, w: 7.0, h: 33.0, d: 6.8, crownHex: '#ff4898', style: 'stepped' },
    { x: -39.5, z: -9.5, w: 7.6, h: 36.0, d: 7.2, crownHex: '#48e6ff', style: 'darkConcrete' },
    { x: -50.0, z: -13.5, w: 8.0, h: 38.0, d: 7.2, crownHex: '#ffb448', style: 'glass' },
    { x: 18.5, z: -7.5, w: 6.4, h: 28.0, d: 6.2, crownHex: '#ff4898', style: 'glass' },
    { x: 28.0, z: -8.0, w: 7.0, h: 34.0, d: 6.8, crownHex: '#38e4ff', style: 'stepped' },
    { x: 39.5, z: -9.5, w: 7.6, h: 35.0, d: 7.2, crownHex: '#ffb448', style: 'darkConcrete' },
    { x: 50.0, z: -13.5, w: 8.0, h: 39.0, d: 7.2, crownHex: '#48e6ff', style: 'glass' },
  ];

  for (const [tIdx, spec] of distantTowerSpecs.entries()) {
    streetGroup.add(buildTokyoSkylineTower(archKit, spec, tIdx));
  }

  // Curved nocturnal atmospheric mist veil wrapping seamlessly across the mid-skyline horizon!
  const mistMat = track(
    new THREE.MeshBasicNodeMaterial({
      color: '#112240',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  {
    const v = uv().y;
    const hFade = smoothstep(float(0.0), float(0.28), v).mul(
      smoothstep(float(1.0), float(0.22), v),
    );
    mistMat.opacityNode = hFade.mul(0.24);
  }
  const mistVeil = new THREE.Mesh(
    track(new THREE.CylinderGeometry(44, 44, 28, 36, 1, true, Math.PI * 0.55, Math.PI * 0.9)),
    mistMat,
  );
  mistVeil.position.set(0, 11.0, -4.0);
  mistVeil.renderOrder = 8;
  streetGroup.add(mistVeil);

  // Seamless Wide Forward-Hemisphere Cylindrical Nocturnal Tokyo Skyline + Overhead Midnight Sky Cap!
  // Wraps 195° cleanly in z <= 0 so it NEVER crosses behind portalCam in z > 0 while eliminating ALL horizon cutoffs!
  const skyWrapGeo = track(
    new THREE.CylinderGeometry(86, 86, 84, 48, 1, true, Math.PI * 0.46, Math.PI * 1.08),
  );
  const skyWrapMat = track(
    new THREE.MeshBasicMaterial({
      map: skylineTex,
      fog: false,
      side: THREE.BackSide,
    }),
  );
  const skyWrap = new THREE.Mesh(skyWrapGeo, skyWrapMat);
  skyWrap.position.set(0, 26.0, -2.0);
  streetGroup.add(skyWrap);

  const skyCapMat = track(
    new THREE.MeshBasicMaterial({ color: '#02040a', fog: false, side: THREE.DoubleSide }),
  );
  const skyCap = new THREE.Mesh(track(new THREE.CircleGeometry(88, 32)), skyCapMat);
  skyCap.rotation.x = Math.PI / 2;
  skyCap.position.set(0, 66.5, -4.0);
  streetGroup.add(skyCap);

  // 9. Parked Japanese Police Patrol Car ("警視庁" Toyota Crown) with Flashing Red Lightbar!
  //    Parked LEGALLY along the left curb facing `-Z` (with Japanese left-hand traffic!) at `z = -7.8`,
  //    well behind the crosswalk-ahead diamond (`z = -11.55`), stop line (`z = -13.45`) & 3.1m zebra crosswalk!
  const policeCar = buildJapanesePoliceCar(track);
  policeCar.group.position.set(-2.42, 0.0, -7.8);
  policeCar.group.rotation.y = Math.PI - 0.06;
  streetGroup.add(policeCar.group);

  // Batch ~5,000+ static Tokyo architectural & street meshes into ~40 InstancedMeshes for 10× higher WebGPU FPS!
  const animatedTokyoObjects = new Set<THREE.Object3D>([
    policeCar.group,
    roadMirrorMesh,
    mistVeil,
    skyWrap,
    skyCap,
  ]);
  for (const np of archKit.norenPanels) animatedTokyoObjects.add(np.mesh);
  for (const l of lanterns) animatedTokyoObjects.add(l.group);
  batchStaticTokyoMeshes(streetGroup, animatedTokyoObjects, track);

  // 10. Falling Neon-Lit Rain Streaks Inside the Tokyo Alley (Single InstancedMesh = 1 Draw Call!)
  const tokyoRainCount = 140;
  const tokyoRainGeo = track(new THREE.PlaneGeometry(0.016, 0.48));
  const tokyoRainMat = track(
    new THREE.MeshBasicMaterial({
      color: '#a8dcff',
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const tokyoRainInst = track(new THREE.InstancedMesh(tokyoRainGeo, tokyoRainMat, tokyoRainCount));
  tokyoRainInst.renderOrder = 12;
  tokyoRainInst.frustumCulled = false;
  streetGroup.add(tokyoRainInst);
  const rainDummy = new THREE.Object3D();
  const tokyoRainDrops: { x: number; z: number; speed: number; phase: number }[] = [];
  for (let i = 0; i < tokyoRainCount; i++) {
    const rx = (((i * 73) % 100) / 100 - 0.5) * 14.0;
    const rz = -1.2 - ((i * 37) % 100) * 0.24;
    tokyoRainDrops.push({
      x: rx,
      z: rz,
      speed: 7.5 + (i % 5) * 1.1,
      phase: i * 0.37,
    });
  }

  // 10b. Subtle Volumetric Sodium Streetlamp & Police Headlight Rain Cones (via Engine v2 atmosphere.ts!)
  const tokyoVolumetricGroup = new THREE.Group();
  const tokyoShafts: VolumetricLightShaftHandle[] = [];
  for (const [lx, lz] of [
    [-4.15, -5.6],
    [4.15, -6.4],
  ] as const) {
    const lampCone = createVolumetricLightShafts(disposables, {
      shape: 'cone',
      length: 4.5,
      topRadius: 0.14,
      bottomRadius: 1.55,
      color: '#ffce8a',
      intensity: 0.17,
      fresnelPower: 2.35,
      axialFade: 1.65,
      noiseScale: 1.5,
      noiseSpeed: 0.35,
      noiseStrength: 0.45,
    });
    lampCone.aimAt([lx, 4.46, lz], [lx * 0.85, 0.0, lz]);
    tokyoVolumetricGroup.add(lampCone.mesh);
    tokyoShafts.push(lampCone);
  }
  // Subtle cool-white patrol-car headlight cones projecting down the rain-slicked avenue
  for (const hx of [-2.96, -1.88]) {
    const hlCone = createVolumetricLightShafts(disposables, {
      shape: 'cone',
      length: 5.4,
      topRadius: 0.09,
      bottomRadius: 0.92,
      color: '#d8f0ff',
      intensity: 0.14,
      fresnelPower: 2.5,
      axialFade: 1.85,
      noiseScale: 1.8,
      noiseSpeed: 0.42,
      noiseStrength: 0.4,
    });
    hlCone.aimAt([hx, 0.64, -10.15], [hx - 0.18, 0.04, -15.4]);
    tokyoVolumetricGroup.add(hlCone.mesh);
    tokyoShafts.push(hlCone);
  }
  streetGroup.add(tokyoVolumetricGroup);

  // 11. Tokyo Lighting Rig (off-axis balanced neon fill — ZERO center crosswalk/billboard or patrol-car white glare!)
  const hemi = new THREE.HemisphereLight('#42689e', '#16121e', 1.15);
  scene.add(hemi);

  const keyCyan = new THREE.PointLight('#38ddff', 16, 26, 1.5);
  keyCyan.position.set(-4.2, 6.4, -4.8);
  scene.add(keyCyan);

  const keyMagenta = new THREE.PointLight('#ff4c96', 34, 26, 1.45);
  keyMagenta.position.set(3.2, 5.2, -9.2);
  scene.add(keyMagenta);

  const crossLeftFill = new THREE.PointLight('#48d4ff', 32, 34, 1.4);
  crossLeftFill.position.set(-14.0, 7.6, -21.0);
  scene.add(crossLeftFill);

  const crossRightFill = new THREE.PointLight('#ff5aa4', 32, 34, 1.4);
  crossRightFill.position.set(14.0, 7.6, -21.0);
  scene.add(crossRightFill);

  const dirLight = new THREE.DirectionalLight('#a8ceff', 0.92);
  dirLight.position.set(-4, 14, -8);
  scene.add(dirLight);

  return {
    scene,
    returnPortalMesh,
    returnFrameGroup,
    exitMarker,
    insideCameraPos: [0.0, 2.05, -0.55],
    insideCameraTarget: [0.0, 2.95, -16.5],
    setGodRaysVisible(visible: boolean) {
      tokyoVolumetricGroup.visible = visible;
    },
    update(simTime: number) {
      uRealmTime.value = simTime;
      for (const shaft of tokyoShafts) {
        shaft.update(simTime);
      }
      for (const l of lanterns) {
        l.group.rotation.z = Math.sin(simTime * 1.45 + l.phase) * 0.085;
        l.group.rotation.x = Math.cos(simTime * 1.1 + l.phase) * 0.04;
      }
      for (const np of archKit.norenPanels) {
        np.mesh.rotation.x = Math.sin(simTime * 1.9 + np.phase) * 0.085;
      }
      for (const n of archKit.neonMats) {
        const pulse = 0.95 + Math.sin(simTime * 2.2 + n.phase) * 0.05;
        n.mat.emissiveIntensity = n.base * pulse;
      }
      policeCar.update(simTime);
      for (let i = 0; i < tokyoRainDrops.length; i++) {
        const rd = tokyoRainDrops[i];
        if (!rd) continue;
        const y = 7.4 - ((simTime * rd.speed + rd.phase * 2.7) % 7.4);
        rainDummy.position.set(rd.x, y, rd.z);
        rainDummy.updateMatrix();
        tokyoRainInst.setMatrixAt(i, rainDummy.matrix);
      }
      tokyoRainInst.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Helper to sculpt a traditional Kyoto carved granite Kitsune (`狐`) guardian fox statue on plinth */
function buildKitsuneGuardianStatue(
  stoneMat: THREE.Material,
  bibMat: THREE.Material,
  track: TrackDisposable,
): THREE.Group {
  const g = new THREE.Group();
  // Tiered beveled mossy granite plinth
  const base1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.72, 0.22, 0.82)), stoneMat);
  base1.position.y = 0.11;
  g.add(base1);
  const base2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.42, 0.64)), stoneMat);
  base2.position.y = 0.43;
  g.add(base2);
  const cap = new THREE.Mesh(track(new THREE.BoxGeometry(0.64, 0.08, 0.72)), stoneMat);
  cap.position.y = 0.68;
  g.add(cap);

  // Sculpted seated granite fox torso (smooth Lathe profile) + tucked haunches + forelegs
  const foxTorsoProfile = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.165, 0.04),
    new THREE.Vector2(0.155, 0.14),
    new THREE.Vector2(0.132, 0.28),
    new THREE.Vector2(0.105, 0.4),
    new THREE.Vector2(0.072, 0.48),
    new THREE.Vector2(0.01, 0.5),
  ];
  const body = new THREE.Mesh(track(new THREE.LatheGeometry(foxTorsoProfile, 28)), stoneMat);
  body.position.set(0, 0.72, -0.02);
  body.rotation.x = 0.12;
  body.scale.set(0.92, 1.0, 1.12);
  g.add(body);

  const haunchGeo = track(new THREE.SphereGeometry(0.11, 20, 16));
  const legGeo = track(new THREE.CylinderGeometry(0.036, 0.028, 0.36, 14));
  const pawGeo = track(new THREE.SphereGeometry(0.038, 14, 12));
  for (const s of [-1, 1]) {
    const haunch = new THREE.Mesh(haunchGeo, stoneMat);
    haunch.position.set(s * 0.095, 0.83, -0.06);
    haunch.scale.set(0.75, 1.05, 1.25);
    g.add(haunch);
    const leg = new THREE.Mesh(legGeo, stoneMat);
    leg.position.set(s * 0.058, 0.9, 0.1);
    leg.rotation.x = -0.08;
    g.add(leg);
    const paw = new THREE.Mesh(pawGeo, stoneMat);
    paw.position.set(s * 0.058, 0.74, 0.14);
    paw.scale.set(0.9, 0.6, 1.3);
    g.add(paw);
  }

  // Sculpted alert fox head, slender tapered muzzle, pointed tall ears
  const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.112, 24, 18)), stoneMat);
  head.position.set(0, 1.24, 0.05);
  head.scale.set(0.9, 0.92, 1.15);
  g.add(head);
  const snout = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.064, 0.19, 18)), stoneMat);
  snout.rotation.x = Math.PI / 2 + 0.12;
  snout.position.set(0, 1.21, 0.175);
  g.add(snout);

  const earGeo = track(new THREE.ConeGeometry(0.044, 0.175, 16));
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, stoneMat);
    ear.position.set(s * 0.056, 1.385, 0.02);
    ear.rotation.set(0.08, s * 0.15, -s * 0.16);
    g.add(ear);
  }

  // Sweeping flame-tapered carved fox tail arching behind haunch
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.8, -0.14),
    new THREE.Vector3(0, 1.04, -0.29),
    new THREE.Vector3(0, 1.34, -0.23),
    new THREE.Vector3(0, 1.52, -0.13),
  ]);
  const tailGeo = track(new THREE.TubeGeometry(tailCurve, 28, 0.072, 16, false));
  const tPos = tailGeo.attributes.position as THREE.BufferAttribute;
  const tc = new THREE.Vector3();
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    tailCurve.getPointAt(t, tc);
    const rScale = Math.sin(t * Math.PI * 0.88 + 0.15) * (1.15 - t * 0.45);
    for (let j = 0; j <= 16; j++) {
      const idx = i * 17 + j;
      if (idx >= tPos.count) continue;
      tPos.setXYZ(
        idx,
        tc.x + (tPos.getX(idx) - tc.x) * rScale,
        tc.y + (tPos.getY(idx) - tc.y) * rScale,
        tc.z + (tPos.getZ(idx) - tc.z) * rScale,
      );
    }
  }
  tailGeo.computeVertexNormals();
  g.add(new THREE.Mesh(tailGeo, stoneMat));

  // Traditional sacred vermilion votive bib (`よだれかけ`) tied around neck!
  const bib = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.145, 0.25, 20, 1, true, -0.82, 1.64)),
    bibMat,
  );
  bib.rotation.x = Math.PI;
  bib.position.set(0, 1.06, 0.065);
  g.add(bib);

  return g;
}

/**
 * ============================================================================
 * REVERSE REALM: SUNLIT AUTUMN KYOTO (FUSHIMI INARI VERMILION TORII TRAIL)
 * ============================================================================
 * - Extends stone landing behind z = +2.2 so eye-level horizon-leveled portal pitch has ZERO gap!
 * - World-space non-repeating mossy carved granite stairs + bamboo/cedar mountain handrails
 * - Twin carved stone Kitsune guardian fox statues with sacred red votive bibs
 * - 10 curved Myōjin Torii Gates + 6 Kasuga stone lanterns + denser branching autumn maples
 * - Detailed Kyoto wooden shrine pavilion (`本殿`) with curved kawara eaves, shoji grid,
 *   thick braided shimenawa rope + white zigzag shide streamers + gleaming brass suzu bell
 * - Soft TSL-feathered volumetric golden sunbeams + floating golden dust motes & maple leaves!
 */
export function buildKyotoRealm(
  heroGeos: HeroGeometryMap,
  portalW: number,
  portalH: number,
  returnPortalMat: THREE.Material,
  envMap: THREE.Texture,
  botanicalTexs: { mapleSpray: PBRTextureSet; cedarBough: PBRTextureSet },
  track: TrackDisposable,
  disposables: DisposableBag,
): PortalRealmHandle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#c68e5c');
  scene.fog = new THREE.FogExp2('#c48c5a', 0.0145);
  scene.environment = envMap;
  scene.environmentIntensity = 0.24;

  const exitMarker = new THREE.Object3D();
  exitMarker.position.set(0, portalH * 0.5, 0);
  scene.add(exitMarker);

  const returnPortalGeo = track(new THREE.PlaneGeometry(portalW, portalH));
  const returnPortalMesh = new THREE.Mesh(returnPortalGeo, returnPortalMat);
  returnPortalMesh.position.set(0, portalH * 0.5, -0.02);
  returnPortalMesh.rotation.y = Math.PI;
  scene.add(returnPortalMesh);

  const returnFrameGroup = addReturnDoorwayFrame(scene, portalW, portalH, '#ffba5c', track);

  const vermilionPBR = track(createVermilionLacquerPBR());
  const mossyStonePBR = track(createMossyStonePBR());
  const plaqueTex = track(createShrinePlaqueTexture());
  const skyTex = track(createKyotoSkyTexture());
  const leafCrimsonTex = track(createMapleLeafTexture('crimson'));
  const leafGoldTex = track(createMapleLeafTexture('gold'));
  const bambooLeafTex = track(createBambooLeafClusterTexture());
  const fernFrondTex = track(createFernFrondTexture());

  // Weathered Flaking-Vermilion Aged Kyoto Cedar Lacquer TSL Shader (peeling paint, cedar grain, base moss & baked AO!)
  const toriiVermilionMat = track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: vermilionPBR.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      metalness: 0.03,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const vAo = clamp(attribute('color', 'vec3').r, float(0.32), float(1.04));
    const lacquerTex = texture(vermilionPBR.map, uv().mul(1.4)).rgb;
    const grain = mx_fractal_noise_float(
      vec3(wp.x.mul(16.0), wp.y.mul(3.2), wp.z.mul(16.0)),
      3,
      2.15,
      0.54,
    )
      .mul(0.5)
      .add(0.5);
    const flakeNoise = mx_fractal_noise_float(wp.mul(4.8).add(vec3(1.3, 2.7, 0.9)), 3, 2.1, 0.52)
      .mul(0.5)
      .add(0.5);
    const sunFade = smoothstep(float(0.3), float(0.92), nw.y).mul(0.18);
    // Subtle peeled/chipped spots revealing warm aged dark Japanese cedar underneath the vermilion lacquer!
    const flakeMask = smoothstep(float(0.74), float(0.87), flakeNoise).mul(0.58);
    const agedCedar = vec3(0.24, 0.14, 0.09).mul(mix(float(0.78), float(1.18), grain));
    const richVerm = lacquerTex
      .mul(vec3(1.06, 0.88, 0.78))
      .mul(mix(float(0.84), float(1.14), grain))
      .add(vec3(0.14, 0.06, 0.02).mul(sunFade));
    // Damp mountain forest moss & rain splash near lower columns
    const lowDamp = smoothstep(float(1.15), float(0.22), wp.y).mul(
      smoothstep(float(0.42), float(0.76), flakeNoise),
    );
    let col = mix(richVerm, agedCedar, flakeMask);
    col = mix(col, vec3(0.14, 0.24, 0.09), lowDamp.mul(0.48));
    toriiVermilionMat.colorNode = col.mul(vAo);
    toriiVermilionMat.roughnessNode = clamp(
      mix(float(0.68), float(0.92), flakeMask.add(lowDamp.mul(0.4))),
      float(0.54),
      float(0.95),
    );
    toriiVermilionMat.normalNode = proceduralBumpNormal(
      grain.mul(0.55).sub(flakeMask.mul(0.45)),
      0.012,
    );
  }

  // Mossy Weathered Granite Pedestal & Aged Black Lacquered Kasagi / Nemaki TSL Shader
  const toriiDarkMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.08,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const vAo = clamp(attribute('color', 'vec3').r, float(0.3), float(1.04));
    const nRock = mx_fractal_noise_float(wp.mul(6.2), 3, 2.1, 0.52).mul(0.5).add(0.5);
    const moss = smoothstep(float(0.32), float(0.84), nw.y).mul(
      smoothstep(float(0.48), float(0.78), nRock),
    );
    const baseCol = mix(vec3(0.08, 0.08, 0.085), vec3(0.18, 0.175, 0.17), nRock);
    toriiDarkMat.colorNode = mix(baseCol, vec3(0.15, 0.27, 0.1), moss.mul(0.62)).mul(vAo);
    toriiDarkMat.roughnessNode = mix(float(0.62), float(0.94), moss);
    toriiDarkMat.normalNode = proceduralBumpNormal(nRock, 0.014);
  }

  // World-Space Non-Repeating Mossy Granite Material for Steps & Curbs
  const stoneMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.02,
    }),
  );
  {
    const wp = positionWorld;
    const baseTex = texture(mossyStonePBR.map, vec2(wp.x.mul(0.38), wp.z.mul(0.38))).rgb;
    const mossN = mx_fractal_noise_float(wp.mul(0.85).add(vec3(2.1, 0.5, 1.7)), 3, 2.05, 0.5)
      .mul(0.5)
      .add(0.5);
    const grit = mx_fractal_noise_float(wp.mul(7.4), 2, 2.1, 0.5).mul(0.5).add(0.5);
    // Heavier moss along outer step edges (`abs(x) > 1.35`), worn clean stone in center footpath
    const edgeMoss = smoothstep(float(1.15), float(2.15), abs(wp.x)).mul(
      smoothstep(float(0.38), float(0.68), mossN),
    );
    const stoneCol = baseTex.mul(mix(float(0.82), float(1.14), grit));
    const mossCol = vec3(0.2, 0.34, 0.13).mul(mix(float(0.8), float(1.18), grit));
    stoneMat.colorNode = mix(stoneCol, mossCol, edgeMoss.mul(0.85));
    stoneMat.roughnessNode = mix(float(0.82), float(0.95), edgeMoss);
    stoneMat.normalNode = proceduralBumpNormal(grit, 0.015);
  }

  // Weathered Mossy Carved Kyoto Kasuga Granite TSL Material (with baked Vertex AO & lichen!)
  const lanternStoneMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.02,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const vAo = clamp(attribute('color', 'vec3').r, float(0.32), float(1.04));
    const stoneT = texture(mossyStonePBR.map, vec2(wp.x.add(wp.z).mul(0.85), wp.y.mul(0.85))).rgb;
    const nMoss = mx_fractal_noise_float(wp.mul(3.4), 3, 2.1, 0.52).mul(0.5).add(0.5);
    const topMoss = smoothstep(float(0.38), float(0.86), nw.y).mul(
      smoothstep(float(0.44), float(0.76), nMoss),
    );
    const granCol = stoneT.mul(vec3(0.95, 0.92, 0.84)).mul(mix(float(0.82), float(1.16), nMoss));
    lanternStoneMat.colorNode = mix(granCol, vec3(0.17, 0.3, 0.11), topMoss.mul(0.76)).mul(vAo);
    lanternStoneMat.roughnessNode = mix(float(0.86), float(0.96), topMoss);
    lanternStoneMat.normalNode = proceduralBumpNormal(nMoss, 0.016);
  }

  // Rich World-Space TSL Kyoto Mossy Woodland Forest Floor with Fallen Crimson/Gold Maple Leaf Carpet!
  const mossGroundMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.0,
    }),
  );
  {
    const wp = positionWorld;
    const soilN = mx_fractal_noise_float(wp.mul(0.65).add(vec3(1.3, 0.4, 2.7)), 3, 2.05, 0.5)
      .mul(0.5)
      .add(0.5);
    const mossN = mx_fractal_noise_float(wp.mul(1.85).sub(vec3(3.1, 0.2, 1.9)), 3, 2.1, 0.52)
      .mul(0.5)
      .add(0.5);
    const leafPatch = mx_fractal_noise_float(wp.mul(3.4).add(vec3(7.2, 0.0, 4.1)), 3, 2.15, 0.55)
      .mul(0.5)
      .add(0.5);
    const leafSpeck = mx_fractal_noise_float(wp.mul(11.5), 2, 2.1, 0.5).mul(0.5).add(0.5);

    const earthCol = vec3(0.11, 0.085, 0.055).mul(mix(float(0.75), float(1.18), soilN));
    const mossCol = vec3(0.13, 0.24, 0.075).mul(mix(float(0.78), float(1.22), mossN));
    const crimsonLitter = vec3(0.46, 0.12, 0.04);
    const goldLitter = vec3(0.58, 0.34, 0.06);
    const litterCol = mix(crimsonLitter, goldLitter, smoothstep(float(0.35), float(0.72), soilN));

    const mossMask = smoothstep(float(0.32), float(0.68), mossN);
    const litterMask = smoothstep(float(0.54), float(0.78), leafPatch).mul(
      smoothstep(float(0.42), float(0.76), leafSpeck),
    );
    let col = mix(earthCol, mossCol, mossMask);
    col = mix(col, litterCol, litterMask.mul(0.85));
    // Deepen woodland shade further back into the cedar forest
    const depthShade = smoothstep(float(2.4), float(9.5), abs(wp.x)).mul(0.38);
    col = col.mul(float(1.0).sub(depthShade));

    mossGroundMat.colorNode = col;
    mossGroundMat.roughnessNode = mix(float(0.94), float(0.82), litterMask);
    mossGroundMat.normalNode = proceduralBumpNormal(leafSpeck.mul(0.6).add(mossN.mul(0.4)), 0.018);
  }

  // Grooved TSL Kyoto Cryptomeria Cedar Bark Material with Mossy Base Collar!
  const cedarBarkMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.0,
    }),
  );
  {
    const wp = positionWorld;
    const ridge = mx_fractal_noise_float(
      vec3(wp.x.mul(14.0), wp.y.mul(2.4), wp.z.mul(14.0)),
      3,
      2.1,
      0.55,
    )
      .mul(0.5)
      .add(0.5);
    const baseMoss = smoothstep(float(1.65), float(0.18), wp.y).mul(
      smoothstep(float(0.35), float(0.72), ridge),
    );
    const barkBase = mix(vec3(0.11, 0.075, 0.055), vec3(0.24, 0.16, 0.11), ridge);
    cedarBarkMat.colorNode = mix(barkBase, vec3(0.16, 0.27, 0.09), baseMoss.mul(0.78));
    cedarBarkMat.roughnessNode = float(0.93);
    cedarBarkMat.normalNode = proceduralBumpNormal(ridge, 0.022);
  }
  const bambooCulmMat = track(
    new THREE.MeshStandardMaterial({
      color: '#4f7634',
      roughness: 0.44,
      metalness: 0.04,
    }),
  );
  const bambooNodeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#324a20',
      roughness: 0.62,
      metalness: 0.02,
    }),
  );
  const fernMat = track(
    new THREE.MeshStandardMaterial({
      map: fernFrondTex,
      alphaTest: 0.3,
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  const barkMat = track(
    new THREE.MeshStandardMaterial({
      color: '#3e2d22',
      roughness: 0.92,
      metalness: 0.0,
      vertexColors: true,
    }),
  );
  const cedarTimberMat = track(
    new THREE.MeshStandardMaterial({
      color: '#4a3222',
      roughness: 0.84,
      metalness: 0.02,
    }),
  );
  const bambooRailMat = track(
    new THREE.MeshStandardMaterial({ color: '#6b6c3e', roughness: 0.52, metalness: 0.04 }),
  );
  const strawRopeMat = track(
    new THREE.MeshStandardMaterial({ color: '#bfa062', roughness: 0.92, metalness: 0.0 }),
  );
  const paperWhiteMat = track(
    new THREE.MeshStandardMaterial({ color: '#f6f2e8', roughness: 0.78, side: THREE.DoubleSide }),
  );
  const bibCrimsonMat = track(
    new THREE.MeshStandardMaterial({ color: '#c4241a', roughness: 0.76, side: THREE.DoubleSide }),
  );

  // Translucent Backlit Layered Japanese Momiji Maple Foliage Spray TSL Materials!
  // Uses crisp 512px alpha-cutout 7-lobed momiji leaf sprays + warm golden sunlight translucency!
  const createMomijiSprayMat = (
    tintRgb: [number, number, number],
    backlitRgb: [number, number, number],
  ) => {
    const m = track(
      new THREE.MeshStandardNodeMaterial({
        normalMap: botanicalTexs.mapleSpray.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughness: 0.64,
        metalness: 0.0,
        alphaTest: 0.3,
        side: THREE.DoubleSide,
      }),
    );
    const wp = positionWorld;
    const vd = normalize(cameraPosition.sub(wp));
    const sunDirK = normalize(vec3(9.5, 13.5, -4.5));
    const spraySample = texture(botanicalTexs.mapleSpray.map, uv());
    const nVar = mx_fractal_noise_float(wp.mul(1.85), 3, 2.05, 0.5).mul(0.5).add(0.5);
    // Warm sunlit subsurface translucency when golden Kyoto sun backlights the thin maple leaves!
    const backlit = pow(clamp(dot(vd.negate(), sunDirK), float(0), float(1)), float(2.2))
      .mul(0.55)
      .add(0.18);
    const baseTint = vec3(tintRgb[0], tintRgb[1], tintRgb[2]).mul(
      mix(float(0.78), float(1.18), nVar),
    );
    const glowTint = vec3(backlitRgb[0], backlitRgb[1], backlitRgb[2]).mul(backlit);
    m.colorNode = spraySample.rgb.mul(baseTint).add(spraySample.rgb.mul(glowTint).mul(0.55));
    m.opacityNode = spraySample.a;
    return m;
  };

  const mapleFoliageCrimsonMat = createMomijiSprayMat([1.05, 0.24, 0.14], [1.15, 0.34, 0.1]);
  const mapleFoliageOrangeMat = createMomijiSprayMat([1.12, 0.48, 0.12], [1.22, 0.56, 0.14]);
  const mapleFoliageGoldMat = createMomijiSprayMat([1.14, 0.78, 0.18], [1.28, 0.88, 0.22]);

  // Feathery alpha-cutout Cryptomeria cedar foliage bough material
  const cedarBoughSprayMat = track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: botanicalTexs.cedarBough.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.78,
      metalness: 0.0,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
    }),
  );
  {
    const wp = positionWorld;
    const bSample = texture(botanicalTexs.cedarBough.map, uv());
    const nC = mx_fractal_noise_float(wp.mul(1.6), 2, 2.0, 0.5).mul(0.5).add(0.5);
    // Warm sunlit Kyoto mountain cedar green (removing any wintry white frost tint from shared atlas!)
    const greenCedar = bSample.rgb
      .mul(vec3(0.46, 0.72, 0.36))
      .mul(mix(float(0.68), float(1.18), nC));
    cedarBoughSprayMat.colorNode = greenCedar;
    cedarBoughSprayMat.opacityNode = bSample.a;
  }
  const hillsideBarkMat = track(
    new THREE.MeshStandardMaterial({
      color: '#3c2a1f',
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  const bambooLeafMat = track(
    new THREE.MeshStandardMaterial({
      map: bambooLeafTex,
      alphaTest: 0.32,
      roughness: 0.68,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  const plaqueMat = track(
    new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.35, metalness: 0.25 }),
  );
  const fireboxMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffe8b4',
      emissive: '#e89838',
      emissiveIntensity: 1.45,
      roughness: 0.35,
    }),
  );

  const trailY = (z: number): number => {
    if (z > -2.6) return -0.06;
    const dist = Math.min(18.0, -z - 2.6);
    return -0.06 + dist * 0.052;
  };

  // 1. Extended Entry Stone Landing (`z = +2.4` to `-2.4`) + Sculpted Hand-Hewn Irregular Mossy Granite Steps + Bamboo Handrails!
  const landingGeo = track(new THREE.BoxGeometry(6.2, 0.36, 5.4));
  const landing = new THREE.Mesh(landingGeo, stoneMat);
  landing.position.set(0, -0.24, -0.2);
  landing.receiveShadow = true;
  scene.add(landing);

  const curbSideGeo = track(new THREE.BoxGeometry(0.42, 0.34, 0.98));
  const railPostGeo = track(new THREE.CylinderGeometry(0.042, 0.048, 0.92, 12));
  const railBarGeo = track(new THREE.CylinderGeometry(0.032, 0.032, 2.85, 12));

  for (let i = 0; i < 25; i++) {
    const sz = -2.6 - i * 0.92;
    const sy = trailY(sz);
    // Alternating mirrored & subtly varied Blender hand-hewn 4-flagstone steps (ZERO sterile repeated boxes!)
    const step = new THREE.Mesh(heroGeos.kyoto_stone_step, stoneMat);
    step.position.set((i % 2 === 0 ? 1 : -1) * 0.025, sy, sz);
    step.scale.set(i % 2 === 0 ? 1 : -1, 1.0, 1.02);
    step.rotation.y = Math.sin(i * 2.3) * 0.012;
    step.receiveShadow = true;
    step.castShadow = true;
    scene.add(step);

    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(curbSideGeo, stoneMat);
      curb.position.set(side * 2.28 + Math.sin(i * 1.7 + side) * 0.02, sy + 0.02, sz);
      curb.rotation.y = Math.cos(i * 2.1 + side) * 0.03;
      curb.receiveShadow = true;
      scene.add(curb);

      if (i % 3 === 0 && i < 22) {
        const post = new THREE.Mesh(railPostGeo, cedarTimberMat);
        post.position.set(side * 2.26, sy + 0.56, sz);
        scene.add(post);
        const rail = new THREE.Mesh(railBarGeo, bambooRailMat);
        rail.rotation.x = Math.PI / 2 - 0.072;
        rail.position.set(side * 2.26, sy + 0.96, sz - 1.38);
        scene.add(rail);
      }
    }
  }

  // Sculpted Continuous Kyoto Mountain Valley Terrain (`132m × 124m`)
  // Stays cleanly flat at y = -0.06 in front of portal plane (z > -0.3) so low oblique portalCam
  // is NEVER underground, then rises smoothly behind z < -0.5 into lush wooded autumn mountain slopes!
  const kyotoGroundY = (x: number, z: number): number => {
    const baseTrail = trailY(z);
    // Smooth ramp from 0 at z = -0.2 to 1 at z = -3.4 so z > 0 remains completely level below eye height
    const behindT = Math.max(0, Math.min(1, (-z - 0.2) / 3.2));
    const behindMask = behindT * behindT * (3 - 2 * behindT);

    const ax = Math.abs(x);
    const corridorHalf = z < -18.2 && z > -24.8 ? 4.35 : 2.65;
    const sideDist = Math.max(0, ax - corridorHalf);
    const sideRamp = Math.min(1, sideDist / 8.5);
    const sideSmooth = sideRamp * sideRamp * (3 - 2 * sideRamp);
    const sideSlope = sideSmooth * (1.1 + sideDist * 0.22) * behindMask;

    const rearDist = Math.max(0, -z - 25.0);
    const rearSlope = rearDist * 0.26 + Math.min(1, rearDist / 12.0) * 1.25;

    const undul =
      (Math.sin(x * 0.21 + z * 0.16) * 0.62 + Math.cos(x * 0.34 - z * 0.27) * 0.36) *
      Math.min(1, (sideDist + rearDist) / 4.8) *
      behindMask;
    return baseTrail + sideSlope + rearSlope + undul;
  };

  const terrainGeo = track(new THREE.PlaneGeometry(132, 124, 84, 78));
  terrainGeo.rotateX(-Math.PI / 2);
  {
    const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i) - 24.0;
      const wy = kyotoGroundY(wx, wz) - 0.16;
      pos.setXYZ(i, wx, wy, wz);
    }
    terrainGeo.computeVertexNormals();
  }
  const forestFloor = new THREE.Mesh(terrainGeo, mossGroundMat);
  forestFloor.receiveShadow = true;
  scene.add(forestFloor);

  // Stacked mossy granite retaining wall blocks (`石垣`) along both flanks of the stairs
  const wallStoneGeo = track(new THREE.BoxGeometry(0.55, 0.42, 0.92));
  for (const side of [-1, 1]) {
    for (let wi = 0; wi < 21; wi++) {
      const wz = -2.8 - wi * 0.94;
      const wy = trailY(wz);
      const wb = new THREE.Mesh(wallStoneGeo, stoneMat);
      wb.position.set(side * 2.68 + Math.sin(wi * 1.9) * 0.04, wy + 0.04, wz);
      wb.rotation.y = Math.sin(wi * 2.7 + side) * 0.08;
      wb.receiveShadow = true;
      scene.add(wb);
    }
  }

  // Deterministic pseudo-random helper for dense, organic Kyoto forest distribution
  const hashRand = (n: number): number => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  const isClearOfTrail = (x: number, z: number, minPad = 3.45): boolean => {
    const ax = Math.abs(x);
    if (z > -18.5 && z < 4.5 && ax < minPad) return false;
    if (z <= -18.5 && z >= -25.2 && ax < Math.max(4.75, minPad)) return false;
    return true;
  };
  const dummyObj = new THREE.Object3D();

  // 54 Mossy Granite Boulders & Rock Outcrops carpeting stair flanks & wooded slopes!
  const boulderGeo = track(new THREE.DodecahedronGeometry(0.55, 2));
  const boulderPositions: [number, number, number][] = [
    [-3.15, -3.9, 1.05],
    [3.25, -4.4, 0.92],
    [-3.5, -7.2, 0.88],
    [3.45, -8.1, 1.02],
    [-3.4, -9.8, 1.25],
    [3.5, -11.4, 1.15],
    [-3.8, -14.2, 1.08],
    [3.65, -15.6, 0.95],
    [-4.2, -18.2, 1.18],
    [4.1, -18.8, 1.12],
    [-5.6, -5.8, 1.35],
    [5.8, -6.2, 1.28],
  ];
  for (let bi = 0; bi < 74; bi++) {
    const side = bi % 2 === 0 ? -1 : 1;
    const isNearFlank = bi >= 42;
    const rx = isNearFlank
      ? side * (3.6 + hashRand(bi * 19 + 1) * 24.0)
      : side * (3.8 + hashRand(bi * 7 + 1) * 24.0);
    const rz = isNearFlank
      ? -1.0 - hashRand(bi * 23 + 3) * 8.5
      : -1.1 - hashRand(bi * 11 + 3) * 38.0;
    if (!isClearOfTrail(rx, rz, 3.2)) continue;
    boulderPositions.push([rx, rz, 0.78 + hashRand(bi * 13 + 5) * 1.15]);
  }
  const boulderInst = track(new THREE.InstancedMesh(boulderGeo, stoneMat, boulderPositions.length));
  boulderPositions.forEach(([bx, bz, sc], idx) => {
    dummyObj.position.set(bx, kyotoGroundY(bx, bz) + 0.08, bz);
    dummyObj.scale.set(sc * 1.25, sc * 0.68, sc);
    dummyObj.rotation.set(bx * 0.4, bz * 0.7, 0.25);
    dummyObj.updateMatrix();
    boulderInst.setMatrixAt(idx, dummyObj.matrix);
  });
  boulderInst.instanceMatrix.needsUpdate = true;
  scene.add(boulderInst);

  // =========================================================================
  // MASSIVELY DENSE KYOTO CRYPTOMERIA CEDAR FOREST (`杉林` — ~280 Trunks + Layered Feathery Needle Boughs!)
  // Strictly behind portal plane (`z <= -0.95`) wrapping wide left/right (`x ∈ [-48, +48]`) & rear ridge!
  // =========================================================================
  const cedarTrunkGeo = track(new THREE.CylinderGeometry(0.11, 0.25, 1.0, 10));
  cedarTrunkGeo.translate(0, 0.5, 0);
  // Arched feathery alpha-cutout Cryptomeria cedar needle bough card (ZERO rigid geometric cones!)
  const cedarBoughGeo = track(new THREE.PlaneGeometry(2.85, 2.35, 2, 2));
  {
    const bp = cedarBoughGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bp.count; i++) {
      const vx = bp.getX(i);
      const vy = bp.getY(i);
      const tOut = (vy + 1.175) / 2.35;
      const arch = Math.sin(tOut * Math.PI) * 0.28 - tOut * tOut * 0.34 - Math.abs(vx) * 0.14;
      bp.setXYZ(i, vx, arch, tOut * 2.15);
    }
    cedarBoughGeo.computeVertexNormals();
  }
  const cedarSpecs: [number, number, number, number][] = [];

  // 7 staggered depth rows flanking BOTH left and right sides starting right at `z = -1.0` (ZERO bald oblique slope!)
  for (const side of [-1, 1]) {
    for (let row = 0; row < 7; row++) {
      const zCount = row < 4 ? 14 : 11;
      for (let zi = 0; zi < zCount; zi++) {
        const seed = (side > 0 ? 500 : 100) + row * 37 + zi * 13;
        const jitterX = (hashRand(seed) - 0.5) * 1.8;
        const jitterZ = (hashRand(seed + 1) - 0.5) * 1.5;
        const cx = side * (3.75 + row * 4.6 + (row > 2 ? (row - 2) * 1.5 : 0)) + jitterX;
        const cz = Math.min(-0.98, -1.25 - zi * (row < 4 ? 3.1 : 4.0) + jitterZ);
        if (!isClearOfTrail(cx, cz, 3.55)) continue;
        const h = 9.5 + hashRand(seed + 2) * 7.2 + row * 1.15;
        const rScale = 0.85 + hashRand(seed + 3) * 0.55 + row * 0.08;
        cedarSpecs.push([cx, cz, h, rScale]);
      }
    }
    // Extra dense near-flank woodland wall (`z ∈ [-1.0, -7.8]`, `|x| ∈ [5.2, 42]`) specifically filling 60°–86° oblique sightlines!
    for (let ni = 0; ni < 24; ni++) {
      const seed = (side > 0 ? 3100 : 2700) + ni * 19;
      const cx = side * (5.0 + hashRand(seed) * 36.0);
      const cz = -1.0 - hashRand(seed + 1) * 6.8;
      if (!isClearOfTrail(cx, cz, 3.6)) continue;
      const h = 9.8 + hashRand(seed + 2) * 7.8;
      const rScale = 0.9 + hashRand(seed + 3) * 0.52;
      cedarSpecs.push([cx, cz, h, rScale]);
    }
  }
  // Dense towering mountain cedar backdrop blanketing the rising slope behind the summit shrine (`z = -25.5..-58`)
  for (let row = 0; row < 5; row++) {
    const xCount = 14;
    for (let xi = 0; xi < xCount; xi++) {
      const seed = 900 + row * 29 + xi * 17;
      const bx = -30.0 + (xi / (xCount - 1)) * 60.0 + (hashRand(seed) - 0.5) * 2.8;
      const bz = -25.6 - row * 6.8 + (hashRand(seed + 1) - 0.5) * 2.6;
      const h = 11.5 + hashRand(seed + 2) * 8.0 + row * 1.2;
      const rScale = 1.0 + hashRand(seed + 3) * 0.55;
      cedarSpecs.push([bx, bz, h, rScale]);
    }
  }

  const cedarTrunkInst = track(
    new THREE.InstancedMesh(cedarTrunkGeo, cedarBarkMat, cedarSpecs.length),
  );
  const cedarBoughInst = track(
    new THREE.InstancedMesh(cedarBoughGeo, cedarBoughSprayMat, cedarSpecs.length * 8),
  );
  cedarTrunkInst.castShadow = true;
  cedarTrunkInst.receiveShadow = true;

  let boughIdx = 0;
  cedarSpecs.forEach(([cx, cz, ch, rSc], idx) => {
    const gy = kyotoGroundY(cx, cz) - 0.25;
    dummyObj.position.set(cx, gy, cz);
    dummyObj.scale.set(rSc, ch, rSc);
    dummyObj.rotation.set(Math.cos(cx * 1.3) * 0.02, 0, Math.sin(cx * 1.7 + cz) * 0.028);
    dummyObj.updateMatrix();
    cedarTrunkInst.setMatrixAt(idx, dummyObj.matrix);

    // 8 radiating feathery evergreen Cryptomeria cedar needle bough sprays in the upper crown!
    for (let ti = 0; ti < 8; ti++) {
      const frac = 0.48 + (ti / 7) * 0.48;
      const bSc = (1.18 - (ti / 7) * 0.42) * (0.84 + rSc * 0.22);
      dummyObj.position.set(cx, gy + ch * frac, cz);
      dummyObj.scale.set(bSc, bSc, bSc);
      dummyObj.rotation.set(0.14 - (ti / 7) * 0.28, cx * 1.7 + ti * 2.39996, 0);
      dummyObj.updateMatrix();
      cedarBoughInst.setMatrixAt(boughIdx++, dummyObj.matrix);
    }
  });
  cedarTrunkInst.instanceMatrix.needsUpdate = true;
  cedarBoughInst.instanceMatrix.needsUpdate = true;
  scene.add(cedarTrunkInst);
  scene.add(cedarBoughInst);

  // =========================================================================
  // DENSE KYOTO BAMBOO GROVES (`竹林` — 18 Groves × 9 Culms = 162 Segmented Culms + Leaf Sprays!)
  // =========================================================================
  const bambooSegGeo = track(new THREE.CylinderGeometry(0.036, 0.046, 6.8, 7));
  bambooSegGeo.translate(0, 3.4, 0);
  const bambooRingGeo = track(new THREE.TorusGeometry(0.044, 0.008, 5, 8));
  bambooRingGeo.rotateX(Math.PI / 2);
  const bambooLeafGeo = track(new THREE.PlaneGeometry(1.75, 1.75));

  const bambooGroves: readonly [number, number][] = [
    [-3.85, -2.6],
    [3.85, -2.9],
    [-3.55, -5.8],
    [3.65, -7.4],
    [-3.75, -13.6],
    [3.75, -15.4],
    [-6.6, -3.8],
    [6.8, -4.6],
    [-7.8, -10.4],
    [7.6, -11.2],
    [-8.4, -18.2],
    [8.4, -17.6],
    [-12.2, -6.5],
    [12.4, -8.2],
    [-13.5, -15.8],
    [13.2, -16.4],
    [-10.8, -25.4],
    [10.8, -25.8],
    // Extra near-flank bamboo groves blanketing 60°–86° oblique sightlines!
    [-5.8, -1.35],
    [5.9, -1.4],
    [-8.6, -1.65],
    [8.8, -1.7],
    [-11.8, -2.2],
    [12.0, -2.4],
    [-15.6, -2.8],
    [15.8, -3.1],
    [-20.4, -4.2],
    [20.6, -4.5],
    [-10.2, -4.8],
    [10.4, -5.2],
    [-16.8, -6.8],
    [17.0, -7.2],
  ];
  const stalksPerGrove = 9;
  const totalStalks = bambooGroves.length * stalksPerGrove;
  const bambooStalkInst = track(new THREE.InstancedMesh(bambooSegGeo, bambooCulmMat, totalStalks));
  const bambooRingInst = track(
    new THREE.InstancedMesh(bambooRingGeo, bambooNodeMat, totalStalks * 5),
  );
  const bambooLeafInst = track(
    new THREE.InstancedMesh(bambooLeafGeo, bambooLeafMat, bambooGroves.length * 6),
  );

  let sIdx = 0;
  let rIdx = 0;
  let blIdx = 0;
  for (const [gx, gz] of bambooGroves) {
    const gy = kyotoGroundY(gx, gz) - 0.14;
    for (let si = 0; si < stalksPerGrove; si++) {
      const ang = (si / stalksPerGrove) * Math.PI * 2 + gx;
      const rad = 0.2 + (si % 3) * 0.34;
      const bx = gx + Math.cos(ang) * rad;
      const bz = gz + Math.sin(ang) * rad;
      const scXZ = 0.85 + (si % 3) * 0.14;
      const scY = 0.88 + (si % 4) * 0.18;
      dummyObj.position.set(bx, gy, bz);
      dummyObj.scale.set(scXZ, scY, scXZ);
      dummyObj.rotation.set(Math.sin(ang) * 0.075, 0, Math.cos(ang) * 0.075);
      dummyObj.updateMatrix();
      bambooStalkInst.setMatrixAt(sIdx++, dummyObj.matrix);

      for (let ni = 1; ni <= 5; ni++) {
        dummyObj.position.set(bx, gy + ni * 1.05 * scY, bz);
        dummyObj.scale.set(scXZ, 1, scXZ);
        dummyObj.rotation.set(0, 0, 0);
        dummyObj.updateMatrix();
        bambooRingInst.setMatrixAt(rIdx++, dummyObj.matrix);
      }
    }
    // Sunlit bamboo foliage sprays crowning each grove
    for (let li = 0; li < 6; li++) {
      const ang = (li / 6) * Math.PI * 2 + gz;
      dummyObj.position.set(
        gx + Math.cos(ang) * 0.65,
        gy + 4.4 + (li % 3) * 0.95,
        gz + Math.sin(ang) * 0.65,
      );
      const lSc = 0.85 + (li % 3) * 0.25;
      dummyObj.scale.set(lSc, lSc, lSc);
      dummyObj.rotation.set(0.25 - (li % 2) * 0.4, ang, (li % 3) * 0.4);
      dummyObj.updateMatrix();
      bambooLeafInst.setMatrixAt(blIdx++, dummyObj.matrix);
    }
  }
  bambooStalkInst.instanceMatrix.needsUpdate = true;
  bambooRingInst.instanceMatrix.needsUpdate = true;
  bambooLeafInst.instanceMatrix.needsUpdate = true;
  scene.add(bambooStalkInst);
  scene.add(bambooRingInst);
  scene.add(bambooLeafInst);

  // =========================================================================
  // 240 LUSH BOTANICAL WOODLAND FERN CLUSTERS (Curved Pinnate Fronds, 1 Draw Call!)
  // =========================================================================
  const fernFrondGeo = track(new THREE.PlaneGeometry(0.32, 0.82, 2, 6));
  {
    const fp = fernFrondGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fp.count; i++) {
      const lx = fp.getX(i);
      const ly = fp.getY(i) + 0.41; // 0 at stem base -> 0.82 at tip
      const t = ly / 0.82;
      // Graceful outward-arching woodland fern curve (rises then bows softly down toward tip!)
      const archY = Math.sin(t * Math.PI * 0.78) * 0.36;
      const reachZ = t * 0.72;
      const cupY = Math.abs(lx) * 0.14;
      fp.setXYZ(i, lx, archY + cupY, reachZ);
    }
    fernFrondGeo.computeVertexNormals();
  }
  const fernClusterCount = 400;
  const fernInst = track(new THREE.InstancedMesh(fernFrondGeo, fernMat, fernClusterCount * 6));
  let fIdx = 0;
  for (let fi = 0; fi < fernClusterCount; fi++) {
    const side = fi % 2 === 0 ? -1 : 1;
    const isNearOblique = fi >= 240;
    const h1 = hashRand(fi * 17 + 13);
    const h2 = hashRand(fi * 29 + 41);
    const fx = isNearOblique ? side * (3.2 + h1 * 24.0) : side * (2.68 + h1 * h1 * 22.0);
    const fz = isNearOblique ? -0.95 - h2 * 8.2 : -1.1 - h2 * 38.0;
    const fy = kyotoGroundY(fx, fz) - 0.04;
    const fScale = 0.65 + hashRand(fi * 43 + 7) * 0.85;
    for (let k = 0; k < 6; k++) {
      dummyObj.position.set(fx, fy, fz);
      dummyObj.scale.setScalar(fScale);
      dummyObj.rotation.set(0, (k / 6) * Math.PI * 2 + h2 * 2.4, 0);
      dummyObj.updateMatrix();
      fernInst.setMatrixAt(fIdx++, dummyObj.matrix);
    }
  }
  fernInst.instanceMatrix.needsUpdate = true;
  scene.add(fernInst);

  // Curved Warm Golden Autumn Forest Mist Veils wrapping gracefully through deeper cedar flanks & rear ridge!
  const forestMistMat = track(
    new THREE.MeshBasicNodeMaterial({
      color: '#d8a264',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  {
    const v = uv().y;
    const vMask = smoothstep(float(0.0), float(0.28), v).mul(smoothstep(float(1.0), float(0.2), v));
    forestMistMat.opacityNode = vMask.mul(0.16);
  }
  for (const [rad, yPos, h] of [
    [26.0, 5.2, 16.0],
    [42.0, 9.0, 24.0],
  ] as const) {
    const fm = new THREE.Mesh(
      track(new THREE.CylinderGeometry(rad, rad, h, 36, 1, true, Math.PI * 0.52, Math.PI * 0.96)),
      forestMistMat,
    );
    fm.position.set(0, yPos, -3.0);
    scene.add(fm);
  }

  // Twin Carved Stone Kitsune (`狐`) Guardian Fox Statues Flanking BOTH Torii Entry & Summit Shrine Courtyard!
  for (const side of [-1, 1]) {
    const kitsuneFront = buildKitsuneGuardianStatue(stoneMat, bibCrimsonMat, track);
    kitsuneFront.position.set(side * 1.62, trailY(-4.15) + 0.02, -4.15);
    kitsuneFront.rotation.y = -side * 0.38;
    kitsuneFront.scale.setScalar(0.84);
    scene.add(kitsuneFront);

    const kitsuneSummit = buildKitsuneGuardianStatue(stoneMat, bibCrimsonMat, track);
    kitsuneSummit.position.set(side * 1.38, trailY(-18.6) + 0.02, -18.6);
    kitsuneSummit.rotation.y = -side * 0.32;
    kitsuneSummit.scale.setScalar(0.88);
    scene.add(kitsuneSummit);
  }

  // 2. 6 Grand Curved Myōjin Torii Gates (`z = -5.6` to `-15.6`, opening cleanly onto the sunlit summit shrine courtyard!)
  const plaqueGeo = track(new THREE.PlaneGeometry(0.54, 0.78));
  const plaqueBackGeo = track(new THREE.BoxGeometry(0.58, 0.82, 0.07));
  const plaqueBackMat = track(
    new THREE.MeshStandardMaterial({ color: '#1b1410', roughness: 0.45, metalness: 0.3 }),
  );

  for (let i = 0; i < 6; i++) {
    const tz = -5.6 - i * 2.0;
    const ty = trailY(tz);
    const gate = new THREE.Group();
    gate.position.set(0, ty, tz);
    gate.scale.setScalar(0.88);

    const verm = new THREE.Mesh(heroGeos.torii_vermilion, toriiVermilionMat);
    verm.castShadow = true;
    verm.receiveShadow = true;
    gate.add(verm);

    const dark = new THREE.Mesh(heroGeos.torii_dark, toriiDarkMat);
    dark.castShadow = true;
    dark.receiveShadow = true;
    gate.add(dark);

    const pBack = new THREE.Mesh(plaqueBackGeo, plaqueBackMat);
    pBack.position.set(0, 3.62, 0.14);
    gate.add(pBack);

    const pFace = new THREE.Mesh(plaqueGeo, plaqueMat);
    pFace.position.set(0, 3.62, 0.18);
    gate.add(pFace);

    scene.add(gate);
  }

  // 3. 6 Carved Kasuga Stone Lanterns with Flickering Warm Fireboxes
  const fireboxGeo = track(new THREE.BoxGeometry(0.24, 0.26, 0.24));
  const lanternLights: { light: THREE.PointLight; phase: number }[] = [];

  for (let i = 0; i < 3; i++) {
    const lz = -3.6 - i * 6.5;
    const ly = trailY(lz);
    for (const side of [-1, 1]) {
      const lx = side * 2.52;
      const lg = new THREE.Group();
      lg.position.set(lx, ly + 0.04, lz);
      lg.scale.setScalar(0.95);

      const stone = new THREE.Mesh(heroGeos.kyoto_lantern_stone, lanternStoneMat);
      stone.castShadow = true;
      stone.receiveShadow = true;
      lg.add(stone);

      const core = new THREE.Mesh(fireboxGeo, fireboxMat);
      core.position.set(0, 1.24, 0);
      lg.add(core);

      if (i < 2) {
        const pt = new THREE.PointLight('#ffb958', 8.5, 6.5, 1.6);
        pt.position.set(0, 1.26, 0);
        lg.add(pt);
        lanternLights.push({ light: pt, phase: i * 1.9 + side });
      }
      scene.add(lg);
    }
  }

  // Extra weathered stone lanterns & miniature vermilion hillside sub-torii nestled deeper in the woods
  // (rewards extreme oblique left/right orbits with authentic Fushimi Inari mountain trail depth!)
  for (const [lx, lz] of [
    [-7.2, -5.4],
    [7.4, -6.2],
    [-9.6, -12.8],
    [9.4, -13.6],
    [-11.8, -21.2],
    [11.6, -21.8],
  ] as const) {
    const lg = new THREE.Group();
    lg.position.set(lx, kyotoGroundY(lx, lz) - 0.08, lz);
    lg.scale.setScalar(0.92);
    lg.add(new THREE.Mesh(heroGeos.kyoto_lantern_stone, lanternStoneMat));
    const core = new THREE.Mesh(fireboxGeo, fireboxMat);
    core.position.set(0, 1.24, 0);
    lg.add(core);
    scene.add(lg);
  }
  for (const [tx, tz, rotY, sc] of [
    [-8.6, -7.8, 0.55, 0.62],
    [8.8, -8.6, -0.52, 0.62],
    [-13.2, -16.5, 0.42, 0.58],
    [13.4, -17.2, -0.46, 0.58],
  ] as const) {
    const subGate = new THREE.Group();
    subGate.position.set(tx, kyotoGroundY(tx, tz) - 0.14, tz);
    subGate.rotation.y = rotY;
    subGate.scale.setScalar(sc);
    subGate.add(new THREE.Mesh(heroGeos.torii_vermilion, toriiVermilionMat));
    subGate.add(new THREE.Mesh(heroGeos.torii_dark, toriiDarkMat));
    scene.add(subGate);
  }

  // =========================================================================
  // 4. 30 HERO BOTANICAL AUTUMN MAPLE TREES + 48 HILLSIDE AUTUMN MAPLES + 104 CANOPY CLUSTERS!
  //    (Crimson, Burnt Vermilion-Orange & Golden Amber blanketing the entire rising valley!)
  // =========================================================================
  const heroMapleSpecs: readonly {
    x: number;
    z: number;
    rotY: number;
    scale: number;
    hue: 'crimson' | 'orange' | 'gold';
  }[] = [
    // Immediate portal flanks strictly behind z = -1.1 so sharp oblique orbits frame dense glowing maples!
    { x: -4.25, z: -1.45, rotY: 0.9, scale: 1.52, hue: 'crimson' },
    { x: 4.3, z: -1.55, rotY: -0.75, scale: 1.55, hue: 'gold' },
    { x: -7.1, z: -1.8, rotY: 1.6, scale: 1.76, hue: 'orange' },
    { x: 7.2, z: -1.9, rotY: -1.3, scale: 1.72, hue: 'crimson' },
    { x: -10.6, z: -1.55, rotY: 0.55, scale: 1.88, hue: 'gold' },
    { x: 10.8, z: -1.65, rotY: -1.15, scale: 1.85, hue: 'orange' },
    { x: -14.8, z: -2.2, rotY: 1.35, scale: 2.02, hue: 'crimson' },
    { x: 15.0, z: -2.35, rotY: -0.65, scale: 1.98, hue: 'gold' },
    { x: -19.2, z: -3.2, rotY: 0.75, scale: 2.1, hue: 'orange' },
    { x: 19.4, z: -3.4, rotY: -1.45, scale: 2.08, hue: 'crimson' },
    { x: -12.6, z: -5.4, rotY: 1.9, scale: 1.95, hue: 'crimson' },
    { x: 12.8, z: -5.6, rotY: -0.45, scale: 1.92, hue: 'gold' },
    // Corridor near & mid flanks (`z = -3.8..-22.5`)
    { x: -3.95, z: -4.2, rotY: 0.45, scale: 1.45, hue: 'crimson' },
    { x: 3.95, z: -5.1, rotY: -1.15, scale: 1.52, hue: 'gold' },
    { x: -5.85, z: -7.2, rotY: 1.35, scale: 1.68, hue: 'orange' },
    { x: 5.75, z: -7.9, rotY: -0.65, scale: 1.62, hue: 'crimson' },
    { x: -9.8, z: -4.8, rotY: 0.35, scale: 1.85, hue: 'gold' },
    { x: 9.8, z: -5.6, rotY: -1.4, scale: 1.82, hue: 'orange' },
    { x: -4.15, z: -9.8, rotY: 1.65, scale: 1.44, hue: 'crimson' },
    { x: 4.25, z: -11.6, rotY: -0.45, scale: 1.56, hue: 'gold' },
    { x: -6.2, z: -13.4, rotY: 0.85, scale: 1.7, hue: 'orange' },
    { x: 6.1, z: -14.8, rotY: -1.45, scale: 1.64, hue: 'gold' },
    { x: -10.8, z: -11.8, rotY: 1.15, scale: 1.92, hue: 'crimson' },
    { x: 11.0, z: -12.4, rotY: -0.95, scale: 1.88, hue: 'orange' },
    { x: -4.25, z: -16.4, rotY: 2.1, scale: 1.55, hue: 'gold' },
    { x: 4.25, z: -17.6, rotY: -0.65, scale: 1.52, hue: 'crimson' },
    { x: -12.2, z: -19.2, rotY: 0.65, scale: 1.95, hue: 'orange' },
    { x: 12.2, z: -19.8, rotY: -1.2, scale: 1.92, hue: 'gold' },
    { x: -4.7, z: -20.8, rotY: 0.55, scale: 1.6, hue: 'crimson' },
    { x: 4.7, z: -21.2, rotY: -1.05, scale: 1.58, hue: 'gold' },
    { x: -7.5, z: -19.2, rotY: 1.75, scale: 1.76, hue: 'orange' },
    { x: 7.5, z: -19.8, rotY: -0.85, scale: 1.72, hue: 'crimson' },
    // Rich autumn maples crowning behind the summit shrine (`z = -25.8..-29.5`)
    { x: -8.8, z: -26.2, rotY: 0.4, scale: 1.88, hue: 'crimson' },
    { x: -3.2, z: -26.8, rotY: 1.3, scale: 1.82, hue: 'gold' },
    { x: 3.4, z: -26.6, rotY: -0.9, scale: 1.85, hue: 'orange' },
    { x: 9.2, z: -26.4, rotY: -1.6, scale: 1.86, hue: 'crimson' },
    { x: -15.4, z: -26.5, rotY: 0.8, scale: 2.05, hue: 'gold' },
    { x: 15.6, z: -26.8, rotY: -0.7, scale: 2.02, hue: 'orange' },
  ];

  for (const ts of heroMapleSpecs) {
    const tg = new THREE.Group();
    tg.position.set(ts.x, kyotoGroundY(ts.x, ts.z) - 0.16, ts.z);
    tg.rotation.y = ts.rotY;
    tg.scale.setScalar(ts.scale);

    const trunk = new THREE.Mesh(heroGeos.kyoto_maple_trunk, barkMat);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    tg.add(trunk);

    const leafMat =
      ts.hue === 'gold'
        ? mapleFoliageGoldMat
        : ts.hue === 'orange'
          ? mapleFoliageOrangeMat
          : mapleFoliageCrimsonMat;
    const leaves = new THREE.Mesh(heroGeos.kyoto_maple_leaves, leafMat);
    leaves.castShadow = true;
    tg.add(leaves);
    scene.add(tg);
  }

  // 4b. 14 Sculpted Blender Japanese Moso Bamboo Groves (raised nodal culms + pointed bamboo leaf sprays!)
  const bambooStalkMat = track(
    new THREE.MeshStandardMaterial({
      color: '#4c7238',
      roughness: 0.44,
      metalness: 0.04,
      vertexColors: true,
    }),
  );
  const mosoBambooLeafMat = track(
    new THREE.MeshStandardMaterial({
      color: '#5f873c',
      emissive: '#1e2e10',
      emissiveIntensity: 0.14,
      roughness: 0.62,
      metalness: 0.0,
      side: THREE.DoubleSide,
      vertexColors: true,
    }),
  );
  const bambooGroveSpecs: readonly [number, number, number, number][] = [
    [-3.45, -3.6, 0.35, 1.05],
    [3.55, -4.1, -0.75, 1.02],
    [-4.95, -6.2, 1.2, 1.18],
    [5.05, -6.8, -1.4, 1.16],
    [-3.75, -8.8, 0.85, 1.08],
    [3.85, -9.4, -0.55, 1.12],
    [-5.4, -12.0, 2.1, 1.24],
    [5.5, -12.8, -1.9, 1.2],
    [-3.95, -15.0, 0.4, 1.12],
    [4.05, -15.6, -0.8, 1.15],
    [-5.8, -18.4, 1.65, 1.26],
    [5.9, -19.0, -1.25, 1.22],
    [-4.8, -23.5, 0.9, 1.28],
    [4.9, -23.8, -1.1, 1.28],
  ];
  for (const [bx, bz, rotY, sc] of bambooGroveSpecs) {
    const bg = new THREE.Group();
    bg.position.set(bx, kyotoGroundY(bx, bz) - 0.14, bz);
    bg.rotation.y = rotY;
    bg.scale.setScalar(sc);
    const stalks = new THREE.Mesh(heroGeos.kyoto_bamboo_stalks, bambooStalkMat);
    stalks.castShadow = true;
    stalks.receiveShadow = true;
    bg.add(stalks);
    const bLeaves = new THREE.Mesh(heroGeos.kyoto_bamboo_leaves, mosoBambooLeafMat);
    bLeaves.castShadow = true;
    bg.add(bLeaves);
    scene.add(bg);
  }

  // 96 Mid/Outer Rising-Hillside Autumn Maple Trees (Instanced Trunks + Layered Translucent Momiji Leaf Spray Cards — ZERO dodecahedrons!)
  const hillMapleTrunkGeo = track(new THREE.CylinderGeometry(0.14, 0.28, 3.8, 7));
  hillMapleTrunkGeo.translate(0, 1.9, 0);
  // Arched curved alpha-cutout momiji foliage canopy spray card (ZERO low-poly faceted balls!)
  const hillSprayGeo = track(new THREE.PlaneGeometry(3.2, 3.2, 2, 2));
  {
    const hp = hillSprayGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < hp.count; i++) {
      const lx = hp.getX(i);
      const ly = hp.getY(i);
      const r2 = (lx * lx + ly * ly) / 5.2;
      hp.setZ(i, -r2 * 0.42);
    }
    hillSprayGeo.computeVertexNormals();
  }
  const hillMapleData: { x: number; z: number; sc: number; hue: 0 | 1 | 2 }[] = [];
  for (let mi = 0; mi < 96; mi++) {
    const isNearFlank = mi >= 64;
    const isRear = mi >= 40 && mi < 64;
    const seed = 1400 + mi * 23;
    let mx: number;
    let mz: number;
    if (isRear) {
      mx = (hashRand(seed) - 0.5) * 62.0;
      mz = -26.5 - hashRand(seed + 1) * 24.0;
    } else if (isNearFlank) {
      const side = mi % 2 === 0 ? -1 : 1;
      mx = side * (6.5 + hashRand(seed) * 34.0);
      mz = -1.1 - hashRand(seed + 1) * 7.8;
    } else {
      const side = mi % 2 === 0 ? -1 : 1;
      mx = side * (10.5 + hashRand(seed) * 28.0);
      mz = -1.5 - hashRand(seed + 1) * 44.0;
    }
    if (!isClearOfTrail(mx, mz, 4.8)) continue;
    hillMapleData.push({
      x: mx,
      z: mz,
      sc: 0.95 + hashRand(seed + 2) * 0.82,
      hue: (mi % 3) as 0 | 1 | 2,
    });
  }
  const hillTrunkInst = track(
    new THREE.InstancedMesh(hillMapleTrunkGeo, hillsideBarkMat, hillMapleData.length),
  );
  const crownMats = [mapleFoliageCrimsonMat, mapleFoliageOrangeMat, mapleFoliageGoldMat] as const;
  const crownLists: {
    pos: [number, number, number];
    sc: [number, number, number];
    rotX: number;
    rotY: number;
    rotZ: number;
  }[][] = [[], [], []];
  hillMapleData.forEach((m, idx) => {
    const gy = kyotoGroundY(m.x, m.z) - 0.25;
    dummyObj.position.set(m.x, gy, m.z);
    dummyObj.scale.setScalar(m.sc);
    dummyObj.rotation.set(0, idx * 1.1, Math.sin(idx * 2.1) * 0.08);
    dummyObj.updateMatrix();
    hillTrunkInst.setMatrixAt(idx, dummyObj.matrix);

    // 5 crossed layered translucent momiji foliage spray fans crowning each hillside maple!
    const targetList = crownLists[m.hue];
    if (targetList) {
      for (const [ox, oy, oz, sx, sy, rx, ryOff, rz] of [
        [0, 4.15, 0, 1.32, 1.12, 0.22, 0.0, 0.08],
        [0.05, 4.05, 0.05, 1.28, 1.08, -0.18, 1.48, -0.1],
        [1.05, 3.45, 0.58, 1.05, 0.92, 0.34, 0.62, -0.22],
        [-0.98, 3.55, -0.48, 1.08, 0.95, -0.28, -0.74, 0.24],
        [0.12, 4.55, -0.22, 1.18, 0.98, 0.72, 2.2, 0.12],
      ] as const) {
        targetList.push({
          pos: [m.x + ox * m.sc, gy + oy * m.sc, m.z + oz * m.sc],
          sc: [sx * m.sc, sy * m.sc, sx * m.sc],
          rotX: rx,
          rotY: idx * 0.9 + ryOff,
          rotZ: rz,
        });
      }
    }
  });
  hillTrunkInst.instanceMatrix.needsUpdate = true;
  scene.add(hillTrunkInst);

  crownLists.forEach((list, hi) => {
    const mat = crownMats[hi];
    if (!mat || list.length === 0) return;
    const inst = track(new THREE.InstancedMesh(hillSprayGeo, mat, list.length));
    list.forEach((item, idx) => {
      dummyObj.position.set(item.pos[0], item.pos[1], item.pos[2]);
      dummyObj.scale.set(item.sc[0], item.sc[1], item.sc[2]);
      dummyObj.rotation.set(item.rotX, item.rotY, item.rotZ);
      dummyObj.updateMatrix();
      inst.setMatrixAt(idx, dummyObj.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    scene.add(inst);
  });

  // Lush Overhanging & Mid-Forest Translucent 7-Lobed Japanese Momiji Canopy Clusters (using high-res mapleSpray!)
  const clusterGeo = hillSprayGeo;
  const clusterMats = [mapleFoliageCrimsonMat, mapleFoliageOrangeMat, mapleFoliageGoldMat] as const;
  const clusterSpecs: [number, number, number, number, 0 | 1 | 2, number][] = [
    // Hero overhanging maple canopy arching over Torii stairs
    [-2.15, 3.65, -2.9, 0.35, 0, 1.0],
    [2.25, 3.55, -3.5, -0.45, 2, 1.0],
    [-3.65, 3.15, -4.8, 0.25, 1, 1.05],
    [3.75, 3.25, -5.2, -0.35, 0, 1.05],
    [-2.4, 4.15, -6.2, 0.28, 2, 1.0],
    [2.3, 4.2, -8.4, -0.32, 0, 1.0],
    [-4.1, 3.75, -9.4, 0.38, 1, 1.1],
    [4.0, 3.85, -10.2, -0.28, 2, 1.1],
    [-2.5, 4.75, -12.6, 0.42, 0, 1.05],
    [2.4, 4.95, -15.2, -0.38, 2, 1.05],
    [-4.4, 4.55, -16.5, 0.3, 1, 1.15],
    [4.4, 4.65, -17.4, -0.4, 0, 1.15],
  ];
  // Dense mid-canopy autumn maple volumes filling left, right, near-oblique flanks & rear summit ridge (strictly z <= -1.0!)
  for (let ci = 0; ci < 180; ci++) {
    const seed = 2200 + ci * 19;
    const isNearFlank = ci >= 120;
    const isRear = ci >= 72 && ci < 120;
    const side = ci % 2 === 0 ? -1 : 1;
    const cx = isRear
      ? (hashRand(seed) - 0.5) * 34.0
      : isNearFlank
        ? side * (4.2 + hashRand(seed) * 24.0)
        : side * (3.6 + hashRand(seed) * 20.5);
    const cz = isRear
      ? -24.0 - hashRand(seed + 1) * 16.0
      : isNearFlank
        ? -1.05 - hashRand(seed + 1) * 7.6
        : -1.4 - hashRand(seed + 1) * 32.0;
    const cy =
      kyotoGroundY(cx, cz) +
      (isRear ? 3.4 + hashRand(seed + 2) * 6.5 : 2.2 + hashRand(seed + 2) * 4.5);
    const rotZ = (hashRand(seed + 3) - 0.5) * 0.9;
    const hue = (ci % 3) as 0 | 1 | 2;
    const sc = (isRear ? 1.25 : 0.95) + hashRand(seed + 4) * 0.72;
    clusterSpecs.push([cx, cy, cz, rotZ, hue, sc]);
  }
  const clusterGroups: [number, number, number, number, number][][] = [[], [], []];
  for (const [ox, oy, oz, rotZ, hue, sc] of clusterSpecs) {
    const bucket = clusterGroups[hue];
    if (!bucket) continue;
    bucket.push([ox, oy, oz, rotZ, sc]);
    bucket.push([ox * 0.97, oy + 0.22, oz - 0.48, rotZ + 0.72, sc * 0.96]);
  }
  clusterGroups.forEach((items, hi) => {
    const mat = clusterMats[hi];
    if (!mat || items.length === 0) return;
    const inst = track(new THREE.InstancedMesh(clusterGeo, mat, items.length));
    items.forEach(([ox, oy, oz, rotZ, sc], idx) => {
      dummyObj.position.set(ox, oy, oz);
      dummyObj.scale.setScalar(sc);
      dummyObj.rotation.set(idx % 2 === 0 ? 0.22 : -0.18, rotZ * 0.85, rotZ * 0.6);
      dummyObj.updateMatrix();
      inst.setMatrixAt(idx, dummyObj.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    scene.add(inst);
  });

  // 5. Detailed Sacred Kyoto Wooden Shrine Pavilion (`本殿`) with Shimenawa Rope, Shide & Suzu Bell!
  //    Framed cleanly at the sunlit summit courtyard (`z = -21.8`, scaled `0.70`) so the entire
  //    curved-eave `irimoya` roof, ridge finials, shimenawa & Kitsune statues read crisply through the Torii corridor!
  const shrineY = trailY(-21.8);
  const shrine = new THREE.Group();
  shrine.position.set(0, shrineY, -21.8);
  shrine.scale.setScalar(0.7);

  const roofTileMat = track(
    new THREE.MeshStandardMaterial({
      color: '#22252b',
      roughness: 0.62,
      metalness: 0.18,
      side: THREE.DoubleSide,
    }),
  );
  const plasterMat = track(new THREE.MeshStandardMaterial({ color: '#c4b69e', roughness: 0.88 }));
  const shojiMat = track(
    new THREE.MeshStandardMaterial({
      color: '#f5dfb4',
      emissive: '#e09438',
      emissiveIntensity: 0.68,
      roughness: 0.45,
    }),
  );
  const goldOrnMat = track(
    new THREE.MeshStandardMaterial({ color: '#c89838', roughness: 0.34, metalness: 0.84 }),
  );
  const shrineVermMat = track(
    new THREE.MeshStandardMaterial({ color: '#a82c18', roughness: 0.72, metalness: 0.04 }),
  );

  const baseMesh = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 0.76, 4.5)), stoneMat);
  baseMesh.position.y = 0.38;
  shrine.add(baseMesh);

  const hallBody = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 3.1, 3.0)), plasterMat);
  hallBody.position.set(0, 2.25, -0.2);
  shrine.add(hallBody);

  const shoji = new THREE.Mesh(track(new THREE.PlaneGeometry(3.2, 2.15)), shojiMat);
  shoji.position.set(0, 1.98, 1.32);
  shrine.add(shoji);
  // Crisp dark cedar kumiko lattice bars across shoji doorway
  for (const sx of [-1.2, -0.4, 0.4, 1.2]) {
    const bar = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 2.18, 0.04)), cedarTimberMat);
    bar.position.set(sx, 1.98, 1.34);
    shrine.add(bar);
  }
  for (const sy of [1.3, 1.98, 2.66]) {
    const bar = new THREE.Mesh(track(new THREE.BoxGeometry(3.24, 0.05, 0.04)), cedarTimberMat);
    bar.position.set(0, sy, 1.34);
    shrine.add(bar);
  }

  const colGeo = track(new THREE.CylinderGeometry(0.115, 0.125, 3.05, 18));
  for (const cx of [-2.4, -1.2, 1.2, 2.4]) {
    const col = new THREE.Mesh(colGeo, shrineVermMat);
    col.position.set(cx, 2.22, 1.55);
    shrine.add(col);
  }
  // Vermilion veranda railing (`高欄` kōran) with brass giboshi finials + wooden entrance stairs (`木階`) + saisen-bako offering box!
  const lintelBeam = new THREE.Mesh(track(new THREE.BoxGeometry(6.2, 0.2, 0.24)), shrineVermMat);
  lintelBeam.position.set(0, 3.45, 1.55);
  shrine.add(lintelBeam);

  // Wooden veranda deck + kōran railings flanking the front entrance
  const verandaDeck = new THREE.Mesh(track(new THREE.BoxGeometry(6.8, 0.14, 1.25)), cedarTimberMat);
  verandaDeck.position.set(0, 0.82, 1.62);
  shrine.add(verandaDeck);
  for (const side of [-1, 1]) {
    const railTop = new THREE.Mesh(track(new THREE.BoxGeometry(2.05, 0.08, 0.1)), shrineVermMat);
    railTop.position.set(side * 2.25, 1.48, 2.18);
    shrine.add(railTop);
    const railMid = new THREE.Mesh(track(new THREE.BoxGeometry(2.05, 0.06, 0.08)), shrineVermMat);
    railMid.position.set(side * 2.25, 1.18, 2.18);
    shrine.add(railMid);
    for (const px of [1.28, 2.25, 3.22]) {
      const rPost = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.72, 0.11)), shrineVermMat);
      rPost.position.set(side * px, 1.18, 2.18);
      shrine.add(rPost);
      const giboshi = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.032, 0.065, 0.14, 10)),
        goldOrnMat,
      );
      giboshi.position.set(side * px, 1.59, 2.18);
      shrine.add(giboshi);
    }
  }
  // 4 carved timber entrance steps (`木階` kizahashi) + slatted wooden saisen-bako offering box!
  for (let st = 0; st < 4; st++) {
    const stair = new THREE.Mesh(track(new THREE.BoxGeometry(2.3, 0.16, 0.34)), cedarTimberMat);
    stair.position.set(0, 0.14 + st * 0.19, 2.95 - st * 0.28);
    shrine.add(stair);
  }
  const saisenBox = new THREE.Mesh(track(new THREE.BoxGeometry(1.55, 0.62, 0.68)), cedarTimberMat);
  saisenBox.position.set(0, 1.18, 1.98);
  shrine.add(saisenBox);
  for (let sl = -2; sl <= 2; sl++) {
    const slat = new THREE.Mesh(track(new THREE.BoxGeometry(1.48, 0.035, 0.055)), shrineVermMat);
    slat.position.set(0, 1.5, 1.98 + sl * 0.11);
    shrine.add(slat);
  }
  // Multi-tiered tokyō wooden roof-eave bracket sets (`斗栱`) atop each vermilion column!
  for (const cx of [-2.4, -1.2, 1.2, 2.4]) {
    const brk1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.14, 0.44)), cedarTimberMat);
    brk1.position.set(cx, 3.6, 1.58);
    shrine.add(brk1);
    const brk2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.12, 0.62)), shrineVermMat);
    brk2.position.set(cx, 3.72, 1.66);
    shrine.add(brk2);
  }

  // Sacred Braided Straw Shimenawa Rope (`しめ縄`) + White Paper Shide (`紙垂`) + Brass Suzu Bell!
  const shimeCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-1.35, 3.22, 1.65),
    new THREE.Vector3(0, 2.94, 1.7),
    new THREE.Vector3(1.35, 3.22, 1.65),
  );
  shrine.add(
    new THREE.Mesh(track(new THREE.TubeGeometry(shimeCurve, 24, 0.11, 12, false)), strawRopeMat),
  );
  const shideGeo = track(new THREE.PlaneGeometry(0.14, 0.34));
  for (const sx of [-0.88, -0.32, 0.32, 0.88]) {
    const shide = new THREE.Mesh(shideGeo, paperWhiteMat);
    shide.position.set(sx, 2.86, 1.72);
    shide.rotation.z = sx * 0.18;
    shrine.add(shide);
  }
  const suzuBell = new THREE.Mesh(track(new THREE.SphereGeometry(0.18, 20, 16)), goldOrnMat);
  suzuBell.position.set(0, 2.74, 1.62);
  shrine.add(suzuBell);
  const bellRope = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.045, 0.045, 1.7, 12)),
    bibCrimsonMat,
  );
  bellRope.position.set(0, 1.82, 1.62);
  shrine.add(bellRope);

  // Sculpted Curved-Eave Japanese Irimoya (`入母屋`) Kawara Tiled Shrine Roof + Tile Ribs + Gold Ridge Finials!
  const buildCurvedRoofSlope = (
    width: number,
    depth: number,
    height: number,
    yBase: number,
    zDir: 1 | -1,
  ) => {
    const nx = 24;
    const nz = 12;
    const geo = track(new THREE.PlaneGeometry(width, depth, nx, nz));
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const ly = pos.getY(i); // +depth/2 = ridge, -depth/2 = eave
      const tSlope = (ly + depth * 0.5) / depth; // 0 = outer eave, 1 = upper ridge
      const xFrac = Math.abs(lx) / (width * 0.5);
      // Graceful traditional Japanese concave roof swoop + upturned corner eaves (`反り`)!
      const swoopY = height * tSlope ** 1.48;
      const cornerLift = xFrac ** 2.4 * (1 - tSlope) * 0.42;
      const zCoord = zDir * ((1 - tSlope) * depth * 0.96);
      const ribWave = Math.sin(lx * 14.0) * 0.024;
      pos.setXYZ(i, lx, yBase + swoopY + cornerLift + ribWave, zCoord);
    }
    if (zDir < 0) {
      // Flip winding for rear slope so normals face outward/upward
      const idx = geo.index;
      if (idx) {
        for (let k = 0; k < idx.count; k += 3) {
          const b = idx.getX(k + 1);
          const c = idx.getX(k + 2);
          idx.setX(k + 1, c);
          idx.setX(k + 2, b);
        }
        idx.needsUpdate = true;
      }
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, roofTileMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  shrine.add(buildCurvedRoofSlope(8.2, 3.1, 2.05, 3.55, 1));
  shrine.add(buildCurvedRoofSlope(8.2, 3.1, 2.05, 3.55, -1));

  // Decorative wooden gable tympanum & projecting eave rafters (`垂木`)
  const gableGeo = track(new THREE.BoxGeometry(6.2, 1.55, 2.4));
  const gable = new THREE.Mesh(gableGeo, cedarTimberMat);
  gable.position.set(0, 4.45, 0);
  shrine.add(gable);

  const eaveRafterGeo = track(new THREE.BoxGeometry(0.08, 0.08, 0.85));
  for (let rx = -3.4; rx <= 3.41; rx += 0.48) {
    const raf = new THREE.Mesh(eaveRafterGeo, cedarTimberMat);
    raf.position.set(rx, 3.54, 2.55);
    raf.rotation.x = 0.34;
    shrine.add(raf);
  }

  // Ornate gold ridge beam (`大棟`) + upturned corner onigawara finials (`鬼瓦`)
  const ridge = new THREE.Mesh(track(new THREE.BoxGeometry(8.35, 0.28, 0.34)), goldOrnMat);
  ridge.position.set(0, 5.72, 0.0);
  shrine.add(ridge);
  for (const gx of [-4.15, 4.15]) {
    const finial = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.18, 0.24, 0.46, 12)),
      goldOrnMat,
    );
    finial.position.set(gx, 5.9, 0);
    finial.rotation.z = gx > 0 ? -0.22 : 0.22;
    shrine.add(finial);
  }

  const shrineGlow = new THREE.PointLight('#f5a64a', 8.5, 11, 1.6);
  shrineGlow.position.set(0, 2.2, 2.2);
  shrine.add(shrineGlow);
  scene.add(shrine);

  // 6. Seamless Wide Forward-Hemisphere Misty Kyoto Mountain & Golden Autumn Sky Dome!
  //    Wraps 195° cleanly in z <= 0 so it NEVER crosses behind portalCam in z > 0 while eliminating ALL horizon cutoffs!
  const kyotoSkyGeo = track(
    new THREE.CylinderGeometry(82, 82, 74, 48, 1, true, Math.PI * 0.46, Math.PI * 1.08),
  );
  const kyotoSkyMat = track(
    new THREE.MeshBasicMaterial({ map: skyTex, fog: false, side: THREE.BackSide }),
  );
  const kyotoSky = new THREE.Mesh(kyotoSkyGeo, kyotoSkyMat);
  kyotoSky.position.set(0, 22.0, -2.0);
  scene.add(kyotoSky);

  const kyotoSkyCap = new THREE.Mesh(
    track(new THREE.CircleGeometry(84, 32)),
    track(new THREE.MeshBasicMaterial({ color: '#4f7ba8', fog: false, side: THREE.DoubleSide })),
  );
  kyotoSkyCap.rotation.x = Math.PI / 2;
  kyotoSkyCap.position.set(0, 58.8, -4.0);
  scene.add(kyotoSkyCap);

  // 7. Volumetric Golden Autumn God Rays (via Engine v2 atmosphere.ts!) streaming diagonally through the Torii forest
  const kyotoGodRayGroup = new THREE.Group();
  const kyotoShafts: { handle: VolumetricLightShaftHandle; baseX: number; phase: number }[] = [];
  const shaftSpecs: readonly [number, number, number][] = [
    [-0.95, -4.4, 0.0],
    [1.15, -8.2, 1.3],
    [-1.15, -12.6, 2.6],
    [0.95, -16.8, 3.9],
  ];
  for (const [bx, bz, ph] of shaftSpecs) {
    const shaft = createVolumetricLightShafts(disposables, {
      shape: 'sheets',
      sheetCount: 4,
      length: 12.2,
      topRadius: 0.45,
      bottomRadius: 2.1,
      color: '#ffd285',
      intensity: 0.21,
      fresnelPower: 1.75,
      axialFade: 1.55,
      noiseScale: 1.15,
      noiseSpeed: 0.22,
      noiseStrength: 0.52,
    });
    const groundY = trailY(bz);
    shaft.aimAt([bx + 4.4, groundY + 10.6, bz + 1.6], [bx - 0.8, groundY - 0.2, bz - 0.6]);
    kyotoGodRayGroup.add(shaft.mesh);
    kyotoShafts.push({ handle: shaft, baseX: shaft.mesh.position.x, phase: ph });
  }
  scene.add(kyotoGodRayGroup);

  // 8. 108 Fallen + 56 Drifting 5-Pointed Autumn Maple Leaves!
  const leafGeo = track(new THREE.PlaneGeometry(0.16, 0.16));
  const leafCrimsonMat = track(
    new THREE.MeshStandardMaterial({
      map: leafCrimsonTex,
      alphaTest: 0.35,
      roughness: 0.65,
      side: THREE.DoubleSide,
    }),
  );
  const leafGoldMat = track(
    new THREE.MeshStandardMaterial({
      map: leafGoldTex,
      alphaTest: 0.35,
      roughness: 0.62,
      side: THREE.DoubleSide,
    }),
  );

  for (let i = 0; i < 108; i++) {
    const fz = 1.6 - (i * 0.24 + ((i * 37) % 10) * 0.05);
    const fx = (hashRand(i * 41 + 9) - 0.5) * (i < 48 ? 4.2 : 12.0);
    const fy = (Math.abs(fx) < 2.2 ? trailY(fz) : kyotoGroundY(fx, fz)) + 0.018;
    const leaf = new THREE.Mesh(leafGeo, i % 2 === 0 ? leafCrimsonMat : leafGoldMat);
    leaf.position.set(fx, fy, fz);
    leaf.rotation.set(-Math.PI / 2, 0, i * 1.25);
    leaf.scale.setScalar(0.85 + (i % 4) * 0.18);
    scene.add(leaf);
  }

  interface DriftingLeaf {
    mesh: THREE.Mesh;
    x0: number;
    z0: number;
    yBase: number;
    speed: number;
    phase: number;
  }

  const driftingLeaves: DriftingLeaf[] = [];
  for (let i = 0; i < 56; i++) {
    const dz = 0.6 - (i / 56) * 24.0;
    const dx = (hashRand(i * 53 + 17) - 0.5) * 9.5;
    const mesh = new THREE.Mesh(leafGeo, i % 3 === 0 ? leafGoldMat : leafCrimsonMat);
    mesh.scale.setScalar(0.92 + (i % 3) * 0.22);
    scene.add(mesh);
    driftingLeaves.push({
      mesh,
      x0: dx,
      z0: dz,
      yBase: Math.abs(dx) < 2.4 ? trailY(dz) : kyotoGroundY(dx, dz),
      speed: 0.34 + (i % 5) * 0.07,
      phase: i * 0.91,
    });
  }

  // 9. Kyoto Golden Afternoon Lighting Rig (rich autumn contrast, ZERO summit bloom wash-out!)
  const kyotoHemi = new THREE.HemisphereLight('#f2cf9a', '#4a301a', 0.72);
  scene.add(kyotoHemi);

  const kyotoSun = new THREE.DirectionalLight('#ffc474', 1.95);
  kyotoSun.position.set(9.5, 13.5, -4.5);
  kyotoSun.target.position.set(0, 0.5, -12.0);
  kyotoSun.castShadow = true;
  kyotoSun.shadow.mapSize.set(1024, 1024);
  kyotoSun.shadow.camera.near = 1;
  kyotoSun.shadow.camera.far = 38;
  kyotoSun.shadow.camera.left = -10;
  kyotoSun.shadow.camera.right = 10;
  kyotoSun.shadow.camera.top = 12;
  kyotoSun.shadow.camera.bottom = -12;
  kyotoSun.shadow.bias = -0.0005;
  scene.add(kyotoSun);
  scene.add(kyotoSun.target);

  const warmBounce = new THREE.PointLight('#f08a38', 11, 16, 1.5);
  warmBounce.position.set(0, 2.8, -6.2);
  scene.add(warmBounce);

  return {
    scene,
    returnPortalMesh,
    returnFrameGroup,
    exitMarker,
    insideCameraPos: [0.0, 1.72, -0.2],
    insideCameraTarget: [0.0, 2.42, -14.5],
    setGodRaysVisible(visible: boolean) {
      kyotoGodRayGroup.visible = visible;
    },
    update(simTime: number) {
      for (const ll of lanternLights) {
        ll.light.intensity = 8.2 + Math.sin(simTime * 5.2 + ll.phase) * 0.9;
      }
      for (const sb of kyotoShafts) {
        sb.handle.update(simTime);
        sb.handle.mesh.position.x = sb.baseX + Math.sin(simTime * 0.35 + sb.phase) * 0.14;
      }
      for (const dl of driftingLeaves) {
        const span = 4.6;
        const drop = (simTime * dl.speed + dl.phase * 1.7) % span;
        const y = dl.yBase + span - drop;
        const swayX = Math.sin(simTime * 1.4 + dl.phase) * 0.48;
        const swayZ = Math.cos(simTime * 1.05 + dl.phase) * 0.25;
        dl.mesh.position.set(dl.x0 + swayX, y, dl.z0 + swayZ);
        dl.mesh.rotation.set(
          simTime * 1.2 + dl.phase,
          simTime * 0.9 + dl.phase * 0.5,
          Math.sin(simTime * 1.8 + dl.phase) * 0.9,
        );
      }
    },
  };
}
