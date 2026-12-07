import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import { SIDEWALK_Y, sampleSidewalkMask, sampleStreetHeight } from './geometry';

export interface LeopardDetailHandles {
  antennas: {
    group: THREE.Group;
    angleX: number;
    velX: number;
    angleZ: number;
    velZ: number;
    stiffness: number;
  }[];
  exciteAntennas: (impulseX: number, impulseZ: number) => void;
  updateAntennas: (dt: number, elapsed: number) => void;
}

export interface BattlefieldMicroDetailHandles {
  update: (elapsed: number, blastWind: number) => void;
}

/**
 * Stamps a uniform `aAo` vertex attribute onto procedural BufferGeometries that share
 * the Leopard's TSL `createLeopardArmorNodeMaterial` so WebGPU never warns or falls back to 0.0!
 */
function withAoAttribute<T extends THREE.BufferGeometry>(
  geo: T,
  aoValue = 0.92,
  wearValue = 0.18,
): T {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (pos) {
    if (!geo.attributes.aAo) {
      const arr = new Float32Array(pos.count);
      arr.fill(aoValue);
      geo.setAttribute('aAo', new THREE.BufferAttribute(arr, 1));
    }
    if (!geo.attributes.aWear) {
      const wArr = new Float32Array(pos.count);
      wArr.fill(wearValue);
      geo.setAttribute('aWear', new THREE.BufferAttribute(wArr, 1));
    }
  }
  return geo;
}

/** Creates a weathered tactical vehicle number canvas decal (zero national insignia!) */
function createTacticalNumberTexture(disposables: DisposableBag): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.clearRect(0, 0, 256, 256);

  ctx.fillStyle = 'rgba(220, 218, 206, 0.84)';
  ctx.font = '900 108px "Arial Black", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('214', 128, 128);

  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 48; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    const r = 1.5 + (i % 5) * 1.6;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return disposables.track(tex);
}

/**
 * Attaches precision CAD mechanical components to the Leopard 2A7V hull, roadwheels,
 * turret, PERI R17A3, and 120mm Rh-120 L/55A1 cannon — every coordinate raycast-verified
 * flush against `compiledTankMeshes.ts` with ZERO floating parts, ZERO duplicate overlaps,
 * and dedicated non-vertexColors PBR materials so ZERO parts ever render black!
 */
export function attachLeopard2A7VDetailKit(
  targets: {
    tankRoot: THREE.Group;
    hullSuspGroup: THREE.Group;
    turretPivot: THREE.Group;
    periPivot: THREE.Group;
    gunElevPivot: THREE.Group;
    gunRecoilGroup: THREE.Group;
  },
  mats: {
    armorMat: THREE.Material;
    gunBarrelMat: THREE.Material;
    rustedSteelPBR: { map: THREE.Texture; normalMap: THREE.Texture };
    burlapPBR: { map: THREE.Texture; normalMap: THREE.Texture };
  },
  disposables: DisposableBag,
): LeopardDetailHandles {
  const { tankRoot, hullSuspGroup, turretPivot, periPivot, gunElevPivot, gunRecoilGroup } = targets;

  // Dedicated non-vertexColors PBR materials (avoids WebGPU missing `color` attribute black-out!)
  const gunmetalMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: mats.rustedSteelPBR.map,
      normalMap: mats.rustedSteelPBR.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: '#343b42',
      roughness: 0.44,
      metalness: 0.74,
    }),
  );
  const brushedSteelMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#727a82',
      roughness: 0.32,
      metalness: 0.88,
    }),
  );
  const rubberMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#1b1d20',
      roughness: 0.88,
      metalness: 0.06,
    }),
  );
  const tarpOliveMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: mats.burlapPBR.map,
      normalMap: mats.burlapPBR.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: '#434d38',
      roughness: 0.88,
      metalness: 0.02,
    }),
  );
  const burlapPackMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: mats.burlapPBR.map,
      normalMap: mats.burlapPBR.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      color: '#7c725a',
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  const jerrycanMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#36412e',
      roughness: 0.52,
      metalness: 0.42,
    }),
  );
  const brassMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#c9a13e',
      roughness: 0.3,
      metalness: 0.92,
    }),
  );
  const woodHandleMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#6e4f33',
      roughness: 0.84,
      metalness: 0.02,
    }),
  );
  const periscopeGlassMat = disposables.track(
    new THREE.MeshPhysicalMaterial({
      color: '#14443a',
      emissive: '#0e322a',
      emissiveIntensity: 0.6,
      roughness: 0.08,
      metalness: 0.2,
      clearcoat: 1.0,
    }),
  );
  const tailLightMat = disposables.track(
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.22, 0.12) }),
  );
  const boreVoidMat = disposables.track(new THREE.MeshBasicMaterial({ color: '#030304' }));

  const numTex = createTacticalNumberTexture(disposables);
  const numDecalMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: numTex,
      transparent: true,
      roughness: 0.74,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );

  // =========================================================================
  // 1. HULL SUPER-DETAILS (Exact Raycast-Verified Flush Placement!)
  //    Front ballistic skirts (`z > 0.65`): outer X = 1.350..1.364
  //    Rear skirts (`z <= 0.65`): outer X = 1.293..1.303
  // =========================================================================
  const boltGeo = disposables.track(new THREE.CylinderGeometry(0.015, 0.015, 0.018, 6));
  const boltPositions: [number, number, number, number][] = [];
  const hingeGeo = disposables.track(new THREE.BoxGeometry(0.032, 0.052, 0.082));
  const seamGeo = disposables.track(new THREE.BoxGeometry(0.018, 0.44, 0.016));

  for (const side of [-1, 1]) {
    for (let zi = 0; zi < 16; zi++) {
      const z = -2.12 + zi * 0.285;
      const isFrontSkirt = z > 0.65;
      const topX = side * (isFrontSkirt ? 1.366 : 1.304);
      const lowX = side * (isFrontSkirt ? 1.326 : 1.288);
      boltPositions.push([topX, 0.91, z, Math.PI / 2]);
      boltPositions.push([lowX, 0.51, z, Math.PI / 2]);
    }

    // Flush skirt hinges & modular panel rubber seams following the exact front/rear step!
    for (let pi = 0; pi < 7; pi++) {
      const pz = -1.92 + pi * 0.66;
      const isFront = pz > 0.65;
      const sx = side * (isFront ? 1.356 : 1.298);
      const hinge = new THREE.Mesh(hingeGeo, gunmetalMat);
      hinge.position.set(sx, 0.955, pz);
      hullSuspGroup.add(hinge);
      const seam = new THREE.Mesh(seamGeo, rubberMat);
      seam.position.set(sx, 0.71, pz + 0.33);
      hullSuspGroup.add(seam);
    }

    // (Lower rubberized skirt trim strips are baked directly onto each tilted ballistic skirt panel in build.py
    //  so dual roadwheels, idler, sprocket & articulated Diehl 570FT tracks stay crisply visible underneath!)

    // Bosch Armored Headlight Wire Brush-Guard Cages framing the existing front marker lights!
    const cageGrp = new THREE.Group();
    cageGrp.position.set(side * 1.06, 0.89, 2.43);
    const guardBarGeo = disposables.track(new THREE.BoxGeometry(0.18, 0.012, 0.14));
    for (const gy of [-0.065, 0.065]) {
      const bar = new THREE.Mesh(guardBarGeo, gunmetalMat);
      bar.position.set(0, gy, 0.02);
      cageGrp.add(bar);
    }
    const guardSideGeo = disposables.track(new THREE.BoxGeometry(0.012, 0.14, 0.14));
    for (const gx of [-0.088, 0.088]) {
      const sbar = new THREE.Mesh(guardSideGeo, gunmetalMat);
      sbar.position.set(gx, 0, 0.02);
      cageGrp.add(sbar);
    }
    hullSuspGroup.add(cageGrp);

    // Rear blackout brake taillights flush on rear hull plate (`z = -2.62`)
    const rearLamp = new THREE.Mesh(
      disposables.track(new THREE.BoxGeometry(0.09, 0.045, 0.03)),
      tailLightMat,
    );
    rearLamp.position.set(side * 1.12, 0.94, -2.625);
    hullSuspGroup.add(rearLamp);
  }

  const hullBolts = new THREE.InstancedMesh(boltGeo, brushedSteelMat, boltPositions.length);
  const dummy = new THREE.Object3D();
  boltPositions.forEach(([x, y, z, rz], idx) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, rz);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    hullBolts.setMatrixAt(idx, dummy.matrix);
  });
  hullBolts.instanceMatrix.needsUpdate = true;
  hullSuspGroup.add(hullBolts);

  // Braided Steel Front Recovery Tow Cable draped cleanly BELOW the lower front nose & spare tracks,
  // hooking cleanly into the forged front recovery eyes at `(±0.68, 0.62, 2.74)` with ZERO glacis clipping!
  const frontCableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.68, 0.62, 2.74),
    new THREE.Vector3(-0.38, 0.545, 2.79),
    new THREE.Vector3(0.0, 0.525, 2.805),
    new THREE.Vector3(0.38, 0.545, 2.79),
    new THREE.Vector3(0.68, 0.62, 2.74),
  ]);
  const frontCable = new THREE.Mesh(
    disposables.track(new THREE.TubeGeometry(frontCableCurve, 36, 0.02, 10, false)),
    brushedSteelMat,
  );
  frontCable.castShadow = true;
  hullSuspGroup.add(frontCable);

  // Forged steel tow-eye shackles clamping the braided tow cable onto the front recovery hooks
  const shackleGeo = disposables.track(new THREE.TorusGeometry(0.036, 0.011, 10, 18));
  for (const sx of [-0.68, 0.68]) {
    const shackle = new THREE.Mesh(shackleGeo, gunmetalMat);
    shackle.position.set(sx, 0.62, 2.735);
    shackle.rotation.y = Math.PI / 2;
    hullSuspGroup.add(shackle);
  }

  // (Driver's armored periscope hood & 3 tinted vision blocks are already built directly
  //  into `leopard_hull` + `leopard_hull_dark` at Z=[1.35..1.85], Y=[1.00..1.08], sitting
  //  cleanly above the flush front glacis composite appliqué armor plate!)

  // MTU MB 873 Rear Engine Deck: Twin Circular Cooling Fan Grilles FLUSH at `y = 1.132`!
  const fanRingGeo = disposables.track(new THREE.TorusGeometry(0.31, 0.024, 10, 28));
  fanRingGeo.rotateX(Math.PI / 2);
  const fanMeshGeo = disposables.track(new THREE.CylinderGeometry(0.3, 0.3, 0.018, 24));
  const fanLouverGeo = disposables.track(new THREE.BoxGeometry(0.52, 0.014, 0.02));
  for (const fx of [-0.52, 0.52]) {
    const ring = new THREE.Mesh(fanRingGeo, gunmetalMat);
    ring.position.set(fx, 1.136, -1.68);
    hullSuspGroup.add(ring);
    const cavity = new THREE.Mesh(fanMeshGeo, boreVoidMat);
    cavity.position.set(fx, 1.129, -1.68);
    hullSuspGroup.add(cavity);
    for (let li = -4; li <= 4; li++) {
      const louver = new THREE.Mesh(fanLouverGeo, gunmetalMat);
      louver.position.set(fx, 1.14, -1.68 + li * 0.06);
      louver.rotation.x = 0.35;
      hullSuspGroup.add(louver);
    }
  }
  // Rear radiator exhaust rectangular armored slat grille FLUSH at `y = 1.078`!
  const exhSlatGeo = disposables.track(new THREE.BoxGeometry(1.58, 0.018, 0.042));
  for (let ei = 0; ei < 6; ei++) {
    const slat = new THREE.Mesh(exhSlatGeo, gunmetalMat);
    slat.position.set(0, 1.08, -2.12 - ei * 0.068);
    slat.rotation.x = -0.35;
    hullSuspGroup.add(slat);
  }

  // Pioneer Tools strapped flush on raised starboard rear sponson deck (`y = 1.235` raycast verified!)
  const shovelHandle = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 10)),
    woodHandleMat,
  );
  shovelHandle.rotation.x = Math.PI / 2;
  shovelHandle.position.set(1.06, 1.248, -1.75);
  const shovelBlade = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.15, 0.014, 0.21)),
    gunmetalMat,
  );
  shovelBlade.position.set(1.06, 1.246, -2.24);
  hullSuspGroup.add(shovelHandle, shovelBlade);

  // 14 Precision 6-Bolt Roadwheel Hubcaps mounted flush on all roadwheels (`x = ±1.168`)!
  const hubCapGeo = disposables.track(new THREE.CylinderGeometry(0.088, 0.094, 0.042, 16));
  hubCapGeo.rotateZ(Math.PI / 2);
  const hubBoltGeo = disposables.track(new THREE.CylinderGeometry(0.01, 0.01, 0.022, 6));
  hubBoltGeo.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    for (let wi = 0; wi < 7; wi++) {
      const wz = -1.78 + wi * 0.595;
      const hx = side * 1.168;
      const cap = new THREE.Mesh(hubCapGeo, gunmetalMat);
      cap.position.set(hx, 0.305, wz);
      tankRoot.add(cap);
      for (let bi = 0; bi < 6; bi++) {
        const ang = (bi / 6) * Math.PI * 2;
        const hb = new THREE.Mesh(hubBoltGeo, brushedSteelMat);
        hb.position.set(
          hx + side * 0.018,
          0.305 + Math.sin(ang) * 0.062,
          wz + Math.cos(ang) * 0.062,
        );
        tankRoot.add(hb);
      }
    }
  }

  // =========================================================================
  // 2. TURRET SUPER-DETAILS (ZERO duplicates of existing compiled smoke tubes or MG3!)
  // =========================================================================
  // Weathered Tactical Number `214` centered flush on the sloped turret side appliqué panel (zero clipping!)
  const turretDecalGeo = disposables.track(new THREE.PlaneGeometry(0.34, 0.34));
  for (const side of [-1, 1]) {
    const num = new THREE.Mesh(turretDecalGeo, numDecalMat);
    num.position.set(side * 1.138, 0.42, 0.22);
    num.rotation.order = 'YXZ';
    num.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    num.rotation.x = 0.174; // matches 10° inward-sloped cheek angle of tr_smod_f!
    num.renderOrder = 4;
    turretPivot.add(num);
  }

  // Commander's Cupola Tinted Vision Lenses on the EXISTING 6 periscopes (`y = 0.74`) + Hatch Grab-Handle!
  const cupLensGeo = disposables.track(new THREE.PlaneGeometry(0.056, 0.026));
  const cupPeriscopeCoords: readonly [number, number, number][] = [
    [-0.67, -0.1, -Math.PI / 2],
    [-0.48, 0.08, 0],
    [-0.22, 0.0, Math.PI / 2],
    [-0.17, -0.26, Math.PI / 2],
    [-0.36, -0.44, Math.PI],
    [-0.62, -0.36, -Math.PI / 2],
  ];
  for (const [px, pz, pyaw] of cupPeriscopeCoords) {
    const pLens = new THREE.Mesh(cupLensGeo, periscopeGlassMat);
    pLens.position.set(px + Math.sin(pyaw) * 0.032, 0.742, pz + Math.cos(pyaw) * 0.032);
    pLens.rotation.y = pyaw;
    turretPivot.add(pLens);
  }

  // (EMES-15 Gunner's Sight Doghouse armored open shutter doors are sculpted directly in build.py!)

  // PERI R17A3 Mounting Collar & Rain Visor on `periPivot`
  const periCollar = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.118, 0.132, 0.042, 22)),
    gunmetalMat,
  );
  periCollar.position.y = 0.021;
  periPivot.add(periCollar);
  const periVisor = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.17, 0.02, 0.11)),
    gunmetalMat,
  );
  periVisor.position.set(0, 0.31, 0.14);
  periPivot.add(periVisor);

  // Gleaming Brass 7.62mm Ammunition Feed Belt & Brushed Flash Hider dressing the EXISTING compiled MG3!
  // (Existing compiled MG3 receiver sits at `x:[0.49..0.59], y:[0.89..0.99], z:[0.07..0.41]`, barrel to `z=0.84`!)
  const mgFlashHider = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.024, 0.018, 0.085, 12)),
    brushedSteelMat,
  );
  mgFlashHider.rotation.x = Math.PI / 2;
  mgFlashHider.position.set(0.51, 0.965, 0.855);
  turretPivot.add(mgFlashHider);
  const cartGeo = disposables.track(new THREE.CylinderGeometry(0.005, 0.005, 0.055, 6));
  cartGeo.rotateZ(Math.PI / 2);
  for (let bi = 0; bi < 6; bi++) {
    const cart = new THREE.Mesh(cartGeo, brassMat);
    cart.position.set(0.595, 0.955 - bi * 0.011, 0.24 + (bi % 2) * 0.008);
    turretPivot.add(cart);
  }

  // Loaded Turret Rear Bustle Stowage TUCKED SNUGLY INSIDE the existing rear rack (`z = -1.86`, `y = 0.30..0.66`)!
  // (Existing compiled jerrycan occupies `x: [-0.73..-0.51]`; we pack tarp roll, jerrycan & pack cleanly beside it!)
  const bustleGrp = new THREE.Group();
  bustleGrp.position.set(0.08, 0.46, -1.78);
  const tarpRoll = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.115, 0.11, 1.24, 18)),
    tarpOliveMat,
  );
  tarpRoll.rotation.z = Math.PI / 2;
  tarpRoll.position.set(0.04, 0.24, -0.02);
  tarpRoll.castShadow = true;
  bustleGrp.add(tarpRoll);
  const strapGeo = disposables.track(new THREE.TorusGeometry(0.118, 0.011, 8, 22));
  strapGeo.rotateY(Math.PI / 2);
  for (const sx of [-0.42, 0.04, 0.5]) {
    const strap = new THREE.Mesh(strapGeo, rubberMat);
    strap.position.set(sx, 0.24, -0.02);
    bustleGrp.add(strap);
  }
  const jerry2 = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.16, 0.32, 0.24)),
    jerrycanMat,
  );
  jerry2.position.set(-0.34, 0.0, -0.02);
  jerry2.castShadow = true;
  bustleGrp.add(jerry2);
  const camoPack = new THREE.Mesh(
    disposables.track(new THREE.DodecahedronGeometry(0.2, 1)),
    burlapPackMat,
  );
  camoPack.scale.set(1.55, 0.8, 0.88);
  camoPack.position.set(0.26, 0.01, -0.02);
  camoPack.castShadow = true;
  bustleGrp.add(camoPack);
  turretPivot.add(bustleGrp);

  // Twin Physically-Flexing SEM-80/90 VHF Whip Antennas mounted directly onto the EXISTING antenna bases!
  // (Exact compiled base coordinates: `x = ±0.76, y = 0.79, z = -1.52`; static rods stripped in `scene.ts`!)
  const antennas: LeopardDetailHandles['antennas'] = [];
  const antSpringGeo = disposables.track(new THREE.CylinderGeometry(0.024, 0.03, 0.12, 12));
  const antRodGeo = disposables.track(new THREE.CylinderGeometry(0.004, 0.01, 1.85, 10));
  antRodGeo.translate(0, 0.925, 0);
  const antTipGeo = disposables.track(new THREE.SphereGeometry(0.01, 10, 8));

  for (const [ax, az, stiff] of [
    [-0.76, -1.52, 26.0],
    [0.76, -1.52, 21.5],
  ] as const) {
    const base = new THREE.Mesh(antSpringGeo, gunmetalMat);
    base.position.set(ax, 0.78, az);
    turretPivot.add(base);

    const antPivot = new THREE.Group();
    antPivot.position.set(ax, 0.83, az);
    const rod = new THREE.Mesh(antRodGeo, rubberMat);
    antPivot.add(rod);
    const tip = new THREE.Mesh(antTipGeo, brushedSteelMat);
    tip.position.y = 1.85;
    antPivot.add(tip);
    turretPivot.add(antPivot);

    antennas.push({
      group: antPivot,
      angleX: 0,
      velX: 0,
      angleZ: 0,
      velZ: 0,
      stiffness: stiff,
    });
  }

  // =========================================================================
  // 2b. PRECISION CHAMFERED LEOPARD 2A7V ARMORED GUN MANTLET HOUSING (`Blende`),
  //     RECOIL CRADLE FLANGE, COAXIAL 7.62mm MG3 PORT & FERO-Z18 AUXILIARY SIGHT!
  //     Mounted on `gunElevPivot` so it pitches cleanly while barrel recoils through it!
  // =========================================================================
  const mantletGrp = new THREE.Group();
  mantletGrp.name = 'Leopard_ArmoredGunMantlet';

  // Main beveled NATO-camo composite mantlet shield cleanly capping the dark turret recess (`z = -0.06..0.28`)
  const mantletCore = new THREE.Mesh(
    disposables.track(withAoAttribute(new THREE.BoxGeometry(0.51, 0.37, 0.32), 0.96)),
    mats.armorMat,
  );
  mantletCore.position.set(0, 0.01, 0.11);
  mantletCore.castShadow = true;
  mantletCore.receiveShadow = true;
  mantletGrp.add(mantletCore);

  // Sloped upper & lower armor chamfer plates on mantlet brow and chin
  const mantletBrow = new THREE.Mesh(
    disposables.track(withAoAttribute(new THREE.BoxGeometry(0.5, 0.075, 0.24), 0.98)),
    mats.armorMat,
  );
  mantletBrow.position.set(0, 0.205, 0.08);
  mantletBrow.rotation.x = 0.42;
  mantletGrp.add(mantletBrow);

  const mantletChin = new THREE.Mesh(
    disposables.track(withAoAttribute(new THREE.BoxGeometry(0.49, 0.065, 0.22), 0.88)),
    mats.armorMat,
  );
  mantletChin.position.set(0, -0.18, 0.08);
  mantletChin.rotation.x = -0.36;
  mantletGrp.add(mantletChin);

  // Heavy bolted gunmetal trunnion collar & concentric weather-seal bellows framing the 120mm barrel root!
  const cradleRing = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.155, 0.172, 0.095, 28)),
    gunmetalMat,
  );
  cradleRing.rotation.x = Math.PI / 2;
  cradleRing.position.set(0, 0, 0.285);
  cradleRing.castShadow = true;
  mantletGrp.add(cradleRing);

  const sealBellow = new THREE.Mesh(
    disposables.track(new THREE.TorusGeometry(0.146, 0.016, 10, 28)),
    rubberMat,
  );
  sealBellow.position.set(0, 0, 0.33);
  mantletGrp.add(sealBellow);

  const mantletBoltGeo = disposables.track(new THREE.CylinderGeometry(0.011, 0.011, 0.022, 6));
  mantletBoltGeo.rotateX(Math.PI / 2);
  for (let bi = 0; bi < 8; bi++) {
    const a = (bi / 8) * Math.PI * 2 + Math.PI / 8;
    const mb = new THREE.Mesh(mantletBoltGeo, brushedSteelMat);
    mb.position.set(Math.cos(a) * 0.135, Math.sin(a) * 0.135, 0.335);
    mantletGrp.add(mb);
  }
  for (const bx of [-0.21, 0.21]) {
    for (const by of [-0.13, 0.14]) {
      const cb = new THREE.Mesh(mantletBoltGeo, brushedSteelMat);
      cb.position.set(bx, by, 0.275);
      mantletGrp.add(cb);
    }
  }

  // Authentic Coaxial 7.62mm MG3 Armored Port & Protruding Gunmetal Sleeve (port side of mantlet!)
  const coaxHousing = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.036, 0.042, 0.075, 16)),
    gunmetalMat,
  );
  coaxHousing.rotation.x = Math.PI / 2;
  coaxHousing.position.set(0.195, 0.018, 0.285);
  mantletGrp.add(coaxHousing);

  const coaxBarrel = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.013, 0.016, 0.16, 12)),
    brushedSteelMat,
  );
  coaxBarrel.rotation.x = Math.PI / 2;
  coaxBarrel.position.set(0.195, 0.018, 0.36);
  mantletGrp.add(coaxBarrel);

  const coaxBore = new THREE.Mesh(
    disposables.track(new THREE.CircleGeometry(0.009, 10)),
    boreVoidMat,
  );
  coaxBore.position.set(0.195, 0.018, 0.442);
  mantletGrp.add(coaxBore);

  // Authentic FERO-Z18 Auxiliary Telescopic Gunner's Sight Hood & Recessed Optic Lens (starboard side!)
  const feroHood = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.074, 0.074, 0.068)),
    gunmetalMat,
  );
  feroHood.position.set(-0.195, 0.032, 0.282);
  mantletGrp.add(feroHood);

  const feroLens = new THREE.Mesh(
    disposables.track(new THREE.CircleGeometry(0.022, 14)),
    periscopeGlassMat,
  );
  feroLens.position.set(-0.195, 0.032, 0.318);
  mantletGrp.add(feroLens);

  gunElevPivot.add(mantletGrp);

  // =========================================================================
  // 3. 120mm Rh-120 L/55A1 MAIN CANNON MUZZLE CROWN, RECESSED BORE & MRS COLLIMATOR LENS
  //    (Compiled 32-segment barrel includes recessed bore tube, thermal clamps, evacuator & MRS mast!)
  // =========================================================================
  const boreRim = new THREE.Mesh(
    disposables.track(new THREE.TorusGeometry(0.065, 0.009, 12, 32)),
    gunmetalMat,
  );
  boreRim.position.set(0, 0, 3.744);
  gunRecoilGroup.add(boreRim);
  const boreHole = new THREE.Mesh(
    disposables.track(new THREE.CircleGeometry(0.053, 24)),
    boreVoidMat,
  );
  boreHole.position.set(0, 0, 3.58);
  gunRecoilGroup.add(boreHole);

  const mrsMirror = new THREE.Mesh(
    disposables.track(new THREE.CircleGeometry(0.013, 12)),
    brushedSteelMat,
  );
  mrsMirror.position.set(0, 0.156, 3.648);
  mrsMirror.rotation.y = Math.PI;
  gunRecoilGroup.add(mrsMirror);

  return {
    antennas,
    exciteAntennas(impulseX: number, impulseZ: number) {
      for (const [idx, a] of antennas.entries()) {
        const s = idx === 0 ? 1.0 : 1.18;
        a.velX += impulseX * s;
        a.velZ += impulseZ * (idx === 0 ? 1.0 : -0.85);
      }
    },
    updateAntennas(dt: number, elapsed: number) {
      for (const [idx, a] of antennas.entries()) {
        const breezeX = Math.sin(elapsed * 2.1 + idx * 1.4) * 0.028;
        const breezeZ = Math.cos(elapsed * 1.7 + idx * 2.1) * 0.022;
        const damp = 3.2;
        a.velX += (-a.stiffness * (a.angleX - breezeX) - damp * a.velX) * dt;
        a.velZ += (-a.stiffness * (a.angleZ - breezeZ) - damp * a.velZ) * dt;
        a.angleX = Math.max(-0.55, Math.min(0.55, a.angleX + a.velX * dt));
        a.angleZ = Math.max(-0.55, Math.min(0.55, a.angleZ + a.velZ * dt));
        a.group.rotation.set(a.angleX, 0, a.angleZ);
      }
    },
  };
}

/**
 * Adds hyper-detailed urban battlefield micro-dressing across the street, craters, barricades
 * and ruined corner building (using ONLY non-vertexColors PBR materials so ZERO chunks turn black!):
 */
export function buildBattlefieldMicroDetails(
  scene: THREE.Scene,
  mats: {
    concreteMat: THREE.Material;
    rustedSteelMat: THREE.Material;
    darkMetalMat: THREE.Material;
    masonryPBR?: { map: THREE.Texture; normalMap: THREE.Texture };
  },
  disposables: DisposableBag,
): BattlefieldMicroDetailHandles {
  const group = new THREE.Group();
  group.name = 'BattlefieldMicroDetails';
  scene.add(group);

  const brickMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: mats.masonryPBR?.map ?? null,
      normalMap: mats.masonryPBR?.normalMap ?? null,
      normalScale: new THREE.Vector2(1.15, 1.15),
      color: '#9c7d72',
      roughness: 0.92,
      metalness: 0.02,
    }),
  );
  const brassShellMat = disposables.track(
    new THREE.MeshStandardMaterial({ color: '#cfa33e', roughness: 0.28, metalness: 0.92 }),
  );
  const charredTimberMat = disposables.track(
    new THREE.MeshStandardMaterial({ color: '#1b1816', roughness: 0.94, metalness: 0.04 }),
  );
  const wireMat = disposables.track(
    new THREE.MeshStandardMaterial({ color: '#585f66', roughness: 0.48, metalness: 0.82 }),
  );

  // 1. Coiled Concertina Razor-Wire Barricades stretched across defensive choke points!
  const addRazorWireRun = (x0: number, z0: number, x1: number, z1: number, loops: number) => {
    const pts: THREE.Vector3[] = [];
    const segs = loops * 16;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const bx = x0 + (x1 - x0) * t;
      const bz = z0 + (z1 - z0) * t;
      const gy = sampleStreetHeight(bx, bz);
      const ang = t * loops * Math.PI * 2;
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz) || 1;
      const perpX = -dz / len;
      const perpZ = dx / len;
      const r = 0.24;
      pts.push(
        new THREE.Vector3(
          bx + perpX * Math.cos(ang) * r,
          gy + 0.24 + Math.sin(ang) * r,
          bz + perpZ * Math.cos(ang) * r,
        ),
      );
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const wire = new THREE.Mesh(
      disposables.track(new THREE.TubeGeometry(curve, segs * 2, 0.0085, 6, false)),
      wireMat,
    );
    wire.castShadow = true;
    group.add(wire);
  };
  addRazorWireRun(2.95, 1.35, 4.45, 1.75, 6);
  addRazorWireRun(-4.95, 1.95, -3.25, 2.85, 7);
  addRazorWireRun(-0.45, -4.55, 0.95, -4.35, 5);

  // 2. Ruined Corner Building Architectural Micro-Details (100% solidly anchored — ZERO floating beams, flat tarp, or clipping STOP sign!):
  // Fallen charred timber roof rafters resting solidly on the ruin floor rubble & leaning cleanly against the solid masonry walls!
  const addGroundedBeam = (a: THREE.Vector3, b: THREE.Vector3, w: number, h: number) => {
    const dir = b.clone().sub(a);
    const len = dir.length();
    const beam = new THREE.Mesh(
      disposables.track(new THREE.BoxGeometry(w, h, len)),
      charredTimberMat,
    );
    beam.position.copy(a).add(b).multiplyScalar(0.5);
    beam.lookAt(b);
    beam.castShadow = true;
    beam.receiveShadow = true;
    group.add(beam);
  };
  addGroundedBeam(
    new THREE.Vector3(-5.64, SIDEWALK_Y + 2.08, -4.42),
    new THREE.Vector3(-4.15, SIDEWALK_Y + 0.04, -3.65),
    0.11,
    0.13,
  );
  addGroundedBeam(
    new THREE.Vector3(-4.65, SIDEWALK_Y + 1.92, -5.56),
    new THREE.Vector3(-3.88, SIDEWALK_Y + 0.04, -4.05),
    0.1,
    0.12,
  );
  addGroundedBeam(
    new THREE.Vector3(-5.64, SIDEWALK_Y + 1.45, -2.95),
    new THREE.Vector3(-4.62, SIDEWALK_Y + 0.05, -2.55),
    0.095,
    0.11,
  );

  // Flush galvanized rainwater downspout anchored solidly against the Wing B masonry wall with 3 iron brackets!
  const downPipe = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.04, 0.04, 2.65, 14)),
    mats.rustedSteelMat,
  );
  downPipe.position.set(-1.95, SIDEWALK_Y + 1.32, -5.52);
  group.add(downPipe);
  const bracketGeo = disposables.track(new THREE.BoxGeometry(0.11, 0.035, 0.08));
  for (const by of [0.45, 1.32, 2.2]) {
    const br = new THREE.Mesh(bracketGeo, mats.darkMetalMat);
    br.position.set(-1.95, SIDEWALK_Y + by, -5.56);
    group.add(br);
  }

  // 4. Weathered Cast-Iron Street Manhole Covers seated 100% flush on flat asphalt clear of all shell craters!
  const manholeIronMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#282e36',
      roughness: 0.78,
      metalness: 0.44,
    }),
  );
  const manholeBezelMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#394048',
      roughness: 0.72,
      metalness: 0.5,
    }),
  );
  const manholeGeo = disposables.track(new THREE.CylinderGeometry(0.35, 0.37, 0.026, 24));
  const manholeRingGeo = disposables.track(new THREE.TorusGeometry(0.345, 0.011, 8, 24));
  const manholeInnerRingGeo = disposables.track(new THREE.TorusGeometry(0.2, 0.007, 6, 20));
  manholeRingGeo.rotateX(Math.PI / 2);
  manholeInnerRingGeo.rotateX(Math.PI / 2);
  const manholeUp = new THREE.Vector3(0, 1, 0);
  const manholeSlopeNorm = new THREE.Vector3();
  const manholeQuat = new THREE.Quaternion();
  for (const [mx, mz] of [
    [-0.78, 2.38],
    [2.12, -2.95],
    [1.45, 4.95],
  ] as const) {
    const my = sampleStreetHeight(mx, mz);
    const epsM = 0.24;
    const gx = (sampleStreetHeight(mx + epsM, mz) - sampleStreetHeight(mx - epsM, mz)) / (2 * epsM);
    const gz = (sampleStreetHeight(mx, mz + epsM) - sampleStreetHeight(mx, mz - epsM)) / (2 * epsM);
    manholeSlopeNorm.set(-gx, 1, -gz).normalize();
    manholeQuat.setFromUnitVectors(manholeUp, manholeSlopeNorm);
    const mhGrp = new THREE.Group();
    mhGrp.position.set(mx, my - 0.004, mz);
    mhGrp.quaternion.copy(manholeQuat);
    const mh = new THREE.Mesh(manholeGeo, manholeIronMat);
    mh.receiveShadow = true;
    mhGrp.add(mh);
    const mr = new THREE.Mesh(manholeRingGeo, manholeBezelMat);
    mr.position.y = 0.012;
    mhGrp.add(mr);
    const mir = new THREE.Mesh(manholeInnerRingGeo, manholeBezelMat);
    mir.position.y = 0.013;
    mhGrp.add(mir);
    group.add(mhGrp);
  }

  // 5. Instanced Scattered Chipped Red Bricks & Angular Fractured Concrete Spall Debris (ZERO smooth round spheres!)
  const brickChunkGeo = disposables.track(new THREE.BoxGeometry(0.14, 0.065, 0.085));
  // DodecahedronGeometry(r, 0) is already non-indexed, so displaced vertices produce crisp flat-faceted concrete chunks!
  const spallGeo = disposables.track(new THREE.DodecahedronGeometry(0.068, 0));
  const sPos = spallGeo.attributes.position;
  if (sPos) {
    for (let vi = 0; vi < sPos.count; vi++) {
      const vx = sPos.getX(vi);
      const vy = sPos.getY(vi);
      const vz = sPos.getZ(vi);
      const n = Math.sin(vx * 37.1 + vy * 53.7 + vz * 29.3);
      const k = 0.72 + (n * 0.5 + 0.5) * 0.52;
      sPos.setXYZ(vi, vx * k * 1.18, vy * k * 0.62, vz * k * 0.94);
    }
  }
  spallGeo.computeVertexNormals();
  const dummy = new THREE.Object3D();

  const brickMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < 180 && brickMatrices.length < 135; i++) {
    const h1 = Math.abs(Math.sin(i * 127.1 + 19.3) * 43758.5453) % 1;
    const h2 = Math.abs(Math.sin(i * 269.5 + 41.7) * 43758.5453) % 1;
    const h3 = Math.abs(Math.sin(i * 419.2 + 73.1) * 43758.5453) % 1;
    const nearRuin = i < 100;
    const bx = nearRuin ? -5.5 + h1 * 5.2 : (h1 - 0.5) * 11.2;
    const bz = nearRuin ? -5.3 + h2 * 5.2 : (h2 - 0.5) * 10.8;
    if (Math.hypot(bx + 0.35, bz - 0.05) < 2.35) continue;
    const by = sampleStreetHeight(bx, bz);
    if (by < -0.04) continue;
    dummy.position.set(bx, by + 0.025, bz);
    dummy.rotation.set(h1 * 3.1, h2 * 6.28, h3 * 3.1);
    dummy.scale.set(0.65 + h1 * 0.85, 0.7 + h3 * 0.6, 0.65 + h2 * 0.8);
    dummy.updateMatrix();
    brickMatrices.push(dummy.matrix.clone());
  }
  const brickInst = new THREE.InstancedMesh(brickChunkGeo, brickMat, brickMatrices.length);
  const brickTint = new THREE.Color();
  for (const [idx, mat] of brickMatrices.entries()) {
    brickInst.setMatrixAt(idx, mat);
    const v = Math.abs(Math.sin(idx * 47.3 + 5.1)) % 1;
    // Varied weathered European bricks: dusty terracotta, dark clinker soot & lime-mortar-dusted rubble
    if (v < 0.28) {
      brickTint.setRGB(0.42, 0.36, 0.34);
    } else if (v < 0.65) {
      brickTint.setRGB(0.74, 0.56, 0.48);
    } else {
      brickTint.setRGB(0.64, 0.6, 0.56);
    }
    brickInst.setColorAt(idx, brickTint);
  }
  brickInst.instanceMatrix.needsUpdate = true;
  if (brickInst.instanceColor) brickInst.instanceColor.needsUpdate = true;
  brickInst.castShadow = true;
  brickInst.receiveShadow = true;
  group.add(brickInst);

  const spallMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < 165 && spallMatrices.length < 115; i++) {
    const h1 = Math.abs(Math.sin(i * 311.7 + 11.1) * 43758.5453) % 1;
    const h2 = Math.abs(Math.sin(i * 183.3 + 53.9) * 43758.5453) % 1;
    const h3 = Math.abs(Math.sin(i * 547.1 + 29.3) * 43758.5453) % 1;
    const sx = (h1 - 0.5) * 11.4;
    const sz = (h2 - 0.5) * 11.0;
    if (Math.hypot(sx + 0.35, sz - 0.05) < 2.35) continue;
    const sy = sampleStreetHeight(sx, sz);
    if (sy < -0.04) continue;
    dummy.position.set(sx, sy + 0.02, sz);
    dummy.rotation.set(h1 * 6.2, h2 * 6.2, h3 * 6.2);
    dummy.scale.set(0.65 + h1 * 1.15, 0.42 + h3 * 0.55, 0.62 + h2 * 1.1);
    dummy.updateMatrix();
    spallMatrices.push(dummy.matrix.clone());
  }
  const spallInst = new THREE.InstancedMesh(spallGeo, mats.concreteMat, spallMatrices.length);
  for (const [idx, mat] of spallMatrices.entries()) spallInst.setMatrixAt(idx, mat);
  spallInst.instanceMatrix.needsUpdate = true;
  spallInst.receiveShadow = true;
  group.add(spallInst);

  // 90 Gleaming Spent Brass Shell Casings clustered near the sandbag firing positions!
  const shellGeo = disposables.track(new THREE.CylinderGeometry(0.008, 0.009, 0.042, 8));
  shellGeo.rotateZ(Math.PI / 2);
  const shellInst = new THREE.InstancedMesh(shellGeo, brassShellMat, 90);
  for (let i = 0; i < 90; i++) {
    const h1 = Math.abs(Math.sin(i * 97.3 + 7.1) * 43758.5453) % 1;
    const h2 = Math.abs(Math.sin(i * 223.7 + 13.9) * 43758.5453) % 1;
    const cluster = i < 45 ? [-2.75, 0.45] : [2.25, -3.25];
    const cx = (cluster[0] ?? 0) + (h1 - 0.5) * 1.45;
    const cz = (cluster[1] ?? 0) + (h2 - 0.5) * 1.45;
    const cy = sampleStreetHeight(cx, cz);
    const lift = sampleSidewalkMask(cx, cz) > 0.5 ? 0.01 : 0.008;
    dummy.position.set(cx, cy + lift, cz);
    dummy.rotation.set(0, h1 * 6.28, (h2 - 0.5) * 0.2);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    shellInst.setMatrixAt(i, dummy.matrix);
  }
  shellInst.instanceMatrix.needsUpdate = true;
  group.add(shellInst);

  return {
    update(_elapsed: number, _blastWind: number) {
      // Static grounded battlefield micro-details (no floating tarp!)
    },
  };
}
