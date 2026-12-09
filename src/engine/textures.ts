import * as THREE from 'three';
import type { FishSpecies } from '../game/types';
import { isMobileDevice } from '../game/rules';

export type PhRole = 'wood' | 'rock' | 'sand' | 'ground' | 'snow';
/** Which Poly Haven family a procedural fallback texture stands in for (tracked by its albedo map). */
const phRoleOf = new WeakMap<THREE.Texture, PhRole>();
function tagRole<T extends { map: THREE.Texture }>(role: PhRole, set: T): T {
  phRoleOf.set(set.map, role);
  return set;
}

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  /** optional tangent-space normal map (generated from the bump map where useful) */
  normalMap?: THREE.CanvasTexture;
}

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  maxAniso = 4
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

const normalCache = new WeakMap<THREE.Texture, THREE.CanvasTexture>();

/**
 * Builds a real RGB tangent-space normal map from a grayscale height/bump canvas with a Sobel filter
 * (tileable: samples wrap around the texture edges). Cached per bump texture.
 */
export function bumpToNormalTexture(bump: THREE.Texture, strength = 2.6): THREE.CanvasTexture | null {
  const cached = normalCache.get(bump);
  if (cached) return cached;
  const src = bump.image as HTMLCanvasElement | undefined;
  if (!src || typeof src.getContext !== 'function') return null;
  const w = src.width;
  const h = src.height;
  const sctx = src.getContext('2d');
  if (!sctx || w < 2 || h < 2) return null;
  const data = sctx.getImageData(0, 0, w, h).data;
  const hgt = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) hgt[i] = data[i * 4] / 255;

  const [c, ctx] = createCanvas(w, h);
  const out = ctx.createImageData(w, h);
  const o = out.data;
  for (let y = 0; y < h; y++) {
    const yu = ((y - 1 + h) % h) * w;
    const yc = y * w;
    const yd = ((y + 1) % h) * w;
    for (let x = 0; x < w; x++) {
      const xl = (x - 1 + w) % w;
      const xr = (x + 1) % w;
      const tl = hgt[yu + xl], t = hgt[yu + x], tr = hgt[yu + xr];
      const l = hgt[yc + xl], r = hgt[yc + xr];
      const bl = hgt[yd + xl], b = hgt[yd + x], br = hgt[yd + xr];
      const dx = tr + 2 * r + br - (tl + 2 * l + bl);
      const dy = bl + 2 * b + br - (tl + 2 * t + tr);
      let nx = -dx * strength;
      let ny = dy * strength;
      const nz = 1;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= inv;
      ny *= inv;
      const idx = (yc + x) * 4;
      o[idx] = (nx * 0.5 + 0.5) * 255;
      o[idx + 1] = (ny * 0.5 + 0.5) * 255;
      o[idx + 2] = (nz * inv * 0.5 + 0.5) * 255;
      o[idx + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = bump.wrapS;
  tex.wrapT = bump.wrapT;
  tex.repeat.copy(bump.repeat);
  tex.anisotropy = bump.anisotropy;
  tex.needsUpdate = true;
  normalCache.set(bump, tex);
  return tex;
}

/** Replaces bumpMap with a Sobel-generated normalMap on every standard/physical material under root. */
export function upgradeBumpToNormalMaps(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const mat = m as THREE.MeshStandardMaterial;
      if (!mat.isMeshStandardMaterial || !mat.bumpMap) continue;
      const nm = bumpToNormalTexture(mat.bumpMap);
      if (!nm) continue;
      const k = Math.min(1.8, Math.max(0.5, (mat.bumpScale || 0.04) * 28));
      mat.normalMap = nm;
      mat.normalScale.set(k, k);
      mat.bumpMap = null;
      mat.needsUpdate = true;
    }
  });
}


export function makeWoodTextures(...a: Parameters<typeof makeWoodTexturesRaw>): PbrTextureSet {
  return tagRole('wood', makeWoodTexturesRaw(...a));
}
export function makeStoneTextures(...a: Parameters<typeof makeStoneTexturesRaw>): PbrTextureSet {
  return tagRole('rock', makeStoneTexturesRaw(...a));
}
export function makeRockTextures(...a: Parameters<typeof makeRockTexturesRaw>): PbrTextureSet {
  return tagRole('rock', makeRockTexturesRaw(...a));
}
export function makeTerrainTextures(...a: Parameters<typeof makeTerrainTexturesRaw>): PbrTextureSet {
  return tagRole(a[0] === 'grass' ? 'ground' : 'sand', makeTerrainTexturesRaw(...a));
}

export function disposePbrSet(set: PbrTextureSet | null | undefined): void {
  if (!set) return;
  set.map.dispose();
  normalCache.get(set.bumpMap)?.dispose();
  set.bumpMap.dispose();
  set.roughnessMap.dispose();
}

export function makeSeamlessWaterNormal(maxAniso = 4, size = 512): THREE.CanvasTexture {
  const s = Math.max(128, Math.min(1024, size));
  const [c, ctx] = createCanvas(s, s);
  const img = ctx.createImageData(s, s);
  const data = img.data;
  const hMap = new Float32Array(s * s);
  const tau = Math.PI * 2;

  for (let y = 0; y < s; y++) {
    const v = (y / s) * tau;
    for (let x = 0; x < s; x++) {
      const u = (x / s) * tau;
      const val =
        Math.sin(u * 3 + v * 2) * 0.32 +
        Math.cos(u * 5 - v * 4) * 0.24 +
        Math.sin(u * 9 + v * 7) * 0.16 +
        Math.cos(u * 13 - v * 11) * 0.11 +
        Math.sin(u * 21 + v * 17) * 0.07;
      hMap[y * s + x] = val;
    }
  }

  for (let y = 0; y < s; y++) {
    const ym = (y - 1 + s) % s;
    const yp = (y + 1) % s;
    for (let x = 0; x < s; x++) {
      const xm = (x - 1 + s) % s;
      const xp = (x + 1) % s;
      const dx = (hMap[y * s + xp] - hMap[y * s + xm]) * 1.95;
      const dy = (hMap[yp * s + x] - hMap[ym * s + x]) * 1.95;
      const nz = 1.0;
      const len = Math.hypot(dx, dy, nz);
      const idx = (y * s + x) * 4;
      data[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = finalizeTexture(c, false, 22, 22, maxAniso);
  return tex;
}

function makeWoodTexturesRaw(
  base = '#715034',
  alt = '#63442b',
  seam = '#311d0f',
  repeatX = 2,
  repeatY = 6,
  maxAniso = 4,
  size = 512
): PbrTextureSet {
  const s = Math.max(256, Math.min(1024, size));
  const [c, ctx] = createCanvas(s, s);
  const [bc, bctx] = createCanvas(s, s);
  const [rc, rctx] = createCanvas(s, s);

  const plankH = s / 8;
  const seamH = Math.max(2, Math.round(s / 128));

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);
  bctx.fillStyle = '#929292';
  bctx.fillRect(0, 0, s, s);
  // Roughness base ~0.70 (178/255)
  rctx.fillStyle = 'rgb(178,178,178)';
  rctx.fillRect(0, 0, s, s);

  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    ctx.fillStyle = row % 2 === 0 ? base : alt;
    ctx.fillRect(0, y, s, plankH - seamH);
    ctx.fillStyle = seam;
    ctx.fillRect(0, y + plankH - seamH, s, seamH);

    const bPlank = 158 + ((row * 17) % 18);
    bctx.fillStyle = `rgb(${bPlank},${bPlank},${bPlank})`;
    bctx.fillRect(0, y, s, plankH - seamH);
    bctx.fillStyle = '#1e1e1e';
    bctx.fillRect(0, y + plankH - seamH, s, seamH);

    // Plank roughness varies smoothly between 0.62 and 0.78 (158..198), seams rougher (~0.88)
    const rPlank = 162 + ((row * 19) % 24);
    rctx.fillStyle = `rgb(${rPlank},${rPlank},${rPlank})`;
    rctx.fillRect(0, y, s, plankH - seamH);
    rctx.fillStyle = 'rgb(225,225,225)';
    rctx.fillRect(0, y + plankH - seamH, s, seamH);

    // Organic wavy wood fibers
    const fiberCount = Math.round(s * 0.34);
    for (let k = 0; k < fiberCount; k++) {
      const gx = ((k * 73 + row * 41) % s);
      const gy = y + ((k * 37) % Math.max(8, plankH - seamH - 4)) + 2;
      const gw = (s / 512) * (24 + ((k * 19) % 80));
      const gh = Math.max(1.2, s / 340);
      ctx.fillStyle = k % 3 === 0 ? 'rgba(255,222,182,0.08)' : 'rgba(22,10,3,0.18)';
      ctx.fillRect(gx, gy, gw, gh);
      bctx.fillStyle = k % 3 === 0 ? 'rgba(228,228,228,0.22)' : 'rgba(56,56,56,0.24)';
      bctx.fillRect(gx, gy, gw, gh);
      rctx.fillStyle = k % 3 === 0 ? 'rgba(154,154,154,0.35)' : 'rgba(202,202,202,0.35)';
      rctx.fillRect(gx, gy, gw, gh);
    }

    // Wood knots (every 2nd plank)
    if (row % 2 === 1) {
      const kx = ((row * 137 + 88) % (s * 0.76)) + s * 0.12;
      const ky = y + plankH * 0.48;
      const kr = s * 0.022;
      for (let ring = 3; ring >= 1; ring--) {
        ctx.strokeStyle = ring === 1 ? 'rgba(28,14,6,0.65)' : 'rgba(42,22,10,0.28)';
        ctx.lineWidth = Math.max(1, s / 320);
        ctx.beginPath();
        ctx.ellipse(kx, ky, kr * ring * 1.45, kr * ring * 0.58, 0.08, 0, Math.PI * 2);
        ctx.stroke();

        bctx.strokeStyle = 'rgba(45,45,45,0.45)';
        bctx.beginPath();
        bctx.ellipse(kx, ky, kr * ring * 1.45, kr * ring * 0.58, 0.08, 0, Math.PI * 2);
        bctx.stroke();

        rctx.strokeStyle = 'rgba(210,210,210,0.45)';
        rctx.beginPath();
        rctx.ellipse(kx, ky, kr * ring * 1.45, kr * ring * 0.58, 0.08, 0, Math.PI * 2);
        rctx.stroke();
      }
    }

    // Cross plank joint & iron nail heads
    const jointX = ((row * 197 + 120) % Math.round(s * 0.7)) + Math.round(s * 0.15);
    ctx.fillStyle = seam;
    ctx.fillRect(jointX, y, Math.max(2, seamH - 1), plankH - seamH);
    bctx.fillStyle = '#242424';
    bctx.fillRect(jointX, y, Math.max(2, seamH - 1), plankH - seamH);

    const nailR = Math.max(2, s / 160);
    for (const nx of [jointX - nailR * 4.5, jointX + nailR * 5.2]) {
      for (const ny of [y + plankH * 0.28, y + plankH * 0.68]) {
        ctx.fillStyle = 'rgba(28, 22, 18, 0.72)';
        ctx.beginPath();
        ctx.arc(nx, ny, nailR, 0, Math.PI * 2);
        ctx.fill();
        rctx.fillStyle = 'rgb(96,96,96)';
        rctx.beginPath();
        rctx.arc(nx, ny, nailR, 0, Math.PI * 2);
        rctx.fill();
      }
    }
  }

  return {
    map: finalizeTexture(c, true, repeatX, repeatY, maxAniso),
    bumpMap: finalizeTexture(bc, false, repeatX, repeatY, maxAniso),
    roughnessMap: finalizeTexture(rc, false, repeatX, repeatY, maxAniso),
  };
}

export function makeBrushedMetalTextures(
  baseHex = '#a8b4be',
  repeatX = 2,
  repeatY = 2,
  maxAniso = 4,
  size = 512
): PbrTextureSet {
  const s = Math.max(256, Math.min(1024, size));
  const [c, ctx] = createCanvas(s, s);
  const [bc, bctx] = createCanvas(s, s);
  const [rc, rctx] = createCanvas(s, s);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, s, s);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, s, s);
  // Roughness base ~0.24 (62/255) for crisp brushed highlights
  rctx.fillStyle = 'rgb(64,64,64)';
  rctx.fillRect(0, 0, s, s);

  const lineCount = Math.round(s * 0.75);
  for (let i = 0; i < lineCount; i++) {
    const y = (i * 19.3) % s;
    const x = (i * 71) % s;
    const w = s * (0.2 + ((i * 13) % 60) / 100);
    const bright = i % 2 === 0;
    ctx.fillStyle = bright ? 'rgba(255,255,255,0.07)' : 'rgba(10,16,22,0.09)';
    ctx.fillRect(x, y, w, 1.1);
    bctx.fillStyle = bright ? 'rgba(175,175,175,0.22)' : 'rgba(95,95,95,0.22)';
    bctx.fillRect(x, y, w, 1.1);
    rctx.fillStyle = bright ? 'rgba(42,42,42,0.4)' : 'rgba(98,98,98,0.35)';
    rctx.fillRect(x, y, w, 1.1);
  }

  // Micro-scratches at slight oblique angles for worn realistic hardware
  ctx.lineWidth = 1;
  bctx.lineWidth = 1;
  rctx.lineWidth = 1;
  for (let k = 0; k < Math.round(s * 0.14); k++) {
    const sx = (k * 97) % s;
    const sy = (k * 53) % s;
    const ang = ((k % 7) - 3) * 0.16;
    const len = 10 + (k % 28);
    const ex = sx + Math.cos(ang) * len;
    const ey = sy + Math.sin(ang) * len;

    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    bctx.strokeStyle = 'rgba(55,55,55,0.38)';
    bctx.beginPath();
    bctx.moveTo(sx, sy);
    bctx.lineTo(ex, ey);
    bctx.stroke();

    rctx.strokeStyle = 'rgba(135,135,135,0.45)';
    rctx.beginPath();
    rctx.moveTo(sx, sy);
    rctx.lineTo(ex, ey);
    rctx.stroke();
  }

  return {
    map: finalizeTexture(c, true, repeatX, repeatY, maxAniso),
    bumpMap: finalizeTexture(bc, false, repeatX, repeatY, maxAniso),
    roughnessMap: finalizeTexture(rc, false, repeatX, repeatY, maxAniso),
  };
}

function makeStoneTexturesRaw(maxAniso = 4, size = 256): PbrTextureSet {
  const s = Math.max(256, Math.min(1024, size));
  const [c, ctx] = createCanvas(s, s);
  const [bc, bctx] = createCanvas(s, s);
  const [rc, rctx] = createCanvas(s, s);

  ctx.fillStyle = '#4f5258';
  ctx.fillRect(0, 0, s, s);
  bctx.fillStyle = '#383838';
  bctx.fillRect(0, 0, s, s);
  rctx.fillStyle = 'rgb(235,235,235)';
  rctx.fillRect(0, 0, s, s);

  const rowH = s / 6;
  const colW = s / 4;
  const gap = Math.max(2, Math.round(s / 80));

  for (let row = 0; row < 6; row++) {
    const y = row * rowH;
    const offset = (row % 2) * (colW * 0.5);
    for (let col = -1; col < 5; col++) {
      const x = col * colW + offset;
      const shade = 90 + ((row * 17 + col * 29) & 35);
      ctx.fillStyle = `rgb(${shade},${shade - 2},${shade - 5})`;
      ctx.fillRect(x + gap, y + gap, colW - gap * 2, rowH - gap * 2);

      const bv = 148 + ((row * 11 + col * 19) & 50);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x + gap, y + gap, colW - gap * 2, rowH - gap * 2);

      const rv = 198 + ((row * 7 + col * 13) & 34);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x + gap, y + gap, colW - gap * 2, rowH - gap * 2);
    }
  }

  // Granular stone pitting & speckles
  const dots = Math.round(s * 2.2);
  for (let i = 0; i < dots; i++) {
    const px = (i * 113) % s;
    const py = (i * 71) % s;
    const rad = 1 + (i % 3);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(18,20,24,0.16)';
    ctx.fillRect(px, py, rad, rad);
    bctx.fillStyle = i % 2 === 0 ? 'rgba(220,220,220,0.18)' : 'rgba(60,60,60,0.22)';
    bctx.fillRect(px, py, rad, rad);
  }

  return {
    map: finalizeTexture(c, true, 2, 2, maxAniso),
    bumpMap: finalizeTexture(bc, false, 2, 2, maxAniso),
    roughnessMap: finalizeTexture(rc, false, 2, 2, maxAniso),
  };
}

function makeTerrainTexturesRaw(
  kind: 'grass' | 'sand' | 'seabed',
  repeatX = 16,
  repeatY = 16,
  maxAniso = 4,
  size = 512
): PbrTextureSet {
  const s = Math.max(256, Math.min(1024, size));
  const [c, ctx] = createCanvas(s, s);
  const [bc, bctx] = createCanvas(s, s);
  const [rc, rctx] = createCanvas(s, s);

  // Use neutral-bright base so material.color seasonal/location tint multiplies cleanly
  ctx.fillStyle = '#dcdcdc';
  ctx.fillRect(0, 0, s, s);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, s, s);
  const baseRough = kind === 'sand' ? 210 : kind === 'seabed' ? 225 : 228;
  rctx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
  rctx.fillRect(0, 0, s, s);

  const count = Math.round(s * 6.5);
  for (let i = 0; i < count; i++) {
    const x = (i * 157 + (i % 13) * 19) % s;
    const y = (i * 103 + (i % 17) * 23) % s;
    const r = (s / 512) * (1.2 + (i % 5) * 0.9);
    const bright = i % 3 === 0;
    ctx.fillStyle = bright
      ? kind === 'grass'
        ? 'rgba(255,255,240,0.18)'
        : 'rgba(255,250,235,0.16)'
      : 'rgba(35,32,26,0.16)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    bctx.fillStyle = bright ? 'rgba(215,215,215,0.28)' : 'rgba(65,65,65,0.28)';
    bctx.beginPath();
    bctx.arc(x, y, r * 1.1, 0, Math.PI * 2);
    bctx.fill();

    const rShift = bright ? 195 : 244;
    rctx.fillStyle = `rgba(${rShift},${rShift},${rShift},0.35)`;
    rctx.fillRect(x, y, r * 1.6, r * 1.6);
  }

  if (kind === 'grass') {
    for (let b = 0; b < Math.round(s * 1.1); b++) {
      const x = (b * 89) % s;
      const y = (b * 131) % s;
      ctx.strokeStyle = b % 2 === 0 ? 'rgba(255,255,230,0.18)' : 'rgba(25,40,18,0.18)';
      ctx.lineWidth = Math.max(1, s / 420);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + ((b % 5) - 2) * 2, y - 5 - (b % 5));
      ctx.stroke();
    }
  } else if (kind === 'sand') {
    for (let r = 0; r < s; r += Math.max(6, Math.round(s / 40))) {
      ctx.strokeStyle = 'rgba(255,248,225,0.12)';
      ctx.lineWidth = Math.max(1.5, s / 256);
      ctx.beginPath();
      for (let x = 0; x <= s; x += 16) {
        const yy = r + Math.sin((x / s) * Math.PI * 4) * 3.5;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
  }

  return {
    map: finalizeTexture(c, true, repeatX, repeatY, maxAniso),
    bumpMap: finalizeTexture(bc, false, repeatX, repeatY, maxAniso),
    roughnessMap: finalizeTexture(rc, false, repeatX, repeatY, maxAniso),
  };
}

function makeRockTexturesRaw(maxAniso = 4, size = 512): PbrTextureSet {
  const s = Math.max(256, Math.min(1024, size));
  const [c, ctx] = createCanvas(s, s);
  const [bc, bctx] = createCanvas(s, s);
  const [rc, rctx] = createCanvas(s, s);

  ctx.fillStyle = '#b4b8bc';
  ctx.fillRect(0, 0, s, s);
  bctx.fillStyle = '#848484';
  bctx.fillRect(0, 0, s, s);
  rctx.fillStyle = 'rgb(206,206,206)';
  rctx.fillRect(0, 0, s, s);

  for (let i = 0; i < Math.round(s * 4); i++) {
    const x = (i * 139) % s;
    const y = (i * 83) % s;
    const w = 4 + (i % 14);
    const h = 3 + (i % 9);
    const tone = i % 3 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(24,28,32,0.18)';
    ctx.fillStyle = tone;
    ctx.fillRect(x, y, w, h);
    bctx.fillStyle = i % 3 === 0 ? 'rgba(218,218,218,0.28)' : 'rgba(52,52,52,0.28)';
    bctx.fillRect(x, y, w, h);
    rctx.fillStyle = i % 3 === 0 ? 'rgba(176,176,176,0.35)' : 'rgba(232,232,232,0.35)';
    rctx.fillRect(x, y, w, h);
  }

  // Stratified mineral fissures
  ctx.lineWidth = Math.max(1.2, s / 300);
  bctx.lineWidth = Math.max(1.5, s / 260);
  for (let f = 0; f < 16; f++) {
    const y0 = (f / 16) * s;
    ctx.strokeStyle = 'rgba(20,24,28,0.32)';
    bctx.strokeStyle = 'rgba(30,30,30,0.45)';
    ctx.beginPath();
    bctx.beginPath();
    for (let x = 0; x <= s; x += 24) {
      const yy = y0 + Math.sin(x * 0.04 + f) * 8;
      if (x === 0) {
        ctx.moveTo(x, yy);
        bctx.moveTo(x, yy);
      } else {
        ctx.lineTo(x, yy);
        bctx.lineTo(x, yy);
      }
    }
    ctx.stroke();
    bctx.stroke();
  }

  // Organic damp moss & lichen patches near rock crevices
  for (let m = 0; m < 18; m++) {
    const mx = ((m * 173 + 42) % (s * 0.8)) + s * 0.1;
    const my = ((m * 109 + 29) % (s * 0.8)) + s * 0.1;
    const mr = s * (0.04 + (m % 4) * 0.022);
    const mg = ctx.createRadialGradient(mx, my, 2, mx, my, mr);
    mg.addColorStop(0, 'rgba(56, 86, 42, 0.42)');
    mg.addColorStop(0.65, 'rgba(66, 94, 48, 0.22)');
    mg.addColorStop(1, 'rgba(66, 94, 48, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();

    rctx.fillStyle = 'rgba(235, 235, 235, 0.42)';
    rctx.beginPath();
    rctx.arc(mx, my, mr * 0.85, 0, Math.PI * 2);
    rctx.fill();
  }

  return {
    map: finalizeTexture(c, true, 2, 2, maxAniso),
    bumpMap: finalizeTexture(bc, false, 2, 2, maxAniso),
    roughnessMap: finalizeTexture(rc, false, 2, 2, maxAniso),
  };
}

export function makeTentFabricTextures(maxAniso = 4, size = 256): PbrTextureSet {
  const s = Math.max(256, Math.min(1024, size));
  const [c, ctx] = createCanvas(s, s);
  const [bc, bctx] = createCanvas(s, s);
  const [rc, rctx] = createCanvas(s, s);

  ctx.fillStyle = '#d4dcd4';
  ctx.fillRect(0, 0, s, s);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, s, s);
  // Matte waxed canvas roughness (~0.84 -> 214/255)
  rctx.fillStyle = 'rgb(214,214,214)';
  rctx.fillRect(0, 0, s, s);

  const step = Math.max(4, Math.round(s / 48));
  for (let y = 0; y < s; y += step) {
    ctx.fillStyle = (y / step) % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(20,32,24,0.08)';
    ctx.fillRect(0, y, s, Math.max(1, step * 0.45));
    bctx.fillStyle = (y / step) % 2 === 0 ? 'rgba(170,170,170,0.3)' : 'rgba(95,95,95,0.3)';
    bctx.fillRect(0, y, s, Math.max(1, step * 0.45));
  }
  for (let x = 0; x < s; x += step) {
    ctx.fillStyle = (x / step) % 2 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(18,28,22,0.08)';
    ctx.fillRect(x, 0, Math.max(1, step * 0.45), s);
    bctx.fillStyle = (x / step) % 2 === 0 ? 'rgba(165,165,165,0.28)' : 'rgba(90,90,90,0.28)';
    bctx.fillRect(x, 0, Math.max(1, step * 0.45), s);
  }

  // Reinforced ripstop grid + stitched seam lines
  ctx.strokeStyle = 'rgba(24, 38, 28, 0.24)';
  ctx.lineWidth = Math.max(1.5, s / 160);
  bctx.strokeStyle = 'rgba(40,40,40,0.5)';
  bctx.lineWidth = Math.max(2, s / 140);
  for (let seam = s * 0.25; seam < s; seam += s * 0.5) {
    ctx.beginPath();
    ctx.moveTo(0, seam);
    ctx.lineTo(s, seam);
    ctx.stroke();
    bctx.beginPath();
    bctx.moveTo(0, seam);
    bctx.lineTo(s, seam);
    bctx.stroke();
  }

  return {
    map: finalizeTexture(c, true, 3, 3, maxAniso),
    bumpMap: finalizeTexture(bc, false, 3, 3, maxAniso),
    roughnessMap: finalizeTexture(rc, false, 3, 3, maxAniso),
  };
}

export function makeBarkTextures(maxAniso = 4, size = 256): PbrTextureSet {
  const s = Math.max(256, Math.min(1024, size));
  const [c, ctx] = createCanvas(s, s);
  const [bc, bctx] = createCanvas(s, s);
  const [rc, rctx] = createCanvas(s, s);

  ctx.fillStyle = '#dcdcdc';
  ctx.fillRect(0, 0, s, s);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, s, s);
  rctx.fillStyle = 'rgb(225,225,225)';
  rctx.fillRect(0, 0, s, s);

  for (let i = 0; i < Math.round(s * 1.4); i++) {
    const x = (i * 53) % s;
    const y = (i * 97) % s;
    const h = 14 + (i % 36);
    const w = 2 + (i % 4);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(20,16,12,0.22)';
    ctx.fillRect(x, y, w, h);
    bctx.fillStyle = i % 2 === 0 ? 'rgba(215,215,215,0.3)' : 'rgba(42,42,42,0.34)';
    bctx.fillRect(x, y, w, h);
    rctx.fillStyle = i % 2 === 0 ? 'rgba(204,204,204,0.35)' : 'rgba(244,244,244,0.35)';
    rctx.fillRect(x, y, w, h);
  }

  return {
    map: finalizeTexture(c, true, 2, 3, maxAniso),
    bumpMap: finalizeTexture(bc, false, 2, 3, maxAniso),
    roughnessMap: finalizeTexture(rc, false, 2, 3, maxAniso),
  };
}

export function makeLilyPadTextures(maxAniso = 4, size = 256): PbrTextureSet {
  const s = Math.max(256, Math.min(1024, size));
  const [c, ctx] = createCanvas(s, s);
  const [bc, bctx] = createCanvas(s, s);
  const [rc, rctx] = createCanvas(s, s);

  const cx = s * 0.5;
  const cy = s * 0.5;

  // Bright natural leaf shading (multiplied by seasonal material.color!)
  const rad = ctx.createRadialGradient(cx, cy, s * 0.04, cx, cy, s * 0.5);
  rad.addColorStop(0, '#f4ffe8');
  rad.addColorStop(0.7, '#d8f0c8');
  rad.addColorStop(1, '#98bc82');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, s, s);

  bctx.fillStyle = '#848484';
  bctx.fillRect(0, 0, s, s);
  // Wet dewy lily pad gloss: roughness ~0.25 (64/255)
  rctx.fillStyle = 'rgb(64,64,64)';
  rctx.fillRect(0, 0, s, s);

  // Radial botanical leaf veins
  for (let v = 0; v < 22; v++) {
    const a = (v / 22) * Math.PI * 2;
    const ex = cx + Math.cos(a) * s * 0.48;
    const ey = cy + Math.sin(a) * s * 0.48;

    ctx.strokeStyle = 'rgba(255,255,220,0.34)';
    ctx.lineWidth = Math.max(1.2, s / 170);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(
      cx + Math.cos(a + 0.14) * s * 0.24,
      cy + Math.sin(a + 0.14) * s * 0.24,
      ex,
      ey
    );
    ctx.stroke();

    bctx.strokeStyle = 'rgba(224,224,224,0.45)';
    bctx.lineWidth = Math.max(1.2, s / 160);
    bctx.beginPath();
    bctx.moveTo(cx, cy);
    bctx.lineTo(ex, ey);
    bctx.stroke();

    // Dewy water droplets near veins
    if (v % 3 === 0) {
      const dx = cx + Math.cos(a) * s * 0.28;
      const dy = cy + Math.sin(a) * s * 0.28;
      rctx.fillStyle = 'rgb(22,22,22)';
      rctx.beginPath();
      rctx.arc(dx, dy, Math.max(2, s / 70), 0, Math.PI * 2);
      rctx.fill();
    }
  }

  return {
    map: finalizeTexture(c, true, 1, 1, maxAniso),
    bumpMap: finalizeTexture(bc, false, 1, 1, maxAniso),
    roughnessMap: finalizeTexture(rc, false, 1, 1, maxAniso),
  };
}

export function makeCausticsTexture(maxAniso = 4): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 256);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(135, 240, 255, 0.38)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 95; i++) {
    const px = ((i * 61) % 240) + 8;
    const py = ((i * 97) % 240) + 8;
    const rx = 6 + (i % 14);
    const ry = 4 + ((i * 7) % 10);
    ctx.beginPath();
    ctx.ellipse(px, py, rx, ry, (i * 0.4) % Math.PI, 0, Math.PI * 2);
    ctx.stroke();
  }
  return finalizeTexture(c, false, 14, 6, maxAniso);
}

export function makeHaloTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(255, 232, 182, 0.72)');
  g.addColorStop(0.32, 'rgba(255, 186, 98, 0.3)');
  g.addColorStop(1, 'rgba(255, 140, 48, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeSoftParticleTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.38, 'rgba(235,245,255,0.4)');
  g.addColorStop(1, 'rgba(210,230,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeCloudTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 128);
  ctx.clearRect(0, 0, 256, 128);
  const puffs = [
    [78, 72, 36, 0.36],
    [126, 58, 44, 0.48],
    [176, 70, 38, 0.38],
    [104, 74, 34, 0.32],
    [152, 74, 34, 0.3],
  ];
  for (const [px, py, pr, alpha] of puffs) {
    const g = ctx.createRadialGradient(px, py, 3, px, py, pr);
    g.addColorStop(0, `rgba(248, 250, 254, ${alpha})`);
    g.addColorStop(0.55, `rgba(236, 242, 248, ${alpha * 0.48})`);
    g.addColorStop(1, 'rgba(220, 230, 244, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
  }
  // Smooth radial edge fade to strictly zero alpha well inside the quad borders
  ctx.globalCompositeOperation = 'destination-in';
  ctx.save();
  ctx.translate(128, 64);
  ctx.scale(2, 1);
  const edgeMask = ctx.createRadialGradient(0, 0, 10, 0, 0, 58);
  edgeMask.addColorStop(0, 'rgba(0,0,0,1)');
  edgeMask.addColorStop(0.55, 'rgba(0,0,0,0.86)');
  edgeMask.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = edgeMask;
  ctx.fillRect(-64, -64, 128, 128);
  ctx.restore();
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeGodRayTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(128, 256);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(255, 232, 180, 0.36)');
  g.addColorStop(0.55, 'rgba(255, 218, 158, 0.14)');
  g.addColorStop(1, 'rgba(255, 206, 140, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 256);

  ctx.globalCompositeOperation = 'destination-in';
  const hg = ctx.createLinearGradient(0, 0, 128, 0);
  hg.addColorStop(0, 'rgba(0,0,0,0)');
  hg.addColorStop(0.32, 'rgba(0,0,0,1)');
  hg.addColorStop(0.68, 'rgba(0,0,0,1)');
  hg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, 128, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeRainbowTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 64);
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0.0, 'rgba(255, 80, 80, 0)');
  g.addColorStop(0.18, 'rgba(255, 95, 75, 0.55)');
  g.addColorStop(0.32, 'rgba(255, 175, 65, 0.58)');
  g.addColorStop(0.46, 'rgba(255, 240, 90, 0.55)');
  g.addColorStop(0.6, 'rgba(110, 235, 130, 0.5)');
  g.addColorStop(0.74, 'rgba(90, 195, 255, 0.48)');
  g.addColorStop(0.88, 'rgba(155, 115, 255, 0.4)');
  g.addColorStop(1.0, 'rgba(155, 115, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 64);

  ctx.globalCompositeOperation = 'destination-in';
  const hg = ctx.createLinearGradient(0, 0, 256, 0);
  hg.addColorStop(0, 'rgba(0,0,0,0)');
  hg.addColorStop(0.16, 'rgba(0,0,0,1)');
  hg.addColorStop(0.84, 'rgba(0,0,0,1)');
  hg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, 256, 64);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeShopSignTexture(maxAniso = 4): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(768, 192);
  ctx.fillStyle = '#121d28';
  ctx.fillRect(0, 0, 768, 192);

  ctx.strokeStyle = '#d4a64a';
  ctx.lineWidth = 6;
  ctx.strokeRect(12, 12, 744, 168);

  ctx.strokeStyle = '#4ce0ff';
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, 724, 148);

  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(76, 224, 255, 0.75)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#ffe39a';
  ctx.font = '800 44px Outfit, sans-serif';
  ctx.fillText('ЛАВКА КАПИТАНА АРТУРА', 384, 86);

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#8ff4ff';
  ctx.font = '700 22px Manrope, sans-serif';
  ctx.fillText('TACKLE & BAIT PRO  •  СНАСТИ, ЭХОЛОТЫ И ПРИПАСЫ', 384, 134);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAniso);
  return tex;
}

export function makeRugTexture(maxAniso = 4): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 256);
  ctx.fillStyle = '#1f4252';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#d4a64a';
  ctx.lineWidth = 8;
  ctx.strokeRect(16, 16, 224, 224);
  ctx.strokeStyle = '#6ec6d8';
  ctx.lineWidth = 4;
  ctx.strokeRect(32, 32, 192, 192);
  for (let i = 0; i < 8; i++) {
    ctx.strokeStyle = 'rgba(255, 228, 165, 0.16)';
    ctx.beginPath();
    ctx.arc(128, 128, 20 + i * 10, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAniso);
  return tex;
}

export function makeFishTextures(
  sp: FishSpecies,
  maxAniso = 4,
  size = 512
): PbrTextureSet {
  const w = Math.max(256, Math.min(1024, size));
  const h = Math.round(w * 0.5);
  const [c, ctx] = createCanvas(w, h);
  const [bc, bctx] = createCanvas(w, h);
  const [rc, rctx] = createCanvas(w, h);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#16201c');
  grad.addColorStop(0.32, sp.col);
  grad.addColorStop(0.72, sp.belly);
  grad.addColorStop(1, '#f4efe6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);
  //Wet iridescent fish scale roughness ~0.24 (62/255)
  rctx.fillStyle = 'rgb(64,64,64)';
  rctx.fillRect(0, 0, w, h);

  const stepY = Math.max(8, Math.round(h / 18));
  const stepX = Math.max(10, Math.round(w / 28));
  const rad = stepX * 0.48;

  for (let py = stepY; py < h - stepY; py += stepY) {
    const shift = ((py / stepY) | 0) % 2 === 0 ? stepX * 0.5 : 0;
    for (let px = shift; px < w; px += stepX) {
      ctx.beginPath();
      ctx.arc(px, py, rad, -0.45 * Math.PI, 0.45 * Math.PI);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = Math.max(1, w / 340);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(px - 2, py, rad * 0.88, -0.45 * Math.PI, 0.45 * Math.PI);
      ctx.strokeStyle = 'rgba(0,0,0,0.24)';
      ctx.lineWidth = Math.max(0.8, w / 460);
      ctx.stroke();

      bctx.beginPath();
      bctx.arc(px, py, rad * 0.94, -0.45 * Math.PI, 0.45 * Math.PI);
      bctx.strokeStyle = '#d8d8d8';
      bctx.lineWidth = Math.max(1, w / 340);
      bctx.stroke();

      // Scale rim glistens sharper (lower roughness) while scale overlap groove is slightly rougher
      rctx.beginPath();
      rctx.arc(px, py, rad * 0.9, -0.42 * Math.PI, 0.42 * Math.PI);
      rctx.strokeStyle = 'rgb(44,44,44)';
      rctx.lineWidth = Math.max(1.2, w / 300);
      rctx.stroke();
    }
  }

  // Iridescent lateral sheen band
  const latGrad = rctx.createLinearGradient(0, h * 0.25, 0, h * 0.72);
  latGrad.addColorStop(0, 'rgba(84,84,84,0.2)');
  latGrad.addColorStop(0.5, 'rgba(38,38,38,0.45)');
  latGrad.addColorStop(1, 'rgba(72,72,72,0.2)');
  rctx.fillStyle = latGrad;
  rctx.fillRect(0, h * 0.25, w, h * 0.47);

  if (sp.spot) {
    for (let i = 0; i < 42; i++) {
      const sx = w * 0.14 + ((i * 89) % Math.round(w * 0.72));
      const sy = h * 0.16 + ((i * 53) % Math.round(h * 0.5));
      ctx.fillStyle = 'rgba(18, 28, 20, 0.32)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, (w / 512) * (4 + (i % 5)), (h / 256) * (2.5 + (i % 3)), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return {
    map: finalizeTexture(c, true, 1, 1, maxAniso),
    bumpMap: finalizeTexture(bc, false, 1, 1, maxAniso),
    roughnessMap: finalizeTexture(rc, false, 1, 1, maxAniso),
  };
}

/* ─────────────────────────────────────────────────────────────────────────────
 * Poly Haven PBR textures (CC0) — async upgrade on top of the procedural fallback
 *
 * The procedural canvas textures above stay as the instant / offline fallback. When the network
 * (or a local copy in public/assets/polyhaven/<slug>/) delivers real photoscanned maps, every
 * material whose albedo is a tagged fallback gets its map / normalMap / roughnessMap swapped in place.
 * Downloads are cached in the browser Cache API, so repeat visits cost nothing.
 * ──────────────────────────────────────────────────────────────────────────── */

export type PhTier = '1k' | '2k';

/** Candidate Poly Haven slugs per role, tried in order; the first one that downloads wins. */
const PH_SLUGS: Record<PhRole, string[]> = {
  wood: ['weathered_brown_planks', 'wood_planks_grey', 'old_planks_02'],
  rock: ['rock_boulder_cracked', 'rocky_terrain_02', 'aerial_rocks_02'],
  sand: ['coast_sand_01', 'coast_sand_rocks_02', 'sandy_gravel'],
  ground: ['forest_ground_04', 'brown_mud_leaves_01', 'aerial_grass_rock'],
  snow: ['snow_02', 'snow_03', 'snow_01'],
};

const PH_CDN = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg';
const PH_LOCAL = './assets/polyhaven';
const PH_CACHE = 'ph-textures-v1';

interface PhLoaded {
  map: THREE.Texture;
  normal: THREE.Texture | null;
  rough: THREE.Texture | null;
}

const phRolePromises = new Map<string, Promise<PhLoaded | null>>();

/** A remote texture that takes longer than this is abandoned and the local/procedural texture stays (fast APK start). */
const PH_NET_TIMEOUT_MS = 1500;
/** Set after the first CDN timeout/failure: the rest of the session skips the network and uses local maps only. */
let phCdnDown = false;

async function fetchImageBlob(url: string): Promise<Blob> {
  let cache: Cache | null = null;
  if (typeof caches !== 'undefined') {
    try {
      cache = await caches.open(PH_CACHE);
      const hit = await cache.match(url);
      if (hit) return await hit.blob();
    } catch {
      cache = null;
    }
  }
  const remote = /^https?:\/\//i.test(url);
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = remote && ctrl ? setTimeout(() => ctrl.abort(), PH_NET_TIMEOUT_MS) : 0;
  let blob: Blob;
  try {
    const res = await fetch(url, { mode: 'cors', signal: ctrl?.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    blob = await res.blob();
  } catch (e) {
    if (remote) phCdnDown = true; // timeout / offline → stop waiting on the network for every other map
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
  }
  // A dev server may answer unknown paths with index.html (200) — treat that as a miss.
  if (!blob.type.startsWith('image/')) throw new Error('not an image');
  if (cache) void cache.put(url, new Response(blob, { headers: { 'Content-Type': blob.type } })).catch(() => {});
  return blob;
}

async function fetchPhTexture(slug: string, kind: 'diff' | 'nor_gl' | 'rough', tier: PhTier, srgb: boolean): Promise<THREE.Texture> {
  const file = `${slug}_${kind}_${tier}.jpg`;
  const urls = [`${PH_LOCAL}/${slug}/${file}`];
  if (!phCdnDown) urls.push(`${PH_CDN}/${tier}/${slug}/${file}`);
  let lastErr: unknown = null;
  for (const url of urls) {
    try {
      const blob = await fetchImageBlob(url);
      const bmp = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none' });
      const tex = new THREE.Texture(bmp);
      tex.flipY = false; // already flipped by createImageBitmap
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      return tex;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('texture unavailable');
}

function loadPhRole(role: PhRole, tier: PhTier): Promise<PhLoaded | null> {
  const key = `${role}:${tier}`;
  const cached = phRolePromises.get(key);
  if (cached) return cached;
  const job = (async (): Promise<PhLoaded | null> => {
    for (const slug of PH_SLUGS[role]) {
      try {
        const [map, normal, rough] = await Promise.all([
          fetchPhTexture(slug, 'diff', tier, true),
          fetchPhTexture(slug, 'nor_gl', tier, false).catch(() => null),
          fetchPhTexture(slug, 'rough', tier, false).catch(() => null),
        ]);
        return { map, normal, rough };
      } catch {
        // try the next candidate slug
      }
    }
    return null; // offline / unavailable → procedural fallback stays
  })();
  phRolePromises.set(key, job);
  return job;
}

export interface PolyHavenOptions {
  /** renderer.capabilities.getMaxAnisotropy() */
  anisotropy: number;
  /** 1K for mobile/standard, 2K for Ultra/Max */
  tier: PhTier;
  /** ground & sand become Poly Haven snow in winter */
  winter: boolean;
}

/**
 * Swaps tagged procedural textures for Poly Haven maps on every standard material under `root`.
 * Safe to call repeatedly (season / quality change, texture rebuild); never throws.
 */
export async function applyPolyHaven(root: THREE.Object3D, opts: PolyHavenOptions): Promise<void> {
  const mats = new Set<THREE.MeshStandardMaterial>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const sm = m as THREE.MeshStandardMaterial;
      if (sm.isMeshStandardMaterial && sm.map) mats.add(sm);
    }
  });

  const jobs: Promise<void>[] = [];
  mats.forEach((mat) => {
    const fallbackRole = phRoleOf.get(mat.map as THREE.Texture);
    if (fallbackRole) mat.userData.phRole = fallbackRole;
    const base = mat.userData.phRole as PhRole | undefined;
    if (!base) return;
    const eff: PhRole = opts.winter && (base === 'ground' || base === 'sand') ? 'snow' : base;
    const key = `${eff}:${opts.tier}`;
    if (!fallbackRole && mat.userData.phApplied === key) return;
    mat.userData.phWant = key;
    jobs.push(
      loadPhRole(eff, opts.tier).then((loaded) => {
        if (!loaded || mat.userData.phWant !== key) return;
        const rep = mat.map ? mat.map.repeat.clone() : new THREE.Vector2(1, 1);
        const inst = (t: THREE.Texture) => {
          const c = t.clone(); // clones share the GPU upload, only repeat differs per material
          c.repeat.copy(rep);
          c.anisotropy = Math.max(1, opts.anisotropy);
          c.needsUpdate = true;
          return c;
        };
        mat.map = inst(loaded.map);
        if (loaded.normal) {
          mat.normalMap = inst(loaded.normal);
          mat.normalScale.set(1, 1);
          mat.bumpMap = null;
        }
        if (loaded.rough) mat.roughnessMap = inst(loaded.rough);
        mat.userData.phApplied = key;
        mat.needsUpdate = true;
      })
    );
  });
  await Promise.all(jobs);
}

export interface SkinTextureSet extends PbrTextureSet {
  normalMap: THREE.CanvasTexture;
}

export interface WorldEnvUniforms {
  uCausticsTime: { value: number };
  uCausticsStrength: { value: number };
  uCloudCoverage: { value: number };
  uCloudOffset: { value: THREE.Vector2 };
  uSunColor: { value: THREE.Color };
}

export const sharedWorldEnvUniforms: WorldEnvUniforms = {
  uCausticsTime: { value: 0 },
  uCausticsStrength: { value: 0.7 },
  uCloudCoverage: { value: 0.25 },
  uCloudOffset: { value: new THREE.Vector2(0, 0) },
  uSunColor: { value: new THREE.Color(0xfff1c9) },
};

/**
 * Enables Three.js r187 built-in Energy-preserving Oren-Nayar (EON) diffuse BRDF
 * on any MeshPhysicalMaterial for realistic matte/rough surface scattering.
 */
export function enableEonDiffuse<T extends THREE.MeshPhysicalMaterial>(
  mat: T,
  diffuseRoughness = 0.85
): T {
  mat.diffuseRoughness = THREE.MathUtils.clamp(diffuseRoughness, 0, 1);
  // Phones / tablets: world materials (terrain, banks, beach, wood, rock, grass, trees) cover most of the screen, and
  // MeshPhysicalMaterial + EON diffuse costs roughly twice the fragment ALU of MeshStandardMaterial (what v5 used).
  // When no physical-only feature (sheen, clearcoat, transmission, ...) is in use, swap to the lighter class.
  // The difference is a barely visible Oren-Nayar vs Lambert falloff on rough surfaces.
  if (isMobileDevice()) {
    const m = mat as THREE.MeshPhysicalMaterial;
    const usesPhysical =
      m.sheen > 0 ||
      m.clearcoat > 0 ||
      m.transmission > 0 ||
      m.iridescence > 0 ||
      m.anisotropy > 0 ||
      m.dispersion > 0;
    if (!usesPhysical) {
      const std = new THREE.MeshStandardMaterial();
      std.copy(mat as unknown as THREE.MeshStandardMaterial);
      std.name = mat.name;
      std.userData = mat.userData;
      (std as unknown as THREE.MeshPhysicalMaterial).diffuseRoughness = m.diffuseRoughness; // kept so later writes stay harmless
      mat.dispose();
      return std as unknown as T;
    }
  }
  return mat;
}

/**
 * Generates non-uniform character skin PBR maps:
 * - Subtle epidermal warmth & blush variation
 * - Micro-pore height/bump -> Sobel normalMap
 * - T-zone non-uniform roughness (~0.35 forehead & nose, ~0.75 cheeks & jaw)
 */
export function makeSkinTextures(maxAniso = 4, size = 256): SkinTextureSet {
  const s = Math.max(128, Math.min(512, size));
  const [c, ctx] = createCanvas(s, s);
  const [bc, bctx] = createCanvas(s, s);
  const [rc, rctx] = createCanvas(s, s);

  // Neutral-warm base so material.color sets final skin tone cleanly
  ctx.fillStyle = '#f5ede7';
  ctx.fillRect(0, 0, s, s);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, s, s);
  // Base cheek/jaw matte roughness ~0.75 (191/255)
  rctx.fillStyle = 'rgb(191,191,191)';
  rctx.fillRect(0, 0, s, s);

  // Subtle rosy blush gradients at both UV front/back centers (covers SphereGeometry +Z and -Z faces)
  for (const cx of [s * 0.25, s * 0.75]) {
    // Forehead & nose bridge: light sebum sheen, roughness 0.35 (89/255). Cheeks keep the matte 0.75 base (191/255).
    const foreGrad = rctx.createRadialGradient(cx, s * 0.34, s * 0.01, cx, s * 0.34, s * 0.13);
    foreGrad.addColorStop(0, 'rgb(89,89,89)');
    foreGrad.addColorStop(0.6, 'rgba(112,112,112,0.7)');
    foreGrad.addColorStop(1, 'rgba(191,191,191,0)');
    rctx.fillStyle = foreGrad;
    rctx.fillRect(0, 0, s, s);
    const noseGrad = rctx.createRadialGradient(cx, s * 0.5, s * 0.005, cx, s * 0.5, s * 0.07);
    noseGrad.addColorStop(0, 'rgb(89,89,89)');
    noseGrad.addColorStop(0.65, 'rgba(110,110,110,0.7)');
    noseGrad.addColorStop(1, 'rgba(191,191,191,0)');
    rctx.fillStyle = noseGrad;
    rctx.fillRect(0, 0, s, s);

    // Subtle warm cheek hemoglobin tint
    for (const dx of [-0.085, 0.085]) {
      const blush = ctx.createRadialGradient(cx + dx * s, s * 0.56, 2, cx + dx * s, s * 0.56, s * 0.13);
      blush.addColorStop(0, 'rgba(232, 130, 114, 0.18)');
      blush.addColorStop(1, 'rgba(232, 130, 114, 0)');
      ctx.fillStyle = blush;
      ctx.fillRect(0, 0, s, s);
    }
  }

  // Skin pore & fine crease micro-relief
  const poreCount = Math.round(s * 16);
  for (let i = 0; i < poreCount; i++) {
    const px = (i * 173 + (i % 19) * 29) % s;
    const py = (i * 109 + (i % 23) * 17) % s;
    const bright = i % 3 === 0;
    ctx.fillStyle = bright ? 'rgba(255,244,236,0.06)' : 'rgba(175,118,98,0.08)';
    ctx.fillRect(px, py, 1.5, 1.5);

    bctx.fillStyle = bright ? 'rgba(162,162,162,0.28)' : 'rgba(96,96,96,0.34)';
    bctx.fillRect(px, py, 1.5, 1.5);

    rctx.fillStyle = bright ? 'rgba(148,148,148,0.22)' : 'rgba(205,205,205,0.2)';
    rctx.fillRect(px, py, 1.8, 1.8);
  }

  // Fine pore grid (dense 1px pits) + soft skin-line creases: breaks the smooth "clay" micro-relief
  const finePores = Math.round(s * s * 0.012);
  for (let i = 0; i < finePores; i++) {
    const px = (i * 7919 + (i % 31) * 53) % s;
    const py = (i * 6089 + (i % 37) * 41) % s;
    bctx.fillStyle = 'rgba(88,88,88,0.42)';
    bctx.fillRect(px, py, 1, 1);
    rctx.fillStyle = 'rgba(214,214,214,0.25)';
    rctx.fillRect(px, py, 1, 1);
  }
  bctx.lineWidth = 1;
  for (let i = 0; i < Math.round(s / 6); i++) {
    const y0 = (i * 41) % s;
    bctx.strokeStyle = 'rgba(100,100,100,0.18)';
    bctx.beginPath();
    bctx.moveTo(0, y0);
    bctx.bezierCurveTo(s * 0.3, y0 + 3, s * 0.6, y0 - 3, s, y0 + 1);
    bctx.stroke();
  }

  const map = finalizeTexture(c, true, 1, 1, maxAniso);
  const bumpMap = finalizeTexture(bc, false, 1, 1, maxAniso);
  const roughnessMap = finalizeTexture(rc, false, 1, 1, maxAniso);
  const normalMap = bumpToNormalTexture(bumpMap, 1.7) ?? bumpMap;

  return { map, bumpMap, normalMap, roughnessMap };
}

/**
 * Injects warm reddish Subsurface Scattering (SSS) wrap and rim translucency into
 * MeshPhysicalMaterial via Three.js r187 shader hooks, removing "clay/plasticine" look on skin.
 */
export function applySkinSSS<T extends THREE.MeshPhysicalMaterial>(
  mat: T,
  tintHex: THREE.ColorRepresentation = 0xd64830,
  strength = 0.36,
  thickness = 0.5
): T {
  const sssTint = new THREE.Color(tintHex);
  const key = `skin-sss-${sssTint.getHexString()}-${strength.toFixed(2)}-${thickness.toFixed(2)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSssTint = { value: sssTint };
    shader.uniforms.uSssStrength = { value: strength };
    shader.uniforms.uSssThickness = { value: thickness };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSssTint;
        uniform float uSssStrength;
        uniform float uSssThickness;`
      )
      .replace(
        'vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;',
        `float sssDiffLum = dot(reflectedLight.directDiffuse, vec3(0.299, 0.587, 0.114));
        float sssIndLum = dot(reflectedLight.indirectDiffuse, vec3(0.299, 0.587, 0.114));
        float sssTerminator = smoothstep(0.0, 0.28, sssDiffLum) * (1.0 - smoothstep(0.18, 0.72, sssDiffLum));
        float sssRim = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 2.4);
        vec3 sssGlow = diffuseColor.rgb * uSssTint * uSssStrength * (0.55 + uSssThickness) * (sssTerminator * 0.85 + sssRim * (0.28 + sssIndLum * 0.7));
        vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + sssGlow;`
      );
  };
  mat.customProgramCacheKey = () => key;
  mat.needsUpdate = true;
  return mat;
}

export interface SkinMaterialOptions {
  color: THREE.ColorRepresentation;
  maps: SkinTextureSet;
  normalScale?: number;
}

/**
 * Realistic character skin: MeshPhysicalMaterial with fake subsurface scattering (thickness 0.5, reddish
 * attenuation colour #d9534f), non-uniform roughness (forehead/nose 0.35, cheeks 0.75 — baked in the map)
 * and pore micro-relief. `transmission` is deliberately 0: real transmission adds a full extra scene
 * pass, far too expensive for Android WebView — the SSS look is produced by applySkinSSS instead.
 */
export function makeSkinMaterial(o: SkinMaterialOptions): THREE.MeshPhysicalMaterial {
  const ns = o.normalScale ?? 0.5;
  const mat = new THREE.MeshPhysicalMaterial({
    color: o.color,
    map: o.maps.map,
    normalMap: o.maps.normalMap,
    normalScale: new THREE.Vector2(ns, ns),
    roughnessMap: o.maps.roughnessMap,
    roughness: 1.0, // roughnessMap carries the real values
    metalness: 0.0,
    thickness: 0.5,
    attenuationColor: new THREE.Color('#d9534f'),
    attenuationDistance: 0.4,
    sheen: 0.14,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(0xffcfb8),
  });
  enableEonDiffuse(mat, 0.74);
  return applySkinSSS(mat, '#d9534f', 0.37, 0.5);
}

export interface FabricMaterialOptions {
  color: THREE.ColorRepresentation;
  sheenColor: THREE.ColorRepresentation;
  weave: PbrTextureSet;
  roughness?: number;
  bumpScale?: number;
}

/** Cloth (jacket, sweater, cap): sheen 0.7 / sheenRoughness 0.8 + procedural weave map. */
export function makeFabricMaterial(o: FabricMaterialOptions): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: o.color,
    map: o.weave.map,
    // a baked normal map replaces the bump map (never both, or the relief is applied twice)
    bumpMap: o.weave.normalMap ? null : o.weave.bumpMap,
    bumpScale: o.bumpScale ?? 0.02,
    roughnessMap: o.weave.roughnessMap,
    roughness: o.roughness ?? 0.9,
    metalness: 0,
    sheen: 0.7,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color(o.sheenColor),
  });
  if (o.weave.normalMap) {
    mat.normalMap = o.weave.normalMap;
    mat.normalScale.set(0.6, 0.6);
  }
  return enableEonDiffuse(mat, 0.92);
}

/**
 * Procedural woven cloth / knit sweater / canvas vest texture set with crisp warp/weft threads.
 */
export function makeFabricWeaveTextures(
  baseHex = '#ffffff',
  repeatX = 5,
  repeatY = 5,
  maxAniso = 4,
  size = 256
): PbrTextureSet {
  const s = Math.max(128, Math.min(512, size));
  const [c, ctx] = createCanvas(s, s);
  const [bc, bctx] = createCanvas(s, s);
  const [rc, rctx] = createCanvas(s, s);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, s, s);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, s, s);
  // Matte textile roughness (~0.88 -> 224/255)
  rctx.fillStyle = 'rgb(224,224,224)';
  rctx.fillRect(0, 0, s, s);

  // Plain weave: every cell is a warp thread passing over / under a weft thread. Each thread is a small
  // rounded cylinder (bright centre → dark edges) with random fibre fuzz, so the cloth reads as real textile.
  const threadStep = Math.max(4, Math.round(s / 48));
  const half = threadStep / 2;
  for (let y = 0; y < s; y += threadStep) {
    const evenRow = ((y / threadStep) | 0) % 2 === 0;
    for (let x = 0; x < s; x += threadStep) {
      const evenCol = ((x / threadStep) | 0) % 2 === 0;
      const over = evenRow !== evenCol; // warp on top → vertical thread highlight, else weft → horizontal
      const rnd = (((x * 73856093) ^ (y * 19349663)) >>> 0) % 100 / 100; // stable per-cell random

      // albedo: thread body lighter in the middle, dark seam between threads, slight per-thread tone variation
      const tone = 0.07 + rnd * 0.06;
      const g = over
        ? ctx.createLinearGradient(x, y, x + threadStep, y)
        : ctx.createLinearGradient(x, y, x, y + threadStep);
      g.addColorStop(0, 'rgba(8,12,16,0.22)');
      g.addColorStop(0.5, `rgba(255,255,255,${tone})`);
      g.addColorStop(1, 'rgba(8,12,16,0.22)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, threadStep, threadStep);

      // bump: cylindrical thread profile, "over" threads sit higher
      const hb = over
        ? bctx.createLinearGradient(x, y, x + threadStep, y)
        : bctx.createLinearGradient(x, y, x, y + threadStep);
      const hi = over ? 214 : 176;
      hb.addColorStop(0, 'rgba(60,60,60,0.65)');
      hb.addColorStop(0.5, `rgba(${hi},${hi},${hi},0.75)`);
      hb.addColorStop(1, 'rgba(60,60,60,0.65)');
      bctx.fillStyle = hb;
      bctx.fillRect(x, y, threadStep, threadStep);

      // roughness: threads on top are slightly smoother, seams rougher
      rctx.fillStyle = over ? 'rgb(206,206,206)' : 'rgb(236,236,236)';
      rctx.fillRect(x, y, threadStep, threadStep);

      // loose fibres
      if (rnd > 0.55) {
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fillRect(x + half * (0.4 + rnd), y + half * (0.3 + rnd), 1, 1);
        bctx.fillStyle = 'rgba(190,190,190,0.5)';
        bctx.fillRect(x + half * (0.4 + rnd), y + half * (0.3 + rnd), 1, 1);
      }
    }
  }

  const bumpMap = finalizeTexture(bc, false, repeatX, repeatY, maxAniso);
  const normalMap = bumpToNormalTexture(bumpMap, 2.4) ?? undefined;
  return {
    map: finalizeTexture(c, true, repeatX, repeatY, maxAniso),
    bumpMap,
    roughnessMap: finalizeTexture(rc, false, repeatX, repeatY, maxAniso),
    normalMap: normalMap ?? undefined,
  };
}

/* ─────────────────────────────────────────────────────────────────────────────
 * Triplanar + wet-edge + double Voronoi underwater caustics + cloud shadows
 * ──────────────────────────────────────────────────────────────────────────── */

export interface TriplanarWetOptions {
  /** texture tiles per world unit (default 0.22 → one tile ≈ 4.5 m) */
  scale?: number;
  /** wet band grows along this world direction away from the waterline (default +Y) */
  wetDir?: THREE.Vector3;
  /** coordinate (along wetDir) where the waterline sits */
  wetOffset?: number;
  /** thickness of the wet band; 0 disables it */
  wetBand?: number;
  /** enable animated underwater Voronoi caustics below water level & cloud shadows */
  caustics?: boolean;
}

const VORONOI_GLSL = /* glsl */ `
float vrWaveBand(vec2 p, float t) {
  vec2 a = vec2(
    p.x * 1.15 + sin(p.y * 0.85 + t * 1.1) * 0.65,
    p.y * 1.15 - cos(p.x * 0.78 - t * 0.95) * 0.65
  );
  float w1 = sin(a.x * 2.1 + a.y * 1.7 + t * 1.45);
  float w2 = cos(a.x * 1.85 - a.y * 2.35 - t * 1.25);
  float ridge = clamp(1.0 - abs(w1 + w2) * 0.5, 0.0, 1.0);
  float r2 = ridge * ridge;
  return r2 * r2;
}
float voronoiCaustics(vec2 xz, float t) {
  float cA = vrWaveBand(xz * 0.94 + vec2(t * 0.12, -t * 0.08), t);
  float cB = vrWaveBand(xz * 1.36 - vec2(t * 0.09, t * 0.11) + vec2(3.1, 1.7), t * 0.88);
  return clamp(cA * 0.62 + cB * 0.65, 0.0, 1.0);
}
`;

const TP_PARS_VERT = /* glsl */ `
varying vec3 vTpWP;
varying vec3 vTpWN;
`;

const TP_PARS_FRAG = /* glsl */ `
varying vec3 vTpWP;
varying vec3 vTpWN;
uniform float uTpScale;
uniform vec3 uTpWetDir;
uniform float uTpWetOff;
uniform float uTpWetBand;
uniform float uTpWetAmt;
uniform float uCausticsTime;
uniform float uCausticsStrength;
uniform float uCloudCoverage;
uniform vec2 uCloudOffset;
uniform vec3 uSunColor;
uniform float uUseCaustics;

vec3 tpWeights(vec3 n) {
  vec3 w = pow(abs(n), vec3(4.0));
  return w / (w.x + w.y + w.z + 1e-4);
}
vec4 tpSample(sampler2D t, vec3 p, vec3 w) {
  return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z;
}
// Whiteout-blended triplanar tangent-space normal, returned in WORLD space
vec3 tpNormal(sampler2D t, vec3 p, vec3 w, vec3 wn) {
  vec3 nx = texture2D(t, p.zy).xyz * 2.0 - 1.0;
  vec3 ny = texture2D(t, p.xz).xyz * 2.0 - 1.0;
  vec3 nz = texture2D(t, p.xy).xyz * 2.0 - 1.0;
  nx = vec3(nx.xy + wn.zy, abs(nx.z) * wn.x);
  ny = vec3(ny.xy + wn.xz, abs(ny.z) * wn.y);
  nz = vec3(nz.xy + wn.xy, abs(nz.z) * wn.z);
  return normalize(nx.zyx * w.x + ny.xzy * w.y + nz.xyz * w.z);
}
float tpHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float tpNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(tpHash(i), tpHash(i + vec2(1.0, 0.0)), f.x),
             mix(tpHash(i + vec2(0.0, 1.0)), tpHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
${VORONOI_GLSL}
`;

/**
 * Triplanar texturing (no stretching on steep banks/rocks), a dark glossy wet strip at the waterline
 * (roughness -> 0.12), animated underwater Voronoi caustics, and drifting cloud shadows.
 */
export function applyTriplanarWet(mat: THREE.MeshStandardMaterial, o: TriplanarWetOptions = {}): { value: number } {
  const wetAmt = { value: 1 };
  const scale = o.scale ?? 0.22;
  const wetDir = (o.wetDir ?? new THREE.Vector3(0, 1, 0)).clone().normalize();
  const wetOff = o.wetOffset ?? -0.3;
  const wetBand = o.wetBand ?? 0.7;
  const useCaustics = o.caustics === false ? 0 : 1;
  const key = `tpwet2-${scale}-${wetDir.x}-${wetDir.y}-${wetDir.z}-${wetOff}-${wetBand}-${useCaustics}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTpScale = { value: scale };
    shader.uniforms.uTpWetDir = { value: wetDir };
    shader.uniforms.uTpWetOff = { value: wetOff };
    shader.uniforms.uTpWetBand = { value: wetBand };
    shader.uniforms.uTpWetAmt = wetAmt;
    shader.uniforms.uCausticsTime = sharedWorldEnvUniforms.uCausticsTime;
    shader.uniforms.uCausticsStrength = sharedWorldEnvUniforms.uCausticsStrength;
    shader.uniforms.uCloudCoverage = sharedWorldEnvUniforms.uCloudCoverage;
    shader.uniforms.uCloudOffset = sharedWorldEnvUniforms.uCloudOffset;
    shader.uniforms.uSunColor = sharedWorldEnvUniforms.uSunColor;
    shader.uniforms.uUseCaustics = { value: useCaustics };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${TP_PARS_VERT}`)
      .replace(
        '#include <defaultnormal_vertex>',
        `#include <defaultnormal_vertex>
        vTpWN = inverseTransformDirection(transformedNormal, viewMatrix);`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 tpW4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          tpW4 = instanceMatrix * tpW4;
        #endif
        vTpWP = (modelMatrix * tpW4).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${TP_PARS_FRAG}`)
      .replace(
        '#include <map_fragment>',
        `vec3 tpWN = normalize(vTpWN);
        vec3 tpW = tpWeights(tpWN);
        vec3 tpP = vTpWP * uTpScale;
        float tpWet = 0.0;
        if (uTpWetBand > 0.0) {
          float wetSwash = sin(uCausticsTime * 1.45 + vTpWP.x * 0.45 + vTpWP.z * 0.35) * 0.08;
          float tpD = dot(vTpWP, uTpWetDir) - (uTpWetOff + wetSwash);
          tpWet = (1.0 - smoothstep(0.0, uTpWetBand, tpD)) * uTpWetAmt;
          tpWet *= 0.76 + 0.24 * tpNoise(vTpWP.xz * 1.7 + vTpWP.y);
        }
        float tpMicro = tpNoise(vTpWP.xz * 9.0 + vTpWP.y * 3.1) * 0.6 + tpNoise(vTpWP.xz * 27.0 - vTpWP.y * 5.0) * 0.4;
        #ifdef USE_MAP
          diffuseColor *= tpSample(map, tpP, tpW);
        #endif
        diffuseColor.rgb *= (0.92 + 0.16 * tpMicro) * mix(1.0, 0.44, tpWet);
        if (uCloudCoverage > 0.01) {
          vec2 clP = vTpWP.xz * 0.042 + uCloudOffset;
          float clMask = tpNoise(clP) * 0.65 + tpNoise(clP * 2.2 + 3.1) * 0.35;
          float clShade = 1.0 - smoothstep(0.46, 0.78, clMask) * uCloudCoverage;
          diffuseColor.rgb *= mix(1.0, 0.66, clamp(1.0 - clShade, 0.0, 1.0));
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = roughness;
        #ifdef USE_ROUGHNESSMAP
          roughnessFactor *= tpSample(roughnessMap, tpP, tpW).g;
        #endif
        roughnessFactor = clamp(roughnessFactor + (tpMicro - 0.5) * 0.1, 0.04, 1.0);
        roughnessFactor = mix(roughnessFactor, 0.06, tpWet);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 tpNw = tpNormal(normalMap, tpP, tpW, tpWN);
          tpNw = normalize(tpWN + (tpNw - tpWN) * normalScale.x * (1.0 - 0.6 * tpWet));
          normal = normalize((viewMatrix * vec4(tpNw, 0.0)).xyz);
        #else
          #include <normal_fragment_maps>
        #endif`
      )
      .replace(
        'vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;',
        `vec3 causticLight = vec3(0.0);
        if (uUseCaustics > 0.5 && uCausticsStrength > 0.01 && vTpWP.y < 0.22 && vTpWP.z < 7.2) {
          float depthFade = smoothstep(-5.5, -0.35, vTpWP.y) * (1.0 - smoothstep(-0.08, 0.22, vTpWP.y));
          float upMask = clamp(tpWN.y * 0.75 + 0.35, 0.0, 1.0);
          float cPat = voronoiCaustics(vTpWP.xz, uCausticsTime);
          causticLight = uSunColor * diffuseColor.rgb * cPat * depthFade * upMask * uCausticsStrength * 1.15;
        }
        vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + causticLight;`
      );
  };
  mat.customProgramCacheKey = () => key;
  mat.needsUpdate = true;
  return wetAmt;
}

/**
 * Adds animated underwater Voronoi caustics to standard UV terrain (like riverbed seabedMesh)
 * below waterline without altering its UV layout.
 */
export function applyUnderwaterCaustics<T extends THREE.MeshStandardMaterial>(mat: T): T {
  const key = 'underwater-voronoi-caustics-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCausticsTime = sharedWorldEnvUniforms.uCausticsTime;
    shader.uniforms.uCausticsStrength = sharedWorldEnvUniforms.uCausticsStrength;
    shader.uniforms.uSunColor = sharedWorldEnvUniforms.uSunColor;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCaustWP;`)
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vCaustWP = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCaustWP;
        uniform float uCausticsTime;
        uniform float uCausticsStrength;
        uniform vec3 uSunColor;
        ${VORONOI_GLSL}`
      )
      .replace(
        'vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;',
        `vec3 seabedCaustic = vec3(0.0);
        if (uCausticsStrength > 0.01 && vCaustWP.y < 0.16 && vCaustWP.z < 7.2) {
          float depthFade = smoothstep(-6.0, -0.45, vCaustWP.y) * (1.0 - smoothstep(-0.08, 0.16, vCaustWP.y));
          float cPat = voronoiCaustics(vCaustWP.xz, uCausticsTime);
          seabedCaustic = uSunColor * diffuseColor.rgb * cPat * depthFade * uCausticsStrength * 1.25;
        }
        vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + seabedCaustic;`
      );
  };
  mat.customProgramCacheKey = () => key;
  mat.needsUpdate = true;
  return mat;
}

