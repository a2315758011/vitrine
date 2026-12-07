import {
  abs,
  clamp,
  float,
  normalWorld,
  positionWorld,
  smoothstep,
  texture,
  vec2,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import {
  createCastConcreteFacadePBR,
  createJapaneseCeramicTilePBR,
  createStripedAwningTexture,
  createTokyoCurtainWallTexture,
  createTokyoNeonSignTexture,
  createTokyoStorefrontInteriorTexture,
  createTokyoWindowInteriorTexture,
} from './textures';

export type TrackDisposable = <T extends { dispose: () => void }>(item: T) => T;

export type FacadeStyle =
  | 'ceramicIvory'
  | 'ceramicCharcoal'
  | 'castConcrete'
  | 'terracottaBrick'
  | 'darkGlass';

export type ShopStyle = 'ramen' | 'izakaya' | 'konbini' | 'cafe';

export interface AnimatedNorenPanel {
  mesh: THREE.Mesh;
  phase: number;
}

export interface AnimatedNeonMat {
  mat: THREE.MeshStandardMaterial;
  base: number;
  phase: number;
}

export interface TokyoArchitectureKit {
  track: TrackDisposable;
  // Shared unit geometries
  unitBox: THREE.BoxGeometry;
  unitCyl: THREE.CylinderGeometry;
  unitPlane: THREE.PlaneGeometry;
  /** 16 UV-cropped 1-bay × 1-floor planes sampling individual rooms from the 4×4 interior atlas */
  windowBayPlanes: THREE.PlaneGeometry[];
  beaconSphere: THREE.SphereGeometry;
  // Shared PBR facade materials
  facadeMats: Record<FacadeStyle, THREE.Material>;
  windowMats: Record<'office' | 'izakaya' | 'bar' | 'residential', THREE.MeshStandardMaterial>;
  shopMats: Record<ShopStyle, THREE.MeshStandardMaterial>;
  curtainMat: THREE.MeshStandardMaterial;
  // Architectural trim & mechanical materials
  granitePlinthMat: THREE.MeshStandardMaterial;
  darkSteelMat: THREE.MeshStandardMaterial;
  galvSteelMat: THREE.MeshStandardMaterial;
  stainlessDuctMat: THREE.MeshStandardMaterial;
  mullionMat: THREE.MeshStandardMaterial;
  acBodyMat: THREE.MeshStandardMaterial;
  acConduitMat: THREE.MeshStandardMaterial;
  frostedGlassMat: THREE.MeshStandardMaterial;
  windowOuterGlassMat: THREE.MeshPhysicalMaterial;
  shutterMat: THREE.MeshStandardMaterial;
  awningMats: THREE.MeshStandardMaterial[];
  norenMats: THREE.MeshStandardMaterial[];
  beaconMat: THREE.MeshBasicMaterial;
  warmUnderglowMat: THREE.MeshBasicMaterial;
  coolUnderglowMat: THREE.MeshBasicMaterial;
  // Animated registries
  norenPanels: AnimatedNorenPanel[];
  neonMats: AnimatedNeonMat[];
}

export function createTokyoArchitectureKit(track: TrackDisposable): TokyoArchitectureKit {
  const tileIvory = track(createJapaneseCeramicTilePBR('ivory'));
  const tileCharcoal = track(createJapaneseCeramicTilePBR('charcoal'));
  const tileTerra = track(createJapaneseCeramicTilePBR('terracotta'));
  const castConc = track(createCastConcreteFacadePBR());
  const curtainTex = track(createTokyoCurtainWallTexture());

  const winOfficeTex = track(createTokyoWindowInteriorTexture('office'));
  const winIzakayaTex = track(createTokyoWindowInteriorTexture('izakaya'));
  const winBarTex = track(createTokyoWindowInteriorTexture('bar'));
  const winResTex = track(createTokyoWindowInteriorTexture('residential'));

  const shopRamenTex = track(createTokyoStorefrontInteriorTexture('ramen'));
  const shopIzakayaTex = track(createTokyoStorefrontInteriorTexture('izakaya'));
  const shopKonbiniTex = track(createTokyoStorefrontInteriorTexture('konbini'));
  const shopCafeTex = track(createTokyoStorefrontInteriorTexture('cafe'));

  const awnCrimsonTex = track(createStripedAwningTexture('#8e1f26', '#d8cfc0'));
  const awnTealTex = track(createStripedAwningTexture('#17505a', '#c4d8dc'));
  const awnNavyTex = track(createStripedAwningTexture('#1b2a4a', '#c9a662'));
  const awnCharcoalTex = track(createStripedAwningTexture('#242934', '#9e522c'));

  /** Fast world-space box-mapped TSL facade material (zero UV stretching, 2 texture fetches per pixel!) */
  const makeWorldFacadeMat = (
    pbr: { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture },
    scaleU: number,
    scaleV: number,
    baseRough: number,
    metal: number,
  ): THREE.MeshStandardNodeMaterial => {
    const mat = track(
      new THREE.MeshStandardNodeMaterial({
        metalness: metal,
      }),
    );
    const wp = positionWorld;
    const nw = abs(normalWorld);
    // Exact box-projected metric UV with a SINGLE texture fetch per map (6× faster than full triplanar + 3D fBM!)
    const wallUV = nw.x
      .greaterThan(nw.z)
      .select(vec2(wp.z.mul(scaleU), wp.y.mul(scaleV)), vec2(wp.x.mul(scaleU), wp.y.mul(scaleV)));
    const boxUV = nw.y
      .greaterThan(float(0.65))
      .select(vec2(wp.x.mul(scaleU), wp.z.mul(scaleU)), wallUV);
    const colTex = texture(pbr.map, boxUV).rgb;
    const rghTex = texture(pbr.roughnessMap, boxUV).r;

    const topShade = nw.y.greaterThan(float(0.65)).select(float(0.74), float(1.0));
    // Realistic nocturnal rain-splash darkening near sidewalk base (`y < 2.2`)
    const baseDamp = smoothstep(float(2.4), float(0.15), wp.y);
    mat.colorNode = colTex.mul(topShade).mul(float(1.0).sub(baseDamp.mul(0.22)));
    mat.roughnessNode = clamp(
      rghTex.mul(baseRough).mul(float(1.0).sub(baseDamp.mul(0.26))),
      float(0.22),
      float(0.95),
    );
    return mat;
  };

  const facadeMats: Record<FacadeStyle, THREE.Material> = {
    ceramicIvory: makeWorldFacadeMat(tileIvory, 0.34, 0.34, 0.92, 0.08),
    ceramicCharcoal: makeWorldFacadeMat(tileCharcoal, 0.34, 0.34, 0.86, 0.16),
    castConcrete: makeWorldFacadeMat(castConc, 0.24, 0.24, 0.96, 0.08),
    terracottaBrick: makeWorldFacadeMat(tileTerra, 0.36, 0.36, 0.94, 0.06),
    darkGlass: track(
      new THREE.MeshStandardMaterial({
        color: '#111b2a',
        roughness: 0.24,
        metalness: 0.72,
      }),
    ),
  };

  // Pre-slice 16 unique 1-bay × 1-floor window interior geometries from the 4×4 window atlas!
  const windowBayPlanes: THREE.PlaneGeometry[] = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const geo = track(new THREE.PlaneGeometry(1, 1));
      const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
      const u0 = col * 0.25 + 0.015;
      const u1 = (col + 1) * 0.25 - 0.015;
      const v0 = row * 0.25 + 0.018;
      const v1 = (row + 1) * 0.25 - 0.018;
      for (let i = 0; i < uvAttr.count; i++) {
        const u = uvAttr.getX(i);
        const v = uvAttr.getY(i);
        uvAttr.setXY(i, u > 0.5 ? u1 : u0, v > 0.5 ? v1 : v0);
      }
      uvAttr.needsUpdate = true;
      windowBayPlanes.push(geo);
    }
  }

  const makeWindowMat = (
    tex: THREE.CanvasTexture,
    emissive: string,
    gain: number,
  ): THREE.MeshStandardMaterial =>
    track(
      new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive,
        emissiveIntensity: gain,
        roughness: 0.18,
        metalness: 0.42,
      }),
    );

  const windowMats = {
    office: makeWindowMat(winOfficeTex, '#eef7ff', 0.92),
    izakaya: makeWindowMat(winIzakayaTex, '#ffe2b8', 0.96),
    bar: makeWindowMat(winBarTex, '#ffd4e6', 0.92),
    residential: makeWindowMat(winResTex, '#fff0d4', 0.84),
  };

  const shopMats: Record<ShopStyle, THREE.MeshStandardMaterial> = {
    ramen: track(
      new THREE.MeshStandardMaterial({
        map: shopRamenTex,
        emissiveMap: shopRamenTex,
        emissive: '#ffd29a',
        emissiveIntensity: 0.92,
        roughness: 0.26,
        metalness: 0.1,
      }),
    ),
    izakaya: track(
      new THREE.MeshStandardMaterial({
        map: shopIzakayaTex,
        emissiveMap: shopIzakayaTex,
        emissive: '#ffbe82',
        emissiveIntensity: 0.88,
        roughness: 0.28,
        metalness: 0.1,
      }),
    ),
    konbini: track(
      new THREE.MeshStandardMaterial({
        map: shopKonbiniTex,
        emissiveMap: shopKonbiniTex,
        emissive: '#e8f6ff',
        emissiveIntensity: 1.05,
        roughness: 0.2,
        metalness: 0.12,
      }),
    ),
    cafe: track(
      new THREE.MeshStandardMaterial({
        map: shopCafeTex,
        emissiveMap: shopCafeTex,
        emissive: '#a8dcff',
        emissiveIntensity: 0.78,
        roughness: 0.24,
        metalness: 0.15,
      }),
    ),
  };

  const curtainMat = track(
    new THREE.MeshStandardMaterial({
      map: curtainTex,
      emissiveMap: curtainTex,
      emissive: '#d6e8ff',
      emissiveIntensity: 0.68,
      roughness: 0.22,
      metalness: 0.54,
    }),
  );

  return {
    track,
    unitBox: track(new THREE.BoxGeometry(1, 1, 1)),
    unitCyl: track(new THREE.CylinderGeometry(0.5, 0.5, 1, 12)),
    unitPlane: track(new THREE.PlaneGeometry(1, 1)),
    windowBayPlanes,
    beaconSphere: track(new THREE.SphereGeometry(0.13, 10, 8)),
    facadeMats,
    windowMats,
    shopMats,
    curtainMat,
    granitePlinthMat: track(
      new THREE.MeshStandardMaterial({ color: '#282e38', roughness: 0.52, metalness: 0.18 }),
    ),
    darkSteelMat: track(
      new THREE.MeshStandardMaterial({ color: '#171c25', roughness: 0.38, metalness: 0.82 }),
    ),
    galvSteelMat: track(
      new THREE.MeshStandardMaterial({ color: '#6b7684', roughness: 0.36, metalness: 0.78 }),
    ),
    stainlessDuctMat: track(
      new THREE.MeshStandardMaterial({ color: '#8a95a4', roughness: 0.28, metalness: 0.86 }),
    ),
    mullionMat: track(
      new THREE.MeshStandardMaterial({ color: '#262f3e', roughness: 0.32, metalness: 0.82 }),
    ),
    acBodyMat: track(
      new THREE.MeshStandardMaterial({ color: '#9ca4ae', roughness: 0.56, metalness: 0.26 }),
    ),
    acConduitMat: track(
      new THREE.MeshStandardMaterial({ color: '#c4cad2', roughness: 0.62, metalness: 0.1 }),
    ),
    frostedGlassMat: track(
      new THREE.MeshStandardMaterial({
        color: '#6e8398',
        roughness: 0.34,
        metalness: 0.2,
        transparent: true,
        opacity: 0.44,
      }),
    ),
    windowOuterGlassMat: track(
      new THREE.MeshPhysicalMaterial({
        color: '#7aa4c8',
        roughness: 0.08,
        metalness: 0.12,
        transparent: true,
        opacity: 0.2,
        clearcoat: 1.0,
      }),
    ),
    shutterMat: track(
      new THREE.MeshStandardMaterial({ color: '#38404d', roughness: 0.46, metalness: 0.68 }),
    ),
    awningMats: [
      track(
        new THREE.MeshStandardMaterial({ map: awnCrimsonTex, roughness: 0.74, metalness: 0.05 }),
      ),
      track(new THREE.MeshStandardMaterial({ map: awnTealTex, roughness: 0.74, metalness: 0.05 })),
      track(new THREE.MeshStandardMaterial({ map: awnNavyTex, roughness: 0.74, metalness: 0.05 })),
      track(
        new THREE.MeshStandardMaterial({ map: awnCharcoalTex, roughness: 0.74, metalness: 0.05 }),
      ),
    ],
    norenMats: [
      track(new THREE.MeshStandardMaterial({ color: '#1b355a', roughness: 0.84 })),
      track(new THREE.MeshStandardMaterial({ color: '#8a1e22', roughness: 0.84 })),
      track(new THREE.MeshStandardMaterial({ color: '#8a5d1c', roughness: 0.84 })),
    ],
    beaconMat: track(new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 0.3, 0.3) })),
    warmUnderglowMat: track(
      new THREE.MeshBasicMaterial({ color: '#ffd9a4', transparent: true, opacity: 0.85 }),
    ),
    coolUnderglowMat: track(
      new THREE.MeshBasicMaterial({ color: '#c8f0ff', transparent: true, opacity: 0.85 }),
    ),
    norenPanels: [],
    neonMats: [],
  };
}

function addBox(
  parent: THREE.Object3D,
  kit: TokyoArchitectureKit,
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(kit.unitBox, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addCyl(
  parent: THREE.Object3D,
  kit: TokyoArchitectureKit,
  mat: THREE.Material,
  radius: number,
  height: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(kit.unitCyl, mat);
  m.scale.set(radius * 2, height, radius * 2);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/** Mounted Japanese exterior AC condenser unit (`室外機`) on steel L-brackets with fan housing & refrigerant pipe */
function addACCondenserUnit(
  parent: THREE.Object3D,
  kit: TokyoArchitectureKit,
  x: number,
  y: number,
  frontZ: number,
): void {
  // Twin galvanized L-brackets anchored into facade wall
  for (const bx of [-0.26, 0.26]) {
    addBox(parent, kit, kit.galvSteelMat, 0.04, 0.04, 0.42, x + bx, y - 0.27, frontZ + 0.19);
    addBox(parent, kit, kit.galvSteelMat, 0.04, 0.34, 0.04, x + bx, y - 0.42, frontZ + 0.02);
    addBox(
      parent,
      kit,
      kit.galvSteelMat,
      0.032,
      0.032,
      0.42,
      x + bx,
      y - 0.39,
      frontZ + 0.18,
      0.62,
    );
  }
  // Main louvered AC housing box
  addBox(parent, kit, kit.acBodyMat, 0.74, 0.52, 0.34, x, y, frontZ + 0.21);
  // Recessed dark circular fan shroud + protective hub
  addCyl(parent, kit, kit.darkSteelMat, 0.19, 0.03, x - 0.11, y, frontZ + 0.38, Math.PI / 2);
  addCyl(parent, kit, kit.galvSteelMat, 0.05, 0.042, x - 0.11, y, frontZ + 0.39, Math.PI / 2);
  // Horizontal fan grille bars
  for (const gy of [-0.1, 0, 0.1]) {
    addBox(parent, kit, kit.galvSteelMat, 0.34, 0.015, 0.018, x - 0.11, y + gy, frontZ + 0.398);
  }
  // Side service valve panel + white insulated refrigerant conduit entering wall
  addBox(parent, kit, kit.shutterMat, 0.16, 0.36, 0.02, x + 0.23, y - 0.02, frontZ + 0.382);
  addCyl(parent, kit, kit.acConduitMat, 0.032, 0.48, x + 0.41, y + 0.06, frontZ + 0.12);
  addCyl(
    parent,
    kit,
    kit.acConduitMat,
    0.032,
    0.16,
    x + 0.38,
    y + 0.29,
    frontZ + 0.06,
    Math.PI / 2,
  );
}

/** 3D projecting steel & frosted-glass Japanese urban balcony (`バルコニー`) */
function addBalcony(
  parent: THREE.Object3D,
  kit: TokyoArchitectureKit,
  x: number,
  y: number,
  frontZ: number,
  width: number,
  useFrostedGlass: boolean,
): void {
  const depth = 0.74;
  // Concrete/steel cantilevered balcony deck slab + underside drip trim
  addBox(parent, kit, kit.granitePlinthMat, width, 0.13, depth, x, y, frontZ + depth * 0.5);
  addBox(parent, kit, kit.darkSteelMat, width + 0.04, 0.045, 0.06, x, y + 0.07, frontZ + depth);

  const railH = 0.96;
  // Top handrail & lower bar
  addBox(parent, kit, kit.galvSteelMat, width, 0.045, 0.05, x, y + railH, frontZ + depth - 0.03);
  addBox(parent, kit, kit.darkSteelMat, width, 0.035, 0.04, x, y + 0.18, frontZ + depth - 0.03);

  // Side return railings
  for (const s of [-1, 1]) {
    const sx = x + s * (width * 0.5 - 0.025);
    addBox(parent, kit, kit.galvSteelMat, 0.04, 0.045, depth, sx, y + railH, frontZ + depth * 0.5);
    addBox(
      parent,
      kit,
      kit.darkSteelMat,
      0.045,
      railH,
      0.045,
      sx,
      y + railH * 0.5,
      frontZ + depth - 0.03,
    );
  }

  if (useFrostedGlass) {
    // Modern frosted-acrylic/glass Tokyo apartment balcony balustrade with vertical dividers
    addBox(
      parent,
      kit,
      kit.frostedGlassMat,
      width - 0.12,
      railH - 0.22,
      0.024,
      x,
      y + 0.18 + (railH - 0.22) * 0.5,
      frontZ + depth - 0.045,
    );
    const divs = Math.max(2, Math.round(width / 1.15));
    for (let i = 1; i < divs; i++) {
      const px = x - width * 0.5 + (i / divs) * width;
      addBox(
        parent,
        kit,
        kit.darkSteelMat,
        0.038,
        railH - 0.06,
        0.04,
        px,
        y + railH * 0.5,
        frontZ + depth - 0.03,
      );
    }
  } else {
    // Classic Shinjuku vertical steel picket balusters
    const pickets = Math.max(5, Math.round(width / 0.28));
    for (let i = 1; i < pickets; i++) {
      const px = x - width * 0.5 + (i / pickets) * width;
      addBox(
        parent,
        kit,
        kit.darkSteelMat,
        0.022,
        railH - 0.16,
        0.022,
        px,
        y + 0.16 + (railH - 0.16) * 0.5,
        frontZ + depth - 0.03,
      );
    }
  }
}

/** Exterior steel emergency fire escape staircase (`非常階段`) climbing the building flank */
function addExteriorFireEscape(
  parent: THREE.Object3D,
  kit: TokyoArchitectureKit,
  x: number,
  frontZ: number,
  baseY: number,
  floorH: number,
  numFloors: number,
): void {
  const landW = 1.15;
  const landD = 0.72;
  // Twin vertical structural corner posts
  for (const px of [-landW * 0.48, landW * 0.48]) {
    addBox(
      parent,
      kit,
      kit.darkSteelMat,
      0.055,
      numFloors * floorH,
      0.055,
      x + px,
      baseY + numFloors * floorH * 0.5,
      frontZ + landD,
    );
  }
  for (let f = 0; f < numFloors; f++) {
    const fy = baseY + f * floorH;
    // Steel landing grate & safety rail
    addBox(parent, kit, kit.darkSteelMat, landW, 0.07, landD, x, fy, frontZ + landD * 0.5);
    addBox(parent, kit, kit.galvSteelMat, landW, 0.038, 0.038, x, fy + 0.92, frontZ + landD);
    addBox(parent, kit, kit.darkSteelMat, landW, 0.03, 0.03, x, fy + 0.48, frontZ + landD);

    // Diagonal steel stair flight connecting floor f to f+1
    if (f < numFloors - 1) {
      const dir = f % 2 === 0 ? 1 : -1;
      const diagLen = Math.hypot(landW * 0.86, floorH);
      const tilt = Math.atan2(landW * 0.86, floorH) * dir;
      for (const sz of [0.22, 0.58]) {
        addBox(
          parent,
          kit,
          kit.darkSteelMat,
          0.08,
          diagLen,
          0.035,
          x,
          fy + floorH * 0.5,
          frontZ + sz,
          0,
          0,
          tilt,
        );
      }
      // Diagonal stair handrail
      addBox(
        parent,
        kit,
        kit.galvSteelMat,
        0.032,
        diagLen,
        0.032,
        x,
        fy + floorH * 0.5 + 0.75,
        frontZ + 0.62,
        0,
        0,
        tilt,
      );
    }
  }
}

export interface ArticulatedBuildingSpec {
  width: number;
  depth: number;
  floors: number; // total floors including ground floor (3..9)
  floorHeight?: number;
  style: FacadeStyle;
  windowVariant: 'office' | 'izakaya' | 'bar' | 'residential';
  shopStyle: ShopStyle;
  awningIndex: number;
  hasNoren?: boolean;
  hasBalconies?: boolean;
  hasFireEscape?: boolean;
  hasExhaustDuct?: boolean;
  hasWaterTank?: boolean;
  hasRoofBillboard?: boolean;
  roofBillboardText?: string[];
  roofBillboardBorder?: string;
  fasciaText?: string[];
  fasciaBg?: string;
  fasciaBorder?: string;
  /** Keep center upper facade flush for the hero Shibuya LED billboard & fascia sign */
  reserveBillboardBand?: boolean;
  /** Add recessed side-street windows on the +X or -X end wall for T-junction corner buildings */
  cornerReturnSide?: -1 | 1;
  /** Simplify mechanical micro-clutter on far cross-avenue buildings for crisp perf */
  detailLevel?: 'hero' | 'mid';
  seed: number;
}

/**
 * Builds a richly articulated, multi-story Japanese urban building (`雑居ビル` / commercial block)
 * centered at X=0, Z=0 with its primary streetfront facade at Z = +depth / 2 facing +Z.
 */
export function buildTokyoArticulatedBuilding(
  kit: TokyoArchitectureKit,
  spec: ArticulatedBuildingSpec,
): THREE.Group {
  const g = new THREE.Group();
  const w = spec.width;
  const d = spec.depth;
  const groundH = 3.45;
  const floorH = spec.floorHeight ?? 2.8;
  const upperFloors = Math.max(2, spec.floors - 1);
  const totalH = groundH + upperFloors * floorH;
  const frontZ = d * 0.5;
  const facadeMat = kit.facadeMats[spec.style];
  const detail = spec.detailLevel ?? 'hero';

  // -------------------------------------------------------------------------
  // 1. Structural Massing Core (recessed behind ground storefront & upper piers!)
  // -------------------------------------------------------------------------
  const upperDepth = d - 0.24;
  // Upper building body recessed 0.24m behind the front pilaster plane for true architectural relief
  const upperBody = addBox(
    g,
    kit,
    facadeMat,
    w,
    upperFloors * floorH,
    upperDepth,
    0,
    groundH + upperFloors * floorH * 0.5,
    -0.12,
  );
  upperBody.receiveShadow = true;

  // Ground-floor structural core recessed 0.62m behind front pier plane to carve a real 3D shop alcove!
  const groundRecess = detail === 'hero' ? 0.62 : 0.42;
  addBox(
    g,
    kit,
    kit.granitePlinthMat,
    w - 0.08,
    groundH,
    d - groundRecess,
    0,
    groundH * 0.5,
    -groundRecess * 0.5,
  );

  // Left & Right 3D Structural Granite/Tile Ground-Floor Piers (`柱`) + Lower Plinth Kickplate
  const pierW = Math.min(0.68, w * 0.13);
  for (const s of [-1, 1]) {
    addBox(
      g,
      kit,
      facadeMat,
      pierW,
      groundH,
      groundRecess + 0.14,
      s * (w * 0.5 - pierW * 0.5),
      groundH * 0.5,
      frontZ - (groundRecess + 0.14) * 0.5 + 0.06,
    );
    // Dark polished granite plinth base collar
    addBox(
      g,
      kit,
      kit.granitePlinthMat,
      pierW + 0.06,
      0.55,
      groundRecess + 0.2,
      s * (w * 0.5 - pierW * 0.5),
      0.275,
      frontZ - (groundRecess + 0.14) * 0.5 + 0.06,
    );
  }
  // Upper ground-floor fascia header beam & roller-shutter housing box (`シャッターボックス`)
  addBox(g, kit, kit.granitePlinthMat, w + 0.06, 0.54, 0.46, 0, groundH - 0.27, frontZ - 0.16);
  addBox(g, kit, kit.shutterMat, w - pierW * 1.9, 0.28, 0.26, 0, 2.86, frontZ - 0.18);

  // -------------------------------------------------------------------------
  // 2. Deeply Recessed Ground-Floor Illuminated Shopfront + 3D Mullions + Awning + Noren!
  // -------------------------------------------------------------------------
  const shopW = w - pierW * 2 - 0.08;
  const shopH = 2.52;
  const shopZ = frontZ - groundRecess + 0.03;

  // Backlit shopfront interior room plane set deeply inside the alcove
  const shopFace = new THREE.Mesh(kit.unitPlane, kit.shopMats[spec.shopStyle]);
  shopFace.scale.set(shopW, shopH, 1);
  shopFace.position.set(0, 0.22 + shopH * 0.5, shopZ);
  g.add(shopFace);

  // Recessed ceiling light strip inside the shop alcove for real under-lintel illumination
  addBox(
    g,
    kit,
    spec.shopStyle === 'konbini' || spec.shopStyle === 'cafe'
      ? kit.coolUnderglowMat
      : kit.warmUnderglowMat,
    shopW * 0.88,
    0.05,
    0.16,
    0,
    2.71,
    frontZ - groundRecess * 0.48,
  );

  // 3D storefront glazing mullions, sliding door frame & dark metallic sill/threshold
  addBox(g, kit, kit.darkSteelMat, shopW + 0.04, 0.09, 0.2, 0, 0.22, shopZ + 0.08);
  addBox(g, kit, kit.darkSteelMat, shopW + 0.04, 0.08, 0.18, 0, 2.72, shopZ + 0.08);
  const doorBays = Math.max(3, Math.round(shopW / 1.18));
  for (let i = 0; i <= doorBays; i++) {
    const mx = -shopW * 0.5 + (i / doorBays) * shopW;
    addBox(g, kit, kit.mullionMat, 0.075, shopH, 0.14, mx, 0.22 + shopH * 0.5, shopZ + 0.08);
  }
  // Horizontal transom bar + stainless entrance door push handle
  addBox(g, kit, kit.mullionMat, shopW, 0.06, 0.12, 0, 2.18, shopZ + 0.08);
  addCyl(g, kit, kit.galvSteelMat, 0.018, 0.52, -shopW * 0.14, 1.18, shopZ + 0.18);

  // Illuminated horizontal shop fascia signboard (`ファサード看板`)
  if (spec.fasciaText && spec.fasciaText.length > 0) {
    const fasciaTex = kit.track(
      createTokyoNeonSignTexture(
        spec.fasciaText,
        spec.fasciaBg ?? '#1c0c12',
        '#fff5e6',
        spec.fasciaBorder ?? '#ff6a38',
        false,
      ),
    );
    const fasciaMat = kit.track(
      new THREE.MeshStandardMaterial({
        map: fasciaTex,
        emissiveMap: fasciaTex,
        emissive: '#ffffff',
        emissiveIntensity: 1.15,
        roughness: 0.26,
      }),
    );
    const fW = Math.min(shopW * 0.94, 4.2);
    addBox(g, kit, kit.darkSteelMat, fW + 0.12, 0.58, 0.18, 0, 3.16, frontZ + 0.12);
    const fPlane = new THREE.Mesh(kit.unitPlane, fasciaMat);
    fPlane.scale.set(fW, 0.5, 1);
    fPlane.position.set(0, 3.16, frontZ + 0.22);
    g.add(fPlane);
    kit.neonMats.push({ mat: fasciaMat, base: 1.15, phase: spec.seed * 1.17 });
  }

  // Protruding Sloped Shop Awning (`テント庇`) with diagonal steel support tie-rods & valance
  const awnW = shopW + 0.28;
  const awnDepth = detail === 'hero' ? 1.02 : 0.85;
  const awnMat = kit.awningMats[spec.awningIndex % kit.awningMats.length] ?? kit.awningMats[0];
  if (awnMat) {
    addBox(g, kit, awnMat, awnW, 0.09, awnDepth, 0, 2.82, frontZ + awnDepth * 0.44, 0.28);
    // Front valance lip & gutter bar
    addBox(g, kit, awnMat, awnW, 0.2, 0.04, 0, 2.58, frontZ + awnDepth * 0.9);
    addBox(g, kit, kit.darkSteelMat, awnW + 0.04, 0.045, 0.055, 0, 2.68, frontZ + awnDepth * 0.92);
    if (detail === 'hero') {
      // Angled steel tension rods anchoring awning eave back up to upper wall
      for (const tx of [-awnW * 0.42, awnW * 0.42]) {
        addCyl(g, kit, kit.darkSteelMat, 0.015, 0.88, tx, 2.98, frontZ + awnDepth * 0.44, -0.78);
      }
    }
  }

  // Traditional Swaying Split Japanese Noren Curtains (`暖簾`) hanging on horizontal pole!
  if (spec.hasNoren && detail === 'hero') {
    const nMat = kit.norenMats[spec.seed % kit.norenMats.length] ?? kit.norenMats[0];
    const nCount = Math.min(5, Math.max(3, Math.floor(shopW / 0.72)));
    const spanW = nCount * 0.62;
    addCyl(g, kit, kit.galvSteelMat, 0.016, spanW + 0.2, 0, 2.58, frontZ + 0.56, 0, 0, Math.PI / 2);
    if (nMat) {
      for (let ni = 0; ni < nCount; ni++) {
        const nx = -spanW * 0.5 + (ni + 0.5) * 0.62;
        const panel = addBox(g, kit, nMat, 0.54, 0.64, 0.024, nx, 2.24, frontZ + 0.56);
        kit.norenPanels.push({ mesh: panel, phase: spec.seed * 1.7 + ni * 0.68 });
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3. Articulated Upper Floors: Deeply Recessed Windows, 3D Piers, Ledges, Balconies!
  // -------------------------------------------------------------------------
  const bays = Math.max(2, Math.round(w / 1.85));
  const bayW = (w - 0.44) / bays;
  const winMat = kit.windowMats[spec.windowVariant];

  // Full-height vertical structural pilasters/columns framing the window grid (creates deep 3D parallax!)
  for (let b = 0; b <= bays; b++) {
    const px = -w * 0.5 + 0.22 + b * bayW;
    const isEdge = b === 0 || b === bays;
    const colW = isEdge ? 0.36 : 0.22;
    const colD = isEdge ? 0.34 : 0.28;
    addBox(
      g,
      kit,
      facadeMat,
      colW,
      upperFloors * floorH + 0.1,
      colD,
      px,
      groundH + upperFloors * floorH * 0.5,
      frontZ - colD * 0.5 + 0.08,
    );
  }

  for (let f = 0; f < upperFloors; f++) {
    const fy = groundH + f * floorH;
    // Skip protruding elements right inside the reserved Shibuya LED billboard & 2F sign zone
    const inBillboardZone = Boolean(spec.reserveBillboardBand) && fy >= 3.4 && fy <= 8.8;

    // Projecting 3D horizontal floor spandrel slab & drip ledge (`庇`)
    addBox(g, kit, facadeMat, w + 0.08, 0.34, 0.36, 0, fy + 0.14, frontZ - 0.04);
    addBox(g, kit, kit.mullionMat, w + 0.12, 0.055, 0.4, 0, fy + 0.32, frontZ - 0.02);

    // Deeply recessed glowing interior window bays (`z = frontZ - 0.21`) — TRUE 1:1 single-story scale per bay!
    const winH = floorH - 0.56;
    const winY = fy + 0.38 + winH * 0.5;
    const winW = w - 0.56;

    for (let b = 0; b < bays; b++) {
      const bayCenterX = -w * 0.5 + 0.22 + (b + 0.5) * bayW;
      const cellIdx = (spec.seed * 7 + f * 5 + b * 3) % kit.windowBayPlanes.length;
      const bayGeo = kit.windowBayPlanes[cellIdx] ?? kit.unitPlane;
      const bayPane = new THREE.Mesh(bayGeo, winMat);
      bayPane.scale.set(bayW - 0.18, winH, 1);
      bayPane.position.set(bayCenterX, winY, frontZ - 0.21);
      g.add(bayPane);
    }

    // Subtle reflective outer glazing slightly proud of interior backdrop for layered depth
    if (detail === 'hero') {
      const glassPane = new THREE.Mesh(kit.unitPlane, kit.windowOuterGlassMat);
      glassPane.scale.set(winW, winH, 1);
      glassPane.position.set(0, winY, frontZ - 0.13);
      g.add(glassPane);
    }

    // Optional finished side-street corner return windows facing the T-junction cross-avenue!
    if (spec.cornerReturnSide) {
      const sideS = spec.cornerReturnSide;
      const sideX = sideS * (w * 0.5 + 0.015);
      addBox(g, kit, facadeMat, 0.24, 0.3, d * 0.88, sideS * (w * 0.5 - 0.04), fy + 0.14, -0.1);
      for (const bz of [-d * 0.22, d * 0.18]) {
        const cellIdx = (spec.seed * 11 + f * 7 + (bz > 0 ? 5 : 2)) % kit.windowBayPlanes.length;
        const sidePane = new THREE.Mesh(kit.windowBayPlanes[cellIdx] ?? kit.unitPlane, winMat);
        sidePane.scale.set(d * 0.32, winH * 0.92, 1);
        sidePane.position.set(sideX, winY, bz);
        sidePane.rotation.y = sideS * (Math.PI / 2);
        g.add(sidePane);
        addBox(g, kit, kit.mullionMat, 0.1, 0.05, d * 0.34, sideX, fy + 0.38, bz);
        addBox(g, kit, kit.mullionMat, 0.1, 0.05, d * 0.34, sideX, fy + floorH - 0.24, bz);
      }
    }

    // Crisp 3D recessed window frame mullions, horizontal transom & extruded aluminum sill
    if (!inBillboardZone) {
      addBox(g, kit, kit.mullionMat, winW, 0.06, 0.18, 0, fy + 0.38, frontZ - 0.13);
      addBox(g, kit, kit.mullionMat, winW, 0.05, 0.14, 0, fy + floorH - 0.22, frontZ - 0.14);
      addBox(g, kit, kit.mullionMat, winW, 0.04, 0.1, 0, winY + winH * 0.18, frontZ - 0.14);

      for (let b = 0; b < bays; b++) {
        const cx = -w * 0.5 + 0.22 + (b + 0.5) * bayW;
        addBox(g, kit, kit.mullionMat, 0.045, winH, 0.1, cx, winY, frontZ - 0.14);
      }

      // 3D Projecting Balconies on alternating / selected floors
      if (spec.hasBalconies && f < upperFloors - 1 && (f + spec.seed) % 2 === 0) {
        const balW = detail === 'hero' ? Math.min(w - 0.65, w * 0.78) : w - 0.9;
        addBalcony(g, kit, 0, fy + 0.04, frontZ + 0.05, balW, (spec.seed + f) % 3 === 0);
      }

      // Louvered AC Condenser Units (`室外機`) mounted on wall brackets
      if (detail === 'hero' && (f + spec.seed) % 2 === 1 && f < 4) {
        const sideSign = (f + spec.seed) % 4 < 2 ? -1 : 1;
        const acX = sideSign * (w * 0.5 - 0.72);
        addACCondenserUnit(g, kit, acX, fy + 0.72, frontZ + 0.04);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 4. Exterior Pipes, Kitchen Exhaust Ducts, Fire Escapes & Electrical Meters
  // -------------------------------------------------------------------------
  if (detail === 'hero') {
    // Vertical galvanized rainwater downspout (`雨樋`) + wall clamp collars
    const pipeX = (spec.seed % 2 === 0 ? -1 : 1) * (w * 0.5 - 0.14);
    addCyl(g, kit, kit.galvSteelMat, 0.048, totalH - 0.4, pipeX, totalH * 0.5 + 0.2, frontZ + 0.12);
    for (let cy = 1.6; cy < totalH; cy += 2.6) {
      addBox(g, kit, kit.darkSteelMat, 0.14, 0.05, 0.16, pipeX, cy, frontZ + 0.08);
    }

    // Chunky stainless steel kitchen exhaust vent duct (`排気ダクト`) with bolted flanges!
    if (spec.hasExhaustDuct) {
      const ductX = -pipeX * 0.94;
      addCyl(
        g,
        kit,
        kit.stainlessDuctMat,
        0.16,
        totalH - 2.6,
        ductX,
        (totalH + 2.6) * 0.5,
        frontZ + 0.18,
      );
      for (let dy = 3.2; dy < totalH; dy += 2.4) {
        addCyl(g, kit, kit.darkSteelMat, 0.185, 0.05, ductX, dy, frontZ + 0.18);
      }
      // Rooftop gooseneck exhaust cap
      addBox(g, kit, kit.stainlessDuctMat, 0.42, 0.36, 0.48, ductX, totalH + 0.2, frontZ + 0.12);
    }

    // Exterior Steel Emergency Fire Escape (`非常階段`)
    if (spec.hasFireEscape && upperFloors >= 3) {
      const feSide = spec.seed % 2 === 0 ? 1 : -1;
      addExteriorFireEscape(
        g,
        kit,
        feSide * (w * 0.5 - 0.85),
        frontZ + 0.06,
        groundH + 0.1,
        floorH,
        Math.min(4, upperFloors - 1),
      );
    }

    // Lower-wall electrical meter box & riser conduit on ground pier
    const meterX = (spec.seed % 2 === 0 ? 1 : -1) * (w * 0.5 - pierW * 0.5);
    addBox(g, kit, kit.shutterMat, 0.34, 0.48, 0.14, meterX, 1.42, frontZ + 0.08);
    addCyl(g, kit, kit.galvSteelMat, 0.022, 1.3, meterX + 0.08, 0.72, frontZ + 0.08);
  }

  // -------------------------------------------------------------------------
  // 5. Articulated Rooftop Parapet, Penthouse, Water Tank, HVAC & Billboard Truss!
  // -------------------------------------------------------------------------
  const roofY = totalH;
  const paraH = 0.82;
  // Perimeter rooftop parapet walls + dark steel coping caps
  addBox(g, kit, facadeMat, w + 0.12, paraH, 0.28, 0, roofY + paraH * 0.5, frontZ - 0.06);
  addBox(g, kit, kit.darkSteelMat, w + 0.18, 0.09, 0.36, 0, roofY + paraH + 0.04, frontZ - 0.06);
  for (const s of [-1, 1]) {
    addBox(g, kit, facadeMat, 0.26, paraH, d, s * (w * 0.5 - 0.08), roofY + paraH * 0.5, 0);
  }

  // Stepped elevator machine-room penthouse (`塔屋`)
  const phW = Math.min(w * 0.46, 3.1);
  const phH = 2.1 + (spec.seed % 3) * 0.45;
  const phX = (spec.seed % 2 === 0 ? -1 : 1) * (w * 0.18);
  addBox(g, kit, facadeMat, phW, phH, Math.min(d * 0.58, 2.6), phX, roofY + phH * 0.5, -d * 0.12);
  addBox(
    g,
    kit,
    kit.darkSteelMat,
    phW + 0.12,
    0.12,
    Math.min(d * 0.58, 2.6) + 0.12,
    phX,
    roofY + phH + 0.05,
    -d * 0.12,
  );

  // Rooftop elevated water tank (`高架水槽`) on steel frame legs
  if (spec.hasWaterTank) {
    const wtX = -phX * 0.95;
    const wtZ = -d * 0.08;
    for (const lx of [-0.45, 0.45]) {
      for (const lz of [-0.45, 0.45]) {
        addBox(g, kit, kit.darkSteelMat, 0.08, 1.35, 0.08, wtX + lx, roofY + 0.68, wtZ + lz);
      }
    }
    addBox(g, kit, kit.acBodyMat, 1.28, 1.15, 1.28, wtX, roofY + 1.85, wtZ);
    addBox(g, kit, kit.galvSteelMat, 1.34, 0.1, 1.34, wtX, roofY + 2.46, wtZ);
  }

  // Rooftop HVAC chiller units
  addBox(g, kit, kit.galvSteelMat, 1.15, 0.78, 0.92, -phX * 0.35, roofY + 0.42, frontZ - 0.92);
  addCyl(g, kit, kit.darkSteelMat, 0.28, 0.06, -phX * 0.35, roofY + 0.84, frontZ - 0.92);

  // Rooftop Steel-Truss Illuminated Billboard (`屋上広告塔`)
  if (spec.hasRoofBillboard && spec.roofBillboardText && spec.roofBillboardText.length > 0) {
    const rbW = Math.min(w * 0.86, 5.2);
    const rbH = 1.65;
    const rbY = roofY + paraH + 1.18;
    const rbZ = frontZ - 0.38;

    // Steel truss legs & diagonal cross-bracing
    for (const lx of [-rbW * 0.42, 0, rbW * 0.42]) {
      addBox(
        g,
        kit,
        kit.darkSteelMat,
        0.1,
        rbH + 1.1,
        0.1,
        lx,
        roofY + paraH + (rbH + 0.7) * 0.5,
        rbZ - 0.12,
      );
      addBox(g, kit, kit.darkSteelMat, 0.07, 1.5, 0.07, lx, roofY + paraH + 0.55, rbZ - 0.62, 0.55);
    }
    addBox(g, kit, kit.darkSteelMat, rbW + 0.18, rbH + 0.18, 0.22, 0, rbY, rbZ);

    const rbTex = kit.track(
      createTokyoNeonSignTexture(
        spec.roofBillboardText,
        '#091224',
        '#f4fbff',
        spec.roofBillboardBorder ?? '#38e4ff',
        false,
      ),
    );
    const rbMat = kit.track(
      new THREE.MeshStandardMaterial({
        map: rbTex,
        emissiveMap: rbTex,
        emissive: '#ffffff',
        emissiveIntensity: 1.35,
        roughness: 0.25,
      }),
    );
    const rbScreen = new THREE.Mesh(kit.unitPlane, rbMat);
    rbScreen.scale.set(rbW, rbH, 1);
    rbScreen.position.set(0, rbY, rbZ + 0.12);
    g.add(rbScreen);
    kit.neonMats.push({ mat: rbMat, base: 1.35, phase: spec.seed * 2.13 });
  }

  // Tall antenna spire + red aviation warning beacon on higher blocks
  if (totalH >= 16.5) {
    addCyl(g, kit, kit.darkSteelMat, 0.04, 3.2, phX, roofY + phH + 1.6, -d * 0.12);
    const beacon = new THREE.Mesh(kit.beaconSphere, kit.beaconMat);
    beacon.position.set(phX, roofY + phH + 3.25, -d * 0.12);
    g.add(beacon);
  }

  return g;
}

export interface ProjectingNeonSignSpec {
  chars: string[];
  bg: string;
  fg: string;
  border: string;
  vertical: boolean;
  pos: [number, number, number];
  size: [number, number];
  emissiveGain: number;
  /** Direction vector from sign center toward the wall it bolts onto: -1/+1 along X, or 'backZ' for -Z wall */
  anchorDir: -1 | 1 | 'backZ' | 'frontZ';
  rotY?: number;
}

/** Projecting illuminated Japanese signboard (`袖看板`) mounted on a 3D twin-strut steel truss frame */
export function buildTokyoProjectingSign(
  kit: TokyoArchitectureKit,
  spec: ProjectingNeonSignSpec,
  phaseIndex: number,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
  if (spec.rotY) g.rotation.y = spec.rotY;

  const tex = kit.track(
    createTokyoNeonSignTexture(spec.chars, spec.bg, spec.fg, spec.border, spec.vertical),
  );
  const mat = kit.track(
    new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: '#ffffff',
      emissiveIntensity: spec.emissiveGain,
      roughness: 0.24,
    }),
  );

  const [sw, sh] = spec.size;
  const depth = 0.18;
  const boxGeo = kit.track(new THREE.BoxGeometry(sw, sh, depth));
  const mesh = new THREE.Mesh(boxGeo, [
    kit.darkSteelMat,
    kit.darkSteelMat,
    kit.darkSteelMat,
    kit.darkSteelMat,
    mat,
    mat,
  ]);
  g.add(mesh);

  // Outer steel framing trim rails along top & bottom of sign box
  addBox(g, kit, kit.galvSteelMat, sw + 0.06, 0.055, depth + 0.04, 0, sh * 0.5 + 0.025, 0);
  addBox(g, kit, kit.galvSteelMat, sw + 0.06, 0.055, depth + 0.04, 0, -sh * 0.5 - 0.025, 0);

  // 3D Twin-Strut Steel Truss Mounting Bracket anchoring sign to facade wall!
  if (spec.anchorDir === -1 || spec.anchorDir === 1) {
    const dir = spec.anchorDir;
    const armLen = 0.95;
    const armX = dir * (sw * 0.5 + armLen * 0.5 - 0.04);
    for (const ay of [-sh * 0.36, sh * 0.36]) {
      addBox(g, kit, kit.darkSteelMat, armLen, 0.065, 0.065, armX, ay, 0);
    }
    // Diagonal steel brace + vertical wall anchor flange plate
    addBox(g, kit, kit.darkSteelMat, armLen * 1.08, 0.045, 0.045, armX, 0, 0, 0, 0, dir * 0.52);
    addBox(g, kit, kit.galvSteelMat, 0.06, sh * 0.84, 0.24, dir * (sw * 0.5 + armLen - 0.05), 0, 0);
  } else {
    const zSign = spec.anchorDir === 'backZ' ? -1 : 1;
    for (const sx of [-sw * 0.35, sw * 0.35]) {
      addBox(g, kit, kit.darkSteelMat, 0.07, 0.07, 0.42, sx, sh * 0.32, zSign * 0.22);
      addBox(g, kit, kit.darkSteelMat, 0.07, 0.07, 0.42, sx, -sh * 0.32, zSign * 0.22);
    }
  }

  kit.neonMats.push({ mat, base: spec.emissiveGain, phase: phaseIndex * 1.37 });
  return g;
}

export interface SkylineTowerSpec {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  crownHex: string;
  style: 'glass' | 'darkConcrete' | 'stepped' | 'cylinder';
  rotY?: number;
}

/** Articulated tall Tokyo skyline skyscraper with stepped setback, corner fins, illuminated floor strips & spire */
export function buildTokyoSkylineTower(
  kit: TokyoArchitectureKit,
  spec: SkylineTowerSpec,
  tIdx: number,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(spec.x, 0, spec.z);
  if (spec.rotY) g.rotation.y = spec.rotY;

  const isGlass = spec.style === 'glass' || spec.style === 'stepped' || spec.style === 'cylinder';
  const mainMat = isGlass ? kit.curtainMat : kit.facadeMats.ceramicCharcoal;

  if (spec.style === 'cylinder') {
    const cylGeo = kit.track(new THREE.CylinderGeometry(spec.w * 0.48, spec.w * 0.52, spec.h, 24));
    const mesh = new THREE.Mesh(cylGeo, mainMat);
    mesh.position.y = spec.h * 0.5;
    g.add(mesh);
    // Horizontal structural spandrel rings around cylindrical tower
    for (let ry = 4.0; ry < spec.h - 1.5; ry += 4.2) {
      const ringGeo = kit.track(
        new THREE.CylinderGeometry(spec.w * 0.515, spec.w * 0.515, 0.22, 24),
      );
      const ring = new THREE.Mesh(ringGeo, kit.darkSteelMat);
      ring.position.y = ry;
      g.add(ring);
    }
    const crownMat = kit.track(new THREE.MeshBasicMaterial({ color: spec.crownHex }));
    const crownGeo = kit.track(new THREE.CylinderGeometry(spec.w * 0.5, spec.w * 0.5, 0.2, 24));
    const crown = new THREE.Mesh(crownGeo, crownMat);
    crown.position.y = spec.h - 0.45;
    g.add(crown);
  } else {
    // Lower main tower shaft
    const lowerH = spec.style === 'stepped' ? spec.h * 0.72 : spec.h;
    addBox(g, kit, mainMat, spec.w, lowerH, spec.d, 0, lowerH * 0.5, 0);

    // Architectural corner vertical structural ribs/fins (`コーナー柱`)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(
          g,
          kit,
          kit.darkSteelMat,
          0.32,
          lowerH,
          0.32,
          sx * (spec.w * 0.5 - 0.04),
          lowerH * 0.5,
          sz * (spec.d * 0.5 - 0.04),
        );
      }
    }

    // Stepped upper setback tower crown (`セットバック`)
    if (spec.style === 'stepped') {
      const upperH = spec.h * 0.28;
      addBox(g, kit, mainMat, spec.w * 0.74, upperH, spec.d * 0.74, 0, lowerH + upperH * 0.5, 0);
      addBox(g, kit, kit.darkSteelMat, spec.w * 0.78, 0.26, spec.d * 0.78, 0, lowerH + 0.13, 0);
    }

    // Illuminated sky-lobby / office strip accents on dark concrete towers
    if (spec.style === 'darkConcrete') {
      const stripMat = kit.track(
        new THREE.MeshBasicMaterial({
          color: tIdx % 2 === 0 ? '#5ea4d4' : '#d6a468',
        }),
      );
      for (let fy = 3.2; fy < lowerH - 1.8; fy += 2.6) {
        if ((Math.round(fy) + tIdx) % 3 === 0) continue;
        addBox(g, kit, stripMat, spec.w * 0.84, 0.14, spec.d + 0.08, 0, fy, 0);
      }
    }

    // Glowing architectural neon crown band near roof parapet
    const crownW = spec.style === 'stepped' ? spec.w * 0.76 : spec.w + 0.1;
    const crownD = spec.style === 'stepped' ? spec.d * 0.76 : spec.d + 0.1;
    const crownMat = kit.track(new THREE.MeshBasicMaterial({ color: spec.crownHex }));
    addBox(g, kit, crownMat, crownW, 0.22, crownD, 0, spec.h - 0.42, 0);
  }

  // Rooftop mechanical penthouse + rooftop steel billboard frame + tall spire + red aviation beacon
  addBox(
    g,
    kit,
    kit.darkSteelMat,
    spec.w * 0.44,
    1.4,
    spec.d * 0.44,
    -spec.w * 0.12,
    spec.h + 0.7,
    0,
  );
  if (spec.h >= 20) {
    const spireH = 4.2 + (tIdx % 3) * 1.4;
    addCyl(g, kit, kit.darkSteelMat, 0.055, spireH, spec.w * 0.16, spec.h + spireH * 0.5, 0);
    const beacon = new THREE.Mesh(kit.beaconSphere, kit.beaconMat);
    beacon.position.set(spec.w * 0.16, spec.h + spireH + 0.12, 0);
    g.add(beacon);
  }

  return g;
}

/**
 * Collapses thousands of static single-material architectural meshes sharing identical
 * `(geometry, material, shadowFlags)` into tracked `THREE.InstancedMesh` draw calls.
 * Preserves animated meshes (e.g. swaying noren panels) and multi-material sign boxes untouched.
 */
export function batchStaticTokyoMeshes(
  root: THREE.Object3D,
  excludeMeshes: ReadonlySet<THREE.Object3D>,
  track: TrackDisposable,
): void {
  root.updateMatrixWorld(true);
  const invRoot = root.matrixWorld.clone().invert();
  const localMat = new THREE.Matrix4();

  interface Bucket {
    geometry: THREE.BufferGeometry;
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    meshes: THREE.Mesh[];
    matrices: THREE.Matrix4[];
  }

  const buckets = new Map<string, Bucket>();
  const toVisit: THREE.Object3D[] = [root];
  while (toVisit.length > 0) {
    const obj = toVisit.pop();
    if (!obj) continue;
    if (excludeMeshes.has(obj)) continue;
    if (
      obj instanceof THREE.Mesh &&
      !(obj instanceof THREE.InstancedMesh) &&
      !Array.isArray(obj.material)
    ) {
      const key = `${obj.geometry.uuid}|${obj.material.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          geometry: obj.geometry,
          material: obj.material,
          castShadow: obj.castShadow,
          receiveShadow: obj.receiveShadow,
          meshes: [],
          matrices: [],
        };
        buckets.set(key, bucket);
      }
      localMat.multiplyMatrices(invRoot, obj.matrixWorld);
      bucket.meshes.push(obj);
      bucket.matrices.push(localMat.clone());
    }
    for (const child of obj.children) {
      toVisit.push(child);
    }
  }

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;
    const inst = track(
      new THREE.InstancedMesh(bucket.geometry, bucket.material, bucket.meshes.length),
    );
    inst.castShadow = bucket.castShadow;
    inst.receiveShadow = bucket.receiveShadow;
    inst.frustumCulled = false;
    for (let i = 0; i < bucket.matrices.length; i++) {
      const m = bucket.matrices[i];
      if (m) inst.setMatrixAt(i, m);
    }
    inst.instanceMatrix.needsUpdate = true;
    for (const orig of bucket.meshes) {
      orig.parent?.remove(orig);
    }
    root.add(inst);
  }
}
