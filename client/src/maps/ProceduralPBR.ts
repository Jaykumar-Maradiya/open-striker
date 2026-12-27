import * as THREE from 'three';

export type PbrSurfaceKind =
  | 'concrete'
  | 'asphalt'
  | 'sand'
  | 'grass'
  | 'dirt'
  | 'gravel'
  | 'brick'
  | 'wood'
  | 'sandstone'
  | 'metal'
  | 'crate'
  | 'sandbag'
  | 'bark'
  | 'rock'
  | 'foliage';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  metalnessMap: THREE.CanvasTexture;
}

function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * smoothNoise(x * freq, y * freq, seed + i * 19);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

/**
 * Generates synchronized Albedo, Tangent-Space Normal, and Roughness maps
 * from a procedural heightfield so surfaces react realistically to PBR sunlight.
 */
export function createPbrTextureSet(
  kind: PbrSurfaceKind,
  baseHex: string,
  resolution: number,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): PbrTextureSet {
  const size = Math.max(64, Math.min(512, resolution));
  const [br, bg, bb] = hexToRgb(baseHex);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const aoCtx = aoCanvas.getContext('2d')!;
  const aoImg = aoCtx.createImageData(size, size);

  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = size;
  metalCanvas.height = size;
  const mCtx = metalCanvas.getContext('2d')!;
  const mImg = mCtx.createImageData(size, size);

  const heightField = new Float32Array(size * size);
  const seed = kind.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7);

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const idx = y * size + x;
      const p = idx * 4;

      // Tileable-friendly multi-octave noise
      const n1 = fbm(nx * 8, ny * 8, seed, 4);
      const n2 = fbm(nx * 24, ny * 24, seed + 101, 3);
      let h = n1 * 0.65 + n2 * 0.35;
      let shade = (h - 0.5) * 34;
      let rough = 215;

      if (kind === 'concrete' || kind === 'sandstone') {
        // Subtle expansion joints & weathering stains
        const gx = Math.abs(((nx * 2) % 1) - 0.5);
        const gy = Math.abs(((ny * 2) % 1) - 0.5);
        const seam = gx > 0.485 || gy > 0.485 ? 1 : 0;
        const stain = fbm(nx * 3, ny * 3, seed + 55, 3);
        h = h * 0.85 - seam * 0.35;
        shade = (n1 - 0.5) * 38 + (n2 - 0.5) * 20 - seam * 38 - (stain > 0.62 ? 16 : 0);
        rough = 210 + (n2 - 0.5) * 40 + seam * 25;
      } else if (kind === 'asphalt') {
        const grit = hash2D(x, y, seed) * 0.3;
        const patch = fbm(nx * 4, ny * 4, seed + 33, 3);
        h = n2 * 0.55 + grit;
        shade = (grit - 0.15) * 42 + (patch - 0.5) * 28;
        rough = 205 + (patch - 0.5) * 45;
      } else if (kind === 'sand' || kind === 'dirt' || kind === 'gravel') {
        const ripple = kind === 'sand' ? Math.sin(ny * Math.PI * 14 + n1 * 4) * 0.15 : 0;
        const pebble = kind === 'gravel' ? (n2 > 0.64 ? 0.3 : 0) : 0;
        h = n1 * 0.5 + n2 * 0.35 + ripple + pebble;
        shade = (h - 0.5) * 48;
        rough = 225 + (n2 - 0.5) * 30;
      } else if (kind === 'grass') {
        const blade = fbm(nx * 28, ny * 28, seed + 77, 2);
        const dryPatch = n1 > 0.63 ? 1 : 0;
        h = blade * 0.65 + n1 * 0.35;
        shade = (blade - 0.5) * 36 + (n1 - 0.5) * 28;
        aImg.data[p] = clampByte(br + shade + dryPatch * 22);
        aImg.data[p + 1] = clampByte(bg + shade + (blade - 0.45) * 18 - dryPatch * 6);
        aImg.data[p + 2] = clampByte(bb + shade - dryPatch * 8);
        aImg.data[p + 3] = 255;
        heightField[idx] = h;
        rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = clampByte(218 + (n2 - 0.5) * 35);
        rImg.data[p + 3] = 255;
        continue;
      } else if (kind === 'brick') {
        const rows = 8;
        const cols = 4;
        const ry = (ny * rows) % 1;
        const rowIdx = Math.floor(ny * rows);
        const rx = ((nx * cols) + (rowIdx % 2) * 0.5) % 1;
        const mortar = ry < 0.1 || ry > 0.9 || rx < 0.05 || rx > 0.95;
        const brickTint = (hash2D(Math.floor(nx * cols + (rowIdx % 2) * 0.5), rowIdx, seed) - 0.5) * 34;
        h = mortar ? 0.15 : 0.72 + (n2 - 0.5) * 0.25;
        shade = mortar ? -42 : brickTint + (n2 - 0.5) * 20;
        rough = mortar ? 242 : 205 + (n2 - 0.5) * 30;
      } else if (kind === 'wood' || kind === 'bark') {
        const grainFreq = kind === 'bark' ? 22 : 16;
        const grain = Math.sin((nx * grainFreq + n1 * 2.5) * Math.PI) * 0.5 + 0.5;
        h = grain * 0.65 + n2 * 0.35;
        shade = (grain - 0.5) * 38 + (n1 - 0.5) * 22;
        rough = kind === 'bark' ? 235 : 195 + (grain - 0.5) * 30;
      } else if (kind === 'metal') {
        // Corrugated ribs + subtle brushed wear
        const rib = Math.sin(nx * Math.PI * 16) * 0.5 + 0.5;
        h = rib * 0.7 + n2 * 0.2;
        shade = (rib - 0.5) * 34 + (n1 - 0.5) * 18;
        rough = 108 + (1 - rib) * 45 + (n1 - 0.5) * 30;
      } else if (kind === 'crate') {
        const border = nx < 0.08 || nx > 0.92 || ny < 0.08 || ny > 0.92;
        const diag = Math.abs(nx - ny) < 0.055 || Math.abs(nx + ny - 1) < 0.055;
        const plank = Math.abs(((ny * 6) % 1) - 0.5) > 0.45;
        h = border || diag ? 0.85 : plank ? 0.25 : 0.55 + (n2 - 0.5) * 0.15;
        shade = (border || diag ? -24 : 0) + (plank ? -22 : 0) + (n1 - 0.5) * 24;
        rough = border || diag ? 175 : 210;
      } else if (kind === 'sandbag') {
        const rows = 6;
        const rowIdx = Math.floor(ny * rows);
        const ry = (ny * rows) % 1;
        const rx = (nx * 3 + (rowIdx % 2) * 0.5) % 1;
        const dx = (rx - 0.5) * 2;
        const dy = (ry - 0.5) * 2;
        const pillow = Math.max(0, 1 - (dx * dx * 0.7 + dy * dy * 0.9));
        h = pillow * 0.85 + n2 * 0.15;
        shade = (pillow - 0.45) * 46 + (n1 - 0.5) * 18;
        rough = 235;
      } else if (kind === 'rock') {
        const ridge = Math.abs(n1 - 0.5) * 2;
        h = (1 - ridge) * 0.7 + n2 * 0.3;
        shade = (h - 0.5) * 52;
        rough = 220 + (n2 - 0.5) * 25;
      } else if (kind === 'foliage') {
        const leaf = fbm(nx * 18, ny * 18, seed + 12, 3);
        h = leaf;
        shade = (leaf - 0.5) * 48;
        rough = 215;
      }

      heightField[idx] = h;
      aImg.data[p] = clampByte(br + shade);
      aImg.data[p + 1] = clampByte(bg + shade);
      aImg.data[p + 2] = clampByte(bb + shade);
      aImg.data[p + 3] = 255;

      const rByte = clampByte(rough);
      rImg.data[p] = rByte;
      rImg.data[p + 1] = rByte;
      rImg.data[p + 2] = rByte;
      rImg.data[p + 3] = 255;

      // Ambient Occlusion: darken crevices (low heightField) while keeping peaks bright
      const aoVal = clampByte(148 + h * 107);
      aoImg.data[p] = aoVal;
      aoImg.data[p + 1] = aoVal;
      aoImg.data[p + 2] = aoVal;
      aoImg.data[p + 3] = 255;

      // Metalness map: metallic wear on metal/crate surfaces, matte dielectric on soil/grass/concrete
      const metalByte =
        kind === 'metal'
          ? clampByte(165 + (h - 0.5) * 90)
          : kind === 'crate'
            ? clampByte(h > 0.62 ? 120 : 18)
            : 8;
      mImg.data[p] = metalByte;
      mImg.data[p + 1] = metalByte;
      mImg.data[p + 2] = metalByte;
      mImg.data[p + 3] = 255;
    }
  }

  // Sobel filter -> Tangent-space Normal Map
  const strength = kind === 'metal' || kind === 'brick' || kind === 'rock' ? 3.2 : 2.1;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const tl = heightField[ym * size + xm];
      const t = heightField[ym * size + x];
      const tr = heightField[ym * size + xp];
      const l = heightField[y * size + xm];
      const r = heightField[y * size + xp];
      const bl = heightField[yp * size + xm];
      const b = heightField[yp * size + x];
      const brh = heightField[yp * size + xp];

      const dX = tr + 2 * r + brh - (tl + 2 * l + bl);
      const dY = bl + 2 * b + brh - (tl + 2 * t + tr);
      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const p = (y * size + x) * 4;
      nImg.data[p] = clampByte((nx * 0.5 + 0.5) * 255);
      nImg.data[p + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      nImg.data[p + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      nImg.data[p + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);
  mCtx.putImageData(mImg, 0, 0);

  const setupTex = (canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = anisotropy;
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.channel = 0;
    return tex;
  };

  return {
    map: setupTex(albedoCanvas, true),
    normalMap: setupTex(normalCanvas, false),
    roughnessMap: setupTex(roughCanvas, false),
    aoMap: setupTex(aoCanvas, false),
    metalnessMap: setupTex(metalCanvas, false)
  };
}

/**
 * Generates a soft radial dust particle sprite texture.
 */
export function createDustSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  grad.addColorStop(0, 'rgba(255, 245, 225, 0.85)');
  grad.addColorStop(0.5, 'rgba(240, 228, 205, 0.35)');
  grad.addColorStop(1, 'rgba(240, 228, 205, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
