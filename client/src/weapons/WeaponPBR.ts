import * as THREE from 'three';

export type WeaponSurfaceKind = 'gunmetal' | 'polymer' | 'wood' | 'rubber';

export interface WeaponTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  metalnessMap: THREE.CanvasTexture;
}

const cache = new Map<string, WeaponTextureSet>();

function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

export function getWeaponTextureSet(
  kind: WeaponSurfaceKind,
  baseHex: string,
  size = 256
): WeaponTextureSet {
  const key = `${kind}:${baseHex}:${size}`;
  const existing = cache.get(key);
  if (existing) return existing;

  const [br, bg, bb] = hexToRgb(baseHex);
  const aCan = document.createElement('canvas');
  const rCan = document.createElement('canvas');
  const nCan = document.createElement('canvas');
  const aoCan = document.createElement('canvas');
  const mCan = document.createElement('canvas');
  aCan.width = rCan.width = nCan.width = aoCan.width = mCan.width = size;
  aCan.height = rCan.height = nCan.height = aoCan.height = mCan.height = size;

  const aCtx = aCan.getContext('2d')!;
  const rCtx = rCan.getContext('2d')!;
  const nCtx = nCan.getContext('2d')!;
  const aoCtx = aoCan.getContext('2d')!;
  const mCtx = mCan.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const nImg = nCtx.createImageData(size, size);
  const aoImg = aoCtx.createImageData(size, size);
  const mImg = mCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  const seed = kind === 'gunmetal' ? 11 : kind === 'polymer' ? 37 : kind === 'rubber' ? 53 : 73;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const p = idx * 4;
      const nx = x / size;
      const ny = y / size;

      let h = 0.5;
      let shade = 0;
      let rough = 140;

      if (kind === 'gunmetal') {
        // Brushed anodized steel + subtle micro-scratches
        const brush = hash2D(Math.floor(x * 0.25), y, seed) * 0.35;
        const micro = hash2D(x, y, seed + 5) * 0.2;
        const scratch = hash2D(Math.floor(x * 0.12), Math.floor(y * 0.9), seed + 19) > 0.985 ? 0.35 : 0;
        h = 0.35 + brush + micro + scratch;
        shade = (brush - 0.17) * 26 + (micro - 0.1) * 14 + scratch * 38;
        rough = 92 + (1 - brush) * 45 - scratch * 30;
      } else if (kind === 'polymer') {
        // Stippled matte tactical polymer grip texture
        const stipple = hash2D(x, y, seed);
        const dimple = ((x % 4 === 0 && y % 4 === 0) || (x % 4 === 2 && y % 4 === 2)) ? -0.25 : 0.1;
        h = 0.5 + (stipple - 0.5) * 0.35 + dimple;
        shade = (stipple - 0.5) * 22 + dimple * 26;
        rough = 205 + (stipple - 0.5) * 30;
      } else if (kind === 'rubber') {
        const rib = Math.sin(ny * size * 0.7) * 0.25;
        const grit = hash2D(x, y, seed) * 0.22;
        h = 0.5 + rib + grit;
        shade = rib * 20 + (grit - 0.11) * 18;
        rough = 230 + (grit - 0.11) * 20;
      } else {
        // Classic walnut wood grain
        const grain = Math.sin((nx * 14 + Math.sin(ny * 6) * 0.6) * Math.PI) * 0.5 + 0.5;
        const fine = hash2D(x, y, seed) * 0.15;
        h = grain * 0.7 + fine;
        shade = (grain - 0.5) * 34 + (fine - 0.07) * 18;
        rough = 178 + (1 - grain) * 32;
      }

      heights[idx] = h;
      aImg.data[p] = clampByte(br + shade);
      aImg.data[p + 1] = clampByte(bg + shade);
      aImg.data[p + 2] = clampByte(bb + shade);
      aImg.data[p + 3] = 255;

      const rb = clampByte(rough);
      rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = rb;
      rImg.data[p + 3] = 255;

      const aoVal = clampByte(155 + h * 100);
      aoImg.data[p] = aoImg.data[p + 1] = aoImg.data[p + 2] = aoVal;
      aoImg.data[p + 3] = 255;

      const mVal = kind === 'gunmetal' ? clampByte(175 + (h - 0.5) * 80) : 12;
      mImg.data[p] = mImg.data[p + 1] = mImg.data[p + 2] = mVal;
      mImg.data[p + 3] = 255;
    }
  }

  const strength = kind === 'polymer' ? 2.4 : 1.8;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dX = heights[y * size + xp] - heights[y * size + xm];
      const dY = heights[yp * size + x] - heights[ym * size + x];
      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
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

  const makeTex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.channel = 0;
    return t;
  };

  const set: WeaponTextureSet = {
    map: makeTex(aCan, true),
    normalMap: makeTex(nCan, false),
    roughnessMap: makeTex(rCan, false),
    aoMap: makeTex(aoCan, false),
    metalnessMap: makeTex(mCan, false)
  };
  cache.set(key, set);
  return set;
}
