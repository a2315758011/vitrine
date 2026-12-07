import * as THREE from 'three/webgpu';

export interface ThreePBRMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(v, hi));
}

function hash2(ix: number, iy: number, px: number, py: number): number {
  const x = ((ix % px) + px) % px;
  const y = ((iy % py) + py) % py;
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function tileNoise(u: number, v: number, fx: number, fy: number): number {
  const x = u * fx;
  const y = v * fy;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = hash2(x0, y0, fx, fy);
  const b = hash2(x0 + 1, y0, fx, fy);
  const c = hash2(x0, y0 + 1, fx, fy);
  const d = hash2(x0 + 1, y0 + 1, fx, fy);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function tileFbm(u: number, v: number, fx: number, fy: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let mx = fx;
  let my = fy;
  for (let i = 0; i < octaves; i++) {
    sum += tileNoise(u, v, mx, my) * amp;
    norm += amp;
    amp *= 0.5;
    mx *= 2;
    my *= 2;
  }
  return sum / norm;
}

function makeCanvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return [c, ctx];
}

function finishTexture(
  canvas: HTMLCanvasElement,
  srgb: boolean,
  repeat = false,
  rx = 1,
  ry = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (repeat) tex.repeat.set(rx, ry);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

interface PixelSample {
  r: number;
  g: number;
  b: number;
  h: number;
  rough: number;
}

function buildPBR(
  size: number,
  normalStrength: number,
  rx: number,
  ry: number,
  fn: (u: number, v: number) => PixelSample,
): ThreePBRMaps {
  const [cCol, ctxCol] = makeCanvas(size);
  const [cNrm, ctxNrm] = makeCanvas(size);
  const [cRgh, ctxRgh] = makeCanvas(size);

  const imgCol = ctxCol.createImageData(size, size);
  const imgNrm = ctxNrm.createImageData(size, size);
  const imgRgh = ctxRgh.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const s = fn(u, v);
      const i = y * size + x;
      const p = i * 4;
      imgCol.data[p] = clamp(Math.round(s.r), 0, 255);
      imgCol.data[p + 1] = clamp(Math.round(s.g), 0, 255);
      imgCol.data[p + 2] = clamp(Math.round(s.b), 0, 255);
      imgCol.data[p + 3] = 255;

      const rv = clamp(Math.round(s.rough * 255), 0, 255);
      imgRgh.data[p] = rv;
      imgRgh.data[p + 1] = rv;
      imgRgh.data[p + 2] = rv;
      imgRgh.data[p + 3] = 255;

      heights[i] = s.h;
    }
  }

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = ((heights[y * size + xp] ?? 0) - (heights[y * size + xm] ?? 0)) * normalStrength;
      const dy = ((heights[yp * size + x] ?? 0) - (heights[ym * size + x] ?? 0)) * normalStrength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const p = (y * size + x) * 4;
      imgNrm.data[p] = Math.round((nx * 0.5 + 0.5) * 255);
      imgNrm.data[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      imgNrm.data[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      imgNrm.data[p + 3] = 255;
    }
  }

  ctxCol.putImageData(imgCol, 0, 0);
  ctxNrm.putImageData(imgNrm, 0, 0);
  ctxRgh.putImageData(imgRgh, 0, 0);

  const map = finishTexture(cCol, true, true, rx, ry);
  const normalMap = finishTexture(cNrm, false, true, rx, ry);
  const roughnessMap = finishTexture(cRgh, false, true, rx, ry);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

// =============================================================================
// STATION PLATFORM PBR TEXTURES
// =============================================================================
export function createPlatformConcretePBR(): ThreePBRMaps {
  return buildPBR(512, 2.5, 3.2, 3.2, (u, v) => {
    const gx = (u * 2) % 1;
    const gy = (v * 2) % 1;
    const isJoint = gx < 0.007 || gx > 0.993 || gy < 0.007 || gy > 0.993;

    const concrete = tileFbm(u, v, 7, 7, 5);
    const grime = tileFbm(u + 0.41, v + 0.17, 12, 12, 4);
    const wetNoise = tileFbm(u + 0.29, v + 0.61, 3, 3, 4);
    const grit = tileNoise(u, v, 128, 128);
    const crack = Math.abs(tileFbm(u * 1.4, v * 1.4, 8, 8, 4) - 0.5) < 0.009 && grime > 0.48;

    const pt = clamp((wetNoise - 0.52) * 5.6, 0, 1);
    const wet = pt * pt * (3 - 2 * pt);
    const dirt = grime < 0.36 ? 0.78 : 1.0;
    const shade =
      (68 + concrete * 34 + grit * 10) *
      dirt *
      (1 - wet * 0.4) *
      (isJoint ? 0.34 : crack ? 0.5 : 1.0);

    return {
      r: shade * 0.97,
      g: shade * 0.99,
      b: shade * 1.02,
      h: isJoint ? 0.08 : crack ? 0.2 : (0.5 + concrete * 0.32 + grit * 0.14) * (1 - wet * 0.8),
      rough: clamp(isJoint ? 0.94 : 0.84 - wet * 0.72 + (1 - concrete) * 0.1, 0.06, 0.95),
    };
  });
}

export function createRailwayBallastPBR(): ThreePBRMaps {
  return buildPBR(512, 3.8, 2.2, 6.2, (u, v) => {
    const sA = tileNoise(u, v, 72, 72);
    const sB = tileNoise(u + 0.37, v + 0.19, 144, 144);
    const patch = tileFbm(u, v, 8, 8, 4);
    const chip = Math.abs(sA - 0.5) * 2;
    const h = clamp(chip * 0.6 + sB * 0.32 + patch * 0.14, 0, 1);
    const damp = clamp((patch - 0.44) * 2.5, 0, 1);
    const tone = (34 + chip * 38 + sB * 20) * (1 - damp * 0.28);
    return {
      r: tone * 0.96,
      g: tone * 0.98,
      b: tone * 1.03,
      h,
      rough: clamp(0.86 - damp * 0.42, 0.32, 0.96),
    };
  });
}

export function createTactileYellowPBR(): ThreePBRMaps {
  return buildPBR(256, 3.2, 1, 22, (u, v) => {
    const border = u < 0.025 || u > 0.975 || v < 0.025 || v > 0.975;
    const dx = ((u * 5) % 1) - 0.5;
    const dy = ((v * 5) % 1) - 0.5;
    const d = Math.hypot(dx, dy);
    const stud = d < 0.3 ? Math.cos((d / 0.3) * Math.PI * 0.5) : 0;
    const wear = tileFbm(u, v, 6, 6, 4);
    const shade = (0.76 + wear * 0.22) * (border ? 0.45 : 1.0);
    return {
      r: 232 * shade,
      g: 184 * shade,
      b: 34 * shade,
      h: border ? 0.08 : 0.32 + stud * 0.65,
      rough: clamp(0.55 - stud * 0.22 + (1 - wear) * 0.22, 0.22, 0.88),
    };
  });
}

export function createCreosoteSleeperPBR(): ThreePBRMaps {
  return buildPBR(256, 2.8, 1, 1, (u, v) => {
    const grain = tileFbm(u, v, 3, 44, 4);
    const knot = tileFbm(u, v, 10, 10, 3);
    const split = Math.abs(tileFbm(u, v, 2, 18, 3) - 0.5) < 0.025 ? 0.4 : 1;
    const k = (0.55 + grain * 0.45) * split;
    return {
      r: 56 * k,
      g: 42 * k,
      b: 32 * k,
      h: grain * 0.72 + knot * 0.28,
      rough: clamp(0.84 - grain * 0.22, 0.5, 0.95),
    };
  });
}

export function createEmbankmentStrataPBR(): ThreePBRMaps {
  return buildPBR(512, 3.8, 3.2, 1.0, (u, v) => {
    const wave1 = (tileFbm(u, 0.25, 4, 2, 3) - 0.5) * 0.08;
    const wave2 = (tileFbm(u, 0.65, 5, 2, 3) - 0.5) * 0.11;
    const bandA = 0.24 + wave1;
    const bandB = 0.66 + wave2;
    const grit = tileFbm(u, v, 36, 36, 3);
    const cobble = tileNoise(u, v, 18, 12);
    const strata = tileFbm(u, v, 4, 28, 3);
    const crack = Math.abs(tileFbm(u, v, 10, 14, 3) - 0.5);

    if (v < bandA) {
      const k = grit * 0.7 + cobble * 0.3;
      return { r: 62 + k * 28, g: 64 + k * 28, b: 70 + k * 30, h: 0.45 + k * 0.45, rough: 0.92 };
    }
    if (v < bandB) {
      if (cobble > 0.78 && grit > 0.46) {
        return { r: 84 + grit * 26, g: 76 + grit * 24, b: 68 + grit * 22, h: 0.85, rough: 0.76 };
      }
      const s = strata * 0.6 + grit * 0.4;
      return { r: 72 + s * 32, g: 56 + s * 26, b: 42 + s * 20, h: 0.28 + s * 0.42, rough: 0.94 };
    }
    const fis = crack < 0.055 ? 0.52 : 1.0;
    const k = grit * 0.5 + strata * 0.5;
    return {
      r: (42 + k * 24) * fis,
      g: (46 + k * 26) * fis,
      b: (54 + k * 28) * fis,
      h: (0.35 + k * 0.45) * fis,
      rough: 0.88,
    };
  });
}

export function createWarmCedarPBR(): ThreePBRMaps {
  return buildPBR(512, 2.2, 2, 1, (u, v) => {
    const grain = tileFbm(u, v, 3, 56, 4);
    const rings = Math.sin((u * 14 + tileFbm(u, v, 4, 8, 3) * 2.2) * Math.PI * 2) * 0.5 + 0.5;
    const k = 0.64 + grain * 0.24 + rings * 0.14;
    return {
      r: 158 * k,
      g: 102 * k,
      b: 58 * k,
      h: grain * 0.7 + rings * 0.3,
      rough: clamp(0.68 - rings * 0.14, 0.44, 0.86),
    };
  });
}

export function createCorrugatedZincPBR(): ThreePBRMaps {
  return buildPBR(512, 2.8, 4.5, 1.5, (u, v) => {
    const rib = Math.sin(u * Math.PI * 24) * 0.5 + 0.5;
    const weather = tileFbm(u, v, 5, 8, 4);
    const fine = tileFbm(u + 0.3, v + 0.2, 12, 12, 3);
    const rustMask = clamp((weather - 0.68) * 3.2, 0, 1);
    const base = 34 + rib * 20 + weather * 8 + fine * 5;
    return {
      r: base + rustMask * 16,
      g: base + 2 + rustMask * 5,
      b: base + 8 - rustMask * 4,
      h: rib * 0.88 + weather * 0.12,
      // Even rain-slicked dark galvanized sheen without blotchy bright specular camo patches!
      rough: clamp(0.42 - fine * 0.08 + rustMask * 0.16, 0.28, 0.68),
    };
  });
}

export function createTabbyFurPBR(): ThreePBRMaps {
  return buildPBR(512, 2.0, 2, 2, (u, v) => {
    const hair = tileFbm(u, v, 14, 72, 3);
    const wave = Math.sin((u * 9 + tileFbm(u, v, 4, 4, 2) * 1.4) * Math.PI * 2);
    const stripe = wave > 0.25 ? (wave - 0.25) / 0.75 : 0;
    const warm = 0.72 + hair * 0.28;
    return {
      r: clamp((216 - stripe * 68) * warm, 88, 240),
      g: clamp((134 - stripe * 58) * warm, 50, 170),
      b: clamp((68 - stripe * 36) * warm, 24, 102),
      h: hair * 0.75 + (1 - stripe) * 0.25,
      rough: clamp(0.84 + (1 - hair) * 0.12, 0.76, 0.96),
    };
  });
}

export function createTrainBodySidePBR(): ThreePBRMaps {
  return buildPBR(512, 2.2, 1, 1, (u, v) => {
    const brush = tileFbm(u, v, 64, 6, 3);
    const corr = Math.sin(v * Math.PI * 36) * 0.5 + 0.5;
    const isLowerRib = v > 0.62 && v < 0.88;
    const isUpperStripe = v > 0.12 && v < 0.2;
    const isMainStripe = v > 0.56 && v < 0.66;
    if (isUpperStripe || isMainStripe) {
      const k = 0.88 + brush * 0.12;
      return { r: 22 * k, g: 152 * k, b: 84 * k, h: 0.65, rough: 0.24 };
    }
    const base = 192 + brush * 24 + (isLowerRib ? (corr - 0.5) * 18 : 0);
    return {
      r: base,
      g: base + 4,
      b: base + 10,
      h: isLowerRib ? 0.35 + corr * 0.5 : 0.52 + brush * 0.15,
      rough: clamp(0.22 + (1 - brush) * 0.14, 0.16, 0.42),
    };
  });
}

// =============================================================================
// STATION SIGNAGE & MICRO-PROP TEXTURES
// =============================================================================
export function createStationSignTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 192);
  const bg = ctx.createRadialGradient(256, 96, 20, 256, 96, 290);
  bg.addColorStop(0, '#fff9eb');
  bg.addColorStop(0.75, '#f2e8d2');
  bg.addColorStop(1, '#d8cdb4');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 192);

  ctx.strokeStyle = '#1b222a';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 184);

  ctx.fillStyle = '#188a52';
  ctx.fillRect(14, 118, 484, 22);
  ctx.fillStyle = '#fff9eb';
  ctx.beginPath();
  ctx.moveTo(22, 129);
  ctx.lineTo(38, 121);
  ctx.lineTo(38, 137);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(490, 129);
  ctx.lineTo(474, 121);
  ctx.lineTo(474, 137);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#14181e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 54px "Hiragino Sans", "Noto Sans JP", sans-serif';
  ctx.fillText('未 知 駅', 256, 52);
  ctx.fillStyle = '#38424d';
  ctx.font = '700 16px "Hiragino Sans", system-ui, sans-serif';
  ctx.fillText('みちえき  ·  MICHI STATION', 256, 98);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#14181e';
  ctx.font = '800 22px "Hiragino Sans", sans-serif';
  ctx.fillText('← 東京', 22, 162);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillStyle = '#4a5562';
  ctx.fillText('TOKYO', 98, 163);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#14181e';
  ctx.font = '800 22px "Hiragino Sans", sans-serif';
  ctx.fillText('京都 →', 490, 162);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillStyle = '#4a5562';
  ctx.fillText('KYOTO', 414, 163);

  return finishTexture(canvas, true, false);
}

export function createTimetableTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 384);
  ctx.fillStyle = '#f5eedc';
  ctx.fillRect(0, 0, 256, 384);

  ctx.fillStyle = '#172638';
  ctx.fillRect(10, 10, 236, 44);
  ctx.fillStyle = '#fff8ea';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 22px "Hiragino Sans", sans-serif';
  ctx.fillText('時刻表  TIMETABLE', 128, 32);

  ctx.strokeStyle = '#188a52';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(34, 78);
  ctx.lineTo(222, 78);
  ctx.stroke();

  for (const [sx, col, label] of [
    [34, '#00a8e8', '東京'],
    [128, '#188a52', '未知'],
    [222, '#c92a1d', '京都'],
  ] as const) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(sx, 78, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a2028';
    ctx.font = '700 12px "Hiragino Sans", sans-serif';
    ctx.fillText(label, sx, 98);
  }

  ctx.textAlign = 'left';
  for (let i = 0; i < 8; i++) {
    const ry = 120 + i * 30;
    ctx.fillStyle = i % 2 === 0 ? '#eae2cc' : '#f5eedc';
    ctx.fillRect(12, ry, 232, 26);
    ctx.fillStyle = '#1c242e';
    ctx.font = '800 15px monospace';
    ctx.fillText(String(16 + i).padStart(2, '0'), 20, ry + 14);
    ctx.fillStyle = '#c82820';
    ctx.font = '700 14px monospace';
    ctx.fillText('05  24', 58, ry + 14);
    ctx.fillStyle = '#204a84';
    ctx.fillText('38  52', 132, ry + 14);
  }
  ctx.strokeStyle = '#9aa0a6';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, 236, 364);
  return finishTexture(canvas, true, false);
}

export function createStationClockFaceTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256);
  const c = 128;
  ctx.fillStyle = '#f8f2e4';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#14181e';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const major = i % 3 === 0;
    ctx.lineWidth = major ? 7 : 3;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * (major ? 80 : 90), c + Math.sin(a) * (major ? 80 : 90));
    ctx.lineTo(c + Math.cos(a) * 110, c + Math.sin(a) * 110);
    ctx.stroke();
  }
  ctx.lineCap = 'round';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(c, c);
  ctx.lineTo(c - 12, c - 64);
  ctx.stroke();

  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(c, c);
  ctx.lineTo(c - 72, c + 36);
  ctx.stroke();

  ctx.fillStyle = '#c92a1d';
  ctx.beginPath();
  ctx.arc(c, c, 7, 0, Math.PI * 2);
  ctx.fill();
  return finishTexture(canvas, true, false);
}

export function createNewspaperTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512);
  ctx.fillStyle = '#e0d8c6';
  ctx.fillRect(0, 0, 512, 512);

  ctx.fillStyle = '#1d2228';
  ctx.fillRect(24, 24, 464, 52);
  ctx.fillStyle = '#f2ead8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 32px "Hiragino Sans", sans-serif';
  ctx.fillText('未 知 夕 刊  ·  EVENING', 256, 50);

  ctx.fillStyle = '#38404a';
  ctx.fillRect(268, 114, 218, 148);
  ctx.fillStyle = '#7c8692';
  ctx.fillRect(278, 126, 198, 92);
  ctx.fillStyle = '#188a52';
  ctx.fillRect(278, 174, 198, 14);

  ctx.fillStyle = '#484e56';
  for (let y = 114; y < 476; y += 14) {
    ctx.fillRect(28, y, 218, 6);
    if (y > 276) ctx.fillRect(268, y, 218, 6);
  }
  return finishTexture(canvas, true, false);
}

export function createTrainApproachingTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 112);
  ctx.fillStyle = '#12161c';
  ctx.fillRect(0, 0, 256, 112);
  ctx.strokeStyle = '#38424d';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 104);
  ctx.fillStyle = '#1c242e';
  ctx.fillRect(14, 14, 228, 84);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffaa28';
  ctx.font = '800 24px "Hiragino Sans", sans-serif';
  ctx.fillText('電車がまいります', 128, 44);
  ctx.fillStyle = '#ffd078';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('TRAIN APPROACHING', 128, 76);
  return finishTexture(canvas, true, false);
}

export function createExitSignTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 112);
  ctx.fillStyle = '#0e8f4e';
  ctx.fillRect(0, 0, 256, 112);
  ctx.strokeStyle = '#d8ffe8';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 246, 102);

  ctx.fillStyle = '#f2fff8';
  ctx.beginPath();
  ctx.arc(52, 32, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f2fff8';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(52, 43);
  ctx.lineTo(44, 68);
  ctx.lineTo(30, 88);
  ctx.moveTo(46, 66);
  ctx.lineTo(66, 86);
  ctx.moveTo(49, 48);
  ctx.lineTo(68, 56);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '900 40px "Hiragino Sans", sans-serif';
  ctx.fillText('出口', 96, 44);
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText('EXIT →', 98, 84);
  return finishTexture(canvas, true, false);
}

export function createWetFloorSignTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 384);
  ctx.fillStyle = '#e5b81a';
  ctx.fillRect(0, 0, 256, 384);
  ctx.fillStyle = '#181a1f';
  ctx.fillRect(88, 22, 80, 22);
  ctx.strokeStyle = '#181a1f';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(128, 76);
  ctx.lineTo(206, 206);
  ctx.lineTo(50, 206);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = '#14161a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 38px "Hiragino Sans", sans-serif';
  ctx.fillText('足元注意', 128, 260);
  ctx.fillStyle = '#181a1f';
  ctx.fillRect(28, 294, 200, 40);
  ctx.fillStyle = '#f2cc30';
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText('WET FLOOR', 128, 315);
  return finishTexture(canvas, true, false);
}

export function createHazardStripesTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256);
  ctx.fillStyle = '#d4a017';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#181a1f';
  for (let i = -256; i < 512; i += 72) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 36, 0);
    ctx.lineTo(i + 36 - 256, 256);
    ctx.lineTo(i - 256, 256);
    ctx.closePath();
    ctx.fill();
  }
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(18,20,24,0.12)');
  g.addColorStop(1, 'rgba(12,14,16,0.58)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return finishTexture(canvas, true, true, 1, 1);
}

export function createTrainDestTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 64);
  ctx.fillStyle = '#0d1116';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#168a4e';
  ctx.fillRect(6, 6, 70, 52);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 22px "Hiragino Sans", sans-serif';
  ctx.fillText('快速', 41, 33);
  ctx.fillStyle = '#ffbc42';
  ctx.font = '800 26px "Hiragino Sans", sans-serif';
  ctx.fillText('東京 ↔ 京都', 166, 33);
  return finishTexture(canvas, true, false);
}

// =============================================================================
// TOKYO SHIBUYA/SHINJUKU MIDNIGHT CROSSING TEXTURES
// =============================================================================
/** Pure rain-slicked Japanese urban asphalt aggregate PBR (ZERO baked crosswalk stripes!) */
export function createTokyoCrosswalkRoadPBR(): ThreePBRMaps {
  return buildPBR(512, 2.6, 2.5, 2.5, (u, v) => {
    const coarse = tileFbm(u, v, 18, 18, 4);
    const fine = tileNoise(u, v, 128, 128);
    const aggregate = coarse * 0.65 + fine * 0.35;
    const dampPatch = clamp((tileFbm(u + 0.17, v + 0.43, 4, 4, 4) - 0.42) * 3.4, 0, 1);
    const tarCrack =
      Math.abs(tileFbm(u * 1.3 + 0.21, v * 1.3 + 0.57, 6, 6, 4) - 0.5) < 0.0085 && coarse > 0.42;
    const seamDark = tarCrack ? 0.48 : 1.0;
    const base = (26 + aggregate * 24) * (1 - dampPatch * 0.34) * seamDark;
    return {
      r: base * 0.98,
      g: base * 1.01,
      b: base * 1.07,
      h: tarCrack ? 0.12 : 0.35 + aggregate * 0.55,
      rough: clamp(tarCrack ? 0.34 : 0.78 - dampPatch * 0.52 + (1 - coarse) * 0.1, 0.14, 0.92),
    };
  });
}

/** Authentic Japanese exterior ceramic cladding tile PBR (`外壁タイル`) with mortar seams & rain streaks */
export function createJapaneseCeramicTilePBR(
  tone: 'ivory' | 'charcoal' | 'terracotta',
): ThreePBRMaps {
  const palette =
    tone === 'ivory'
      ? { r: 146, g: 142, b: 134, grout: 0.42 }
      : tone === 'terracotta'
        ? { r: 108, g: 64, b: 50, grout: 0.38 }
        : { r: 58, g: 64, b: 74, grout: 0.36 };
  return buildPBR(512, 2.6, 2.0, 4.0, (u, v) => {
    const cols = 8;
    const rows = 20;
    const rowIdx = Math.floor(v * rows);
    const stagger = (rowIdx % 2) * 0.5;
    const tx = (u * cols + stagger) % 1;
    const ty = (v * rows) % 1;
    const isGrout = tx < 0.045 || tx > 0.955 || ty < 0.09 || ty > 0.91;

    const tileId = hash2(Math.floor(u * cols + stagger), rowIdx, cols, rows);
    const grime = tileFbm(u, v, 5, 3, 4);
    const drip = tileFbm(u * 2.2, v * 0.45, 16, 4, 3);
    const micro = tileNoise(u, v, 96, 96);

    const tileVar = 0.84 + tileId * 0.26;
    const stain = 1.0 - clamp((drip - 0.54) * 1.4, 0, 0.32) - (1 - grime) * 0.12;
    const shade = (isGrout ? palette.grout : tileVar) * stain * (0.94 + micro * 0.12);

    return {
      r: palette.r * shade,
      g: palette.g * shade,
      b: palette.b * shade,
      h: isGrout ? 0.12 : 0.68 + tileId * 0.14 + micro * 0.08,
      rough: clamp(isGrout ? 0.92 : 0.48 + (1 - grime) * 0.24 - tileId * 0.08, 0.26, 0.94),
    };
  });
}

/** Authentic Japanese architectural cast-in-place concrete PBR (`打ち放しコンクリート`) with formwork seams & P-cone holes */
export function createCastConcreteFacadePBR(): ThreePBRMaps {
  return buildPBR(512, 2.4, 1.5, 3.0, (u, v) => {
    const px = (u * 3) % 1;
    const py = (v * 6) % 1;
    const isSeam = px < 0.014 || px > 0.986 || py < 0.022 || py > 0.978;

    // Formwork P-cone tie-rod indentations (`Pコン穴`)
    const holeDx = Math.min(Math.abs(px - 0.25), Math.abs(px - 0.75));
    const holeDy = Math.abs(py - 0.5);
    const holeDist = Math.hypot(holeDx, holeDy * 0.5);
    const isCone = holeDist < 0.032;

    const concrete = tileFbm(u, v, 8, 12, 4);
    const rainStreak = tileFbm(u * 3.0, v * 0.35, 18, 4, 3);
    const fine = tileNoise(u, v, 128, 128);
    const streakDark = 1.0 - clamp((rainStreak - 0.52) * 1.5, 0, 0.32);
    const shade =
      (78 + concrete * 32 + fine * 10) * streakDark * (isSeam ? 0.36 : isCone ? 0.44 : 1.0);

    return {
      r: shade * 0.96,
      g: shade * 0.99,
      b: shade * 1.05,
      h: isSeam ? 0.1 : isCone ? 0.18 : 0.54 + concrete * 0.26 + fine * 0.12,
      rough: clamp(
        isSeam ? 0.94 : 0.72 - (rainStreak > 0.6 ? 0.22 : 0) + (1 - concrete) * 0.14,
        0.36,
        0.95,
      ),
    };
  });
}

/** Realistic striped fabric / corrugated shop awning canvas texture with rain-darkened eave */
export function createStripedAwningTexture(
  baseHex: string,
  stripeHex: string,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = stripeHex;
  for (let x = 0; x < 256; x += 32) {
    ctx.fillRect(x, 0, 14, 256);
  }
  // Subtle fabric weave & wet grime darkening along outer drip edge
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(0,0,0,0.28)');
  g.addColorStop(0.65, 'rgba(0,0,0,0.06)');
  g.addColorStop(1, 'rgba(0,0,0,0.44)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return finishTexture(canvas, true, true, 2, 1);
}

/** Rich multi-room Tokyo upper-floor window interior texture with blinds, fluorescent bars, silhouettes & reflection */
export function createTokyoWindowInteriorTexture(
  variant: 'office' | 'izakaya' | 'bar' | 'residential',
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#090d14';
  ctx.fillRect(0, 0, 512, 512);

  const floors = 4;
  const bays = 4;
  const fh = 512 / floors;
  const bw = 512 / bays;

  for (let f = 0; f < floors; f++) {
    const fy = f * fh;
    for (let b = 0; b < bays; b++) {
      const bx = b * bw;
      const s1 = Math.abs(Math.sin(f * 19.7 + b * 43.1 + variant.length * 11.3) * 43758.5453) % 1;
      const s2 = Math.abs(Math.cos(f * 31.3 + b * 23.9 + variant.length * 7.1) * 19283.123) % 1;
      const litChance =
        variant === 'office'
          ? 0.62
          : variant === 'izakaya'
            ? 0.72
            : variant === 'bar'
              ? 0.56
              : 0.48;
      const lit = s1 < litChance;

      const padX = 8;
      const padTop = 10;
      const padBot = 10;
      const wx = bx + padX;
      const wy = fy + padTop;
      const ww = bw - padX * 2;
      const wh = fh - padTop - padBot;

      if (lit) {
        const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        if (variant === 'izakaya' || (variant === 'residential' && s2 > 0.35)) {
          g.addColorStop(0, '#ffe8be');
          g.addColorStop(0.38, '#cc8d4c');
          g.addColorStop(0.78, '#5a361e');
          g.addColorStop(1, '#22140c');
        } else if (variant === 'bar') {
          if (s2 > 0.5) {
            g.addColorStop(0, '#ffc4de');
            g.addColorStop(0.42, '#9c3664');
            g.addColorStop(0.82, '#3a1428');
            g.addColorStop(1, '#180912');
          } else {
            g.addColorStop(0, '#ffe0a8');
            g.addColorStop(0.45, '#b8682c');
            g.addColorStop(0.85, '#422212');
            g.addColorStop(1, '#1a0e08');
          }
        } else {
          if (s2 > 0.55) {
            g.addColorStop(0, '#e6f6ff');
            g.addColorStop(0.42, '#86b6d4');
            g.addColorStop(0.82, '#314c64');
            g.addColorStop(1, '#14202c');
          } else {
            g.addColorStop(0, '#fff2d6');
            g.addColorStop(0.45, '#cfa06a');
            g.addColorStop(0.82, '#5a402a');
            g.addColorStop(1, '#201610');
          }
        }
        ctx.fillStyle = g;
        ctx.fillRect(wx, wy, ww, wh);

        // Interior depth: ceiling fluorescent fixture or warm pendant lamp
        if (variant === 'office') {
          ctx.fillStyle = 'rgba(255,254,248,0.85)';
          ctx.fillRect(wx + 12, wy + 7, ww - 24, 5);
          ctx.fillStyle = 'rgba(255,254,248,0.45)';
          ctx.fillRect(wx + 20, wy + 20, ww - 40, 3);
        } else {
          const lx = wx + ww * (0.3 + s2 * 0.4);
          const rad = ctx.createRadialGradient(lx, wy + 22, 2, lx, wy + 22, 34);
          rad.addColorStop(0, 'rgba(255,244,210,0.92)');
          rad.addColorStop(1, 'rgba(255,180,90,0)');
          ctx.fillStyle = rad;
          ctx.fillRect(wx, wy, ww, wh * 0.7);
        }

        // Venetian blinds or shoji lattice bars
        if (s2 > 0.62) {
          ctx.fillStyle = 'rgba(14,18,24,0.48)';
          for (let by = wy + 6; by < wy + wh * (0.38 + s1 * 0.25); by += 6) {
            ctx.fillRect(wx + 2, by, ww - 4, 2.5);
          }
        }

        // Interior room furniture / desk / shelf / counter silhouettes
        ctx.fillStyle = 'rgba(12,14,20,0.52)';
        ctx.fillRect(wx + 6, wy + wh * 0.68, ww * (0.35 + s1 * 0.45), wh * 0.32);
        if (s2 < 0.45) {
          ctx.fillRect(wx + ww * 0.62, wy + wh * 0.42, ww * 0.26, wh * 0.58);
        }
      } else {
        // Dark reflective glass with subtle midnight city reflection & faint interior ceiling line
        const dg = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
        dg.addColorStop(0, '#182436');
        dg.addColorStop(0.55, '#0e1522');
        dg.addColorStop(1, '#080c14');
        ctx.fillStyle = dg;
        ctx.fillRect(wx, wy, ww, wh);
        // Diagonal subtle cyan/magenta neon city reflection streak on glass
        ctx.fillStyle = s2 > 0.5 ? 'rgba(64, 185, 240, 0.10)' : 'rgba(230, 80, 150, 0.08)';
        ctx.beginPath();
        ctx.moveTo(wx + 4, wy + 6);
        ctx.lineTo(wx + ww * 0.48, wy + 6);
        ctx.lineTo(wx + ww * 0.22, wy + wh - 6);
        ctx.lineTo(wx + 4, wy + wh - 6);
        ctx.closePath();
        ctx.fill();
      }

      // Crisp dark aluminum inner sash & horizontal transom
      ctx.strokeStyle = '#121822';
      ctx.lineWidth = 4;
      ctx.strokeRect(wx, wy, ww, wh);
      ctx.fillStyle = '#101620';
      ctx.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);
      ctx.fillRect(wx, wy + wh * 0.28, ww, 2.5);
    }
  }
  return finishTexture(canvas, true, true, 1, 1);
}

/** Detailed ground-floor Japanese storefront interior texture (ramen, izakaya, konbini, retro cafe) */
export function createTokyoStorefrontInteriorTexture(
  style: 'ramen' | 'izakaya' | 'konbini' | 'cafe',
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  if (style === 'konbini') {
    bg.addColorStop(0, '#e8f4ff');
    bg.addColorStop(0.55, '#bdd6e8');
    bg.addColorStop(1, '#4e6274');
  } else if (style === 'ramen') {
    bg.addColorStop(0, '#442210');
    bg.addColorStop(0.45, '#8a4c22');
    bg.addColorStop(1, '#261208');
  } else if (style === 'izakaya') {
    bg.addColorStop(0, '#361a0e');
    bg.addColorStop(0.5, '#723a1c');
    bg.addColorStop(1, '#1e0e08');
  } else {
    bg.addColorStop(0, '#142636');
    bg.addColorStop(0.5, '#2b4d62');
    bg.addColorStop(1, '#0e1922');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  if (style === 'konbini') {
    // Iconic Japanese convenience store bright ceiling LED strips + stocked beverage/snack aisles
    ctx.fillStyle = '#ffffff';
    for (let x = 24; x < 488; x += 116) ctx.fillRect(x, 10, 88, 10);
    // Colorful product shelves
    const rowCols = ['#e04038', '#2a90e0', '#38b464', '#f0aa24', '#e86898', '#ffffff'];
    for (let row = 0; row < 4; row++) {
      const sy = 56 + row * 40;
      ctx.fillStyle = '#d4dde6';
      ctx.fillRect(16, sy + 28, 480, 5);
      for (let col = 0; col < 22; col++) {
        ctx.fillStyle = rowCols[(row * 7 + col * 3) % rowCols.length] ?? '#e04038';
        ctx.fillRect(22 + col * 21, sy + 4, 15, 24);
      }
    }
    // Classic Japanese konbini tri-stripe fascia header (green/white/orange)
    ctx.fillStyle = '#149854';
    ctx.fillRect(0, 0, 512, 16);
    ctx.fillStyle = '#f48220';
    ctx.fillRect(0, 16, 512, 8);
  } else {
    // Warm hanging pendant lights illuminating timber interior counter & menu plaques
    for (let i = 0; i < 4; i++) {
      const cx = 68 + i * 124;
      const rad = ctx.createRadialGradient(cx, 64, 5, cx, 64, 82);
      rad.addColorStop(0, style === 'cafe' ? 'rgba(210,238,255,0.92)' : 'rgba(255,218,142,0.92)');
      rad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rad;
      ctx.fillRect(cx - 82, 0, 164, 150);
      // Hanging lamp shade silhouette
      ctx.fillStyle = '#18120e';
      ctx.fillRect(cx - 2, 0, 4, 34);
      ctx.beginPath();
      ctx.moveTo(cx - 18, 48);
      ctx.lineTo(cx + 18, 48);
      ctx.lineTo(cx + 10, 32);
      ctx.lineTo(cx - 10, 32);
      ctx.closePath();
      ctx.fill();
    }

    // Wooden menu strips (`お品書き` wall plaques) along back wall
    for (let i = 0; i < 11; i++) {
      ctx.fillStyle = i % 3 === 0 ? '#f0dfbe' : '#d6ba88';
      ctx.fillRect(28 + i * 42, 74, 24, 58);
      ctx.fillStyle = '#241810';
      ctx.fillRect(36 + i * 42, 82, 6, 40);
    }

    // Warm illuminated timber counter bar + glowing interior floor/sliding-door wood slats (`格子戸`)
    const lowerGrad = ctx.createLinearGradient(0, 168, 0, 256);
    if (style === 'cafe') {
      lowerGrad.addColorStop(0, '#3a6278');
      lowerGrad.addColorStop(0.2, '#244052');
      lowerGrad.addColorStop(1, '#162836');
    } else {
      lowerGrad.addColorStop(0, '#a86934');
      lowerGrad.addColorStop(0.14, '#7a4520');
      lowerGrad.addColorStop(0.55, '#5e3216');
      lowerGrad.addColorStop(1, '#3b1e0e');
    }
    ctx.fillStyle = lowerGrad;
    ctx.fillRect(0, 168, 512, 88);

    // Warm backlit shoji/frosted glass lower sliding door panels & vertical cedar lattice (`腰板格子`)
    for (let x = 22; x < 490; x += 48) {
      ctx.fillStyle = style === 'cafe' ? 'rgba(150,210,242,0.34)' : 'rgba(255,198,118,0.38)';
      ctx.fillRect(x, 180, 32, 60);
      ctx.fillStyle = 'rgba(28,14,8,0.55)';
      ctx.fillRect(x + 15, 180, 3, 60);
    }
    // Bright wood counter top highlight strip
    ctx.fillStyle = style === 'cafe' ? '#6ea2bc' : '#d6904c';
    ctx.fillRect(0, 166, 512, 7);
    // Warm timber lattice wood slats (`格子戸`) on left/right wings
    ctx.fillStyle = 'rgba(28,16,10,0.52)';
    for (let x = 14; x < 118; x += 14) ctx.fillRect(x, 12, 5, 232);
    for (let x = 394; x < 504; x += 14) ctx.fillRect(x, 12, 5, 232);
  }

  // Outer storefront frame & sliding door muntins
  ctx.fillStyle = '#12161e';
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 246, 512, 10);
  for (const x of [0, 128, 256, 384, 504]) {
    ctx.fillRect(Math.max(0, x - 4), 0, 8, 256);
  }
  return finishTexture(canvas, true, false);
}

export function createTokyoCurtainWallTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024);
  ctx.fillStyle = '#0e131b';
  ctx.fillRect(0, 0, 1024, 1024);
  const floors = 8;
  const bays = 10;
  const fh = 1024 / floors;
  const bw = 1024 / bays;

  for (let f = 0; f < floors; f++) {
    const fy = f * fh;
    // Textured concrete/aluminum spandrel panel with subtle rain drip streaks
    const spGrad = ctx.createLinearGradient(0, fy, 0, fy + fh * 0.28);
    spGrad.addColorStop(0, '#1d2430');
    spGrad.addColorStop(0.5, '#151b24');
    spGrad.addColorStop(1, '#10151d');
    ctx.fillStyle = spGrad;
    ctx.fillRect(0, fy, 1024, fh * 0.28);

    for (let b = 0; b < bays; b++) {
      const bx = b * bw;
      const rand = Math.abs(Math.sin(f * 17.3 + b * 31.7) * 43758.5453) % 1;
      const rand2 = Math.abs(Math.cos(f * 41.1 + b * 19.9) * 19283.123) % 1;
      const lit = f >= floors - 2 ? rand > 0.16 : rand > 0.36;
      const wy = fy + fh * 0.28;
      const wh = fh * 0.68;

      if (lit) {
        const warm = rand2 > 0.44;
        const g = ctx.createLinearGradient(bx, wy, bx, wy + wh);
        if (warm) {
          g.addColorStop(0, '#fff0cc');
          g.addColorStop(0.45, '#d6a468');
          g.addColorStop(0.85, '#684a32');
          g.addColorStop(1, '#2a1d14');
        } else {
          g.addColorStop(0, '#d8f0ff');
          g.addColorStop(0.45, '#6ea2c8');
          g.addColorStop(0.85, '#2b445a');
          g.addColorStop(1, '#14202c');
        }
        ctx.fillStyle = g;
      } else {
        const darkG = ctx.createLinearGradient(bx, wy, bx, wy + wh);
        darkG.addColorStop(0, '#18212e');
        darkG.addColorStop(1, '#0c1118');
        ctx.fillStyle = darkG;
      }
      ctx.fillRect(bx + 5, wy + 2, bw - 10, wh - 4);

      // Venetian blinds / interior room ceiling light bars & desk silhouettes
      if (lit) {
        ctx.fillStyle = 'rgba(255,252,244,0.78)';
        ctx.fillRect(bx + 14, wy + 6, bw - 28, 5);
        if (rand2 > 0.68) {
          // Drawn half-blinds
          ctx.fillStyle = 'rgba(18,22,30,0.42)';
          for (let by = wy + 10; by < wy + wh * 0.46; by += 6) {
            ctx.fillRect(bx + 6, by, bw - 12, 2.5);
          }
        }
        // Subtle interior furniture/shelf silhouette at bottom
        ctx.fillStyle = 'rgba(16,18,24,0.38)';
        ctx.fillRect(bx + 10, wy + wh * 0.72, (bw - 20) * (0.4 + rand * 0.5), wh * 0.24);
      } else {
        // Subtle neon sky reflection streak across dark glass
        ctx.fillStyle = 'rgba(84,158,210,0.08)';
        ctx.fillRect(bx + 8, wy + 6, bw * 0.28, wh - 12);
      }
      // Subtle recessed sash bar
      ctx.fillStyle = '#0c1016';
      ctx.fillRect(bx + bw * 0.5 - 1.5, wy, 3, wh);
    }
  }
  ctx.fillStyle = '#0a0e14';
  for (let b = 0; b <= bays; b++) ctx.fillRect(b * bw - 4, 0, 8, 1024);
  return finishTexture(canvas, true, true, 1.8, 1.4);
}

export function createTokyoBillboardTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 512);
  // Rich deep midnight-indigo & electric cyan/magenta Tokyo digital cinema billboard (ZERO white blowout!)
  const bg = ctx.createLinearGradient(0, 0, 1024, 512);
  bg.addColorStop(0, '#071226');
  bg.addColorStop(0.45, '#112548');
  bg.addColorStop(0.78, '#28133a');
  bg.addColorStop(1, '#12081e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 512);

  // Glowing geometric Tokyo metro art circles & diagonal neon accent bars
  const rad = ctx.createRadialGradient(740, 230, 18, 740, 230, 260);
  rad.addColorStop(0, 'rgba(255, 62, 138, 0.85)');
  rad.addColorStop(0.45, 'rgba(56, 212, 255, 0.35)');
  rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 1024, 512);

  // Crisp glowing cyan frame border
  ctx.strokeStyle = '#36e0ff';
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, 988, 476);

  // Subtle LED pixel scanlines
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 0; y < 512; y += 6) ctx.fillRect(0, y, 1024, 2);

  // Centered, unclipped typography well inside margins!
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#38e8ff';
  ctx.font = '800 32px system-ui, sans-serif';
  ctx.fillText('TOKYO MIDNIGHT VISION · 00:42', 512, 118);

  ctx.fillStyle = '#f4fbff';
  ctx.shadowColor = '#28c8f0';
  ctx.shadowBlur = 16;
  ctx.font = '900 100px "Hiragino Sans", sans-serif';
  ctx.fillText('渋谷 クロス', 512, 248);

  ctx.shadowColor = '#ff3898';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#ff88c0';
  ctx.font = '900 58px system-ui, sans-serif';
  ctx.fillText('SHIBUYA CROSSING', 512, 372);
  ctx.shadowBlur = 0;

  return finishTexture(canvas, true, false);
}

export function createTokyoNeonSignTexture(
  chars: readonly string[],
  bgHex: string,
  fgHex: string,
  borderHex: string,
  vertical = true,
): THREE.CanvasTexture {
  const w = vertical ? 160 : 512;
  const h = vertical ? 448 : 144;
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.fillStyle = fgHex;
  ctx.shadowColor = borderHex;
  ctx.shadowBlur = 14;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (vertical) {
    const step = (h - 56) / chars.length;
    ctx.font = `900 ${Math.min(82, Math.floor(step * 0.78))}px "Hiragino Sans", sans-serif`;
    chars.forEach((ch, idx) => {
      ctx.fillText(ch, w * 0.5, 28 + (idx + 0.5) * step);
    });
  } else {
    ctx.font = '900 72px "Hiragino Sans", sans-serif';
    ctx.fillText(chars.join('  '), w * 0.5, h * 0.52);
  }
  return finishTexture(canvas, true, false);
}

export function createVendingMachineTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 448);
  ctx.fillStyle = '#dce6f2';
  ctx.fillRect(0, 0, 256, 448);
  ctx.fillStyle = '#182436';
  ctx.fillRect(10, 10, 236, 428);
  ctx.fillStyle = '#f2f7ff';
  ctx.fillRect(18, 20, 220, 240);
  const colors = ['#d82820', '#1878d8', '#1ca858', '#f2a418', '#e64278', '#22b8cf'];
  for (let row = 0; row < 3; row++) {
    const sy = 36 + row * 78;
    ctx.fillStyle = row === 2 ? '#d82820' : '#1b78d6';
    ctx.fillRect(24, sy + 52, 208, 14);
    for (let col = 0; col < 6; col++) {
      ctx.fillStyle = colors[(row * 6 + col) % colors.length] ?? '#d82820';
      ctx.fillRect(30 + col * 33, sy + 6, 22, 42);
    }
  }
  ctx.fillStyle = '#0e141c';
  ctx.fillRect(26, 332, 204, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 16px "Hiragino Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('つめたい · あったか', 128, 300);
  return finishTexture(canvas, true, false);
}

export function createIzakayaLanternTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#b81a14');
  g.addColorStop(0.5, '#ff4824');
  g.addColorStop(1, '#a81612');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(40,8,4,0.45)';
  ctx.lineWidth = 4;
  for (let y = 24; y < 256; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.fillStyle = '#fff5e4';
  ctx.font = '900 58px "Hiragino Sans", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('酒', 128, 128);
  return finishTexture(canvas, true, false);
}

export function createTokyoStorefrontTexture(warm: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  if (warm) {
    bg.addColorStop(0, '#2e1a10');
    bg.addColorStop(0.55, '#59331c');
    bg.addColorStop(1, '#26140c');
  } else {
    bg.addColorStop(0, '#102432');
    bg.addColorStop(0.55, '#1d4558');
    bg.addColorStop(1, '#0e1d28');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 4; i++) {
    const cx = 64 + i * 128;
    const rad = ctx.createRadialGradient(cx, 88, 6, cx, 88, 72);
    rad.addColorStop(0, warm ? 'rgba(255,205,130,0.85)' : 'rgba(155,228,255,0.75)');
    rad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rad;
    ctx.fillRect(cx - 72, 16, 144, 150);
  }

  ctx.fillStyle = '#18100c';
  ctx.fillRect(0, 178, 512, 78);
  ctx.fillStyle = warm ? '#784824' : '#2d5268';
  ctx.fillRect(14, 172, 484, 10);

  const norenColor = warm ? '#82201c' : '#183652';
  for (let i = 0; i < 6; i++) {
    const nx = 18 + i * 82;
    ctx.fillStyle = norenColor;
    ctx.fillRect(nx, 14, 72, 66);
    ctx.strokeStyle = 'rgba(255,235,205,0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(nx + 4, 18, 64, 58);
  }

  ctx.fillStyle = '#141820';
  ctx.fillRect(0, 0, 512, 14);
  ctx.fillRect(0, 242, 512, 14);
  ctx.fillRect(0, 84, 512, 8);
  for (let x = 0; x <= 512; x += 128) {
    ctx.fillRect(Math.max(0, x - 6), 0, 12, 256);
  }

  return finishTexture(canvas, true, false);
}

export function createTokyoSkylineTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(2048, 1024);
  // Seamless panoramic rainy Tokyo midnight sky with soft distant neon city light pollution dome!
  const sky = ctx.createLinearGradient(0, 0, 0, 1024);
  sky.addColorStop(0.0, '#02040a');
  sky.addColorStop(0.32, '#060c1a');
  sky.addColorStop(0.62, '#101d38');
  sky.addColorStop(0.84, '#1f1b38');
  sky.addColorStop(1.0, '#281d38');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 2048, 1024);

  // Periodic soft atmospheric neon city-glow domes wrapping seamlessly across the horizon
  for (const [gx, gy, gr, col] of [
    [320, 820, 440, 'rgba(38, 175, 255, 0.24)'],
    [820, 840, 420, 'rgba(255, 62, 148, 0.20)'],
    [1340, 820, 460, 'rgba(42, 185, 255, 0.22)'],
    [1820, 840, 380, 'rgba(255, 118, 56, 0.16)'],
  ] as const) {
    const g = ctx.createRadialGradient(gx, gy, 30, gx, gy, gr);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 2048, 1024);
  }

  // 3 deep atmospheric layers of dense panoramic Tokyo skyscrapers (seamless wrap!)
  const layers = [
    {
      count: 46,
      minH: 290,
      maxH: 600,
      fill: '#0c1428',
      winAlpha: 0.26,
      haze: 'rgba(14,24,48,0.48)',
    },
    {
      count: 38,
      minH: 210,
      maxH: 500,
      fill: '#091020',
      winAlpha: 0.45,
      haze: 'rgba(11,20,38,0.30)',
    },
    { count: 30, minH: 145, maxH: 390, fill: '#060a13', winAlpha: 0.68, haze: 'rgba(0,0,0,0)' },
  ];

  for (const [li, layer] of layers.entries()) {
    const step = 2048 / layer.count;
    for (let i = 0; i < layer.count; i++) {
      const seed = (li + 1) * 73 + i * 31;
      const bw = step * (0.76 + ((seed * 17) % 10) * 0.05);
      const bh = layer.minH + ((seed * 67) % (layer.maxH - layer.minH));
      const bx = i * step + (((seed * 13) % 10) - 5) * 2.2;
      const by = 1024 - bh;

      ctx.fillStyle = layer.fill;
      ctx.fillRect(bx, by, bw, bh);

      // Mechanical penthouse + spire antenna + red aviation warning beacon
      ctx.fillRect(bx + bw * 0.18, by - 14, bw * 0.64, 14);
      if (bh > 390) {
        ctx.fillStyle = '#24324c';
        ctx.fillRect(bx + bw * 0.5 - 1.5, by - 54, 3, 40);
        ctx.fillStyle = '#ff2838';
        ctx.beginPath();
        ctx.arc(bx + bw * 0.5, by - 56, 3.0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Fine horizontal architectural office-floor strip lighting
      for (let wy = by + 12; wy < 1012; wy += 9) {
        const floorSeed = (wy * 13 + seed) % 19;
        if (floorSeed < 6) continue;
        const warm = floorSeed % 3 === 0;
        ctx.fillStyle = warm
          ? `rgba(255, 224, 168, ${layer.winAlpha * 0.72})`
          : `rgba(154, 214, 255, ${layer.winAlpha * 0.68})`;
        for (let wx = bx + 5; wx < bx + bw - 8; wx += 8) {
          if ((wx * 7 + wy * 11 + seed) % 7 > 2) {
            ctx.fillRect(wx, wy, 5, 2.5);
          }
        }
      }
    }
    if (layer.haze !== 'rgba(0,0,0,0)') {
      ctx.fillStyle = layer.haze;
      ctx.fillRect(0, 400, 2048, 624);
    }
  }
  return finishTexture(canvas, true, true, 1, 1);
}

// =============================================================================
// KYOTO FUSHIMI INARI AUTUMN TORII SHRINE TEXTURES
// =============================================================================
export function createVermilionLacquerPBR(): ThreePBRMaps {
  return buildPBR(512, 2.2, 1, 2, (u, v) => {
    const grain = tileFbm(u, v, 5, 48, 4);
    const wear = tileFbm(u, v, 9, 9, 3);
    const weather = tileFbm(u + 0.37, v + 0.21, 4, 12, 3);
    const k = 0.72 + grain * 0.22 - (1 - weather) * 0.08;
    return {
      r: clamp(188 * k, 104, 206),
      g: clamp(40 * k + wear * 7, 20, 62),
      b: clamp(22 * k, 12, 36),
      h: grain * 0.65 + wear * 0.35,
      rough: clamp(0.64 + (1 - wear) * 0.24 + (1 - grain) * 0.08, 0.56, 0.94),
    };
  });
}

export function createMossyStonePBR(): ThreePBRMaps {
  return buildPBR(512, 2.8, 2, 4, (u, v) => {
    const rock = tileFbm(u, v, 14, 14, 4);
    const moss = clamp((tileFbm(u + 0.31, v + 0.19, 6, 6, 4) - 0.54) * 3.8, 0, 1);
    const base = 78 + rock * 48;
    return {
      r: base * (1 - moss * 0.48) + moss * 46,
      g: base * (1 - moss * 0.22) + moss * 82,
      b: base * (1 - moss * 0.58) + moss * 30,
      h: rock * 0.8 + moss * 0.2,
      rough: clamp(0.84 - rock * 0.14 + moss * 0.12, 0.56, 0.96),
    };
  });
}

export function createShrinePlaqueTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(160, 224);
  ctx.fillStyle = '#121216';
  ctx.fillRect(0, 0, 160, 224);
  ctx.strokeStyle = '#d4a644';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 144, 208);
  ctx.fillStyle = '#f2c85b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 72px "Hiragino Mincho ProN", serif';
  ctx.fillText('稲', 80, 74);
  ctx.fillText('荷', 80, 154);
  return finishTexture(canvas, true, false);
}

export function createMapleLeafTexture(variant: 'crimson' | 'gold'): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128);
  ctx.clearRect(0, 0, 128, 128);
  ctx.save();
  ctx.translate(64, 68);
  const grad = ctx.createRadialGradient(0, -6, 6, 0, -6, 56);
  if (variant === 'crimson') {
    grad.addColorStop(0, '#ff6a30');
    grad.addColorStop(0.55, '#d82616');
    grad.addColorStop(1, '#84100a');
  } else {
    grad.addColorStop(0, '#ffe066');
    grad.addColorStop(0.55, '#f0941a');
    grad.addColorStop(1, '#b64a0c');
  }
  ctx.strokeStyle = variant === 'crimson' ? '#6c1810' : '#7e3b10';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(0, 8);
  ctx.lineTo(0, 44);
  ctx.stroke();

  const lobes: readonly [number, number, number][] = [
    [-1.42, 34, 9.5],
    [-0.72, 48, 12.5],
    [0.0, 56, 14.0],
    [0.72, 48, 12.5],
    [1.42, 34, 9.5],
  ];
  ctx.fillStyle = grad;
  for (const [ang, len, hw] of lobes) {
    ctx.save();
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.quadraticCurveTo(-hw, -len * 0.45, 0, -len);
    ctx.quadraticCurveTo(hw, -len * 0.45, 0, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  return finishTexture(canvas, true, false);
}

export function createMapleCanopyClusterTexture(
  variant: 'crimson' | 'orange' | 'gold',
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256);
  ctx.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 42; i++) {
    const ang = (i * 2.39996) % (Math.PI * 2);
    const rad = Math.sqrt((i + 0.5) / 42) * 102;
    const lx = 128 + Math.cos(ang) * rad;
    const ly = 128 + Math.sin(ang) * rad;
    const sc = 0.28 + ((i * 17) % 10) * 0.028;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(ang * 1.7);
    ctx.scale(sc, sc);
    ctx.fillStyle =
      variant === 'crimson'
        ? i % 3 === 0
          ? '#ff5824'
          : i % 3 === 1
            ? '#d82214'
            : '#9c120a'
        : variant === 'orange'
          ? i % 3 === 0
            ? '#ff8624'
            : i % 3 === 1
              ? '#e44e14'
              : '#b82e0e'
          : i % 3 === 0
            ? '#ffe05c'
            : i % 3 === 1
              ? '#f09418'
              : '#d25814';
    for (const [la, len, hw] of [
      [-1.35, 34, 10],
      [-0.68, 46, 12],
      [0, 54, 14],
      [0.68, 46, 12],
      [1.35, 34, 10],
    ] as const) {
      ctx.save();
      ctx.rotate(la);
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.quadraticCurveTo(-hw, -len * 0.45, 0, -len);
      ctx.quadraticCurveTo(hw, -len * 0.45, 0, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  return finishTexture(canvas, true, false);
}

/** Delicate sunlit Kyoto bamboo leaf spray cluster texture */
export function createBambooLeafClusterTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256);
  ctx.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 34; i++) {
    const ang = (i * 2.39996) % (Math.PI * 2);
    const rad = Math.sqrt((i + 0.5) / 34) * 86;
    const lx = 128 + Math.cos(ang) * rad;
    const ly = 128 + Math.sin(ang) * rad;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(ang + ((i % 3) - 1) * 0.45);
    ctx.fillStyle = i % 3 === 0 ? '#6a9644' : i % 3 === 1 ? '#4d7830' : '#385c22';
    ctx.beginPath();
    ctx.moveTo(-26, 0);
    ctx.quadraticCurveTo(0, -6.5, 28, 0);
    ctx.quadraticCurveTo(0, 6.5, -26, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  return finishTexture(canvas, true, false);
}

/** Feathery pinnate Japanese woodland fern frond texture (alpha cutout) */
export function createFernFrondTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 256);
  ctx.clearRect(0, 0, 128, 256);
  // Central stem (rachis)
  ctx.strokeStyle = '#3c6222';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(64, 248);
  ctx.lineTo(64, 14);
  ctx.stroke();

  // Paired feathery leaflets (pinnae) tapering cleanly toward the frond tip
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const y = 232 - t * 212;
    const envelope = Math.sin(t * Math.PI * 0.88 + 0.18) * (1 - t * 0.25);
    const len = 52 * envelope;
    const width = 7.5 * (0.65 + envelope * 0.35);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(64, y);
      ctx.rotate(side * (-0.34 - t * 0.14));
      ctx.fillStyle = i % 2 === 0 ? '#3f6e24' : '#2d541a';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(side * len * 0.52, -width, side * len, -width * 0.15);
      ctx.quadraticCurveTo(side * len * 0.52, width * 0.72, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
  return finishTexture(canvas, true, false);
}

export function createKyotoSkyTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(2048, 1024);
  // Warm golden-autumn Kyoto late afternoon sky seamlessly wrapping 360° around forested Mount Inari!
  const g = ctx.createLinearGradient(0, 0, 0, 1024);
  g.addColorStop(0.0, '#4f7ba8');
  g.addColorStop(0.32, '#8faab8');
  g.addColorStop(0.56, '#d9b584');
  g.addColorStop(0.78, '#c68a52');
  g.addColorStop(1.0, '#6e4c2e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 2048, 1024);

  // Soft golden afternoon sun haze glow
  const sunGlow = ctx.createRadialGradient(1320, 420, 30, 1320, 420, 520);
  sunGlow.addColorStop(0, 'rgba(255, 234, 182, 0.52)');
  sunGlow.addColorStop(0.45, 'rgba(255, 198, 128, 0.22)');
  sunGlow.addColorStop(1, 'rgba(255, 180, 110, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, 2048, 1024);

  // 4 periodic seamless misty forested Kyoto mountain ridge layers (cedar & autumn maple patchwork!)
  const layers: readonly [number, number, number, string, string][] = [
    [520, 62, 2, 'rgba(104, 78, 66, 0.45)', 'rgba(182, 112, 68, 0.22)'],
    [600, 52, 3, 'rgba(78, 62, 50, 0.68)', 'rgba(176, 86, 44, 0.32)'],
    [685, 44, 5, 'rgba(54, 52, 38, 0.86)', 'rgba(158, 62, 28, 0.42)'],
    [770, 34, 7, 'rgba(34, 42, 26, 0.96)', 'rgba(128, 46, 20, 0.48)'],
  ];

  for (const [li, [baseY, amp, freq, col, autumnTint]] of layers.entries()) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, 1024);
    for (let x = 0; x <= 2048; x += 16) {
      const th = (x / 2048) * Math.PI * 2;
      const ridge =
        Math.sin(th * freq + li * 1.4) * amp +
        Math.cos(th * (freq * 2 + 1) - li * 0.9) * (amp * 0.42) +
        Math.sin(th * (freq * 4) + li * 2.3) * (amp * 0.14);
      ctx.lineTo(x, baseY - ridge);
    }
    ctx.lineTo(2048, 1024);
    ctx.closePath();
    ctx.fill();

    // Subtle crimson/amber autumn tree-crown mottling dappled across each wooded mountain ridge
    ctx.fillStyle = autumnTint;
    for (let i = 0; i < 64; i++) {
      const px = (i * 197 + li * 83) % 2048;
      const th = (px / 2048) * Math.PI * 2;
      const ridge =
        Math.sin(th * freq + li * 1.4) * amp +
        Math.cos(th * (freq * 2 + 1) - li * 0.9) * (amp * 0.42);
      const py = baseY - ridge + 18 + ((i * 53 + li * 29) % 72);
      const r = 14 + (i % 5) * 9;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft warm golden valley mist band between ridge layers
    const mistG = ctx.createLinearGradient(0, baseY + 12, 0, baseY + 110);
    mistG.addColorStop(0, 'rgba(222, 168, 110, 0.24)');
    mistG.addColorStop(1, 'rgba(222, 168, 110, 0)');
    ctx.fillStyle = mistG;
    ctx.fillRect(0, baseY + 12, 2048, 98);
  }
  return finishTexture(canvas, true, true, 1, 1);
}
