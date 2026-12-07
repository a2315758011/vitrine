# Rigid-Body Physics & Collisions (Rapier3D WASM)

Purpose: deterministic, leak-free rigid-body physics, static terrain collision, kinematic character
controllers, and impulse-driven destruction/vehicles in Three.js WebGPU using
`@dimforge/rapier3d-compat` (metric units: `1 unit = 1 m`, `g = -9.81 m/s²`).

Contents

1. WASM bootstrap & world initialization
2. Fixed-timestep accumulator, visual interpolation & `framemd5` determinism
3. Collider selection guide, CCD & anti-jitter tuning
4. Kinematic Character Controller (stairs, slopes, wall sliding)
5. Destruction rubble pools & vehicle/impulse patterns
6. Strict WASM teardown (`3×` remount clean)

All Three.js symbols are verified against `three@0.187.0` (`three/webgpu`). Rapier API patterns in
this guide target the **`@dimforge/rapier3d-compat@0.14.x`** baseline (`0.12+` surface: `init()`,
`World`, `RigidBodyDesc`, `ColliderDesc`, `integrationParameters.numSolverIterations`,
`createCharacterController`, `createVehicleController`, `world.free()`). Because Rapier's `init()`
arguments and `IntegrationParameters` fields evolve across minor releases, verify exact exported
symbols against your installed `node_modules/@dimforge/rapier3d-compat/rapier.d.ts` before coding.
Prefer `@dimforge/rapier3d-compat` (single-file inlined WASM loader) over `@dimforge/rapier3d` so
Vite/esbuild/Webpack bundles work offline without extra WASM plugin config. For **cross-machine
bit-identical `framemd5` determinism** across x86/ARM CPUs and WASM runtimes, use
**`@dimforge/rapier3d-deterministic-compat`** (compiled with Rapier's `enhanced-determinism`
feature) instead of the standard build.

---

## 1. WASM Bootstrap & World Initialization

`RAPIER.init()` is async and idempotent once resolved, but guard component unmounts with a
`cancelled` flag exactly like `renderer.init()`.

```ts
import RAPIER from '@dimforge/rapier3d-compat';

let rapierInitPromise: Promise<void> | null = null;

export function ensureRapier(): Promise<void> {
  if (!rapierInitPromise) rapierInitPromise = RAPIER.init();
  return rapierInitPromise;
}

export async function createPhysicsWorld(
  gravity = { x: 0, y: -9.81, z: 0 },
  fixedDt = 1 / 60,
): Promise<RAPIER.World> {
  await ensureRapier();
  const world = new RAPIER.World(gravity);
  world.integrationParameters.dt = fixedDt; // canonical fixed step length (seconds)
  world.integrationParameters.numSolverIterations = 8; // default 4; 8 stabilizes tall stacks
  return world;
}
```

- Always author meshes and colliders in **meters** (`1 unit = 1 m`). A `10×` oversized world makes
  gravity feel like slow motion (`t = sqrt(2h / g)`) and throws off sleep velocity thresholds.
- Never reuse a `RAPIER.World` across remounts or `stage.reset()`; create a fresh world in
  initialization/reset and call `world.free()` on teardown.

---

## 2. Fixed-Timestep Accumulator, Visual Interpolation & Determinism

Calling `world.step()` with raw variable `dt` causes unstable stacking, tunneling on frame spikes,
and non-deterministic trajectories across 60 Hz / 120 Hz / stepped capture. Run physics on a locked
`FIXED_DT = 1 / 60`, clamp substeps to prevent spiral-of-death after tab switches, and interpolate
Three.js transforms between the previous and current physics states (`alpha = acc / FIXED_DT`):

```ts
import * as THREE from 'three/webgpu';
import type RAPIER from '@dimforge/rapier3d-compat';

export interface SyncedBody {
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
  prevPos: THREE.Vector3;
  currPos: THREE.Vector3;
  prevQuat: THREE.Quaternion;
  currQuat: THREE.Quaternion;
}

export class FixedStepPhysics {
  readonly fixedDt: number;
  readonly maxSubsteps: number;
  private accumulator = 0;
  private readonly bodies: SyncedBody[] = [];

  constructor(
    public world: RAPIER.World,
    fixedDt = 1 / 60,
    maxSubsteps = 4,
  ) {
    this.fixedDt = fixedDt;
    this.maxSubsteps = maxSubsteps;
    this.world.integrationParameters.dt = fixedDt;
  }

  track(body: RAPIER.RigidBody, mesh: THREE.Object3D): SyncedBody {
    const t = body.translation();
    const r = body.rotation();
    const entry: SyncedBody = {
      body,
      mesh,
      prevPos: new THREE.Vector3(t.x, t.y, t.z),
      currPos: new THREE.Vector3(t.x, t.y, t.z),
      prevQuat: new THREE.Quaternion(r.x, r.y, r.z, r.w),
      currQuat: new THREE.Quaternion(r.x, r.y, r.z, r.w),
    };
    mesh.position.copy(entry.currPos);
    mesh.quaternion.copy(entry.currQuat);
    this.bodies.push(entry);
    return entry;
  }

  /**
   * Call inside both the live animation loop AND Stage Protocol's `stepFrame(dt)`.
   * When `dt === fixedDt` (60 fps capture), runs exactly 1 step with alpha = 0 (bit-exact).
   */
  update(dt: number, beforeStep?: (stepDt: number) => void) {
    const clampedDt = Math.min(Math.max(dt, 0), this.fixedDt * this.maxSubsteps);
    this.accumulator += clampedDt;

    let substeps = 0;
    while (this.accumulator + 1e-9 >= this.fixedDt && substeps < this.maxSubsteps) {
      for (const item of this.bodies) {
        item.prevPos.copy(item.currPos);
        item.prevQuat.copy(item.currQuat);
      }
      beforeStep?.(this.fixedDt);
      this.world.step();
      for (const item of this.bodies) {
        const t = item.body.translation();
        const r = item.body.rotation();
        item.currPos.set(t.x, t.y, t.z);
        item.currQuat.set(r.x, r.y, r.z, r.w);
      }
      this.accumulator = Math.max(0, this.accumulator - this.fixedDt);
      substeps++;
    }

    const alpha = Math.min(1, this.accumulator / this.fixedDt);
    for (const item of this.bodies) {
      item.mesh.position.lerpVectors(item.prevPos, item.currPos, alpha);
      item.mesh.quaternion.slerpQuaternions(item.prevQuat, item.currQuat, alpha);
    }
  }

  clearTracked() {
    this.bodies.length = 0;
    this.accumulator = 0;
  }
}
```

### Wiring to the Stage Protocol (`framemd5` determinism)

- **Identical `stepFrame(dt)` cadence:** when recording at 60 fps (`stepFrame(1 / 60)`), the
  `+ 1e-9` epsilon avoids floating-point drift skipping a step (`0.016666666666666666` vs `1/60`),
  executing exactly 1 physics tick per captured frame with `alpha = 0`.
- **Deterministic `reset()`:** Rapier's internal island solver and contact cache retain history if
  you only teleport bodies back with `setTranslation()`. For byte-identical `framemd5` takes,
  `stage.reset()` must `dispose()` (`world.free()`), recreate the `RAPIER.World` and bodies in the
  exact same creation order from the reseeded PRNG, and zero `accumulator = 0`.
- **No wall-clock forces:** drive wind gusts, explosions, or kinematic platforms from stepped
  `elapsed` and your seeded PRNG (`mulberry32`), never `performance.now()` or `Math.random()`.
- **Cross-machine determinism:** standard `@dimforge/rapier3d-compat` is deterministic on a single
  host when reset cleanly; cross-machine bit-identical `framemd5` hashes require
  `@dimforge/rapier3d-deterministic-compat`.

---

## 3. Collider Selection Guide, CCD & Anti-Jitter Tuning

Pick the simplest collider that represents the silhouette. **Never attach `ColliderDesc.trimesh` to
a dynamic rigid body** — trimeshes have no closed volume for mass/inertia calculation and stall
contact generation.

| Scene role                           | RigidBody type                  | Collider shape                                        | Notes                                                                    |
| ------------------------------------ | ------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------ |
| Static terrain, cliff, architecture  | `fixed()` (or collider-only)    | `ColliderDesc.trimesh(verts, indices)`                | Static ONLY; bake mesh world transform into `verts` before building      |
| Boxes, crates, planks, vehicles      | `dynamic()`                     | `ColliderDesc.cuboid(hx, hy, hz)` (or compound parts) | Takes **half-extents** (`width / 2`, `height / 2`, `depth / 2`)          |
| Marbles, pebbles, wheels, cannonball | `dynamic()`                     | `ColliderDesc.ball(radius)`                           | Fastest broadphase & contact normal stability                            |
| Walking characters / NPCs            | `kinematicPositionBased()`      | `ColliderDesc.capsule(halfHeight, radius)`            | `halfHeight` excludes hemisphere caps: `totalH = 2*halfHeight + 2*r`     |
| Toppleable pillars, bottles, barrels | `dynamic()`                     | `ColliderDesc.cylinder(halfHeight, radius)` / capsule | Dynamic cylindrical props that tip or roll cleanly under impacts         |
| Irregular rocks, rubble, chairs      | `dynamic()`                     | `ColliderDesc.convexHull(points)` or compound cuboids | Guard `null` return on degenerate meshes; fall back to bounding `cuboid` |
| Fast projectiles (`v * dt > size`)   | `dynamic().setCcdEnabled(true)` | `ball` / `capsule` / `convexHull`                     | Swept continuous collision prevents tunneling through thin walls/floors  |

### Extracting a world-space static `trimesh` from a Three.js `Mesh`

```ts
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three/webgpu';

export function addStaticTrimesh(world: RAPIER.World, mesh: THREE.Mesh): RAPIER.Collider {
  mesh.updateWorldMatrix(true, false);
  const posAttr = mesh.geometry.getAttribute('position');
  const v = new THREE.Vector3();
  const vertices = new Float32Array(posAttr.count * 3);

  for (let i = 0; i < posAttr.count; i++) {
    v.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
    vertices[i * 3] = v.x;
    vertices[i * 3 + 1] = v.y;
    vertices[i * 3 + 2] = v.z;
  }

  let indices: Uint32Array;
  if (mesh.geometry.index) {
    indices = new Uint32Array(mesh.geometry.index.array);
  } else {
    indices = new Uint32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) indices[i] = i;
  }

  const desc = RAPIER.ColliderDesc.trimesh(vertices, indices)
    .setFriction(0.75)
    .setRestitution(0.05);
  return world.createCollider(desc);
}
```

### Safe dynamic `convexHull` + compound bodies + anti-jitter sleep tuning

```ts
/**
 * Builds a dynamic convex-hull rigid body from a Three.js Mesh.
 * Decomposes `mesh.matrixWorld` and bakes world scale into the hull points and fallback cuboid
 * (assuming `FixedStepPhysics` syncs `mesh` directly in world space; keep dynamic props unparented
 * under scaled ancestors or apply unit scale before parenting).
 */
export function createDynamicProp(
  world: RAPIER.World,
  mesh: THREE.Mesh,
  opts: { ccd?: boolean; density?: number; friction?: number; restitution?: number } = {},
) {
  mesh.updateWorldMatrix(true, false);
  const worldPos = new THREE.Vector3();
  const worldQuat = new THREE.Quaternion();
  const worldScale = new THREE.Vector3();
  mesh.matrixWorld.decompose(worldPos, worldQuat, worldScale);

  const pos = mesh.geometry.getAttribute('position');
  const pts = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    pts[i * 3] = pos.getX(i) * worldScale.x;
    pts[i * 3 + 1] = pos.getY(i) * worldScale.y;
    pts[i * 3 + 2] = pos.getZ(i) * worldScale.z;
  }

  const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(worldPos.x, worldPos.y, worldPos.z)
    .setRotation(worldQuat)
    .setCanSleep(true) // allow resting stacks to deactivate and stop micro-jitter
    .setLinearDamping(0.15) // gentle air drag damps low-energy contact chatter
    .setAngularDamping(0.25)
    .setCcdEnabled(opts.ccd ?? false);

  const body = world.createRigidBody(bodyDesc);

  let colliderDesc = RAPIER.ColliderDesc.convexHull(pts);
  if (!colliderDesc) {
    // Fallback if vertex cloud is coplanar/degenerate
    mesh.geometry.computeBoundingBox();
    const size = new THREE.Vector3();
    mesh.geometry.boundingBox!.getSize(size).multiply(worldScale);
    colliderDesc = RAPIER.ColliderDesc.cuboid(
      Math.max(0.01, Math.abs(size.x) * 0.5),
      Math.max(0.01, Math.abs(size.y) * 0.5),
      Math.max(0.01, Math.abs(size.z) * 0.5),
    );
  }

  colliderDesc
    .setDensity(opts.density ?? 1.0)
    .setFriction(opts.friction ?? 0.65)
    .setRestitution(opts.restitution ?? 0.1);

  const collider = world.createCollider(colliderDesc, body);
  return { body, collider };
}
```

- **Preventing stack micro-jitter:** keep restitution low (`0.0–0.15` for stone/wood/concrete;
  reserve `0.6–0.85` for rubber balls), keep mass ratios between stacked bodies `<= 10:1`, enable
  `setCanSleep(true)`, add subtle damping (`0.1–0.3`), and set `numSolverIterations = 8` on tall
  piles.
- **Compound colliders (L-shapes, archways, chairs):** attach multiple `ColliderDesc.cuboid(...)`
  with `.setTranslation(ox, oy, oz).setRotation(q)` to a single `RigidBody` — far faster and more
  accurate than convex-decomposing concave meshes.

---

## 4. Kinematic Character Controller (Stairs, Slopes & Wall Sliding)

Do not drive walking players or NPCs as dynamic rigid bodies (they tip over, bounce off walls, and
catch on stair risers). Use `RigidBodyDesc.kinematicPositionBased()` + a capsule collider +
`world.createCharacterController(offset)`.

```ts
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three/webgpu';

export class KinematicWalker {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  readonly controller: RAPIER.KinematicCharacterController;
  private verticalVelocity = 0;
  private readonly gravity = -18.0; // snappier than -9.81 for grounded game feel; use -9.81 for sims

  constructor(
    private readonly world: RAPIER.World,
    spawn: { x: number; y: number; z: number },
    opts: { totalHeight?: number; radius?: number; maxStep?: number } = {},
  ) {
    const radius = opts.radius ?? 0.3;
    const totalHeight = opts.totalHeight ?? 1.75;
    const halfHeight = Math.max(0.05, (totalHeight - 2 * radius) * 0.5); // 0.575 m for 1.75 m human

    // Capsule center sits at y = spawn.y + totalHeight * 0.5 so feet touch spawn.y
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        spawn.x,
        spawn.y + totalHeight * 0.5,
        spawn.z,
      ),
    );
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.capsule(halfHeight, radius),
      this.body,
    );

    // Skin width (0.02 m) keeps shape-casts clear of coplanar wall precision issues
    this.controller = world.createCharacterController(0.02);
    this.controller.setUp({ x: 0, y: 1, z: 0 });
    this.controller.setMaxSlopeClimbAngle(THREE.MathUtils.degToRad(45));
    this.controller.setMinSlopeSlideAngle(THREE.MathUtils.degToRad(32));
    // Auto-climb standard stairs (0.17 m riser -> 0.30 m ceiling; 0.25 m minimum tread depth)
    this.controller.enableAutostep(opts.maxStep ?? 0.3, 0.25, true);
    // Glue feet to downhill slopes/stairs without hopping
    this.controller.enableSnapToGround(0.35);
    // Push movable crates/props naturally when walking into them
    this.controller.setApplyImpulsesToDynamicBodies(true);
  }

  /** Call inside FixedStepPhysics's `beforeStep(fixedDt)` callback. */
  step(horizontalVel: THREE.Vector3, jumpRequested: boolean, dt: number) {
    const grounded = this.controller.computedGrounded();
    if (grounded && this.verticalVelocity < 0) {
      this.verticalVelocity = -0.5; // small downward bias keeps ground contact steady
    }
    if (grounded && jumpRequested) {
      this.verticalVelocity = 6.5;
    } else {
      this.verticalVelocity += this.gravity * dt;
    }

    const desired = {
      x: horizontalVel.x * dt,
      y: this.verticalVelocity * dt,
      z: horizontalVel.z * dt,
    };
    this.controller.computeColliderMovement(this.collider, desired);
    const moved = this.controller.computedMovement();
    const cur = this.body.translation();
    this.body.setNextKinematicTranslation({
      x: cur.x + moved.x,
      y: cur.y + moved.y,
      z: cur.z + moved.z,
    });
  }

  isGrounded(): boolean {
    return this.controller.computedGrounded();
  }

  dispose() {
    this.world.removeCharacterController(this.controller);
    this.world.removeRigidBody(this.body);
  }
}
```

- **Eye-level camera attachment:** for first-person ArchViz (`eye_height_m: 1.65`), place the camera
  at `footY + 1.65` (`capsuleCenter.y - totalHeight * 0.5 + 1.65`), interpolated with `alpha` from
  `FixedStepPhysics` so movement is silk-smooth on 120 Hz displays.

---

## 5. Destruction Rubble Pools & Impulse Patterns

For shattered stone, toppled crates, or vehicle collisions, avoid allocating hundreds of separate
`Mesh` draw calls. Sync sleeping rubble bodies into one `InstancedMesh` and wake them cleanly on
impact:

```ts
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three/webgpu';

export function applyRadialBlast(
  bodies: RAPIER.RigidBody[],
  origin: THREE.Vector3,
  radius: number,
  peakImpulse: number,
) {
  const dir = new THREE.Vector3();
  for (const body of bodies) {
    const t = body.translation();
    dir.set(t.x - origin.x, t.y - origin.y, t.z - origin.z);
    const dist = dir.length();
    if (dist <= 1e-4 || dist > radius) continue;

    const falloff = (1 - dist / radius) ** 2;
    dir.divideScalar(dist);
    // Slight upward lift + off-center impact point gives physical tumble instead of pure sliding
    const imp = {
      x: dir.x * peakImpulse * falloff,
      y: (dir.y + 0.35) * peakImpulse * falloff,
      z: dir.z * peakImpulse * falloff,
    };
    const hitPoint = { x: t.x, y: t.y - 0.08, z: t.z };
    body.applyImpulseAtPoint(imp, hitPoint, true); // wakeUp = true
  }
}

/** Batch-sync dynamic rubble transforms to a single InstancedMesh (1 draw call). */
const _mat = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);

export function syncRubbleInstances(bodies: RAPIER.RigidBody[], instanced: THREE.InstancedMesh) {
  let anyAwake = false;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.isSleeping()) continue;
    anyAwake = true;
    const t = b.translation();
    const r = b.rotation();
    _pos.set(t.x, t.y, t.z);
    _quat.set(r.x, r.y, r.z, r.w);
    _mat.compose(_pos, _quat, _scale);
    instanced.setMatrixAt(i, _mat);
  }
  if (anyAwake) instanced.instanceMatrix.needsUpdate = true;
}
```

- **Pre-fractured dormancy:** spawn fractured rubble pieces with `.setSleeping(true)` (or swap an
  intact hero mesh out on trigger and spawn the pre-allocated rubble pool) so dormant debris costs
  zero solver time before impact.
- **Vehicles:** use Rapier's built-in raycast vehicle controller
  (`const vehicle = world.createVehicleController(chassisBody)` in Rapier `0.12+`) — register wheels
  via `vehicle.addWheel(...)`, drive with `setWheelEngineForce(...)` / `setWheelSteering(...)`, step
  inside `beforeStep` via `vehicle.updateVehicle(fixedDt)`, and call
  `world.removeVehicleController(vehicle)` during teardown. For custom arcade/hover suspension,
  4 downward raycasts (`world.castRay`) applying spring-damper impulses via
  `body.applyImpulseAtPoint(...)` also avoid fragile multi-joint wheel stacks.

---

## 6. Strict WASM Teardown (`3×` Remount Clean)

Rapier allocates linear memory inside WASM that JavaScript's garbage collector **cannot** reclaim.
A missed `world.free()` leaks megabytes on every route change and eventually crashes WebAssembly
memory allocation.

### Unmount checklist (exact order)

1. Stop the render / `stepFrame` loop first so no callback touches a freed WASM handle.
2. Remove character and vehicle controllers (`world.removeCharacterController(controller)` /
   `world.removeVehicleController(vehicle)`).
3. Clear JS references to all `RigidBody`, `Collider`, and `SyncedBody` objects (never call a method
   on a handle after `world.free()` — it throws `unreachable` / null-pointer WASM traps).
4. Call **`world.free()`** inside a `try/finally` and set `world = null`.
5. Verify across **`3×` mount/unmount cycles**: JS heap returns to baseline and WASM linear memory
   **plateaus after the 2nd mount with zero monotonic growth across 3 mount/unmount cycles**
   (`WebAssembly.Memory` grows monotonically and never shrinks back to the OS, so Rapier's internal
   allocator reuses freed pages on subsequent mounts), with zero console errors or
   `RuntimeError: unreachable` traps.

```ts
export class PhysicsDisposer {
  private controllers: RAPIER.KinematicCharacterController[] = [];
  private vehicles: RAPIER.DynamicRayCastVehicleController[] = [];
  private world: RAPIER.World | null;

  constructor(world: RAPIER.World) {
    this.world = world;
  }

  trackController(c: RAPIER.KinematicCharacterController) {
    this.controllers.push(c);
    return c;
  }

  trackVehicle(v: RAPIER.DynamicRayCastVehicleController) {
    this.vehicles.push(v);
    return v;
  }

  dispose() {
    const world = this.world;
    if (!world) return;
    try {
      for (const c of this.controllers) {
        try {
          world.removeCharacterController(c);
        } catch {}
      }
      for (const v of this.vehicles) {
        try {
          world.removeVehicleController(v);
        } catch {}
      }
      this.controllers.length = 0;
      this.vehicles.length = 0;
    } finally {
      this.world = null;
      world.free();
    }
  }
}
```
