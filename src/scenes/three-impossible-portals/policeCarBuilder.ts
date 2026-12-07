import { abs, clamp, exp, float, mix, positionLocal, smoothstep, uv, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';

export type TrackDisposable = <T extends { dispose: () => void }>(item: T) => T;

export interface PoliceCarHandle {
  group: THREE.Group;
  update: (simTime: number) => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return [c, ctx];
}

function createDoorLiveryTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 160);
  ctx.clearRect(0, 0, 512, 160);

  // Authentic Tokyo Metropolitan Police Department ("警視庁") bold Gothic lettering
  ctx.fillStyle = '#0d1016';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font =
    '900 78px "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans JP", "PingFang SC", sans-serif';
  ctx.fillText('警 視 庁', 256, 62);

  // Subtle dark pinstripe rule + crisp "POLICE" English sub-marking
  ctx.fillStyle = '#141922';
  ctx.fillRect(108, 108, 296, 3);
  ctx.font = '700 28px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('P O L I C E', 256, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createJapaneseLicensePlateTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 128);
  // Crisp off-white aluminum plate with dark green Tokyo patrol registration
  ctx.fillStyle = '#e7ecf0';
  ctx.fillRect(0, 0, 256, 128);

  ctx.strokeStyle = '#9aa4b0';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 120);

  // Mounting bolts
  ctx.fillStyle = '#5a6470';
  ctx.beginPath();
  ctx.arc(46, 22, 5, 0, Math.PI * 2);
  ctx.arc(210, 22, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#0f4c2e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 28px "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';
  ctx.fillText('品川 800', 128, 34);

  ctx.font = '800 50px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('11-00', 142, 86);

  ctx.font = '700 26px "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';
  ctx.fillText('さ', 44, 88);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createPoliceCrestTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  const cx = 64;
  const cy = 64;

  // Classic Japanese Police "Asahisho" (旭日章) gold sunburst crest
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 16; i++) {
    ctx.rotate((Math.PI * 2) / 16);
    ctx.fillStyle = i % 2 === 0 ? '#f6d468' : '#cfa034';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(6, -54);
    ctx.lineTo(0, -60);
    ctx.lineTo(-6, -54);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Inner embossed medallion ring
  const grad = ctx.createRadialGradient(cx - 5, cy - 5, 2, cx, cy, 24);
  grad.addColorStop(0, '#fff2b0');
  grad.addColorStop(0.55, '#dfb03c');
  grad.addColorStop(1, '#8a6214');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#5a3c08';
  ctx.lineWidth = 3;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the smoothly contoured lower + mid sedan body shell with genuine circular
 * front & rear wheel-arch cutouts, plan-view nose/tail taper, upper tumblehome curve,
 * and subtle convex hood/trunk crown.
 */
function createSculptedSedanBodyGeometry(
  frontAxleZ: number,
  rearAxleZ: number,
  wheelCenterY: number,
): THREE.BufferGeometry {
  const bevelSize = 0.04;
  const bevelThickness = 0.055;
  const innerDepth = 1.61; // Final max width = 1.61 + 2 * 0.055 = 1.72m
  const archR = 0.375 + bevelSize; // Final visible arch clearance radius = 0.375m around 0.33m tire
  const sillY = 0.255;

  // Intersection of circular wheel arch with sillY
  const dySill = sillY - wheelCenterY;
  const halfChord = Math.sqrt(Math.max(0.01, archR * archR - dySill * dySill));
  const archAngle = Math.acos(Math.min(1, halfChord / archR)); // positive angle below horizontal

  // 2D side silhouette in (sx = Z, sy = Y), counter-clockwise winding
  const s = new THREE.Shape();
  // Start behind front wheel arch at bottom sill
  s.moveTo(rearAxleZ + halfChord, sillY);
  // Center rocker sill to rear edge of front wheel arch
  s.lineTo(frontAxleZ - halfChord, sillY);
  // Front circular wheel-arch cutout (clockwise = concave notch into body)
  s.absarc(frontAxleZ, wheelCenterY, archR, Math.PI + archAngle, -archAngle, true);
  // Front lower overhang curving up into aerodynamic front bumper nose
  s.lineTo(2.08, 0.27);
  s.quadraticCurveTo(2.19, 0.3, 2.21, 0.44);
  s.lineTo(2.2, 0.64);
  // Gently rounded front hood brow sweeping cleanly back to windshield cowl
  s.quadraticCurveTo(2.16, 0.75, 1.98, 0.79);
  s.quadraticCurveTo(1.52, 0.86, 1.0, 0.915);
  // Horizontal window beltline across doors
  s.lineTo(-1.38, 0.925);
  // Sleek Japanese sedan rear trunk deck with subtle lip
  s.quadraticCurveTo(-1.92, 0.905, -2.14, 0.855);
  s.quadraticCurveTo(-2.22, 0.82, -2.21, 0.66);
  // Rear bumper sweeping cleanly down to lower overhang
  s.lineTo(-2.19, 0.36);
  s.quadraticCurveTo(-2.14, 0.275, -1.98, 0.265);
  s.lineTo(rearAxleZ - halfChord, sillY);
  // Rear circular wheel-arch cutout (clockwise = concave notch into body)
  s.absarc(rearAxleZ, wheelCenterY, archR, Math.PI + archAngle, -archAngle, true);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 5,
    curveSegments: 24,
  });

  // Center extrusion along Z, then rotateY(-PI/2) so:
  //   X = width (-0.86..+0.86), Y = height, Z = length (-2.25..+2.25, +Z = nose)
  geo.translate(0, 0, -innerDepth * 0.5);
  geo.rotateY(-Math.PI / 2);

  // Smooth automotive sheet-metal contouring (plan-view nose/tail taper + tumblehome + hood dome)
  const pos = geo.attributes.position;
  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      const z = pos.getZ(i);

      // 1. Plan-view front nose taper (strictly ahead of front wheel arch z > 1.72)
      let xScale = 1.0;
      if (z > 1.72) {
        const t = Math.min(1, (z - 1.72) / 0.54);
        xScale *= 1.0 - t * t * 0.115;
      }
      // 2. Plan-view rear tail taper (strictly behind rear wheel arch z < -1.70)
      if (z < -1.7) {
        const t = Math.min(1, (-1.7 - z) / 0.55);
        xScale *= 1.0 - t * t * 0.095;
      }
      // 3. Upper-body tumblehome curvature above waist (y > 0.62)
      if (y > 0.62) {
        const t = Math.min(1, (y - 0.62) / 0.36);
        xScale *= 1.0 - t * t * 0.065;
      }
      // 4. Lower rocker sill inward tuck (y < 0.34, away from wheel-arch edges)
      if (y < 0.34 && Math.abs(z - frontAxleZ) > 0.42 && Math.abs(z - rearAxleZ) > 0.42) {
        const t = Math.min(1, (0.34 - y) / 0.14);
        xScale *= 1.0 - t * 0.055;
      }
      x *= xScale;

      // 5. Subtle convex hood & trunk sheet-metal crown along centerline
      if (y > 0.72) {
        const nx = Math.min(1, Math.abs(x) / 0.82);
        const crown = (1.0 - nx * nx) * 0.026;
        const heightWeight = Math.min(1, (y - 0.72) / 0.14);
        y += crown * heightWeight;
      }

      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the smoothly tapered cabin glasshouse (raked front windshield, arched roof crown,
 * raked rear glass, and side tumblehome) as a watertight convex hull via station lofting.
 */
function createTaperedCabinGlassGeometry(): THREE.BufferGeometry {
  // Stations along Z from rear glass base (-1.42) to front windshield base (+0.96)
  // Each station defines cross-section (z, yBot, yTop, halfWBot, halfWTop)
  const stations: readonly {
    z: number;
    yBot: number;
    yTop: number;
    wBot: number;
    wTop: number;
  }[] = [
    { z: -1.42, yBot: 0.91, yTop: 0.94, wBot: 0.72, wTop: 0.68 },
    { z: -1.16, yBot: 0.91, yTop: 1.19, wBot: 0.755, wTop: 0.64 },
    { z: -0.84, yBot: 0.91, yTop: 1.39, wBot: 0.77, wTop: 0.605 },
    { z: -0.45, yBot: 0.91, yTop: 1.425, wBot: 0.775, wTop: 0.598 },
    { z: 0.05, yBot: 0.91, yTop: 1.43, wBot: 0.775, wTop: 0.598 },
    { z: 0.44, yBot: 0.91, yTop: 1.395, wBot: 0.768, wTop: 0.602 },
    { z: 0.72, yBot: 0.91, yTop: 1.17, wBot: 0.752, wTop: 0.645 },
    { z: 0.96, yBot: 0.905, yTop: 0.935, wBot: 0.72, wTop: 0.68 },
  ];

  // 8-point rounded cross-section per station (clockwise around +Z -> outward normals)
  const ringPts = 8;
  const positions: number[] = [];
  const indices: number[] = [];

  for (const st of stations) {
    const midY = (st.yBot + st.yTop) * 0.5;
    const midW = (st.wBot + st.wTop) * 0.5 + 0.015;
    const roofCrown = st.yTop + (st.yTop - st.yBot > 0.25 ? 0.018 : 0.004);
    const ring: readonly [number, number][] = [
      [-st.wBot, st.yBot],
      [-midW, midY],
      [-st.wTop, st.yTop],
      [-st.wTop * 0.42, roofCrown],
      [st.wTop * 0.42, roofCrown],
      [st.wTop, st.yTop],
      [midW, midY],
      [st.wBot, st.yBot],
    ];
    for (const [rx, ry] of ring) {
      positions.push(rx, ry, st.z);
    }
  }

  for (let i = 0; i < stations.length - 1; i++) {
    const rowA = i * ringPts;
    const rowB = (i + 1) * ringPts;
    for (let j = 0; j < ringPts; j++) {
      const jNext = (j + 1) % ringPts;
      const a = rowA + j;
      const b = rowA + jNext;
      const c = rowB + j;
      const d = rowB + jNext;
      // Verified outward normal: (b-a) runs around +X on top, (c-a) runs +Z -> (b-a)x(c-a) = -Y? Wait:
      // On top: a=(-w, yTop, z0), b=(+w, yTop, z0), c=(-w, yTop, z1 > z0)
      // (c-a) x (b-a) = (0,0,+dz) x (+dx,0,0) = (0, +dz*dx, 0) = +Y OUTWARD!
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper to place a sleek oriented structural pillar/beam connecting exact 3D endpoints.
 */
function addStrut(
  parent: THREE.Object3D,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  widthX: number,
  depthZ: number,
  mat: THREE.Material,
  track: TrackDisposable,
): THREE.Mesh {
  const dir = p2.clone().sub(p1);
  const len = dir.length();
  const geo = track(new THREE.BoxGeometry(widthX, len, depthZ));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Builds a Hero-Asset quality Japanese Tokyo Metropolitan Police ("警視庁") Patrol Sedan
 * (classic Toyota Crown black-and-white panda livery, sculpted contoured bodywork with recessed
 * circular wheel wells, tapered dark-tinted greenhouse with A/B/C pillars, side mirrors, chrome
 * grille + gold Asahisho emblem, Japanese license plates, glowing LED headlights & ruby taillights,
 * 4 detailed 5-twin-spoke alloy wheels with brake rotors/calipers, and iconic Japanese roof-mounted
 * boomerang red police lightbar with realistic alternating flashing strobes & dynamic red PointLights).
 */
export function buildJapanesePoliceCar(track: TrackDisposable): PoliceCarHandle {
  const group = new THREE.Group();
  group.name = 'tokyo-police-car';

  const frontAxleZ = 1.34;
  const rearAxleZ = -1.32;
  const wheelY = 0.33;
  const wheelTrackX = 0.745;

  // =========================================================================
  // 1. Automotive PBR Materials & Classic Tokyo Panda Black/White TSL Paint
  // =========================================================================
  const pandaBodyMat = track(
    new THREE.MeshPhysicalNodeMaterial({
      roughness: 0.26,
      metalness: 0.12,
      clearcoat: 0.68,
      clearcoatRoughness: 0.15,
    }),
  );
  {
    const lp = positionLocal;
    // Authentic Tokyo Crown patrol car black/white split:
    // Lower doors & rear quarters black up to y=0.55; front fender/bumper sweeps up to y=0.635
    // while keeping the sculpted upper hood center (|x| < 0.62, y > 0.68) crisp pearl white!
    const frontSweep = smoothstep(float(1.15), float(1.88), lp.z).mul(0.085);
    const rearSweep = smoothstep(float(-1.35), float(-1.95), lp.z).mul(0.045);
    const splitY = float(0.555).add(frontSweep).add(rearSweep);
    const isWhite = smoothstep(splitY.sub(0.008), splitY.add(0.008), lp.y);

    // Subtle dark panel shut-line darkening along vertical door seams (z = +0.78, -0.08, -0.95)
    const doorZone = smoothstep(float(0.28), float(0.32), lp.y).mul(
      smoothstep(float(0.68), float(0.75), abs(lp.x)),
    );
    const s1 = float(1.0).sub(smoothstep(float(0.004), float(0.012), abs(lp.z.sub(0.78))));
    const s2 = float(1.0).sub(smoothstep(float(0.004), float(0.012), abs(lp.z.add(0.08))));
    const s3 = float(1.0).sub(smoothstep(float(0.004), float(0.012), abs(lp.z.add(0.95))));
    const seamMask = clamp(s1.add(s2).add(s3), float(0), float(1)).mul(doorZone);

    const blackPaint = vec3(0.014, 0.017, 0.024);
    const whitePaint = vec3(0.48, 0.52, 0.58);
    const baseCol = mix(blackPaint, whitePaint, isWhite);
    pandaBodyMat.colorNode = mix(baseCol, vec3(0.03, 0.035, 0.045), seamMask.mul(0.76));
  }

  const whitePaintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#a8b2c0',
      roughness: 0.26,
      metalness: 0.1,
      clearcoat: 0.68,
      clearcoatRoughness: 0.15,
    }),
  );

  const blackGlossMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#0e1117',
      roughness: 0.18,
      metalness: 0.15,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
    }),
  );

  const matteTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: '#161a21',
      roughness: 0.72,
      metalness: 0.12,
    }),
  );

  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#dbe2eb',
      roughness: 0.14,
      metalness: 0.94,
    }),
  );

  const alloyMat = track(
    new THREE.MeshStandardMaterial({
      color: '#c4cdd8',
      roughness: 0.22,
      metalness: 0.86,
    }),
  );

  const tireRubberMat = track(
    new THREE.MeshStandardMaterial({
      color: '#15171c',
      roughness: 0.86,
      metalness: 0.04,
    }),
  );

  const brakeDiscMat = track(
    new THREE.MeshStandardMaterial({
      color: '#7a828c',
      roughness: 0.42,
      metalness: 0.82,
    }),
  );

  const tintedGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#05080f',
      roughness: 0.06,
      metalness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 0.52,
    }),
  );

  const headlightMat = track(
    new THREE.MeshStandardMaterial({
      color: '#fff6e4',
      emissive: '#ffe4b4',
      emissiveIntensity: 2.25,
      roughness: 0.14,
    }),
  );

  const drlAccentMat = track(
    new THREE.MeshStandardMaterial({
      color: '#e0f2ff',
      emissive: '#a8dcff',
      emissiveIntensity: 1.55,
      roughness: 0.14,
    }),
  );

  const amberTurnMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ff9624',
      emissive: '#ff7810',
      emissiveIntensity: 1.4,
      roughness: 0.2,
    }),
  );

  const taillightMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ff283c',
      emissive: '#ff122a',
      emissiveIntensity: 1.55,
      roughness: 0.14,
    }),
  );

  const reverseLampMat = track(
    new THREE.MeshStandardMaterial({
      color: '#d8e0e8',
      emissive: '#8fa4ba',
      emissiveIntensity: 0.45,
      roughness: 0.2,
    }),
  );

  // =========================================================================
  // 2. Soft Ground Contact Shadow Oval (anchors tires onto reflective puddles)
  // =========================================================================
  const contactShadowMat = track(
    new THREE.MeshBasicNodeMaterial({
      color: '#020306',
      transparent: true,
      depthWrite: false,
    }),
  );
  {
    const p = uv().sub(0.5).mul(2.0);
    const d2 = p.x.mul(p.x).mul(2.2).add(p.y.mul(p.y).mul(1.85));
    contactShadowMat.opacityNode = clamp(exp(d2.mul(-1.55)).mul(0.84), float(0), float(0.88));
  }
  const contactShadow = new THREE.Mesh(track(new THREE.PlaneGeometry(2.35, 5.1)), contactShadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.004, 0.0);
  contactShadow.renderOrder = 2;
  group.add(contactShadow);

  // =========================================================================
  // 3. Sculpted Contoured Sedan Body + Underbody + Recessed Wheel-Well Tubs
  // =========================================================================
  const bodyGeo = track(createSculptedSedanBodyGeometry(frontAxleZ, rearAxleZ, wheelY));
  const bodyMesh = new THREE.Mesh(bodyGeo, pandaBodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  // Underbody dark chassis pan (narrowed between wheel wells so wheels sit cleanly recessed)
  const chassisCenter = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.12, 0.22, 4.02)),
    matteTrimMat,
  );
  chassisCenter.position.set(0, 0.34, 0.0);
  group.add(chassisCenter);

  // Recessed dark wheel-well liner housings + flared gloss-black fender brows
  const wheelTubGeo = track(new THREE.CylinderGeometry(0.37, 0.37, 0.34, 24, 1, false, 0, Math.PI));
  wheelTubGeo.rotateZ(Math.PI / 2);
  const archBrowGeo = track(new THREE.TorusGeometry(0.382, 0.022, 10, 24, Math.PI * 0.94));
  archBrowGeo.rotateY(Math.PI / 2);

  for (const side of [-1, 1]) {
    for (const az of [frontAxleZ, rearAxleZ]) {
      // Dark semicircular wheel-well tub tucked cleanly behind each wheel
      const tub = new THREE.Mesh(wheelTubGeo, matteTrimMat);
      tub.position.set(side * 0.67, wheelY + 0.01, az);
      group.add(tub);

      // Subtle gloss-black sculpted fender arch brow rim
      const brow = new THREE.Mesh(archBrowGeo, blackGlossMat);
      brow.position.set(side * 0.855, wheelY + 0.005, az);
      brow.rotation.x = 0.03;
      group.add(brow);
    }

    // Subtle matte-black lower rocker side skirt lip between wheel arches
    const skirt = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.055, 1.82)), matteTrimMat);
    skirt.position.set(side * 0.84, 0.235, 0.01);
    group.add(skirt);

    // Chrome window beltline trim strip along door tops (flush with y=0.925 tumblehome x=0.820)
    const beltTrim = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.022, 2.34)), chromeMat);
    beltTrim.position.set(side * 0.822, 0.925, -0.22);
    group.add(beltTrim);

    // Chrome door pull handles (front & rear doors)
    for (const hz of [0.16, -0.66]) {
      const handleBase = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.028, 0.032, 0.145)),
        chromeMat,
      );
      handleBase.position.set(side * 0.838, 0.825, hz);
      group.add(handleBase);
    }
  }

  // =========================================================================
  // 4. Sculpted Tapered Greenhouse (Tinted Glass + A/B/C Pillars + Roof Crown)
  // =========================================================================
  const cabinGlassGeo = track(createTaperedCabinGlassGeometry());
  const cabinGlass = new THREE.Mesh(cabinGlassGeo, tintedGlassMat);
  cabinGlass.castShadow = true;
  group.add(cabinGlass);

  // Sculpted pearl-white slightly domed roof cap cleanly capping the glasshouse
  const roofCapGeo = track(new THREE.BoxGeometry(1.22, 0.055, 1.32));
  const roofCap = new THREE.Mesh(roofCapGeo, whitePaintMat);
  roofCap.position.set(0, 1.425, -0.2);
  roofCap.castShadow = true;
  group.add(roofCap);

  // Rounded front & rear roof headers blending smoothly into windshields
  const headerGeo = track(new THREE.CylinderGeometry(0.028, 0.028, 1.2, 12));
  headerGeo.rotateZ(Math.PI / 2);
  const frontHeader = new THREE.Mesh(headerGeo, whitePaintMat);
  frontHeader.position.set(0, 1.42, 0.45);
  group.add(frontHeader);
  const rearHeader = new THREE.Mesh(headerGeo, whitePaintMat);
  rearHeader.position.set(0, 1.42, -0.85);
  group.add(rearHeader);

  // Structural A-pillars (white), B-pillars (gloss black), sweeping C-pillars (white) & cantrails
  for (const side of [-1, 1]) {
    // Raked white A-pillar
    addStrut(
      group,
      new THREE.Vector3(side * 0.765, 0.915, 0.95),
      new THREE.Vector3(side * 0.605, 1.415, 0.44),
      0.068,
      0.072,
      whitePaintMat,
      track,
    );

    // Gloss-black vertical B-pillar between front & rear side windows
    addStrut(
      group,
      new THREE.Vector3(side * 0.785, 0.915, -0.11),
      new THREE.Vector3(side * 0.612, 1.42, -0.14),
      0.042,
      0.095,
      blackGlossMat,
      track,
    );

    // Sweeping white C-pillar (double-ribbed thick Toyota Crown quarter sail)
    addStrut(
      group,
      new THREE.Vector3(side * 0.765, 0.92, -1.36),
      new THREE.Vector3(side * 0.605, 1.41, -0.83),
      0.075,
      0.16,
      whitePaintMat,
      track,
    );
    addStrut(
      group,
      new THREE.Vector3(side * 0.77, 0.92, -1.16),
      new THREE.Vector3(side * 0.608, 1.415, -0.76),
      0.068,
      0.14,
      whitePaintMat,
      track,
    );

    // Roof cantrail side moldings connecting A-pillar top to C-pillar top
    addStrut(
      group,
      new THREE.Vector3(side * 0.608, 1.42, 0.45),
      new THREE.Vector3(side * 0.608, 1.42, -0.85),
      0.056,
      0.056,
      whitePaintMat,
      track,
    );

    // Aerodynamic wing side mirrors (black stem + white sculpted mirror housing + dark glass)
    const mirrorGroup = new THREE.Group();
    mirrorGroup.position.set(side * 0.82, 0.955, 0.64);
    const stem = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.036, 0.065)), blackGlossMat);
    stem.position.set(side * 0.05, 0.0, 0);
    mirrorGroup.add(stem);

    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(0.15, 0.095, 0.095)), whitePaintMat);
    cap.position.set(side * 0.125, 0.032, -0.01);
    cap.rotation.y = side * -0.14;
    mirrorGroup.add(cap);

    const mirrorBase = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.145, 0.025, 0.09)),
      blackGlossMat,
    );
    mirrorBase.position.set(side * 0.125, -0.02, -0.01);
    mirrorBase.rotation.y = side * -0.14;
    mirrorGroup.add(mirrorBase);

    group.add(mirrorGroup);
  }

  // Windshield wipers resting neatly at cowl base
  for (const wx of [-0.26, 0.24]) {
    const wiper = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.016, 0.018)), matteTrimMat);
    wiper.position.set(wx, 0.945, 0.96);
    wiper.rotation.z = 0.06;
    group.add(wiper);
  }

  // Rear roof radio shark-fin antenna + patrol whip aerial
  const sharkFin = new THREE.Mesh(track(new THREE.BoxGeometry(0.042, 0.075, 0.18)), whitePaintMat);
  sharkFin.position.set(0, 1.475, -0.68);
  sharkFin.rotation.x = -0.26;
  group.add(sharkFin);

  const whipAerial = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.004, 0.006, 0.42, 6)),
    blackGlossMat,
  );
  whipAerial.position.set(0.52, 1.09, -1.78);
  whipAerial.rotation.x = -0.18;
  group.add(whipAerial);

  // =========================================================================
  // 5. Authentic Tokyo Police ("警視庁") Side Door Livery & Hood Gold Crest
  // =========================================================================
  const doorLiveryTex = track(createDoorLiveryTexture());
  const doorLiveryMat = track(
    new THREE.MeshStandardMaterial({
      map: doorLiveryTex,
      transparent: true,
      roughness: 0.22,
      metalness: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  // Build curved door livery decal geometry conformed to the EXACT sedan body tumblehome profile
  // so it sits 4mm proud of the door at every height (ZERO bottom clipping, ZERO top floating!)
  const liveryPlaneGeo = track(new THREE.PlaneGeometry(1.12, 0.34, 4, 12));
  {
    const lPos = liveryPlaneGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < lPos.count; i++) {
      const ly = lPos.getY(i);
      const worldY = 0.725 + ly;
      let xSurf = 0.86;
      if (worldY > 0.62) {
        const t = Math.min(1, (worldY - 0.62) / 0.36);
        xSurf *= 1.0 - t * t * 0.065;
      }
      // Local +Z of the plane maps to outward normal (+X or -X) after rotation.y = ±PI/2
      lPos.setZ(i, xSurf + 0.004);
    }
    lPos.needsUpdate = true;
    liveryPlaneGeo.computeVertexNormals();
  }
  for (const side of [-1, 1]) {
    const decal = new THREE.Mesh(liveryPlaneGeo, doorLiveryMat);
    decal.position.set(0, 0.725, -0.05);
    decal.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    decal.renderOrder = 4;
    group.add(decal);
  }

  // =========================================================================
  // 6. Front Fascia: Chrome Grille, Gold Japanese Police Emblem, LED Headlights,
  //    Lower Air-Dam, Fog Lights & Japanese License Plate ("品川 800 さ 11-00")
  // =========================================================================
  // Recessed gloss-black front grille housing
  const grilleRecess = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.76, 0.22, 0.06)),
    blackGlossMat,
  );
  grilleRecess.position.set(0, 0.61, 2.205);
  group.add(grilleRecess);

  // Chrome surround frame + horizontal Crown-style slats
  const grilleTopBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.8, 0.022, 0.068)), chromeMat);
  grilleTopBar.position.set(0, 0.72, 2.21);
  group.add(grilleTopBar);
  const grilleBotBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.74, 0.02, 0.068)), chromeMat);
  grilleBotBar.position.set(0, 0.505, 2.21);
  group.add(grilleBotBar);
  for (const gy of [0.56, 0.615, 0.668]) {
    const slat = new THREE.Mesh(track(new THREE.BoxGeometry(0.72, 0.012, 0.065)), chromeMat);
    slat.position.set(0, gy, 2.215);
    group.add(slat);
  }

  // Iconic Gold Japanese Police Sunburst Crest ("旭日章") centered on the front grille!
  const crestTex = track(createPoliceCrestTexture());
  const crestMat = track(
    new THREE.MeshStandardMaterial({
      map: crestTex,
      transparent: true,
      roughness: 0.22,
      metalness: 0.82,
      emissive: '#6e4c0e',
      emissiveIntensity: 0.35,
    }),
  );
  const crestBacking = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.088, 0.092, 0.022, 20)),
    chromeMat,
  );
  crestBacking.rotation.x = Math.PI / 2;
  crestBacking.position.set(0, 0.625, 2.24);
  group.add(crestBacking);
  const crestFace = new THREE.Mesh(track(new THREE.CircleGeometry(0.095, 20)), crestMat);
  crestFace.position.set(0, 0.625, 2.254);
  crestFace.renderOrder = 4;
  group.add(crestFace);

  // Lower front air-dam intake + chrome chin accent + recessed fog lamp pods
  const airDam = new THREE.Mesh(track(new THREE.BoxGeometry(1.06, 0.13, 0.06)), matteTrimMat);
  airDam.position.set(0, 0.34, 2.21);
  group.add(airDam);

  // Dual-projector swept LED headlights + DRL strips + amber corner turn signals + fog lamps
  const plateTex = track(createJapaneseLicensePlateTexture());
  const plateMat = track(
    new THREE.MeshStandardMaterial({
      map: plateTex,
      roughness: 0.36,
      metalness: 0.18,
    }),
  );
  const frontPlate = new THREE.Mesh(track(new THREE.BoxGeometry(0.33, 0.165, 0.018)), plateMat);
  frontPlate.position.set(0, 0.435, 2.248);
  group.add(frontPlate);

  for (const side of [-1, 1]) {
    const hlGroup = new THREE.Group();
    hlGroup.position.set(side * 0.57, 0.645, 2.185);
    hlGroup.rotation.y = side * 0.17;

    // Dark recessed headlight housing
    const hlHousing = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.34, 0.125, 0.08)),
      blackGlossMat,
    );
    hlGroup.add(hlHousing);

    // Twin crisp warm-white LED projector lenses
    for (const px of [-0.065, 0.055]) {
      const proj = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.042, 0.046, 0.025, 16)),
        headlightMat,
      );
      proj.rotation.x = Math.PI / 2;
      proj.position.set(px, 0.005, 0.038);
      hlGroup.add(proj);
    }

    // Crisp lower L-shaped LED daytime running light accent
    const drl = new THREE.Mesh(track(new THREE.BoxGeometry(0.3, 0.018, 0.02)), drlAccentMat);
    drl.position.set(0, -0.048, 0.042);
    hlGroup.add(drl);

    // Outer amber corner turn indicator
    const turn = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.075, 0.024)), amberTurnMat);
    turn.position.set(side * 0.145, 0.01, 0.032);
    hlGroup.add(turn);

    group.add(hlGroup);

    // Lower bumper fog light bezel & warm lamp
    const fogPod = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.036, 0.04, 0.022, 14)),
      headlightMat,
    );
    fogPod.rotation.x = Math.PI / 2;
    fogPod.position.set(side * 0.62, 0.365, 2.205);
    group.add(fogPod);
  }

  // =========================================================================
  // 7. Rear Fascia: Ruby-Red LED Taillights, Chrome Garnish, Plate & Dual Exhausts
  // =========================================================================
  const rearChromeBar = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.024, 0.035)), chromeMat);
  rearChromeBar.position.set(0, 0.725, -2.238);
  group.add(rearChromeBar);

  const rearPlate = new THREE.Mesh(track(new THREE.BoxGeometry(0.33, 0.165, 0.018)), plateMat);
  rearPlate.position.set(0, 0.61, -2.248);
  rearPlate.rotation.y = Math.PI;
  group.add(rearPlate);

  // Lower rear diffuser + twin chrome exhaust tailpipes
  const rearDiffuser = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.24, 0.095, 0.05)),
    matteTrimMat,
  );
  rearDiffuser.position.set(0, 0.28, -2.2);
  group.add(rearDiffuser);

  const exhaustGeo = track(new THREE.CylinderGeometry(0.038, 0.04, 0.14, 16));
  exhaustGeo.rotateX(Math.PI / 2);
  const exhaustBoreGeo = track(new THREE.CylinderGeometry(0.029, 0.029, 0.03, 14));
  exhaustBoreGeo.rotateX(Math.PI / 2);

  for (const side of [-1, 1]) {
    // Wrap-around Japanese sedan ruby-red LED taillight cluster
    const tlGroup = new THREE.Group();
    tlGroup.position.set(side * 0.56, 0.73, -2.205);
    tlGroup.rotation.y = side * -0.14;

    const tlMain = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.125, 0.065)), taillightMat);
    tlGroup.add(tlMain);

    const revLamp = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.14, 0.038, 0.072)),
      reverseLampMat,
    );
    revLamp.position.set(-side * 0.085, -0.02, -0.004);
    tlGroup.add(revLamp);

    group.add(tlGroup);

    // Lower bumper red reflector strip
    const refl = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.026, 0.024)), taillightMat);
    refl.position.set(side * 0.58, 0.39, -2.22);
    group.add(refl);

    // Chrome exhaust tailpipe with dark inner bore
    const pipe = new THREE.Mesh(exhaustGeo, chromeMat);
    pipe.position.set(side * 0.46, 0.26, -2.21);
    group.add(pipe);
    const bore = new THREE.Mesh(exhaustBoreGeo, matteTrimMat);
    bore.position.set(side * 0.46, 0.26, -2.275);
    group.add(bore);
  }

  // =========================================================================
  // 8. 4 Detailed Spoked Alloy Wheels + Rounded Tires + Brake Rotors & Calipers
  // =========================================================================
  const tireTreadGeo = track(new THREE.CylinderGeometry(0.328, 0.328, 0.165, 32));
  tireTreadGeo.rotateZ(Math.PI / 2);
  const tireShoulderGeo = track(new THREE.TorusGeometry(0.275, 0.055, 14, 32));
  tireShoulderGeo.rotateY(Math.PI / 2);
  const rimBarrelGeo = track(new THREE.CylinderGeometry(0.215, 0.215, 0.195, 28));
  rimBarrelGeo.rotateZ(Math.PI / 2);
  const rimLipGeo = track(new THREE.TorusGeometry(0.215, 0.016, 12, 28));
  rimLipGeo.rotateY(Math.PI / 2);
  const hubCapGeo = track(new THREE.CylinderGeometry(0.056, 0.062, 0.04, 16));
  hubCapGeo.rotateZ(Math.PI / 2);
  const spokeGeo = track(new THREE.BoxGeometry(0.022, 0.175, 0.022));
  const lugGeo = track(new THREE.CylinderGeometry(0.008, 0.008, 0.024, 8));
  lugGeo.rotateZ(Math.PI / 2);
  const rotorGeo = track(new THREE.CylinderGeometry(0.165, 0.165, 0.022, 24));
  rotorGeo.rotateZ(Math.PI / 2);
  const caliperGeo = track(new THREE.BoxGeometry(0.055, 0.115, 0.075));

  for (const side of [-1, 1]) {
    for (const az of [frontAxleZ, rearAxleZ]) {
      const wg = new THREE.Group();
      wg.position.set(side * wheelTrackX, wheelY, az);

      // Rounded rubber tire (tread barrel + dual curved torus sidewalls)
      const tread = new THREE.Mesh(tireTreadGeo, tireRubberMat);
      tread.castShadow = true;
      wg.add(tread);
      for (const sx of [-0.052, 0.052]) {
        const sh = new THREE.Mesh(tireShoulderGeo, tireRubberMat);
        sh.position.x = sx;
        wg.add(sh);
      }

      // Recessed alloy rim barrel + bright outer lip
      const barrel = new THREE.Mesh(rimBarrelGeo, matteTrimMat);
      wg.add(barrel);
      const lip = new THREE.Mesh(rimLipGeo, alloyMat);
      lip.position.x = side * 0.095;
      wg.add(lip);

      // Ventilated steel brake disc rotor + brake caliper inside rim
      const rotor = new THREE.Mesh(rotorGeo, brakeDiscMat);
      rotor.position.x = side * 0.025;
      wg.add(rotor);
      const caliper = new THREE.Mesh(caliperGeo, matteTrimMat);
      caliper.position.set(side * 0.032, 0.02, az > 0 ? -0.11 : 0.11);
      wg.add(caliper);

      // Center alloy hub cap
      const hub = new THREE.Mesh(hubCapGeo, alloyMat);
      hub.position.x = side * 0.09;
      wg.add(hub);

      // 5 twin-spokes (10 sculpted metallic spokes in V-pairs) + 5 chrome lug nuts
      for (let i = 0; i < 5; i++) {
        const baseAngle = (i / 5) * Math.PI * 2;
        for (const spread of [-0.14, 0.14]) {
          const ang = baseAngle + spread;
          const sp = new THREE.Mesh(spokeGeo, alloyMat);
          sp.position.set(side * 0.088, Math.cos(ang) * 0.125, Math.sin(ang) * 0.125);
          sp.rotation.x = -ang;
          wg.add(sp);
        }
        const lug = new THREE.Mesh(lugGeo, chromeMat);
        lug.position.set(side * 0.104, Math.cos(baseAngle) * 0.036, Math.sin(baseAngle) * 0.036);
        wg.add(lug);
      }

      group.add(wg);
    }
  }

  // =========================================================================
  // 9. Iconic Japanese Roof-Mounted Police Lightbar ("ブーメラン型赤色警光灯")
  //    + White Elevator Box ("昇降機") + Alternating Strobe LEDs & PointLights
  // =========================================================================
  const lightbarGroup = new THREE.Group();
  lightbarGroup.position.set(0, 1.45, -0.02);
  group.add(lightbarGroup);

  // White Toyota Crown patrol elevator pedestal housing ("昇降機") + black rubber roof gasket
  const gasket = new THREE.Mesh(track(new THREE.BoxGeometry(0.64, 0.022, 0.44)), matteTrimMat);
  gasket.position.y = 0.011;
  lightbarGroup.add(gasket);

  const elevatorBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.6, 0.085, 0.4)), whitePaintMat);
  elevatorBox.position.y = 0.062;
  elevatorBox.castShadow = true;
  lightbarGroup.add(elevatorBox);

  // Brushed aluminum center siren speaker housing
  const speakerPod = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.115, 0.24)), alloyMat);
  speakerPod.position.set(0, 0.155, 0.03);
  lightbarGroup.add(speakerPod);

  for (const sy of [0.125, 0.155, 0.185]) {
    const grilleSlot = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.18, 0.012, 0.252)),
      matteTrimMat,
    );
    grilleSlot.position.set(0, sy, 0.03);
    lightbarGroup.add(grilleSlot);
  }

  // Swept V-shaped ("Boomerang") Left & Right Ruby-Red Translucent Polycarbonate Lightbar Wings
  const leftDomeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#c80c20',
      emissive: '#ff0e26',
      emissiveIntensity: 1.4,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    }),
  );
  const rightDomeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#c80c20',
      emissive: '#ff0e26',
      emissiveIntensity: 1.4,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    }),
  );
  const leftCoreMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ff96a4',
      emissive: '#ff1a32',
      emissiveIntensity: 2.0,
      roughness: 0.1,
    }),
  );
  const rightCoreMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ff96a4',
      emissive: '#ff1a32',
      emissiveIntensity: 2.0,
      roughness: 0.1,
    }),
  );

  // Rounded capsule-like red lightbar wing geometry (box + end-cap cylinders)
  const buildRedWing = (
    side: -1 | 1,
    domeMat: THREE.Material,
    coreMat: THREE.Material,
  ): THREE.Group => {
    const wing = new THREE.Group();
    wing.position.set(side * 0.34, 0.162, -0.015);
    // Iconic Japanese V-boomerang sweep: outer tips angle gently rearward!
    wing.rotation.y = side * 0.22;

    // Dark anodized aluminum lower mounting rail
    const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.026, 0.18)), matteTrimMat);
    rail.position.y = -0.056;
    wing.add(rail);

    // Main sculpted red polycarbonate lens bar
    const lensMain = new THREE.Mesh(track(new THREE.BoxGeometry(0.44, 0.105, 0.18)), domeMat);
    wing.add(lensMain);

    // Rounded aerodynamic outer tip dome
    const outerTip = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.088, 0.09, 0.105, 16)),
      domeMat,
    );
    outerTip.position.set(side * 0.22, 0, 0);
    wing.add(outerTip);

    // Twin high-intensity inner LED/rotary flash reflector beacons protruding slightly for crisp bloom punch
    for (const bx of [-0.11, 0.11]) {
      const beacon = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.044, 0.048, 0.114, 14)),
        coreMat,
      );
      beacon.position.set(bx, 0.004, 0);
      wing.add(beacon);
    }

    return wing;
  };

  lightbarGroup.add(buildRedWing(-1, leftDomeMat, leftCoreMat));
  lightbarGroup.add(buildRedWing(1, rightDomeMat, rightCoreMat));

  // =========================================================================
  // 10. Dynamic Flashing Red Patrol PointLights + Forward-Aimed Headlight SpotLight
  // =========================================================================
  const leftRedLight = new THREE.PointLight('#ff1830', 8, 15.5, 1.65);
  leftRedLight.position.set(-0.44, 2.24, 0.08);
  group.add(leftRedLight);

  const rightRedLight = new THREE.PointLight('#ff1830', 8, 15.5, 1.65);
  rightRedLight.position.set(0.44, 2.24, 0.08);
  group.add(rightRedLight);

  // Forward-aimed SpotLight casts realistic warm headlight beams onto the wet asphalt & crosswalk
  // WITHOUT reflecting blinding white glare back onto the car's own front grille, crest & license plate!
  const frontHeadlightBeam = new THREE.SpotLight('#ffe8c4', 16.0, 14.0, 0.62, 0.72, 1.55);
  frontHeadlightBeam.position.set(0, 0.62, 2.34);
  const headlightTarget = new THREE.Object3D();
  headlightTarget.position.set(0, 0.0, 8.8);
  group.add(headlightTarget);
  frontHeadlightBeam.target = headlightTarget;
  group.add(frontHeadlightBeam);

  const rearTaillightSpill = new THREE.PointLight('#ff1a32', 1.25, 4.6, 1.9);
  rearTaillightSpill.position.set(0, 0.68, -2.72);
  group.add(rearTaillightSpill);

  // Smooth Japanese police double-pulse rotary flash wave (returns 0..1)
  const patrolPulse = (phase: number): number => {
    const p = ((phase % 1) + 1) % 1;
    // Double rapid strobe peak within the active half-cycle + smooth rotary glow tail
    const peak1 = Math.exp(-(((p - 0.12) / 0.065) ** 2));
    const peak2 = Math.exp(-(((p - 0.3) / 0.075) ** 2)) * 0.92;
    const rotaryGlow = Math.exp(-(((p - 0.22) / 0.18) ** 2)) * 0.28;
    return Math.min(1.0, Math.max(peak1, peak2) + rotaryGlow);
  };

  return {
    group,
    update(simTime: number) {
      // Authentic ~1.35 Hz alternating left/right Japanese patrol flash cycle
      const cycle = simTime * 1.35;
      const leftVal = patrolPulse(cycle);
      const rightVal = patrolPulse(cycle + 0.5);

      // Drive emissive polycarbonate domes & inner strobe cores cleanly without clipping white trunk paint!
      leftDomeMat.emissiveIntensity = 0.75 + leftVal * 3.8;
      rightDomeMat.emissiveIntensity = 0.75 + rightVal * 3.8;
      leftCoreMat.emissiveIntensity = 0.95 + leftVal * 5.8;
      rightCoreMat.emissiveIntensity = 0.95 + rightVal * 5.8;

      // Cast balanced crimson reflections across wet Tokyo puddles & storefronts without overexposing the car!
      leftRedLight.intensity = 1.6 + leftVal * 12.5;
      rightRedLight.intensity = 1.6 + rightVal * 12.5;
    },
  };
}
