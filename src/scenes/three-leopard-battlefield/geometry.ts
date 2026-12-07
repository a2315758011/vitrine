import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';

export const SLAB_HALF_X = 6.3;
export const SLAB_HALF_Z = 6.1;
export const SLAB_BASE_Y = -1.42;
export const PUDDLE_Y = -0.055;
export const SIDEWALK_Y = 0.175;

export interface CraterSpec {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly depth: number;
}

export const SHELL_CRATERS: readonly CraterSpec[] = [
  // Hero foreground rainwater mirror crater reflecting Leopard 2A7V, tracers & muzzle blast — deepened for optical depth + submerged debris!
  { x: 2.1, z: 2.55, radius: 1.76, depth: 0.29 },
  // Left-front flank crater pooling rainwater near sandbag & rubble line
  { x: -2.75, z: 2.95, radius: 1.36, depth: 0.25 },
  // Rear-right street crater reflecting bent streetlamp & burning embers
  { x: 3.55, z: -2.65, radius: 1.28, depth: 0.24 },
  // Front-center shallow blast rut connecting reflections across the intersection
  { x: -0.15, z: 4.15, radius: 1.18, depth: 0.18 },
];

function smoothstepJS(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Signed distance to the raised European corner sidewalk platforms (negative = on sidewalk).
 * Main hero corner sidewalk occupies the back-left quadrant (X < -2.35, Z < -1.85) for the ruined corner building,
 * plus smaller opposing sidewalk corners on far-right & far-front-left for true crossroads framing!
 */
export function sampleSidewalkMask(x: number, z: number): number {
  // Primary NW ruined-building corner sidewalk with crisp 0.95m curved street curb corner!
  const qx = Math.max(x - -2.35, 0);
  const qz = Math.max(z - -1.85, 0);
  const dNW = Math.hypot(qx, qz) + Math.min(Math.max(x - -2.35, z - -1.85), 0);
  const mNW = 1.0 - smoothstepJS(-0.14, 0.14, dNW - 0.18);

  // Secondary NE sidewalk apron (supports bent streetlamp & rubble)
  const qx2 = Math.max(4.55 - x, 0);
  const qz2 = Math.max(z - -2.15, 0);
  const dNE = Math.hypot(qx2, qz2) + Math.min(Math.max(4.55 - x, z - -2.15), 0);
  const mNE = 1.0 - smoothstepJS(-0.14, 0.14, dNE - 0.16);

  return Math.max(mNW, mNE);
}

/**
 * Deterministic heightfield for the war-torn European asphalt street intersection,
 * raised concrete sidewalks, subtle road camber, and blasted shell craters!
 */
export function sampleStreetHeight(x: number, z: number): number {
  // Subtle authentic European asphalt road camber & tank-rut undulation
  let h =
    Math.sin(x * 0.42 + 0.3) * Math.cos(z * 0.38 - 0.2) * 0.018 +
    Math.sin(x * 1.35 + z * 1.15) * 0.008;

  // Raised concrete sidewalks
  const sw = sampleSidewalkMask(x, z);
  h = h * (1 - sw) + (SIDEWALK_Y + Math.sin(x * 1.8) * Math.cos(z * 1.6) * 0.006) * sw;

  // Carve blasted shell craters with jagged broken asphalt lips (zero smooth glazed rims!)
  for (const c of SHELL_CRATERS) {
    const dx = x - c.x;
    const dz = z - c.z;
    const ang = Math.atan2(dz, dx);
    const warp =
      1.0 +
      0.13 * Math.sin(ang * 3 + c.x) +
      0.08 * Math.cos(ang * 5 - c.z) +
      0.05 * Math.sin(ang * 9 + c.x * 2.1);
    const rNorm = Math.hypot(dx, dz) / (c.radius * warp);
    if (rNorm < 1.32) {
      const bowl = Math.exp(-rNorm * rNorm * 2.95) * c.depth;
      const jagged = 0.65 + 0.35 * Math.sin(ang * 11 + x * 4.5) * Math.cos(ang * 7 - z * 4.2);
      const rim = Math.exp(-((rNorm - 0.98) ** 2) * 18.0) * 0.018 * jagged;
      h += (rim - bowl) * (1.0 - sw * 0.72);
    }
  }

  // Keep tank parking pad around (-0.35, 0.05) firmly grounded & level-ish
  const dTank = Math.hypot((x + 0.35) / 2.6, (z - 0.05) / 2.2);
  const tankFlat = 1.0 - smoothstepJS(0.65, 1.15, dTank);
  h = h * (1 - tankFlat * 0.72) + 0.006 * (tankFlat * 0.72);

  return h;
}

/**
 * High-resolution top street surface mesh with custom attributes:
 *  - `aSidewalk` (0 = wet cracked asphalt, 1 = concrete sidewalk/curb)
 *  - `aCrater`   (0 = road, 1 = scorched blasted shell crater depression)
 */
export function createUrbanStreetSurfaceGeometry(segX = 148, segZ = 144): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(SLAB_HALF_X * 2, SLAB_HALF_Z * 2, segX, segZ);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const sidewalkArr = new Float32Array(count);
  const craterArr = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = sampleStreetHeight(x, z);
    pos.setY(i, y);

    sidewalkArr[i] = sampleSidewalkMask(x, z);

    let cr = 0;
    for (const c of SHELL_CRATERS) {
      const d = Math.hypot(x - c.x, z - c.z) / c.radius;
      if (d < 1.35) {
        cr = Math.max(cr, 1.0 - smoothstepJS(0.45, 1.3, d));
      }
    }
    craterArr[i] = cr;
  }

  geo.setAttribute('aSidewalk', new THREE.BufferAttribute(sidewalkArr, 1));
  geo.setAttribute('aCrater', new THREE.BufferAttribute(craterArr, 1));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Thick (~1.42m) square layered urban geological cutaway skirt + closed underside cap!
 * Outward-facing normals (`FrontSide`), clean crisp asphalt lip transitioning into gravel,
 * dark soil, crushed brick rubble, and bedrock base!
 */
export function createUrbanCutawaySkirtGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const hx = SLAB_HALF_X;
  const hz = SLAB_HALF_Z;
  const sub = 64;
  const rows = 14;

  // Build 4 perimeter walls in counter-clockwise order viewed from above so outward normals point OUT!
  // Wall order: Front (+Z: -X -> +X), Right (+X: +Z -> -Z), Back (-Z: +X -> -X), Left (-X: -Z -> +Z)
  const edges: { x0: number; z0: number; x1: number; z1: number; nx: number; nz: number }[] = [
    { x0: -hx, z0: hz, x1: hx, z1: hz, nx: 0, nz: 1 },
    { x0: hx, z0: hz, x1: hx, z1: -hz, nx: 1, nz: 0 },
    { x0: hx, z0: -hz, x1: -hx, z1: -hz, nx: 0, nz: -1 },
    { x0: -hx, z0: -hz, x1: -hx, z1: hz, nx: -1, nz: 0 },
  ];

  let vOffset = 0;
  for (const e of edges) {
    const edgeLen = Math.hypot(e.x1 - e.x0, e.z1 - e.z0);
    for (let r = 0; r <= rows; r++) {
      const vFrac = r / rows; // 0 = top asphalt lip, 1 = bottom base
      for (let c = 0; c <= sub; c++) {
        const uFrac = c / sub;
        const bx = e.x0 + (e.x1 - e.x0) * uFrac;
        const bz = e.z0 + (e.z1 - e.z0) * uFrac;
        const topY = sampleStreetHeight(bx, bz);
        const y = topY + (SLAB_BASE_Y - topY) * vFrac;

        // Subtle organic rocky sub-base relief (strictly 0 at top asphalt lip & bottom corners!)
        const edgeFade = Math.sin(uFrac * Math.PI) * Math.sin(vFrac * Math.PI);
        const bulge =
          (Math.sin(bx * 2.1 + y * 5.2) * 0.032 + Math.cos(bz * 2.4 - y * 4.4) * 0.026) *
          edgeFade *
          smoothstepJS(0.06, 0.28, vFrac);

        positions.push(bx + e.nx * bulge, y, bz + e.nz * bulge);
        uvs.push((uFrac * edgeLen) / 3.2, vFrac);
      }
    }

    const stride = sub + 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < sub; c++) {
        const a = vOffset + r * stride + c;
        const b = a + 1;
        const d = a + stride;
        const f = d + 1;
        // Outward-facing winding: (a, d, b) & (b, d, f)
        indices.push(a, d, b, b, d, f);
      }
    }
    vOffset += (rows + 1) * stride;
  }

  // Closed dark underside bottom plate at y = SLAB_BASE_Y (downward normal = -Y!)
  const b0 = vOffset;
  positions.push(
    -hx,
    SLAB_BASE_Y,
    hz,
    hx,
    SLAB_BASE_Y,
    hz,
    hx,
    SLAB_BASE_Y,
    -hz,
    -hx,
    SLAB_BASE_Y,
    -hz,
  );
  uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
  // Looking from below (-Y), clockwise becomes outward (-Y normal): (b0, b2, b1) & (b0, b3, b2)
  indices.push(b0, b0 + 2, b0 + 1, b0, b0 + 3, b0 + 2);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Bounded planar mirror rainwater surface tucked strictly inside the street craters
 * (0.28m inset from cutaway slab perimeter so water never clips out of the cutaway walls!).
 * Built in local XY plane so `puddleMesh.rotation.x = -Math.PI / 2` & `position.y = PUDDLE_Y`
 * align `puddleReflection.target` local +Z straight UP (+Y) for true 1:1 horizontal reflections!
 */
export function createCraterPuddleGeometry(): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(SLAB_HALF_X * 2 - 0.56, SLAB_HALF_Z * 2 - 0.56, 48, 48);
}

/**
 * Exposed Cut Underground Storm-Sewer Concrete Culvert Pipes, Rusty Iron Utility Mains,
 * Drain Grate Bars, and Embedded Sub-Surface Cobbles protruding cleanly from the cutaway faces!
 */
export function buildCutawayUndergroundDetails(
  mats: {
    concrete: THREE.Material;
    rustedSteel: THREE.Material;
    darkVoid: THREE.Material;
    copperPipe: THREE.Material;
  },
  disposables: DisposableBag,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'CutawayUndergroundInfrastructure';

  // Helper: build a real hollow thick-walled cut concrete storm-sewer culvert pipe!
  const addCutSewerCulvert = (
    x: number,
    y: number,
    z: number,
    rotY: number,
    outerR = 0.36,
    innerR = 0.27,
    len = 0.62,
  ) => {
    const culvert = new THREE.Group();
    culvert.position.set(x, y, z);
    culvert.rotation.y = rotY;

    // Hollow concrete pipe ring (ExtrudeGeometry of circular annulus!)
    const ringShape = new THREE.Shape();
    ringShape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
    ringShape.holes.push(hole);

    const pipeGeo = disposables.track(
      new THREE.ExtrudeGeometry(ringShape, {
        depth: len,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.012,
        bevelSegments: 2,
        curveSegments: 24,
      }),
    );
    pipeGeo.translate(0, 0, -len * 0.72);
    const pipeMesh = new THREE.Mesh(pipeGeo, mats.concrete);
    pipeMesh.castShadow = true;
    pipeMesh.receiveShadow = true;
    culvert.add(pipeMesh);

    // Pitch-dark recessed sewer interior backing cap
    const capGeo = disposables.track(new THREE.CircleGeometry(innerR * 1.02, 20));
    capGeo.translate(0, 0, -len * 0.45);
    culvert.add(new THREE.Mesh(capGeo, mats.darkVoid));

    // 3 rusty vertical iron storm-grate bars welded across the culvert opening
    const barGeo = disposables.track(new THREE.CylinderGeometry(0.014, 0.014, innerR * 1.92, 6));
    for (const bx of [-0.11, 0, 0.11]) {
      const bar = new THREE.Mesh(barGeo, mats.rustedSteel);
      bar.position.set(bx, 0, len * 0.18);
      culvert.add(bar);
    }

    group.add(culvert);
  };

  // Two prominent cut concrete storm-sewer pipes visible in Shot 1 Isometric Cutaway!
  addCutSewerCulvert(2.15, -0.78, SLAB_HALF_Z, 0, 0.36, 0.27, 0.56);
  addCutSewerCulvert(SLAB_HALF_X, -0.82, -1.65, Math.PI / 2, 0.34, 0.25, 0.56);
  addCutSewerCulvert(-SLAB_HALF_X, -0.84, 1.45, -Math.PI / 2, 0.3, 0.22, 0.5);

  // Helper: protruding cut steel/iron/copper utility pipes with flange collars!
  const addCutUtilityPipe = (
    x: number,
    y: number,
    z: number,
    rotY: number,
    radius: number,
    mat: THREE.Material,
  ) => {
    const pGroup = new THREE.Group();
    pGroup.position.set(x, y, z);
    pGroup.rotation.y = rotY;

    const cylGeo = disposables.track(new THREE.CylinderGeometry(radius, radius, 0.48, 16, 1, true));
    cylGeo.rotateX(Math.PI / 2);
    cylGeo.translate(0, 0, -0.04);
    const pipe = new THREE.Mesh(cylGeo, mat);
    pipe.castShadow = true;
    pGroup.add(pipe);

    // Flanged cut lip ring
    const lipGeo = disposables.track(new THREE.TorusGeometry(radius, radius * 0.18, 8, 18));
    lipGeo.translate(0, 0, 0.19);
    pGroup.add(new THREE.Mesh(lipGeo, mat));

    // Dark hollow pipe interior
    const innerGeo = disposables.track(new THREE.CircleGeometry(radius * 0.85, 14));
    innerGeo.translate(0, 0, 0.16);
    pGroup.add(new THREE.Mesh(innerGeo, mats.darkVoid));

    group.add(pGroup);
  };

  // Front cutaway face utility cluster (-X side)
  addCutUtilityPipe(-2.85, -0.56, SLAB_HALF_Z, 0, 0.105, mats.rustedSteel);
  addCutUtilityPipe(-2.52, -0.68, SLAB_HALF_Z, 0, 0.068, mats.copperPipe);
  addCutUtilityPipe(-1.95, -0.42, SLAB_HALF_Z, 0, 0.055, mats.rustedSteel);

  // Right cutaway face utility cluster (+Z side)
  addCutUtilityPipe(SLAB_HALF_X, -0.54, 1.95, Math.PI / 2, 0.095, mats.rustedSteel);
  addCutUtilityPipe(SLAB_HALF_X, -0.66, 2.28, Math.PI / 2, 0.062, mats.copperPipe);
  addCutUtilityPipe(SLAB_HALF_X, -0.44, 0.65, Math.PI / 2, 0.058, mats.rustedSteel);

  // Back-left buried brick foundation footing blocks peeking from the sidewalk cutaway strata!
  const brickGeo = disposables.track(new THREE.BoxGeometry(0.46, 0.18, 0.24));
  const embeddedSpots: [number, number, number, number][] = [
    [-4.2, -0.34, SLAB_HALF_Z + 0.01, 0.04],
    [-3.65, -0.52, SLAB_HALF_Z + 0.01, -0.06],
    [0.55, -0.48, SLAB_HALF_Z + 0.01, 0.08],
    [4.45, -0.64, SLAB_HALF_Z + 0.01, -0.05],
    [SLAB_HALF_X + 0.01, -0.36, -3.45, Math.PI / 2 + 0.05],
    [SLAB_HALF_X + 0.01, -0.58, 3.65, Math.PI / 2 - 0.04],
  ];
  for (const [bx, by, bz, bry] of embeddedSpots) {
    const stone = new THREE.Mesh(brickGeo, mats.concrete);
    stone.position.set(bx, by, bz);
    stone.rotation.y = bry;
    stone.scale.set(0.75 + Math.abs(Math.sin(bx)) * 0.5, 0.8 + Math.abs(Math.cos(bz)) * 0.4, 1);
    group.add(stone);
  }

  return group;
}

/**
 * Crisp faded European road markings (broken white center dashes & pedestrian crosswalk stripes)
 * hovering 0.008m cleanly over the wet asphalt road surface, clipped cleanly outside shell craters!
 */
export function buildRoadMarkings(disposables: DisposableBag): THREE.Group {
  const group = new THREE.Group();
  // Battle-scarred chipped & soot-stained European road paint texture (zero crisp toy white stripes!)
  const pCanvas = document.createElement('canvas');
  pCanvas.width = 128;
  pCanvas.height = 256;
  const pCtx = pCanvas.getContext('2d');
  if (!pCtx) throw new Error('2D canvas unavailable');
  pCtx.fillStyle = '#9aa0a4';
  pCtx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 420; i++) {
    const x = (i * 73) % 128;
    const y = (i * 137) % 256;
    const r = 2 + (i % 7) * 2.1;
    pCtx.fillStyle = i % 3 === 0 ? 'rgba(20,22,25,0.68)' : 'rgba(56,54,50,0.42)';
    pCtx.beginPath();
    pCtx.arc(x, y, r, 0, Math.PI * 2);
    pCtx.fill();
  }
  pCtx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 160; i++) {
    const x = (i * 97) % 128;
    const y = (i * 193) % 256;
    const r = 3 + (i % 6) * 2.8;
    pCtx.fillStyle = 'rgba(0,0,0,0.55)';
    pCtx.beginPath();
    pCtx.arc(x, y, r, 0, Math.PI * 2);
    pCtx.fill();
  }
  const paintTex = disposables.track(new THREE.CanvasTexture(pCanvas));
  paintTex.colorSpace = THREE.SRGBColorSpace;
  paintTex.needsUpdate = true;

  const paintMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: paintTex,
      color: '#9ca09e',
      roughness: 0.86,
      metalness: 0.02,
      transparent: true,
      opacity: 0.44,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );

  const addStripe = (cx: number, cz: number, w: number, l: number, rotY = 0) => {
    const y = sampleStreetHeight(cx, cz);
    if (y < -0.025 || sampleSidewalkMask(cx, cz) > 0.25) return;
    const geo = disposables.track(new THREE.PlaneGeometry(w, l, 4, 8));
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const ca = Math.cos(rotY);
    const sa = Math.sin(rotY);
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wx = cx + lx * ca - lz * sa;
      const wz = cz + lx * sa + lz * ca;
      pos.setXYZ(i, wx, sampleStreetHeight(wx, wz) + 0.009, wz);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, paintMat);
    m.receiveShadow = true;
    group.add(m);
  };

  // Dashed lane divider running E-W across front street
  for (let x = -4.6; x <= 4.8; x += 2.2) {
    addStripe(x, 1.42, 1.05, 0.14, 0);
  }
  // Dashed lane divider running N-S on east street
  for (let z = -4.4; z <= 4.6; z += 2.2) {
    addStripe(1.35, z, 0.14, 1.05, 0);
  }
  // Faded European zebra crosswalk stripes near front-west approach
  for (let i = 0; i < 5; i++) {
    addStripe(-2.15, -0.35 + i * 0.64, 1.25, 0.34, 0);
  }

  return group;
}
