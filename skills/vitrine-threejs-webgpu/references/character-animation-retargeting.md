# Runtime Character Animation, Skeleton Retargeting & IK

Purpose: deterministic skeletal animation playback, locomotion state machines, additive upper-body
layering, multi-instance skinned cloning, runtime Mixamo/shared-clip retargeting, analytical 2-bone
foot IK, damped head look-at, and clean disposal in Three.js WebGPU (`three@0.187.0`).

Contents

1. Deterministic `AnimationMixer` & Stage Protocol `reset()`
2. Locomotion state machine, cross-fading, speed matching & additive layers
3. Multi-instance cloning & runtime retargeting (`SkeletonUtils`)
4. Lightweight 2-bone analytical foot IK (law of cosines + pole vector)
5. Damped head/neck gaze look-at (`<= 45°` clamp)
6. Disposal checklist (`3×` remount clean)

All imports and signatures are verified directly against `three@0.187.0` (`three/webgpu` and
`three/addons/utils/SkeletonUtils.js`). Author source rigs and NLA clips in Blender via
`vitrine-blender` (`references/characters-fauna-and-animation.md`).

---

## 1. Deterministic `AnimationMixer` & Stage Protocol `reset()`

Never feed `THREE.Clock.getDelta()` or `performance.now()` into `AnimationMixer.update()`. Advance
the mixer strictly by the same clamped `dt` passed to your frame loop and `stage.stepFrame(dt)`.

```ts
import * as THREE from 'three/webgpu';

export class CharacterPlayback {
  readonly mixer: THREE.AnimationMixer;
  readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly clips: THREE.AnimationClip[];
  private current: THREE.AnimationAction | null = null;
  private initialClipName: string;

  constructor(
    private readonly root: THREE.Object3D,
    clips: THREE.AnimationClip[],
    initialClipName: string,
  ) {
    this.mixer = new THREE.AnimationMixer(root);
    this.clips = [...clips];
    this.initialClipName = initialClipName;
    for (const clip of clips) {
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }
    this.reset();
  }

  /** Advance deterministically from the scene's fixed/stepped dt (seconds). */
  update(dt: number) {
    this.mixer.update(dt);
  }

  /** Restore frame-0 pose cleanly for Stage Protocol `stage.reset()` and `framemd5` capture. */
  reset() {
    this.mixer.stopAllAction();
    this.mixer.setTime(0);
    for (const action of this.actions.values()) {
      action.reset();
      action.setEffectiveWeight(0);
      action.setEffectiveTimeScale(1);
    }
    const start = this.actions.get(this.initialClipName);
    if (start) {
      start.reset().setEffectiveWeight(1).play();
      this.current = start;
      this.mixer.update(0); // evaluate frame-0 bone transforms immediately
    }
  }

  dispose() {
    this.mixer.stopAllAction();
    for (const clip of this.clips) {
      this.mixer.uncacheClip(clip);
    }
    this.mixer.uncacheRoot(this.root);
    this.actions.clear();
    this.current = null;
  }
}
```

- **Why `this.mixer.update(0)` inside `reset()`:** `play()` schedules the action, but bone
  transforms stay stale from the previous frame until `mixer.update(0)` writes frame-0 poses back
  onto the skeleton.

---

## 2. Locomotion State Machine, Cross-Fading & Additive Layers

### Cross-fading & capsule speed matching

Match animation cadence to physical ground speed so feet do not skate:

```ts
export class LocomotionFSM {
  private activeName: string;
  private warpRemaining = 0;

  constructor(
    private readonly actions: Map<string, THREE.AnimationAction>,
    initial = 'Idle',
  ) {
    this.activeName = initial;
    this.actions.get(initial)?.reset().setEffectiveWeight(1).play();
  }

  /** Smoothly transition to `nextName` over `fadeSec` (use `warp = true` between walk <-> run). */
  transitionTo(nextName: string, fadeSec = 0.22, warp = false) {
    if (nextName === this.activeName) return;
    const prev = this.actions.get(this.activeName);
    const next = this.actions.get(nextName);
    if (!next) return;

    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1);
    if (prev) {
      next.play();
      prev.crossFadeTo(next, fadeSec, warp);
      this.warpRemaining = warp ? fadeSec : 0;
    } else {
      next.fadeIn(fadeSec).play();
      this.warpRemaining = 0;
    }
    this.activeName = nextName;
  }

  /**
   * Capsule-driven locomotion: scale clip playback speed to match actual horizontal ground speed.
   * Example: walk clip authored at 1.45 m/s, run clip authored at 4.2 m/s.
   *
   * Applies hysteresis around the 0.15 / 2.6 m/s thresholds (+/-0.15 m/s around 2.6 m/s;
   * 0.08..0.30 m/s deadband around 0.15 m/s) so speed jitter never thrash-fades, and skips
   * `setEffectiveTimeScale()` while a `crossFadeTo(..., warp = true)` transition is active
   * (in Three.js, `setEffectiveTimeScale()` internally calls `stopWarping()`).
   */
  syncSpeed(horizontalSpeedMps: number, dt: number, walkClipSpeed = 1.45, runClipSpeed = 4.2) {
    this.warpRemaining = Math.max(0, this.warpRemaining - Math.max(0, dt));

    let target = this.activeName;
    if (this.activeName === 'Idle') {
      if (horizontalSpeedMps >= 2.75) target = 'Run';
      else if (horizontalSpeedMps >= 0.3) target = 'Walk';
    } else if (this.activeName === 'Walk') {
      if (horizontalSpeedMps < 0.08) target = 'Idle';
      else if (horizontalSpeedMps >= 2.75) target = 'Run';
    } else if (this.activeName === 'Run') {
      if (horizontalSpeedMps < 0.08) target = 'Idle';
      else if (horizontalSpeedMps < 2.45) target = 'Walk';
    } else {
      target = horizontalSpeedMps < 0.15 ? 'Idle' : horizontalSpeedMps < 2.6 ? 'Walk' : 'Run';
    }

    if (target !== this.activeName) {
      const isCycleSwap =
        (this.activeName === 'Walk' && target === 'Run') ||
        (this.activeName === 'Run' && target === 'Walk');
      const fadeSec = target === 'Idle' ? 0.25 : target === 'Walk' ? 0.2 : 0.18;
      this.transitionTo(target, fadeSec, isCycleSwap);
    }

    // Do not call setEffectiveTimeScale() during active warp — it calls stopWarping()
    if (this.warpRemaining > 0) return;

    if (this.activeName === 'Walk') {
      const scale = THREE.MathUtils.clamp(horizontalSpeedMps / walkClipSpeed, 0.55, 1.5);
      this.actions.get('Walk')?.setEffectiveTimeScale(scale);
    } else if (this.activeName === 'Run') {
      const scale = THREE.MathUtils.clamp(horizontalSpeedMps / runClipSpeed, 0.7, 1.45);
      this.actions.get('Run')?.setEffectiveTimeScale(scale);
    }
  }
}
```

- **Root-motion vs. capsule-driven locomotion:**
  - **Capsule-driven (default for web/Rapier controllers):** strip horizontal hip XZ translation in
    the clip (or via `hipInfluence: new THREE.Vector3(0, 1, 0)` during retargeting), move the
    character capsule with `KinematicWalker`, and scale `timeScale = speed / clipSpeed`.
  - **Root-motion (cinematic turns, climbs, heavy creatures):** keep hip XZ translation in the clip,
    sample per-step delta from the root/hip bone before resetting its XZ back to `0`, and feed that
    world-rotated delta into the physics character controller.

### Additive upper-body layering (`AnimationUtils.makeClipAdditive`)

Layer breathing, weapon aim, wave, or hurt flinches on top of any locomotion state without authoring
combinatorial clip pairs. `AnimationUtils.makeClipAdditive` mutates its first argument in place and
sets `clip.blendMode = THREE.AdditiveAnimationBlendMode`, so always `.clone()` reusable clips first:

```ts
/**
 * Convert a pose/gesture clip into an additive delta relative to frame `refFrame` of `refClip`.
 * Verified signature (three@0.187.0):
 *   AnimationUtils.makeClipAdditive(targetClip, referenceFrame = 0, referenceClip = targetClip, fps = 30)
 */
export function attachAdditiveLayer(
  mixer: THREE.AnimationMixer,
  gestureClip: THREE.AnimationClip,
  referencePoseClip: THREE.AnimationClip,
  weight = 0.75,
  fps = 30,
): THREE.AnimationAction {
  const additiveClip = THREE.AnimationUtils.makeClipAdditive(
    gestureClip.clone(),
    0,
    referencePoseClip,
    fps,
  );
  // Third parameter accepts blendMode explicitly (already AdditiveAnimationBlendMode on the clip)
  const action = mixer.clipAction(additiveClip, undefined, THREE.AdditiveAnimationBlendMode);
  action.setLoop(THREE.LoopRepeat, Infinity);
  action.reset().setEffectiveWeight(weight).play();
  return action;
}
```

- For one-shot actions (jump land, stagger, interact), configure
  `action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true;` and `fadeOut(0.15)` when
  done.

---

## 3. Multi-Instance Cloning & Runtime Retargeting (`SkeletonUtils`)

### Why `SkeletonUtils.clone()` is mandatory for crowds / multi-instance rigs

Standard `gltf.scene.clone()` copies meshes and bones but leaves every cloned `SkinnedMesh` bound to
the **original** skeleton, so animating clone B deforms clone A's mesh. Always clone skinned
hierarchies with `SkeletonUtils.clone(source)`:

```ts
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

// Reuses Geometry & Material by reference, clones Bones + Skeleton, and re-calls mesh.bind()
const npcInstance = SkeletonUtils.clone(gltf.scene);
scene.add(npcInstance);
```

### Runtime clip retargeting (`SkeletonUtils.retargetClip`)

Retarget Mixamo, BVH, or shared humanoid/quadruped clips onto any custom rigged GLB at load time.

**Exact `three@0.187.0` API (verified from `three/addons/utils/SkeletonUtils.js`):**

- `SkeletonUtils.retarget(target, source, options)` — live pose copy (one frame)
- `SkeletonUtils.retargetClip(target, source, clip, options)` — samples `source` playing `clip` and
  bakes a new `AnimationClip` for `target`
- **Critical `target` requirement:** `target` **must** be an `Object3D` with a `.skeleton` property
  (a `THREE.SkinnedMesh`, **not** a bare `THREE.Group`). `retargetClip` emits tracks named
  `'.bones[<targetBoneName>].position'` and `'.bones[<targetBoneName>].quaternion'`.
- **Critical `AnimationMixer` binding rule:** Three.js `PropertyBinding` resolves `.bones[...]` by
  reading `targetObject.skeleton.bones`. Bind your `AnimationMixer` directly to `targetSkinnedMesh`
  (or pass `targetSkinnedMesh` as `optionalRoot` to `mixer.clipAction(clip, targetSkinnedMesh)`),
  otherwise Three.js logs `PropertyBinding: Can not bind to bones as node does not have a skeleton`.

| Option (`RetargetOptions`) | Default          | Exact behavior in `three@0.187.0`                                                           |
| -------------------------- | ---------------- | ------------------------------------------------------------------------------------------- |
| `names`                    | `{}`             | Dictionary mapping **`target` bone name → `source` bone name** (`options.names[bone.name]`) |
| `getBoneName`              | `undefined`      | Optional `(targetBone) => sourceBoneName` callback (overrides `names`)                      |
| `hip`                      | `'hip'`          | **Source** hip bone name whose translation track is transferred                             |
| `hipInfluence`             | `Vector3(1,1,1)` | Per-axis hip translation multiplier (`Vector3(0, 1, 0)` strips XZ drift for capsules)       |
| `hipPosition`              | `undefined`      | Optional extra `Vector3` offset added to hip translation (scaled by `scale`)                |
| `scale`                    | `1`              | Scales hip translation — set to `targetHipHeight / sourceHipHeight` to stop foot skating    |
| `preserveBonePositions`    | `true`           | Keeps target rig's own local bone lengths for every bone except `hip`                       |
| `preserveBoneMatrix`       | `true`           | Temporarily resets target world matrix during retargeting, then restores it                 |
| `localOffsets`             | `undefined`      | `Record<targetBoneName, Matrix4>` — rest-pose rotation delta (e.g. Mixamo T-pose → A-pose)  |
| `useFirstFramePosition`    | `false`          | Subtracts frame-0 hip position so motion begins cleanly at local origin                     |
| `fps`                      | auto             | Sampling FPS (defaults to `max(track.times.length) / clip.duration`)                        |
| `trim`                     | `undefined`      | `[startSec, endSec]` slice of the source clip                                               |

```ts
import * as THREE from 'three/webgpu';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

/** Map: target GLB bone name -> Mixamo source bone name */
export const TARGET_TO_MIXAMO: Record<string, string> = {
  Hips: 'mixamorigHips',
  Spine: 'mixamorigSpine',
  Spine1: 'mixamorigSpine1',
  Spine2: 'mixamorigSpine2',
  Neck: 'mixamorigNeck',
  Head: 'mixamorigHead',
  LeftUpLeg: 'mixamorigLeftUpLeg',
  LeftLeg: 'mixamorigLeftLeg',
  LeftFoot: 'mixamorigLeftFoot',
  RightUpLeg: 'mixamorigRightUpLeg',
  RightLeg: 'mixamorigRightLeg',
  RightFoot: 'mixamorigRightFoot',
  LeftShoulder: 'mixamorigLeftShoulder',
  LeftArm: 'mixamorigLeftArm',
  LeftForeArm: 'mixamorigLeftForeArm',
  RightShoulder: 'mixamorigRightShoulder',
  RightArm: 'mixamorigRightArm',
  RightForeArm: 'mixamorigRightForeArm',
};

function findFirstSkinnedMesh(root: THREE.Object3D): THREE.SkinnedMesh {
  let found: THREE.SkinnedMesh | null = null;
  root.traverse((o) => {
    if (!found && (o as THREE.SkinnedMesh).isSkinnedMesh) found = o as THREE.SkinnedMesh;
  });
  if (!found) throw new Error('No SkinnedMesh found in rig hierarchy');
  return found;
}

export function retargetMixamoClip(
  targetRoot: THREE.Object3D,
  sourceRoot: THREE.Object3D,
  sourceClip: THREE.AnimationClip,
  opts: {
    names?: Record<string, string>;
    sourceHip?: string;
    stripHorizontalRoot?: boolean;
    localOffsets?: Record<string, THREE.Matrix4>;
  } = {},
): { targetMesh: THREE.SkinnedMesh; clip: THREE.AnimationClip } {
  const targetMesh = findFirstSkinnedMesh(targetRoot);
  const sourceMesh = findFirstSkinnedMesh(sourceRoot);
  const names = opts.names ?? TARGET_TO_MIXAMO;
  const sourceHip = opts.sourceHip ?? 'mixamorigHips';

  // Compute hip-height ratio in rest pose so stride elevation matches target proportions
  targetMesh.skeleton.pose();
  sourceMesh.skeleton.pose();
  targetRoot.updateMatrixWorld(true);
  sourceRoot.updateMatrixWorld(true);

  const targetHipName = Object.keys(names).find((k) => names[k] === sourceHip) ?? 'Hips';
  const targetHipBone = targetMesh.skeleton.bones.find((b) => b.name === targetHipName);
  const sourceHipBone = sourceMesh.skeleton.bones.find((b) => b.name === sourceHip);

  let hipScale = 1;
  if (targetHipBone && sourceHipBone) {
    const th = new THREE.Vector3();
    const sh = new THREE.Vector3();
    targetHipBone.getWorldPosition(th);
    sourceHipBone.getWorldPosition(sh);
    if (Math.abs(sh.y) > 1e-4) hipScale = th.y / sh.y;
  }

  const clip = SkeletonUtils.retargetClip(targetMesh, sourceMesh, sourceClip, {
    names,
    hip: sourceHip,
    scale: hipScale,
    hipInfluence: opts.stripHorizontalRoot
      ? new THREE.Vector3(0, 1, 0)
      : new THREE.Vector3(1, 1, 1),
    preserveBonePositions: true,
    preserveBoneMatrix: true,
    useFirstFramePosition: false,
    localOffsets: opts.localOffsets, // e.g. { LeftArm: new THREE.Matrix4().makeRotationZ(-0.55) }
    fps: 60,
  });

  // Restore target to bind pose after retargetClip sampling
  targetMesh.skeleton.pose();
  return { targetMesh, clip };
}
```

- **Rest-pose mismatch (T-pose source → A-pose target):** pass `localOffsets` per shoulder/arm bone
  (a `THREE.Matrix4().makeRotationZ(±angle)` converting source bind axis into target bind axis) so
  arms do not clip into the torso.
- **Multi-mesh characters (body + clothing sharing one skeleton):** drive the shared bone hierarchy
  via the primary `targetMesh` (`new THREE.AnimationMixer(targetMesh)`); every sibling `SkinnedMesh`
  referencing the same `Bone` instances deforms automatically.

---

## 4. Lightweight 2-Bone Analytical Foot IK (Stairs & Uneven Terrain)

Run foot IK **after** `mixer.update(dt)` and `root.updateMatrixWorld(true)`, before `renderer.render()`.
Solving `hip → knee → ankle` analytically with the law of cosines guarantees exact bone lengths,
zero iterative convergence lag, and deterministic results.

```ts
import * as THREE from 'three/webgpu';

const _H = new THREE.Vector3();
const _K = new THREE.Vector3();
const _A = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _bend = new THREE.Vector3();
const _kNew = new THREE.Vector3();
const _aNew = new THREE.Vector3();
const _uCur = new THREE.Vector3();
const _uDes = new THREE.Vector3();
const _qDelta = new THREE.Quaternion();
const _qWorld = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();

/**
 * Exact 2-bone analytical IK solver (hip -> knee -> ankle) with pole vector.
 * Call AFTER `mixer.update(dt)` and `root.updateMatrixWorld(true)`.
 *
 * @param targetWorld Desired ankle world position (e.g. ground raycast hit.point + ankleHeight).
 * @param poleWorld   World-space knee hint (e.g. kneePos + characterForward * 0.6 m).
 * @param weight      Blend weight [0..1] (fade to 0 while foot is swinging in mid-air).
 */
export function solveTwoBoneIK(
  hip: THREE.Bone,
  knee: THREE.Bone,
  ankle: THREE.Bone,
  targetWorld: THREE.Vector3,
  poleWorld: THREE.Vector3,
  weight = 1.0,
) {
  if (weight <= 1e-4) return;

  hip.getWorldPosition(_H);
  knee.getWorldPosition(_K);
  ankle.getWorldPosition(_A);

  const a = _H.distanceTo(_K);
  const b = _K.distanceTo(_A);
  if (a < 1e-5 || b < 1e-5) return;

  // Blend target toward animated ankle position when weight < 1
  const blendedTarget = _aNew.copy(_A).lerp(targetWorld, THREE.MathUtils.clamp(weight, 0, 1));

  // Clamp reach strictly inside (|a - b|, a + b) so acos never yields NaN or hyperextends
  _dir.subVectors(blendedTarget, _H);
  const rawDist = _dir.length();
  if (rawDist < 1e-5) return;
  const c = THREE.MathUtils.clamp(rawDist, Math.abs(a - b) + 1e-4, a + b - 1e-4);
  _dir.divideScalar(rawDist);

  // Orthonormal bend axis in the plane defined by (H -> Target) and (H -> Pole)
  _bend.subVectors(poleWorld, _H);
  _bend.addScaledVector(_dir, -_bend.dot(_dir));
  if (_bend.lengthSq() < 1e-8) {
    _bend.subVectors(_K, _H);
    _bend.addScaledVector(_dir, -_bend.dot(_dir));
  }
  if (_bend.lengthSq() < 1e-8) return;
  _bend.normalize();

  // Law of cosines for hip bend angle alpha
  const cosAlpha = THREE.MathUtils.clamp((a * a + c * c - b * b) / (2 * a * c), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  _kNew
    .copy(_H)
    .addScaledVector(_dir, a * cosAlpha)
    .addScaledVector(_bend, a * sinAlpha);
  _aNew.copy(_H).addScaledVector(_dir, c);

  // 1. Rotate hip so H -> K aligns with H -> K_new
  _uCur.subVectors(_K, _H).normalize();
  _uDes.subVectors(_kNew, _H).normalize();
  _qDelta.setFromUnitVectors(_uCur, _uDes);
  hip.getWorldQuaternion(_qWorld);
  _qWorld.premultiply(_qDelta);
  if (hip.parent) {
    hip.parent.getWorldQuaternion(_qParentInv).invert();
    hip.quaternion.copy(_qParentInv).multiply(_qWorld);
  } else {
    hip.quaternion.copy(_qWorld);
  }
  hip.updateMatrixWorld(true);

  // 2. Rotate knee so updated K -> A aligns with K_new -> A_new
  knee.getWorldPosition(_K);
  ankle.getWorldPosition(_A);
  _uCur.subVectors(_A, _K).normalize();
  _uDes.subVectors(_aNew, _K).normalize();
  _qDelta.setFromUnitVectors(_uCur, _uDes);
  knee.getWorldQuaternion(_qWorld);
  _qWorld.premultiply(_qDelta);
  hip.getWorldQuaternion(_qParentInv).invert();
  knee.quaternion.copy(_qParentInv).multiply(_qWorld);
  knee.updateMatrixWorld(true);
}
```

- **Pelvis drop on stairs:** if one foot stands lower than the other by `Δy`, lower the hip/pelvis
  bone by `min(leftDeltaY, rightDeltaY)` (clamped to `<= 0.35 m`) **before** calling `solveTwoBoneIK`
  on both legs; otherwise the lower leg stretches past `a + b` and cannot reach the lower step.
- **Foot raycast tip:** cast downward from `(ankle.x, ankle.y + 0.5, ankle.z)` (`maxDist = 1.1 m`)
  against static terrain/stair meshes (exclude the character mesh itself), add `ankleHeight` (e.g.
  `0.09 m`) to `hit.point.y`, and optionally tilt `ankle` slightly toward `hit.face.normal`.

---

## 5. Damped Head & Neck Gaze Look-At (`<= 45°` Clamp)

Apply gaze tracking **after** `mixer.update(dt)` (and before final render), splitting rotation across
neck (`35%`) and head (`65%`) so turns read naturally without snapping or owl-neck twists:

```ts
import * as THREE from 'three/webgpu';

export class DampedHeadLookAt {
  private yaw = 0;
  private pitch = 0;
  private readonly baseNeck = new THREE.Quaternion();
  private readonly baseHead = new THREE.Quaternion();
  private readonly appliedNeck = new THREE.Quaternion();
  private readonly appliedHead = new THREE.Quaternion();
  private hasApplied = false;
  private readonly invChest = new THREE.Matrix4();
  private readonly localTarget = new THREE.Vector3();
  private readonly headInChest = new THREE.Vector3();
  private readonly deltaEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly deltaQuat = new THREE.Quaternion();

  constructor(
    private readonly chestBone: THREE.Bone,
    private readonly neckBone: THREE.Bone,
    private readonly headBone: THREE.Bone,
    private readonly maxYawRad = THREE.MathUtils.degToRad(45),
    private readonly maxPitchRad = THREE.MathUtils.degToRad(30),
    private readonly tau = 0.14, // damping time constant (seconds)
  ) {
    this.baseNeck.copy(neckBone.quaternion);
    this.baseHead.copy(headBone.quaternion);
  }

  reset() {
    this.yaw = 0;
    this.pitch = 0;
    if (this.hasApplied) {
      this.neckBone.quaternion.copy(this.baseNeck);
      this.headBone.quaternion.copy(this.baseHead);
      this.hasApplied = false;
    }
  }

  /**
   * Call AFTER `mixer.update(dt)` and `root.updateMatrixWorld(true)`. Assumes +Z character forward.
   * Tracks should keyframe `Neck` and `Head` every frame, or rely on the cached animated/rest base
   * quaternions below so multiplying the gaze offset never accumulates unboundedly across frames
   * when a clip omits `Neck`/`Head` tracks.
   */
  update(lookTargetWorld: THREE.Vector3 | null, dt: number) {
    if (!this.hasApplied || this.neckBone.quaternion.angleTo(this.appliedNeck) > 1e-5) {
      this.baseNeck.copy(this.neckBone.quaternion);
    }
    if (!this.hasApplied || this.headBone.quaternion.angleTo(this.appliedHead) > 1e-5) {
      this.baseHead.copy(this.headBone.quaternion);
    }

    let targetYaw = 0;
    let targetPitch = 0;

    if (lookTargetWorld) {
      this.invChest.copy(this.chestBone.matrixWorld).invert();
      this.localTarget.copy(lookTargetWorld).applyMatrix4(this.invChest);
      this.headBone.getWorldPosition(this.headInChest).applyMatrix4(this.invChest);
      this.localTarget.sub(this.headInChest);

      const rawYaw = Math.atan2(this.localTarget.x, this.localTarget.z);
      const horiz = Math.hypot(this.localTarget.x, this.localTarget.z);
      const rawPitch = Math.atan2(this.localTarget.y, Math.max(1e-4, horiz));

      // Fade gaze cleanly back to forward when target passes behind the shoulders (> 95 deg)
      const behindWeight =
        1 -
        THREE.MathUtils.smoothstep(
          Math.abs(rawYaw),
          THREE.MathUtils.degToRad(65),
          THREE.MathUtils.degToRad(105),
        );
      targetYaw = THREE.MathUtils.clamp(rawYaw, -this.maxYawRad, this.maxYawRad) * behindWeight;
      targetPitch =
        THREE.MathUtils.clamp(-rawPitch, -this.maxPitchRad, this.maxPitchRad) * behindWeight;
    }

    // Frame-rate-independent exponential damping (deterministic under fixed stepFrame dt)
    const k = 1 - Math.exp(-Math.max(0, dt) / this.tau);
    this.yaw += (targetYaw - this.yaw) * k;
    this.pitch += (targetPitch - this.pitch) * k;

    // Distribute 35% to neck, 65% to head (negate pitch sign if your rig's local +X pitches up)
    this.deltaEuler.set(this.pitch * 0.35, this.yaw * 0.35, 0, 'YXZ');
    this.deltaQuat.setFromEuler(this.deltaEuler);
    this.neckBone.quaternion.copy(this.baseNeck).multiply(this.deltaQuat);
    this.appliedNeck.copy(this.neckBone.quaternion);

    this.deltaEuler.set(this.pitch * 0.65, this.yaw * 0.65, 0, 'YXZ');
    this.deltaQuat.setFromEuler(this.deltaEuler);
    this.headBone.quaternion.copy(this.baseHead).multiply(this.deltaQuat);
    this.appliedHead.copy(this.headBone.quaternion);
    this.hasApplied = true;

    this.neckBone.updateMatrixWorld(true);
  }
}
```

---

## 6. Disposal Checklist (`3×` Remount Clean)

`AnimationMixer` caches `PropertyBinding` graphs keyed by both `root` and `clip`; forgetting to
uncache retains entire detached bone hierarchies and `SkinnedMesh` buffers across route transitions.

1. Call `mixer.stopAllAction()`.
2. Uncache every clip (`for (const clip of clips) mixer.uncacheClip(clip)`) and the root
   (`mixer.uncacheRoot(mixer.getRoot())`).
3. Call `skinnedMesh.skeleton.dispose()` on every `SkinnedMesh`. Under WebGL, or under WebGPU when
   a skeleton exceeds the backend UBO bone limit (`bones.length * 64 > getUniformBufferLimit()`,
   ~256 bones on WebGL2 / ~1024 on WebGPU), Three.js allocates a `DataTexture` (`boneTexture` and,
   when velocity/TAA is active, `previousBoneTexture`); standard WebGPU rigs within the UBO limit
   upload `skeleton.boneMatrices` via uniform buffers instead. Always call `skeleton.dispose()` for
   portability across WebGL2 fallback and high-bone-count rigs.
4. Dispose geometries, materials, and textures normally per `vitrine-threejs-webgpu` §4.
5. Verify across **`3×` mount/unmount cycles**: `renderer.info.memory.geometries`,
   `renderer.info.memory.textures` (do not expect bone entries here for standard UBO-backed WebGPU
   rigs), and JS heap return to baseline.
