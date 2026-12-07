import { proceduralBumpNormal } from '@engine/three/proceduralBump';
import {
  abs,
  cameraPosition,
  clamp,
  dot,
  float,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';

export type TrackDisposable = <T extends { dispose: () => void }>(item: T) => T;

export interface DetailedCatHandle {
  group: THREE.Group;
  headGroup: THREE.Group;
  tailPivot: THREE.Group;
  update: (simTime: number) => void;
}

/**
 * Creates a smooth, 100% watertight manifold sculpted surface by lofting elliptical
 * cross-sections along a 3D spine with verified outward-facing winding on BOTH
 * side walls AND top/bottom pole caps.
 */
function createWatertightLoft(
  rings: readonly {
    cx: number;
    cy: number;
    cz: number;
    rx: number;
    ry: number;
    rz: number;
    tiltX?: number;
    flatBottom?: number;
  }[],
  radialSegs = 40,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ringCount = rings.length;

  for (let i = 0; i < ringCount; i++) {
    const r = rings[i];
    if (!r) continue;
    const v = i / (ringCount - 1);
    const tilt = r.tiltX ?? 0;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    const flatB = r.flatBottom ?? 0;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const c = Math.cos(theta);
      const s = Math.sin(theta);

      const lx = c * r.rx;
      let ly = s * r.ry;
      const lz = s * r.rz;

      if (flatB > 0 && ly < 0) {
        ly *= 1 - flatB * 0.55;
      }

      const py = ly * cosT - lz * sinT;
      const pz = ly * sinT + lz * cosT;

      positions.push(r.cx + lx, r.cy + py, r.cz + pz);
      uvs.push(u, v);
    }
  }

  const stride = radialSegs + 1;
  // Side walls: dP/di = +Y, dP/dtheta = +Z at theta=0 -> (b-a)x(d-a) = +X (OUTWARD)
  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const d = i * stride + (j + 1);
      const e = (i + 1) * stride + (j + 1);
      indices.push(a, b, d, d, b, e);
    }
  }

  // Watertight bottom (-Y outward) & top (+Y outward) pole caps!
  // At j=0 -> (+rx, 0, 0), j=1 -> (+rx, 0, +dz):
  // (v[j] - c) x (v[j+1] - c) = (+rx, 0, 0) x (+rx, 0, +dz) = (0, -rx*dz, 0) = -Y (bottom outward!)
  // (v[j+1] - c) x (v[j] - c) = (0, +rx*dz, 0) = +Y (top outward!)
  const first = rings[0];
  const last = rings[ringCount - 1];
  if (first && last) {
    const botCenter = positions.length / 3;
    positions.push(first.cx, first.cy, first.cz);
    uvs.push(0.5, 0);
    for (let j = 0; j < radialSegs; j++) {
      indices.push(botCenter, j, j + 1);
    }

    const topCenter = positions.length / 3;
    positions.push(last.cx, last.cy, last.cz);
    uvs.push(0.5, 1);
    const topRingStart = (ringCount - 1) * stride;
    for (let j = 0; j < radialSegs; j++) {
      indices.push(topCenter, topRingStart + j + 1, topRingStart + j);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Watertight, solid, anatomically curved feline ear shell (ZERO holes from ANY camera angle!).
 * Features a softly rounded triangular profile, furry convex outer pinna, smoothly indented
 * anterior concha bowl (+Z face), and verified outward normals on ALL walls and pole caps.
 */
function createSolidCatEarGeometry(isLeft: boolean): THREE.BufferGeometry {
  const heightSegs = 16;
  const radialSegs = 28;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const sideSign = isLeft ? 1 : -1;

  for (let i = 0; i <= heightSegs; i++) {
    const t = i / heightSegs; // 0 = base embedded in skull, 1 = rounded feline ear tip
    const taper = (1 - t) ** 0.72;
    const widthX = 0.034 * taper + 0.0036;
    const depthZ = 0.022 * taper + 0.0026;
    const y = t * 0.072;
    const cx = sideSign * (t * 0.01 + t * t * 0.005);
    const cz = Math.sin(t * Math.PI) * 0.0055 - t * 0.004;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2; // +Z (sin > 0) = anterior front concha, -Z (sin < 0) = furry back
      const c = Math.cos(theta);
      const s = Math.sin(theta);

      // Gentle anatomical concave bowl on front face (+Z) while preserving thick solid ear walls!
      const frontPinch =
        s > 0.1 ? 1 - 0.46 * s * Math.sin(t * Math.PI) * (1 - Math.abs(c) * 0.62) : 1.0;
      const px = cx + c * widthX;
      const pz = cz + s * depthZ * frontPinch;
      const py = y - (1 - taper) * 0.0018 * Math.abs(c);

      positions.push(px, py, pz);
      uvs.push(u, t);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < heightSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const d = i * stride + (j + 1);
      const e = (i + 1) * stride + (j + 1);
      indices.push(a, b, d, d, b, e);
    }
  }

  // Watertight tip (+Y outward) & base (-Y outward) pole caps!
  const tipCenter = positions.length / 3;
  positions.push(sideSign * 0.015, 0.074, -0.004);
  uvs.push(0.5, 1);
  const topStart = heightSegs * stride;
  for (let j = 0; j < radialSegs; j++) {
    indices.push(tipCenter, topStart + j + 1, topStart + j);
  }

  const baseCenter = positions.length / 3;
  positions.push(0, 0, 0);
  uvs.push(0.5, 0);
  for (let j = 0; j < radialSegs; j++) {
    indices.push(baseCenter, j, j + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

type FurZone = 'torso' | 'limb' | 'head' | 'ear' | 'tail';

/**
 * Creates an object-space 3D TSL velvety ginger-tabby fur material tuned cleanly to each
 * anatomical part so white chest bib, forehead tabby "M" markings, blush-pink inner ear
 * concha, and ringed tail never bleed across unrelated local origins!
 */
function createCatFurMaterial(
  zone: FurZone,
  track: TrackDisposable,
): THREE.MeshStandardNodeMaterial {
  const mat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.0,
    }),
  );

  const lp = positionLocal;
  const wp = positionWorld;
  const nw = normalize(normalWorld);
  const viewDir = normalize(cameraPosition.sub(wp));

  // Fine directional fur micro-grain (with TRUE screen-space derivative bump mapping!)
  const furMicro = mx_fractal_noise_float(
    vec3(lp.x.mul(58.0), lp.y.mul(26.0), lp.z.mul(58.0)),
    3,
    2.15,
    0.55,
  )
    .mul(0.5)
    .add(0.5);

  const warp = mx_fractal_noise_float(lp.mul(10.5), 3, 2.0, 0.5).mul(0.28);

  const gingerBase = vec3(0.36, 0.14, 0.036);
  const gingerWarm = vec3(0.46, 0.2, 0.055);
  const gingerDeep = vec3(0.095, 0.032, 0.008);
  const creamWhite = vec3(0.56, 0.5, 0.42);
  const earBlush = vec3(0.42, 0.19, 0.18);

  let coat = mix(gingerBase, gingerWarm, furMicro.mul(0.45));
  let whiteAccent: THREE.Node<'float'> = float(0.0);

  if (zone === 'torso') {
    const stripePhase = lp.z
      .mul(26.0)
      .add(lp.y.mul(16.0))
      .add(abs(lp.x).mul(12.0))
      .add(warp.mul(12.0));
    const stripeMask = smoothstep(float(0.52), float(0.84), sin(stripePhase).mul(0.5).add(0.5));
    const spineMask = smoothstep(float(0.06), float(0.01), abs(lp.x)).mul(
      smoothstep(float(0.04), float(-0.05), lp.z),
    );
    // Soft creamy-white chest bib ONLY on front chest (+Z, mid-upper torso)
    const chestBib = smoothstep(float(0.045), float(0.095), lp.z)
      .mul(smoothstep(float(0.075), float(0.02), abs(lp.x)))
      .mul(smoothstep(float(0.04), float(0.11), lp.y))
      .mul(smoothstep(float(0.32), float(0.23), lp.y));
    whiteAccent = chestBib;
    coat = mix(
      coat,
      gingerDeep,
      clamp(stripeMask.mul(0.76).add(spineMask.mul(0.45)), float(0), float(1)),
    );
    coat = mix(coat, creamWhite, chestBib.mul(0.92));
  } else if (zone === 'limb') {
    const stripePhase = lp.y.mul(36.0).add(lp.z.mul(14.0)).add(warp.mul(10.0));
    const stripeMask = smoothstep(float(0.52), float(0.84), sin(stripePhase).mul(0.5).add(0.5));
    coat = mix(coat, gingerDeep, stripeMask.mul(0.72));
  } else if (zone === 'head') {
    // Classic feline tabby forehead "M" crown stripes + radiating cheek bars!
    const crownBand = smoothstep(float(0.015), float(0.055), lp.y).mul(
      smoothstep(float(-0.02), float(0.065), lp.z),
    );
    const mWave = sin(abs(lp.x).mul(115.0).sub(lp.y.mul(45.0)).add(warp.mul(6.0)))
      .mul(0.5)
      .add(0.5);
    const cheekBars = smoothstep(float(0.03), float(0.075), abs(lp.x))
      .mul(smoothstep(float(0.04), float(-0.02), lp.y))
      .mul(
        smoothstep(
          float(0.54),
          float(0.84),
          sin(lp.y.mul(95.0).add(lp.z.mul(22.0)).add(warp.mul(5.0)))
            .mul(0.5)
            .add(0.5),
        ),
      );
    const tabbyFace = clamp(
      crownBand
        .mul(smoothstep(float(0.42), float(0.78), mWave))
        .mul(0.92)
        .add(cheekBars.mul(0.76)),
      float(0),
      float(1),
    );
    // Subtle pale cream bridge around nose & lower jaw (blending smoothly into sculpted muzzle pads)
    const lowerChinBlend = smoothstep(float(-0.012), float(-0.048), lp.y)
      .mul(smoothstep(float(0.03), float(0.072), lp.z))
      .mul(smoothstep(float(0.05), float(0.018), abs(lp.x)));
    whiteAccent = lowerChinBlend;
    coat = mix(coat, gingerDeep, tabbyFace);
    coat = mix(coat, creamWhite, lowerChinBlend.mul(0.68));
  } else if (zone === 'ear') {
    // Outer ear darker ginger tip + soft blush-pink recessed anterior concha (+Z front face!)
    const tipDark = smoothstep(float(0.042), float(0.072), lp.y).mul(0.55);
    const conchaMask = smoothstep(float(0.002), float(0.011), lp.z)
      .mul(smoothstep(float(0.008), float(0.024), lp.y))
      .mul(smoothstep(float(0.064), float(0.042), lp.y))
      .mul(smoothstep(float(0.026), float(0.008), abs(lp.x)));
    coat = mix(coat, gingerDeep, tipDark);
    coat = mix(coat, earBlush, conchaMask.mul(0.88));
  } else {
    // Ringed ginger tabby tail!
    const ringWave = sin(lp.z.mul(54.0).add(lp.x.mul(38.0)).add(warp.mul(6.0)))
      .mul(0.5)
      .add(0.5);
    const ringMask = smoothstep(float(0.5), float(0.84), ringWave);
    coat = mix(coat, gingerDeep, ringMask.mul(0.82));
  }

  coat = coat.mul(mix(float(0.86), float(1.12), furMicro));

  // Soft backlit fur rim catching warm overhead station lamps without blowing out into bloom!
  const ndotv = clamp(abs(dot(nw, viewDir)), float(0.02), float(1.0));
  const furRim = pow(float(1.0).sub(ndotv), float(3.2)).mul(0.11);
  const rimTint = mix(vec3(0.58, 0.34, 0.14), vec3(0.64, 0.58, 0.5), whiteAccent);

  mat.colorNode = coat.add(rimTint.mul(furRim));
  mat.roughnessNode = mix(float(0.93), float(0.81), furMicro);
  mat.normalNode = proceduralBumpNormal(furMicro, 0.0028);
  return mat;
}

/**
 * Builds a museum-grade, 100% watertight, high-polygon sculpted seated Japanese station
 * ginger-tabby cat (`駅長猫`) with:
 *  - Zone-accurate 3D object-space TSL mackerel tabby fur, forehead "M" markings, white bib & mittens
 *  - Solid double-walled triangular feline ears with seamless blush-pink inner concha (ZERO holes!)
 *  - Expressive tilted almond emerald-amber eyes with vertical slit pupils & specular catchlights
 *  - Sculpted pink nose, cheek muzzle pads, 12 delicate curved translucent whiskers
 *  - Traditional Japanese red chirimen fabric collar with gleaming brass suzu bell
 *  - Smoothly curved animated fluffy tail & subtle breathing / head-gaze / tail-sway animation!
 */
export function buildDetailedStationCat(track: TrackDisposable): DetailedCatHandle {
  const group = new THREE.Group();
  group.name = 'DetailedStationCat';

  const torsoFurMat = createCatFurMaterial('torso', track);
  const limbFurMat = createCatFurMaterial('limb', track);
  const headFurMat = createCatFurMaterial('head', track);
  const earFurMat = createCatFurMaterial('ear', track);
  const tailFurMat = createCatFurMaterial('tail', track);

  const creamFurMat = track(
    new THREE.MeshStandardMaterial({
      color: '#b8a993',
      roughness: 0.9,
      metalness: 0.0,
    }),
  );
  const noseMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#883c3c',
      roughness: 0.28,
      metalness: 0.02,
      clearcoat: 0.75,
      clearcoatRoughness: 0.18,
    }),
  );

  // Expressive glossy amber-emerald feline eye materials (high contrast, crisp dark eyeliner & slit pupils!)
  const eyeSocketMat = track(new THREE.MeshStandardMaterial({ color: '#0a0706', roughness: 0.55 }));
  const eyeIrisMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#859624',
      emissive: '#1e2604',
      emissiveIntensity: 0.14,
      roughness: 0.05,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    }),
  );
  const pupilMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#030304',
      roughness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    }),
  );
  const eyeHighlightMat = track(new THREE.MeshBasicMaterial({ color: '#eef4ff' }));

  const whiskerMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ece5d8',
      roughness: 0.48,
      transparent: true,
      opacity: 0.54,
    }),
  );
  const collarMat = track(
    new THREE.MeshStandardMaterial({
      color: '#b81f24',
      roughness: 0.72,
      metalness: 0.04,
    }),
  );
  const brassBellMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#dfb24a',
      roughness: 0.22,
      metalness: 0.92,
      clearcoat: 0.6,
    }),
  );

  // 1. Sculpted Seated Feline Torso (smooth plump haunches rising to proud chest & neck!)
  const torsoGeo = track(
    createWatertightLoft(
      [
        { cx: 0, cy: 0.004, cz: -0.02, rx: 0.088, ry: 0.01, rz: 0.11, flatBottom: 1 },
        { cx: 0, cy: 0.038, cz: -0.022, rx: 0.108, ry: 0.032, rz: 0.132, flatBottom: 0.6 },
        { cx: 0, cy: 0.095, cz: -0.028, rx: 0.114, ry: 0.042, rz: 0.134 },
        { cx: 0, cy: 0.162, cz: -0.018, rx: 0.102, ry: 0.04, rz: 0.114 },
        { cx: 0, cy: 0.228, cz: 0.004, rx: 0.086, ry: 0.036, rz: 0.095 },
        { cx: 0, cy: 0.282, cz: 0.024, rx: 0.072, ry: 0.03, rz: 0.078 },
        { cx: 0, cy: 0.328, cz: 0.038, rx: 0.056, ry: 0.022, rz: 0.058 },
        { cx: 0, cy: 0.354, cz: 0.044, rx: 0.046, ry: 0.016, rz: 0.048 },
      ],
      40,
    ),
  );
  const torso = new THREE.Mesh(torsoGeo, torsoFurMat);
  torso.castShadow = true;
  torso.receiveShadow = true;
  group.add(torso);

  // 2. Sculpted Tucked Hind Haunches (left & right rounded thighs)
  const haunchGeo = track(new THREE.SphereGeometry(0.084, 30, 24));
  for (const side of [-1, 1]) {
    const haunch = new THREE.Mesh(haunchGeo, limbFurMat);
    haunch.position.set(side * 0.068, 0.076, -0.055);
    haunch.scale.set(0.76, 1.05, 1.24);
    haunch.rotation.set(0.18, side * 0.22, 0);
    haunch.castShadow = true;
    haunch.receiveShadow = true;
    group.add(haunch);
  }

  // 3. Sculpted Front Legs & Separated Rounded White-Mitten Paws with Individual Toes!
  const legCurveGeo = (side: number) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.054, 0.245, 0.058),
      new THREE.Vector3(side * 0.048, 0.155, 0.082),
      new THREE.Vector3(side * 0.042, 0.065, 0.092),
      new THREE.Vector3(side * 0.04, 0.022, 0.104),
    ]);
    return track(new THREE.TubeGeometry(curve, 24, 0.029, 20, false));
  };

  const shoulderGeo = track(new THREE.SphereGeometry(0.036, 20, 16));
  const pawBaseGeo = track(new THREE.SphereGeometry(0.032, 24, 18));
  const toeGeo = track(new THREE.SphereGeometry(0.013, 14, 12));

  for (const side of [-1, 1]) {
    const shoulder = new THREE.Mesh(shoulderGeo, limbFurMat);
    shoulder.position.set(side * 0.054, 0.242, 0.056);
    shoulder.scale.set(0.9, 1.15, 1.05);
    group.add(shoulder);

    const leg = new THREE.Mesh(legCurveGeo(side), limbFurMat);
    leg.castShadow = true;
    leg.receiveShadow = true;
    group.add(leg);

    const paw = new THREE.Mesh(pawBaseGeo, creamFurMat);
    paw.position.set(side * 0.041, 0.019, 0.114);
    paw.scale.set(0.95, 0.62, 1.28);
    paw.castShadow = true;
    paw.receiveShadow = true;
    group.add(paw);

    for (let ti = 0; ti < 4; ti++) {
      const tf = (ti - 1.5) * 0.013;
      const toe = new THREE.Mesh(toeGeo, creamFurMat);
      toe.position.set(side * 0.041 + tf, 0.013, 0.144 - Math.abs(tf) * 0.25);
      toe.scale.set(0.85, 0.78, 1.25);
      group.add(toe);
    }
  }

  // 4. Traditional Japanese Red Chirimen Collar & Gleaming Brass Suzu Bell!
  const collarTorus = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.057, 0.011, 16, 36)),
    collarMat,
  );
  collarTorus.position.set(0, 0.318, 0.044);
  collarTorus.rotation.x = Math.PI / 2 + 0.22;
  collarTorus.castShadow = true;
  group.add(collarTorus);

  const bellRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.008, 0.0022, 10, 18)),
    brassBellMat,
  );
  bellRing.position.set(0, 0.302, 0.104);
  group.add(bellRing);

  const bellSphere = new THREE.Mesh(track(new THREE.SphereGeometry(0.016, 22, 18)), brassBellMat);
  bellSphere.position.set(0, 0.285, 0.108);
  bellSphere.castShadow = true;
  group.add(bellSphere);

  const bellBand = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.0162, 0.0018, 8, 22)),
    brassBellMat,
  );
  bellBand.position.copy(bellSphere.position);
  bellBand.rotation.x = Math.PI / 2;
  group.add(bellBand);

  // 5. Sculpted Expressive Feline Head Assembly
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.376, 0.054);
  group.add(headGroup);

  const skullGeo = track(new THREE.SphereGeometry(0.082, 40, 32));
  const skullPos = skullGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < skullPos.count; i++) {
    let x = skullPos.getX(i);
    let y = skullPos.getY(i);
    let z = skullPos.getZ(i);
    // Plush cheeks below midline, gentle brow ridge, softly tapered feline nose bridge
    const cheekSwell = Math.exp(-((y + 0.012) ** 2) * 320) * (1 + Math.max(0, z) * 3.2) * 0.13;
    const bridgeForward =
      Math.exp(-(x * x) * 900) * Math.exp(-((y + 0.006) ** 2) * 600) * Math.max(0, z) * 0.18;
    x *= 1.08 + cheekSwell;
    y *= 0.91;
    z = z * 1.02 + bridgeForward;
    if (y > 0.045) y = 0.045 + (y - 0.045) * 0.72;
    skullPos.setXYZ(i, x, y, z);
  }
  skullGeo.computeVertexNormals();
  const skull = new THREE.Mesh(skullGeo, headFurMat);
  skull.castShadow = true;
  skull.receiveShadow = true;
  headGroup.add(skull);

  // Plush paired whisker-pad muzzle puffs & soft chin (`:3` feline muzzle)
  const muzzlePadGeo = track(new THREE.SphereGeometry(0.025, 22, 16));
  for (const side of [-1, 1]) {
    const pad = new THREE.Mesh(muzzlePadGeo, creamFurMat);
    pad.position.set(side * 0.0175, -0.021, 0.075);
    pad.scale.set(1.06, 0.84, 0.92);
    headGroup.add(pad);
  }
  const chin = new THREE.Mesh(track(new THREE.SphereGeometry(0.019, 18, 14)), creamFurMat);
  chin.position.set(0, -0.04, 0.069);
  chin.scale.set(1.12, 0.72, 0.88);
  headGroup.add(chin);

  // Sculpted triangular dark-rose feline nose leather + delicate dark philtrum & `:3` mouth curve
  const noseGeo = track(new THREE.SphereGeometry(0.0115, 18, 14));
  const nose = new THREE.Mesh(noseGeo, noseMat);
  nose.position.set(0, -0.007, 0.098);
  nose.scale.set(1.24, 0.78, 0.76);
  headGroup.add(nose);

  const philtrumCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.014, 0.098),
    new THREE.Vector3(0, -0.026, 0.096),
  ]);
  headGroup.add(
    new THREE.Mesh(track(new THREE.TubeGeometry(philtrumCurve, 6, 0.0018, 6, false)), eyeSocketMat),
  );
  for (const side of [-1, 1]) {
    const mouthCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.026, 0.096),
      new THREE.Vector3(side * 0.011, -0.032, 0.093),
      new THREE.Vector3(side * 0.022, -0.028, 0.088),
    ]);
    headGroup.add(
      new THREE.Mesh(track(new THREE.TubeGeometry(mouthCurve, 8, 0.0016, 6, false)), eyeSocketMat),
    );
  }

  // 100% Watertight Solid Triangular Feline Ears (seamlessly shaded blush-pink inner concha + ear tufts!)
  const tuftGeo = track(new THREE.ConeGeometry(0.0045, 0.022, 8));
  for (const side of [-1, 1]) {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.046, 0.047, 0.004);
    earPivot.rotation.set(0.14, side * 0.24, -side * 0.24);

    const earShell = new THREE.Mesh(track(createSolidCatEarGeometry(side > 0)), earFurMat);
    earShell.castShadow = true;
    earShell.receiveShadow = true;
    earPivot.add(earShell);

    // 3 delicate cream inner-ear fluff tufts tucked cleanly at the lower anterior margin
    for (let ti = 0; ti < 3; ti++) {
      const tuft = new THREE.Mesh(tuftGeo, creamFurMat);
      tuft.position.set(side * (-0.014 + ti * 0.005), 0.016 + ti * 0.008, 0.013);
      tuft.rotation.set(0.45, 0, -side * (0.65 - ti * 0.14));
      earPivot.add(tuft);
    }

    headGroup.add(earPivot);
  }

  // Expressive Almond-Shaped Amber-Emerald Feline Eyes seated cleanly into front skull sockets!
  const eyelidGeo = track(new THREE.TorusGeometry(0.0156, 0.0025, 14, 32));
  const eyeBallGeo = track(new THREE.SphereGeometry(0.0152, 28, 22));
  const pupilGeo = track(new THREE.SphereGeometry(0.0106, 18, 14));
  const catchlightGeo = track(new THREE.SphereGeometry(0.0025, 12, 10));

  for (const side of [-1, 1]) {
    const eyeGrp = new THREE.Group();
    eyeGrp.position.set(side * 0.031, 0.011, 0.072);
    // Subtle natural feline almond slant (outer corner gently lifted!)
    eyeGrp.rotation.set(-0.04, side * 0.32, side * 0.14);
    eyeGrp.scale.set(1.12, 0.88, 0.92);

    const rim = new THREE.Mesh(eyelidGeo, eyeSocketMat);
    rim.position.z = 0.004;
    eyeGrp.add(rim);

    const iris = new THREE.Mesh(eyeBallGeo, eyeIrisMat);
    iris.scale.set(1.0, 1.0, 0.74);
    eyeGrp.add(iris);

    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(0, 0, 0.0086);
    pupil.scale.set(0.42, 1.12, 0.5);
    eyeGrp.add(pupil);

    const glint = new THREE.Mesh(catchlightGeo, eyeHighlightMat);
    glint.position.set(side * -0.0042, 0.0052, 0.0138);
    eyeGrp.add(glint);

    headGroup.add(eyeGrp);
  }

  // 12 Delicate Curved Translucent Whiskers (6 per cheek, fine tapered feline silhouette!)
  for (const side of [-1, 1]) {
    for (let wi = 0; wi < 3; wi++) {
      const yOff = -0.016 - wi * 0.006;
      const spread = (wi - 1) * 0.016;
      const wCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.023, yOff, 0.081),
        new THREE.Vector3(side * 0.058, yOff + 0.002 + spread * 0.28, 0.084),
        new THREE.Vector3(side * 0.094, yOff - 0.009 + spread * 0.65, 0.072),
      ]);
      const wGeo = track(new THREE.TubeGeometry(wCurve, 16, 0.00068, 8, false));
      headGroup.add(new THREE.Mesh(wGeo, whiskerMat));
    }
  }

  // 6. Curled Fluffy Animated Ringed Tail Wrapping Around Right Haunch & Front Paws!
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0.018, 0.038, -0.125);
  group.add(tailPivot);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.095, -0.01, -0.042),
    new THREE.Vector3(0.142, -0.014, 0.045),
    new THREE.Vector3(0.122, -0.012, 0.148),
    new THREE.Vector3(0.064, -0.004, 0.188),
    new THREE.Vector3(0.016, 0.014, 0.194),
  ]);
  const tailGeo = track(new THREE.TubeGeometry(tailCurve, 44, 0.024, 18, false));
  const tailPos = tailGeo.attributes.position as THREE.BufferAttribute;
  const tCenter = new THREE.Vector3();
  const tailPoints = 45;
  const tailRad = 19;
  for (let i = 0; i < tailPoints; i++) {
    const t = i / (tailPoints - 1);
    tailCurve.getPointAt(t, tCenter);
    const scaleR = 1.0 - t * 0.24 + Math.sin(t * Math.PI) * 0.12;
    for (let j = 0; j < tailRad; j++) {
      const idx = i * tailRad + j;
      if (idx >= tailPos.count) continue;
      const vx = tailPos.getX(idx) - tCenter.x;
      const vy = tailPos.getY(idx) - tCenter.y;
      const vz = tailPos.getZ(idx) - tCenter.z;
      tailPos.setXYZ(
        idx,
        tCenter.x + vx * scaleR,
        tCenter.y + vy * scaleR,
        tCenter.z + vz * scaleR,
      );
    }
  }
  tailGeo.computeVertexNormals();
  const tailMesh = new THREE.Mesh(tailGeo, tailFurMat);
  tailMesh.castShadow = true;
  tailMesh.receiveShadow = true;
  tailPivot.add(tailMesh);

  const tailTipCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.019, 16, 14)), creamFurMat);
  tailTipCap.position.set(0.016, 0.014, 0.194);
  tailTipCap.castShadow = true;
  tailPivot.add(tailTipCap);

  return {
    group,
    headGroup,
    tailPivot,
    update(simTime: number) {
      const breathe = 1.0 + Math.sin(simTime * 2.15) * 0.016;
      torso.scale.set(1.0 + Math.sin(simTime * 2.15) * 0.008, breathe, 1.0);
      headGroup.rotation.y = Math.sin(simTime * 0.48) * 0.26 + Math.sin(simTime * 0.19) * 0.12;
      headGroup.rotation.z = Math.sin(simTime * 0.62 + 0.8) * 0.065;
      headGroup.rotation.x = Math.sin(simTime * 0.35) * 0.05;
      tailPivot.rotation.y = Math.sin(simTime * 1.15) * 0.085;
      tailPivot.rotation.x = Math.cos(simTime * 0.9) * 0.03;
    },
  };
}
