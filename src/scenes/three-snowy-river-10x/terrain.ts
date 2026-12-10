import * as THREE from 'three/webgpu';
import { sampleTerrainHeight, WATER_Y, WORLD_HALF_X, WORLD_HALF_Z } from './geometry';

/**
 * 十倍江湖地形网格：
 * - 远景整世界低密度网格（一次构建，静态）
 * - 玩家身边高细节补丁网格（跟随玩家，CPU 重建顶点高度）
 * - 全世界水面网格（带 aBedY 河床深度属性）
 */

/** 远景整世界地形（约 1.4m 网格精度） */
export function createWorldTerrainGeometry(segX = 92, segZ = 90): THREE.BufferGeometry {
  const spanX = (WORLD_HALF_X + 3) * 2;
  const spanZ = (WORLD_HALF_Z + 3) * 2;
  const geo = new THREE.BufferGeometry();
  const vertCount = (segX + 1) * (segZ + 1);
  const positions = new Float32Array(vertCount * 3);
  let idx = 0;
  for (let j = 0; j <= segZ; j++) {
    const z = -WORLD_HALF_Z - 3 + (j / segZ) * spanZ;
    for (let i = 0; i <= segX; i++) {
      const x = -WORLD_HALF_X - 3 + (i / segX) * spanX;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = sampleTerrainHeight(x, z);
      positions[idx * 3 + 2] = z;
      idx++;
    }
  }
  const indices: number[] = [];
  for (let j = 0; j < segZ; j++) {
    for (let i = 0; i < segX; i++) {
      const a = j * (segX + 1) + i;
      const b = a + 1;
      const c = a + segX + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 玩家身边高细节地形补丁（约 0.24m 网格精度，覆盖玩家周围 5 米高性能圈）。
 * 跟随玩家移动，按 0.24m 网格吸附后重建顶点高度。
 */
export class TerrainPatch {
  readonly mesh: THREE.Mesh;
  private readonly segs: number;
  private readonly size: number;
  private readonly positions: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private centerX = 1e9;
  private centerZ = 1e9;

  constructor(size = 16, segs = 66) {
    this.size = size;
    this.segs = segs;
    this.geometry = new THREE.BufferGeometry();
    this.positions = new Float32Array((segs + 1) * (segs + 1) * 3);
    const indices: number[] = [];
    for (let j = 0; j < segs; j++) {
      for (let i = 0; i < segs; i++) {
        const a = j * (segs + 1) + i;
        const b = a + 1;
        const c = a + segs + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setIndex(indices);
    const mat = new THREE.MeshStandardNodeMaterial({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.Mesh(this.geometry, mat);
    this.mesh.renderOrder = 1;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** 玩家移动超过阈值时重建补丁顶点（返回是否重建） */
  update(px: number, pz: number): boolean {
    const snap = this.size / this.segs;
    const cx = Math.round(px / snap) * snap;
    const cz = Math.round(pz / snap) * snap;
    if (cx === this.centerX && cz === this.centerZ) return false;
    this.centerX = cx;
    this.centerZ = cz;
    const half = this.size / 2;
    let idx = 0;
    for (let j = 0; j <= this.segs; j++) {
      const z = cz - half + (j / this.segs) * this.size;
      for (let i = 0; i <= this.segs; i++) {
        const x = cx - half + (i / this.segs) * this.size;
        this.positions[idx * 3] = x;
        this.positions[idx * 3 + 1] = sampleTerrainHeight(x, z) + 0.035;
        this.positions[idx * 3 + 2] = z;
        idx++;
      }
    }
    this.geometry.getAttribute('position').needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingSphere();
    return true;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

/** 全世界水面网格（y=0 平面，带 aBedY 河床高度属性用于水深吸收） */
export function createWorldWaterGeometry(segX = 88, segZ = 86): THREE.BufferGeometry {
  const spanX = (WORLD_HALF_X + 3) * 2;
  const spanZ = (WORLD_HALF_Z + 3) * 2;
  const geo = new THREE.BufferGeometry();
  const vertCount = (segX + 1) * (segZ + 1);
  const positions = new Float32Array(vertCount * 3);
  const bedY = new Float32Array(vertCount);
  let idx = 0;
  for (let j = 0; j <= segZ; j++) {
    const z = -WORLD_HALF_Z - 3 + (j / segZ) * spanZ;
    for (let i = 0; i <= segX; i++) {
      const x = -WORLD_HALF_X - 3 + (i / segX) * spanX;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = WATER_Y;
      positions[idx * 3 + 2] = z;
      const h = sampleTerrainHeight(x, z);
      bedY[idx] = Math.min(h, WATER_Y);
      idx++;
    }
  }
  const indices: number[] = [];
  for (let j = 0; j < segZ; j++) {
    for (let i = 0; i < segX; i++) {
      const a = j * (segX + 1) + i;
      const b = a + 1;
      const c = a + segX + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aBedY', new THREE.BufferAttribute(bedY, 1));
  geo.setIndex(indices);
  return geo;
}

/**
 * 玩家身边高细节水面圆盘（高性能圈：完整反射/折射/涟漪着色）。
 * 跟随玩家，按 0.5m 吸附，重建 aBedY。
 */
export class WaterNearDisc {
  readonly mesh: THREE.Mesh;
  private readonly segs: number;
  private readonly radius: number;
  private readonly geometry: THREE.BufferGeometry;
  private centerX = 1e9;
  private centerZ = 1e9;

  constructor(radius = 7.5, segs = 30) {
    this.radius = radius;
    this.segs = segs;
    this.geometry = new THREE.BufferGeometry();
    const vertCount = (segs + 1) * (segs + 1);
    const positions = new Float32Array(vertCount * 3);
    const bedY = new Float32Array(vertCount);
    const indices: number[] = [];
    for (let j = 0; j < segs; j++) {
      for (let i = 0; i < segs; i++) {
        const a = j * (segs + 1) + i;
        const b = a + 1;
        const c = a + segs + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('aBedY', new THREE.BufferAttribute(bedY, 1));
    this.geometry.setIndex(indices);
    this.mesh = new THREE.Mesh(this.geometry, new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }));
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;
  }

  update(px: number, pz: number): boolean {
    const snap = 0.5;
    const cx = Math.round(px / snap) * snap;
    const cz = Math.round(pz / snap) * snap;
    if (cx === this.centerX && cz === this.centerZ) return false;
    this.centerX = cx;
    this.centerZ = cz;
    const posAttr = this.geometry.attributes.position as THREE.BufferAttribute;
    const bedAttr = this.geometry.attributes.aBedY as THREE.BufferAttribute;
    const positions = posAttr.array as Float32Array;
    const bedY = bedAttr.array as Float32Array;
    let idx = 0;
    for (let j = 0; j <= this.segs; j++) {
      const z = cz - this.radius + (j / this.segs) * this.radius * 2;
      for (let i = 0; i <= this.segs; i++) {
        const x = cx - this.radius + (i / this.segs) * this.radius * 2;
        positions[idx * 3] = x;
        positions[idx * 3 + 1] = WATER_Y + 0.012;
        positions[idx * 3 + 2] = z;
        bedY[idx] = Math.min(sampleTerrainHeight(x, z), WATER_Y);
        idx++;
      }
    }
    posAttr.needsUpdate = true;
    bedAttr.needsUpdate = true;
    this.geometry.computeBoundingSphere();
    return true;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}
